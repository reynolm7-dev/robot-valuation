// Saves one after another (monitor/turns.mjs): each is worked out after the one before has landed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turns, onto } from './turns.mjs';

const later = (ms, v) => new Promise((ok, no) => setTimeout(() => (v instanceof Error ? no(v) : ok(v)), ms));

test('two presses at once: the second is worked out from what the first saved, so neither is lost', async () => {
  const inTurn = turns(); let kept = [];
  const add = (x, ms) => inTurn(async () => { const next = [...kept, x]; await later(ms); kept = next; return next.length; });
  assert.deepEqual(await Promise.all([add('first', 30), add('second', 1), add('third', 1)]), [1, 2, 3]);
  assert.deepEqual(kept, ['first', 'second', 'third']);
});

test('a save that fails is told to the one who made it, and neither blocks nor undoes the next', async () => {
  const inTurn = turns(); let kept = ['old'];
  const bad = inTurn(async () => { await later(10, new Error('Not saved')); kept = []; }), good = inTurn(async () => { kept = [...kept, 'new']; return 'saved'; });
  await assert.rejects(bad, /Not saved/);
  assert.equal(await good, 'saved');
  await assert.rejects(inTurn(() => { throw new Error('at once'); }), /at once/);
  assert.equal(await inTurn(() => 'after'), 'after');
  assert.deepEqual(kept, ['old', 'new']);
});

test('settings worked out before another save landed keep what that save changed', () => {
  const was = { work: ['a'], findings: [1], price: 3, costs: { x: 1 } }, now = { ...was, work: ['b', 'a'], fixes: ['new'] };
  assert.deepEqual(onto({ ...was, price: 4 }, was, now), { ...now, price: 4 });
  const { costs, ...rest } = was;
  assert.equal('costs' in onto(rest, was, now), false, 'what was taken out stays out');
  assert.deepEqual(onto(structuredClone({ ...was, price: 5 }), was, now).work, ['b', 'a'], 'a copy counts as unchanged');
  const raw = { ...was, price: 6 }; assert.equal(onto(raw, was, was), raw, 'with nothing saved in between it is taken as it is');
});
