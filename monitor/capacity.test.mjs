import test from 'node:test';
import assert from 'node:assert/strict';
import { siteSettings } from './shifts.mjs';
import { capacity, closed, cleanClosure } from './capacity.mjs';

// Monday 4 January 2027, 06:00 in UTC. One shift, 06:00 to 14:00, Monday to Friday.
const T = s => Date.parse(`${s}Z`) / 1000, NOW = T('2027-01-04T06:00'), iso = t => t == null ? null : new Date(t * 1000).toISOString().slice(0, 16);
const DAY = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
const can = (asset, k = ['run', 'set up'], until = null) => ({ asset, can: k, until });
const TEAM = [{ id: 'a', name: 'Setter', skills: ['saw', 'cnc', 'deburr', 'check'].map(x => can(x)) }];
const order = (o = {}) => ({ id: 'o1', name: 'Brackets', left: 60, due: null, steps: [{ station: 'saw', minutes: 1 }], material: [], ...o });
const run = (orders, more = {}) => capacity({ orders: [orders].flat(), now: NOW, cfgOf: () => DAY, people: TEAM, ...more });

test('one step: pieces times minutes, in planned hours only', () => {
  const [a] = run(order({ left: 600 }));   // ten hours: eight today, two tomorrow
  assert.deepEqual([iso(a.from), iso(a.to), a.sure, a.stopped], ['2027-01-04T06:00', '2027-01-05T08:00', true, false]);
});
test('set-up time comes before the first piece, and only once', () => {
  assert.equal(iso(run(order({ steps: [{ station: 'saw', minutes: 1, setup: 30 }] }))[0].to), '2027-01-04T07:30');
  assert.equal(iso(run(order({ steps: [{ station: 'saw', minutes: 1, setup: 30, begun: true }] }))[0].to), '2027-01-04T07:00');
});
test('a step starts when the first piece reaches it, and never ends before the one before it', () => {
  const [a] = run(order({ steps: [{ station: 'saw', minutes: 1 }, { station: 'cnc', minutes: 2 }, { station: 'check', minutes: 0.5 }] }));
  assert.deepEqual(a.steps.map(s => [s.station, iso(s.from)]), [['saw', '2027-01-04T06:00'], ['cnc', '2027-01-04T06:01'], ['check', '2027-01-04T06:03']]);
  assert.equal(a.steps[1].to, NOW + 121 * 60); assert.equal(a.steps[2].to, NOW + 121.5 * 60);
});
test('a step that waits for the whole batch starts after it', () => {
  const [a] = run(order({ steps: [{ station: 'saw', minutes: 1 }, { station: 'check', minutes: 1, whole: true }] }));
  assert.equal(iso(a.steps[1].from), '2027-01-04T07:00'); assert.equal(iso(a.to), '2027-01-04T08:00');
});
test('a station does one order at a time, and the wait names the order in front', () => {
  const [a, b] = run([order(), order({ id: 'o2', name: 'Caps' })]);
  assert.ok(b.from >= a.to); assert.deepEqual(b.waits.map(w => [w.what, w.order, w.station]), [['queue', 'Brackets', 'saw']]);
});
test('an order far off does not keep a free station idle', () => {
  const [a, b] = run([order({ notBefore: T('2027-01-06T06:00') }), order({ id: 'o2', name: 'Caps' })]);
  assert.equal(iso(a.from), '2027-01-06T06:00'); assert.equal(iso(b.to), '2027-01-04T07:00');
});
test('nobody trained and here: the day does not count, and it says why', () => {
  const away = [{ ...TEAM[0], away: [{ from: '2027-01-04', to: '2027-01-05' }] }];
  const [a] = run(order(), { people: away });
  assert.equal(iso(a.from), '2027-01-06T06:00'); assert.deepEqual(a.waits, [{ what: 'people', station: 'saw', why: 'away', days: 2, since: '2027-01-04', secs: 2 * 86400 }]);
  const ended = run(order(), { people: [{ id: 'a', name: 'S', skills: [can('saw', ['run'], '2026-12-31')] }] })[0];
  assert.deepEqual([ended.to, ended.stopped, ended.stops], [null, true, [{ what: 'people', station: 'saw', why: 'ended' }]]);
});
test('someone who can run it but not set it up does not count for the set-up', () => {
  const [a] = run(order({ steps: [{ station: 'saw', minutes: 1, setup: 30 }] }), { people: [{ id: 'a', name: 'S', skills: [can('saw', ['run'])] }] });
  assert.deepEqual([a.to, a.stops[0].why, a.stops[0].setup], [null, 'nobody', true]);
});
test('nobody written down is not known, and is never taken as somebody', () => {
  const [a] = run(order(), { people: [] });
  assert.equal(a.sure, false); assert.deepEqual(a.unknown, [{ what: 'people', station: 'saw' }]); assert.equal(iso(a.to), '2027-01-04T07:00');
});
test('an unattended shift needs nobody', () => {
  const night = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Night', from: '06:00', to: '14:00' }], unattended: ['Night'] });
  const [a] = run(order(), { people: [{ ...TEAM[0], away: [{ from: '2027-01-04', to: '2027-02-05' }] }], cfgOf: () => night });
  assert.equal(iso(a.to), '2027-01-04T07:00');
});
test('a day closed for the site or for one machine does not count', () => {
  const closures = [{ id: 'x', asset: '', from: '2027-01-04', to: '2027-01-04', why: 'Holiday' }, { id: 'y', asset: 'saw', from: '2027-01-05', to: '2027-01-05', why: 'Service' }];
  const [a, b] = run([order(), order({ id: 'o2', name: 'Caps', steps: [{ station: 'cnc', minutes: 1 }] })], { closures });
  assert.equal(iso(a.from), '2027-01-06T06:00'); assert.equal(iso(b.from), '2027-01-05T06:00');
  assert.deepEqual(a.waits.map(w => [w.what, w.why, w.days]), [['closed', 'Holiday', 1], ['closed', 'Service', 1]]);
});
test('material still to come: the order waits for it, and one nobody has ordered has no date', () => {
  const material = [{ item: 'bar', name: 'Bar', need: 60, held: 0 }];
  const [a] = run(order({ material }), { coming: [{ item: 'bar', qty: 60, on: '2027-01-06' }] });
  assert.equal(iso(a.from), '2027-01-06T06:00'); assert.deepEqual(a.waits.map(w => [w.what, w.name, w.on]), [['material', 'Bar', '2027-01-06']]);
  const [b] = run(order({ material }), { coming: [{ item: 'bar', qty: 59, on: '2027-01-06' }] });
  assert.deepEqual([b.to, b.stopped, b.stops], [null, true, [{ what: 'material', name: 'Bar', item: 'bar', short: 1, unit: undefined }]]);
});
test('with some of its material here it starts, and finishes after the rest has come', () => {
  const [a] = run(order({ material: [{ item: 'bar', name: 'Bar', need: 60, held: 30 }] }), { coming: [{ item: 'bar', qty: 30, on: '2027-01-06' }] });
  assert.equal(iso(a.from), '2027-01-04T06:00'); assert.equal(iso(a.to), '2027-01-06T06:30');
});
test('one delivery is not counted for two orders', () => {
  const material = [{ item: 'bar', name: 'Bar', need: 60, held: 0 }];
  const [a, b] = run([order({ material }), order({ id: 'o2', name: 'Caps', material })], { coming: [{ item: 'bar', qty: 60, on: '2027-01-06' }] });
  assert.ok(a.to); assert.equal(b.stopped, true);
});
test('material not counted is not known', () => {
  const [a] = run(order({ material: [{ item: 'bar', name: 'Bar', need: 60, held: null, why: 'not counted' }] }));
  assert.equal(a.sure, false); assert.deepEqual(a.unknown, [{ what: 'material', name: 'Bar', why: 'not counted' }]);
});
test('on hold, it has no date and takes no machine time', () => {
  const [a, b] = run([order({ stop: 'on quality hold: cracks' }), order({ id: 'o2', name: 'Caps' })]);
  assert.deepEqual([a.to, a.stops], [null, [{ what: 'hold', why: 'on quality hold: cracks' }]]); assert.equal(iso(b.from), '2027-01-04T06:00');
});
test('no steps, or a step with no time, is not known', () => {
  const [a] = run(order({ steps: [], floor: T('2027-01-05T10:00') }));
  assert.deepEqual([iso(a.to), a.sure, a.unknown], ['2027-01-05T10:00', false, [{ what: 'route' }]]);
  const [b] = run(order({ steps: [{ station: 'saw', minutes: null }] })); assert.deepEqual([b.to, b.unknown], [null, [{ what: 'minutes', station: 'saw' }]]);
});
test('never sooner than the cell that counts it says, and late against its due date', () => {
  const [a] = run(order({ floor: T('2027-01-08T10:00'), due: T('2027-01-08T00:00') }));
  assert.equal(iso(a.to), '2027-01-08T10:00'); assert.equal(a.late, true);
  assert.equal(run(order({ due: NOW + 7200 }))[0].late, false); assert.equal(run(order({ due: NOW + 7200, stop: 'x' }))[0].late, null);
});
test('nothing left to make needs nothing', () => assert.deepEqual([run(order({ left: 0 }))[0].to, run(order({ left: 0 }))[0].stopped], [null, false]));

