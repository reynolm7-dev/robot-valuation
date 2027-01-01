// What Profit works from, for its page and the inbox (areas.js). A robot's cost an hour is the Financials figure, asked for,
// not worked again.
import { state, dataEnd, nameOf, jobRows, ppc } from './app.js';
import { allRows, costsOf } from './command.js';
import { recordsOf } from './records.js';
import { readPrices } from './quotes.js';
import { seesCosts } from './limit.js';
import { shareParts, monthHours, costOrders, attention } from './engine/profit.js';

export const KINDS = ['cost', 'agreement', 'case', 'part', 'item', 'stock-move'];
export const load = readPrices;   // before figures(): an order's agreed price is in its quote
export const own = () => !!(state.data.demo || state.data.keeps);   // whether this site can hold the page's own records
export const lineOf = serial => state.data.settings.lineOf?.[serial] || null;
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
  const counted = jobs.map(j => { const from = at(j.job.start || ''); return { job: j.job, made: j.p.made || 0, ...(j.p.carried && { carried: j.p.carried }), ...(j.p.said && { said: j.p.said }), status: j.p.status, from: from <= end ? from : null, to: j.p.status === 'done' ? j.p.eta : end }; });
  const orders = shareParts(counted, robots, ppc(), end);
  const stations = Object.fromEntries((data.machines || []).map(h => [h.machine?.id, h.machine?.name]));
  const costed = costOrders(orders, { robots, rates, parts, items, moves: recordsOf(data, 'stock-move'), months, cellHoursAMonth, eurPerPart: +data.settings.eurPerPart || null, stations, quotes: data.quotes, seesPrices: seesCosts(data) });
  return { data, end, robots, rates, orders: costed, months, agreements, cases, cellHoursAMonth, lines: [...new Set(Object.values(data.settings.lineOf || {}))] };
}
// A site that can't keep factory costs isn't asked for them.
export const needsOf = W => attention({ orders: W.orders, agreements: W.agreements, months: W.months, now: W.end }).filter(n => own() || !n.id.startsWith('profit:month:'));
// A finished order's price can't be changed any more: Profit shows what it lost, and the inbox leaves it out.
export const needs = () => { if (!seesCosts()) return []; const W = figures(), over = new Set(W.orders.filter(o => o.status === 'done').map(o => `profit:order:${o.id}`)); return needsOf(W).filter(n => !over.has(n.id)); };
