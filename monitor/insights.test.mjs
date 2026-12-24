// Downtime by cause, OEE, week on week and the journal, on the demo factory and on small made-up data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { analyseRobot, byRobot } from './analyse.mjs';
import { siteSettings } from './shifts.mjs';
import { downtime, oee, weekStats, weekOnWeek, goals, causeLabel, lostHours, REASONS } from './insights.mjs';
import { hour } from './test-helpers.mjs';

const d = demoSite({ now: Date.UTC(2026, 11, 8, 17) / 1000 });
const site = siteSettings(d.settings);
const robots = byRobot(d.hours, d.events);
const an = robots.map(r => analyseRobot({ hours: r.hours, events: r.events, site }));
const c3 = robots.find(r => r.serial === '20225300417'), a3 = an[robots.indexOf(c3)];

test('downtime adds up to the lost time and puts the repeated stop cause first', () => {
  const dt = downtime({ hours: c3.hours, events: c3.events, start: a3.start, end: a3.end });
  const total = dt.rows.reduce((n, r) => n + r.seconds, 0);
  assert.ok(Math.abs(total - dt.lostS) < 1, `${total} vs ${dt.lostS}`);
  assert.equal(dt.rows.at(-1).kind, 'other');
  assert.match(dt.rows[0].label, /Elbow current jump/);
  assert.ok(dt.rows[0].stops >= 4);
});

test('a noted cause names the row', () => {
  const ev = c3.events.at(-1);
  const causes = { [ev.id]: { text: 'Fixture clamp loose', at: 1 } };
  const dt = downtime({ hours: c3.hours, events: c3.events, start: a3.start, end: a3.end, causes });
  assert.ok(dt.rows.some(r => r.label === 'Fixture clamp loose' && r.noted && r.stops === 1));
  assert.deepEqual(causeLabel({ kind: 'Protective stop', signs: [] }), { label: 'Protective stop, no clear sign', noted: false });
});

test('reasons given at the cell split the other lost time, and the total still adds up', () => {
  const hrs = lostHours({ hours: c3.hours, events: c3.events, start: a3.start, end: a3.end, minMinutes: 10 });
  assert.ok(hrs.length >= 3, 'the demo robot loses time in some hours');
  assert.ok(hrs.every((h, i) => i === 0 || hrs[i - 1].from > h.from), 'newest first');
  const reasons = { [hrs[0].from]: 1, [hrs[1].from]: 1, [hrs[2].from]: 2 };
  const dt = downtime({ hours: c3.hours, events: c3.events, start: a3.start, end: a3.end, reasons });
  const total = dt.rows.reduce((n, r) => n + r.seconds, 0);
  assert.ok(Math.abs(total - dt.lostS) < 1, `${total} vs ${dt.lostS}`);
  const wait = dt.rows.find(r => r.label === REASONS[1]);
  assert.ok(wait && wait.kind === 'reason' && Math.abs(wait.seconds - hrs[0].lostS - hrs[1].lostS) < 1);
  assert.equal(dt.rows.at(-1).label, 'Program not running, no reason given yet');
});

test('OEE uses only what was measured', () => {
  const o = oee({ now: a3.now, base: a3.base });
  assert.ok(o.availability > 0.5 && o.availability <= 1);
  assert.ok(o.speed > 0.8 && o.speed <= 1);
  assert.equal(o.quality, null); assert.equal(o.oee, null);
  assert.ok(Math.abs(o.withoutQuality - o.availability * o.speed) < 1e-9);
  const q = oee({ now: a3.now, base: a3.base, quality: { parts: 1000, fails: 20 } });
  assert.equal(q.quality, 0.98);
  assert.ok(Math.abs(q.oee - q.availability * q.speed * 0.98) < 1e-9);
  const tgt = oee({ now: a3.now, base: a3.base, target: 30 });
  assert.equal(tgt.idealFrom, 'target'); assert.ok(tgt.speed < o.speed);
});

