import test from 'node:test';
import assert from 'node:assert/strict';
import { siteSettings, shiftAt, shiftSpan, workedShift, shiftsFor, plannedAt, spanName, productionByShift, renderProduction } from './shifts.mjs';

const SHIFTS = { shifts: [{ name: 'Day', from: '06:00', to: '14:00' }, { name: 'Late', from: '14:00', to: '22:00' },
  { name: 'Night', from: '22:00', to: '06:00' }], unattended: ['Night'], targetCycleSeconds: 60, partsPerCycle: 2 };
const T = iso => Date.parse(iso) / 1000;

test('shift settings are checked', () => {
  assert.throws(() => siteSettings({ shifts: [{ name: 'A', from: '06:30', to: '14:00' }] }), /on the hour/);
  assert.throws(() => siteSettings({ shifts: [{ name: 'A', from: '06:00', to: '14:00' }, { name: 'B', from: '13:00', to: '20:00' }] }), /overlap at 13:00/);
  assert.throws(() => siteSettings({ ...SHIFTS, unattended: ['Weekend'] }), /isn't in the shift list/);
  assert.throws(() => siteSettings({ timezone: 'Mars/Olympus' }));
  assert.deepEqual(siteSettings({}).shifts, [{ name: 'All day', from: 0, to: 24 }]);
});

test('hours go to the right shift and day, on Irish time', () => {
  const cfg = siteSettings(SHIFTS);
  assert.deepEqual(shiftAt(T('2027-01-12T02:00:00Z'), cfg), { shift: 2, day: '2027-01-11' });   // night shift started the evening before
  assert.deepEqual(shiftAt(T('2027-01-12T22:00:00Z'), cfg), { shift: 2, day: '2027-01-12' });
  assert.deepEqual(shiftAt(T('2027-07-01T05:00:00Z'), cfg), { shift: 0, day: '2027-07-01' });   // 06:00 in Dublin, summer time
  assert.equal(shiftAt(T('2027-01-12T05:00:00Z'), siteSettings({ shifts: [{ name: 'Day', from: '06:00', to: '14:00' }] })), null);
});

// One hour's summary in upload form: `share` of the hour producing, cycles of `seconds` each.
const hour = (iso, share, seconds, stops = 0) => {
  const from = T(iso), n = Math.floor(3600 * share / seconds);
  return { periodFrom: iso, summary: { v: 1, from, to: from + 3600, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: share,
    stops: Array.from({ length: stops }, (_, k) => ({ at: from + k, kind: 'Protective stop' })), programStops: [],
    maxTemperature: [30, 30, 30, 30, 30, 30], payloadKg: 1,
    cycles: Array.from({ length: n }, (_, k) => [from + k * seconds, seconds, 0.5, 3.5, 2.4, 0.4, 0.02, 0.03]) } };
};

test('production by shift: hours, share producing, parts, speed, unattended and best and worst shifts', () => {
  const cfg = siteSettings(SHIFTS);
  const hours = [];
  // Tuesday 12 Jan 2027 06:00 to Wednesday 06:00 (Irish time is UTC in winter).
  for (let h = 6; h < 30; h++) {
    const iso = new Date(T('2027-01-12T00:00:00Z') * 1000 + h * 3600_000).toISOString();
    if (h < 14) hours.push(hour(iso, 1, 60));                    // Day: producing all 8 hours, on target
    else if (h < 22) hours.push(hour(iso, 0.75, 75, 1));         // Late: 6 of 8 hours, slower, a stop an hour
    else if (h < 26) hours.push(hour(iso, 0.5, 60));             // Night: half of the first 4 hours, then nothing came
  }
  const p = productionByShift(hours, T('2027-01-12T06:00:00Z'), T('2027-01-13T06:00:00Z'), cfg);
  assert.equal(p.total.hours, 20); assert.equal(p.total.unreadHours, 4);
  assert.equal(p.total.producingHours, 8 + 6 + 2);
  const [day, late, night] = p.shifts;
  assert.equal(day.cycles, 480); assert.equal(day.parts, 960); assert.equal(day.speed, 1); assert.equal(day.producingShare, 1);
  assert.equal(late.cycleSeconds, 75); assert.equal(late.safetyStops, 8); assert.equal(+late.speed.toFixed(2), 0.8);
  assert.equal(night.hours, 4); assert.equal(night.unreadHours, 4); assert.equal(night.producingShare, 0.5);   // planned hours with no reading are left out
  assert.equal(p.unattended.producingHours, 2);
  assert.deepEqual([p.best.shift, p.worst.shift], [0, 2]);
  assert.ok(p.instances.every(i => i.day === '2027-01-12'));

  const html = renderProduction(p, cfg);
  assert.match(html, /producing for <b>16\.0 of the 20 hours<\/b>/); assert.match(html, /No readings came for 4 planned hours, so they are left out/);
  // A planned shift nothing came for is "no readings"; a night the robot never works stays none of its time.
  const day2 = productionByShift(hours.slice(0, 8), T('2027-01-12T06:00:00Z'), T('2027-01-13T06:00:00Z'), cfg);
  assert.equal(day2.shifts[1].producingShare, null); assert.equal(day2.shifts[1].unreadHours, 8); assert.equal(day2.shifts[2].hours, 8); assert.equal(day2.shifts[2].unreadHours, 0); assert.match(renderProduction(day2, cfg), /no readings/);
  assert.match(html, /unattended shifts it produced for 2\.0 of 4 hours \(50%\)/);
  assert.match(html, /Night \(unattended\), 22:00 to 06:00/);
  assert.match(html, /Speed against 60 s target/);
  assert.match(html, /Parts are estimated at 2 a cycle/);
});

// ---- The last shift that ran ----------------------------------------------------------------------------------------------------
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], SHOP = siteSettings({ timezone: 'UTC', unattended: ['Night'], shifts: [{ name: 'Early', from: '06:00', to: '14:00', days: WEEK }, { name: 'Late', from: '14:00', to: '22:00', days: WEEK }, { name: 'Night', from: '22:00', to: '06:00', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'] }] });
const utc = s => Date.parse(s) / 1000;

test('a shift\'s span runs back to where it began, and with no shift it is the eight hours before', () => {
  assert.deepEqual(shiftSpan(utc('2027-01-20T12:00:00Z'), SHOP), { from: utc('2027-01-20T06:00:00Z'), to: utc('2027-01-20T12:00:00Z'), shift: 'Early' });
  const DAY1 = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '08:00', to: '16:00' }] });
  assert.deepEqual(shiftSpan(utc('2027-01-20T20:00:00Z'), DAY1), { from: utc('2027-01-20T12:00:00Z'), to: utc('2027-01-20T20:00:00Z'), shift: null });
});

