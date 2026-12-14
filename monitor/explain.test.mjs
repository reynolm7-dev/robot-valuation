import test from 'node:test';
import assert from 'node:assert/strict';
import { splitAsset, whatChanged } from './explain.mjs';

const W = 7 * 86400, now = { from: W, to: 2 * W }, before = { from: 0, to: W };
const h = (t, o) => ({ t, planned: 60, work: 50, units: 100, fault: 2, wait: 6, charge: 0, maint: 2, ...o });

test('the parts by cause add up to the change', () => {
  const hours = [h(10, {}), h(W + 10, { work: 40, units: 70, fault: 12 })];
  const r = splitAsset(hours, now, before);
  const total = Object.values(r.parts).reduce((n, v) => n + v, 0);
  assert.equal(r.diff, -30);
  assert.ok(Math.abs(total - r.diff) < 1e-9);
  assert.equal(Math.round(r.parts.fault), -20);   // 10 more fault minutes at 2 units a running minute
  assert.equal(Math.round(r.parts.speed), -10);   // 40 running minutes at 1.75 instead of 2 a minute
});

test('the asset that moved most leads the sentences', () => {
  const A = { asset: { id: 'A', name: 'AMR-008' }, hours: [h(10, {}), h(W + 10, { work: 30, units: 60, wait: 26 })] };
  const B = { asset: { id: 'B', name: 'H-011' }, hours: [h(10, {}), h(W + 10, { units: 98 })] };
  const r = whatChanged([A, B], now, before);
  assert.equal(r.total.diff, -42);
  assert.equal(r.byAsset[0].asset.id, 'A');
  assert.match(r.text[0], /Output fell 42 units \(−21%\)/);
  assert.match(r.text[1], /AMR-008 accounts for 40 units of the fall, most through waiting for work/);
  assert.match(r.text.at(-1), /waiting for work came with the largest part/);
});

test('no planned time says so', () => {
  assert.match(whatChanged([], now, before).text[0], /nothing to compare/);
});
