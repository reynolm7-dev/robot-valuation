import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSeed, sayWhoSaved } from './records.mjs';

test('a demo shows its examples, with what was saved, changed and removed on top', () => {
  const seed = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }, { id: 'c', n: 3 }];
  const saved = { b: { id: 'b', n: 20, at: 5 }, c: null, x: { id: 'x', n: 9, at: 7 }, y: { id: 'y', n: 8, at: 9 }, z: null };
  assert.deepEqual(mergeSeed(seed, saved).map(r => [r.id, r.n]), [['y', 8], ['x', 9], ['a', 1], ['b', 20]]);
  assert.deepEqual(mergeSeed([], {}), []);
});
test('a save made from an old copy names who changed it; other errors are left as they are', () => {
  assert.match(sayWhoSaved(new Error('changed by aoife')).message, /^Not saved\. aoife changed this/);
  const other = new Error('no such site'); assert.equal(sayWhoSaved(other), other);
});