// Plan 04's own test: 500 brackets through saw, CNC, deburr and inspection, beside another order for the same machines.
test('PC experiment: 500 brackets, nothing booked twice', () => {
  const steps = [{ station: 'saw', minutes: 0.5, setup: 15 }, { station: 'cnc', minutes: 3, setup: 45 }, { station: 'deburr', minutes: 1 }, { station: 'check', minutes: 0.2, whole: true }];
  const all = run([order({ left: 500, due: T('2027-01-08T14:00'), steps, material: [{ item: 'al', name: '6082 plate', need: 500, held: 200 }] }), order({ id: 'o2', name: 'Caps', left: 200, steps })],
    { coming: [{ item: 'al', qty: 300, on: '2027-01-05' }] });
  const by = new Map(); for (const o of all) for (const s of o.steps) by.set(s.station, [...(by.get(s.station) || []), s]);
  for (const [st, list] of by) { list.sort((a, b) => a.from - b.from); for (let i = 1; i < list.length; i++) assert.ok(list[i].from >= list[i - 1].to, `${st} booked twice`); }
  const [a] = all; for (let i = 1; i < a.steps.length; i++) assert.ok(a.steps[i].to >= a.steps[i - 1].to && a.steps[i].from >= a.steps[i - 1].from);
  assert.equal(a.slow, 'cnc', 'the step that takes longest is named'); assert.equal(a.late, false); assert.equal(a.sure, true);
});
test('a closure is checked before it is kept', () => {
  assert.deepEqual(cleanClosure({ asset: 'saw', from: '2027-01-05', to: '', why: 'Service' }), { asset: 'saw', from: '2027-01-05', to: '2027-01-05', why: 'Service' });
  assert.throws(() => cleanClosure({ from: '', why: 'Service' }), /first day/); assert.throws(() => cleanClosure({ from: '2027-01-05', to: '2027-01-04', why: 'Service' }), /last day/);
  assert.throws(() => cleanClosure({ from: '2027-01-05', to: '2028-03-04', why: 'Service' }), /year/); assert.throws(() => cleanClosure({ from: '2027-01-05', why: '' }), /why/);
  assert.equal(closed([{ asset: '', from: '2027-01-05', to: '2027-01-05', why: 'Holiday' }], 'saw', '2027-01-05').why, 'Holiday');
});
// What a machine asks for (eligible.mjs): only someone who has it counts there, and not known is not a yes.
const ASKS = [{ id: 'run.saw', station: 'saw', work: 'run', proof: false, permit: true, certs: [] }], MAY = (more = {}) => ({ person: 'a', work: 'run', station: 'saw', from: '2026-01-01', until: null, other: false, state: 'given', ...more });
test('a station that asks for a permission waits for someone who has one', () => {
  const at = crew => run(order(), { crew: { needs: ASKS, proofs: [], permits: [], ...crew } })[0], people = [{ ...TEAM[0], shifts: ['Day'] }];
  assert.deepEqual(at({}).stops, [{ what: 'people', station: 'saw', why: 'allowed' }]);
  const late = run(order(), { people, crew: { needs: ASKS, proofs: [], permits: [MAY({ from: '2027-01-06' })] } })[0]; assert.equal(iso(late.from), '2027-01-06T06:00'); assert.deepEqual(late.waits.map(w => [w.what, w.why, w.days]), [['people', 'allowed', 2]]);
  assert.equal(run(order(), { people, crew: { needs: ASKS, proofs: [], permits: [MAY()] } })[0].sure, true);
  assert.equal(at({ permits: [MAY()] }).stopped, true, 'which shifts they work is not written down, so they are not counted on');
});
test('nobody is listed at a station that asks for something: no date, not a best guess', () => assert.equal(run(order(), { people: [], crew: { needs: ASKS, proofs: [], permits: [] } })[0].to, null));
test('someone who works other shifts is not counted on', () => assert.deepEqual(run(order(), { people: [{ ...TEAM[0], shifts: ['Night'] }] })[0].stops, [{ what: 'people', station: 'saw', why: 'shift' }]));
test('who is allowed is not shown to this person: the date is the best case, and says so', () => {
  const [a] = run(order(), { crew: { needs: ASKS, unread: true } }); assert.equal(iso(a.to), '2027-01-04T07:00'); assert.equal(a.sure, false); assert.deepEqual(a.unknown, [{ what: 'allowed', station: 'saw' }]);
});
