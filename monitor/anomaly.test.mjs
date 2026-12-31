import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyOf, detect, anomalies, robust, unusualDays, METRICS } from './anomaly.mjs';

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

// A figure for each planned hour, and the power each unit takes, move with how long the day was: only like days compare.
const full20 = () => Array.from({ length: 20 }, (_, i) => rec(i, 0.8 + wobble(i)));

test('a morning that has hardly started is not read as a drop', () => {
  const r = detect({ id: 'A' }, dailyOf([...full20(), rec(20, 0.2, { planned: 60, units: 10, failed: 0, wh: 40 })], dayOf));
  assert.deepEqual(r.anomalies.map(a => a.metric), []);
  assert.equal(r.status.util, 'ok', 'the full days before it were still checked');
});

test('a warm-up hour does not look like a robot that draws more power', () => {
  const r = detect({ id: 'A' }, dailyOf([...full20(), rec(20, 0.8, { planned: 60, units: 50, failed: 0, wh: 500 })], dayOf));
  assert.deepEqual(r.anomalies.map(a => a.metric), []);
});

test('a short Sunday is compared with other short days, never with a full one', () => {
  const hours = Array.from({ length: 42 }, (_, i) => i % 7 === 6 ? rec(i, 0.4, { planned: 120, units: 40, failed: 0 }) : rec(i, 0.8 + wobble(i)));
  assert.equal(detect({ id: 'A' }, dailyOf(hours, dayOf)).anomalies.length, 0);
});

test('a slightly shorter day still counts, and a real drop on it is flagged', () => {
  const r = detect({ id: 'A' }, dailyOf([...full20(), rec(20, 0.5, { planned: 440 })], dayOf));
  assert.ok(r.anomalies.some(a => a.metric === 'util'));
});

test('a robot arm is not asked about charging', () => {
  const D = 86400, h = (d, work) => Array.from({ length: 8 }, (_, k) => ({ t: d * D + (8 + k) * 3600, planned: 60, work, units: 60 })), hours = Array.from({ length: 21 }, (_, d) => h(d, d === 20 ? 10 : 50)).flat();
  const of = kind => anomalies([{ asset: { id: 'A', name: 'A', kind }, hours }], t => Math.floor(t / D) * D).list.find(x => x.metric === 'util').means;
  assert.equal(of('arm'), 'Less of its planned time was spent working: look at waiting and stops that day.');
  assert.equal(of('amr'), 'Less of its planned time was spent working: look at waiting, faults and charging that day.');
});

test('three readings out of range on one day are one unusual day', () => {
  const at = (asset, day) => ({ asset: { id: asset }, day });
  assert.equal(unusualDays([at('A', 5 * DAY), at('A', 5 * DAY), at('A', 5 * DAY)]), 1);
  assert.equal(unusualDays([at('A', 5 * DAY), at('B', 5 * DAY), at('B', 6 * DAY)]), 2, 'the same day at two robots is still one day');
  assert.equal(unusualDays([]), 0);
});

test('a day no readings came for is not known: it is no working day, no zero and nothing unusual', () => {
  const hours = Array.from({ length: 20 }, (_, i) => rec(i, 0.8 + wobble(i)));
  hours.push({ t: 20 * DAY + 3600, planned: 480, work: 0, units: 0, failed: 0, wh: null, cycSec: 0, cycN: 0, silent: true });
  const days = dailyOf(hours, dayOf);
  assert.equal(days.length, 20);
  assert.equal(detect({ id: 'A' }, days).anomalies.length, 0);
  // A day the robot did report on and did nothing is a real 0, and is unusual.
  const idle = detect({ id: 'A' }, dailyOf([...hours.slice(0, 20), rec(20, 0, { units: 0, failed: 0 })], dayOf)).anomalies;
  assert.ok(idle.some(a => a.metric === 'util' && a.observed === 0));
});

test('hours with no readings leave a day part known: its share is of the hours that came', () => {
  const [d] = dailyOf([rec(0, 0.8, { planned: 240 }), { t: 7200, planned: 240, work: 0, units: 0, silent: true }], dayOf);
  assert.equal(d.planned, 240);
  assert.equal(d.values.util, 0.8);
});
