import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteSummary } from './brief.mjs';

const asset = (name, diff, top) => ({ asset: { name }, diff, top });
const changed = (now, before, byAsset) => ({ total: { now, before }, byAsset });

test('leads with the rise and the asset that made most of it, with why', () => {
  const s = noteSummary({ changed: changed(1097, 1000, [asset('Cell 1', 134, ['speed', 97]), asset('Cell 3', -41, ['fault', -30])]), waiting: [] });
  assert.equal(s, 'Output is up 97 units on last week, most of it from Cell 1 (running faster). Nothing is waiting for your approval.');
});

test('a fall names where it happened', () => {
  const s = noteSummary({ changed: changed(900, 1005, [asset('Line A', -120, ['wait', -80]), asset('Line B', 15, null)]) });
  assert.match(s, /^Output is down 105 units on last week, most of it at Line A \(waiting more for work\)\./);
});

test('counts the jobs in words and says which comes first', () => {
  const s = noteSummary({ changed: changed(10, 10, [asset('Cell 1', 0, null)]), waiting: [{ title: 'Cell 3: deburr and pack: safety stops' }, { title: 'Cell 2: mill tending has spare time' }] });
  assert.equal(s, 'Output is level with last week. Two jobs are waiting for your approval: start with Cell 3: deburr and pack, safety stops.');
});

test('one job and no week to compare', () => {
  const s = noteSummary({ changed: null, waiting: [{ title: 'Cell 2: mill tending has spare time' }] });
  assert.equal(s, 'There is not a full week to compare yet, so this note starts with what needs a decision. One job is waiting for your approval: Cell 2: mill tending has spare time.');
});

test('never invents a cause it was not given', () => {
  const s = noteSummary({ changed: changed(1050, 1000, [asset('Cell 1', 50, null)]) });
  assert.match(s, /most of it from Cell 1\./);
});
