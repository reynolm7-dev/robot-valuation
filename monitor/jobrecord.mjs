// app engine
// One job from quote to delivery (site/app/job-page.js): its stage, how many are made, and what was quoted beside what it cost. Pure
// functions, no I/O. They read what other pages own and change nothing. What nobody recorded is null: never 0, and never "made".
import { KINDS, counts } from './quote.mjs';
import { batchKey } from './holds.mjs';

export const STAGES = ['Draft', 'Checked', 'Planned', 'Scheduled', 'Released', 'In production', 'Made', 'Closed'];
// The furthest stage there is evidence for. made: parts counted, or reported at the last step. Made needs them all, or a person's word;
// a date that has passed says nothing. hold: an open one. Returns { stage, under (the stage beneath a hold or a stop), at (its place in STAGES) }.
export function stageOf({ job, made = 0, route = false, placed = false, released = false, begun = false, hold = null, blocked = false }) {
  const qty = +job.qty || 0, checked = qty > 0 && !!job.due && !!job.customer;
  const at = job.sent ? 7 : job.finished || (qty > 0 && made >= qty) ? 6 : made > 0 || begun ? 5 : released ? 4 : !checked ? 0 : placed ? 3 : route ? 2 : 1;
  const over = at === 7 ? null : hold ? 'On hold' : blocked ? 'Blocked' : null;
  return { stage: over || STAGES[at], under: over ? STAGES[at] : null, at };
}
// How many are made. A job is counted at one cell, so a part that passes two is one part. Where no cell counts it, it is what people
// reported good at the last step. Steps are never added up. steps: every step of the released plan, good: null where nothing is reported.
export function madeOf({ counted = 0, steps = [] }) {
  const last = steps.at(-1)?.good;
  return !counted && last > 0 ? { made: last, from: 'reported' } : { made: counted || 0, from: 'counted' };
}
// The batches recorded for a job: named in a check of it, or in material used on it. A delivery alone is not a link.
export function batchesOf(id, inspections = [], moves = []) {
  const names = [...inspections.filter(x => x.order === id).sort((a, b) => b.at - a.at), ...moves.filter(m => m.order === id && m.why === 'used')].map(x => x.batch).filter(b => batchKey(b));
  return [...names.reduce((m, b) => m.has(batchKey(b)) ? m : m.set(batchKey(b), b.trim()), new Map()).values()];
}

const cents = v => Math.round(v * 100) / 100, sum = l => cents(l.reduce((n, v) => n + v, 0));
const USUAL = ['material', 'machine', 'labour', 'overhead'];
// Which row a cost of engine/profit.js is, and which row each of its gaps leaves without an actual.
const ROW = { material: k => k === 'material', machine: k => k.startsWith('robot:'), overhead: k => k === 'factory' };
const GAP = { material: /^Material/, machine: /^(Robot costs|Machine time|No reading)/ };
const gapOf = m => Object.keys(GAP).find(k => GAP[k].test(m)) || 'overhead';
// Quoted beside actual, a row for each kind of cost. quote: the version that was accepted, or null. cost: one of costOrders()'s answers, or
// null when it can't be worked out. price: euros for the whole job. over: it is made, so its costs are all in.
// left is the price less the actual costs. It is null, with the rows in `lacking`, until every large row has an actual; `small` names the rest.
// A row is large at a tenth of what was quoted, or when nobody knows what it was quoted at.
export function costRows({ quote = null, cost = null, price = null, over = false }) {
  const gaps = new Set((cost?.missing || []).map(gapOf)), kinds = Object.keys(KINDS).filter(k => USUAL.includes(k) || quote?.lines.some(l => l.kind === k));
  const quotedAt = k => { const l = quote?.lines.filter(x => x.kind === k) || []; return !l.length || l.some(x => !counts(quote, x)) ? null : sum(l.map(x => x.cents / 100)); };
  const rows = kinds.map(kind => {
    const asked = !quote || quote.lines.some(l => l.kind === kind), quoted = quotedAt(kind), lines = (cost?.lines || []).filter(l => ROW[kind]?.(l.key));
    const actual = lines.length && !gaps.has(kind) ? sum(lines.map(l => l.eur)) : null;
    return { kind, label: KINDS[kind], asked, quoted, actual, diff: quoted == null || actual == null ? null : cents(actual - quoted), working: lines.map(l => l.working).filter(Boolean) };
  });
  const known = sum(rows.map(r => r.quoted || 0)), without = rows.filter(r => r.actual == null && r.asked);
  const large = r => r.quoted == null || (r.quoted > 0 && r.quoted >= known / 10), lacking = without.filter(large).map(r => r.label), small = without.filter(r => !large(r) && r.quoted > 0).map(r => r.label);
  return { rows, lacking, small, quoted: quote && rows.every(r => !r.asked || r.quoted != null) ? known : null, actual: without.length ? null : sum(rows.map(r => r.actual || 0)),
    left: !over || price == null || !cost || lacking.length ? null : cents(price - sum(rows.map(r => r.actual || 0))) };
}
