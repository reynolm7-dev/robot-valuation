import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeSeed, sayWhoSaved, refusal, FIXED } from './records.mjs';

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
test('a demo refuses what the database refuses, so a mistake shows before a real site meets it', () => {
  const kept = { id: 'a', rev: 2, by: 'You' }, ok = { kind: 'item', id: 'a', body: { n: 1 }, rev: 2 };
  assert.equal(refusal(kept, ok), ''); assert.equal(refusal(undefined, { ...ok, rev: 0 }), '');
  assert.equal(refusal(kept, { ...ok, rev: 0 }), 'changed by You'); assert.equal(refusal(kept, { ...ok, rev: 1 }), 'changed by You');
  assert.equal(refusal(undefined, ok), 'this record was removed');
  assert.equal(refusal(kept, { ...ok, kind: 'approval' }), 'this record can not be changed');
  assert.match(refusal(undefined, { ...ok, rev: 0, body: { t: '\u00e9'.repeat(8000) } }), /too long/);
  assert.match(refusal(undefined, { ...ok, rev: 0, id: 'a b' }), /id/); assert.match(refusal(undefined, { ...ok, rev: 0, kind: 'Item' }), /kind/);
});
test('the kinds that never change are the same here and in the database', () => {
  const sql = readFileSync(new URL('../supabase/records.sql', import.meta.url), 'utf8');
  assert.deepEqual([...sql.match(/array\[('[^\]]+)\] \$\$/)[1].matchAll(/'([a-z-]+)'/g)].map(m => m[1]), FIXED);
});

test('what came can not be saved straight into stock: it goes through Goods in', () => {
  const move = why => refusal(null, { kind: 'stock-move', id: 'm1', body: { item: 'bar', qty: 5, why } });
  assert.equal(move('received'), 'what came is written down at Goods in');
  assert.equal(move('count'), ''); assert.equal(move('used'), '');
});
