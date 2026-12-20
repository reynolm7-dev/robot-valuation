import test from 'node:test';
import assert from 'node:assert/strict';
import { floorLayout, generatedAreas, areaAt } from './layout.mjs';
import { MIXED_FLEET, MIXED_AREAS } from './fleet.mjs';

const assets = MIXED_FLEET.map(r => ({ id: r.id, kind: r.kind, area: r.area, status: r.id === 'AMR-008' ? 'Charging' : 'Working' }));

test('a site plan places every robot inside its own area', () => {
  const L = floorLayout({ areas: MIXED_AREAS, assets });
  assert.equal(L.own, true);
  assert.equal(L.items.length, assets.length);
  for (const it of L.items) {
    const a = areaAt(L.areas, it.x, it.y);
    assert.ok(a, `${it.id} is on the floor`);
    assert.equal(a.id, it.area);
  }
});

test('a charging robot stands in the charging area', () => {
  const L = floorLayout({ areas: MIXED_AREAS, assets });
  assert.equal(L.items.find(i => i.id === 'AMR-008').area, 'Charging');
  assert.equal(L.areas.find(a => a.id === 'Charging').kind, 'charging');
});

test('robots in one area do not stand on the same spot', () => {
  const L = floorLayout({ areas: MIXED_AREAS, assets });
  const spots = L.items.map(i => `${i.x.toFixed(2)},${i.y.toFixed(2)}`);
  assert.equal(new Set(spots).size, spots.length);
});

test('a site without a plan gets one cell per arm and a machines area', () => {
  const arms = [{ id: 'a1', kind: 'arm', name: 'Cell 1' }, { id: 'a2', kind: 'arm', name: 'Cell 2' }, { id: 'm1', kind: 'machine' }];
  const { areas, place } = generatedAreas(arms);
  assert.deepEqual(areas.map(a => a.id), ['Cell 1', 'Cell 2', 'Machines']);
  assert.equal(place.m1, 'Machines');
  const L = floorLayout({ assets: arms });
  assert.equal(L.own, false);
  assert.ok(L.items.every(i => areaAt(L.areas, i.x, i.y)?.id === i.area));
});

test('the generated plan has no overlapping areas', () => {
  const many = Array.from({ length: 9 }, (_, k) => ({ id: `a${k}`, kind: 'arm', name: `Cell ${k}` }));
  const { areas } = generatedAreas(many);
  for (const a of areas) for (const b of areas) if (a !== b)
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} and ${b.id}`);
});
