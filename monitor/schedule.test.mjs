import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, demoJobs, paceNeeded, nextDay, orderBook, pace } from './schedule.mjs';
import { insights } from './intel.mjs';
import { fireRules } from './automations.mjs';
import { margin } from './orderplan.mjs';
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
  assert.deepEqual(s.rows.map(r => r.id), ['a', 'c'], 'rows stay in the order of the queue');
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

// Orders at 100 an hour from Monday 7 Dec 06:00, eight planned hours a day. day(n): the date n days on, at 06:00.
const day = n => MON + n * 86400, ord = (id, left, due, more = {}) => ({ id, name: id.toUpperCase(), left, due: due == null ? null : eod(day(due)), ...more });
const planOf = (list, now = MON, more = {}) => { const s = schedule(list, { now, rate: 100, cfg, ...more }); return { s, row: id => s.rows.find(r => r.id === id), of: id => s.hours.filter(h => h.id === id).map(h => [h.at, Math.round(h.parts * 1e4) / 1e4]) }; };
const unmoved = o => { const { from, ...rest } = o; return rest; };

test('an order due before a moved one keeps its hours, started or not, and one due the same day finishes no later', () => {
  // S is being made and due late, U is urgent and waits behind it, A is moved to start on Friday.
  const s = ord('s', 3800, 14, { started: true }), u = ord('u', 1000, 7), a = ord('a', 800, 9, { from: day(4) });
  const was = planOf([s, unmoved(a), u]), now = planOf([s, a, u]);
  assert.deepEqual(now.of('u'), was.of('u')); assert.deepEqual([now.row('u').end, now.row('u').late], [day(7) + 8 * H, false]);
  assert.deepEqual([now.row('a').start, now.row('a').end, now.row('a').late], [day(4), day(8) + 2 * H, false], 'the earliest hours from its start that U does not keep');
  assert.deepEqual([now.row('s').end, now.row('s').late, now.row('s').split], [day(8) + 8 * H, false, ['A', 'U']], 'the one due later is split round both');
  assert.equal(planOf([s, a, { ...u, started: true }]).row('u').late, false);
  // The same day counts as due first, whatever the names: B takes the Monday that A was moved away from, and is on time.
  const b = ord('b', 800, 0), moved = planOf([ord('a', 800, 0, { from: day(2) }), b]), not = planOf([ord('a', 800, 0), b]);
  assert.deepEqual([not.row('b').end, not.row('b').late], [day(1) + 8 * H, true]);
  assert.deepEqual([moved.row('b').start, moved.row('b').end, moved.row('b').late, moved.row('a').start], [MON, MON + 8 * H, false, day(2)]);
});

test('another order counting its first part changes nothing for a moved one while all runs to plan', () => {
  const a = ord('a', 800, 7, { from: day(7) }), c = ord('c', 4100, 14), ends = p => p.s.rows.map(r => [r.id, r.end]).sort();
  const before = planOf([a, c]), after = planOf([a, { ...c, left: 4000, started: true }], MON + H);
  assert.deepEqual(ends(after), ends(before)); assert.deepEqual([after.row('a').end, after.row('a').late, after.row('c').split], [day(7) + 8 * H, false, ['A']]);
  // Nor when a third order is due the same day as the moved one: it takes the first hours, so C can't get in front of it by filling them.
  const a2 = ord('a', 800, 8, { from: day(8) }), b = ord('b', 800, 8), c2 = ord('c', 4000, 14), one = planOf([a2, b, c2]), done = planOf([a2, { ...b, left: 700, started: true }, c2], MON + H), odd = planOf([a2, b, { ...c2, left: 3900, started: true }], MON + H);
  assert.deepEqual(ends(done), ends(one)); assert.deepEqual([one.row('b').start, one.row('c').start], [MON, day(1)]);
  for (const p of [one, done, odd]) assert.deepEqual([p.row('a').end, p.row('a').late], [day(8) + 8 * H, false], 'even when C is counted before its turn');
});

