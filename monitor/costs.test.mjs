import test from 'node:test';
import assert from 'node:assert/strict';
import { shownSaving } from './costs.mjs';

test('the saving shown is the labour shown less the cost shown, to the whole euro', () => {
  assert.equal(shownSaving({ labourEur: 3493.6, cost: 616.4 }), 2878);   // 3,494 less 616. Subtracting first gives 2,877.
  assert.equal(shownSaving({ labourEur: 100.4, cost: 250.6 }), -151);
});