test('week on week finds the weeks and what moved', () => {
  const st = weekStats(c3.hours, { end: a3.end, partsPerCycle: 1 });
  assert.ok(st.length >= 5);
  assert.equal(st[0].k, 0);
  const w = weekOnWeek(st);
  const stops = w.rows.find(r => r.key === 'stops');
  assert.ok(stops.now > stops.last); assert.equal(stops.better, false);
  assert.ok(w.moved);
  // Made-up: cycle time 10% slower this week than last.
  const t0 = Date.UTC(2026, 0, 5) / 1000, hs = [];
  for (let h = 0; h < 24 * 14; h += 6) hs.push(hour(t0 + h * 3600, 1, h < 24 * 7 ? 30 : 33));
  const m = weekOnWeek(weekStats(hs, { end: t0 + 14 * 86400 }));
  assert.equal(m.moved.key, 'cycle'); assert.equal(m.moved.better, false);
});

test('the journal has a goal for each check that is not OK, met from the latest day', () => {
  const g = goals(a3, { hours: c3.hours, events: c3.events });
  const stop = g.find(x => x.check === 'Safety stops');
  assert.ok(stop && !stop.met && stop.progress < 1);
  for (const x of g) assert.ok(x.progress >= 0 && x.progress <= 1);
  const noted = goals(a3, { hours: c3.hours, events: c3.events, causes: { [c3.events.at(-1).id]: { text: 'Clamp', at: 1 } } });
  const fix = noted.find(x => x.check === 'Fix');
  assert.ok(fix && !fix.met); assert.match(fix.title, /Clamp/);
  const early = goals(a3, { hours: c3.hours, events: c3.events, causes: { [c3.events.find(e => e.at >= a3.start).id]: { text: 'Clamp', at: 1 } } });
  assert.equal(early.find(x => x.check === 'Fix').progress, 0);
});

test('program log splits hours at each program change and keeps the numbers of each run', async () => {
  const { programLog } = await import('./insights.mjs');
  const t0 = 1_800_000_000, H = 3600;
  const hour = (k, programs, cycleS, stops = []) => ({ periodFrom: new Date((t0 + k * H) * 1000).toISOString(), periodTo: new Date((t0 + (k + 1) * H) * 1000).toISOString(), programs,
    summary: { poweredMinutes: 60, productiveShare: 0.9, stops, cycles: Array.from({ length: 10 }, (_, i) => [t0 + k * H + i * 360 + 1, cycleS]) } });
  const log = programLog([
    hour(0, undefined, 30),                                         // before the monitor sent programs: left out
    hour(1, { loaded: 'a.urp', changes: [] }, 30),
    hour(2, { loaded: 'b.urp', changes: [[t0 + 2 * H + 1800, 'b.urp']] }, 30),
    hour(3, { loaded: 'b.urp', changes: [] }, 33, [{ at: t0 + 3 * H + 100, kind: 'Protective stop' }]),
  ]);
  assert.deepEqual(log.map(r => r.name), ['b.urp', 'a.urp']);
  assert.equal(log[1].hours, 1.5);
  assert.equal(log[1].cycles, 15);
  assert.equal(log[0].cycles, 15);
  assert.equal(log[0].stops, 1);
  assert.ok(Math.abs(log[0].meanCycle - 32) < 1e-9, `mean ${log[0].meanCycle}`);
  assert.equal(log[0].from, t0 + 2 * H + 1800);
});

test('the dashboard reply becomes a program name', async () => {
  const { programName } = await import('./dashboard.mjs');
  assert.equal(programName('Loaded program: /programs/cell3/deburr_v4.urp'), 'deburr_v4.urp');
  assert.equal(programName('No program loaded'), null);
  assert.equal(programName(null), undefined);
  assert.equal(programName('could not understand'), undefined);
});

