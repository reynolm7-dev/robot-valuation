// app engine
// The Orders page's sums: measured minutes a part, how close each order is to being late, what a new order would move,
// the date to promise and which cell can take an order. It never judges "late" itself: it asks orderBook (schedule.mjs),
// handed in as `book`, so this page, Jobs, Production and George always agree. Pure functions, no I/O.
import { plannedAt, localHour, shiftsFor } from './shifts.mjs';
import { partsBetween } from './business.mjs';
import { partFor } from './profit.mjs';
import { stopping, batchOf } from './holds.mjs';

const HOUR = 3600, DAY = 86400;
export const partKey = name => String(name || '').trim().toLowerCase();

// The same walk as schedule(): planned hours from the next whole hour, `rate` parts in each. null when it can't be said.
export function finishAt(parts, rate, { now, cfg, horizonDays = 180 }) {
  if (!(rate > 0)) return null;
  let left = parts;
  for (let t = Math.ceil(now / HOUR) * HOUR; t < now + horizonDays * DAY; t += HOUR) {
    if (!plannedAt(t, cfg)) continue;
    if (left <= rate) return t + left / rate * HOUR;
    left -= rate;
  }
  return null;
}
// Planned seconds between two moments, part hours included.
function plannedSecs(from, to, cfg) {
  let n = 0;
  for (let t = Math.floor(from / HOUR) * HOUR; t < to; t += HOUR) if (plannedAt(t, cfg)) n += Math.min(to, t + HOUR) - Math.max(from, t);
  return n;
}
export const plannedSpare = (from, to, cfg) => Math.max(0, Math.round(plannedSecs(from, to, cfg) / HOUR));

// Parts a planned hour on each of the last 14 whole days with planned hours, and the middle half of them: on half of the
// days the rate was between low and high. null under five such days.
export function dailyRates(hours, { now, cfg, partsPerCycle = 1 }) {
  if (!hours.length) return null;
  const own = shiftsFor(hours, cfg), first = Math.min(...hours.map(h => Date.parse(h.periodFrom) / 1000)), date = t => localHour(t, own.timezone).date, days = new Map();
  const read = new Set(hours.map(h => Math.floor(Date.parse(h.periodFrom) / 1000 / HOUR) * HOUR));
  for (let t = Math.floor(now / HOUR) * HOUR - HOUR; t >= first && days.size <= 14; t -= HOUR) {
    if (!plannedAt(t, own) || !read.has(t)) continue;   // an hour no reading came for says nothing about the pace
    const d = date(t), x = days.get(d) || { n: 0, parts: 0 };
    x.n++; x.parts += partsBetween(hours, t, t + HOUR, partsPerCycle); days.set(d, x);
  }
  days.delete(date(now));
  const rates = [...days.values()].slice(0, 14).map(x => x.parts / x.n).sort((a, b) => a - b);
  if (rates.length < 5) return null;
  const at = q => rates[Math.round(q * (rates.length - 1))];
  return { low: at(0.25), high: at(0.75), days: rates.length };
}

