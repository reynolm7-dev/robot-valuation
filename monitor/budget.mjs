// app engine
// Budgets: what an owner or a manager agreed a job or a month may cost. The rules of supabase/money.sql, for demos and for what a page shows;
// both must give the same answers in the same words (supabase/tests/money-same.mjs). Pure functions, no I/O. Money is whole cents.
//   budget  { id: '<about>.<ref>', about: 'job' or 'month', ref (the order's id, or YYYY-MM), n, state: 'draft' or 'approved', lines: [{ kind, cents }], why,
//             madeBy, madeAt, approvedBy, approvedAt, next: null or { lines, why, by, at }, versions: [{ n, lines, why, by, at }] oldest first }
// An approved one never changes. A change waits in next with its reason, and the one before it holds until the change has its own yes.
// A budget warns. It stops nobody buying or working.
import { KINDS } from './quote.mjs';
import { COSTS } from './profit.mjs';

export const budgetId = (about, ref) => `${about}.${ref}`;
export const kindsOf = about => about === 'job' ? KINDS : Object.fromEntries(COSTS);
export const totalOf = lines => lines.reduce((n, l) => n + l.cents, 0);
const text = v => typeof v === 'string' ? v.trim() : '', flat = lines => JSON.stringify((lines || []).map(l => [l?.kind, l?.cents]));
function linesNo(about, lines) {
  const kinds = kindsOf(about);
  if (!Array.isArray(lines) || !lines.length || lines.length > 20) return 'put an amount beside at least one kind of cost';
  if (lines.some(l => typeof l?.kind !== 'string' || !Object.hasOwn(kinds, l.kind))) return 'a budget line is of a kind that is not kept';
  if (new Set(lines.map(l => l.kind)).size < lines.length) return 'each kind of cost is budgeted once';
  if (lines.some(l => !Number.isInteger(l.cents) || l.cents < 0 || l.cents > 1e11)) return 'an amount is whole cents, 0 or more';
  return totalOf(lines) > 0 ? '' : 'the budget has to be above 0';
}
export function budgetRefusal(was, now) {
  if (!now) return was?.state === 'draft' ? '' : 'an approved budget stays on record: propose a new version instead';
  if (!was) {
    if (!(now.about === 'job' && text(now.ref) && now.ref.length <= 70) && !(now.about === 'month' && /^\d{4}-(0[1-9]|1[0-2])$/.test(typeof now.ref === 'string' ? now.ref : ''))) return 'choose the job or the month it is for';
    if (now.id !== budgetId(now.about, now.ref)) return 'this id does not belong to that budget';
    return now.state !== 'draft' || now.n !== 1 ? 'a new budget is a draft until someone approves it' : linesNo(now.about, now.lines);
  }
  if (was.about !== now.about || was.ref !== now.ref) return 'a budget stays with its job or its month';
  if (was.state === 'draft') return !['draft', 'approved'].includes(now.state) || now.n !== was.n ? 'approve it or keep it as a draft' : now.state === 'approved' && flat(was.lines) !== flat(now.lines) ? 'save it first, then approve it' : linesNo(was.about, now.lines);
  if (now.state === 'approved' && now.n === was.n + 1) return was.next && flat(was.next.lines) === flat(now.lines) ? '' : 'nothing waits to be approved like that: look at it again';
  if (now.state !== 'approved' || now.n !== was.n || flat(was.lines) !== flat(now.lines)) return 'an approved budget does not change: propose a new version';
  if (!now.next) return '';
  const no = linesNo(was.about, now.next.lines); if (no) return no;
  if (flat(now.next.lines) === flat(was.lines)) return 'the new version is the same as the one that holds';
  return text(now.next.why) && text(now.next.why).length <= 300 ? '' : 'say why it changes, in up to 300 characters';
}
const clean = lines => lines.map(l => ({ kind: l.kind, cents: l.cents }));
export function keepBudget(was, now, { by, at }) {
  const head = { about: now.about, ref: now.ref }, nobody = { approvedBy: null, approvedAt: null };
  if (!was || was.state === 'draft') return { ...head, n: 1, state: now.state, lines: clean(now.lines), why: null, madeBy: now.state === 'draft' ? by : was.madeBy, madeAt: now.state === 'draft' ? at : was.madeAt, ...(now.state === 'approved' ? { approvedBy: by, approvedAt: at } : nobody), next: null, versions: [] };
  const { id: _i, by: _b, at: _a, rev: _r, ...old } = was;
  if (now.n === was.n) {
    const same = now.next && was.next && flat(now.next.lines) === flat(was.next.lines) && text(now.next.why) === was.next.why;
    return { ...old, next: !now.next ? null : same ? was.next : { lines: clean(now.next.lines), why: text(now.next.why), by, at } };
  }
  return { ...old, n: was.n + 1, lines: clean(was.next.lines), why: was.next.why, madeBy: was.next.by, madeAt: was.next.at, approvedBy: by, approvedAt: at, next: null,
    versions: [...was.versions, { n: was.n, lines: was.lines, why: was.why, by: was.approvedBy, at: was.approvedAt }] };
}
// What is known to be above its budget: [{ kind (null for the whole), budget, spent, by }] in cents. spent: euro by kind, null where it is not known.
// A kind nobody budgeted counts from 0. The known part of a sum can be over the whole; that it is not over yet is never said of a sum with a gap.
export function overBudget(lines, spent) {
  const c = v => Math.round(v * 100), out = [];
  for (const [kind, v] of Object.entries(spent)) { const budget = lines.find(l => l.kind === kind)?.cents ?? 0; if (v != null && c(v) > budget) out.push({ kind, budget, spent: c(v), by: c(v) - budget }); }
  const all = Object.values(spent).reduce((n, v) => n + (v == null ? 0 : c(v)), 0), budget = totalOf(lines);
  return all > budget ? [...out, { kind: null, budget, spent: all, by: all - budget }] : out;
}
