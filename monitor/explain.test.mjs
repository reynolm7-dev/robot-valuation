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
  assert.equal(r.text[1], 'AMR-008 accounts for 40 units of the fall, most of it from more time waiting for work.');
  assert.equal(r.text.at(-1), 'Across every asset, the largest part of the fall came with more time waiting for work: 40 units.');
});

test('no planned time says so', () => {
  assert.match(whatChanged([], now, before).text[0], /nothing to compare/);
});

test('a rise is put down to less lost time, and a cause that is not half of it is only the largest part', () => {
  const level = { asset: { id: 'Z', name: 'Z' }, hours: [h(10, {}), h(W + 10, {})] };
  const one = (name, a, b) => whatChanged([{ asset: { id: name, name }, hours: [h(10, a), h(W + 10, b)] }, level], now, before).text[1];
  assert.equal(one('A', { work: 40, units: 80, fault: 12 }, { work: 50, units: 100, fault: 2 }), 'A accounts for 20 units of the rise, most of it from less time lost to faults.');
  assert.equal(one('B', {}, { units: 110 }), 'B accounts for 10 units of the rise, most of it from running faster.');
  assert.equal(one('C', {}, { work: 39, units: 72, fault: 6, wait: 11, maint: 4 }), 'C accounts for 28 units of the fall, the largest part from more time waiting for work.');
});

const OLD = { asset: { id: 'A', name: 'Cell 1' }, hours: [h(10, {}), h(W + 10, { units: 90 })] };
const NEW = { asset: { id: 'B', name: 'UR10e' }, hours: [h(W + 5 * 86400, { units: 400 })] };

test('a robot connected during the two weeks is left out of the comparison, and named', () => {
  const r = whatChanged([OLD, NEW], now, before);
  assert.equal(r.total.diff, -10);
  assert.deepEqual(r.byAsset.map(a => a.asset.id), ['A']);
  assert.deepEqual(r.fresh.map(f => [f.asset.id, f.since]), [['B', W + 5 * 86400]]);
  assert.equal(r.text.at(-1), 'UR10e was connected during these two weeks, so it is left out.');
});

test('with no robot recorded for two full weeks there is nothing to compare', () => {
  const r = whatChanged([NEW], now, before);
  assert.equal(r.byAsset.length, 0);
  assert.equal(r.total.diff, 0);
  assert.deepEqual(r.text, ['UR10e was connected during these two weeks, so there is no full week before this one to compare with.']);
  assert.deepEqual(whatChanged([NEW, { ...NEW, asset: { id: 'C', name: 'UR5e' } }], now, before).text, ['Every robot was connected during these two weeks, so there is no full week before this one to compare with.']);
});

test('a robot connected within the first hour of the two weeks is compared', () => {
  const r = whatChanged([{ ...OLD, hours: [h(3000, {}), h(W + 10, { units: 90 })] }], now, before);
  assert.equal(r.byAsset.length, 1);
  assert.deepEqual(r.fresh, []);
});

test('with one robot the change is told once, with its cause and without a share', () => {
  const one = (a, b) => whatChanged([{ asset: { id: 'A', name: 'Cell 3' }, hours: [h(10, a), h(W + 10, b)] }], now, before).text;
  assert.deepEqual(one({ work: 40, units: 80, fault: 12 }, { work: 50, units: 100, fault: 2 }), ['Output rose 20 units (+25%).', 'Most of the rise came with less time lost to faults: 20 units.']);
  assert.deepEqual(one({}, { work: 39, units: 72, fault: 6, wait: 11, maint: 4 }), ['Output fell 28 units (−28%).', 'The largest part of the fall came with more time waiting for work: 10 units.']);
});

test('hours no readings came for are a cause of their own, and what was made in them is said to be not known', () => {
  const quiet = { asset: { id: 'A', name: 'Cell 2' }, hours: [h(10, {}), h(3610, {}), h(W + 10, {}), { t: W + 3610, planned: 60, work: 0, units: 0, silent: true }] };
  const r = whatChanged([quiet], now, before);
  assert.equal(r.total.diff, -100);
  assert.deepEqual(r.byCause.map(c => [c.cause, Math.round(c.units)]).filter(c => c[0] === 'unread'), [['unread', -120]]);
  assert.ok(Math.abs(r.byCause.reduce((n, c) => n + c.units, 0) - r.total.diff) < 1, 'the causes still add up');
  assert.match(r.text[1], /came with more hours with no readings: 120 units\./);
  assert.equal(r.text.at(-1), 'No readings came for 1 planned hour of these 7 days at Cell 2. What was made then is not known, so it is not counted.');
  assert.ok(!whatChanged([OLD], now, before).text.some(t => /No readings/.test(t)));
});