test('a moved order whose start has passed is planned like one still waiting until its first part is counted', () => {
  // S is being made and due much later. A is due Monday and was moved to Friday 18:00, after the shift: it goes first on Monday.
  const book = (now, made = 0) => orderBook([['s', 4600 - made, 30, { started: true, made: 1 }], ['a', 800, 7, { from: day(4) + 12 * H, made: 0, carried: 0, started: now >= day(4) + 12 * H }]]
    .map(([id, left, due, p]) => ({ job: { id, name: id.toUpperCase() }, r: 'R', p: { status: 'ontime', qty: left + p.made, due: eod(day(due)), ...p } })), { now, paceOf: () => ({ rate: 100, cfg, day: 8 }) });
  for (const [t, made] of [[day(4) + 8 * H, 3200], [day(5) + 3 * H, 3200], [day(7), 3200]]) {   // Friday after the shift, Saturday, Monday before the first reading
    const k = book(t, made), a = k.jobs[1].p; assert.deepEqual([a.eta, a.status], [day(7) + 8 * H, t < day(4) + 12 * H ? 'waiting' : 'ontime']);
    assert.deepEqual(insights({ rows: [], orders: { rows: k.S.rows, now: t }, tz: 'UTC' }), [], 'nothing for Home');
    assert.deepEqual(fireRules([{ id: 'r', on: true, name: 'Late', when: { type: 'job' }, if: {}, then: [{ type: 'todo', who: 'Planner' }] }], { jobs: k.jobs, now: t, from: t - H, tz: 'UTC' }), [], 'no late alert');
  }
  // An order due the same day keeps the hours it was given, whatever its name, when the start comes.
  const s = ord('s', 200, 14, { started: true }), z = ord('z', 800, 8), a = ord('a', 800, 8, { from: day(4) }), at = planOf([s, z, a], day(4)).s.rows;
  assert.deepEqual(['z', 'a'].map(id => at.find(r => r.id === id).start), [day(4) + 2 * H, day(4)]);
  assert.equal(at.find(r => r.id === 'z').end, day(7) + 2 * H, 'A works round it');
  // Once it has counted a part, started orders go first, by due date.
  assert.deepEqual(planOf([s, z, { ...a, left: 700, started: true }], day(4) + H).s.rows.map(r => r.id), ['a', 's', 'z']);
});

// Random queues, always the same ones. dates: true lets orders share a due date, false gives each its own.
const eod = t => Math.floor(t / 86400) * 86400 + 86399, random = (seed, dates = true) => { let v = seed * 7919 + 1; const rnd = () => (v = v * 16807 % 2147483647) / 2147483647; rnd();
  const now = MON + Math.floor(rnd() * 14 * 86400), rate = seed % 3 ? 100 : rnd() * 300 + 3, days = Array.from({ length: 25 }, (_, i) => i).sort(() => rnd() - 0.5);
  const list = Array.from({ length: 1 + Math.floor(rnd() * 6) }, (_, i) => ({ id: `o${i}`, name: `O${i}`, left: Math.ceil(rnd() * 4000), due: rnd() < 0.85 ? eod(now + (dates ? Math.floor(rnd() * 8) * 3 : days[i]) * 86400) : null, started: rnd() < 0.2, ...(rnd() < 0.45 && { from: now + Math.floor(rnd() * 8 * 1440) * 60 }) }));
  if (!dates) list.filter(o => o.due == null).slice(1).forEach((o, i) => { o.due = eod(now + (30 + i) * 86400); });
  for (const o of list) if (o.from) o.started = false;
  return { now, rate, list }; };

test('with nothing moved, the plan is the plain walk through the queue', () => {
  // The rule before orders could be moved: one order after the other, each hour filled before the next.
  const plain = (orders, { now, rate }) => { const inf = o => o.due ?? Infinity, queue = [...orders].sort((a, b) => (b.started ? 1 : 0) - (a.started ? 1 : 0) || inf(a) - inf(b) || a.name.localeCompare(b.name)), hours = [], rows = [];
    let t = Math.ceil(now / H) * H, room = 0, cur = null; const stop = now + Math.max(21, ...orders.map(o => o.due == null ? 0 : (o.due - now) / 86400 + 14)) * 86400;
    for (const o of queue) { let left = o.left, start = null, end = null;
      while (left > 0 && t < stop) { if (room <= 0) { while (t < stop && ((t / H) % 24 < 6 || (t / H) % 24 >= 14 || new Date(t * 1000).getUTCDay() % 6 === 0)) t += H; if (t >= stop) break; room = rate; cur = t; t += H; }
        const take = Math.min(left, room); start ??= cur + (1 - room / rate) * H; left -= take; room -= take; hours.push({ at: cur, id: o.id, parts: take }); if (left <= 0) end = cur + (1 - room / rate) * H; }
      rows.push([o.id, start, end]); }
    return { hours, rows }; };
  for (let n = 1; n <= 300; n++) { const { now, rate, list } = random(n), orders = list.map(unmoved), s = schedule(orders, { now, rate, cfg }), want = plain(orders, { now, rate });
    assert.deepEqual(s.hours, want.hours, `queue ${n}`); assert.deepEqual(s.rows.map(r => [r.id, r.start, r.end]), want.rows, `queue ${n}`); assert.ok(s.rows.every(r => !('split' in r || 'gap' in r || 'reserved' in r))); }
});

