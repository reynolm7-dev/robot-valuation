import test from 'node:test';
import assert from 'node:assert/strict';
import { stageOf, madeOf, costRows, batchesOf } from './jobrecord.mjs';

const job = { id: 'a', name: 'Caps', customer: 'Example Pumps', qty: 100, due: '2027-01-09', robot: 'r1' };
const at = (more = {}, j = {}) => stageOf({ job: { ...job, ...j }, made: 0, route: false, placed: false, released: false, ...more }).stage;

test('a job reads the furthest stage there is evidence for', () => {
  assert.equal(at({}, { due: '' }), 'Draft');
  assert.equal(at({}, { customer: '' }), 'Draft');
  assert.equal(at(), 'Checked');
  assert.equal(at({ route: true }), 'Planned');
  assert.equal(at({ route: true, placed: true }), 'Scheduled');
  assert.equal(at({ placed: true, released: true }), 'Released');
  assert.equal(at({ released: true, made: 3 }), 'In production');
  assert.equal(at({ released: true, begun: true }), 'In production', 'a person said work began');
  assert.equal(at({ made: 100 }), 'Made');
  assert.equal(at({ made: 60 }, { finished: { at: 1, by: 'Bo' } }), 'Made', "a person's word");
  assert.equal(at({ made: 100 }, { finished: { at: 1, by: 'Bo' }, sent: { at: 2, by: 'Bo' } }), 'Closed');
});
test('UX-JB-3: past its planned finish with nothing counted, it is not made', () => {
  const s = stageOf({ job: { ...job, due: '2020-01-01' }, made: 0, placed: true, released: true, route: true });
  assert.equal(s.stage, 'Released');
  assert.notEqual(stageOf({ job, made: 99, placed: true }).stage, 'Made', 'one short is not made');
  assert.notEqual(stageOf({ job: { ...job, qty: 0 }, made: 0 }).stage, 'Made', 'no quantity is not made');
});
test('a hold or a stopped step is said over the stage, and the stage under it is kept', () => {
  assert.deepEqual(stageOf({ job, made: 4, hold: { why: 'Burr' } }), { stage: 'On hold', under: 'In production', at: 5 });
  assert.deepEqual(stageOf({ job, made: 4, blocked: true }), { stage: 'Blocked', under: 'In production', at: 5 });
  assert.equal(at({ made: 4, hold: { why: 'x' }, blocked: true }), 'On hold');
  assert.equal(at({ hold: { why: 'x' } }, { finished: { at: 1 }, sent: { at: 2 } }), 'Closed', 'what has left the factory is not stopped here');
});
test('UX-JB-2: a part counted at two machines is made once', () => {
  assert.deepEqual(madeOf({ counted: 95, steps: [{ good: 100 }, { good: 98 }] }), { made: 95, from: 'counted' });
  assert.deepEqual(madeOf({ counted: 0, steps: [{ good: 100 }, { good: 98 }] }), { made: 98, from: 'reported' }, 'the last step, never the sum');
  assert.deepEqual(madeOf({ counted: 0, steps: [{ good: 100 }, { good: null }] }), { made: 0, from: 'counted' }, 'not through its last step yet');
  assert.deepEqual(madeOf({ counted: 0, steps: [] }), { made: 0, from: 'counted' });
});

const L = (kind, cents, more = {}) => ({ kind, what: '', cents, drawing: null, ...more });
const quote = lines => ({ each: 1000, qty: 100, drawing: null, lines });
const cost = (lines, missing = []) => ({ lines: lines.map(([key, eur]) => ({ key, eur, label: key })), missing });
const all = [['robot:r1', 200], ['material', 300], ['factory', 100]];

test('UX-JB-4: labour not recorded is named, and there is no final figure', () => {
  const r = costRows({ quote: quote([L('material', 28000), L('machine', 20000), L('labour', 15000)]), cost: cost(all), price: 1000, over: true });
  assert.equal(r.left, null);
  assert.deepEqual(r.lacking, ['Labour']);
  const row = r.rows.find(x => x.kind === 'labour');
  assert.deepEqual([row.quoted, row.actual, row.diff], [150, null, null]);
  assert.deepEqual([r.rows[0].kind, r.rows[0].quoted, r.rows[0].actual, r.rows[0].diff], ['material', 280, 300, 20]);
});
test('a margin is given when every large row has an actual, and small ones without are named', () => {
  const r = costRows({ quote: quote([L('material', 28000), L('machine', 20000), L('labour', 1000), L('overhead', 9000)]), cost: cost(all), price: 1000, over: true });
  assert.equal(r.left, 400);
  assert.deepEqual([r.lacking, r.small], [[], ['Labour']]);
});
test('no margin while it is still being made, without a price, or with a cost only partly known', () => {
  const q = quote([L('material', 28000), L('machine', 20000), L('labour', 0), L('overhead', 9000)]);
  assert.equal(costRows({ quote: q, cost: cost(all), price: 1000, over: false }).left, null);
  assert.equal(costRows({ quote: q, cost: cost(all), price: null, over: true }).left, null);
  assert.equal(costRows({ quote: q, cost: null, price: 1000, over: true }).left, null);
  const part = costRows({ quote: q, cost: cost(all, ['Material: no cost for Bar']), price: 1000, over: true });
  assert.deepEqual([part.left, part.lacking, part.rows[0].actual], [null, ['Material'], null]);
  assert.deepEqual(costRows({ quote: q, cost: cost(all, ['Machine time on Saw: machine costs aren\'t entered']), price: 1000, over: true }).lacking, ['Machine time']);
  assert.deepEqual(costRows({ quote: q, cost: cost(all, ['Rent and rates: not entered for May 2026']), price: 1000, over: true }).lacking, ['Overhead']);
});
test('a quoted cost that is not known is not 0, and counts as large', () => {
  const r = costRows({ quote: quote([L('material', 28000), L('tooling', null), L('outside', 500, { drawing: 'Old A' })]), cost: cost(all), price: 1000, over: true });
  assert.equal(r.rows.find(x => x.kind === 'tooling').quoted, null);
  assert.equal(r.rows.find(x => x.kind === 'outside').quoted, null, 'worked out for another drawing');
  assert.ok(r.lacking.includes('Tooling') && r.quoted === null);
});
test('with no quote, every usual cost is needed before a margin', () => {
  const r = costRows({ quote: null, cost: cost(all), price: 1000, over: true });
  assert.deepEqual([r.left, r.lacking, r.quoted], [null, ['Labour'], null]);
  assert.ok(r.rows.every(x => x.quoted === null && x.diff === null));
});
test('the batches of a job are only those a check or a use recorded', () => {
  const ins = [{ order: 'a', batch: 'Lot 7', at: 2 }, { order: 'a', batch: 'lot 7 ', at: 1 }, { order: 'b', batch: 'Lot 9', at: 1 }];
  const moves = [{ order: 'a', why: 'used', item: 'i', batch: 'Lot 8' }, { order: null, why: 'received', item: 'i', batch: 'Lot 1' }];
  assert.deepEqual(batchesOf('a', ins, moves), ['Lot 7', 'Lot 8']);
});
