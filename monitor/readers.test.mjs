import test from 'node:test';
import { equipmentFromData } from './readers-demo.mjs';
import assert from 'node:assert/strict';
import { received, readerLog, health, stopCodes, latestReadings, connectorsSeen, demoFiles, exampleGap, attention, sayDay, refusals, refusedHours, exampleRefused, WHY } from './readers.mjs';
import { siteSettings } from './shifts.mjs';
import fs from 'node:fs';

const H = 3600, DAY = 86400, T = Date.UTC(2026, 11, 14) / 1000;   // a Monday, 00:00 UTC, the same as Dublin in December
const cfg = siteSettings({ shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
const file = (t, extra = {}) => ({ periodFrom: new Date(t * 1000).toISOString(), periodTo: new Date((t + H) * 1000).toISOString(), summary: { samples: 100 }, agent: { version: '0.2.0', reconnects: 0, offlineMinutes: 0 }, ...extra });
// Mon and Tue, 06:00 to 14:00.
const week = () => [0, 1].flatMap(d => Array.from({ length: 8 }, (_, h) => file(T + d * DAY + (6 + h) * H)));
const robot = hours => [{ serial: 'A', name: 'Cell 1', hours }];
const run = hours => received({ robots: robot(hours), cfg, now: T + 2 * DAY, days: 7, grace: 0 });

test('every planned hour that arrived counts', () => {
  const r = run(week()).robots[0];
  assert.deepEqual([r.expected, r.arrived, r.empty, r.missing, r.share, r.gaps.length], [16, 16, 0, 0, 1, 0]);
  assert.equal(r.lastAt, T + DAY + 14 * H);
});

test('a gap is named with its times, and only planned hours are counted', () => {
  const hours = week().filter(f => ![T + 10 * H, T + 11 * H, T + 12 * H].includes(Date.parse(f.periodFrom) / 1000));
  const r = run(hours).robots[0];
  assert.deepEqual([r.expected, r.arrived, r.missing], [16, 13, 3]);
  assert.deepEqual(r.gaps, [{ from: T + 10 * H, to: T + 13 * H, hours: 3, kind: 'none' }]);
  assert.equal(r.share, 13 / 16);
});

test('one outage across a night is one gap', () => {
  const hours = week().filter(f => { const t = Date.parse(f.periodFrom) / 1000; return !(t >= T + 12 * H && t < T + DAY + 8 * H); });
  const r = run(hours).robots[0];
  assert.deepEqual(r.gaps, [{ from: T + 12 * H, to: T + DAY + 8 * H, hours: 4, kind: 'none' }]);
});

test('a file with no readings in it is told apart from no file', () => {
  const hours = week().map(f => Date.parse(f.periodFrom) / 1000 === T + 7 * H ? { ...f, summary: null } : f);
  const r = run(hours).robots[0];
  assert.deepEqual([r.arrived, r.empty, r.missing], [15, 1, 0]);
  assert.deepEqual(r.gaps, [{ from: T + 7 * H, to: T + 8 * H, hours: 1, kind: 'empty' }]);
});

test('hours before the first upload are not expected, and a silent reader is missing up to now', () => {
  const r = received({ robots: robot(week().slice(8)), cfg, now: T + 3 * DAY, days: 7, grace: 0 }).robots[0];
  assert.deepEqual([r.expected, r.arrived, r.missing], [16, 8, 8]);
  assert.equal(r.gaps[0].from, T + 2 * DAY + 6 * H);
});

test('a long weekend the plan allows for is not silence; planned hours missed after it are', () => {
  // Four days a week: every planned hour arrives, the last on Thursday at 14:00.
  const short = siteSettings({ shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu'] }] });
  const hours = [0, 1, 2, 3].flatMap(d => Array.from({ length: 8 }, (_, h) => file(T + d * DAY + (6 + h) * H)));
  const at = now => received({ robots: robot(hours), cfg: short, now, days: 7, grace: 0 });
  const monday = at(T + 7 * DAY + 6 * H);   // before the first planned hour of the week is over
  assert.equal(monday.robots[0].silent, false);
  assert.deepEqual(attention({ received: monday }), []);
  assert.equal(at(T + 7 * DAY + 9 * H).robots[0].silent, true);
  assert.equal(at(T + 30 * DAY).robots[0].silent, true);
});

test('the hour just finished is given time to arrive', () => {
  const r = received({ robots: robot(week().slice(0, -1)), cfg, now: T + DAY + 14 * H + 60, days: 7 }).robots[0];
  assert.equal(r.missing, 0);
});

test('a robot with no uploads has no share', () => {
  assert.equal(run([]).robots[0].share, null);
});

test('the reader log adds up what each reader reported', () => {
  const hours = week(); hours[3].agent = { version: '0.2.0', reconnects: 2, offlineMinutes: 12.5 }; hours.at(-1).agent.pending = 4;
  hours[2].summary = { samples: 100, stops: [{ at: T, kind: 'Protective stop' }] };
  const [r] = readerLog({ robots: robot(hours), from: T, to: T + 2 * DAY });
  assert.deepEqual([r.version, r.files, r.reconnects, r.offlineMinutes, r.waiting, r.stops], ['0.2.0', 16, 2, 12.5, 4, 1]);
  assert.equal(readerLog({ robots: robot([file(T, { agent: { offlineMinutes: 0 } })]), from: T, to: T + DAY })[0].version, null);
});

test('health is only what the uploads show', () => {
  assert.deepEqual(health(robot(week())), { lastUpload: T + DAY + 14 * H, versions: ['0.2.0'] });
  assert.deepEqual(health([]), { lastUpload: null, versions: [] });
});

test('each stop carries the controller number where the reader has it', () => {
  const sample = (t, safety_mode) => ({ timestamp: t, safety_mode });
  const events = [{ robot: { serial: 'A' }, at: T, kind: 'Protective stop', samples: [sample(T - 1, 1), sample(T, 3)] },
    { robot: { serial: 'A' }, at: T + 60, kind: 'Program stopped', samples: [sample(T + 60, 1)] }];
  const files = [{ connector: { id: 'mill', kind: 'mtconnect' }, readings: [{ assetId: 'mill', t: (T + 120) * 1000, signal: 'condition:c1', value: 'fault', raw: { code: 'T-204', text: 'Tool life reached' } },
    { assetId: 'mill', t: (T + 130) * 1000, signal: 'condition:c1', value: 'normal', raw: {} }] }];
  const s = stopCodes({ events, files, nameOf: () => 'Cell 1' });
  assert.deepEqual(s.map(x => [x.name, x.what, x.code]), [['mill', 'Tool life reached', 'T-204'], ['Cell 1', 'Program stopped', null], ['Cell 1', 'Protective stop', 'Safety mode 3']]);
});

test('the latest reading of each signal, and which reader sent it', () => {
  const files = [1, 2].map(n => ({ connector: { id: 'line-2', kind: 'mqtt' }, from: new Date((T + n) * 1000).toISOString(), to: new Date((T + n) * 1000).toISOString(), count: 1,
    readings: [{ assetId: 'press', t: (T + n) * 1000, signal: 'speed', value: n, unit: 'rpm', quality: 'good' }] }));
  assert.deepEqual(latestReadings(files).map(r => [r.asset, r.signal, r.value, r.kind, r.t]), [['press', 'speed', 2, 'mqtt', T + 2]]);
  assert.deepEqual(connectorsSeen(files), [{ id: 'line-2', kind: 'mqtt', batches: 2, readings: 2, last: T + 2 }]);
});

test('the demo readers follow the demo machines and are the same each time', () => {
  const hours = [{ machine: { id: 'm-mill', kind: 'cnc', name: 'Mill', model: 'x' }, periodFrom: new Date(T * 1000).toISOString(), periodTo: new Date((T + H) * 1000).toISOString(),
    summary: { states: { running: 50, idle: 10 }, cycles: 30, signals: { spindleLoad: 55 }, alarms: [{ at: T + 5, code: 'T-204', text: 'Tool life reached' }] } },
  { machine: { id: 'm-conv', kind: 'conveyor', name: 'Conveyor' }, periodFrom: new Date(T * 1000).toISOString(), periodTo: new Date((T + H) * 1000).toISOString(), summary: { states: { running: 1, idle: 59 }, cycles: 2, signals: { motorCurrent: 2 }, alarms: [] } }];
  const files = demoFiles(hours);
  assert.deepEqual(files.map(f => f.connector.kind), ['mtconnect', 'mqtt']);
  assert.deepEqual(files, demoFiles(hours));
  assert.equal(latestReadings(files).find(r => r.signal === 'state' && r.asset === 'Conveyor').value, 'idle');
});

test('an example gap takes planned hours out without touching the rest', () => {
  const hours = week(), cut = exampleGap(hours, cfg, T + 2 * DAY);
  assert.equal(hours.length, 16);
  const r = run(cut).robots[0];
  assert.ok(r.missing >= 3 && r.gaps.length === 1, JSON.stringify(r.gaps));
});

test('the equipment the demo already knows', () => {
  const rows = equipmentFromData({ settings: { robots: { A: { name: 'Cell 1' } } }, hours: [{ robot: { serial: 'A', model: 'UR10e' } }],
    machines: [{ machine: { id: 'm', kind: 'cnc', name: 'Mill', model: '3-axis' } }, { machine: { id: 'm', kind: 'cnc', name: 'Mill', model: '3-axis' } }] });
  assert.deepEqual(rows.map(r => [r.id, r.name, r.kind, r.protocol]), [['A', 'Cell 1', 'Robot arm', 'RTDE'], ['m', 'Mill', 'CNC machine', 'MTConnect']]);
});

test('missing readings ask for a person, and never say a robot was off', () => {
  const hours = week().filter(f => Date.parse(f.periodFrom) / 1000 !== T + 10 * H);
  const [a] = attention({ received: run(hours) });
  assert.deepEqual([a.id, a.source, a.sev, a.href], ['readers:A', 'readers', 'warn', '#/readers']);
  assert.match(a.fact, /1 hour/);
  assert.doesNotMatch(`${a.title} ${a.fact} ${a.next}`, /\boff\b/);
  assert.deepEqual(attention({ received: run(week()) }), []);
});

test('the reader log says nothing where nothing was reported, never 0', () => {
  const [r] = readerLog({ robots: robot([]), from: T, to: T + DAY });
  assert.deepEqual([r.files, r.reconnects, r.offlineMinutes, r.lastAt], [0, null, null, null]);
});

test('a silent reader\'s gap grows with the clock', () => {
  const at = days => received({ robots: robot(week()), cfg, now: T + days * DAY, days: 7, grace: 0 }).robots[0].missing;
  assert.deepEqual([at(2), at(3), at(4)], [0, 8, 16]);
});

test('a robot with nothing in what is loaded needs a person, and has no share', () => {
  const r = run([]);
  assert.equal(r.robots[0].share, null);
  assert.match(attention({ received: r })[0].fact, /No readings/);
});

test('stops are counted from the hourly files, which no limit on stop recordings cuts short', () => {
  const stops = n => Array.from({ length: n }, (_, i) => ({ at: T + i, kind: 'Protective stop' }));
  const hours = week().map(f => ({ ...f, summary: { samples: 100, stops: stops(8) } }));
  assert.equal(readerLog({ robots: robot(hours), from: T, to: T + 2 * DAY })[0].stops, 128);
  assert.equal(readerLog({ robots: robot(week().map(f => ({ ...f, summary: null }))), from: T, to: T + 2 * DAY })[0].stops, null);
});

test('the last reading is the last hour that held one; files since with none are named apart', () => {
  const hours = [...week(), ...[2, 3].map(d => file(T + d * DAY + 6 * H, { summary: null }))];
  const r = received({ robots: robot(hours), cfg, now: T + 4 * DAY, days: 7, grace: 0 }).robots[0];
  assert.equal(r.lastAt, T + DAY + 14 * H);
  assert.equal(r.emptyAt, T + 3 * DAY + 7 * H);
});

const none = siteSettings({});
const worked = days => Array.from({ length: days }, (_, d) => d).filter(d => d % 7 < 5).flatMap(d => Array.from({ length: 8 }, (_, h) => file(T + d * DAY + (6 + h) * H, { summary: { samples: 100, productiveShare: 0.9, poweredMinutes: 60 } })));
const unread = (from, days) => Array.from({ length: days * 24 }, (_, h) => file(from + h * H, { summary: null }));

test('with no shifts set, hours without readings do not teach that the robot is not run', () => {
  const hours = [...worked(14), ...unread(T + 14 * DAY, 20)];
  const r = received({ robots: robot(hours), cfg: none, now: T + 34 * DAY, days: 7, grace: 0 }).robots[0];
  assert.deepEqual([r.expected, r.arrived, r.empty, r.silent], [40, 0, 40, true]);
});

test('a robot that has never sent a reading is silent, not fine', () => {
  const r = received({ robots: robot(unread(T, 20)), cfg: none, now: T + 20 * DAY, days: 7, grace: 0 });
  assert.deepEqual([r.robots[0].lastAt, r.robots[0].silent, r.robots[0].arrived], [null, true, 0]);
  assert.match(attention({ received: r })[0].fact, /No readings/);
});

test('long silence is silence even when no hour was expected', () => {
  // One early-morning run a fortnight ago and nothing since: no usual hours to expect.
  const hours = [file(T + 6 * H, { summary: { samples: 100, productiveShare: 0, poweredMinutes: 60 } })];
  const r = received({ robots: robot(hours), cfg: none, now: T + 14 * DAY, days: 7, grace: 0 });
  assert.equal(r.robots[0].silent, true);
  assert.match(attention({ received: r })[0].fact, /No readings for 13 days/);
  assert.equal(received({ robots: robot(worked(5)), cfg: none, now: T + 7 * DAY + 6 * H, days: 7, grace: 0 }).robots[0].silent, false, 'a weekend is not silence');
});

test('a timed routine never calls an unknown robot fine', () => {
  const two = [...robot(week()), { serial: 'B', name: 'Cell 2', hours: [] }];
  assert.equal(sayDay({ robots: two, cfg, now: T + 2 * DAY }), 'no readings from Cell 2');
  assert.equal(sayDay({ robots: robot(week()), cfg, now: T + 2 * DAY }), 'every planned hour arrived');
  assert.equal(sayDay({ robots: [...robot(week().slice(0, -2)), two[1]], cfg, now: T + 2 * DAY }), '2 hours without readings, and no readings from Cell 2');
});

test('a machine alarm with no code of its own is not put down to the safety mode', () => {
  const [a] = stopCodes({ files: [{ readings: [{ signal: 'condition:x', value: 'fault', t: T * 1000, assetId: 'Mill' }] }] });
  const [b] = stopCodes({ events: [{ at: T, robot: { serial: 'A' }, kind: 'Program stopped' }] });
  assert.deepEqual([a.machine, a.code, b.machine, b.code], [true, null, false, null]);
});

test('a robot connected within the days asked for says since when; one connected before does not', () => {
  const at = days => received({ robots: robot(week()), cfg, now: T + 2 * DAY, days, grace: 0 }).robots[0].since;
  assert.equal(at(7), T + 6 * H); assert.equal(at(1), null);
});

const no = (over = {}) => ({ kind: 'summary', name: 'summary-20261214T100000Z-A.json', why: 'period', times: 1, received_at: new Date((T + 11 * H) * 1000).toISOString(), ...over });

test('refused files are grouped by kind and reason, newest first, each with what to do', () => {
  const list = refusals([no(), no({ name: 'b', received_at: new Date((T + 12 * H) * 1000).toISOString() }), no({ kind: 'readings', why: 'budget', times: 7, name: 'c' }), no({ kind: 'command', why: 'kind', name: 'd' }), no({ why: 'something new', name: 'e' })]);
  assert.deepEqual(list.map(x => [x.kind, x.why, x.files]), [['summary', 'period', 2], ['readings', 'budget', 7], ['command', 'kind', 1], ['summary', 'something new', 1]]);
  assert.deepEqual([list[0].from, list[0].to], [T + 11 * H, T + 12 * H]);
  assert.ok(list.every(x => x.what && x.says && x.next));
  assert.doesNotMatch(JSON.stringify(list), /undefined/);
});

test('every reason the database can give has words here', () => {
  const sql = fs.readFileSync(new URL('../supabase/monitor.sql', import.meta.url), 'utf8');
  const reasons = /check \(why in \(([^)]+)\)\)/.exec(sql)[1].match(/\w+/g);
  assert.deepEqual(Object.keys(WHY).sort(), reasons.sort());
});

test('a gap whose file was refused is told apart from one with no file', () => {
  const gap = { from: T + 10 * H, to: T + 12 * H, hours: 2, kind: 'none' };
  assert.equal(refusedHours([no()], 'A', gap), 1);
  assert.equal(refusedHours([no(), no()], 'A', gap), 1);
  assert.equal(refusedHours([no({ name: 'summary-20261214T100000Z-B.json' }), no({ name: 'summary-20261214T130000Z-A.json' }), no({ kind: 'event', name: 'event-20261214T100000Z-A.json' })], 'A', gap), 0);
});

test('refused files ask for a person for three days after the newest', () => {
  const all = { received: run(week()), refused: [no(), no({ name: 'b' })] };
  const [a] = attention({ ...all, now: T + 2 * DAY });
  assert.deepEqual([a.id, a.source, a.sev, a.href], ['readers:refused', 'readers', 'warn', '#/readers']);
  assert.match(a.fact, /2 files/);
  assert.deepEqual(attention({ ...all, now: T + 4 * DAY }), []);
  assert.deepEqual(attention({ received: run(week()), refused: null, now: T }), []);
});

test('the example of a refused file is one the database could give', () => {
  const [x] = refusals(exampleRefused(T)); assert.ok(WHY[x.why]); assert.ok(x.to <= T);
});
