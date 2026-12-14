import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyOf, detect, anomalies, robust, METRICS } from './anomaly.mjs';

const DAY = 86400, dayOf = t => Math.floor(t / DAY) * DAY;
// One record a day: utilisation u, `units` done, `failed` failed, a 30 s cycle unless given.
const rec = (d, u, { units = 400, failed = 2, cyc = 30, wh = 2000, planned = 480 } = {}) => ({ t: d * DAY + 3600, planned, work: planned * u, units, failed, wh, cycSec: cyc * units, cycN: units });
const wobble = i => [0, 0.01, -0.01, 0.005, -0.005][i % 5];

test('median absolute deviation', () => {
  assert.deepEqual(robust([1, 2, 3, 4, 100]), { median: 3, mad: 1 });
});

test('a sharp drop in utilisation is Act now, with expected and observed', () => {
  const hours = Array.from({ length: 20 }, (_, i) => rec(i, 0.8 + wobble(i)));
  hours.push(rec(20, 0.5));
  const r = detect({ id: 'A' }, dailyOf(hours, dayOf));
  const a = r.anomalies.find(x => x.metric === 'util');
  assert.ok(a, 'flagged');
  assert.equal(a.level, 'act');
  assert.equal(Math.round(a.expected * 100), 80);
  assert.equal(Math.round(a.observed * 100), 50);
  assert.equal(a.base.length, 14);
  assert.match(a.text, /against an expected 80%/);
});

test('better than usual is not flagged, and a small wobble is not either', () => {
  const hours = Array.from({ length: 20 }, (_, i) => rec(i, 0.8 + wobble(i)));
  hours.push(rec(20, 0.95), rec(21, 0.78));
  const r = detect({ id: 'A' }, dailyOf(hours, dayOf));
  assert.equal(r.anomalies.filter(x => x.metric === 'util').length, 0);
});

test('days in a row are one anomaly at their worst day; idle days are left out', () => {
  const hours = Array.from({ length: 20 }, (_, i) => rec(i, 0.8 + wobble(i), { cyc: 30 + wobble(i) * 10 }));
  hours.push(rec(20, 0.8, { cyc: 34 }), rec(21, 0.8, { cyc: 38 }), { t: 22 * DAY, planned: 0, work: 0, units: 0 }, rec(23, 0.8, { cyc: 36 }));
  const r = detect({ id: 'A' }, dailyOf(hours, dayOf));
  const c = r.anomalies.filter(x => x.metric === 'cycle');
  assert.equal(c.length, 1);
  assert.equal(c[0].days, 3);
  assert.equal(Math.round(c[0].observed), 38);
  assert.equal(c[0].from, 20 * DAY);
});

test('too little history says learning and flags nothing', () => {
  const hours = [rec(0, 0.8), rec(1, 0.8), rec(2, 0.3)];
  const r = detect({ id: 'A' }, dailyOf(hours, dayOf));
  assert.equal(r.anomalies.length, 0);
  assert.equal(r.status.util, 'learning');
  const all = anomalies([{ asset: { id: 'A' }, hours }], dayOf);
  assert.equal(all.learning.length, 1);
});

test('every metric has a label, a direction and a floor', () => {
  for (const M of Object.values(METRICS)) { assert.ok(M.label && (M.bad === 1 || M.bad === -1)); assert.ok(M.floor(10) > 0); }
});
