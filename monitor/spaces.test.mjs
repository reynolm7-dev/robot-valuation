import test from 'node:test';
import assert from 'node:assert/strict';
import { WORKSPACES, spacesFor, placeOf, menuOf, spaceOf } from '../site/app/workspaces.js';
import { countsByPage } from '../site/app/page-counts.js';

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
test('every page of a menu with sections is in one of them, in the same order', () => {
  for (const w of WORKSPACES.filter(x => x.groups)) assert.deepEqual(w.groups.flatMap(([, k]) => k), w.pages.map(([k]) => k), w.key);
});
test('each item of the inbox counts once, on a page some menu has', () => {
  const B = { action: [{ id: 'a1:safety stops', source: 'check' }, { id: 'order:j3', source: 'order' }, { id: 'stock:bar', source: 'area' }], review: [{ id: 'line:L1', source: 'line' }, { id: 'a1:service', source: 'service' }, { id: 'rule:x', source: 'rule' }, { id: 'readers:a1' }], approval: [{ id: 'g1', source: 'george' }, { id: 'quotes:q1' }], hand: [{ id: 'a2:grip time' }] };
  const n = countsByPage(B), pages = new Set(WORKSPACES.flatMap(w => w.pages.map(([k]) => k)));
  assert.deepEqual(n, { approvals: 2, maintenance: 3, orders: 1, stock: 1, production: 1, connections: 1 });
  assert.ok(Object.keys(n).every(k => pages.has(k)));
});
