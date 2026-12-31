import test from 'node:test';
import assert from 'node:assert/strict';
import { lostText } from './say.mjs';

test('lost time is never "0 hours" or "1 parts"', () => {
  assert.equal(lostText(0.2, 1), 'Less than an hour of planned time was not spent running: about 1 part not made');
  assert.equal(lostText(0.2, 0.3), 'Less than an hour of planned time was not spent running');
  assert.equal(lostText(0, 0), 'No planned time was lost');
  assert.equal(lostText(1.2, 60), '1 planned hour was not spent running: about 60 parts not made');
  assert.equal(lostText(1204, null), '1,204 planned hours were not spent running');
});
