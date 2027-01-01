import test from 'node:test';
import assert from 'node:assert/strict';
import { finishAt, plannedSpare, dailyRates, measured, margin, priceOf, bestPaying, cellsFor, slips, promise, moveJob, moveTurn, sendBlock, customerLink, stoppedFor, addOrder, trialOrder, attention } from './orderplan.mjs';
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
  // Hours no readings came for say nothing about the pace: they are left out, not counted as no parts.
  const from = h => Date.parse(h.periodFrom) / 1000, gap = making(MON, now, 100).filter(h => from(h) < MON + 9 * D || from(h) > MON + 10 * D + 4 * H);
  const g = dailyRates(gap, { now, cfg });
  assert.equal(g.low, 100); assert.ok(g.days < 10, `${g.days}`);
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

// Two cells at 100 parts a planned hour. Q is busy with B; A is moved there from R.
const R2 = { serial: 'R', hours: making(MON, now, 100) }, Q2 = { serial: 'Q', hours: making(MON, now, 100) };
const later = at => [R2, { serial: 'Q', hours: making(MON, at, 100) }];
const bookAt = (jobs, at = now, robots = [R2, Q2]) => orderBook(rowsOf(jobs, robots, at), { now: at, paceOf: r => pace(r.hours, { now: at, cfg }) });
const byId = (k, id) => k.jobs.find(j => j.job.id === id);
const running = { id: 'b', name: 'B', qty: 3000, robot: 'Q', start: iso(now - 8 * H), due: date(now + 4 * D) };

test('a moved order keeps its quantity, and what was made earlier still counts', () => {
  const job = { id: 'a', name: 'A', qty: 5000, robot: 'R', start: iso(now - 24 * H - 8 * H - 2 * D), due: date(now + 9 * D) };
  const made = jobProgress(job, R2.hours, { now }).made, moved = moveJob(job, { to: 'Q', made, now, start: now + 30 });
  assert.equal(moved.qty, 5000); assert.equal(moved.robot, 'Q'); assert.deepEqual(moved.before, [{ robot: 'R', made, until: now }]);
  assert.equal(moved.start, `${iso(now + 60)}Z`, 'rounded up to the next minute');
  const p = jobProgress(moved, Q2.hours, { now: now + H });
  assert.equal(p.made, made); assert.equal(p.qty, 5000); assert.equal(p.left, 5000 - made); assert.equal(p.share, made / 5000);
  const wait = jobProgress(moveJob(job, { to: 'Q', made, now, start: now + 2 * D }), Q2.hours, { now });
  assert.deepEqual([wait.made, wait.share, wait.started, wait.status, wait.from], [made, made / 5000, true, 'waiting', now + 2 * D]);
  assert.equal(moveJob(job, { to: 'Q', made, now, start: now - 9 * D }).start, `${iso(now)}Z`, 'never in the past');
});

test('an order moved before anything was made counts none of the new cell\'s earlier parts', () => {
  const c = { id: 'c', name: 'C', qty: 600, robot: 'R', start: iso(MON + 10 * D), due: date(now + 4 * D) };
  const moved = moveJob(c, { to: 'Q', made: 0, now, start: now });
  const p = jobProgress(moved, Q2.hours, { now });
  assert.equal(p.made, 0); assert.notEqual(p.status, 'done'); assert.equal(moved.qty, 600);
});

test('moved to a busy cell, it starts after the order being made there, and the parts stay apart', () => {
  const a = { id: 'a', name: 'A', qty: 5000, robot: 'R', start: iso(now - 8 * H), due: date(now + 1 * D) };
  const was = bookAt([a, running]), turn = moveTurn(a, { to: 'Q', rows: was.jobs, jobs: [a, running], book: j => bookAt(j), now, from: 'R' });
  assert.equal(turn.min, byId(was, 'b').p.eta, 'after B'); assert.ok(turn.start >= turn.min);
  const moved = moveJob(a, { to: 'Q', made: byId(was, 'a').p.made, now, start: turn.start }), after = bookAt([moved, running]);
  assert.equal(byId(after, 'b').p.eta, byId(was, 'b').p.eta, 'B is not pushed back, though A has parts made and an earlier date');
  const at = now + 2 * D - 4 * H, then = bookAt([moved, running], at, later(at));
  assert.equal(byId(then, 'a').p.made, byId(was, 'a').p.made, 'B\'s parts are not counted to A while A waits');
});

