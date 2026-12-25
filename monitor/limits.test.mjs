import test from 'node:test';
import assert from 'node:assert/strict';
import { OWN_CHECKS, limitProblems, attention, dryRun, actNowMoments, answersFrom, escalationProblems, escalate, UPLOAD_S, routineProblems, routineRuns } from './limits.mjs';

const H = 3600, DAY = 86400, T = Date.UTC(2026, 11, 14) / 1000, tz = 'Europe/Dublin';
const hour = (t, over = {}, findings = []) => ({ periodFrom: new Date(t * 1000).toISOString(), findings,
  summary: { v: 1, from: t, to: t + H - 1, minutes: 60, samples: 100, poweredMinutes: 60, productiveShare: 0.95, stops: [], programStops: [], maxTemperature: [30, 30, 30, 30, 30, 30], cycles: [], ...over } });
const hot = c => ({ maxTemperature: [c, 30, 30, 30, 30, 30] });
// Three quiet days, then one hour at 55 °C (under the built-in 60) and one at 72 °C (over its 70).
const robots = [{ serial: 'A', name: 'Cell 1', hours: [hour(T), hour(T + DAY), hour(T + 2 * DAY), hour(T + 4 * DAY + 9 * H, hot(55)), hour(T + 5 * DAY + 9 * H, hot(72))] }];
const temp = { id: 'l1', check: 'temperature', robot: '', watch: 50, act: 65 };
const run = limits => dryRun({ robots, limits, now: T + 7 * DAY, days: 14, tz });

test('a limit needs a known check and numbers that make sense', () => {
  assert.deepEqual(limitProblems(temp), []);
  assert.ok(limitProblems({ check: 'speed', watch: 1 }).length);
  assert.ok(limitProblems({ check: 'temperature', watch: null, act: null }).length);
  assert.ok(limitProblems({ check: 'temperature', watch: 70, act: 60 }).length);
  assert.ok(limitProblems({ check: 'producing', watch: 50, act: 80 }).length, 'for time producing, lower is worse');
  assert.deepEqual(limitProblems({ check: 'producing', watch: 80, act: 50 }), []);
  assert.ok(limitProblems({ check: 'temperature', watch: 9999 }).length);
  assert.equal(Object.keys(OWN_CHECKS).length, 5);
});

test('the built-in check stays beside your own limit, and the run says which spoke', () => {
  const { rows, counts } = run([temp]);
  assert.deepEqual(rows.map(r => [r.value, r.spoke, r.own, r.builtin, r.level]), [[72, 'both', 'act', 'act', 'act'], [55, 'yours', 'watch', 'ok', 'watch']]);
  assert.deepEqual(counts, { builtin: 0, yours: 1, both: 1 });
});

test('a looser limit of your own never hides the built-in check', () => {
  const { rows } = run([{ ...temp, watch: 80, act: 90 }]);
  assert.deepEqual(rows.map(r => [r.value, r.spoke, r.builtin, r.own]), [[72, 'built-in', 'act', 'ok']]);
});

test('a limit for one robot wins over the one for the site', () => {
  const { rows } = run([temp, { id: 'l2', check: 'temperature', robot: 'A', watch: 75, act: 80 }]);
  assert.deepEqual(rows.map(r => r.spoke), ['built-in']);
});

test('once a day for each robot and check', () => {
  const two = [{ ...robots[0], hours: [...robots[0].hours, hour(T + 5 * DAY + 11 * H, hot(68))] }];
  assert.equal(dryRun({ robots: two, limits: [temp], now: T + 7 * DAY, days: 14, tz }).rows.length, 2);
});

test('act now moments come from the readings and from your limits', () => {
  const r = [{ serial: 'A', name: 'Cell 1', hours: [hour(T, {}, [{ check: 'Grip time', level: 'act', detail: 'slow' }]), hour(T + H, {}, [{ check: 'Grip time', level: 'act' }])] }];
  const m = actNowMoments({ robots: r, limits: [], now: T + DAY, days: 7, tz });
  assert.deepEqual(m.map(x => [x.serial, x.check, x.at]), [['A', 'Grip time', T]]);
});

