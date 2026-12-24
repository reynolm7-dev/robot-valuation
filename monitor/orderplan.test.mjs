import test from 'node:test';
import assert from 'node:assert/strict';
import { finishAt, plannedSpare, dailyRates, measured, margin, priceOf, bestPaying, cellsFor, slips, promise, moveJob, stoppedFor, addOrder, trialOrder, attention } from './orderplan.mjs';
import { orderBook, pace } from './schedule.mjs';
import { jobProgress } from './business.mjs';
import { siteSettings } from './shifts.mjs';

const H = 3600, D = 86400, MON = Date.parse('2026-12-07T06:00:00Z') / 1000;   // a Monday, 06:00 UTC
const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
const planned = t => ((t / H) % 24) >= 6 && ((t / H) % 24) < 14 && new Date(t * 1000).getUTCDay() % 6 > 0;
const making = (a, b, perHour) => { const out = []; for (let t = a; t < b; t += H) { const n = planned(t) ? typeof perHour === 'function' ? perHour(t) : perHour : 0;
  out.push({ periodFrom: new Date(t * 1000).toISOString(), periodTo: new Date((t + H) * 1000).toISOString(), summary: { cycles: Array.from({ length: n }, (_, i) => [t + i * H / n, 30]) } }); } return out; };
const iso = t => new Date(t * 1000).toISOString().slice(0, 16), date = t => iso(t).slice(0, 10);
const now = MON + 14 * D + 8 * H;   // Monday 14:00, two weeks in
const R = { serial: 'R', hours: making(MON, now, 100) }, Q = { serial: 'Q', hours: making(MON, now, 50) };
const rowsOf = (jobs, robots = [R, Q], at = now) => jobs.map(job => { const r = robots.find(x => x.serial === job.robot); return { job, r, p: r ? jobProgress(job, r.hours, { now: at }) : { made: 0, qty: job.qty, status: 'waiting', note: 'No robot' } }; });
const book = (jobs, first = []) => orderBook(rowsOf(jobs), { now, first, paceOf: r => pace(r.hours, { now, cfg }) });

test('a finish worked out on its own matches the plan the pages show', () => {
  const k = book([{ id: 'a', name: 'A', qty: 2000, robot: 'R', start: iso(now + H), due: date(now + 3 * D) }]);
  assert.equal(finishAt(2000, pace(R.hours, { now, cfg }).rate, { now, cfg }), k.jobs[0].p.eta);
  assert.equal(finishAt(100, 0, { now, cfg }), null);
  assert.equal(finishAt(1e9, 100, { now, cfg }), null, 'past the end of the plan');
});

test('spare planned hours between a finish and a due date; nights and weekends do not count', () => {
  const fri = MON + 4 * D + 6 * H;   // Friday 12:00
  assert.equal(plannedSpare(fri, MON + 7 * D + 3 * H, cfg), 5);   // two on Friday, three on Monday
  assert.equal(plannedSpare(fri, fri - H, cfg), 0);
});

test('the daily rate over recent working days gives a low and a high; a short history gives none', () => {
  const uneven = { hours: making(MON, now, t => new Date(t * 1000).getUTCDate() % 2 ? 80 : 120) };
  const d = dailyRates(uneven.hours, { now, cfg });
  assert.equal(d.low, 80); assert.equal(d.high, 120); assert.equal(d.days, 10);
  assert.equal(dailyRates(making(now - 2 * D, now, 100), { now, cfg }), null);
});

test('measured minutes a part, from finished orders, at the order\'s own cell', () => {
  const jobs = [{ id: 'a', name: 'Bracket', qty: 800, robot: 'R', start: iso(MON + 7 * D) }, { id: 'b', name: 'bracket ', qty: 400, robot: 'R', start: iso(MON + 9 * D) },
    { id: 'c', name: 'Lid', qty: 100, robot: 'gone', start: iso(MON) }, { id: 'd', name: 'Cap', qty: 100000, robot: 'Q', start: iso(MON) }];
  const m = measured(rowsOf(jobs), { cfg });
  assert.equal(m.length, 1, 'no cell of its own, or not finished: nothing to measure');
  assert.equal(m[0].serial, 'R'); assert.equal(m[0].orders, 2); assert.equal(m[0].parts, 1200);
  assert.ok(Math.abs(m[0].minutes - 0.6) < 0.01, `${m[0].minutes}`);   // 100 an hour
  assert.equal(m[0].overlap, false);
  const both = measured(rowsOf([jobs[0], { ...jobs[1], name: 'Other', start: jobs[0].start }]), { cfg });
  assert.ok(both.every(x => x.overlap), 'two orders over the same hours count the same parts');
});

test('how close an order is to being late', () => {
  const [a, b] = book([{ id: 'a', name: 'A', qty: 800, robot: 'R', start: iso(now + H), due: date(now + 2 * D) }, { id: 'b', name: 'B', qty: 3000, robot: 'R', start: iso(now + H), due: date(now + 3 * D) }]).jobs;
  const ma = margin(a, { cfg }), mb = margin(b, { cfg });
  assert.equal(ma.late, false); assert.equal(ma.spare, 8); assert.equal(ma.falls, 0.5, '800 of the 1,600 it could make by then');
  assert.equal(mb.late, true); assert.equal(mb.over, 14);   // 3,800 parts, 38 hours, 24 planned before the due date
  assert.equal(margin({ p: { status: 'waiting', eta: null } }, { cfg }), null);
});

