import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, demoJobs, paceNeeded, nextDay, orderBook, pace } from './schedule.mjs';
import { jobProgress } from './business.mjs';
import { demoSite } from './demo-site.mjs';
import { siteSettings } from './shifts.mjs';

const H = 3600, MON = Date.parse('2026-12-07T06:00:00Z') / 1000;   // a Monday, 06:00 UTC
const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });

test('orders fill the planned hours in due-date order at the line rate; started orders first', () => {
  const s = schedule([
    { id: 'b', name: 'B', left: 400, due: MON + 2 * 86400 },
    { id: 'a', name: 'A', left: 200, due: MON + 86400, started: false },
    { id: 'c', name: 'C', left: 100, due: MON + 9 * 86400, started: true },
  ], { now: MON, rate: 100, cfg });
  assert.deepEqual(s.rows.map(r => r.id), ['c', 'a', 'b']);
  assert.equal(s.rows[0].end, MON + H);                     // 100 parts at 100 an hour
  assert.equal(s.rows[1].start, MON + H); assert.equal(s.rows[1].end, MON + 3 * H);
  assert.equal(s.rows[2].end, MON + 7 * H);                 // all on Monday's shift
  assert.ok(s.rows.every(r => !r.late));
  assert.equal(s.extraHours, 0);
});

test('nights and weekends are skipped; a late order says how late and how many extra hours would save it', () => {
  const fri = MON + 4 * 86400 + 6 * H;                      // Friday 12:00: two hours of the shift left
  const s = schedule([{ id: 'x', name: 'X', left: 500, due: fri + 86400 }], { now: fri, rate: 100, cfg });
  const r = s.rows[0];
  assert.equal(r.start, fri);
  assert.equal(r.end, MON + 7 * 86400 + 3 * H);             // 200 on Friday, 300 on Monday from 06:00
  assert.ok(r.late);
  assert.equal(s.extraHours, 3);                            // the three Monday hours after the due date
  assert.equal(r.extra, 3); assert.equal(schedule([{ id: 'x', name: 'X', left: 5, due: fri + 86400 }], { now: fri, rate: 100, cfg }).rows[0].extra, 0);
});

test('no rate, no plan; orders beyond the horizon are marked', () => {
  assert.equal(schedule([{ id: 'x', name: 'X', left: 5, due: null }], { now: MON, rate: 0, cfg }).rows[0].end, null);
  const s = schedule([{ id: 'x', name: 'X', left: 1e6, due: null }], { now: MON, rate: 10, cfg, horizonDays: 2 });
  assert.ok(s.rows[0].beyond);
});

test('a full order book is planned as far as its last due date, and an order past the end of the plan is late only if it was due before it', () => {
  // 400 hours of work, ten working weeks, due in twelve: on time, though it ends long after three weeks.
  const far = schedule([{ id: 'x', name: 'X', left: 40000, due: MON + 84 * 86400 }], { now: MON, rate: 100, cfg }).rows[0]; assert.equal(far.late, false); assert.equal(far.end, MON + 67 * 86400 + 8 * H);
  const beyond = due => schedule([{ id: 'x', name: 'X', left: 1e6, due }], { now: MON, rate: 10, cfg, horizonDays: 2 }).rows[0];
  assert.equal(beyond(null).late, null); assert.equal(beyond(MON + 90 * 86400).late, null, 'nobody can say yet'); assert.equal(beyond(MON + 86400).late, true);
});

// The hours of a robot making `perHour` parts in every hour `on` says, from a to b.
const making = (a, b, perHour, on = t => ((t / H) % 24) >= 6 && ((t / H) % 24) < 14 && new Date(t * 1000).getUTCDay() % 6 > 0) => { const out = [];
  for (let t = a; t < b; t += H) out.push({ periodFrom: new Date(t * 1000).toISOString(), periodTo: new Date((t + H) * 1000).toISOString(), summary: { poweredMinutes: 60, productiveShare: on(t) ? 0.9 : 0, stops: [], cycles: on(t) ? Array.from({ length: perHour }, (_, i) => [t + i * H / perHour, 30, 0, 0, 0, 0, 0, 0]) : [] } }); return out; };
const iso = t => new Date(t * 1000).toISOString().slice(0, 16), date = t => iso(t).slice(0, 10);
const bookOf = (jobs, robots, now) => orderBook(jobs.map(job => { const r = robots.find(x => x.serial === job.robot); return { job, r, p: r ? jobProgress(job, r.hours, { now }) : { made: 0, qty: job.qty, status: 'waiting', note: 'No robot' } }; }), { now, paceOf: r => pace(r.hours, { now, cfg }) });

