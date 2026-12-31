import test from 'node:test';
import assert from 'node:assert/strict';
import { stockFree, hold, takeBack, freeClosed, release, draftPlan, releaseOf, changedSince } from './reserve.mjs';
import { partOf } from './stock.mjs';

const T = 1_800_000_000, me = (n = 0) => ({ by: 'You', at: T + n, seq: (T + n) * 1000 });
const items = [{ id: 'bar', name: 'Bar', unit: 'kg' }, { id: 'cap', name: 'Cap', unit: 'pc' }];
const count = (item, qty, n = -100) => ({ item, qty, why: 'count', at: T + n, seq: 0 });
const site = (more = {}) => ({ items, moves: [count('bar', 100)], jobs: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], promises: [], plans: [], ...more });
const ask = (id, job, qty, more = {}) => ({ id, job, item: 'bar', qty, unit: 'kg', ...more });

test('MSI-006, ICD-7: the same 100 kg goes to one order, and the other is told what is free', () => {
  const s = site(), one = hold(s, ask('r1', 'a', 100), me()), two = hold({ ...s, promises: one.promises }, ask('r2', 'b', 100), me(1));
  assert.equal(one.said.state, 'held'); assert.deepEqual(two.said, { state: 'refused', why: 'no Bar is free', free: 0 }); assert.equal(two.promises, one.promises);
  assert.equal(hold({ ...s, promises: hold(s, ask('r1', 'a', 60), me()).promises }, ask('r2', 'b', 50), me()).said.why, 'only 40 kg of Bar is free');
});
test('MSI-006: the same request twice is kept once, and its ID can not be used for another', () => {
  const s = site(), one = hold(s, ask('r1', 'a', 60), me()), after = { ...s, promises: one.promises };
  assert.deepEqual(hold(after, ask('r1', 'a', 60), me(5)), { said: { state: 'held' }, promises: one.promises });
  assert.equal(hold(after, ask('r1', 'a', 61), me(5)).said.state, 'refused');
  assert.match(hold(after, ask('r9', 'a', 5), me(5)).said.why, /already has Bar promised/);
});
test('MSI-006: refusals say why, and an item never counted is not known, never 0 and never enough', () => {
  const why = (a, s = site()) => hold(s, a, me()).said;
  assert.deepEqual(why({ ...ask('r', 'a', 1), item: 'cap', unit: 'pc' }), { state: 'refused', why: 'Cap has not been counted, so none can be promised', free: null });
  assert.match(why({ ...ask('r', 'a', 1), item: 'x' }).why, /not in the stock list/); assert.match(why(ask('r', 'a', 1, { unit: 't' })).why, /kept in kg/);
  for (const q of [0, -1, null, '5', NaN]) assert.match(why(ask('r', 'a', q)).why, /above 0/);
  assert.match(why(ask('r', 'zz', 1)).why, /no longer open/); assert.match(why(ask('r', 'a', 1), site({ jobs: [{ id: 'a', sent: { at: T } }] })).why, /no longer open/);
});
test('what an order uses comes out of its own promise, and another order\'s use does not', () => {
  const s = site(), { promises } = hold(s, ask('r1', 'a', 60), me()), use = (qty, order, n = 10) => ({ item: 'bar', qty, why: 'used', order, at: T + n, seq: 1 });
  const free = moves => stockFree(items, [count('bar', 100), ...moves], promises).get('bar');
  assert.deepEqual(free([]), { onHand: 100, promised: 60, held: 0, free: 40 });
  assert.deepEqual(free([use(20, 'a')]), { onHand: 80, promised: 40, held: 0, free: 40 });
  assert.deepEqual(free([use(70, 'a')]), { onHand: 30, promised: 0, held: 0, free: 30 }, 'using more than was promised takes the rest from what is free');
  assert.deepEqual(free([use(50, 'b')]), { onHand: 50, promised: 60, held: 0, free: -10 }, 'promised more than is left is shown, not hidden');
  assert.deepEqual(free([use(20, 'a', -10)]), { onHand: 80, promised: 60, held: 0, free: 20 }, 'used before the promise');
  assert.equal(stockFree(items, [], promises).get('cap').free, null);
});
test('MSI-006: an order taken back, removed, finished or sent keeps no stock; nothing is deleted', () => {
  const s = site(), { promises } = hold(s, ask('r1', 'a', 60), me());
  assert.deepEqual(takeBack(promises, 'r1', me(9)).map(r => [r.state, r.why, r.endedBy, r.endedAt]), [['ended', 'Taken back', 'You', T + 9]]);
  assert.equal(takeBack(takeBack(promises, 'r1', me(9)), 'r1', me(20))[0].endedAt, T + 9); assert.throws(() => takeBack(promises, 'zz', me()), /no such promise/);
  for (const [jobs, why] of [[[], 'The order was removed'], [[{ id: 'a', finished: { at: T } }], 'The order was marked finished'], [[{ id: 'a', sent: { at: T } }], 'The order was marked sent']]) assert.equal(freeClosed(promises, jobs, me())[0].why, why);
  assert.equal(freeClosed(promises, s.jobs, me())[0].state, 'held');
});

