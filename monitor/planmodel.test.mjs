import test from 'node:test';
import assert from 'node:assert/strict';
import { areaRates, tryPlan } from './planmodel.mjs';

const items = [
  { id: 'H-011', area: 'Assembly 1' }, { id: 'H-012', area: 'Assembly 1' },
  { id: 'H-014', area: 'Assembly 2', rate: 0.6 }, { id: 'H-015', area: 'Assembly 2' },
  { id: 'AMR-008', area: 'Charging', charging: true },
];

test('rates are capacity against need, at most full', () => {
  const r = areaRates(items, { 'Assembly 1': 2, 'Assembly 2': 2 });
  assert.equal(r['Assembly 1'], 1);
  assert.equal(r['Assembly 2'], 0.8);
});

test('moving a robot shows the loss where it left and the gain where it went', () => {
  const t = tryPlan(items, { 'H-011': 'Assembly 2' }, { 'Assembly 1': 2, 'Assembly 2': 2 });
  assert.equal(t.simulated, true);
  const by = Object.fromEntries(t.changes.map(c => [c.area, c]));
  assert.deepEqual([by['Assembly 1'].from, by['Assembly 1'].to], [1, 0.5]);
  assert.equal(by['Assembly 2'].from, 0.8);
  assert.equal(by['Assembly 2'].to, 1);
});

test('no moves, no changes', () => {
  assert.deepEqual(tryPlan(items).changes, []);
});
