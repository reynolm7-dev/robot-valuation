import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFix, fixLabel, wentAway } from './fixes.mjs';
import { hour } from './test-helpers.mjs';

const H = 3600, t0 = Date.parse('2026-11-02T00:00:00Z') / 1000;
// n running hours from t, with grips of `grip` seconds and `cycles` cycles an hour.
const run = (t, n, { grip = 0.21, cycles = 60 } = {}) => Array.from({ length: n }, (_, k) => {
  const h = hour(t + k * H);
  h.summary.cycles = h.summary.cycles.slice(0, cycles);
  h.summary.grips = h.summary.cycles.map(() => grip);
  return h;
});
// Three days of normal, three days with a slow gripper and fewer cycles, then the fix.
const fixAt = t0 + 6 * 86400;
const history = [...run(t0, 72), ...run(t0 + 3 * 86400, 72, { grip: 0.34, cycles: 55 })];
const fix = { at: fixAt, checks: ['Grip time'], l: 'act' };

test('checkFix waits for a day of running hours after the fix', () => {
  const c = checkFix([...history, ...run(fixAt, 10)], fix);
  assert.equal(c.status, 'checking'); assert.equal(c.ran, 10); assert.equal(c.need, 14);
  assert.equal(fixLabel(c), 'Checking: 14 more running hours needed');
});

test('checkFix: back to normal is Fixed, checked, with the parts gained against the hours before', () => {
  const c = checkFix([...history, ...run(fixAt, 60)], fix);
  assert.equal(c.status, 'fixed'); assert.equal(c.ran, 48);
  assert.equal(c.partsAfter, 48 * 60); assert.equal(c.partsBefore, 48 * 55); assert.equal(c.gain, 48 * 5);
  assert.equal(c.checks[0].level, 'ok');
  assert.equal(fixLabel(c), 'Fixed, checked');
});

test('checkFix: parts gained count the pace, so time lost to something else does not', () => {
  // The two days before the fix were short of material: half the producing time, half the parts, the same slow pace.
  const short = h => { h.summary.cycles = h.summary.cycles.slice(0, 27); h.summary.productiveShare = 27 / 55; return h; };
  const before = history.map((h, k) => k >= 96 ? short(h) : h);
  const c = checkFix([...before, ...run(fixAt, 60)], fix);
  assert.equal(c.partsAfter - c.partsBefore, 48 * 33);   // the raw count would have credited the fix with 1,584 parts
  assert.equal(c.gain, 48 * 5);
  // The same repair with the shortage after it instead: the raw count goes down, the pace still shows the gain.
  const after = run(fixAt, 48).map(h => { h.summary.cycles = h.summary.cycles.slice(0, 30); h.summary.productiveShare = 0.5; return h; });
  const d = checkFix([...run(t0, 72), ...run(t0 + 3 * 86400, 72, { grip: 0.34, cycles: 55 }), ...after], fix);
  assert.ok(d.partsAfter < d.partsBefore); assert.equal(d.gain, 24 * 5);
});

test('checkFix: only the hours since the problem began count as before the fix', () => {
  // The problem began 10 running hours before the fix: the 38 normal hours before that would have halved its pace.
  const h2 = [...run(t0, 134), ...run(fixAt - 10 * H, 10, { grip: 0.34, cycles: 55 }), ...run(fixAt, 48)];
  assert.equal(checkFix(h2, { ...fix, from: fixAt - 10 * H }).gain, 48 * 5);
  assert.ok(checkFix(h2, fix).gain < 48 * 2);
  assert.equal(checkFix(h2, { ...fix, from: fixAt - 5 * H }).gain, null);   // under a shift before it: too little to say
});

test('checkFix: the same signal still high is Still high, and no parts gained', () => {
  const c = checkFix([...history, ...run(fixAt, 30, { grip: 0.34, cycles: 55 })], fix);
  assert.equal(c.status, 'still'); assert.equal(c.checks[0].level, 'act'); assert.equal(c.gain, 0);
  assert.match(c.checks[0].detail, /ms from grip to gripped/);
});

test('checkFix: from Act now down to Watch is Better, still flagged', () => {
  const c = checkFix([...history, ...run(fixAt, 30, { grip: 0.28 })], fix);
  assert.equal(c.checks[0].level, 'watch'); assert.equal(c.status, 'better');
});

test('checkFix: a later problem does not change a verdict that has its 48 hours', () => {
  const c = checkFix([...history, ...run(fixAt, 48), ...run(fixAt + 48 * H, 48, { grip: 0.4 })], fix);
  assert.equal(c.status, 'fixed');
});

