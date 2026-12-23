import test from 'node:test';
import assert from 'node:assert/strict';
import { measured, robotMoney, siteMoney } from './money.mjs';
import { econTable, economics } from './economics.mjs';
import { LABOUR_EUR_PER_HOUR } from './costs.mjs';

const H = 3600, t0 = Date.parse('2026-12-01T00:00:00Z') / 1000;
// 100 hours, each switched on 60 min, running half of it, 500 Wh and 30 cycles.
const hours = Array.from({ length: 100 }, (_, k) => ({ periodFrom: new Date((t0 + k * H) * 1000).toISOString(),
  summary: { poweredMinutes: 60, productiveShare: 0.5, energyWh: 500, cycles: Array.from({ length: 30 }, () => [0, 1]) } }));

test('measured sums running hours, kWh and cycles inside the span only', () => {
  const m = measured(hours, t0, t0 + 10 * H);
  assert.equal(m.runHours, 5); assert.equal(m.kwh, 5); assert.equal(m.cycles, 300); assert.equal(m.coveredHours, 10);
  assert.equal(measured([{ periodFrom: hours[0].periodFrom, summary: { poweredMinutes: 60 } }], t0, t0 + H).kwh, null);
});

test('robotMoney: labour saved less energy and running costs, and payback from the rate', () => {
  const span = 100 * H;
  const r = robotMoney(hours, { from: t0, to: t0 + span, fig: { price: 50000, since: '2026-01-01', people: 1, runEurPerMonth: 0 },
    site: { labourEurPerHour: 30, eurPerKwh: 0.2 } });
  assert.equal(r.runHours, 50); assert.equal(r.labour, 1500); assert.equal(r.energy, 10); assert.equal(r.net, 1490);
  const perYear = 1490 * 365 * 86400 / span;
  assert.ok(Math.abs(r.perYear - perYear) < 1e-6);
  assert.ok(Math.abs(r.paybackYears - 50000 / perYear) < 1e-9);
  assert.ok(r.paidShare > 0 && r.paidShare <= 1);
  assert.equal(r.parts, 3000); assert.ok(Math.abs(r.runCostPerPart - 10 / 3000) < 1e-12);
  assert.deepEqual(r.missing, []);
});

test('robotMoney leaves out what it cannot work out, and says which figure is missing', () => {
  const r = robotMoney(hours, { from: t0, to: t0 + 10 * H, fig: {}, site: {} });
  assert.equal(r.labour, null); assert.equal(r.net, null); assert.equal(r.paybackYears, null); assert.equal(r.paidBackAt, null);
  assert.deepEqual(r.missing, ['people', 'labour rate', 'price', 'start date']);
});

test('a robot that costs more to run than it saves never pays back', () => {
  const r = robotMoney(hours, { from: t0, to: t0 + 10 * H, fig: { price: 1000, since: '2026-01-01', people: 1, runEurPerMonth: 100000 }, site: { labourEurPerHour: 1 } });
  assert.ok(r.net < 0); assert.equal(r.paybackYears, null);
});

test('siteMoney sums robots and works payback from the totals', () => {
  const s = siteMoney([{ price: 100, perYear: 50, net: 5, labour: 6 }, { price: 100, perYear: 50, net: 5, labour: 6 }]);
  assert.equal(s.price, 200); assert.equal(s.perYear, 100); assert.equal(s.paybackYears, 2); assert.equal(s.energy, null);
});

test('figures nobody entered come from the typical ones for that kind of robot, and are named', () => {
  const span = 100 * H, arm = econTable().arm, r = robotMoney(hours, { from: t0, to: t0 + span, kind: arm });
  assert.equal(r.labour, 50 * arm.people * LABOUR_EUR_PER_HOUR, 'half a paid hour for each running hour');
  assert.ok(Math.abs(r.price - arm.price * (1 + arm.installPct)) < 1e-6, 'the whole cell, fitting included');
  assert.ok(Math.abs(r.other - (arm.upkeepPerYear + arm.softwarePerYear) * span / (365 * 86400)) < 1e-6);
  assert.ok(Math.abs(r.energy - 50 * 0.28) < 1e-9);
  assert.ok(r.paybackYears > 0); assert.equal(r.paidShare, null, 'nobody can guess the day it went in'); assert.deepEqual(r.missing, ['start date']);
  assert.deepEqual(r.typical, ['what a robot costs', "the share of a person's work it does", 'an hour of labour', 'running costs', 'the price of electricity']);
});

test('a figure the factory entered is used in place of the typical one, a zero included', () => {
  const kind = econTable().arm, all = { from: t0, to: t0 + 100 * H, kind, fig: { price: 50000, since: '2026-01-01', people: 1, runEurPerMonth: 0 }, site: { labourEurPerHour: 30, eurPerKwh: 0.2 } };
  const r = robotMoney(hours, all); assert.deepEqual([r.labour, r.price, r.other, r.energy, r.typical], [1500, 50000, 0, 10, []]);
  const own = econTable({ arm: { people: 0.75, price: 40000 } }).arm, k = robotMoney(hours, { from: t0, to: t0 + 100 * H, kind: own });
  assert.equal(k.labour, 50 * 0.75 * LABOUR_EUR_PER_HOUR); assert.ok(!k.typical.includes('what a robot costs') && !k.typical.includes("the share of a person's work it does"), 'entered for the kind in Settings');
});

test('Money and Financials give the same yearly saving and payback for the same week', () => {
  const span = 100 * H, m = robotMoney(hours, { from: t0, to: t0 + span, kind: econTable().arm });
  const E = economics([{ id: 'A', kind: 'arm', sched: 6000, work: 3000, wh: 50000, done: 3000 }], { days: span / 86400 });
  assert.ok(Math.abs(m.perYear - E.cash) < 1, `${m.perYear} on Money, ${E.cash} on Financials`); assert.ok(Math.abs(m.paybackYears - E.payback) < 0.001);
});
