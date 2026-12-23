import test from 'node:test';
import assert from 'node:assert/strict';
import { economics, weakest, scenario, sensitivity, econTable } from './economics.mjs';
import { costs, shareNote, TYPICAL } from './costs.mjs';

// A week: 80 planned hours, `work` running minutes.
const row = (id, kind, work, o = {}) => ({ id, name: id, kind, sched: 4800, work, idle: 4800 - work, fault: 0, done: work, failed: 0, wh: work * 10, home: 'L1', availability: work / 4800, ...o });

test('one arm: capital, depreciation, labour, return, payback and cost per unit follow the spec', () => {
  const E = economics([row('A', 'arm', 3600)], { days: 7 });
  const x = E.per[0], year = 365 / 7, c = econTable().arm;
  assert.equal(Math.round(x.capital), Math.round(c.price * 1.15));
  assert.equal(Math.round(x.dep), Math.round((c.price * 1.15 - c.price * 0.2) / c.lifeYears));
  assert.equal(Math.round(x.labour), Math.round(60 * year * 32 * c.people));
  assert.ok(Math.abs(x.ret - (x.labour - x.cost)) < 1e-6);
  assert.ok(Math.abs(x.payback - x.capital / x.cash) < 1e-9);
  assert.ok(Math.abs(x.perUnit - x.cost / (3600 * year)) < 1e-9);
  assert.equal(x.fin, 0);
  assert.ok(economics([row('A', 'arm', 3600)], { days: 7, financeRate: 0.06 }).per[0].fin > 0);
});

test('lost output is priced only at the bottleneck of a line that missed its target', () => {
  const rows = [row('A', 'arm', 3000), row('B', 'arm', 4000)];
  const missed = economics(rows, { days: 7, marginPerPart: 2, lines: [{ id: 'L1', done: 100, target: 1000 }] });
  const A = missed.per.find(x => x.row.id === 'A'), B = missed.per.find(x => x.row.id === 'B');
  assert.equal(B.bottleneck, true);
  assert.equal(A.lostEur, 0);
  assert.match(A.lostNote, /Not the bottleneck/);
  assert.equal(Math.round(B.lostEur), Math.round(Math.min(800, 900) * 2));
  const met = economics(rows, { days: 7, marginPerPart: 2, lines: [{ id: 'L1', done: 1000, target: 1000 }] });
  assert.match(met.per[0].lostNote, /Recovered/);
  const noMargin = economics(rows, { days: 7, lines: [{ id: 'L1', done: 100, target: 1000 }] });
  assert.equal(noMargin.per[0].lostEur, null);
  assert.equal(economics(rows, { days: 7, eurPerStoppedHour: 60 }).per[0].lostEur, 1800 / 60 * 60);
});

test('lost time adds up in minutes across the site, for places where units would count one part twice', () => {
  assert.equal(economics([row('A', 'arm', 3000), row('B', 'amr', 4000, { fault: 200, idle: 300 })], { days: 7 }).lostMin, 1800 + 500);
});

test('the weakest assets come with the drivers that put them there', () => {
  const rows = [row('A', 'amr', 4000), row('B', 'amr', 3900), row('C', 'amr', 2000, { fault: 900, idle: 1900 })];
  const w = weakest(economics(rows, { days: 7 }), 2);
  assert.equal(w[0].x.row.id, 'C');
  assert.match(w[0].text, /lost 46.7 h to faults and waiting against 15.0 h/);
});

test('scenarios: more utilisation pays back sooner; adding a robot costs its capital', () => {
  const rows = [row('A', 'arm', 3000), row('B', 'arm', 3200)];
  const up = scenario(rows, 'util', 10, { days: 7 });
  assert.ok(up.after.payback < up.before.payback);
  assert.equal(up.invest, 0);
  const add = scenario(rows, 'add', 'arm', { days: 7 });
  assert.equal(Math.round(add.invest), Math.round(econTable().arm.price * 1.15));
  assert.equal(scenario(rows, 'add', 'humanoid', { days: 7 }).ok, false);
  const s = sensitivity(rows, { days: 7 });
  assert.equal(s.rows.length, 4);
  assert.ok(s.rows[0].swing >= s.rows[3].swing);
});

test('lost output has no site total while a short line has no price, and says so', () => {
  const rows = [row('A', 'arm', 3000), row('B', 'arm', 4000, { home: 'L2' })], lines = [{ id: 'L1', done: 100, target: 1000 }, { id: 'L2', done: 1000, target: 1000 }];
  const E = economics(rows, { days: 7, lines });
  assert.equal(E.per.find(x => x.row.id === 'A').unpriced, true);
  assert.equal(E.per.find(x => x.row.id === 'B').lostEur, 0, 'the line that met its target lost no sales');
  assert.equal(E.unpriced, true);
  assert.equal(E.lostEur, null, 'not €0: one line was short and nothing says what a part is worth');
  const priced = economics(rows, { days: 7, lines, marginPerPart: 2 });
  assert.equal(priced.unpriced, false); assert.ok(priced.lostEur > 0);
});

const NOW = 100 * 86400, days = n => NOW - n * 86400;

