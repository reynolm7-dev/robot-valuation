import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellsOf, partOf, robotReadings, hottest, profitOf, barsOf, totalOf, dailyOf } from './cell.mjs';
import { costs, costTable } from './costs.mjs';
import { siteSettings, plannedAt } from './shifts.mjs';

const arm = (id, name, area, pic = 'arm-tend') => ({ id, kind: 'arm', name, area, pic }), mach = (id, name, area, pic) => ({ id, kind: 'machine', name, area, pic });

test('a robot goes with the machine in its own area whose name is most like its own', () => {
  const c = cellsOf([arm('a', 'Cell 1: tending', 'Hall'), arm('b', 'Cell 2: tending', 'Hall'), mach('m2', 'Cell 2: mill', 'Hall', 'mill'), mach('m1', 'Cell 1: lathe', 'Hall', 'lathe')]);
  assert.deepEqual(c.map(x => [x.key, x.machine?.id, x.scene]), [['a', 'm1', 'tend-lathe'], ['b', 'm2', 'tend-mill']]);
});
test('a machine in another area is a robot\'s only where the names agree, and one left over is a cell of its own', () => {
  const c = cellsOf([arm('a', 'Cell 3 robot', 'Line'), mach('m', 'Cell 3 lathe', 'Machines', 'lathe'), mach('x', 'Old mill', 'Machines', 'mill')]);
  assert.deepEqual(c.map(x => [x.key, x.machine?.id ?? null, x.scene]), [['a', 'm', 'tend-lathe'], ['x', 'x', 'mill']]);
  assert.equal(cellsOf([arm('a', 'Robot', 'Line'), mach('m', 'Lathe', 'Machines', 'lathe')])[0].machine, null, 'nothing says they belong together');
});
test('a welding robot takes a power source, a packing one takes no machine, and the mobile robots belong to no cell', () => {
  const c = cellsOf([arm('w', 'Weld 1', 'W', 'arm-weld'), mach('p', 'Power source', 'W', 'welder'), arm('k', 'Packer', 'K', 'arm-pack'), mach('b', 'Belt', 'K', 'belt'), { id: 'r', kind: 'amr', name: 'R1', area: 'K', pic: 'amr' }]);
  assert.deepEqual(c.map(x => [x.key, x.machine && x.robot ? x.machine.id : null, x.scene]), [['w', 'p', 'weld'], ['k', null, 'pack'], ['b', null, 'belt']]);
});

test('each check is about the part it was read on', () => {
  assert.equal(partOf({ check: 'Shoulder joint current' }), 'j1');
  assert.equal(partOf({ check: 'Joint temperature' }, { hot: 4 }), 'j4');
  assert.equal(partOf({ check: 'Grip time' }), 'grip'); assert.equal(partOf({ check: 'Vacuum at pick' }), 'grip');
  assert.equal(partOf({ check: 'Safety stops', cause: { sign: 'current', joint: 'Elbow' } }), 'j2');
  assert.equal(partOf({ check: 'Safety stops', cause: { sign: 'speed' } }), 'robot');
  assert.equal(partOf({ check: 'Cycle time' }, { at: 'mill' }), 'machine', 'a longer cycle shows at the machine');
  assert.equal(partOf({ check: 'Cycle time' }, { at: 'welder' }), 'robot');
  assert.equal(partOf({ check: 'Spindle load while cutting' }, { machine: 'mill' }), 'tool');
  assert.equal(partOf({ check: 'Alarms', detail: 'Most often: Tool life ended (6)' }, { machine: 'lathe' }), 'tool');
  assert.equal(partOf({ check: 'Alarms', detail: 'Most often: Door open (6)' }, { machine: 'lathe' }), 'machine');
  assert.equal(partOf({ check: 'Shielding gas flow' }, { machine: 'welder' }), 'welder');
});
test('readings are this week\'s against the first days, and a part nobody read has none', () => {
  const a = { base: { meanCurrent: [1, 2, null, null, null, null], grips: [0.2, 0.2], cycleSeconds: 40 }, now: { meanCurrent: [1, 3, null, null, null, null], maxTemperature: [30, 61, null, null, null, null], grips: [0.3, 0.3, 0.4], vacuum: [], cycleSeconds: 44 } }, r = robotReadings(a);
  assert.equal(r.j1.rise, 0.5); assert.equal(r.j1.hot, true); assert.equal(r.j0.hot, false); assert.equal(r.j3, undefined);
  assert.equal(r.grip.seconds, 0.3); assert.equal(r.grip.vacuum, null); assert.ok(Math.abs(r.cycle.rise - 0.1) < 1e-9); assert.equal(hottest(a), 1);
  assert.deepEqual(robotReadings({ now: null }), {}); assert.equal(hottest(null), null);
});