test('escalation stops telling people once somebody answers', () => {
  const steps = [{ who: 'Shift lead', after: 0 }, { who: 'Maintenance', after: 30 }, { who: 'Manager', after: 120 }];
  assert.deepEqual(escalationProblems({ steps }), []);
  assert.ok(escalationProblems({ steps: [] }).length);
  assert.ok(escalationProblems({ steps: [{ who: 'a', after: 0 }, { who: '', after: 10 }] }).length);
  assert.ok(escalationProblems({ steps: [{ who: 'a', after: 0 }, { who: 'b', after: 60 }, { who: 'c', after: 30 }] }).length);
  const alerts = [{ at: T, serial: 'A' }, { at: T + DAY, serial: 'A' }];
  const answers = answersFrom({ activity: [{ at: T + H + UPLOAD_S + 45 * 60, subject: 'robot:A', what: 'Looked at the gripper', who: 'Ann' }, { at: T + 60, subject: 'robot:B', what: 'x' }], work: [], serials: ['A'] });
  const [first, second] = escalate({ alerts, steps, answers });
  assert.deepEqual(first.told.map(s => s.who), ['Shift lead', 'Maintenance']);
  assert.match(first.answered.what, /gripper/);
  assert.deepEqual(second.told.map(s => [s.who, s.at]), [['Shift lead', T + DAY + H + UPLOAD_S], ['Maintenance', T + DAY + H + UPLOAD_S + 30 * 60], ['Manager', T + DAY + H + UPLOAD_S + 120 * 60]]);
  assert.equal(second.answered, null);
});

test('a task made about a robot counts as an answer', () => {
  assert.equal(answersFrom({ work: [{ at: T, href: '#/finding/r%3AA%3Agrip', title: 'Check' }, { at: T, issue: 'r:A:Grip time', title: 'y' }], serials: ['A'] }).length, 2);
});

test('a timed routine lists the times it would have run, on the factory clock', () => {
  const r = { time: '07:30', days: ['Mon', 'Wed'], who: 'Shift lead', what: 'readings' };
  assert.deepEqual(routineProblems(r), []);
  assert.ok(routineProblems({ ...r, time: '7.30' }).length);
  assert.ok(routineProblems({ ...r, days: [] }).length);
  assert.deepEqual(routineRuns({ routine: r, tz, now: T + 7 * DAY, days: 7 }), [T + 2 * DAY + 7.5 * H, T + 7.5 * H]);
  // In summer Dublin is an hour ahead of UTC.
  const june = Date.UTC(2026, 5, 15) / 1000;
  assert.deepEqual(routineRuns({ routine: { ...r, days: ['Mon'] }, tz, now: june + DAY, days: 1 }), [june + 6.5 * H]);
});

test('a limit on a plain reading needs no first days', () => {
  const r = [{ serial: 'A', name: 'Cell 1', hours: [hour(T, hot(55))] }];
  assert.equal(dryRun({ robots: r, limits: [temp], now: T + DAY, days: 14, tz }).rows.length, 1);
});

test('for cycle time and current, the built-in word is the one the reader sent against its own normal', () => {
  const cyc = seconds => ({ cycles: Array.from({ length: 12 }, (_, i) => [T + i * seconds, seconds, 1, 1, 1, 1, 1, 1]) });
  const r = [{ serial: 'A', name: 'Cell 1', hours: [hour(T, cyc(10)), hour(T + 5 * DAY, cyc(10.5), [{ check: 'Cycle time', level: 'act' }])] }];
  const [row] = dryRun({ robots: r, limits: [{ check: 'cycle', robot: '', watch: 3, act: 20 }], now: T + 6 * DAY, days: 3, tz }).rows;
  assert.deepEqual([row.builtin, row.own, row.spoke], ['act', 'watch', 'both']);
});

test('attention: only what your own limit caught in the last day, the built-in check having said nothing', () => {
  const row = (over) => ({ at: T, serial: 'A', name: 'Cell 1', check: 'temperature', label: 'Joint temperature', unit: '°C', value: 55, level: 'act', spoke: 'yours', ...over });
  const run = { rows: [row(), row({ serial: 'B', spoke: 'both' }), row({ serial: 'C', at: T - 2 * DAY }), row({ at: T - 3600, level: 'watch' })] };
  const out = attention({ run, now: T + 3600 });
  assert.deepEqual(out.map(x => [x.id, x.sev, x.source, x.href]), [['readers:A:temperature', 'crit', 'readers', '#/readers/alerts']]);
  assert.equal(out[0].fact, 'Joint temperature reached 55 °C, past your limit');
});

test('escalation is counted from when the alert could first have gone out: the end of its hour and the upload', () => {
  const steps = [{ who: 'Lead', after: 0 }, { who: 'Maintenance', after: 30 }];
  const alerts = [{ at: T, serial: 'A', name: 'Cell 1', check: 'x' }];
  // A note ten minutes into the hour is not an answer to an alert nobody has had yet.
  const [a] = escalate({ alerts, steps, answers: [{ at: T + 600, serial: 'A', what: 'note' }] });
  assert.equal(a.from, T + H + UPLOAD_S);
  assert.equal(a.answered, null);
  assert.deepEqual(a.told.map(x => x.at), [a.from, a.from + 1800]);
});
