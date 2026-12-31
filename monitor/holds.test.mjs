import test from 'node:test';
import assert from 'node:assert/strict';
import { holdsOf, stopping, stopText, stockHeld, newHold, clearHold, holdRefusal, checkRefusal, affected } from './holds.mjs';
import { stockFree, hold as promise, draftPlan } from './reserve.mjs';
import { materialCheck, received, partOf } from './stock.mjs';
import { report, stepsOf } from './stepwork.mjs';
import { sendBlock } from './orderplan.mjs';
import { refusal } from './records.mjs';

const h = (id, about, more = {}) => ({ id, about, why: 'Burrs on the last tray.', open: true, ...more });
const checked = (order, batch, id = `${order}${batch}`) => ({ id, order, batch, good: 1 });
const item = { id: 'bar', name: 'Bar', unit: 'kg' }, move = (why, qty, at, batch) => ({ item: 'bar', why, qty, at, seq: at, ...(batch && { batch }) });

test('an order is stopped by its own hold, or by one on a batch its checks name', () => {
  assert.equal(stopping([h('1', 'order:a')], [], 'a').id, '1');
  assert.equal(stopping([h('1', 'batch:Lot 7')], [checked('a', ' lot 7 ')], 'a').id, '1', 'spaces and capitals are no way round it');
  assert.equal(stopping([h('1', 'batch:Lot 7')], [checked('b', 'Lot 7')], 'a'), null);
  assert.equal(stopping([h('1', 'order:a', { open: false })], [], 'a'), null);
  assert.equal(stopping([h('1', 'batch:'), h('2', 'item:a')], [checked('a', '')], 'a'), null, 'no batch recorded matches no batch');
  assert.equal(stopping([h('1', 'batch:x'), h('3', 'order:a'), h('2', 'order:a')], [checked('a', 'x')], 'a').id, '2', 'always the same one: its own first, then by ID');
  assert.equal(holdsOf([h('1', 'order:a', { open: false }), h('2', 'order:a')], [], 'a').length, 2);
  assert.equal(stopText(h('1', 'order:a')), 'on quality hold: Burrs on the last tray');
  assert.equal(stopText(h('1', 'batch:Lot 7')), 'on quality hold, batch Lot 7: Burrs on the last tray');
  assert.deepEqual(sendBlock('a', { holds: [h('1', 'batch:lot 7')], inspections: [checked('a', 'Lot 7')] }), { why: 'Burrs on the last tray.', batch: 'lot 7' });
});

test('stock on hold is counted and never free; not known is never less', () => {
  const moves = [move('received', 60, 1, 'Lot 7'), move('received', 50, 2, 'Lot 8'), move('count', 100, 3), move('used', 10, 4)], free = holds => stockFree([item], moves, [], holds).get('bar');
  assert.deepEqual(free([]), { onHand: 90, promised: 0, held: 0, free: 90 });
  assert.deepEqual(free([h('1', 'batch:LOT 7')]), { onHand: 90, promised: 0, held: 60, free: 30 }, 'all that came of it, though some was perhaps used');
  assert.equal(free([h('1', 'batch:Lot 7'), h('2', 'batch:lot 7')]).held, 60, 'two holds on one batch are one batch');
  assert.equal(free([h('1', 'batch:Lot 7'), h('2', 'batch:Lot 8')]).held, 90, 'never more than is there');
  assert.equal(free([h('1', 'item:bar')]).free, 0, 'all of it');
  assert.equal(free([h('1', 'item:bar', { qty: 15.5 })]).free, 74.5);
  assert.equal(free([h('1', 'item:bar', { qty: 15.5, open: false })]).free, 90);
  assert.equal(free([h('1', 'batch:Lot 99'), h('2', 'item:rod'), h('3', 'order:a')]).held, 0);
  assert.equal(free(null).free, null, 'holds that could not be read: not known, not none');
  assert.equal(stockFree([item], [], [], [h('1', 'item:bar')]).get('bar').held, null);
  assert.equal(stockHeld('bar', moves, [h('1', 'item:bar')], -5), 0);
});