test('a robot without a full week of hours has no yearly figures, and its lost time still counts', () => {
  const a = row('A', 'arm', 4000, { since: days(20) }), b = row('B', 'arm', 700, { sched: 900, idle: 200, since: days(1.25) });
  const both = economics([a, b], { days: 7, now: NOW }), one = economics([a], { days: 7, now: NOW });
  assert.deepEqual(both.per.map(x => x.row.id), ['A']);
  assert.deepEqual(both.young.map(r => r.id), ['B']);
  for (const k of ['cost', 'labour', 'ret', 'capital', 'units', 'perUnit']) assert.equal(both[k], one[k], k);
  assert.equal(both.lostMin, one.lostMin + 200);
  assert.deepEqual(both.lost.map(x => [x.row.id, x.lostMin]), [['A', 800], ['B', 200]]);
});

test('a week is full to within an hour, and a robot whose start isn\'t known counts as one that has been there', () => {
  const E = economics([row('A', 'arm', 4000, { since: days(7) + 3000 }), row('B', 'arm', 4000)], { days: 7, now: NOW });
  assert.equal(E.per.length, 2);
  assert.deepEqual(E.young, []);
});

test('a site in its first week has nothing to project', () => {
  const rows = [row('A', 'arm', 700, { since: days(1) })];
  assert.equal(scenario(rows, 'util', 10, { days: 7, now: NOW }).ok, false);
  assert.equal(economics(rows, { days: 7, now: NOW }).perUnit, null);
});

test("a robot's own figures win over the typical ones for its kind: price, people and running costs", () => {
  const row = { id: 'A', kind: 'arm', sched: 4800, work: 3600, done: 3600, wh: 30000 }, figs = { A: { price: 58000, people: 0.25, runEurPerMonth: 150 } };
  const typical = economics([row], { days: 7 }).per[0], own = economics([row], { days: 7, figs }).per[0];
  assert.equal(Math.round(own.capital), 58000);                        // the price entered is for the whole cell, fitting included
  assert.equal(Math.round(own.run - own.energy), 1800);
  assert.ok(Math.abs(own.labour - typical.labour / 2) < 1e-6);         // a quarter of a person against half
  assert.deepEqual(economics([row], { days: 7, figs: { A: {} } }).per[0].labour, typical.labour);
  // The price and the running costs still move the payback when they are the factory's own.
  const S = sensitivity([row], { days: 7, figs }).rows;
  for (const k of ['Robot price', 'Upkeep']) assert.ok(S.find(x => x.label === k).swing > 0, k);
});

test('until a factory says otherwise, a running robot stands in for half a person, never a whole one', () => {
  for (const [kind, v] of Object.entries(TYPICAL)) assert.equal(v.people, 0.5, kind);
  const row = { id: 'A', kind: 'arm', sched: 4800, work: 3600, done: 3600, wh: 0 };
  assert.equal(costs([row], { days: 7 }).labourH, 30);
  const own = costs([row], { days: 7, labour: 30, figs: { A: { people: 1, price: 58000 } } });
  assert.deepEqual([own.labourH, own.labourEur, own.invested], [60, 1800, 58000]);
});

test('where the cost goes adds up to the cost, whichever figures a robot uses', () => {
  const rows = [{ id: 'A', kind: 'arm', sched: 4800, work: 3600, done: 3600, wh: 30000 }, { id: 'B', kind: 'arm', sched: 4800, work: 3000, done: 2000, wh: 20000 }];
  for (const o of [{}, { figs: { A: { price: 58000, runEurPerMonth: 150 } } }, { hoursPerWeek: 120 }]) {
    const c = costs(rows, { days: 7, ...o }), s = c.split;
    assert.ok(Math.abs(s.owning + s.upkeep + s.software + s.energy - c.cost) < 1e-6, JSON.stringify(o));
    assert.equal(s.energy, c.energy);
  }
  const own = costs([rows[0]], { days: 7, figs: { A: { price: 58000, runEurPerMonth: 150 } } }).split;
  assert.equal(own.software, 0);                                       // a factory's own running costs already hold it
  assert.ok(own.upkeep > 0);
});

test('each robot says which of its figures are typical ones, and the page says what an hour counts as', () => {
  const rows = ['A', 'B'].map(id => ({ id, name: id, kind: 'arm', sched: 4800, work: 3600, done: 3600, wh: 0 }));
  const of = (o, id) => costs(rows, { days: 7, ...o }).per.find(x => x.row.id === id).typical;
  assert.deepEqual(of({}, 'A'), { price: true, people: true, run: true });
  assert.deepEqual(of({ figs: { A: { price: 58000, people: 1 } } }, 'A'), { price: false, people: false, run: true });
  assert.deepEqual(of({ figs: { A: { price: 58000, people: 1 } } }, 'B'), { price: true, people: true, run: true });
  assert.deepEqual(of({ own: { arm: { people: 1 } } }, 'B'), { price: true, people: false, run: true });      // entered for the kind, in Settings
  assert.deepEqual(economics(rows, { days: 7, figs: { A: { price: 58000 } } }).per.map(x => x.typical), [{ price: false, people: true, run: true }, { price: true, people: true, run: true }]);
  const note = o => shareNote(costs(rows, { days: 7, ...o }).per);
  assert.equal(note({}), "An hour a robot runs counts as half an hour of a person's work, until you enter your own figure on Money.");
  assert.equal(note({ figs: { A: { people: 1 } } }), "Where you haven't entered your own figure on Money, an hour a robot runs counts as half an hour of a person's work.");
  assert.equal(note({ own: { arm: { people: 0.25 } } }), '');
});
