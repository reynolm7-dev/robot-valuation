import test from 'node:test';
import assert from 'node:assert/strict';
import { economics, weakest, scenario, sensitivity, econTable } from './economics.mjs';

// A week: 80 planned hours, `work` running minutes.
const row = (id, kind, work, o = {}) => ({ id, name: id, kind, sched: 4800, work, idle: 4800 - work, fault: 0, done: work, failed: 0, wh: work * 10, home: 'L1', availability: work / 4800, ...o });

test('one arm: capital, depreciation, labour, return, payback and cost per unit follow the spec', () => {
  const E = economics([row('A', 'arm', 3600)], { days: 7 });
  const x = E.per[0], year = 365 / 7, c = econTable().arm;
  assert.equal(Math.round(x.capital), Math.round(c.price * 1.15));
  assert.equal(Math.round(x.dep), Math.round((c.price * 1.15 - c.price * 0.2) / c.lifeYears));
  assert.equal(Math.round(x.labour), Math.round(60 * year * 32));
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
