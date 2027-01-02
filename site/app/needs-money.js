// What Budgets and Invoices work from, for their pages (budget-page.js, invoice-page.js), a job's Costs tab and the inbox (areas.js). The rules are in
// engine/budget.js, engine/invoice.js and engine/jobmoney.js. Only an owner or a manager is sent any of it.
import { state, num } from './app.js';
import { recordsOf } from './records.js';
import { KINDS as COSTS_KEPT, load as readCosts, figures, monthRates, placeNames, own } from './needs-profit.js';
import { todayOn } from './buying-rules.js';
import { seesCosts } from './limit.js';
import { monthName } from './engine/profit.js';
import { costRows } from './engine/jobrecord.js';
import { totalOf, kindsOf } from './engine/budget.js';
import { attention as invoiceNeeds } from './engine/invoice.js';
import { plannedOf, judge, monthSpent } from './engine/jobmoney.js';
import { partOf } from './engine/stock.js';

export const KINDS = ['budget', 'invoice', 'purchase', ...COSTS_KEPT];
export const load = readCosts;
export const budgetHref = id => `#/profit/budgets/${encodeURIComponent(id)}`;
const jobs = () => state.data.settings.jobs || [], euro = c => `€${(Math.abs(c) / 100).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const nameFor = b => b.about === 'month' ? monthName(b.ref) : jobs().find(j => j.id === b.ref)?.name || 'An order no longer on the list';
export const jobText = j => `${j.name}${j.ref ? `, order ${j.ref}` : ''}${j.customer ? ` for ${j.customer}` : ''}`;
// What a budget's job or month has cost: { rows: [{ kind, actual }], spent (euro, the known part), gaps: [text], over } or { why } when nothing can be said.
export function spentOn(b, W = figures()) {
  if (b.about === 'month') {
    const by = monthSpent(W.months.find(m => m.month === b.ref)); if (!by) return { why: 'The costs of this month have not been entered on Costs and leases yet.' };
    const rows = Object.entries(by).map(([kind, actual]) => ({ kind, actual })); return sum(b, rows, rows.filter(r => r.actual == null).map(r => `${kindsOf('month')[r.kind]}: not entered for this month`));
  }
  const o = W.orders.find(x => x.id === b.ref); if (!o) return { why: 'The order is no longer on the list, so its cost can’t be worked out.' };
  return o.cost == null ? { why: o.why } : sum(b, costRows({ cost: o }).rows, o.missing);
}
const sum = (b, rows, gaps) => ({ rows, gaps, spent: rows.reduce((n, r) => n + (r.actual ?? r.known ?? 0), 0), over: judge(b.lines, rows) });
// The quote a job came from, at the version that was accepted, as far as it was read.
export const quotedFor = job => job?.quote ? state.data.quotes?.find(q => q.id === job.quote.id)?.versions.find(v => v.version === job.quote.version)?.body || null : null;
export function plannedFor(job, order, W) {
  const day = todayOn(state.data);
  return plannedOf({ order, part: partOf(job, recordsOf(state.data, 'part')), items: recordsOf(state.data, 'item'), rates: W.rates, names: placeNames(), month: monthRates(W, day), date: day });
}
export function needs() {
  if (!seesCosts() || !own()) return [];
  const W = figures(), budgets = recordsOf(state.data, 'budget');
  const put = (b, id, title, fact, next, sev = 'warn') => ({ id: `money:${id}`, source: 'money', sev, name: nameFor(b), title, fact, next, href: budgetHref(b.id) });
  return [
    ...budgets.filter(b => b.state === 'draft' || b.next).map(b => put(b, `approve:${b.id}:${b.next ? b.n + 1 : b.n}`, b.next ? 'A new budget waits for a yes' : 'A budget waits for a yes', `${euro(totalOf(b.next?.lines || b.lines))}${b.next ? `, in place of ${euro(totalOf(b.lines))}` : ''}.`, 'Look at it and approve it')),
    ...budgets.filter(b => b.state === 'approved').flatMap(b => { const s = spentOn(b, W), over = s.over || [], all = over.find(x => !x.kind), top = all || over[0]; if (!top) return [];
      return [put(b, `over:${b.id}:${b.n}`, all ? 'It is over its budget' : `${kindsOf(b.about)[top.kind]} is over its budget`, `${euro(top.spent)} spent against ${euro(top.budget)}, ${euro(top.by)} over${!all && over.length > 1 ? `. ${num(over.length)} kinds of cost are over` : ''}.`, 'See where it went')]; }),
    ...invoiceNeeds({ invoices: recordsOf(state.data, 'invoice'), purchases: recordsOf(state.data, 'purchase'), today: todayOn(state.data) }),
  ];
}