const secs = text => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text}Z`) / 1000;
// Parts an order's count shows at the cell it is on now: all of them, less those made before it was moved.
// What people reported (business.mjs heard) is no count of a cell's.
const here = p => p.said === 'reported' ? 0 : p.made - (p.carried || 0);

// The planned minutes a part has really taken on each cell: from each finished order, its planned time from its start to
// its last part, over its quantity. rows: the order book's jobs. An order with no cell of its own, or one that started
// before the readings do, can't be measured. overlap: another order at that cell ran over the same hours, so the same
// parts counted for both and the figure is lower than the truth.
export function measured(rows, { cfg }) {
  const span = x => [secs(x.job.start), x.p.eta];
  const done = rows.filter(x => x.p.status === 'done' && !x.p.said && x.r && x.r.serial === x.job.robot && x.r.hours.length), by = new Map();
  for (const x of done) {
    const [a, b] = span(x), first = Math.min(...x.r.hours.map(h => Date.parse(h.periodFrom) / 1000));
    if (a < first) continue;
    const took = plannedSecs(a, b, shiftsFor(x.r.hours, cfg)), parts = x.p.qty - (x.p.carried || 0);
    if (!(took > 0) || !(parts > 0)) continue;
    const minutes = took / 60 / parts, key = `${x.r.serial}|${partKey(x.job.name)}`;
    const overlap = rows.some(y => y !== x && y.job.robot === x.job.robot && here(y.p) > 0 && (([c, d]) => c < b && (d == null || y.p.status !== 'done' || d > a))(span(y)));
    const g = by.get(key) || { serial: x.r.serial, part: x.job.name, key: partKey(x.job.name), orders: 0, parts: 0, secs: 0, low: Infinity, high: 0, overlap: false };
    g.orders++; g.parts += parts; g.secs += took; g.low = Math.min(g.low, minutes); g.high = Math.max(g.high, minutes); g.overlap ||= overlap;
    by.set(key, g);
  }
  return [...by.values()].map(({ secs: took, ...g }) => ({ ...g, minutes: took / 60 / g.parts }));
}

// How close an open order is to being late, from the plan's own figures. late: over = planned hours past the due date.
// Else spare = planned hours to spare, and falls = the share the rate can drop before it is late. Hours before its date that a moved
// order in front of it will take are not to spare. null without a finish or a date.
export function margin({ p }, { cfg }) {
  if (p.eta == null || p.due == null) return null;
  if (p.status === 'behind') return { late: true, over: plannedSpare(p.due, p.eta, cfg) };
  const need = p.least ?? p.need;
  return { late: false, spare: Math.max(0, plannedSpare(p.eta, p.due, cfg) - Math.ceil(p.reserved || 0)), falls: need > 0 && p.rate > 0 ? Math.max(0, 1 - need / p.rate) : null };
}

// What one part is worth: the price on the part record, else the site's own figure for a finished part. Never a guess.
export function priceOf(job, parts, eurPerPart) {
  const own = partFor(job, parts)?.price;
  return own > 0 ? { eur: own, from: 'part' } : eurPerPart > 0 ? { eur: eurPerPart, from: 'site' } : null;
}
// The open orders, best paying first: euro a planned hour at their cell, then the most still to be earned. rateOf(row):
// its cell's parts a planned hour. missing: orders with no price or no rate, which stay where the plan has them.
export function bestPaying(open, { parts, eurPerPart, rateOf }) {
  const rows = [], missing = [];
  for (const x of open) {
    const price = priceOf(x.job, parts, eurPerPart), rate = rateOf(x);
    if (!price || !(rate > 0)) missing.push(x.job.name);
    else rows.push({ id: x.job.id, name: x.job.name, hour: price.eur * rate, left: price.eur * x.p.left, price });
  }
  rows.sort((a, b) => b.hour - a.hour || b.left - a.left);
  return { rows, ids: rows.map(x => x.id), missing };
}

// Which cells can take a part: those an order shows have made it, and those on its route. Cells that have made it first,
// then the soonest free. cells: [{ serial, name, free }]. times: measured().
export function cellsFor(name, { rows, cells, parts = [], times = [], job = { name } }) {
  const key = partKey(name), part = partFor(job, parts), on = new Set((part?.route || []).map(s => s.station));
  return cells.map(c => ({ ...c,
    made: rows.some(x => partKey(x.job.name) === key && (x.job.robot === c.serial && here(x.p) > 0 || x.job.before?.some(b => b.robot === c.serial && b.made > 0))),
    route: on.has(c.serial),
    minutes: times.find(t => t.serial === c.serial && t.key === key)?.minutes ?? null }))
    .sort((a, b) => b.made - a.made || b.route - a.route || (a.free ?? Infinity) - (b.free ?? Infinity));
}

// The orders whose finish or lateness differs between two plans.
export function slips(before, after) {
  const was = new Map(before.map(x => [x.job.id, x]));
  return after.flatMap(x => {
    const a = was.get(x.job.id);
    if (!a || x.p.status === 'done') return [];
    const newlyLate = x.p.status === 'behind' && a.p.status !== 'behind', saved = a.p.status === 'behind' && x.p.status !== 'behind';
    const moved = a.p.eta == null || x.p.eta == null ? a.p.eta !== x.p.eta : Math.abs(x.p.eta - a.p.eta) >= HOUR / 2;
    return moved || newlyLate || saved ? [{ id: x.job.id, name: x.job.name, was: a.p.eta, now: x.p.eta, due: x.p.due, late: x.p.status === 'behind', newlyLate, saved }] : [];
  });
}

export const trialOrder = ({ name, qty, robot, now, due = '' }) => ({ id: 'trial', name, qty, robot, start: `${new Date(now * 1000).toISOString().slice(0, 16)}Z`, due });
// The earliest date that can be promised: the first one, saved as the due date, that the plan keeps without making any
// other order late. from: where to start looking (now). null when no date in the next `days` does it.
export function promise(trial, { jobs, book, from, cfg, days = 120 }) {
  const before = book(jobs).jobs;
  for (let k = 0; k <= days; k++) {
    const date = localHour(Math.floor((from + k * DAY) / HOUR) * HOUR, cfg.timezone).date, after = book([{ ...trial, due: date }, ...jobs]).jobs;
    const t = after.find(x => x.job.id === trial.id);
    if (t.p.eta != null && t.p.status !== 'behind' && t.p.eta <= t.p.due && !slips(before, after).some(s => s.newlyLate)) return { date, eta: t.p.eta, before: t.p.before || 0, row: t };
    if (!t.p.paced) return null;
  }
  return null;
}

// An order moved to another cell by a person. Its quantity never changes: `before` keeps what was made on each earlier cell
// and until when, and it counts at the new cell from `start`, which is now or later, so no earlier part there is counted.
// notBefore: the day an order was due to start, kept when it is first moved before that day.
export function moveJob(job, { to, made, now, start = now, from = job.robot }) {
  const had = job.before || [], here = Math.max(0, made - had.reduce((n, b) => n + b.made, 0));
  let before = [...had, { robot: from, made: here, until: now }];
  if (before.length > 6) before = [{ ...before[1], made: before[0].made + before[1].made }, ...before.slice(2)];
  return { ...job, ...(!had.length && secs(job.start) > now && { notBefore: job.start }), robot: to, start: `${new Date(Math.ceil(Math.max(start, now) / 60) * 60000).toISOString().slice(0, 16)}Z`, before };
}
// When an order moved to a cell can start there. min: after every order the cell is still making (now when none).
// start: its turn in that cell's plan, which is what is offered. null when the cell is making an order whose finish
// nobody can say. rows: the plan's jobs now; jobs: the list; book: the plan of another list.
export function moveTurn(job, { to, rows, jobs, book, now, from }) {
  const me = rows.find(x => x.job.id === job.id), making = rows.filter(x => x.r?.serial === to && x.job.id !== job.id && x.p.status !== 'done' && x.p.status !== 'bad' && x.p.made > (x.p.carried || 0));
  if (making.some(x => x.p.eta == null)) return null;
  // An order not yet due to start waits for its day. Once moved, `start` is the last move's time, so the day is notBefore.
  const day = job.before ? secs(job.notBefore) : me.p.made > 0 ? NaN : secs(job.start), planned = day > now ? day : now;
  const min = Math.ceil(Math.max(now, ...making.map(x => x.p.eta)) / 60) * 60, at = Math.max(min, planned);
  const moved = moveJob(job, { to, made: me.p.made, now, start: at, from }), turn = book(jobs.map(j => j.id === job.id ? moved : j)).S.rows.find(r => r.id === job.id)?.start;
  return { min, start: Math.ceil(Math.max(at, turn ?? at) / 60) * 60 };
}

// Why a finished order can't be marked sent: an open quality hold on it or on a batch its checks named (quality.mjs), or holds or
// checks that could not be read. null when it can.
export function sendBlock(id, { holds, inspections = [], unread }) {
  if (unread) return { unread: true };
  const hold = stopping(holds, inspections, id);
  return hold ? { why: hold.why, ...(batchOf(hold.about) && { batch: batchOf(hold.about) }) } : null;
}

// Whether an order has a customer link still running, from the activity log (the links themselves can't be listed).
// null when the log is full, so an older link can't be ruled out.
export function customerLink(activity, id, now) {
  for (const a of activity) {
    if (a.subject !== `job:${id}`) continue;
    if (/^Ended the customer links/.test(a.what)) return false;
    const days = /^Shared .* with the customer for (\d+) days/.exec(a.what)?.[1];
    if (days && a.at + days * DAY > now) return true;
  }
  return activity.length >= 300 ? null : false;
}

// Planned hours since a cell last counted a part. null when it never has.
export function stoppedFor(hours, { now, cfg, partsPerCycle = 1 }) {
  const own = shiftsFor(hours, cfg);
  let n = 0;
  for (let t = Math.ceil(now / HOUR) * HOUR - HOUR, k = 0; k < 14 * 24; k++, t -= HOUR) {
    if (partsBetween(hours, t, t + HOUR, partsPerCycle)) return n;
    if (plannedAt(t, own)) n++;
  }
  return hours.some(h => h.summary?.cycles?.length) ? n : null;
}
export const STOPPED_AFTER = 4;   // planned hours with no part before a cell is called stopped

// The list with a new order in front, kept to 30 as the settings are. Sent orders make room first, then other finished
// ones, never an open one. dropped: what went, to be said. null when all 30 are open.
export function addOrder(list, job, isDone, isSent = j => !!j.sent) {
  const out = [job, ...list], dropped = [];
  for (const goes of [j => isDone(j) && isSent(j), isDone])
    for (let i = out.length - 1; out.length > 30 && i > 0; i--) if (goes(out[i])) dropped.push(...out.splice(i, 1));
  return out.length > 30 ? null : { list: out, dropped };
}

// What needs a person here. Late orders are already in the inbox (command.js), so they are not repeated.
export function attention({ cells = [], unsent = [] }) {
  return [
    ...cells.filter(c => c.stopped >= STOPPED_AFTER && c.orders.length).map(c => ({ id: `orders:stopped:${c.serial}`, source: 'orders', sev: 'crit', name: c.name, title: 'A cell with orders on it has stopped',
      fact: `No part counted in ${c.stopped} planned hours. ${c.orders.join(', ')} ${c.orders.length === 1 ? 'is' : 'are'} waiting on it.`, next: 'See which cell could take the work', href: '#/orders/cells', same: [`${c.serial}:status`] })),
    ...unsent.map(j => ({ id: `orders:send:${j.id}`, source: 'orders', sev: 'warn', name: j.name, title: 'Finished, not marked sent', fact: 'The order was marked finished.', next: 'Mark it sent once it has left', href: `#/job/${encodeURIComponent(j.id)}` })),
  ];
}