test('the plan does not finish a moved order before the moment it starts', () => {
  const c = { id: 'c', name: 'C', qty: 600, robot: 'R', start: iso(MON + 10 * D), due: date(now + 9 * D) };
  const start = now + 3 * D - 8 * H, k = bookAt([moveJob(c, { to: 'Q', made: 0, now, start })]);   // Thursday 06:00
  assert.equal(byId(k, 'c').p.eta, start + 6 * H);
  assert.equal(k.S.rows[0].start, start);
});

test('with the new cell stopped, the moment it is free is not known', () => {
  const still = j => orderBook(rowsOf(j, [R2, Q2]), { now, paceOf: r => ({ ...pace(r.hours, { now, cfg }), rate: r.serial === 'Q' ? 0 : 100 }) });
  const c = { id: 'c', name: 'C', qty: 600, robot: 'R', start: iso(now + H), due: '' }, k = still([c, running]);
  assert.equal(moveTurn(c, { to: 'Q', rows: k.jobs, jobs: [c, running], book: still, now, from: 'R' }), null);
});

test('moving again adds only what that cell made, and the record of earlier cells is bounded', () => {
  let job = { id: 'a', name: 'A', qty: 100, robot: 'R', start: iso(now - H), due: '' };
  for (let i = 1; i <= 9; i++) job = moveJob(job, { to: `C${i}`, made: i * 2, now: now + i * H, start: now + i * H });
  assert.ok(job.before.length <= 6); assert.equal(job.before.reduce((n, b) => n + b.made, 0), 18); assert.equal(job.qty, 100);
});

test('moving a waiting order again does not keep the first move\'s wait, but does keep the day it was due to start', () => {
  const j = { id: 'c', name: 'C', qty: 600, robot: 'R', start: iso(now - H), due: '' };
  const once = moveJob(j, { to: 'Q', made: 0, now, start: now + 5 * D });
  const t = moveTurn(once, { to: 'S', rows: [{ job: once, p: { made: 0 } }], jobs: [once], book: () => ({ S: { rows: [] } }), now, from: 'Q' });
  assert.deepEqual([t.min, t.start], [now, now]);
  const day = now + 3 * D, ahead = { ...j, start: iso(day) }, moved = moveJob(ahead, { to: 'Q', made: 0, now, start: day + 2 * D });
  assert.equal(moveTurn(moved, { to: 'S', rows: [{ job: moved, p: { made: 0 } }], jobs: [moved], book: () => ({ S: { rows: [] } }), now, from: 'Q' }).start, day);
});

test('a moved order measures and marks each cell by its own parts only', () => {
  const job = { id: 'a', name: 'A', qty: 1000, robot: 'R', start: iso(MON + 7 * D), before: [{ robot: 'Q', made: 200, until: MON + 7 * D }] };
  const rows = rowsOf([job]), m = measured(rows, { cfg });
  assert.equal(m[0].parts, 800); assert.ok(Math.abs(m[0].minutes - 0.6) < 0.01);
  const cells = [{ serial: 'R', name: 'R', free: now }, { serial: 'Q', name: 'Q', free: now }];
  const waiting = rowsOf([{ ...job, start: iso(now + D) }]);
  assert.deepEqual(cellsFor('A', { rows: waiting, cells }).map(c => [c.serial, c.made]), [['Q', true], ['R', false]]);
});