test('an order is late when the queue makes it late, not because the weekend made nothing', () => {
  // Monday 14:00, two weeks in: 100 parts an hour, 800 a working day. 2,000 left of an order running since Thursday, due this Thursday.
  const now = MON + 14 * 86400 + 8 * H, r = { serial: 'R', hours: making(MON, now, 100) }, start = MON + 10 * 86400;
  const one = { id: 'a', name: 'A', qty: 4400, robot: 'R', start: iso(start), due: date(now + 3 * 86400) };
  assert.equal(jobProgress(one, r.hours, { now }).status, 'behind', 'judged over clock hours, every Monday looks late');
  const a = bookOf([one], [r], now).jobs[0].p; assert.equal(a.status, 'ontime'); assert.equal(a.note, 'On time'); assert.equal(a.left, 2000); assert.equal(Math.round(a.rate), 800); assert.equal(date(a.eta), date(now + 3 * 86400));
  // A second order that would be fine alone has to wait for the first.
  const two = { id: 'b', name: 'B', qty: 900, robot: 'R', start: iso(now + 86400), due: date(now + 3 * 86400) }, both = bookOf([two, one], [r], now), b = both.jobs[0].p;
  assert.equal(b.status, 'behind'); assert.equal(b.note, 'Late at this pace'); assert.equal(both.jobs[1].p.status, 'ontime'); assert.ok(b.need > b.rate, `${b.need} against ${b.rate}`); assert.equal(Math.round(b.need), Math.round(2900 / 24 * 8));
  assert.deepEqual(both.S.rows.map(x => x.id), ['a', 'b']); assert.equal(both.S.pace.tight, 'B'); assert.ok(Math.abs(both.S.pace.rate - 100) < 1e-9); assert.equal(both.open.length, 2);
});

test('orders counted at different robots don\'t wait for each other, and one no robot counts is said to be so', () => {
  const now = MON + 14 * 86400 + 8 * H, R = ['R', 'Q'].map(serial => ({ serial, hours: making(MON, now, serial === 'R' ? 100 : 50) })), due = date(now + 2 * 86400);
  const k = bookOf([{ id: 'a', name: 'A', qty: 1500, robot: 'R', start: iso(now + H), due }, { id: 'b', name: 'B', qty: 700, robot: 'Q', start: iso(now + H), due }, { id: 'c', name: 'C', qty: 10, robot: 'none', start: iso(now), due }], R, now);
  assert.deepEqual(k.jobs.map(j => j.p.status), ['waiting', 'waiting', 'waiting']); assert.equal(k.uncounted, 1); assert.deepEqual(k.S.rows.map(x => x.id).sort(), ['a', 'b']); assert.equal(k.jobs[2].p.note, 'No robot');
  assert.equal(k.S.pace.tight, 'A', 'the queue nearest its limit sets the pace to keep: 1,500 of 1,600 against 700 of 800');
});

test('a line that is stopped makes its dated orders late, and a robot that has counted nothing yet says so', () => {
  const now = MON + 14 * 86400 + 8 * H, R = { serial: 'R', hours: making(MON, now, 100) }, due = date(now + 2 * 86400), job = (id, robot, more = {}) => ({ id, name: id.toUpperCase(), qty: 1300, robot, start: iso(now - 8 * H), due, ...more });
  const still = orderBook([job('a', 'R'), job('b', 'R', { due: null })].map(x => ({ job: x, r: R, p: jobProgress(x, R.hours, { now }) })), { now, paceOf: r => ({ ...pace(r.hours, { now, cfg }), rate: 0 }) });
  assert.deepEqual(still.jobs.map(j => [j.p.status, j.p.note, j.p.eta]), [['behind', 'Nothing is being made', null], ['waiting', 'Nothing is being made', null]]); assert.equal(still.uncounted, 0);
  const fresh = bookOf([job('a', 'N'), job('b', 'N', { start: iso(now + 86400) })], [{ serial: 'N', hours: [] }], now);
  assert.deepEqual(fresh.jobs.map(j => [j.p.status, j.p.note]), [['waiting', 'No parts counted yet'], ['waiting', 'Not started']]); assert.equal(fresh.uncounted, 2); assert.deepEqual(fresh.S.rows, []); assert.equal(fresh.S.extraHours, null);
  // How many parts of other orders go first is part of why an order is late.
  const two = bookOf([job('a', 'R'), job('b', 'R', { start: iso(now + 86400) })], [R], now); assert.deepEqual(two.jobs.map(j => j.p.before), [0, 500]);
});

