import test from 'node:test';
import assert from 'node:assert/strict';
import { navigationIntent, findIn } from '../site/app/agent.js';

test('agent navigation recognises direct module requests', () => {
  assert.equal(navigationIntent('open Fleet'), 'fleet');
  assert.equal(navigationIntent('show the floor map'), 'map');
  assert.equal(navigationIntent('go to maintenance'), 'maintenance');
  assert.equal(navigationIntent('take me to financials'), 'financials');
  assert.equal(navigationIntent('switch to intelligence'), 'intelligence');
});

test('agent navigation supports useful aliases', () => {
  assert.equal(navigationIntent('open robots'), 'fleet');
  assert.equal(navigationIntent('open insights'), 'intelligence');
  assert.equal(navigationIntent('open jobs'), 'jobs');
  assert.equal(navigationIntent('open the work log'), 'worklog');
  assert.equal(navigationIntent('open my tasks'), 'tasks');
  assert.equal(navigationIntent('open routines'), 'rules');
  assert.equal(navigationIntent('open home'), 'overview');
  assert.equal(navigationIntent('open connections'), 'connections');
  assert.equal(navigationIntent('show the data quality'), 'connections');
});

test('agent navigation does not interpret questions or unknown destinations as commands', () => {
  assert.equal(navigationIntent('why is output down?'), null);
  assert.equal(navigationIntent('start the robot'), null);
  assert.equal(navigationIntent('open the moon'), null);
  assert.equal(navigationIntent(''), null);
});

test('Jump to puts what is named first, before a match in a serial number or a note', () => {
  const items = [['Cell 1: lathe tending', 'cell 1: lathe tending 20235300101 ur10e'], ['Cell 2: mill tending', 'cell 2: mill tending 20235300102'], ['Cell 2: CNC mill', 'cell 2: cnc mill'], ['Old note about cell 1, 2 hours', 'old note about cell 1, 2 hours'], ['Open Cell 2 work', 'open cell 2 work']].map(([label, key]) => ({ label, key }));
  assert.deepEqual(findIn('cell 2', items).map(x => x.label), ['Cell 2: mill tending', 'Cell 2: CNC mill', 'Old note about cell 1, 2 hours', 'Open Cell 2 work', 'Cell 1: lathe tending']);
  assert.equal(findIn('0102', items)[0].label, 'Cell 2: mill tending', 'a serial number still finds its robot');
  assert.equal(findIn('', items).length, 5); assert.equal(findIn('ur(10', items).length, 0, 'odd characters are only text');
});
