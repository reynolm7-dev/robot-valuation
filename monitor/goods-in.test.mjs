import test from 'node:test';
import assert from 'node:assert/strict';
import { goodsIn, batchStory } from './goods-in.mjs';
import { compare, choose, purchaseRefusal, keepPurchase, keepSupplier } from './buying.mjs';
import { levels, stillToCome, materialCheck, suggestions, suppliers } from './stock.mjs';
import { stockFree, hold } from './reserve.mjs';

const today = '2027-01-20', T = Date.parse(`${today}T12:00:00Z`) / 1000;
const me = (by = 'Mo', boss = true) => ({ by, at: T, seq: T * 1000, today, boss });
const world = (more = {}) => ({ items: [{ id: 'bar', name: 'Bar', unit: 'pc', cost: 2, costBasis: 'list' }], moves: [{ id: 'm0', item: 'bar', qty: 0, why: 'count', at: T - 9e5 }], receipts: [], purchases: [{ id: 'p', item: 'bar', name: 'Bar', unit: 'pc', qty: 100, supplier: 'A', state: 'ordered', expected: '2027-01-25', received: 0 }], ...more });
// As the page and the database keep it: every record the act gives back, or none.
const KIND = { receipt: 'receipts', purchase: 'purchases', 'stock-move': 'moves', item: 'items' };
const put = (s, recs) => { s = { ...s }; for (const { kind, id, body } of recs) s[KIND[kind]] = [...s[KIND[kind]].filter(r => r.id !== id), { at: T, ...body, id }]; return s; };
const run = (s, act, who = me()) => put(s, goodsIn(s, act, who));
const arrive = (id, qty, more = {}) => ({ do: 'arrive', id, purchase: 'p', qty, on: today, batch: '', doc: '', ...more }), check = (id, good, more = {}) => ({ do: 'check', id, good, saw: 'Counted and measured five', ...more }), settle = (id, what, more = {}) => ({ do: 'settle', id, what, why: 'Agreed by phone', ...more });
const P = s => s.purchases[0], sum = s => { const p = P(s); return [levels(s.items, s.moves).get('bar').onHand, p.received || 0, p.waiting || 0, p.aside || 0, p.less || 0, stillToCome(p), p.state]; };

test('what arrives is not stock until someone has checked it, and only the good part then', () => {
  let s = run(world(), arrive('r1', 60, { batch: ' Lot 1 ', doc: 'DN 5' })); assert.deepEqual(sum(s), [0, 0, 60, 0, 0, 40, 'ordered']);
  s = run(s, check('r1', 50, { why: 'Bent', paid: 2.5 })); assert.deepEqual(sum(s), [50, 50, 0, 10, 0, 40, 'ordered']);
  assert.deepEqual([s.receipts[0].state, s.receipts[0].bad, s.receipts[0].checkedBy], ['aside', 10, 'Mo']); assert.deepEqual([s.items[0].cost, s.items[0].costBasis], [2.5, 'paid']);
  const m = s.moves.find(x => x.why === 'received'); assert.deepEqual([m.qty, m.batch, m.receipt, m.purchase], [50, 'Lot 1', 'r1', 'p']);
  const again = run(s, settle('r1', 'back', { again: true, expected: '2027-02-01' })); assert.deepEqual([...sum(again), P(again).expected], [50, 50, 0, 0, 0, 50, 'ordered', '2027-02-01']);
  const less = run(run(run(s, settle('r1', 'scrap')), arrive('r2', 40)), check('r2', 40)); assert.deepEqual(sum(less), [90, 90, 0, 0, 10, 0, 'received']);
  const ok = run(s, settle('r1', 'accept')); assert.deepEqual(sum(ok), [60, 60, 0, 0, 0, 40, 'ordered']); assert.equal(ok.moves.filter(x => x.why === 'received').length, 2);
});
test('pressing twice counts once, and a second answer is refused', () => {
  const a = run(world(), arrive('r1', 60)); assert.deepEqual(goodsIn(a, arrive('r1', 60), me()), []); assert.throws(() => goodsIn(a, arrive('r1', 61), me()), /already written down/);
  const b = run(a, check('r1', 55, { why: 'Rust' })); assert.deepEqual(goodsIn(b, check('r1', 55, { why: 'Rust' }), me()), []); assert.throws(() => goodsIn(b, check('r1', 60), me()), /checked already/);
  const c = run(b, settle('r1', 'back')); assert.deepEqual(goodsIn(c, settle('r1', 'back'), me()), []); assert.throws(() => goodsIn(c, settle('r1', 'accept'), me()), /nothing of this delivery/);
});
test('what is refused, and who may take failed goods after all', () => {
  const s = world(), no = (act, re, w = s, who = me()) => assert.throws(() => goodsIn(w, act, who), re);
  no(arrive('r', 0), /above 0/); no(arrive('r', '5'), /above 0/); no(arrive('r', 5, { on: '2027-01-21' }), /today or earlier/); no(arrive('r', 5, { purchase: 'x' }), /no such order/); no(arrive('r', 5), /not placed, or is finished/, world({ purchases: [{ ...P(s), state: 'approved' }] })); no(check('r', 1), /no such delivery/); no({ do: 'dance' }, /no such step/);
  const w = run(s, arrive('r', 5)); no(check('r', 6), /from 0 to 5/, w); no(check('r', null), /from 0 to 5/, w); no(check('r', 5, { saw: ' ' }), /what was checked/, w); no(check('r', 4), /what is wrong/, w); no(check('r', 5, { paid: -1 }), /price/, w);
  const x = run(w, check('r', 4, { why: 'Bent' })); no(settle('r', 'accept'), /only an owner or a manager/, x, me('Tess', false)); no(settle('r', 'eat'), /what happens to it/, x); no(settle('r', 'back', { why: '' }), /say why/, x); assert.equal(goodsIn(x, settle('r', 'back'), me('Tess', false)).length, 2);
});
test('more than was ordered, all of it bad, and an order closed while goods wait', () => {
  let s = run(run(world(), arrive('r', 130)), check('r', 130)); assert.deepEqual(sum(s), [130, 130, 0, 0, 0, 0, 'received']);
  s = run(run(run(world(), arrive('r', 100)), check('r', 0, { why: 'Wrong grade' })), settle('r', 'back')); assert.deepEqual(sum(s), [0, 0, 0, 0, 100, 0, 'cancelled']); assert.equal(s.moves.length, 1, 'nothing went into stock');
  s = run(world(), arrive('r', 30)); s = { ...s, purchases: [{ ...P(s), state: 'cancelled' }] }; s = run(s, check('r', 30)); assert.deepEqual(sum(s), [30, 30, 0, 0, 0, 70, 'cancelled']);
  s = run(world({ purchases: [{ ...P(world()), qty: 0.3 }] }), arrive('a', 0.1)); s = run(run(run(s, arrive('b', 0.2)), check('a', 0.1)), check('b', 0.2)); assert.deepEqual(sum(s).slice(1), [0.3, 0, 0, 0, 0, 'received']);
});
test('goods waiting are neither in stock nor on the way, and are not asked for twice', () => {
  const s = run(world(), arrive('r', 100)), order = { id: 'o', name: 'Brackets', part: 'x', left: 100 }, parts = [{ id: 'x', material: [{ item: 'bar', qty: 1 }] }];
  const c = materialCheck({ orders: [order], parts, ...s, now: T }); assert.deepEqual([c.rows[0].state, c.rows[0].short, c.rows[0].onOrder, c.rows[0].waiting], ['short', 100, 0, 100]);
  assert.deepEqual(suggestions({ ...s, check: c }), []);
});