test('the last shift is the last one that ran: not an empty unattended night, not a day off', () => {
  const none = () => 0, some = () => 40, last = (now, made) => { const s = workedShift(utc(now), SHOP, { made }); return s && [s.shift, new Date(s.from * 1000).toISOString().slice(0, 16), s.counted]; };
  // Wednesday 09:00, in the early shift: the night before it made nothing at the counting robot, so the last is Tuesday's late.
  assert.deepEqual(last('2027-01-20T09:00:00Z', none), ['Late', '2027-01-19T14:00', 0]);
  assert.deepEqual(last('2027-01-20T09:00:00Z', some), ['Night', '2027-01-19T22:00', 40]);
  // Just after a shift has ended, that shift is the last one.
  assert.deepEqual(last('2027-01-20T14:00:00Z', none), ['Early', '2027-01-20T06:00', 0]);
  // Monday 07:00: Sunday's night made nothing, Saturday and Sunday aren't worked, so Friday's late.
  assert.deepEqual(last('2027-01-25T07:00:00Z', none), ['Late', '2027-01-22T14:00', 0]);
  // Between shifts, the one before the gap; a site with no shifts has no last shift to sign off by name.
  const DAY1 = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '08:00', to: '16:00' }] }); assert.equal(workedShift(utc('2027-01-20T20:00:00Z'), DAY1, { made: some }).from, utc('2027-01-20T08:00:00Z'));
  // Nobody signs off a shift from before the robot was connected.
  assert.equal(workedShift(utc('2027-01-20T09:00:00Z'), SHOP, { made: none, since: utc('2027-01-20T06:00:00Z') }), null);
  assert.equal(workedShift(utc('2027-01-20T09:00:00Z'), siteSettings({ timezone: 'UTC', shifts: [{ name: 'Never', from: '06:00', to: '14:00', days: ['Sun'] }] }), { made: some })?.shift, 'Never');
});

// ---- An unattended shift only some robots run --------------------------------------------------------------------------------
// Hours of an arm that ran `minutes` of the hour starting at each of these times.
const ran = (minutes, ...times) => times.map(x => ({ periodFrom: new Date(utc(x) * 1000).toISOString(), summary: { poweredMinutes: 60, productiveShare: minutes / 60, cycles: [] } }));

