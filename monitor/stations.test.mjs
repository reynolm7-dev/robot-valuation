// What stands where on the floor, on the four demo sites' equipment (monitor/demo-site.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOM, RUN, pictureOf, roomOf, rowsOf, runOf, stationsOf } from './stations.mjs';
import { areaAt, floorLayout, footprint } from './layout.mjs';
import { MIXED_FLEET, MIXED_AREAS } from './fleet.mjs';
import { ART } from '../site/app/floor-art.js';
import { TOP } from '../site/app/floor-top.js';

const arm = (id, name) => ({ id, kind: 'arm', name }), machine = (id, type, name, model) => ({ id: `m:${id}`, kind: 'machine', type, name, model });
const SITES = {
  shop: { assets: [arm('1', 'Cell 1: lathe tending'), arm('2', 'Cell 2: mill tending'), arm('3', 'Cell 3: deburr and pack'), machine('l', 'cnc', 'Cell 1: CNC lathe', '2-axis lathe'), machine('m', 'cnc', 'Cell 2: CNC mill', '3-axis machining centre'), machine('c', 'conveyor', 'Outfeed conveyor', 'Belt conveyor, 6 m'), machine('p', 'palletiser', 'End-of-line palletiser', 'Layer palletiser')] },
  packing: { assets: [arm('1', 'Line A: case packer'), arm('2', 'Line A: palletiser'), arm('3', 'Line B: case packer'), machine('a', 'conveyor', 'Line A: infeed conveyor', 'Roller conveyor, 12 m'), machine('b', 'conveyor', 'Line B: infeed conveyor', 'Belt conveyor, 9 m'), machine('p', 'palletiser', 'Line B: layer palletiser', 'Layer palletiser')] },
  welding: { assets: [1, 2, 3].flatMap(n => [arm(`${n}`, `Weld cell ${n}: parts`), machine(`${n}`, 'welder', `Weld cell ${n}: power source`)]) },
  mixed: { areas: MIXED_AREAS, place: { 1: 'Machining', 2: 'Machining', 3: 'Dispatch', l: 'Machining', m: 'Machining', c: 'Dispatch' }, assets: [...MIXED_FLEET.map(r => ({ id: r.id, name: r.id, kind: r.kind, area: r.area, model: r.model, taskName: r.task, status: 'Working' })), arm('1', 'Machining: lathe tending'), arm('2', 'Machining: mill tending'), arm('3', 'Dispatch: palletiser'), machine('l', 'cnc', 'Machining: CNC lathe', '2-axis lathe'), machine('m', 'cnc', 'Machining: CNC mill', '3-axis machining centre'), machine('c', 'conveyor', 'Dispatch: outfeed conveyor', 'Roller conveyor, 10 m')] },
};
const at = r => ({ id: r.id, kind: r.kind, pic: pictureOf(r), run: runOf(r), asset: r });

test('every picture has a sheet for both views, and its room matches the model it was drawn from', () => {
  for (const [pic, room] of Object.entries(ROOM)) {
    assert.ok(ART[pic], `${pic} is on the floor's sheets`); assert.ok(TOP[pic], `${pic} is on the plan's sheet`);
    room.forEach((v, i) => assert.ok(Math.abs(v - ART[pic].box[i]) <= 0.1, `${pic}: ${v} against ${ART[pic].box[i]}`));
  }
});

test('the names in the equipment list choose each picture', () => {
  const pics = s => Object.fromEntries(SITES[s].assets.map(a => [a.name, pictureOf(a)]));
  assert.deepEqual(Object.values(pics('shop')), ['arm-tend', 'arm-tend', 'arm-deburr', 'lathe', 'mill', 'belt', 'palletiser']);
  assert.deepEqual(Object.values(pics('packing')), ['arm-pack', 'arm-pallet', 'arm-pack', 'rollers', 'belt', 'palletiser']);
  assert.equal(pictureOf(arm('x', 'Robot 7')), 'arm');
  assert.equal(pictureOf(machine('x', 'cnc', 'Machine 7', '')), 'machine');
  assert.equal(pictureOf({ kind: 'amr', name: 'AMR-1', model: 'pallets up to 600 kg', status: 'Working' }), 'amr-pallet');
  assert.equal(pictureOf({ kind: 'amr', name: 'AMR-1', model: 'pallets up to 600 kg', status: 'Charging' }), 'amr');
  assert.equal(pictureOf({ kind: 'humanoid', name: 'H-1', taskName: 'Fit brackets', status: 'Working' }), 'humanoid-bench');
});

