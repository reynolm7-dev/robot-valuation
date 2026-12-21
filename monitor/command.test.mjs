import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { fleetRows, fleetSummary, lineOutput, taskLog } from './fleetview.mjs';
import { costs, costTable, TYPICAL } from './costs.mjs';
import { insights, answer, QUESTIONS, matchQuestion } from './intel.mjs';

const d = demoSite({ factory: 'mixed', now: Date.parse('2026-12-11T22:00:00Z') / 1000 });
const end = Math.max(...d.fleet.hours.map(x => x.from)) + 3600, week = { from: end - 7 * 86400, to: end }, two = { from: end - 2 * 86400, to: end };
const rows = fleetRows(d.fleet, week);

test('the mixed demo has arms, humanoids and mobile robots', () => {
  assert.equal(d.hours.length > 0, true);
  assert.deepEqual([...new Set(rows.map(r => r.kind))].sort(), ['amr', 'humanoid']);
  assert.equal(rows.length, 8);
  for (const r of rows) assert.ok(r.utilisation > 0.5 && r.utilisation < 1 && r.simulated, r.id);
});

test('fleetSummary counts by kind and puts Act now alerts first', () => {
  const s = fleetSummary(rows);
  assert.equal(s.total, 8);
  assert.deepEqual(s.kinds.map(k => [k.kind, k.n]), [['humanoid', 5], ['amr', 3]]);
  assert.equal(s.alerts[0].level, 'act');
  assert.ok(s.active < s.total, 'robots with Act now findings are not counted as active');
  assert.ok(s.availability > 0.95 && s.utilisation > 0.6);
});

test('Assembly 2 falls short of its target in the last two days; Assembly 1 does not', () => {
  const L = lineOutput(d.fleet, d.settings.lines, two);
  const a1 = L.find(x => x.id === 'Assembly 1'), a2 = L.find(x => x.id === 'Assembly 2');
  assert.ok(a2.share < 0.95, `Assembly 2 at ${a2.share}`);
  assert.ok(a1.share > a2.share);
});

test('taskLog finds AMR-008 failing to dock again and again', () => {
  const t = taskLog(d.fleet, two);
  assert.equal(t.reasons[0][0], 'Docking failed');
  assert.equal(t.repeated[0].id, 'AMR-008');
});

test('costs: typical figures, own figures replace them, payback is positive', () => {
  const c = costs(rows, { days: 7 });
  assert.ok(c.cost > 0 && c.perTask > 0 && c.perTask < 5, `€${c.perTask} a task`);
  assert.ok(c.paybackYears > 0.5 && c.paybackYears < 10, `${c.paybackYears} years`);
  assert.equal(costTable({ humanoid: { price: 90000 } }).humanoid.price, 90000);
  assert.equal(costTable({}).humanoid.price, TYPICAL.humanoid.price);
});

test('intelligence: the line, the hot knee and the spare time, and an answer to every question', () => {
  const r2 = fleetRows(d.fleet, two);
  const ctx = { rows: r2, lines: lineOutput(d.fleet, d.settings.lines, two), tasks: taskLog(d.fleet, two), cost: costs(r2, { days: 2 }), period: 'in the last two days' };
  const ins = insights(ctx);
  assert.equal(ins[0].kind, 'priority'); assert.match(ins[0].title, /Assembly 2/); assert.match(ins[0].detail, /AMR-008/);
  assert.ok(ins.some(i => i.kind === 'maintenance' && /H-014/.test(i.title)));
  assert.ok(ins.some(i => i.kind === 'opportunity' && /H-021/.test(i.title)));
  // Each finding names the robot it opens on the floor, and its mark.
  assert.equal(ins.find(i => i.kind === 'maintenance').at, 'H-014'); assert.equal(ins[0].at, 'AMR-008');
  assert.equal(ins.find(i => i.kind === 'opportunity').sev, 'attn');
  for (const q of QUESTIONS) { const a = answer(q.id, ctx); assert.ok(a?.text?.length > 20, q.id); }
  assert.match(answer('maintenance', ctx).text, /H-014/);
  assert.equal(matchQuestion('why did production drop today'), 'output');
  assert.equal(matchQuestion('which robot needs a service'), 'maintenance');
});
