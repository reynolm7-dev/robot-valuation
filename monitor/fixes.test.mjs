import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFix, fixLabel } from './fixes.mjs';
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