const order = (job, more = {}) => ({ job, name: job.toUpperCase(), cell: 'c1', place: 'Cell 1', from: T, begun: false, was: [], ...more });
test('MSI-007, ICD-8: one promise refused and nothing of the plan is released', () => {
  const s = site(), before = JSON.stringify(s);
  assert.throws(() => release(s, { version: 1, key: 'k', orders: [order('a'), order('b')], asks: [ask('1', 'a', 60), ask('2', 'b', 60)] }, me()), /^Error: only 40 kg of Bar is free, so nothing was released$/);
  assert.equal(JSON.stringify(s), before);
  const out = release(s, { version: 1, key: 'k', orders: [order('a'), order('b')], asks: [ask('1', 'a', 60), ask('2', 'b', 40)] }, me());
  assert.equal(out.plans.length, 1); assert.equal(out.promises.filter(r => r.state === 'held' && r.plan === 1).length, 2);
});
test('MSI-007: only the next version, sent twice kept once, and its promises replace the last one\'s', () => {
  const s = site(), first = { version: 1, key: 'k1', orders: [order('a'), order('b')], asks: [ask('1', 'a', 60), ask('2', 'b', 40)] };
  assert.throws(() => release(s, { ...first, version: 2 }, me()), /no plan has been released yet/);
  const one = { ...s, ...release(s, first, me()) }; assert.deepEqual(release(one, first, me(9)), { plans: one.plans, promises: one.promises });
  assert.throws(() => release(one, { ...first, key: 'k2' }, me()), /version 1 was released by You/);
  const two = release(one, { version: 2, key: 'k2', orders: [order('b')], asks: [ask('3', 'b', 100)] }, me(9));
  assert.deepEqual(two.promises.filter(r => r.state === 'held').map(r => [r.job, r.qty]), [['b', 100]]); assert.equal(two.promises.find(r => r.id === '1').why, 'Replaced by version 2 of the plan');
  assert.equal(two.plans.find(p => p.version === 1).orders.length, 2, 'the first version is as it was');
});
test('MSI-007: a step that has begun stays; an order that has closed can not be released', () => {
  const s = site({ plans: [{ version: 1, key: 'k1', by: 'You', orders: [order('a', { begun: true })] }] }), next = orders => release(s, { version: 2, key: 'k2', orders }, me());
  assert.throws(() => next([order('b')]), /A has begun at Cell 1, so that step stays/); assert.throws(() => next([order('a', { begun: true, from: T + 5 })]), /has begun/); assert.throws(() => next([order('a', { cell: 'c2' })]), /has begun/);
  assert.equal(next([order('a', { begun: true })]).plans.length, 2); assert.equal(next([order('a', { cell: 'c2', was: [{ cell: 'c1', from: T }] })]).plans.length, 2);
  assert.throws(() => next([order('a', { begun: true }), order('zz')]), /ZZ is no longer open/); assert.throws(() => next([]), /at least one order/);
  assert.throws(() => next([order('a', { begun: true }), order('a', { begun: true })]), /twice/);
  assert.throws(() => release(s, { version: 2, key: 'k2', orders: [order('a', { begun: true })], asks: [ask('1', 'b', 1)] }, me()), /not in the plan/);
});