test('on any day the demo\'s orders are one done, one running on time, one a little late and one on time after it', () => {
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) for (let d = 0; d < 7; d++) {
    const now = Date.parse('2026-12-21T15:00:00Z') / 1000 + d * 86400, D = demoSite({ now, factory }), site = siteSettings(D.settings), serial = D.settings.line?.at(-1) || D.hours[0].robot.serial, hours = D.hours.filter(h => h.robot.serial === serial);
    const end = Math.max(...D.hours.map(h => Date.parse(h.periodTo) / 1000)), r = { serial, hours },   // the app's now: the last hour any robot sent
      opts = { now: end, partsPerCycle: site.partsPerCycle || 1 };
    const jobs = demoJobs(hours, { now: end, cfg: site, partsPerCycle: opts.partsPerCycle, robot: serial }), k = orderBook(jobs.map(job => ({ job, r, p: jobProgress(job, hours, opts) })), { now: end, paceOf: x => pace(x.hours, { ...opts, cfg: site }) }), at = `${factory}, ${date(now)}`;
    assert.deepEqual(k.jobs.map(j => j.p.status), ['done', 'ontime', 'behind', 'waiting'], at); assert.deepEqual(D.settings.jobs, jobs, at);
    const late = k.S.rows.filter(x => x.late); assert.equal(late.length, 1, at); assert.ok(k.S.extraHours > 0 && k.S.extraHours <= 12, `${at}: ${k.S.extraHours} extra hours`); assert.ok(k.S.pace.need / k.S.pace.rate > 1.02 && k.S.pace.need / k.S.pace.rate < 1.2, `${at}: ${k.S.pace.need / k.S.pace.rate}`);
  }
});

// ---- What the orders ask of the line -----------------------------------------------------------------------------------------
const TWO = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
const at = s => Date.parse(s) / 1000;

test('the pace the open orders need is set by the tightest due date, over planned hours only', () => {
  const now = at('2027-01-20T12:00:00Z');                    // a Wednesday, two planned hours left today
  const rows = [{ name: 'A', left: 100, due: at('2027-01-21T23:59:59Z') }, { name: 'B', left: 300, due: at('2027-01-22T23:59:59Z') }, { name: 'C', left: 50, due: null }];
  // By Thursday: 100 parts in 2 + 8 hours. By Friday: 400 parts in 2 + 8 + 8 hours, which is tighter.
  const p = paceNeeded(rows, { now, cfg: TWO }); assert.equal(p.tight, 'B'); assert.ok(Math.abs(p.need - 400 / 18) < 1e-9, `${p.need}`);
  assert.deepEqual(paceNeeded([{ name: 'C', left: 50, due: null }], { now, cfg: TWO }), { need: null, tight: null });
  // Already past its date: no pace can save it, so it isn't counted, but its parts still go ahead of the others.
  const late = paceNeeded([{ name: 'Old', left: 80, due: at('2027-01-19T23:59:59Z') }, { name: 'B', left: 300, due: at('2027-01-22T23:59:59Z') }], { now, cfg: TWO }); assert.equal(late.tight, 'B'); assert.ok(Math.abs(late.need - 380 / 18) < 1e-9);
});

test('the next working day\'s parts, order by order, skipping the weekend', () => {
  const orders = [{ id: 'a', name: 'A', left: 90, due: at('2027-01-21T23:59:59Z'), started: true }, { id: 'b', name: 'B', left: 200, due: at('2027-01-25T23:59:59Z') }];
  const now = at('2027-01-20T12:00:00Z'), S = schedule(orders, { now, rate: 10, cfg: TWO }), N = nextDay(S, { now, timezone: 'UTC' });
  assert.equal(new Date(N.at * 1000).toISOString().slice(0, 10), '2027-01-21');
  assert.deepEqual(N.rows.map(r => [r.name, r.parts]), [['A', 70], ['B', 10]]); assert.equal(N.rows[0].end > now, true); assert.equal(N.rows[0].late, false);
  const fri = at('2027-01-22T20:00:00Z'), M = nextDay(schedule([orders[1]], { now: fri, rate: 10, cfg: TWO }), { now: fri, timezone: 'UTC' }); assert.equal(new Date(M.at * 1000).toISOString().slice(0, 10), '2027-01-25');
  assert.equal(nextDay(schedule(orders, { now, rate: null, cfg: TWO }), { now, timezone: 'UTC' }), null);
});