test('whatever is moved: no hour given twice or over the rate, nothing before a start, and nobody due by then finishes later', () => {
  const works = t => (t / H) % 24 >= 6 && (t / H) % 24 < 14 && new Date(t * 1000).getUTCDay() % 6 > 0, key = (s, id) => JSON.stringify(s.hours.filter(h => h.id === id).map(h => [h.at, Math.round(h.parts * 1e4)]));
  for (let n = 1; n <= 300; n++) { const { now, rate, list } = random(n), s = schedule(list, { now, rate, cfg }), full = new Map(), got = new Map(), due = o => o.due ?? Infinity;
    for (const h of s.hours) { assert.ok(works(h.at), `queue ${n}: planned hours only`); assert.ok(h.parts > 1e-7); full.set(h.at, (full.get(h.at) || 0) + h.parts); got.set(h.id, (got.get(h.id) || 0) + h.parts); }
    for (const p of full.values()) assert.ok(p <= rate + 1e-6, `queue ${n}: ${p} in an hour at ${rate}`);
    for (const r of s.rows) { if (r.end != null) assert.ok(Math.abs(got.get(r.id) - r.left) < 1e-6, `queue ${n}: every part planned once`);
      if (r.from > now && r.start != null) { assert.ok(r.start >= r.from - 0.001, `queue ${n}: starts early`); assert.ok(!s.hours.some(h => h.id === r.id && h.at + H <= r.from)); } }
    for (const m of list.filter(o => o.from > now)) { const back = schedule(list.map(o => o === m ? unmoved(o) : o), { now, rate, cfg });
      for (const o of list) if (o !== m && due(o) < due(m)) assert.equal(key(s, o.id), key(back, o.id), `queue ${n}: ${o.id} keeps its hours when ${m.id} is moved`);
        else if (o !== m && due(o) === due(m) && !(o.from > now)) { const end = p => p.rows.find(r => r.id === o.id).end ?? Infinity; assert.ok(end(s) <= end(back) + 0.001, `queue ${n}: ${o.id} finishes later when ${m.id} is moved`); } } }
});

test('run to plan hour by hour, a moved order keeps its hours until the first part of a moved one', () => {
  for (let n = 1; n <= 300; n++) { const { now: t0, rate, list } = random(n, n % 2 > 0), now = Math.ceil(t0 / H) * H, held = list.filter(o => o.from > now); if (!held.length) continue;
    const horizonDays = 60, first = schedule(list, { now, rate, cfg, horizonDays }), until = Math.min(...held.map(o => first.rows.find(r => r.id === o.id).start ?? now));
    for (let t = now + H; t <= until; t += 5 * H) { const made = id => first.hours.filter(h => h.id === id && h.at < t).reduce((a, h) => a + h.parts, 0);
      const s = schedule(list.map(o => ({ ...o, left: o.left - made(o.id) < 1e-6 ? 0 : o.left - made(o.id), started: o.started || made(o.id) > 0 })), { now: t, rate, cfg, horizonDays: horizonDays - (t - now) / 86400 });
      for (const m of held) { const a = first.rows.find(r => r.id === m.id), b = s.rows.find(r => r.id === m.id); assert.ok(a.end === b.end || Math.abs(a.end - b.end) < 1, `queue ${n}, ${(t - now) / H} h on: ${m.id} ends ${a.end}, then ${b.end}`); } } }
});

test('moved orders without a date, on the same date, past their start, or put first by a person', () => {
  // No date: due after every dated order, so all of those keep their hours, and other undated ones go in front of it too.
  const c = ord('c', 1200, 4), none = planOf([ord('a', 400, null, { from: day(1) + 6 * H }), c, ord('z', 800, null)]);
  assert.deepEqual([none.row('c').end, none.row('a').start, none.row('z').start, none.row('a').end], [day(1) + 4 * H, day(2) + 4 * H, day(1) + 4 * H, day(2) + 8 * H]);
  // Two on the same date: the one that can start first goes first, the other takes the hours it leaves.
  const two = planOf([ord('a', 800, 9, { from: day(2) + 2 * H }), ord('b', 800, 9, { from: day(2) })]);
  assert.deepEqual(['b', 'a'].map(id => [two.row(id).start, two.row(id).end]), [[day(2), day(2) + 8 * H], [day(3), day(3) + 8 * H]]);
  // It has counted a part: an order like any other.
  const past = [ord('a', 800, 9, { from: MON, started: true }), ord('d', 800, 3), c]; assert.deepEqual(planOf(past).s.hours, planOf(past.map(unmoved)).s.hours);
  // Put first by a person, it goes in front of every order from its start on, and is still not made before it.
  const put = planOf([ord('a', 800, 9, { from: day(1) }), ord('d', 1600, 3)], MON, { first: ['a'] });
  assert.deepEqual([put.row('a').start, put.row('a').end, put.row('d').start, put.row('d').end], [day(1), day(1) + 8 * H, MON, day(2) + 8 * H]);
  // Nothing is being made: no plan, moved or not.
  assert.deepEqual(schedule([ord('a', 800, 9, { from: day(1) }), c], { now: MON, rate: 0, cfg }).rows.map(r => [r.id, r.end]), [['c', null], ['a', null]]);
});

