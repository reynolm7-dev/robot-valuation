import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSummaries, fromWire } from './rules.mjs';
import { fitLine, wearTrend, sparesForecast, renderWear } from './wear.mjs';

const AMPS = [0.5, 3.5, 2.4, 0.4, 0.02, 0.03];
// One hour of 60 cycles of 30 s, with the shoulder's current multiplied by `k`.
export const hour = (t, k = 1, seconds = 30) => ({ periodFrom: new Date(t * 1000).toISOString(), summary: { v: 1, from: t, to: t + 3600, minutes: 60,
  samples: 36000, poweredMinutes: 60, productiveShare: 1, stops: [], programStops: [], maxTemperature: [30, 30, 30, 30, 30, 30], payloadKg: 1,
  cycles: Array.from({ length: 60 }, (_, i) => [t + i * seconds, seconds, ...AMPS.map((a, j) => j === 1 ? a * k : a)]) } });
const T0 = Date.UTC(2027, 0, 4) / 1000, DAY = 86400;
const run = (days, perWeek, seconds = () => 30) => {
  const hours = [];
  for (let d = 0; d < days; d++) for (let h = 8; h < 12; h++) hours.push(hour(T0 + d * DAY + h * 3600, 1 + perWeek * Math.max(0, d - 3) / 7, seconds(d)));
  const base = mergeSummaries(hours.filter(h => Date.parse(h.periodFrom) / 1000 < T0 + 3 * DAY).map(h => fromWire(h.summary)));
  return { hours, base, end: T0 + days * DAY };
};

test('fitLine finds slope and fit', () => {
  const f = fitLine([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }]);
  assert.equal(f.slope, 2); assert.equal(f.intercept, 1); assert.equal(f.r2, 1);
});

test('a joint wearing 3% a week shows weeks to Act now; the others stay steady', () => {
  const { hours, base, end } = run(42, 0.03);
  const t = wearTrend(hours, base, end);
  assert.ok(t.ready);
  const sh = t.joints[1];
  assert.equal(sh.status, 'wearing');
  assert.ok(Math.abs(sh.risePerWeek - 0.03) < 0.003, `rise a week ${sh.risePerWeek}`);
  // Rise now about 3% × (42-3)/7 = 16.7%; (30 - 16.7) / 3 = about 4.4 weeks left.
  assert.ok(sh.weeksLeft > 3.5 && sh.weeksLeft < 5.5, `weeks left ${sh.weeksLeft}`);
  assert.equal(t.joints[0].status, 'steady');
  assert.equal(t.joints[4].status, 'n/a');

  const s = sparesForecast(t, [{ joint: 'Shoulder', part: 'Shoulder drive, size 3', leadTimeWeeks: 4, priceEur: 2400 }]);
  assert.equal(s.length, 1);
  assert.equal(s[0].orderInWeeks, 0);   // 4.4 weeks of wear, 4 weeks lead time, 1 week margin: order now
  assert.ok(s[0].urgent);
  const html = renderWear(t, s);
  assert.match(html, /Shoulder drive, size 3/);
  assert.match(html, /Now/);
  assert.match(html, /never orders anything/);
});

test('no trend before 4 weeks, or after the job changes', () => {
  let { hours, base, end } = run(20, 0.03);
  assert.equal(wearTrend(hours, base, end).ready, false);
  assert.match(renderWear(wearTrend(hours, base, end), []), /at least 4 weeks/);
  ({ hours, base, end } = run(42, 0.03, d => d > 30 ? 40 : 30));
  const t = wearTrend(hours, base, end);
  assert.equal(t.ready, false);
  assert.match(renderWear(t, []), /the job changed/);
});
