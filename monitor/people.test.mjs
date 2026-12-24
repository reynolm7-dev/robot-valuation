import test from 'node:test';
import assert from 'node:assert/strict';
import { SKILLS, cleanPerson, coverage, attention, demoRecords } from './people.mjs';

const assets = [{ id: 'A1', name: 'Cell 1', kind: 'arm' }, { id: 'm-mill', name: 'CNC mill', kind: 'machine' }];
const today = '2026-12-24';
const people = [
  { id: 'p1', name: 'Setter, early shift', skills: [{ asset: 'A1', can: ['run', 'set up'], until: null }] },
  { id: 'p2', name: 'Fitter', skills: [{ asset: 'A1', can: ['run', 'repair'], until: '2027-01-05' }, { asset: 'm-mill', can: ['run'], until: '2026-12-01' }] },
];

test('a person is a name or role and what they can do, nothing more', () => {
  const p = cleanPerson({ name: '  Setter, early shift ', score: 9, note: 'slow', skills: [{ asset: 'A1', can: ['run', 'fly', 'run'], until: '2027-03-01', hours: 3 }, { asset: 'm-mill', can: [] }] });
  assert.deepEqual(p, { name: 'Setter, early shift', skills: [{ asset: 'A1', can: ['run'], until: '2027-03-01' }] });
  assert.throws(() => cleanPerson({ name: ' ' }), /name or a role/);
  assert.throws(() => cleanPerson({ name: 'x', skills: [{ asset: 'A1', can: ['run'], until: 'soon' }] }), /date/);
});

test('who can do what: a skill past its date does not count, and a lone person shows', () => {
  const rows = coverage({ people, assets, today });
  assert.deepEqual(rows[0].by.run.map(x => x.name), ['Setter, early shift', 'Fitter']);
  assert.deepEqual(rows[0].by.repair.map(x => [x.name, x.soon]), [['Fitter', true]]);
  assert.equal(rows[1].by.run.length, 0);
  assert.equal(rows[1].listed, true);
  assert.equal(coverage({ people: [], assets, today })[0].listed, false);
  assert.deepEqual(SKILLS, ['run', 'set up', 'repair']);
});

test('what needs someone: one person only, nobody, and a skill running out', () => {
  const a = attention({ people, assets, today });
  const cell = a.find(x => x.id === 'people:only:A1');
  assert.equal(cell.sev, 'warn');
  assert.match(cell.title, /Only one person can set up or repair/);
  assert.match(cell.fact, /Set up: Setter, early shift\. Repair: Fitter/);
  assert.match(a.find(x => x.id === 'people:only:m-mill').title, /Nobody can run, set up or repair/);
  assert.match(a.find(x => x.id === 'people:until:p2:A1').fact, /5 January 2027/);
  assert.deepEqual([cell.step, cell.form], ['Choose who learns it', 'team']);
  const run = a.find(x => x.id === 'people:until:p2:A1'); assert.deepEqual([run.step, run.form, run.key], ['Change the date', 'person', 'p2']);
  for (const x of a) assert.equal(x.source, 'people');
  assert.deepEqual(attention({ people: [], assets, today }), []);
});

test('demo examples are roles, use the site\'s own machines and leave one skill with one person', () => {
  const many = [...['A', 'B', 'C'].map(id => ({ id, name: `Cell ${id}`, kind: 'arm' })), { id: 'm-1', name: 'Mill', kind: 'machine' }, { id: 'H-1', name: 'H-1', kind: 'humanoid' }];
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const r = demoRecords(factory, many, Date.parse('2026-12-23T12:00:00Z') / 1000);
    for (const k of ['person', 'incident', 'assessment', 'tooling', 'life', 'acceptance']) assert.ok(r[k].length, `${factory} ${k}`);
    for (const p of r.person) assert.match(p.name, /, |lead|fitter/i);
    const rows = coverage({ people: r.person, assets: many, today: '2026-12-23' });
    assert.ok(rows.some(x => SKILLS.some(s => x.by[s].length === 1)));
    for (const id of r.life.map(x => x.asset)) assert.ok(many.some(a => a.id === id));
    for (const x of r.incident) assert.doesNotMatch(`${x.what} ${x.changed}`, /hurt|injur|hospital|cut|burn/i);
  }
});