test('a promise says how much is on hold, and a plan leaves it out', () => {
  const s = { items: [item], moves: [move('count', 100, 1)], jobs: [{ id: 'a', name: 'A' }], promises: [], plans: [], work: [], drawings: [], holds: [h('1', 'item:bar', { qty: 40 })] };
  const ask = qty => promise(s, { id: 'p', job: 'a', item: 'bar', qty, unit: 'kg' }, { by: 'M', at: 2, seq: 2 }).said;
  assert.equal(ask(60).state, 'held');
  assert.equal(ask(61).why, 'only 60 kg of Bar is free: 40 kg is on hold');
  s.holds = [h('1', 'item:bar')]; assert.equal(ask(1).why, 'no Bar is free: 100 kg is on hold');
  const parts = [{ id: 'x', name: 'X', material: [{ item: 'bar', qty: 1 }], route: [] }], row = { id: 'a', name: 'A', part: 'x', qty: 50, left: 50, was: [] };
  const draft = (holds, more = {}) => draftPlan({ rows: [{ ...row, ...more }], parts, partOf, s: { ...s, holds, inspections: [] } }).orders[0];
  assert.equal(draft([h('1', 'item:bar', { qty: 60 })]).state, 'short');
  assert.deepEqual([draft([]).in, draft([]).onHold], [true, undefined]);
  assert.deepEqual([draft([h('1', 'order:a')]).in, draft([h('1', 'order:a')]).onHold], [false, 'on quality hold: Burrs on the last tray'], 'an order on hold is not offered');
  assert.equal(draft([h('1', 'order:a')], { begun: true }).in, true, 'one that has begun stays');
});

test('the material check does not count stock on hold as there to use', () => {
  const parts = [{ id: 'x', name: 'X', material: [{ item: 'bar', qty: 1 }] }], o = { orders: [{ id: 'a', name: 'X', left: 80 }], parts, items: [item], moves: [move('count', 100, 1)] };
  assert.equal(materialCheck(o).rows[0].state, 'ok');
  const r = materialCheck({ ...o, holds: [h('1', 'item:bar', { qty: 40 })] }).rows[0];
  assert.deepEqual([r.state, r.short, r.onHand, r.held], ['short', 20, 100, 40]);
});

test('no work is reported on an order on hold, but a stop always is', () => {
  const steps = [{ station: 'l', minutes: 1 }, { station: 'm', minutes: 1 }], s = { jobs: [{ id: 'a', name: 'A' }], plans: [{ version: 1, orders: [{ job: 'a', name: 'A', left: 5, steps }] }], work: [], holds: [h('1', 'order:a')], inspections: [] };
  const go = (what, n, more = {}) => report(s, { id: `${what}${n}`, job: 'a', step: 1, version: 1, n, what, ...more }, { by: 'M', at: 1 });
  for (const w of ['start', 'count', 'done', 'reopen', 'clear']) assert.throws(() => go(w, 0), { message: 'A is on quality hold: Burrs on the last tray. Only a stop can be reported until the hold is cleared' });
  assert.equal(go('block', 0, { why: 'No bar' })[0].state, 'blocked');
  s.holds = null; assert.throws(() => go('start', 0), /holds could not be read/);
  s.holds = [h('1', 'order:a', { open: false })]; assert.equal(go('start', 0)[0].state, 'going');
  assert.deepEqual(stepsOf(s.plans[0].orders[0], [], true).map(x => [x.ready, x.held]), [[false, true], [false, true]]);
  assert.equal(stepsOf(s.plans[0].orders[0], [])[0].ready, true);
});