test('service due counts switched-on hours since the last service and projects the date', async () => {
  const { serviceDue, serviceIcs } = await import('./insights.mjs');
  const t0 = 1_800_000_000, H = 3600;
  // 20 days, 10 hours a day switched on.
  const hours = Array.from({ length: 20 * 24 }, (_, k) => ({ periodFrom: new Date((t0 + k * H) * 1000).toISOString(), periodTo: new Date((t0 + (k + 1) * H) * 1000).toISOString(),
    summary: { poweredMinutes: k % 24 < 10 ? 60 : 0 } }));
  const end = t0 + 20 * 24 * H;
  const a = serviceDue({ hours, everyHours: 300 });
  assert.equal(a.used, 200); assert.equal(a.left, 100); assert.equal(a.perDay, 10);
  assert.equal(a.dueAt, end + 10 * 86400);
  const b = serviceDue({ hours, everyHours: 300, lastService: t0 + 10 * 86400 });
  assert.equal(b.used, 100); assert.ok(b.fromService);
  assert.ok(serviceDue({ hours, everyHours: 150 }).overdue);
  assert.equal(serviceDue({ hours, everyHours: 0 }), null);
  const ics = serviceIcs([{ id: 'r1', dueAt: a.dueAt, title: 'Service due: Cell 1, lathe', description: '300 hours' }], { stamp: t0 });
  assert.match(ics, /BEGIN:VEVENT\r\nUID:service-r1-\d{8}@halberd/);
  assert.match(ics, /SUMMARY:Service due: Cell 1\\, lathe/);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('service by months or cycles as well: whichever comes first, and hours alone stay as they were', async () => {
  const { serviceDue, serviceRow, hasService, sortServices, serviceAsk, countedFrom } = await import('./insights.mjs');
  const t0 = Date.parse('2026-01-01T00:00:00Z') / 1000, H = 3600, D = 86400, on = s => Date.parse(`${s}T00:00:00Z`) / 1000;
  const hours = Array.from({ length: 20 * 24 }, (_, k) => ({ periodFrom: new Date((t0 + k * H) * 1000).toISOString(), periodTo: new Date((t0 + (k + 1) * H) * 1000).toISOString(),
    summary: { poweredMinutes: k % 24 < 10 ? 60 : 0, cycles: k % 24 < 10 ? [[0, 36], [36, 36]] : [] } }));
  const end = t0 + 20 * D;
  // Nothing new set: exactly the old result, with no new fields, whatever day it is.
  const old = serviceDue({ hours, everyHours: 300 });
  assert.deepEqual(serviceDue({ hours, everyHours: 300, everyMonths: 0, everyCycles: null, today: end + 90 * D }), old);
  assert.deepEqual(Object.keys(old).sort(), ['dueAt', 'everyHours', 'fromService', 'left', 'overdue', 'perDay', 'since', 'used']);
  assert.deepEqual(serviceRow(old), { hours: 100, days: 10, every: 300, overdue: false });
  // A date comes first.
  const d = serviceDue({ hours, everyHours: 300, everyMonths: 1, lastService: on('2025-12-25') });
  assert.equal(d.by, 'date'); assert.equal(d.dueAt, on('2026-01-25')); assert.equal(d.days, 4);
  assert.match(d.says, /Due by date on 25 January 2026, every month/);
  assert.deepEqual(serviceRow(d), { hours: null, days: 4, every: null, overdue: false, says: d.says });
  // Judged against today, not the last reading: a robot silent since before the date is past it.
  const quiet = serviceDue({ hours, everyMonths: 1, lastService: on('2025-12-25'), today: on('2026-03-01') });
  assert.ok(quiet.overdue); assert.equal(quiet.days, 0); assert.match(quiet.says, /Past its date, 25 January 2026/);
  assert.ok(serviceDue({ hours: [], everyMonths: 1, lastService: on('2025-12-25'), today: on('2026-03-01') }).overdue);
  // No last service: months give no date, and ask for one.
  const none = serviceDue({ hours, everyMonths: 6 });
  assert.equal(none.dueAt, null); assert.equal(none.overdue, false); assert.equal(none.days, null); assert.ok(none.unknown);
  assert.match(none.says, /Enter the last service/);
  assert.deepEqual(serviceRow(none), { hours: null, days: null, every: null, overdue: false, says: none.says, unknown: true });
  // With hours set too, the hours result stands and carries the request.
  const both = serviceDue({ hours, everyHours: 300, everyMonths: 6 });
  assert.equal(both.dueAt, old.dueAt); assert.match(both.note, /Enter the last service/); assert.equal(serviceRow(both).hours, 100);
  // The end of a month stays in the month it lands in.
  assert.equal(serviceDue({ hours, everyMonths: 1, lastService: on('2026-01-31') }).dueAt, on('2026-02-28'));
  // Cycles count only when the last service is inside the readings held.
  const c = serviceDue({ hours, everyHours: 5000, everyCycles: 500, lastService: t0 });
  assert.equal(c.by, 'cycles'); assert.equal(c.used, 400); assert.equal(c.left, 100);
  assert.equal(c.days, Math.ceil(100 / (280 / 14)));
  assert.match(c.says, /100 cycles left of 500/);
  assert.match(serviceDue({ hours, everyCycles: 300, lastService: t0 }).says, /100 cycles past the 300/);
  for (const lastService of [t0 - 365 * D, null]) {
    const u = serviceDue({ hours, everyCycles: 100000, lastService });
    assert.equal(u.dueAt, null); assert.equal(u.days, null); assert.ok(u.unknown);
    assert.match(u.says, /400 counted since 1 January 2026/);
    assert.doesNotMatch(u.says, /left/);
    // Nothing is said to be counted from a service whose cycles cannot be counted.
    assert.ok(!countedFrom(u));
  }
  // A service that is recorded is named, with why its cycles cannot be counted, and is not asked for again.
  const old365 = serviceDue({ hours, everyCycles: 100000, lastService: t0 - 365 * D });
  assert.match(old365.says, /last service is recorded as 1 January 2025, before the readings held begin/);
  assert.doesNotMatch(old365.says, /Enter the last service/);
  assert.equal(serviceAsk(old365), 'Change the service');
  assert.equal(serviceAsk(serviceDue({ hours, everyHours: 300, everyCycles: 100000, lastService: t0 - 365 * D })), 'Change the service');
  assert.equal(serviceAsk(serviceDue({ hours, everyCycles: 100000 })), 'Enter the last service');
  assert.equal(serviceAsk(serviceDue({ hours, everyHours: 300, everyMonths: 6 })), 'Enter the last service');
  assert.equal(serviceAsk(d), 'Change the interval or the last service date');
  assert.ok(countedFrom(d)); assert.ok(!countedFrom(serviceDue({ hours, everyMonths: 6 })));
  // With no readings at all an interval that is set is still set: the result says what is missing.
  assert.match(serviceDue({ hours: [], everyMonths: 6, today: end }).says, /6-month interval.*Enter the last service/);
  assert.match(serviceDue({ hours: [], everyCycles: 100, lastService: t0, today: end }).says, /No readings are held/);
  // Hours first: the hours result, unchanged.
  assert.deepEqual(serviceDue({ hours, everyHours: 300, everyMonths: 24, lastService: t0 }), serviceDue({ hours, everyHours: 300, lastService: t0 }));
  assert.ok(hasService({ everyMonths: 6 })); assert.ok(!hasService({})); assert.ok(!hasService(undefined));
  assert.equal(serviceDue({ hours: [], everyHours: 6 }), null);
  // The timeline: by due date once a date or cycles are about; with hours alone, by hours left as before.
  const row = (name, hours, days, more = {}) => ({ name, service: { hours, days, overdue: false, ...more } });
  assert.deepEqual(sortServices([row('a', 50, 3), row('b', 2, 40), row('c', 9, 1, { overdue: true })]).map(r => r.name), ['c', 'b', 'a']);
  assert.deepEqual(sortServices([row('date', null, 300, { says: 'x' }), row('soon', 2, 1), row('none', null, null, { says: 'y', unknown: true })]).map(r => r.name), ['soon', 'date', 'none']);
});
