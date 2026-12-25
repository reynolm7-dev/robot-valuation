import test from 'node:test';
import assert from 'node:assert/strict';
import { traceFor } from './trace.mjs';
import { fromWire, mergeSummaries } from './rules.mjs';
import { byMachine } from './machines.mjs';

// One arm, 16 running hours a day: a grip of 200 ms, a cycle of 60 s and 5 A at the shoulder until day 10, then slower.
const T0 = Date.parse('2027-01-04T06:00:00Z') / 1000, HOUR = 3600, DAY = 86400;
const iso = at => new Date(at * 1000).toISOString();
function hour(from, { grip = 0.2, cycle = 60, amps = 5, hot = 40, vac = 0.8, level = 'ok', check = 'Grip time', samples = 36000 } = {}) {
  const cycles = Array.from({ length: Math.floor(3240 / cycle) }, (_, k) => [from + k * cycle, cycle, 1, amps, 3, 1, 0.3, 0.2]);
  return { periodFrom: iso(from), findings: [{ check, level, detail: '' }], robot: { serial: 'R1' },
    summary: { v: 1, from, to: from + HOUR, minutes: 60, samples, poweredMinutes: 60, productiveShare: 0.9, stops: [], programStops: [], maxTemperature: [30, hot, 30, 30, 30, 30], payloadKg: 1,
      grips: cycles.map(() => grip), vacuum: cycles.map(() => vac), cycles: samples ? cycles : [] } };
}
const days = (n, o, from = 0) => Array.from({ length: n * 16 }, (_, i) => hour(T0 + (from + Math.floor(i / 16)) * DAY + (i % 16) * HOUR, o));
const hours = [...days(10), ...days(6, { grip: 0.3, cycle: 66, amps: 6, hot: 63, vac: 0.7, level: 'act' }, 10)];
const base = mergeSummaries(hours.slice(0, 48).map(h => fromWire(h.summary)));
const began = T0 + 10 * DAY, now = T0 + 15 * DAY + 16 * HOUR;
const f = o => ({ subject: 'R1', kind: 'arm', check: 'Grip time', from: began, last: now, open: true, repairs: [], cause: null, stops: null, fact: '', ...o });
const arm = { hours, base, now };

test('one value a running hour, against the robot\'s own normal and the limits the check uses', () => {
  const x = traceFor(f(), arm);
  assert.equal(x.form, 'line'); assert.equal(x.step, 'hour'); assert.equal(x.unit, 'ms'); assert.equal(x.worse, 'high');
  assert.equal(x.normal, 200); assert.equal(x.watch, 250); assert.equal(x.act, 300);
  assert.equal(x.points.at(-1).v, 300); assert.equal(x.points.at(-1).hit, true);
  assert.equal(x.points[0].v, 200); assert.equal(x.points[0].hit, false);
  assert.equal(x.points.filter(p => p.hit).length, 96, 'the same hours the finding counts');
});

test('it starts a week before the problem, so its normal can be seen, and ends with the data', () => {
  const x = traceFor(f(), arm);
  assert.equal(x.from, began - 7 * DAY); assert.equal(x.to, now);
  assert.ok(x.points.every(p => p.at >= x.from && p.at <= x.to));
});

test('each check of an arm is read from its own part of the summary', () => {
  const at = (check, last) => { const x = traceFor(f({ check }), arm); return [x.unit, x.normal, x.points.at(-1).v, x.watch, x.act, x.worse].map(v => typeof v === 'number' ? Math.round(v * 100) / 100 : v); };
  assert.deepEqual(at('Cycle time'), ['s', 60, 66, 66, 75, 'high']);
  assert.deepEqual(at('Shoulder joint current'), ['A', 5, 6, 5.75, 6.5, 'high']);
  assert.deepEqual(at('Joint temperature'), ['°C', 40, 63, 60, 70, 'high']);
  assert.deepEqual(at('Vacuum at pick'), ['', 0.8, 0.7, 0.72, 0.64, 'low']);
  assert.deepEqual(at('Time producing'), ['%', 90, 90, 90, 75, 'low']);
});

test('a closed finding stops a little after its last step, not at today', () => {
  const fixed = began + 2 * DAY, x = traceFor(f({ open: false, last: fixed, repairs: [{ at: fixed, what: 'Replaced a part' }], result: { to: fixed + 2 * DAY } }), arm);
  assert.equal(x.to, fixed + 3 * DAY);
  assert.deepEqual(x.repairs, [{ at: fixed, what: 'Replaced a part' }]);
});

test('an hour without data is left out, never drawn as 0', () => {
  const x = traceFor(f(), { ...arm, hours: [...hours.slice(0, -1), hour(now - HOUR, { samples: 0 })] });
  assert.equal(x.points.at(-1).at, now - 2 * HOUR);
  assert.ok(x.points.every(p => p.v > 0));
});

test('repeated stops are counted by day: those with the finding\'s sign, and the others', () => {
  const stop = (at, joint) => ({ at, kind: 'Protective stop', signs: [{ kind: 'current', joint }], summary: '' });
  const same = [stop(began + 100, 'Elbow'), stop(began + 200, 'Elbow'), stop(began + 2 * DAY, 'Elbow')], other = stop(began + 300, 'Wrist 1');
  const x = traceFor(f({ check: 'Safety stops', cause: { kind: 'Protective stop', sign: 'current', joint: 'Elbow' }, stops: same }), { ...arm, stories: [...same, other], timezone: 'Europe/Dublin' });
  assert.equal(x.form, 'count'); assert.match(x.names.same, /current jump on the elbow/i);
  const on = x.days.find(d => d.at <= began && began < d.at + DAY);
  assert.deepEqual([on.same, on.other], [2, 1]);
  assert.equal(x.days.reduce((n, d) => n + d.same, 0), 3);
  assert.equal(x.days.length, 13, 'every day of the span is there, with or without a stop');
});

