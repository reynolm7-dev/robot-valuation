import test from 'node:test';
import assert from 'node:assert/strict';
import { WORKSPACES, spacesFor, placeOf, menuOf, spaceOf } from '../site/app/workspaces.js';

const keys = role => spacesFor(role).map(w => w.key), site = role => ({ demo: false, keeps: true, settings: {}, robots: [], hours: [], own: { role } });

test('each role has its own workspaces, and someone whose role says nothing of them has all four', () => {
  assert.deepEqual(keys('owner'), ['command', 'work', 'site', 'infra']);
  assert.deepEqual(keys('manager'), ['command', 'work', 'site']);
  assert.deepEqual(keys('technician'), ['site']);
  for (const role of ['viewer', undefined, null, 'engineer']) assert.equal(spacesFor(role), WORKSPACES);
});
test('a page of a workspace they do not have opens in one they do, with nothing of its menu marked', () => {
  const at = placeOf('#/stock', null, site('technician'), spacesFor('technician'));
  assert.equal(at.space.key, 'site'); assert.equal(at.item, null); assert.equal(at.own, false);
  assert.equal(placeOf('#/stock', null, site('owner'), spacesFor('owner')).space.key, 'work');
});
test('the workspace open last time is left when the role has not got it', () => {
  assert.equal(placeOf('#/tasks', 'command', site('technician'), spacesFor('technician')).space.key, 'site');
  assert.equal(placeOf('#/tasks', 'work', site('manager'), spacesFor('manager')).space.key, 'work');
  assert.equal(placeOf('#/job/a', null, site('technician'), spacesFor('technician')).space.key, 'site');
});
test('Order profit is on the menu of who sees costs, and of a demo', () => {
  const has = data => menuOf(spaceOf('command'), data).some(x => x.under.some(([k]) => k === 'profit'));
  for (const role of ['owner', 'manager']) assert.ok(has(site(role)), role);
  for (const role of ['technician', 'viewer']) assert.ok(!has(site(role)), role);
  assert.ok(has({ demo: true, settings: {} }));
});
