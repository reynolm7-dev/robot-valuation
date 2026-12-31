import test from 'node:test';
import assert from 'node:assert/strict';
import { tally, fleetTally, addTallies, headline, change, signedOff, HEADLINE } from './scorecard.mjs';
import { siteSettings, plannedAt } from './shifts.mjs';
import { demoSite } from './demo-site.mjs';

const T0 = Date.parse('2026-12-07T00:00:00Z') / 1000, H = 3600;
// Every planned hour, those with no reading included.
const due = x => x.plannedHours + x.unreadHours;
// A robot that runs 45 of 60 minutes each hour from 06:00 to 14:00 UTC, 30 cycles of 60 s an hour (some slower).
// Monitoring started the day before, so the whole day counts (see the test on the first recorded hour).
const watched = { periodFrom: new Date((T0 - 86400) * 1000).toISOString(), summary: null };
const robot = (serial, hours = 8) => ({ serial, hours: [watched, ...Array.from({ length: hours }, (_, i) => ({ periodFrom: new Date((T0 + (6 + i) * H) * 1000).toISOString(),
  summary: { poweredMinutes: 60, productiveShare: 0.75, cycles: Array.from({ length: 30 }, (_, k) => ({ seconds: k < 24 ? 60 : 90 })) } }))] });

test('the five numbers follow their definitions', () => {
  const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00' }] });
  const x = tally([robot('1')], { from: T0, to: T0 + 86400, cfg, partsPerCycle: 2 });
  assert.equal(x.plannedHours, 8); assert.equal(x.clockHours, 24); assert.equal(x.runningHours, 6); assert.equal(x.parts, 480);
  const h = headline(x, { eurPerPart: 1.5, quality: { good: 470, scrap: 10 } });
  assert.equal(h.uptime, 0.75);                          // 6 running hours of 8 planned
  assert.equal(h.utilisation, 0.25);                     // 6 of 24 clock hours
  assert.equal(h.performance, 240 * 60 / (6 * 3600));    // 240 cycles at the 60 s ideal, over 6 hours running
  assert.ok(Math.abs(h.oee - 0.75 * (2 / 3) * (470 / 480)) < 1e-9);
  assert.equal(h.lostHours, 2); assert.equal(h.lostParts, 160); assert.equal(h.downtimeCost, 240);
  // No value of a part, no euro; no sign-offs, OEE without quality and says so.
  assert.equal(headline(x, { eurPerPart: 1.5, eurPerStoppedHour: 200 }).downtimeCost, headline(x).lostHours * 200);   // the factory's own figure wins
  const bare = headline(x);
  assert.equal(bare.downtimeCost, null); assert.equal(bare.oeeWithQuality, false); assert.ok(Math.abs(bare.oee - 0.5) < 1e-9);
  // A target cycle from Settings is the ideal.
  const t45 = headline(tally([robot('1')], { from: T0, to: T0 + 86400, cfg: { ...cfg, target: 45 } }));
  assert.equal(t45.performance, 240 * 45 / (6 * 3600));
});

// A day of three shifts, for the tests where every hour is planned.
const CLOCK = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Round the clock', from: '00:00', to: '24:00' }] });

test('with no shifts set the hours each robot usually runs are planned; robots add up', () => {
  const cfg = siteSettings({ timezone: 'UTC' });
  const x = tally([robot('1'), robot('2', 4)], { from: T0, to: T0 + 86400, cfg });
  assert.equal(x.plannedHours, 8 + 4); assert.equal(x.clockHours, 48); assert.equal(x.runningHours, 9); assert.equal(x.robotsWithData, 2);
  assert.equal(headline(x).uptime, 9 / 12);
  const all = tally([robot('1'), robot('2', 4)], { from: T0, to: T0 + 86400, cfg: CLOCK }); assert.equal(due(all), 48); assert.equal(all.plannedHours, 12); assert.equal(headline(all).uptime, 9 / 12);
  assert.equal(headline(tally([], { from: T0, to: T0 + 86400, cfg })).uptime, null);
});

