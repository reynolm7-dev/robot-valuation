import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSummaries, fromWire } from './rules.mjs';
import { fitLine, wearTrend, sparesForecast, renderWear, wearVerdict } from './wear.mjs';

import { hour } from './test-helpers.mjs';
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
  assert.match(html, /Order now/);
  assert.match(html, /never orders anything/);
  // A spare that has to be ordered now makes the overall verdict Act now, even if this week's checks are fine.
  const v = wearVerdict(t, s);
  assert.equal(v.level, 'act');
  assert.match(v.text, /Shoulder joint current is \+\d+%.*order the shoulder spare now/);
  // With a short lead time the same wear is only Watch, and no wear means no verdict at all.
  assert.equal(wearVerdict(t, sparesForecast(t, [{ joint: 'Shoulder', leadTimeWeeks: 1 }])).level, 'watch');
  assert.equal(wearVerdict({ joints: [{ name: 'Shoulder', status: 'steady', weeksLeft: null }] }, []), null);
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

test('a joint that eased off shows its fall with a minus sign', () => {
  const { hours, base, end } = run(42, -0.01);
  const html = renderWear(wearTrend(hours, base, end), []);
  assert.match(html, /−\d+%/); assert.doesNotMatch(html, />-\d+%/);
});