const parts = [{ id: 'pa', name: 'A', route: [{ station: 'c1' }], material: [{ item: 'bar', qty: 0.5 }] }, { id: 'pb', name: 'B', material: [{ item: 'bar', qty: 1 }] }, { id: 'pc', name: 'C', material: [{ item: 'cap', qty: 1 }] }];
const row = (id, left, from, more = {}) => ({ id, name: id.toUpperCase(), qty: left, made: 0, left, cell: 'c1', place: 'Cell 1', from: T + from, to: T + from + 9, due: null, begun: false, ...more });
test('the next version gives material in the order the work starts, and says what is short or not known', () => {
  const s = site({ jobs: ['a', 'b', 'c', 'd'].map(id => ({ id, name: id })) });
  const rows = [row('b', 80, 5), row('a', 100, 1), row('c', 3, 2), row('d', 3, 3)], auto = draftPlan({ rows, parts, partOf, s });
  assert.deepEqual(auto.orders.filter(o => o.in).map(o => o.job), ['a'], 'what is short or not known waits for a person');
  assert.deepEqual(draftPlan({ rows, parts, partOf, s, pick: { a: false } }).orders.filter(o => o.in).map(o => [o.job, o.material[0].held]), [['b', 80]], 'an order left out takes none');
  const d = draftPlan({ rows, parts, partOf, s, pick: { b: true, c: true } });
  assert.deepEqual(d.orders.map(o => [o.job, o.state, o.material[0]?.need, o.material[0]?.held]), [['a', 'ready', 50, 50], ['c', 'unknown', 3, null], ['d', 'unknown', undefined, undefined], ['b', 'short', 80, 50]]);
  const r = releaseOf(d, 'k'); assert.deepEqual(r.asks.map(a => [a.job, a.item, a.qty]), [['a', 'bar', 50], ['b', 'bar', 50]]);
  const after = { ...s, ...release(s, r, me()) }; assert.equal(after.plans[0].version, 1);
  const again = draftPlan({ rows: [row('a', 100, 1), row('b', 80, 5)], parts, partOf, s: after, pick: { b: true } }); assert.equal(again.orders[0].material[0].held, 50, 'the plan\'s own promises are given back first');
  assert.doesNotThrow(() => release(after, releaseOf(again, 'k2'), me(3)));
});
test('a promise a person made for an order outside the draft is not spent again', () => {
  const s = site(), { promises } = hold(s, ask('r1', 'b', 70), me());
  const d = draftPlan({ rows: [row('a', 100, 1)], parts, partOf, s: { ...s, promises } }); assert.deepEqual(d.orders[0].material[0].held, 30);
  const both = { ...s, promises }, mine = draftPlan({ rows: [row('a', 100, 1), row('b', 90, 5)], parts, partOf, s: both, pick: { a: true, b: true } });
  assert.deepEqual(mine.orders.map(o => o.material[0].held), [30, 70], 'and its own order may use it'); assert.doesNotThrow(() => release(both, releaseOf(mine, 'k'), me(1)));
  const some = draftPlan({ rows: [row('a', 100, 1), row('b', 90, 5)], parts, partOf, s: both, pick: { a: true, b: false } }); assert.doesNotThrow(() => release(both, releaseOf(some, 'k'), me(1)));
});
test('a begun step keeps its released start, and a moved order keeps the step it left', () => {
  const s = site({ plans: [{ version: 1, key: 'k1', by: 'You', orders: [order('a', { begun: true, qty: 100 })] }] });
  const same = draftPlan({ rows: [row('a', 10, 50, { begun: true })], parts, partOf, s }); assert.equal(same.orders[0].from, T);
  const moved = draftPlan({ rows: [row('a', 10, 50, { cell: 'c2', place: 'Cell 2' })], parts, partOf, s }); assert.deepEqual(moved.orders[0].was, [{ cell: 'c1', place: 'Cell 1', from: T }]);
  for (const pick of [{ a: true }]) for (const r of [{ begun: true }, { cell: 'c2', place: 'Cell 2' }]) assert.doesNotThrow(() => release(s, releaseOf(draftPlan({ rows: [row('a', 10, 50, r)], parts, partOf, s, pick }), 'k2'), me()));
});
test('what has changed since the released plan is said, and a date that slips inside its due date is not', () => {
  const orders = [order('a', { qty: 5, to: T + 10, due: T + 20 }), order('b', { qty: 5 }), order('c', { qty: 5, to: T + 10, due: T + 20 }), order('e', { qty: 5 })], s = site({ plans: [{ version: 1, key: 'k', by: 'You', orders }] });
  const d = draftPlan({ rows: [row('a', 5, 1, { to: T + 30, due: T + 20 }), row('b', 5, 1, { cell: 'c2', place: 'Cell 2' }), row('c', 5, 1, { to: T + 15, due: T + 20 }), row('d', 5, 1)], parts, partOf, s });
  assert.deepEqual(changedSince(d, [{ id: 'e', sent: {} }]).map(c => [c.job, c.what]), [['a', 'late'], ['b', 'moved'], ['e', 'sent'], ['d', 'added']]);
  assert.deepEqual(changedSince({ ...d, prev: null }, []), []);
  const left = state => changedSince({ orders: [{ job: 'd', name: 'D', state }], prev: { orders: [], out: ['d'] } }, []).map(c => c.what);
  assert.deepEqual([left('short'), left('ready')], [[], ['ready']], 'left out on purpose, it is said only once its material can be had');
});
test('MSI-007: a plan names the approved revision each order is made to, and a later one is said to have changed', () => {
  const D = (...revs) => [{ id: 'd', number: 'BR-12', revisions: revs.map(([n, state]) => ({ n, rev: 'ABC'[n - 1], part: parts[0].id, state })) }], s = site({ drawings: D([2, 'review'], [1, 'approved']) });
  const d = draftPlan({ rows: [row('a', 10, 1)], parts, partOf, s, pick: { a: true } }); assert.deepEqual(d.orders[0].drawings, [{ drawing: 'd', n: 1, label: 'BR-12, revision A' }]);
  const now = { ...s, drawings: D([2, 'approved'], [1, 'replaced']) }; assert.throws(() => release(now, releaseOf(d, 'k'), me()), /BR-12, revision A is no longer the approved revision, so nothing was released/);
  assert.throws(() => release({ ...s, drawings: null }, releaseOf(d, 'k'), me()), /no longer/);
  const after = { ...now, ...release(s, releaseOf(d, 'k'), me()) }, next = draftPlan({ rows: [row('a', 10, 1)], parts, partOf, s: after });
  assert.deepEqual(changedSince(next, s.jobs).map(c => [c.what, c.to]), [['drawing', 'BR-12, revision B']]);
});
