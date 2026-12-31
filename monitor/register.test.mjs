import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, placeReadings, waiting, attention } from './register.mjs';
import { change, newMachineId, STATES } from './register-change.mjs';
import { demoRegister } from './register-demo.mjs';
import { demoSite } from './demo-site.mjs';
import { demoFiles } from './readers.mjs';
import { byRobot } from './analyse.mjs';

const H = 3600, T0 = 1766000000 - 1766000000 % H, now = T0 + 100 * H;
const iso = t => new Date(t * 1000).toISOString();
const hour = (serial, n) => ({ periodFrom: iso(T0 + n * H), periodTo: iso(T0 + (n + 1) * H), robot: { serial, model: 'UR10e' }, summary: {} });
const link = name => ({ source: 'controller', name });
let k = 0;
const opts = { now, by: 'Ann', newId: () => `HM-TEST000${++k}` };
const add = (list, ...machines) => change(list, { do: 'add', machines }, opts);
const on = (list, id, op) => change(list, { id, rev: list.find(m => m.id === id).rev, ...op }, opts);
const start = () => { k = 0; return add([], { name: 'Cell 1', kind: 'arm', link: link('A1') }, { name: 'Cell 2', kind: 'arm', link: link('B2') }); };

test('a machine gets Halberd’s own ID, and today’s serial stays in its links', () => {
  const [a, b] = start();
  assert.equal(a.id, 'HM-TEST0001'); assert.equal(a.alias, 'A1'); assert.equal(a.state, 'active'); assert.equal(b.alias, 'B2');
  assert.match(newMachineId(), /^HM-[2-9A-HJ-NP-Z]{8}$/);
});
test('an ID is never given twice', () => {
  const list = start();
  assert.throws(() => change(list, { do: 'add', machines: [{ name: 'X' }] }, { ...opts, newId: () => 'HM-TEST0001' }), /already used/);
});
test('CDD-2: a new controller keeps one machine and one history', () => {
  let list = start(); const hours = [hour('A1', 0), hour('A1', 10), hour('N9', 10), hour('N9', 11)];
  assert.equal(placeReadings(list, { hours, events: [] }).aside.length, 2);
  list = on(list, 'HM-TEST0001', { do: 'link', ...link('N9'), instead: true, at: T0 + 10 * H + 1200 });
  const out = placeReadings(list, { hours, events: [{ at: T0 + 11 * H, robot: { serial: 'N9' } }] });
  assert.deepEqual(out.hours.map(h => h.robot.serial), ['A1', 'A1', 'A1', 'A1']); assert.equal(out.hours[3].robot.sentAs, 'N9');
  assert.equal(out.events[0].robot.serial, 'A1'); assert.equal(out.aside.length, 0);
  assert.equal(list.length, 2); assert.equal(list[0].links.length, 2);
  // Seen before the swap, on a bench say: not this machine's.
  assert.equal(resolve(list, 'controller', 'N9', T0 + 3 * H), null);
  // The old controller, sending again from somewhere else, is not this machine either.
  assert.equal(resolve(list, 'controller', 'A1', T0 + 20 * H), null);
});
test('a robot has one controller at a time', () => {
  assert.throws(() => on(start(), 'HM-TEST0001', { do: 'link', ...link('N9') }), /already has a controller/);
});
test('CDD-3: a move keeps the ID and the old place', () => {
  let list = add([], { name: 'Mill', kind: 'cnc', place: 'Hall A' }); const id = list[0].id;
  list = on(list, id, { do: 'move', place: 'Hall B', at: now });
  assert.equal(list[0].id, id); assert.deepEqual(list[0].places.map(p => [p.place, p.to]), [['Hall A', now], ['Hall B', null]]);
  assert.throws(() => on(list, id, { do: 'move', place: 'Hall B', at: now }), /already there/);
  assert.throws(() => on(list, id, { do: 'move', place: 'Hall C', at: now - 5 * H }), /before it came/);
});
test('ICD-5: readings from an unknown name wait, and join the machine once linked', () => {
  let list = start(); const hours = [hour('A1', 0), hour('Z7', 1), hour('Z7', 2)], events = [{ at: T0 + 2 * H, robot: { serial: 'Z7' } }];
  const before = placeReadings(list, { hours, events });
  assert.deepEqual(before.hours, [{ ...hours[0], robot: { ...hours[0].robot, name: list[0].name } }]); assert.equal(before.aside.length, 2); assert.equal(before.asideEvents.length, 1);
  assert.deepEqual(waiting(list, { hours, events }).map(w => [w.source, w.name, w.model, w.hours, w.events, w.first, w.last]), [['controller', 'Z7', 'UR10e', 2, 1, T0 + H, T0 + 3 * H]]);
  list = add(list, { name: 'Cell 3', kind: 'arm', link: link('Z7') });
  assert.equal(placeReadings(list, { hours, events }).hours.length, 3); assert.deepEqual(waiting(list, { hours, events }), []);
});
test('before a register is started everything shows as it did, and the names are offered', () => {
  const hours = [hour('A1', 0)], out = placeReadings([], { hours, events: [] });
  assert.equal(out.hours, hours); assert.deepEqual(out.aside, []); assert.equal(waiting([], { hours, events: [] }).length, 1);
});
test('readings that gave no name wait too, said as such', () => {
  const none = { ...hour('x', 0), robot: { model: 'UR5e' } }, w = waiting(start(), { hours: [none], events: [] });
  assert.equal(w[0].name, ''); const list = add(start(), { name: 'No serial', link: link('') });
  assert.equal(placeReadings(list, { hours: [none], events: [] }).hours[0].robot.serial, list[2].id);
});
test('a gateway’s machine names are their own scope', () => {
  const files = [{ connector: { id: 'mill-1', kind: 'mtconnect' }, readings: [{ assetId: 'A1', signal: 'state', t: T0 * 1000 }] }];
  const w = waiting(start(), { hours: [], events: [], files }); assert.deepEqual([w[0].source, w[0].name, w[0].kind, w[0].readings], ['mill-1', 'A1', 'mtconnect', 1]);
  const list = add(start(), { name: 'Mill', kind: 'cnc', link: { source: 'mill-1', name: 'A1' } }); assert.equal(resolve(list, 'mill-1', 'A1', T0).name, 'Mill'); assert.equal(resolve(list, 'controller', 'A1', T0).name, 'Cell 1');
});
test('one name never points at two machines', () => {
  assert.throws(() => add(start(), { name: 'Copy', link: link('A1') }), /already linked to Cell 1/);
  assert.throws(() => add([], { name: 'P', link: link('Q') }, { name: 'R', link: link('Q') }), /already linked to P/);
});
test('a replaced machine is retired, and the new one has its own ID and history', () => {
  let list = start(); const old = list[0];
  list = add(list, { name: 'Cell 1', kind: 'arm', replaces: old.id, link: link('C3') });
  assert.equal(list[0].state, 'retired'); assert.ok(list[0].links[0].to); assert.equal(list[2].replaces, old.id); assert.equal(list[2].alias, 'C3');
  assert.equal(resolve(list, 'controller', 'A1', T0).id, old.id);
  assert.throws(() => on(list, old.id, { do: 'link', ...link('D4') }), /retired/);
  assert.throws(() => add(list, { name: 'Again', replaces: old.id }), /already retired/);
});
test('a controller moved to another machine splits the history at the move', () => {
  let list = start();
  list = on(list, 'HM-TEST0002', { do: 'retire', at: T0 + 5 * H }); list = on(list, 'HM-TEST0001', { do: 'link', ...link('B2'), instead: true, at: T0 + 9 * H });
  assert.equal(resolve(list, 'controller', 'B2', T0 + 2 * H).name, 'Cell 2'); assert.equal(resolve(list, 'controller', 'B2', T0 + 7 * H), null); assert.equal(resolve(list, 'controller', 'B2', T0 + 9 * H).name, 'Cell 1');
});
test('a wrong link is taken back whole, stays on the record, and frees the name', () => {
  let list = on(start(), 'HM-TEST0001', { do: 'unlink', ...link('A1'), wrong: true });
  assert.equal(list[0].links[0].wrong, true); assert.equal(resolve(list, 'controller', 'A1', T0), null); assert.equal(list[0].alias, list[0].id);
  list = add(list, { name: 'Right one', link: link('A1') }); assert.equal(list[2].alias, 'A1'); assert.equal(resolve(list, 'controller', 'A1', T0).name, 'Right one');
});
test('what can not be saved is refused in plain words', () => {
  const list = start(), id = list[0].id;
  assert.throws(() => add(list, { name: ' ' }), /name/);
  assert.throws(() => on(list, id, { do: 'edit', name: 'X', state: 'broken' }), /no such state/); assert.throws(() => on(list, id, { do: 'edit', state: 'retired' }), /Retire/);
  assert.throws(() => change(list, { do: 'retire', id, rev: 7, at: now }, opts), /changed by Ann/);
  assert.throws(() => on(list, id, { do: 'retire', at: now + 10 * H }), /future/); assert.throws(() => change(list, { do: 'delete', id, rev: 1 }, opts), /no such change/);
  assert.throws(() => change(list, { do: 'retire', id: 'HM-NOTHERE1', rev: 1 }, opts), /no such machine/);
  assert.deepEqual(STATES, ['draft', 'commissioned', 'active', 'retired']); assert.equal(list[0].rev, 1);   // refusals change nothing
});
test('a machine with nothing linked is a draft, until it is linked', () => {
  let list = add([], { name: 'New arm', kind: 'arm' }); assert.equal(list[0].state, 'draft');
  list = on(list, list[0].id, { do: 'link', ...link('E5') }); assert.equal(list[0].state, 'active'); assert.equal(list[0].alias, 'E5');
});
test('names waiting are one thing to do, and none is no thing', () => {
  assert.deepEqual(attention([]), []);
  const w = waiting(start(), { hours: [hour('Z7', 1), hour('Y8', 1)], events: [] }), [x] = attention(w);
  assert.equal(x.href, '#/readers/register'); assert.match(x.fact, /2 names/); assert.equal(x.sev, 'warn'); assert.match(attention(w.slice(0, 1))[0].fact, /Z7|Y8/);
});
test('the demo register links every robot to its own serial, so nothing moves, and leaves one machine waiting', () => {
  const d = demoSite({ factory: 'shop' }), files = demoFiles(d.machines), list = demoRegister({ factory: 'shop', robots: byRobot(d.hours).map(r => ({ serial: r.serial, name: r.serial, model: r.robot.model })), files, now });
  const out = placeReadings(list, d); assert.equal(out.aside.length, 0); assert.ok(out.hours.every((h, i) => { const { name, ...robot } = h.robot; assert.equal(name, h.robot.serial); assert.deepEqual(robot, d.hours[i].robot); return h.summary === d.hours[i].summary; }));
  assert.equal(waiting(list, { ...d, files }).length, 1); assert.ok(list.every(m => /^HM-[2-9A-HJ-NP-Z]{8}$/.test(m.id))); assert.equal(new Set(list.map(m => m.id)).size, list.length);
  assert.ok(list.some(m => m.links.length > 1) && list.some(m => m.places.length > 1));
});