test('a cell without shifts plans a moved order in the hours it usually runs', () => {
  const now = MON + 14 * 86400, usual = t => (t / H) % 24 >= 7 && (t / H) % 24 < 19 && new Date(t * 1000).getUTCDay() % 6 > 0, hours = making(MON, now, 100, usual), own = pace(hours, { now, cfg: siteSettings({ timezone: 'UTC' }) });
  const s = schedule([{ id: 'a', name: 'A', left: 300, due: now + 9 * 86400, from: now + 86400 }, { id: 'c', name: 'C', left: 2000, due: now + 14 * 86400 }], { now, rate: 100, cfg: own.cfg }), row = id => s.rows.find(r => r.id === id);
  assert.ok(s.hours.every(h => usual(h.at))); assert.deepEqual([row('a').start, row('a').end], [now + 86400 + H, now + 86400 + 4 * H]); assert.deepEqual([row('c').start, row('c').end, row('c').split], [now + H, now + 86400 + 12 * H, ['A']]);
});

test('what a moved order needs a working day counts the hours from its start, not the ones before it', () => {
  const book = list => { const k = orderBook(list.map(o => ({ job: { id: o.id, name: o.name }, r: 'R', p: { status: 'waiting', qty: o.left, made: 0, due: o.due, from: o.from, started: false } })), { now: MON, paceOf: () => ({ rate: 100, cfg, day: 8 }) }); return { S: k.S, p: id => k.jobs.find(j => j.job.id === id).p }; };
  // 2,000 to make from Monday week, due that same day: eight hours, so 2,000 that day against the 800 the cell makes.
  const a = ord('a', 2000, 7, { from: day(7) }), alone = book([a]); assert.deepEqual([alone.p('a').status, alone.p('a').need, alone.S.pace], ['behind', 2000, { rate: 100, need: 250, tight: 'A' }]);
  // Work done in the hours before its start asks nothing more of it; work it waits for after its start does.
  const gap = book([a, ord('c', 2000, 9)]); assert.deepEqual([gap.p('a').before, gap.p('a').need, gap.S.pace.need], [2000, 2000, 250]);
  const kept = book([a, ord('u', 4400, 6)]); assert.deepEqual([kept.p('a').status, kept.p('a').need], ['behind', 2400]);
  // From the middle of an hour, only the rest of it counts.
  assert.ok(Math.abs(book([{ ...a, from: day(7) + 4.5 * H }]).p('a').need - 2000 / 3.5 * 8) < 1e-6);
  // A late one never needs less than the cell makes.
  for (let n = 1; n <= 200; n++) { const { now, rate, list } = random(n, false), k = orderBook(list.map(o => ({ job: { id: o.id, name: o.name }, r: 'R', p: { status: 'waiting', qty: o.left, made: 0, due: o.due, from: o.from } })), { now, paceOf: () => ({ rate, cfg, day: 8 }) });
    for (const j of k.jobs) if (j.p.status === 'behind' && j.p.need != null) assert.ok(j.p.need > j.p.rate - 1e-6, `queue ${n}: ${j.job.id} needs ${j.p.need} against ${j.p.rate}`); }
});

test('an order that can\'t start before another\'s date asks nothing of that date', () => {
  const rows = [{ name: 'A', left: 800, due: day(2), from: day(7) }, { name: 'B', left: 400, due: day(1) + 8 * H }, { name: 'C', left: 400, due: day(3) }];
  assert.deepEqual(paceNeeded(rows, { now: MON, cfg }), { need: 800 / 24, tight: 'C' });
});

test('an order made before a moved one that goes in front of it says how far the rate may really fall', () => {
  const a = ord('a', 800, 8, { from: day(7) }), c = ord('c', 2000, 9), k = orderBook([a, c].map(o => ({ job: { id: o.id, name: o.name }, r: 'R', p: { status: 'waiting', qty: o.left, made: 0, due: o.due, from: o.from } })), { now: MON, paceOf: () => ({ rate: 100, cfg, day: 8 }) }), m = margin(k.jobs[1], { cfg });
  assert.equal(m.spare, 36); assert.ok(Math.abs(m.falls - (1 - 2800 / 64 / 100)) < 1e-9);   // 64 planned hours to its date, 20 for it and 8 for A
  const late = (rate, now) => schedule([a, c], { now, rate, cfg }).rows.find(r => r.id === 'c').late; assert.deepEqual([late(44, MON), late(43, MON)], [false, true]);
  assert.deepEqual([late(100, day(4) + 4 * H), late(100, day(4) + 5 * H)], [false, true], 'stopped for 36 hours, then for 37');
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