test('hours before a robot\'s first recorded hour are not planned, and a robot never seen adds none', () => {
  const cfg = CLOCK;
  const fresh = { serial: 'new', hours: robot('x').hours.slice(1) };          // first hour at 06:00
  const x = tally([fresh], { from: T0, to: T0 + 86400, cfg });
  assert.equal(due(x), 18); assert.equal(x.unreadHours, 10); assert.equal(x.clockHours, 8); assert.equal(headline(x).uptime, 6 / 8);
  assert.equal(tally([{ serial: 'none', hours: [] }], { from: T0, to: T0 + 86400, cfg }).plannedHours, 0);
  // Silent after its first hour: today's hours are missing, neither planned time nor time it stood still.
  const quiet = tally([{ serial: 'quiet', hours: [watched] }], { from: T0, to: T0 + 86400, cfg }); assert.equal(quiet.plannedHours, 0); assert.equal(quiet.unreadHours, 24);
  const f = fleetTally([{ hours: [{ id: 'A', from: T0 + 12 * H, work: 30, done: 10, failed: 0 }] }], { from: T0, to: T0 + 86400, cfg });
  assert.equal(due(f), 12); assert.equal(f.plannedHours, 1);
});

test('changes and sign-offs', () => {
  assert.deepEqual(change({ uptime: 0.8 }, { uptime: 0.75 }, 'uptime').points.toFixed(1), '5.0');
  assert.equal(change({ output: 110 }, { output: 100 }, 'output').share.toFixed(2), '0.10');
  assert.equal(change({ output: 1 }, { output: null }, 'output'), null);
  assert.deepEqual(signedOff([{ at: T0 + 10, good: 5, scrap: 1 }, { at: T0 - 10, good: 9, scrap: 9 }], T0, T0 + 86400), { good: 5, scrap: 1, shifts: 1 });
  for (const m of Object.values(HEADLINE)) assert.ok(m.how.length > 40);
});

test('reliability, energy and status', async () => {
  const { robotState, METRICS } = await import('./scorecard.mjs');
  const cfg = siteSettings({ timezone: 'UTC' });
  const r = robot('1');
  r.hours[1].summary.stops = [{ at: T0 + 6 * H + 60 }]; r.hours[2].summary.stops = [{ at: T0 + 7 * H }];
  for (const h of r.hours.slice(1)) h.summary.energyWh = 500;
  const x = tally([r], { from: T0, to: T0 + 86400, cfg });
  const h = headline(x, { eurPerKwh: 0.3 });
  assert.equal(h.safetyStops, 2); assert.equal(h.mtbf, 3); assert.equal(h.mttr, null);
  assert.equal(h.energyKwh, 4); assert.ok(Math.abs(h.energyCost - 1.2) < 1e-9); assert.ok(Math.abs(h.energyCostPerPart - 1.2 / 240) < 1e-12);
  assert.equal(headline(tally([robot('2')], { from: T0, to: T0 + 86400, cfg })).mtbfAtLeast, 6);
  const end = T0 + 14 * H;
  assert.equal(robotState(r, end).state, 'running');
  assert.equal(robotState(r, end).data, 'live');
  assert.equal(robotState(r, end + 5 * H).data, 'stale');
  assert.equal(robotState(r, end + 30 * H).state, 'nodata');
  r.hours.at(-1).summary.productiveShare = 0; assert.equal(robotState(r, end).state, 'idle');
  r.hours.at(-1).summary.poweredMinutes = 0; assert.equal(robotState(r, end).state, 'off');
  assert.equal(robotState({ hours: [] }, end).state, 'nodata');
  assert.equal(new Set(METRICS.map(m => m.id)).size, METRICS.length);
  for (const m of METRICS) assert.ok(['Measured', 'Worked out', 'Estimate', 'Entered'].includes(m.kind), m.id);
});