test('an unattended shift is planned only for a robot that runs it', () => {
  const night = utc('2027-01-20T01:00:00Z'), day = utc('2027-01-20T10:00:00Z');
  const days = ran(50, '2027-01-19T08:00:00Z', '2027-01-19T20:00:00Z'), nights = [...days, ...ran(60, '2027-01-19T23:00:00Z')];
  assert.equal(plannedAt(night, SHOP), true, 'on the site\'s own plan the night counts');
  const dayOnly = shiftsFor(days, SHOP); assert.equal(plannedAt(night, dayOnly), false); assert.equal(plannedAt(day, dayOnly), true); assert.equal(shiftAt(night, dayOnly).shift, 2, 'the hour still belongs to the night shift');
  assert.equal(shiftsFor(nights, SHOP), SHOP, 'a robot that runs nights keeps the site\'s plan');
  // Finishing off the last few parts after ten at night isn't running the night shift.
  assert.equal(plannedAt(night, shiftsFor([...days, ...ran(12, '2027-01-19T22:00:00Z')], SHOP)), false);
  // Mobile robots' and humanoids' hours have their own shape; a site with no unattended shift is left as it is.
  assert.equal(shiftsFor([{ from: utc('2027-01-19T23:00:00Z'), work: 60 }], SHOP), SHOP); assert.equal(plannedAt(night, shiftsFor([{ from: day, work: 60 }], SHOP)), false);
  const plain = siteSettings({ timezone: 'UTC', shifts: SHOP.raw.shifts }); assert.equal(shiftsFor(days, plain), plain);
  assert.equal(shiftsFor([], SHOP), SHOP, 'nothing recorded yet says nothing about its nights');
});

// ---- No shifts set: the hours a robot usually runs ------------------------------------------------------------------------
// A trial site has typed nothing into Settings. Counting every hour of the week as planned called its nights and weekends lost.
// An arm's hourly summaries over [from, to): `on(weekday, hour, date)` says the minutes it ran (0 is Monday, UTC).
const PLAIN = siteSettings({ timezone: 'UTC' });
const record = (from, to, on) => { const out = []; for (let x = utc(from); x < utc(to); x += 3600) { const d = new Date(x * 1000), m = on((d.getUTCDay() + 6) % 7, d.getUTCHours(), d.toISOString().slice(0, 10));
  out.push({ periodFrom: d.toISOString(), summary: { poweredMinutes: m ? 60 : 0, productiveShare: m / 60, cycles: [] } }); } return out; };
const TWO_SHIFTS = (w, h) => w < 5 && h >= 6 && h < 22 ? 50 : 0;

test('with no shifts set, the hours a robot usually runs are its planned hours', () => {
  // Three weeks from Monday 4 January 2027, off on Tuesday 12 January from 10:00, in once on a Saturday morning.
  const hours = record('2027-01-04T00:00:00Z', '2027-01-25T00:00:00Z', (w, h, d) => d === '2027-01-12' && h >= 10 ? 0 : d === '2027-01-16' && h >= 8 && h < 12 ? 50 : TWO_SHIFTS(w, h));
  const own = shiftsFor(hours, PLAIN), at = x => plannedAt(utc(x), own);
  assert.equal(at('2027-01-20T10:00:00Z'), true); assert.equal(at('2027-01-20T21:00:00Z'), true);
  assert.equal(at('2027-01-20T22:00:00Z'), false); assert.equal(at('2027-01-20T02:00:00Z'), false, 'a night it never runs is not lost time');
  assert.equal(at('2027-01-23T10:00:00Z'), false, 'nor is a weekend'); assert.equal(at('2027-01-16T09:00:00Z'), false, 'one Saturday morning is overtime, not the plan');
  assert.equal(at('2027-01-12T15:00:00Z'), true, 'the afternoon it stood still is lost time');
  assert.equal(at('2027-02-03T10:00:00Z'), true, 'the weeks to come go by the same hours');
  assert.equal(plannedAt(utc('2027-01-20T02:00:00Z'), PLAIN), true, 'with no robot to go by, every hour still counts');
  assert.equal(shiftsFor([], PLAIN), PLAIN); assert.equal(shiftAt(utc('2027-01-20T10:00:00Z'), own).day, '2027-01-20');
});