test('a hold is put on with a reason, and cleared once, with a reason and evidence', () => {
  const on = newHold({ about: 'order:a', why: ' Burrs ', by: 'M', at: 5 });
  assert.deepEqual(on, { about: 'order:a', why: 'Burrs', open: true, clearedBy: null, heldBy: 'M', heldAt: 5 });
  assert.equal(newHold({ about: 'item:bar', why: 'x', qty: 4.005, by: 'M', at: 5 }).qty, 4.01);
  assert.throws(() => newHold({ about: 'order:a', why: ' ', by: 'M', at: 5 }), /why it is on hold/);
  assert.throws(() => clearHold(on, { why: 'Fine', evidence: ' ', by: 'M', at: 6 }), /what shows/);
  assert.throws(() => clearHold(on, { why: '', evidence: 'x', by: 'M', at: 6 }), /why/);
  const off = clearHold(on, { why: 'Deburred ', evidence: ' Tray 4 checked again, 20 of 20 good', by: 'N', at: 6 });
  assert.deepEqual([off.open, off.clearedBy, off.clearedWhy, off.evidence, off.clearedAt], [false, 'N', 'Deburred', 'Tray 4 checked again, 20 of 20 good', 6]);
  assert.equal(holdRefusal(null, on), ''); assert.equal(holdRefusal(on, off), '');
  assert.equal(holdRefusal(on, null), 'a hold can not be removed: clear it');
  assert.equal(holdRefusal(off, { ...off, clearedWhy: 'Other' }), 'this hold was cleared already');
  assert.equal(holdRefusal(off, on), 'this hold was cleared already');
  assert.equal(holdRefusal(on, { ...on, why: 'Never mind' }), 'a hold can only be cleared, not changed');
  assert.equal(holdRefusal(on, { ...off, evidence: undefined }), 'say what shows it can be cleared, in up to 300 characters');
  assert.equal(holdRefusal(on, { ...off, clearedWhy: 'x'.repeat(201) }), 'say why it can be cleared, in up to 200 characters');
  assert.equal(holdRefusal(null, off), 'a new hold is open until someone clears it');
  assert.equal(holdRefusal(null, { ...on, about: 'order: ' }), 'say what is on hold');
  assert.equal(holdRefusal(null, { ...on, about: 'robot:a' }), 'say what is on hold');
  for (const qty of [0, -1, '5']) assert.equal(holdRefusal(null, { ...on, about: 'item:bar', qty }), 'say how much is on hold, above 0');
  assert.equal(holdRefusal(null, { ...on, qty: 5 }), 'say how much is on hold, above 0', 'only stock has an amount');
  assert.equal(refusal({ ...on, id: '1', rev: 1 }, { kind: 'hold', id: '1', body: { ...on, why: 'z' }, rev: 1 }), 'a hold can only be cleared, not changed', 'a demo refuses it too');
});

test('a check that ties an order to a batch on hold stays while the hold is open', () => {
  const x = checked('a', 'Lot 7'), no = 'batch Lot 7 is on hold: clear the hold before taking this check off it', on = [h('1', 'batch:lot 7')];
  assert.equal(checkRefusal(x, null, on), no);
  assert.equal(checkRefusal(x, { ...x, batch: 'Lot 8' }, on), no);
  assert.equal(checkRefusal(x, { ...x, order: 'b' }, on), no);
  assert.equal(checkRefusal(x, { ...x, good: 2, batch: 'LOT 7' }, on), '');
  assert.equal(checkRefusal(x, null, [{ ...on[0], open: false }]), '');
  assert.equal(checkRefusal(checked('a', ''), null, [h('1', 'batch:')]), '');
});

test('a hold names what it touches: the orders it stops, the stock it keeps back and who that was promised to', () => {
  const inspections = [checked('a', 'Lot 7'), checked('a', 'lot 7', 'again'), checked('b', 'Lot 8')], moves = [move('received', 60, 1, 'Lot 7'), move('received', 5, 2, 'LOT 7'), move('received', 50, 3, 'Lot 8'), { item: 'rod', why: 'received', qty: 2, batch: 'Lot 7' }];
  const promises = [{ item: 'bar', job: 'b', state: 'held' }, { item: 'bar', job: 'c', state: 'ended' }, { item: 'cap', job: 'a', state: 'held' }], all = { inspections, moves, promises };
  assert.deepEqual(affected(h('1', 'batch:Lot 7'), all), { orders: ['a'], stock: [{ item: 'bar', qty: 65 }, { item: 'rod', qty: 2 }], promised: ['b'] });
  assert.deepEqual(affected(h('1', 'order:c'), all), { orders: ['c'], stock: [], promised: [] });
  assert.deepEqual(affected(h('1', 'item:bar', { qty: 4 }), all), { orders: [], stock: [{ item: 'bar', qty: 4 }], promised: ['b'] });
  assert.deepEqual(affected(h('1', 'item:bar'), { ...all, promises: null }), { orders: [], stock: [{ item: 'bar', qty: null }], promised: null }, 'promises that could not be read are not none');
});