// ---- Repeated safety stops --------------------------------------------------------------------------------------------
import { checkStops } from './fixes.mjs';
const stop = (at, joint = 'Elbow') => ({ at, kind: 'Protective stop', seconds: 20, signs: [{ kind: 'current', joint, text: '' }, { kind: 'moving', text: '' }] });
const quiet = [...run(t0, 144)], stopFix = { at: fixAt, checks: ['Safety stops'], l: 'act' };
// Four stops with an elbow current jump in the 60 running hours before the repair: one about every 15 hours.
const four = [60, 45, 30, 15].map(h => stop(fixAt - h * H));

test('checkFix: a repair for repeated stops waits until three more would have been due', () => {
  const day = checkFix([...quiet, ...run(fixAt, 30)], stopFix, { stories: four });
  assert.equal(day.status, 'checking');   // a quiet day after four stops in a week proves little
  assert.equal(day.ran + day.need, 46);   // 61 running hours, 4 stops: three more are due within 46
  const c = checkFix([...quiet, ...run(fixAt, 60)], stopFix, { stories: four });
  assert.equal(c.status, 'fixed'); assert.equal(c.ran, 46); assert.equal(c.again, 0);
  assert.equal(fixLabel(c), 'Fixed, checked'); assert.match(c.checks[0].detail, /^No more stops with that sign in the 46 running hours after/);
});

test('checkFix: more stops with the same sign say so at once, other stops do not count', () => {
  const c = checkFix([...quiet, ...run(fixAt, 20)], stopFix, { stories: [...four, stop(fixAt + 5 * H), stop(fixAt + 12 * H)] });
  assert.equal(c.status, 'still'); assert.equal(c.again, 2); assert.equal(fixLabel(c), 'Still happening');
  const other = checkFix([...quiet, ...run(fixAt, 60)], stopFix, { stories: [...four, stop(fixAt + 5 * H, 'Base'), stop(fixAt + 12 * H, 'Base')] });
  assert.equal(other.status, 'fixed');
  const one = checkFix([...quiet, ...run(fixAt, 60)], stopFix, { stories: [...four, stop(fixAt + 5 * H)] });
  assert.equal(one.status, 'better');
});

test('checkFix: a repair for stops and a signal is judged on both', () => {
  const c = checkFix([...history, ...run(fixAt, 60, { grip: 0.34, cycles: 55 })], { ...stopFix, checks: ['Safety stops', 'Grip time'] }, { stories: four });
  assert.equal(c.status, 'still'); assert.deepEqual(c.checks.map(x => [x.check, x.level]), [['Safety stops', 'ok'], ['Grip time', 'act']]);
  // Without the stop windows the older rate check still answers, as before.
  assert.equal(checkFix([...quiet, ...run(fixAt, 30)], stopFix).status, 'fixed');
  assert.equal(checkStops([...quiet, ...run(fixAt, 60)], four, { at: fixAt, from: four[0].at }, { kind: 'Protective stop', sign: 'current', joint: 'Elbow' }).status, 'fixed');
});

test('a repair is checked on a robot whose cycles are not found, by the hours its program ran', () => {
  const T = Date.parse('2027-01-04T00:00:00Z') / 1000, at = i => new Date((T + i * 3600) * 1000).toISOString();
  const hs = Array.from({ length: 8 * 24 }, (_, i) => { const hot = i >= 96 && i < 120; return { periodFrom: at(i), baseline: { from: 'a', to: 'b' }, findings: hot ? [{ check: 'Joint temperature', level: 'watch', detail: 'Hottest: Elbow at 64.0 °C' }] : [],
    summary: { v: 1, from: T + i * 3600, to: T + (i + 1) * 3600, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: 0.95, stops: [], programStops: [], maxTemperature: Array(6).fill(hot ? 64 : 40), payloadKg: 1, cycles: [] } }; });
  assert.equal(checkFix(hs, { at: T + 120 * 3600, checks: ['Joint temperature'], l: 'watch', from: T + 96 * 3600 }).status, 'fixed');
});

test('time producing is not called normal again before the robot\'s normal is learned', () => {
  const T = Date.parse('2027-01-04T00:00:00Z') / 1000, run = n => Array.from({ length: n }, (_, i) => ({ periodFrom: new Date((T + i * 3600) * 1000).toISOString(), findings: [],
    summary: { v: 1, from: T + i * 3600, to: T + (i + 1) * 3600, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: 0.95, stops: [], programStops: [], maxTemperature: Array(6).fill(40), payloadKg: 1, cycles: [[T + i * 3600, 30, 1, 1, 1, 1, 1, 1]] } }));
  const at = n => wentAway({ hours: run(n), base: { productiveShare: 0.95 } }, { check: 'Time producing', last: T - 86400 });
  assert.deepEqual([at(48).normal, at(48).need, at(80).normal], [false, null, true]);
});