test('days the stop records do not reach are left out, not shown as days without a stop', () => {
  const same = [began + 100, began + 200, began + 300].map(at => ({ at, kind: 'Protective stop', signs: [{ kind: 'speed' }], summary: '' }));
  const x = traceFor(f({ check: 'Safety stops', cause: { kind: 'Protective stop', sign: 'speed' }, stops: same }), { ...arm, stories: same, stopsSince: began - 2 * DAY, timezone: 'UTC' });
  assert.equal(x.days.length, 8); assert.ok(x.days[0].at <= began - 2 * DAY);
});

test('a closed stop finding older than the stop records has nothing to draw', () => {
  const g = f({ check: 'Safety stops', cause: { kind: 'Protective stop', sign: 'speed' }, stops: [], open: false, last: began + 2 * DAY });
  assert.equal(traceFor(g, { ...arm, now: began + 30 * DAY, stories: [], stopsSince: began + 16 * DAY }), null);
});

test('a machine is read once a day: its signal, its alarms, or the share of its time it waited', () => {
  const mh = (from, o) => ({ periodFrom: iso(from), machine: { id: 'mill', kind: 'cnc', name: 'Mill' }, summary: { minutes: 60, states: { running: 50, starved: 10, ...o.states }, cycles: 10, alarms: o.alarms || [], signals: { spindleLoad: o.load ?? 50 } } });
  const alarm = (from, code, text) => ({ at: from + 60, code, text, seconds: 40 });
  const list = [...Array.from({ length: 160 }, (_, i) => mh(T0 + Math.floor(i / 16) * DAY + (i % 16) * HOUR, {})),
    ...Array.from({ length: 96 }, (_, i) => { const from = T0 + (10 + Math.floor(i / 16)) * DAY + (i % 16) * HOUR; return mh(from, { load: 60, alarms: i % 8 ? i % 16 === 3 ? [alarm(from, 'B', 'Low oil')] : [] : [alarm(from, 'A', 'Door open')], states: { running: 40, starved: 20 } }); })];
  const m = byMachine(list)[0], x = c => traceFor(f({ subject: 'm:mill', kind: 'machine', check: c }), { machine: m, now });
  const load = x('Spindle load while cutting');
  assert.deepEqual([load.step, load.unit, load.normal, Math.round(load.watch), Math.round(load.act), load.points.at(-1).v], ['day', '%', 50, 55, 60, 60]);
  const alarms = traceFor(f({ subject: 'm:mill', kind: 'machine', check: 'Alarms', fact: '18 this week, 2.6 a day. Most often: Door open (12)' }), { machine: m, now, timezone: 'UTC' });
  assert.equal(alarms.form, 'count'); assert.deepEqual([alarms.days.at(-1).same, alarms.days.at(-1).other], [2, 1]); assert.equal(alarms.names.same, 'Door open'); assert.equal(alarms.days[0].same, 0);
  const wait = x('Waiting for parts'); assert.equal(Math.round(wait.points.at(-1).v), 33); assert.equal(Math.round(wait.normal), 17); assert.deepEqual([wait.watch, wait.act], [10, 20]);
  assert.equal(x('Blocked').points.at(-1).v, 0);
});

test('a mobile robot and a humanoid are read once a day', () => {
  const rec = (d, h, o) => ({ id: 'X', from: T0 + d * DAY + h * HOUR, sched: 60, work: 50, charge: 0, bat: [90, 90 - (o.drain ?? 10)], done: 100 - (o.failed ?? 0), failed: o.failed ?? 0, fails: {}, jointC: [40, 40, o.knee ?? 50, 40, 40, 40] });
  const list = Array.from({ length: 16 * 12 }, (_, i) => rec(Math.floor(i / 16), i % 16, i >= 16 * 9 ? { drain: 15, failed: 10, knee: 72 } : {}));
  const x = (check, kind) => traceFor(f({ subject: 'X', kind, check, from: T0 + 9 * DAY, last: T0 + 12 * DAY, fact: 'Left knee reached 72 °C' }), { robot: { id: 'X', kind }, hours: list, now: T0 + 12 * DAY });
  const failed = x('Failed tasks', 'amr'); assert.equal(failed.step, 'day'); assert.equal(failed.points.at(-1).v, 10); assert.equal(failed.normal, 0); assert.deepEqual([failed.watch, failed.act], [3, 8]);
  const battery = x('Battery health', 'amr'); assert.equal(battery.worse, 'low'); assert.ok(battery.points.at(-1).v < battery.normal); assert.equal(battery.unit, 'h');
  const knee = x('Joint temperature', 'humanoid'); assert.equal(knee.points.at(-1).v, 72); assert.equal(knee.normal, 50); assert.deepEqual([knee.watch, knee.act], [62, 70]); assert.match(knee.what, /left knee/i);
});

test('without readings there is nothing to draw', () => {
  assert.equal(traceFor(f(), { hours: [], base: null, now }), null);
  assert.equal(traceFor(f({ check: 'Something new' }), arm), null);
  assert.equal(traceFor(f(), { now }), null, 'a kept record whose robot has gone');
});