test('a conveyor is drawn one to three lengths long, by its model', () => {
  const run = model => runOf(machine('c', 'conveyor', 'Conveyor', model));
  assert.deepEqual(['Belt conveyor, 3 m', 'Belt conveyor, 6 m', 'Roller conveyor, 12 m', 'Roller conveyor, 40 m', 'Belt conveyor'].map(run), [1, 2, 3, 3, 1]);
  const one = roomOf('belt'), three = roomOf('belt', 3);
  assert.ok(Math.abs((three[2] - three[0]) - (one[2] - one[0]) - 2 * RUN) < 1e-9);
});

test('each thing stands in one station: arms at the machine they tend, welders with their power source', () => {
  const S = Object.fromEntries(Object.entries(SITES).map(([k, s]) => [k, stationsOf(s.assets.map(at))]));
  for (const [k, list] of Object.entries(S)) assert.deepEqual(list.flatMap(s => s.parts.map(p => p.it.id)).sort(), SITES[k].assets.map(a => a.id).sort(), k);
  const together = (list, a, b) => list.some(s => s.parts.some(p => p.it.id === a) && s.parts.some(p => p.it.id === b));
  assert.ok(together(S.shop, 'm:l', '1')); assert.ok(together(S.shop, 'm:m', '2')); assert.ok(together(S.shop, 'm:c', 'm:p'));
  for (const n of [1, 2, 3]) assert.ok(together(S.welding, `${n}`, `m:${n}`), `weld cell ${n}`);
});

test('rows of stations keep to the width they are given', () => {
  const list = stationsOf(SITES.packing.assets.map(at)), widest = Math.max(...list.map(s => s.box[2] - s.box[0]));
  for (const wide of [widest, widest * 1.5, 40]) { const R = rowsOf(list, wide); assert.ok(R.w <= wide + 1e-6); assert.equal(R.rows.flatMap(r => r.list).length, list.length); }
});

test('on every demo floor each thing is inside its own area and clear of the others', () => {
  for (const [name, site] of Object.entries(SITES)) {
    const L = floorLayout(site), all = [...L.items, ...L.props];
    assert.equal(L.items.length, site.assets.length, name);
    for (const it of L.items) assert.equal(areaAt(L.areas, it.x, it.y)?.id, it.area, `${name}: ${it.id}`);
    const room = it => { const b = roomOf(it.pic, it.run || 1); return [it.x + b[0] * L.k, it.y + b[1] * L.k, it.x + b[2] * L.k, it.y + b[3] * L.k]; };
    all.forEach((p, i) => all.slice(i + 1).forEach(q => {
      const [a, b] = [room(p), room(q)], w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      // A robot on its charging pad and a station's own parts may touch or stand under one another's edge.
      if (w > 0 && h > 0 && p.pic !== 'charger' && q.pic !== 'charger') assert.ok(Math.min(w, h) < 0.8 * L.k, `${name}: ${p.id || p.pic} and ${q.id || q.pic} overlap by ${Math.min(w, h).toFixed(2)} m`);
    }));
  }
});

test('racks stand along the side of a store that has an area behind it, and along its back otherwise', () => {
  const racks = areas => floorLayout({ areas, assets: [{ id: 'A1', kind: 'amr', name: 'A1', area: 'Stores', status: 'Working' }] }).props.filter(p => p.area === 'Stores').map(p => p.pic);
  const store = { id: 'Stores', x: 0, y: 18, w: 22, h: 14 };
  assert.ok(racks([store]).length > 0); assert.ok(racks([store]).every(p => p === 'rack'));
  const behind = racks([{ id: 'Machining', x: 0, y: 0, w: 22, h: 14 }, store]);
  assert.ok(behind.length > 0); assert.ok(behind.every(p => p === 'rack-side'));
});

test('a footprint is the room a picture takes at the floor\'s scale', () => {
  const L = floorLayout(SITES.shop), it = L.items.find(i => i.pic === 'lathe'), f = footprint(it, L.k);
  assert.ok(f && Object.values(f).every(Number.isFinite));
});
