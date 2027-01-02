// app engine
// What a job was quoted, budgeted, planned, committed and has cost, side by side by kind of cost (the job's Costs tab). Pure functions, no I/O.
//   quoted     the version of the quote that was accepted          budget     what an owner or a manager approved (budget.mjs)
//   planned    the released plan's minutes and the part's recipe, at the factory's own rates
//   committed  ordered from a supplier for this job, and not come yet: it falls as goods come, so nothing is in two places
//   actual     costOrders() (profit.mjs)
// They are five answers to five questions and are never added together. What is not known is null, never 0.
import { draftLines, KINDS } from './quote.mjs';
import { costRows } from './jobrecord.mjs';
import { stillToCome } from './stock.mjs';
import { overBudget } from './budget.mjs';
import { COSTS } from './profit.mjs';

const cents = v => Math.round(v * 100) / 100, sum = l => cents(l.reduce((n, v) => n + v, 0));
// order: the job in the released plan, { qty, steps: [{ station, minutes }] }. The rest is as draftLines has it. The steps are the plan's, not the part's route now.
export const plannedOf = ({ order, part, ...rest }) => part && order?.steps?.length ? draftLines({ ...rest, part: { ...part, route: order.steps.map(s => ({ station: s.station, minutes: s.minutes })) }, qty: order.qty, times: [] })
  .map(l => ({ ...l, source: l.source?.replace('from the part\'s route', 'from the released plan') ?? null })) : null;
// purchases null: could not be read. needs: the items the job is made from. loose: open orders for one of them that name no job.
export function committedOf(job, purchases, needs = []) {
  if (!purchases) return { eur: null, orders: [], loose: 0 };
  const open = purchases.filter(p => p.state === 'ordered' && stillToCome(p) > 0), mine = open.filter(p => p.job === job);
  return { eur: mine.some(p => p.cost == null || p.cost === '') ? null : sum(mine.map(p => stillToCome(p) * p.cost + (p.delivery || 0) * stillToCome(p) / p.qty)), orders: mine, loose: open.filter(p => !p.job && needs.includes(p.item)).length };
}
// Euro by kind from lines of cents; a kind with one line not known is not known.
const byKind = lines => { const out = {}; for (const l of lines || []) out[l.kind] = l.cents == null || out[l.kind] === null ? null : cents((out[l.kind] || 0) + l.cents / 100); return out; };
export function fiveFigures({ quote, budget, planned, committed, cost, price, over }) {
  const B = byKind(budget), P = byKind(planned), also = [...Object.keys(B), ...Object.keys(P)], R = costRows({ quote, cost, price, over, also });
  const rows = R.rows.map(r => ({ ...r, budget: B[r.kind] ?? null, planned: P[r.kind] ?? null, committed: r.kind === 'material' ? committed.eur : null }));
  const all = (k, on) => on && rows.every(r => r[k] != null || (k === 'quoted' ? !r.asked : r.quoted == null && r.actual == null && !(r.kind in P))) ? sum(rows.map(r => r[k] ?? 0)) : null;
  return { ...R, rows, totals: { quoted: R.quoted, budget: budget ? sum(Object.values(B)) : null, planned: all('planned', !!planned), committed: committed.eur, actual: R.actual, known: cost ? sum(rows.map(r => r.known ?? 0)) : null },
    over: budget ? judge(budget, rows) : [] };
}
// While nobody typed hours, a job's wages are in its share of the month's costs, so labour and overhead can only be judged together.
const mixed = rows => rows.some(r => r.kind === 'labour' && r.actual == null) && rows.some(r => r.kind === 'overhead' && r.actual != null);
export function judge(lines, rows) {
  const labour = lines.find(l => l.kind === 'labour')?.cents || 0, on = mixed(rows) && labour ? [...lines.filter(l => l.kind !== 'labour' && l.kind !== 'overhead'), { kind: 'overhead', cents: labour + (lines.find(l => l.kind === 'overhead')?.cents || 0) }] : lines;
  return overBudget(on, Object.fromEntries(rows.map(r => [r.kind, r.actual ?? r.known ?? null])));
}
// A month of factory costs as typed on Profit: euro by kind, null where nothing was entered. null for a month nobody entered.
export const monthSpent = m => m ? Object.fromEntries(COSTS.map(([k]) => [k, m[k] === undefined || m[k] === '' || m[k] === null ? null : +m[k]])) : null;
// Scrap and rework as reported at its steps. eur: the material in the scrapped parts, null when an item has no cost. It is a part of what the job took, never added to it.
export function lostAt(job, work, part, items) {
  const last = new Map(); for (const w of work || []) if (w.job === job && !(last.get(w.step)?.n > w.n)) last.set(w.step, w);
  if (!last.size) return null;
  const at = f => [...last.values()].reduce((n, w) => n + (w[f] || 0), 0), scrap = at('scrap'), each = (part?.material || []).map(m => { const c = items.find(i => i.id === m.item)?.cost; return c == null || c === '' ? null : m.qty * c; });
  return { scrap, waiting: at('rework'), mended: at('mended'), eur: !each.length || each.includes(null) ? null : cents(scrap * sum(each)) };
}
// What to carry into the next quote: the kind whose actual was furthest from what was quoted. null until the job is made, or when nothing can be compared.
// With no hours typed the wages are in the overhead, so labour and overhead are then compared as one.
export function lesson(rows, over) {
  if (!over) return null;
  const at = k => rows.find(r => r.kind === k), both = mixed(rows) && at('labour')?.quoted != null && at('overhead')?.quoted != null, quoted = both ? sum([at('labour').quoted, at('overhead').quoted]) : 0;
  const list = rows.filter(r => r.diff && !(r.kind === 'overhead' && mixed(rows))); if (both) list.push({ kind: 'overhead', label: 'Labour and overhead', quoted, actual: at('overhead').actual, diff: cents(at('overhead').actual - quoted) });
  return list.filter(r => r.diff).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0] || null;
}
export const kindLabel = k => KINDS[k];