test('a price comes from the part, else the site\'s figure, else there is none', () => {
  const parts = [{ id: 'p1', name: 'Bracket', price: 4 }, { id: 'p2', name: 'Lid', price: null }];
  assert.deepEqual(priceOf({ name: 'x', part: 'p1' }, parts, 2), { eur: 4, from: 'part' });
  assert.deepEqual(priceOf({ name: ' bracket' }, parts, null), { eur: 4, from: 'part' });
  assert.deepEqual(priceOf({ name: 'Lid' }, parts, 2), { eur: 2, from: 'site' });
  assert.equal(priceOf({ name: 'Lid' }, parts, null), null);
});

test('best paying first ranks by euro a planned hour, then by what is left to earn; an order with no price is named', () => {
  const rows = book([{ id: 'a', name: 'A', qty: 500, robot: 'R', start: iso(now + H), due: date(now + D) }, { id: 'b', name: 'B', qty: 900, robot: 'R', start: iso(now + H) },
    { id: 'c', name: 'C', qty: 100, robot: 'R', start: iso(now + H) }, { id: 'd', name: 'D', qty: 100, robot: 'R', start: iso(now + H) }]).jobs;
  const parts = [{ id: '1', name: 'A', price: 1 }, { id: '2', name: 'B', price: 1 }, { id: '3', name: 'C', price: 5 }];
  const best = bestPaying(rows, { parts, eurPerPart: null, rateOf: () => 100 });
  assert.deepEqual(best.ids, ['c', 'b', 'a']);
  assert.deepEqual(best.rows.map(x => [x.hour, x.left]), [[500, 500], [100, 900], [100, 500]]);
  assert.deepEqual(best.missing, ['D']);
});

test('cells that have made a part, or are on its route, with when they are free', () => {
  const rows = rowsOf([{ id: 'a', name: 'Bracket', qty: 800, robot: 'R', start: iso(MON + 7 * D) }, { id: 'b', name: 'Lid', qty: 100, robot: 'Q', start: iso(MON) }]);
  const cells = [{ serial: 'R', name: 'Cell 1', free: now }, { serial: 'Q', name: 'Cell 2', free: now + D }, { serial: 'S', name: 'Cell 3', free: null }];
  const c = cellsFor('bracket', { rows, cells, parts: [{ id: 'p', name: 'Bracket', route: [{ station: 'Q' }, { station: 'm-press' }] }], times: measured(rows, { cfg }) });
  assert.deepEqual(c.map(x => [x.serial, x.made, x.route, x.minutes != null]), [['R', true, false, true], ['Q', false, true, false], ['S', false, false, false]]);
});

test('what moves when an order is added, and the earliest date to promise makes nothing else late', () => {
  const jobs = [{ id: 'a', name: 'A', qty: 800, robot: 'R', start: iso(now + H), due: date(now + D) }, { id: 'b', name: 'B', qty: 800, robot: 'R', start: iso(now + H), due: date(now + 4 * D) }];
  const trial = trialOrder({ name: 'Rush', qty: 800, robot: 'R', now });
  const tight = [{ ...trial, due: date(now + D) }, ...jobs];
  const s = slips(book(jobs).jobs, book(tight).jobs);
  assert.deepEqual(s.map(x => x.id), ['b']); assert.ok(s[0].now > s[0].was); assert.equal(s[0].newlyLate, false);
  const p = promise(trial, { jobs, book, from: now, cfg });
  assert.equal(p.date, date(now + 2 * D), 'ahead of B, which still has a day to spare');
  const k = book([{ ...trial, due: p.date }, ...jobs]);
  assert.ok(k.jobs.every(j => j.p.status !== 'behind'));
  assert.equal(promise({ ...trial, robot: 'none' }, { jobs, book, from: now, cfg }), null);
});

test('moving an order keeps what was made and counts the rest at the new cell', () => {
  const job = { id: 'a', name: 'A', qty: 1000, robot: 'R', start: '2026-12-14T06:00', due: '2026-12-30' };
  const moved = moveJob(job, { to: 'Q', made: 300, now });
  assert.equal(moved.robot, 'Q'); assert.equal(moved.qty, 700); assert.equal(moved.start, `${iso(now)}Z`); assert.deepEqual(moved.moved, [{ from: 'R', made: 300, at: now }]);
  assert.equal(moveJob(moved, { to: 'R', made: 0, now: now + D }).start, moved.start, 'nothing made: only the cell changes');
});

test('a cell that has counted nothing for planned hours is stopped; nights and weekends are not', () => {
  assert.equal(stoppedFor(R.hours, { now, cfg }), 0);
  assert.equal(stoppedFor(R.hours, { now: now + 2 * D - 8 * H + 5 * H, cfg }), 13);
  assert.equal(stoppedFor(R.hours, { now: MON + 12 * D + 12 * H, cfg }), 0, 'a Saturday');
  assert.equal(stoppedFor([], { now, cfg }), null);
});

test('adding an order keeps the list to thirty without dropping an open one', () => {
  const list = Array.from({ length: 30 }, (_, i) => ({ id: `${i}` }));
  assert.equal(addOrder(list, { id: 'n' }, () => false), null);
  const out = addOrder(list, { id: 'n' }, j => j.id === '29');
  assert.equal(out.length, 30); assert.equal(out[0].id, 'n'); assert.ok(!out.some(j => j.id === '29'));
});

test('what needs a person: a stopped cell with orders on it, and finished orders not yet sent', () => {
  const items = attention({ cells: [{ serial: 'R', name: 'Cell 1', stopped: 6, orders: ['A', 'B'] }, { serial: 'Q', name: 'Cell 2', stopped: 9, orders: [] }], unsent: [{ id: 'j1', name: 'Lid' }] });
  assert.deepEqual(items.map(x => [x.id, x.source, x.sev]), [['orders:stopped:R', 'orders', 'crit'], ['orders:send:j1', 'orders', 'warn']]);
  assert.match(items[0].fact, /6 planned hours/);
});
