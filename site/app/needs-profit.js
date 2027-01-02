// What Profit works from, for its page and the inbox (areas.js). A robot's cost an hour is the Financials figure, asked for,
// not worked again.
import { state, dataEnd, nameOf, jobRows, ppc } from './app.js';
import { allRows, costsOf, labourRate } from './command.js';
import { recordsOf } from './records.js';
import { readPrices } from './quotes.js';
import { loadPlan } from './plans.js';
import { beganAt } from './engine/stepwork.js';
import { seesCosts } from './limit.js';
import { shareParts, monthHours, costOrders, attention, monthBefore, monthSpend, monthName } from './engine/profit.js';

export const KINDS = ['cost', 'agreement', 'case', 'part', 'item', 'stock-move', 'invoice'];
// Before figures(): an order's agreed price is in its quote, and the hours people typed are with the plan.
export const load = data => Promise.all([readPrices(data), data.plan === undefined ? loadPlan(data) : null]);
export const own = () => !!(state.data.demo || state.data.keeps);   // whether this site can hold the page's own records
export const lineOf = serial => state.data.settings.lineOf?.[serial] || null;
const machineNames = data => Object.fromEntries((data.machines || []).map(h => [h.machine?.id, h.machine?.name]));
export const placeNames = () => ({ ...machineNames(state.data), ...Object.fromEntries(state.robots.map(r => [r.serial, nameOf(r)])) });
// Wages and the factory's other costs for an hour of cell time, from the newest month before this day; null where a cost was not entered.
export function monthRates(W, day) {
  const m = monthBefore(W.months, day.slice(0, 7)), an = keys => !m || !(W.cellHoursAMonth > 0) || keys.some(k => m[k] === undefined || m[k] === '') ? null : keys.reduce((n, k) => n + +m[k], 0) * monthSpend(m).share / 100 / W.cellHoursAMonth;
  return m && { name: monthName(m.month), labour: an(['wages']), overhead: an(['rent', 'outside', 'other']) };
}
export function figures() {
  // A real site's now is today, so a silent robot doesn't stop the clock; a demo's is the end of its data.
  const data = state.data, end = data.demo ? dataEnd() : Date.now() / 1000, robots = state.robots.map(r => ({ serial: r.serial, name: nameOf(r), hours: r.hours, cfg: state.site, line: lineOf(r.serial) }));
  const jobs = jobRows(), parts = recordsOf(data, 'part'), items = recordsOf(data, 'item');
  // The cost of a robot's planned hour, as Financials has it.
  const all = state.robots.length ? allRows() : { rows: [] }, per = state.robots.length ? costsOf(all.rows).per : [];
  const rates = Object.fromEntries(per.map(x => [x.row.id, { perHour: x.perHour, typical: x.typical.price || x.typical.run }]));
  const cellHoursAMonth = monthHours(robots, end);
  const months = recordsOf(data, 'cost'), agreements = recordsOf(data, 'agreement'), cases = recordsOf(data, 'case');
  const at = s => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s}Z`) / 1000;
  // An order with no start written down began when people say its first step did.
  const counted = jobs.map(j => { const set = at(j.job.start || ''), from = set <= end ? set : beganAt(data.plan?.work, j.job.id); return { job: j.job, made: j.p.made || 0, ...(j.p.carried && { carried: j.p.carried }), ...(j.p.said && { said: j.p.said }), status: j.p.status, from, to: j.p.status === 'done' ? j.p.eta : end }; });
  const orders = shareParts(counted, robots, ppc(), end);
  const costed = costOrders(orders, { robots, rates, parts, items, moves: recordsOf(data, 'stock-move'), months, cellHoursAMonth, eurPerPart: +data.settings.eurPerPart || null, stations: machineNames(data), work: data.plan?.work || null, labour: { perHour: labourRate(), typical: !(+data.settings.labourEurPerHour > 0 || +data.settings.money?.labourEurPerHour > 0) }, bills: recordsOf(data, 'invoice'), quotes: data.quotes, seesPrices: seesCosts(data) });
  return { data, end, robots, rates, orders: costed, months, agreements, cases, cellHoursAMonth, lines: [...new Set(Object.values(data.settings.lineOf || {}))] };
}
// A site that can't keep factory costs isn't asked for them.
export const needsOf = W => attention({ orders: W.orders, agreements: W.agreements, months: W.months, now: W.end }).filter(n => own() || !n.id.startsWith('profit:month:'));
// A finished order's price can't be changed any more: Profit shows what it lost, and the inbox leaves it out.
export const needs = () => { if (!seesCosts()) return []; const W = figures(), over = new Set(W.orders.filter(o => o.status === 'done').map(o => `profit:order:${o.id}`)); return needsOf(W).filter(n => !over.has(n.id)); };