const H = 3600, cfg = siteSettings({ timezone: 'Europe/Dublin', shifts: [{ name: 'Early', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }, { name: 'Night', from: '22:00', to: '06:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
const end = Date.parse('2027-01-02T00:00:00Z') / 1000, hours = Array.from({ length: 50 * 24 }, (_, i) => { const t = end - (50 * 24 - i) * H, planned = plannedAt(t, cfg) ? 60 : 0; return { t, planned, work: planned ? 50 : 0, wh: planned ? 300 : 20, silent: i % 97 === 0 }; }).map(h => h.silent ? { ...h, work: 0, wh: null } : h);
const fig = costTable().arm, o = { labour: 32, eurPerKwh: 0.28, hoursPerYear: 4000 }, value = h => profitOf(h, fig, o);
test('the bars add up to the week\'s profit as Financials works it out', () => {
  const week = hours.filter(h => h.t >= end - 7 * 86400), sum = k => week.reduce((n, h) => n + (h[k] || 0), 0);
  const all = costs([{ id: 'a', kind: 'arm', sched: week.reduce((n, h) => n + (h.silent ? 0 : h.planned), 0), work: sum('work'), wh: sum('wh') }], { days: 7, labour: 32, eurPerKwh: 0.28, hoursPerWeek: 80 });
  const shifts = barsOf(hours, 'shift', { end, cfg, value }), weeks = barsOf(hours, 'week', { end, cfg, value });
  assert.ok(Math.abs(totalOf(hours, 'shift', { end, value }) - all.saving) < 1e-6);
  assert.ok(Math.abs(weeks.at(-1).value - all.saving) < 1e-6);
  const six = weeks.reduce((n, b) => n + b.value, 0); assert.ok(Math.abs(totalOf(hours, 'week', { end, value }) - six) < 1e-6);
  // Only the power used outside every shift is in the sum and in no bar.
  const idle = week.filter(h => !h.planned).reduce((n, h) => n + value(h), 0); assert.ok(Math.abs(shifts.reduce((n, b) => n + b.value, 0) - (all.saving - idle)) < 1);
});
test('a night shift is one bar, by the day it began; a day off keeps its place among the days', () => {
  const s = barsOf(hours, 'shift', { end, cfg, value }), nights = s.filter(b => b.shift === 'Night'); assert.ok(nights.length >= 5); assert.ok(nights.every(b => b.to - b.from <= 8 * H));
  assert.equal(new Set(s.map(b => b.key)).size, s.length);
  const d = barsOf(hours, 'day', { end, cfg, value }); assert.ok(d.length >= 28 && d.length <= 29); assert.ok(d.some(b => !b.due));
});
test('weeks end where the data does, and one the data began in says so', () => {
  const w = barsOf(hours, 'week', { end, cfg, value }); assert.equal(w.length, 6); assert.equal(w.at(-1).to, end); assert.ok(w.every(b => !b.part));
  const young = barsOf(hours.filter(h => h.t >= end - 10 * 86400), 'week', { end, cfg, value }); assert.equal(young.length, 2); assert.equal(young[0].part, true);
  assert.deepEqual(barsOf([], 'week', { end, cfg, value }), []);
});
test('a day\'s point is the middle of its hours, and a day with none has none', () => {
  const h = (d, v) => ({ periodFrom: d, summary: v == null ? null : { v } });
  assert.deepEqual(dailyOf([h('2026-12-30T08:00:00Z', 1), h('2026-12-30T09:00:00Z', 9), h('2026-12-30T10:00:00Z', 2), h('2026-12-31T08:00:00Z', null), h('2027-01-01T08:00:00Z', 4)], s => s.v, cfg).map(p => [p.day, p.v]), [['2026-12-30', 2], ['2027-01-01', 4]]);
});