test('a weekday has its own hours once it has come round three times', () => {
  // Home at one o'clock on a Friday.
  const half = (w, h) => w === 4 && h >= 13 ? 0 : TWO_SHIFTS(w, h), at = (hours, x) => plannedAt(utc(x), shiftsFor(hours, PLAIN));
  const three = record('2027-01-04T00:00:00Z', '2027-01-25T00:00:00Z', half);
  assert.equal(at(three, '2027-01-22T12:00:00Z'), true); assert.equal(at(three, '2027-01-22T15:00:00Z'), false); assert.equal(at(three, '2027-01-21T15:00:00Z'), true);
  // After a week nobody can tell a half day from a breakdown: the other days say what is usual.
  assert.equal(at(record('2027-01-04T00:00:00Z', '2027-01-11T00:00:00Z', half), '2027-01-08T15:00:00Z'), true);
});

test('from the first day, the night before is not lost time', () => {
  // Connected on Monday at 13:00; it is now 19:00 on Tuesday.
  const own = shiftsFor(record('2027-01-04T13:00:00Z', '2027-01-05T19:00:00Z', TWO_SHIFTS), PLAIN), at = x => plannedAt(utc(x), own);
  assert.equal(at('2027-01-04T15:00:00Z'), true); assert.equal(at('2027-01-05T02:00:00Z'), false); assert.equal(at('2027-01-05T07:00:00Z'), true);
  // Days not seen yet: the working week goes by the days seen, the weekend is left out until the robot runs in it.
  assert.equal(at('2027-01-07T10:00:00Z'), true); assert.equal(at('2027-01-09T10:00:00Z'), false);
  // Early on a new weekday, the empty hours so far don't make it a day off.
  assert.equal(plannedAt(utc('2027-01-05T10:00:00Z'), shiftsFor(record('2027-01-04T00:00:00Z', '2027-01-05T04:00:00Z', TWO_SHIFTS), PLAIN)), true);
});

test('a robot that runs day and night, one that hardly runs, and one that has not run yet', () => {
  const at = (on, x) => plannedAt(utc(x), shiftsFor(record('2027-01-04T00:00:00Z', '2027-01-18T00:00:00Z', on), PLAIN));
  assert.equal(at(() => 55, '2027-01-16T03:00:00Z'), true);
  assert.equal(at((w, h) => w < 5 && h >= 9 && h < 12 ? 6 : 0, '2027-01-13T10:00:00Z'), true); assert.equal(at((w, h) => w < 5 && h >= 9 && h < 12 ? 6 : 0, '2027-01-13T15:00:00Z'), false);
  // The last few minutes after ten at night are not another planned hour.
  assert.equal(at((w, h) => w < 5 && h === 22 ? 4 : TWO_SHIFTS(w, h), '2027-01-13T22:00:00Z'), false);
  assert.equal(at(() => 0, '2027-01-13T10:00:00Z'), false, 'nothing is planned for a robot that has not run');
  // Mobile robots, humanoids and machines report hours in their own shape.
  const fleet = record('2027-01-04T00:00:00Z', '2027-01-18T00:00:00Z', TWO_SHIFTS).map(h => ({ from: Date.parse(h.periodFrom) / 1000, work: h.summary.productiveShare * 60 }));
  assert.equal(plannedAt(utc('2027-01-13T10:00:00Z'), shiftsFor(fleet, PLAIN)), true); assert.equal(plannedAt(utc('2027-01-13T02:00:00Z'), shiftsFor(fleet, PLAIN)), false);
});

test('with no shifts typed in, a whole day is called by its date and never "the All day shift"', () => {
  const none = siteSettings({}), day = { shift: 'All day', from: T('2026-12-21T00:00:00Z'), to: T('2026-12-22T00:00:00Z') };
  assert.equal(none.noShifts, true); assert.equal(siteSettings(SHIFTS).noShifts, false);
  assert.equal(spanName(day, none), 'Monday 21 December');
  assert.equal(spanName({ shift: 'Late', from: day.from, to: day.to }, siteSettings(SHIFTS)), 'the Late shift');
  assert.equal(spanName({ shift: null, from: day.from, to: day.to }, siteSettings(SHIFTS)), 'the last 8 hours');
  // A site that really works one shift around the clock and calls it "All day" keeps its own name for it.
  assert.equal(spanName(day, siteSettings({ shifts: [{ name: 'All day', from: '00:00', to: '24:00' }] })), 'the All day shift');
});