test('an order on hold, or whose holds could not be read, cannot be sent', () => {
  assert.deepEqual(sendBlock('a', { holds: [], unread: false }), null);
  assert.deepEqual(sendBlock('a', { holds: [{ about: 'order:a', open: true, why: 'Burr' }], unread: false }), { why: 'Burr' });
  assert.deepEqual(sendBlock('a', { holds: [], unread: true }), { unread: true });
  // A hold on a batch holds every order that had parts of it checked, whichever of its checks named the batch.
  const inspections = [{ id: 'i1', order: 'a', at: 1, good: 5, batch: '' }, { id: 'i2', order: 'a', at: 2, good: 5, batch: 'M-7' }, { id: 'i3', order: 'b', at: 3, good: 5, batch: 'M-8' }], batch = { about: 'batch:M-7', open: true, why: 'Scratched' };
  assert.deepEqual(sendBlock('a', { holds: [batch], inspections }), { why: 'Scratched', batch: 'M-7' }); assert.equal(sendBlock('b', { holds: [batch], inspections }), null);
  assert.equal(sendBlock('a', { holds: [{ ...batch, open: false }], inspections }), null);
});

test('whether an order has a customer link, as far as the activity log shows', () => {
  const e = (at, what) => ({ at, what, subject: 'job:a' });
  assert.equal(customerLink([e(now - D, 'Shared A with the customer for 30 days')], 'a', now), true);
  assert.equal(customerLink([e(now - H, 'Ended the customer links to A'), e(now - D, 'Shared A with the customer for 30 days')], 'a', now), false);
  assert.equal(customerLink([e(now - 40 * D, 'Shared A with the customer for 30 days')], 'a', now), false);
  assert.equal(customerLink([], 'a', now), false);
  assert.equal(customerLink(Array(300).fill({ at: now, what: 'x', subject: 'site' }), 'a', now), null, 'a full log cannot rule it out');
});

test('a cell that has counted nothing for planned hours is stopped; nights and weekends are not', () => {
  assert.equal(stoppedFor(R.hours, { now, cfg }), 0);
  assert.equal(stoppedFor(R.hours, { now: now + 2 * D - 8 * H + 5 * H, cfg }), 13);
  assert.equal(stoppedFor(R.hours, { now: MON + 12 * D + 12 * H, cfg }), 0, 'a Saturday');
  assert.equal(stoppedFor([], { now, cfg }), null);
});

test('adding an order keeps the list to thirty: sent orders make room first, never an open one, and it says which', () => {
  const list = Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, name: `N${i}` }));
  assert.equal(addOrder(list, { id: 'n' }, () => false), null);
  const out = addOrder(list, { id: 'n' }, j => j.id === '29' || j.id === '3', j => j.id === '3');
  assert.equal(out.list.length, 30); assert.equal(out.list[0].id, 'n'); assert.deepEqual(out.dropped.map(j => j.id), ['3']);
  assert.deepEqual(addOrder(list, { id: 'n' }, j => j.id === '29').dropped.map(j => j.id), ['29']);
});

test('what needs a person: a stopped cell with orders on it, and finished orders not yet sent', () => {
  const items = attention({ cells: [{ serial: 'R', name: 'Cell 1', stopped: 6, orders: ['A', 'B'] }, { serial: 'Q', name: 'Cell 2', stopped: 9, orders: [] }], unsent: [{ id: 'j1', name: 'Lid' }] });
  assert.deepEqual(items.map(x => [x.id, x.source, x.sev]), [['orders:stopped:R', 'orders', 'crit'], ['orders:send:j1', 'orders', 'warn']]);
  assert.match(items[0].fact, /6 planned hours/);
});
test('the time a part takes at a cell is measured from what the cell counted, never from what people reported', () => {
  const h = { periodFrom: '2026-12-01T08:00:00Z', summary: {} }, r = { serial: 'r1', hours: [h] }, x = said => ({ job: { id: 'a', name: 'Cap', robot: 'r1', start: '2026-12-01T08:00' }, r, p: { status: 'done', qty: 60, made: 60, eta: Date.parse('2026-12-01T09:00:00Z') / 1000, ...said } });
  assert.equal(measured([x({})], { cfg: null }).length, 1); assert.equal(measured([x({ said: 'reported' })], { cfg: null }).length, 0); assert.equal(measured([x({ said: 'marked', made: 7 })], { cfg: null }).length, 0);
});
