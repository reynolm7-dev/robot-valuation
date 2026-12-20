// Production scheduling, as a suggestion: the open orders laid over the coming planned hours at the line's own rate,
// earliest due date first, so the site sees when each order should finish and which will be late. Pure functions,
// no I/O. Nothing here changes what a robot runs: the plan is for people to read and decide on.
//
// The rate is finished parts per planned hour over the last 7 days at the last robot on the line (the same tally as
// the scorecard), so breaks, stops and slow cycles are already in it. Planned hours are the shifts on their working
// days (shifts.mjs); with no shifts every hour counts.
import { plannedAt } from './shifts.mjs';

const HOUR = 3600;

// orders: [{ id, name, left, due (seconds or null), started }]. Started orders keep their place at the front.
// Returns { rows: [{ ...order, start, end, late, lateH }], hours: [{ at, id, parts }], lastHour, extraHours }.
// first: order ids a person moved to the front, in that order; they go ahead of everything else.
export function schedule(orders, { now, rate, cfg, horizonDays = 21, first = [] }) {
  const rank = o => { const k = first.indexOf(o.id); return k < 0 ? Infinity : k; };
  const queue = [...orders].filter(o => o.left > 0)
    .sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)) || (b.started ? 1 : 0) - (a.started ? 1 : 0) || (a.due ?? Infinity) - (b.due ?? Infinity) || String(a.name).localeCompare(String(b.name)));
  const rows = [], hours = [];
  if (!(rate > 0)) return { rows: queue.map(o => ({ ...o, start: null, end: null, late: null, lateH: null })), hours, extraHours: null };
  let t = Math.ceil(now / HOUR) * HOUR, k = 0, room = 0, cur = null;
  const stop = now + horizonDays * 86400;
  for (const o of queue) {
    let left = o.left, start = null;
    while (left > 0 && t < stop) {
      if (room <= 0) { while (t < stop && !plannedAt(t, cfg)) t += HOUR; if (t >= stop) break; room = rate; cur = t; t += HOUR; }
      const take = Math.min(left, room);
      if (start == null) start = cur + (1 - room / rate) * HOUR;
      left -= take; room -= take;
      hours.push({ at: cur, id: o.id, parts: take });
      if (left <= 0) { const end = cur + (1 - room / rate) * HOUR; rows.push(finish(o, start, end)); }
    }
    if (left > 0) rows.push({ ...o, start, end: null, late: true, lateH: null, beyond: true });
    k++;
  }
  // Extra planned hours that would bring the last late order in on time, at the same rate: the hours of work past
  // its due date, counted as working hours, not clock hours.
  const lateRows = rows.filter(r => r.late && Number.isFinite(r.due));
  const extraHours = lateRows.length ? Math.max(...lateRows.map(r => hours.filter(h => h.at >= r.due && rows.findIndex(x => x.id === h.id) <= rows.indexOf(r)).length)) : 0;
  return { rows, hours, extraHours };
}
function finish(o, start, end) {
  const late = Number.isFinite(o.due) && end > o.due;
  return { ...o, start, end, late, lateH: late ? (end - o.due) / HOUR : 0 };
}

// The orders the demo factories run, placed around the end of their data so they read the same on every visit.
export function demoJobs(end, { perDay }) {
  const day = 86400, d = n => new Date((end + n * day) * 1000).toISOString().slice(0, 10), r = n => Math.round(n * perDay / 50) * 50;
  return [
    { id: 'demo-j1', name: 'Flange housings', customer: 'Customer A', qty: r(5), start: `${d(-4)}T06:00`, due: d(2) },
    { id: 'demo-j2', name: 'Bearing caps', customer: 'Customer B', qty: r(2.5), start: `${d(1)}T06:00`, due: d(5) },
    { id: 'demo-j3', name: 'Mounting brackets', customer: 'Customer C', qty: r(1.6), start: `${d(1)}T06:00`, due: d(4) },
    { id: 'demo-j4', name: 'Shaft collars', customer: 'Customer A', qty: r(3), start: `${d(2)}T06:00`, due: d(10) },
    { id: 'demo-j5', name: 'Cover plates', customer: 'Customer D', qty: r(4), start: `${d(-12)}T06:00`, due: d(-6) },
  ];
}
