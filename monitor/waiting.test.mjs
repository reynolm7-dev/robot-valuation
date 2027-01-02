import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withWaiting, settle, mine } from './waiting.mjs';

const s = { jobs: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], plans: [{ version: 1, orders: ['a', 'b'].map(job => ({ job, name: job.toUpperCase(), steps: [{ station: 'l' }] })) }], work: [], methods: [], holds: [], inspections: [] };
const q = (id, n, what, more = {}) => ({ ask: { id, job: 'a', step: 1, version: 1, n, what, made: 100 + n, ...more }, user: 'ann@x', by: 'You' });
test('reports that wait are shown as they will stand, marked as not sent', () => {
  const { work, stuck } = withWaiting(s, [q('1', 0, 'start'), q('2', 1, 'count', { good: 5, scrap: 0 })]);
  assert.deepEqual(work.map(w => [w.id, w.good, w.waiting]), [['2', 5, true], ['1', 0, true]]); assert.equal(stuck.length, 0);
});
test('one the site kept already is not shown twice', () => assert.equal(withWaiting({ ...s, work: [{ id: '1', job: 'a', step: 1, n: 1, what: 'start', state: 'going', good: 0, scrap: 0, began: 1, by: 'Ann', at: 1 }] }, [q('1', 0, 'start')]).work.length, 1));
test('one that no longer fits what the site has is said, with what follows it on that step, and nothing is dropped', () => {
  const other = [{ id: 'x', job: 'a', step: 1, n: 1, version: 1, what: 'start', state: 'going', good: 0, scrap: 0, began: 1, by: 'Ben', at: 1 }];
  const { work, stuck } = withWaiting({ ...s, work: other }, [q('1', 0, 'start'), q('2', 1, 'count', { good: 5, scrap: 0 }), q('3', 0, 'start', { job: 'b' })]);
  assert.deepEqual(stuck.map(x => x.ask.id), ['1', '2']); assert.match(stuck[0].why, /newer report on this step, by Ben/); assert.match(stuck[1].why, /one before it/); assert.equal(work[0].id, '3');
});
test('an answer settles one; a refusal stays, and holds what comes after it on the same order', () => {
  const list = [q('1', 0, 'start'), q('2', 1, 'count'), q('3', 0, 'start', { job: 'b' })];
  assert.deepEqual(settle(list, '1').map(x => x.ask.id), ['2', '3']);
  const after = settle(list, '1', 'A is on hold'); assert.deepEqual(after.map(x => x.no || ''), ['A is on hold', 'the one before it was not kept', '']);
});
test('a report goes only under the name of whoever made it', () => assert.deepEqual(mine([q('1', 0, 'start'), { ...q('2', 0, 'start'), user: 'ben@x' }], 'ben@x').map(x => x.ask.id), ['2']));