test('shifts with working days: weekends are not planned', () => {
  const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
  assert.equal(plannedAt(T0 + 7 * H, cfg), true);                  // Monday 07:00
  assert.equal(plannedAt(T0 + 5 * 86400 + 7 * H, cfg), false);     // Saturday 07:00
  assert.equal(plannedAt(T0 + 15 * H, cfg), false);                 // outside the shift
  assert.equal(due(tally([robot('a')], { from: T0, to: T0 + 7 * 86400, cfg })), 40);
  assert.throws(() => siteSettings({ shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Monday'] }] }), /days must be like/);
});

test('mobile robots and humanoids get the same numbers from the same arithmetic', () => {
  const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00' }] });
  // 8 hours on shift, 45 minutes working each, 30 tasks an hour of which one failed; the quickest pace is 90 s a task.
  const hours = [{ id: 'H-1', from: T0 - 86400, sched: 0, work: 0, done: 0, failed: 0 }, ...Array.from({ length: 8 }, (_, i) => ({ id: 'H-1', from: T0 + (6 + i) * H, sched: 60, work: 45, done: 29, failed: 1, estop: 0, wh: 300 }))];
  const x = fleetTally([{ hours }], { from: T0, to: T0 + 86400, cfg }), h = headline(x);
  assert.equal(x.plannedHours, 8); assert.equal(x.runningHours, 6);
  assert.equal(h.uptime, 0.75); assert.equal(h.utilisation, 0.25);
  assert.equal(h.performance, 1); assert.equal(h.quality, 29 / 30);
  assert.equal(h.oee, 0.75 * 29 / 30);
  // Added to an arm, the group's uptime is the planned-hour total, not an average of shares.
  const both = headline(addTallies([x, tally([robot('a', 4)], { from: T0, to: T0 + 86400, cfg })]));
  assert.equal(both.uptime, (6 + 3) / 12); assert.equal(both.unreadHours, 4);
});

test('the demo factory: the group number is the robots added up, whichever way it is cut', () => {
  const site = demoSite({ now: Date.parse('2026-12-11T22:00:00Z') / 1000 }), cfg = siteSettings(site.settings);
  const robots = Object.entries(site.hours.reduce((m, h) => ((m[h.robot.serial] ||= []).push(h), m), {})).map(([serial, hours]) => ({ serial, hours }));
  const end = Math.max(...site.hours.map(h => Date.parse(h.periodFrom) / 1000)) + H, from = end - 7 * 86400;
  const group = headline(tally(robots, { from, to: end, cfg }));
  const each = headline(addTallies(robots.map(r => tally([r], { from, to: end, cfg }))));
  for (const k of ['uptime', 'utilisation', 'oee']) assert.ok(Math.abs(group[k] - each[k]) < 1e-9, k);
  // Planned hours are the shifts on their working days: under a 24-hour week, over the 80 hours of the day shifts.
  const x = tally(robots, { from, to: end, cfg });
  assert.ok(x.plannedHours / robots.length > 80 && x.plannedHours / robots.length < 168);
  assert.ok(group.utilisation < group.uptime);
});

test('a night shift nobody attends isn\'t downtime for the robots that never run it', () => {
  const cfg = siteSettings({ timezone: 'UTC', unattended: ['Night'], shifts: [{ name: 'Day', from: '06:00', to: '14:00' }, { name: 'Night', from: '22:00', to: '06:00' }] });
  const span = { from: T0, to: T0 + 86400, cfg }, day = robot('1'), both = { ...robot('2'), hours: [...robot('2').hours, { periodFrom: new Date((T0 + 22 * H) * 1000).toISOString(), summary: { poweredMinutes: 60, productiveShare: 1, cycles: [] } }] };
  assert.equal(tally([day], span).plannedHours, 8); assert.equal(headline(tally([day], span)).uptime, 0.75); assert.equal(headline(tally([day], span)).lostHours, 2);
  assert.equal(due(tally([both], span)), 16); assert.equal(due(tally([day, both], span)), 24, 'each robot by its own hours');
  assert.equal(fleetTally([{ hours: [{ from: T0 - 86400 }, { from: T0 + 7 * H, work: 60, done: 10, failed: 0 }] }], span).unreadHours, 7);
});

test('a time with no readings at all is not known, and hours missing inside one are counted as such', () => {
  const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00' }] }), next = { from: T0 + 86400, to: T0 + 2 * 86400, cfg };
  const none = tally([robot('1')], next), h = headline(none, { eurPerStoppedHour: 100, eurPerPart: 2 });
  assert.equal(none.plannedHours, 0); assert.equal(none.unreadHours, 8);
  for (const k of ['output', 'uptime', 'utilisation', 'oee', 'lostHours', 'downtimeCost', 'safetyStops']) assert.equal(h[k], null, k);
  assert.equal(tally([robot('1')], { from: T0, to: T0 + 86400, cfg }).unreadHours, 0);
  assert.equal(tally([robot('1', 6)], { from: T0, to: T0 + 86400, cfg }).unreadHours, 2);
  // One robot with readings beside one without: the figures stand, and the missing hours are said.
  const both = addTallies([none, tally([{ serial: '2', hours: [...robot('2').hours, { periodFrom: new Date((T0 + 86400 + 6 * H) * 1000).toISOString(), summary: { poweredMinutes: 60, productiveShare: 1, cycles: [] } }] }], next)]);
  assert.equal(headline(both).output, 0); assert.equal(both.unreadHours, 15); assert.equal(headline(both).unreadHours, 15);
  // The same for a mobile robot.
  const f = fleetTally([{ hours: [{ from: T0 + 6 * H, work: 30, done: 4, failed: 0 }] }], next);
  assert.equal(f.unreadHours, 8); assert.equal(headline(f).uptime, null);
});

test('planned hours no reading came for are left out of uptime, utilisation, OEE and downtime cost, and counted beside them', () => {
  const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00' }], target: null }), period = { from: T0, to: T0 + 86400, cfg };
  const hour = (k, share, summary = { poweredMinutes: 60, productiveShare: share, cycles: Array(60).fill([0, 60]) }) => ({ periodFrom: new Date((T0 + k * H) * 1000).toISOString(), summary });
  // Six of the eight planned hours came, each half spent running; two never did.
  const six = [6, 7, 8, 9, 10, 11].map(k => hour(k, 0.5)), x = tally([{ hours: six }], period), h = headline(x, { eurPerStoppedHour: 100 });
  assert.equal(x.unreadHours, 2); assert.equal(h.unreadHours, 2); assert.equal(h.uptime, 0.5); assert.equal(h.lostHours, 3); assert.equal(h.downtimeCost, 300);
  // 18 hours on the clock from its first, less the two missing. A night with no reading is the cell switched off, not a missing one.
  assert.equal(h.utilisation, 3 / 16); assert.equal(h.oee, 0.5 * h.performance);
  // A file that says the reader read nothing is no reading either.
  const empty = tally([{ hours: [...six, hour(12, 0, null), hour(13, 0, null)] }], period); assert.equal(empty.unreadHours, 2); assert.equal(headline(empty).uptime, 0.5);
  assert.equal(headline(tally([{ hours: [hour(6, 0, null)] }], period)).uptime, null);
  // An hour that was read and stood still is downtime, as ever.
  assert.equal(headline(tally([{ hours: [...six, hour(12, 0), hour(13, 0)] }], period)).uptime, 3 / 8);
  // Mobile robots by the same rule, and a group adds up.
  const f = fleetTally([{ hours: [6, 7, 8, 9].map(k => ({ from: T0 + k * H, work: 30, done: 5, failed: 0 })) }], period); assert.equal(f.unreadHours, 4); assert.equal(headline(f).uptime, 0.5); assert.equal(headline(f).lostHours, 2);
  assert.equal(headline(addTallies([x, f])).uptime, 0.5); assert.equal(addTallies([x, f]).unreadHours, 6);
});
