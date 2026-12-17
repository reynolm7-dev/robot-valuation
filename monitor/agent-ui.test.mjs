import test from 'node:test';
import assert from 'node:assert/strict';
import { navigationIntent } from '../site/app/agent.js';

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
  assert.equal(navigationIntent('open jobs'), 'worklog');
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