test('an order held to a later start holds back only itself: orders behind it use the free hours before it', () => {
  const at = n => MON + n * 86400, held = { id: 'a', name: 'A', left: 800, due: at(8), from: at(7) };   // Monday next, 06:00
  const plan = more => schedule([held, ...more], { now: MON, rate: 100, cfg });
  const row = (s, id) => s.rows.find(r => r.id === id), span = (s, id) => [row(s, id).start, row(s, id).end];
  const s = plan([{ id: 'c', name: 'C', left: 2000, due: at(9) }]);
  assert.deepEqual([...span(s, 'c'), row(s, 'c').late], [MON, at(2) + 4 * H, false]);
  assert.deepEqual(span(s, 'a'), [at(7), at(7) + 8 * H]);
  assert.deepEqual(s.rows.map(r => r.id), ['a', 'c'], 'rows stay in queue order');
  assert.deepEqual(s.hours.map(h => h.at), s.hours.map(h => h.at).sort((a, b) => a - b));
  // One too big for the gap (4,000 parts) is split round the held order, which is not pushed.
  const big = plan([{ id: 'c', name: 'C', left: 4100, due: at(9) }]);
  assert.deepEqual([...span(big, 'a'), ...span(big, 'c')], [at(7), at(7) + 8 * H, MON, at(8) + H]);
  assert.equal(big.hours.filter(h => h.id === 'c' && h.at < at(7)).reduce((n, h) => n + h.parts, 0), 4000);
  // A start in the middle of an hour leaves the first part of that hour to the next order.
  const half = schedule([{ ...held, from: MON + H / 2 }, { id: 'c', name: 'C', left: 100, due: at(9) }], { now: MON, rate: 100, cfg });
  assert.deepEqual([...span(half, 'a'), ...span(half, 'c')], [MON + H / 2, at(1) + H / 2, MON, at(1) + H]);
  // An order due before the held one goes ahead of it, gap or no gap.
  const tight = plan([{ id: 'c', name: 'C', left: 4100, due: at(5) }]);
  assert.deepEqual([tight.rows.map(r => r.id), row(tight, 'c').end, row(tight, 'a').start, row(tight, 'c').extra], [['c', 'a'], at(7) + H, at(7) + H, 1]);
  assert.deepEqual([row(s, 'c').split, row(big, 'c').split, row(big, 'a').split], [undefined, ['A'], undefined], 'only the split order says so');
});

test('a held order goes in front of the first order due later, so another\'s first counted part changes nothing for it', () => {
  const at = n => MON + n * 86400, a = { id: 'a', name: 'A', left: 800, due: at(8), from: at(7) }, c = { id: 'c', name: 'C', left: 4100, due: at(14) };
  const ends = s => Object.fromEntries(s.rows.map(r => [r.id, r.end]));
  const before = schedule([a, c], { now: MON, rate: 100, cfg }), after = schedule([a, { ...c, left: 4000, started: true }], { now: MON + H, rate: 100, cfg });
  assert.deepEqual(ends(after), ends(before));
  assert.equal(after.rows.find(r => r.id === 'a').late, false);
  // A started order due earlier than the held one still goes first; a later-due started one goes behind it.
  const ids = more => schedule([a, c, ...more], { now: MON, rate: 100, cfg }).rows.map(r => r.id);
  assert.deepEqual(ids([{ id: 's', name: 'S', left: 100, due: at(3), started: true }]), ['s', 'a', 'c']);
  assert.deepEqual(ids([{ id: 't', name: 'T', left: 100, due: at(30), started: true }]), ['a', 't', 'c']);
  assert.deepEqual(ids([{ id: 'u', name: 'U', left: 100, due: null }]), ['a', 'c', 'u']);
});

test('parts ahead of an order, and the pace it needs, count only what the plan makes before it finishes', () => {
  const at = n => MON + n * 86400, job = (id, left, due, from) => ({ job: { id, name: id.toUpperCase() }, r: 'R', p: { status: 'waiting', qty: left, made: 0, due, from, started: false } });
  const book = list => Object.fromEntries(orderBook(list, { now: MON, paceOf: () => ({ rate: 100, cfg, day: 8 }) }).jobs.map(j => [j.job.id, j.p]));
  const alone = book([job('c', 2000, at(9))]).c, both = book([job('a', 800, at(8), at(7)), job('c', 2000, at(9))]);
  assert.deepEqual([both.c.before, both.c.need, both.c.eta], [0, alone.need, alone.eta]);
  assert.equal(both.a.before, 2000);
  assert.equal(book([job('a', 800, at(8), at(7)), job('c', 4100, at(9))]).c.before, 800, 'split round it: it is made before the rest');
  // It can't start before its date: no extra hours before it would help, and no pace would.
  const past = orderBook([job('a', 800, at(3), at(7))], { now: MON, paceOf: () => ({ rate: 100, cfg, day: 8 }) });
  assert.deepEqual([past.jobs[0].p.status, past.jobs[0].p.need, past.S.rows[0].extra, past.S.extraHours, past.S.pace.need], ['behind', null, 0, 0, null]);
});