test('plan 06, its own test on made-up data: 500 pieces, three suppliers, one order, two deliveries, one fault set aside', () => {
  const said = { why: 'Good work', evidence: 'Certificate seen', until: '2027-12-31', state: 'approved' }, sups = [['A', said], ['B', said], ['C', {}]].map(([name, more], k) => ({ id: `s${k}`, ...keepSupplier(null, { name, ...more }, me()) }));
  const offer = (id, supplier, each, days) => ({ id, item: 'bar', supplier, each, breaks: [], min: null, delivery: 50, cur: 'EUR', days, until: '2027-02-28', got: today });
  const rows = compare([offer('1', 'A', 3, 10), offer('2', 'B', 2.8, 40), offer('3', 'C', 2, 5)], { qty: 500, needBy: '2027-02-05', suppliers: sups, today });
  assert.deepEqual(rows.map(r => [r.offer.supplier, r.total, r.inTime, r.usable, r.cheapest]), [['B', 1450, false, true, true], ['A', 1550, true, true, false], ['C', 1050, true, false, false]]);
  const S = { suppliers: sups, today }, step = (was, now) => { assert.equal(purchaseRefusal(was, now, S), ''); return { id: 'p', ...keepPurchase(was, now, me()) }; };
  let p = step(null, { item: 'bar', name: 'Bar', unit: 'pc', state: 'draft', ...choose(rows[1], rows, 'The cheapest comes too late') }); p = step(p, { ...p, state: 'approved' }); p = step(p, { ...p, state: 'ordered', expected: '2027-01-30' });
  let s = world({ purchases: [p] }); s = run(run(s, arrive('d1', 300, { batch: 'Lot 7' })), check('d1', 300)); s = run(run(s, arrive('d2', 200, { batch: 'Lot 8' })), check('d2', 180, { why: '20 are the wrong grade' }));
  assert.deepEqual(sum(s), [480, 480, 0, 20, 0, 0, 'ordered']);
  const jobs = [{ id: 'o', name: 'Brackets' }], ask = qty => hold({ ...s, jobs, promises: [], plans: [], holds: [] }, { id: 'q', item: 'bar', job: 'o', qty, unit: 'pc' }, me()).said;
  assert.equal(stockFree(s.items, s.moves, []).get('bar').free, 480); assert.match(ask(481).why, /only 480/); assert.equal(ask(480).state, 'held');
  s = run(s, settle('d2', 'back')); assert.deepEqual(sum(s), [480, 480, 0, 0, 20, 0, 'received']);
  s.moves.push({ id: 'u', item: 'bar', qty: 250, why: 'used', order: 'o', batch: 'lot 7', at: T + 5 });
  const b = batchStory('LOT 7', { ...s, orders: jobs }); assert.deepEqual([b.from[0].supplier, b.from[0].purchase, b.from[0].good, b.used], ['A', 'p', 300, [{ order: 'o', name: 'Brackets', item: 'bar', material: 'Bar', unit: 'pc', qty: 250 }]]);
  const r = suppliers({ suppliers: sups, ...s }).find(x => x.name === 'A'); assert.deepEqual([r.judged, r.onTime, r.checked, r.whole], [1, 1, 2, 1]);
});
