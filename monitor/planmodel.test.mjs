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

test('moveLayout puts a moved robot on a free spot in its new area and remembers where it was', async () => {
  const { moveLayout } = await import('./planmodel.mjs');
  const layout = { areas: [{ id: 'A', x: 0, y: 0, w: 10, h: 6 }, { id: 'B', x: 10, y: 0, w: 8, h: 6 }],
    items: [{ id: 'r1', area: 'A', x: 2, y: 2 }, { id: 'r2', area: 'B', x: 12.8, y: 1.8 }] };
  const { layout: L, from } = moveLayout(layout, { r1: 'B' });
  const r1 = L.items.find(i => i.id === 'r1');
  assert.equal(r1.area, 'B');
  assert.ok(r1.x >= 10 && r1.x <= 18 && r1.y >= 0 && r1.y <= 6);
  assert.ok(Math.hypot(r1.x - 12.8, r1.y - 1.8) > 1.9, 'away from r2');
  assert.deepEqual(from.r1, { x: 2, y: 2, area: 'A' });
  assert.equal(layout.items[0].area, 'A', 'input untouched');
  assert.deepEqual(moveLayout(layout, { r2: 'B' }).from, {});
});
