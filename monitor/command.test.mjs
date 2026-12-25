import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { fleetRows, fleetSummary, lineOutput, taskLog } from './fleetview.mjs';
import { costs, costTable, TYPICAL } from './costs.mjs';
import { insights, answer, QUESTIONS, matchQuestion } from './intel.mjs';
import { suggestionsFrom } from './work.mjs';
import { textFor } from './steps.mjs';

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
  assert.equal(ins.find(i => i.kind === 'maintenance').issue, 'H-014:Joint temperature', 'the finding it is about');
  assert.equal(ins.find(i => i.kind === 'opportunity').sev, 'attn');
  for (const q of QUESTIONS) { const a = answer(q.id, ctx); assert.ok(a?.text?.length > 20, q.id); }
  assert.match(answer('maintenance', ctx).text, /H-014/);
  assert.equal(matchQuestion('why did production drop today'), 'output');
  assert.equal(matchQuestion('which robot needs a service'), 'maintenance');
});

test('an order that will be late is a job to approve: when it would finish, and the hours that would save the date', () => {
  const day = 86400, T = Date.parse('2026-12-22T18:00:00Z') / 1000, order = (id, name, more) => ({ id, name, left: 400, due: T + 5 * day, end: T + 6 * day, late: true, extra: 6, ...more });
  const ins = orders => insights({ rows: [], orders: { rows: orders, now: T }, tz: 'Europe/Dublin' }), [one, ...rest] = ins([order('j3', 'Bearing caps'), order('j4', 'Flanges', { late: false, extra: 0 })]);
  assert.equal(rest.length, 0); assert.equal(one.kind, 'order'); assert.equal(one.title, 'Bearing caps will be late at this pace'); assert.equal(one.href, '#/job/j3'); assert.equal(one.sev, 'crit', 'it is due within a week');
  assert.equal(ins([order('j9', 'Lids', { due: T + 12 * day, end: T + 13 * day })])[0].sev, 'warn'); assert.deepEqual(insights({ rows: [], orders: { rows: [order('q', 'Q', { late: null, beyond: true, end: null, due: T + 300 * day })], now: T } }), []);
  const held = ins([order('h', 'Held', { from: T + day, due: T + 0.5 * day, end: T + 3 * day, extra: 0 })])[0];
  assert.equal(held.action, 'It can\'t start before its due date, so agree a new date.'); assert.equal(held.title, 'Held will be late', 'its pace is not the cause');
  assert.equal(one.detail, 'It would finish on Mon 28 Dec and is due on Sun 27 Dec.'); assert.equal(one.action, 'Plan about 6 more running hours before Sun 27 Dec, or agree a new date.');
  assert.equal(ins([order('j3', 'Caps', { due: T + 9 * day, end: T + 10 * day, extra: 1 })])[0].action, 'Plan about 1 more running hour before Thu 31 Dec, or agree a new date.');
  // A stopped line has no finish to give, an order past its date can only be agreed again, and each order is its own job.
  const [stopped, past] = ins([order('a', 'A', { end: null, extra: 0 }), order('b', 'B', { due: T - day, end: T + day, extra: 9 })]);
  assert.match(stopped.detail, /^Nothing is being made, and it is due on /); assert.match(stopped.action, /^Find what stops the line, or agree a new date\.$/);
  assert.equal(past.action, 'Agree a new date: it was due on Mon 21 Dec.'); assert.equal(ins(['a', 'b', 'c', 'd'].map(x => order(x, x))).length, 3, 'three at most');
  assert.notEqual(suggestionsFrom([stopped])[0].key, suggestionsFrom([past])[0].key); assert.doesNotMatch(answer('more', { rows: [], orders: { rows: [order('a', 'A')] }, tz: 'UTC' }).text + JSON.stringify(answer('more', { rows: [], orders: { rows: [order('a', 'A')] }, tz: 'UTC' }).points || []), /late at this pace/);
});

test('a suggested job gives the same next step as the finding it comes from', () => {
  const row = (check, more) => ({ id: 'R3', name: 'Cell 3: deburr and pack', kind: 'arm', href: '#/robot/R3', done: 900, findings: [{ level: 'act', check, detail: '4 protective stops.', ...more }] }), cause = { sign: 'current', joint: 'Elbow' };
  const act = (check, more) => insights({ rows: [row(check, more)] })[0].action;
  assert.equal(act('Safety stops', { cause }), textFor('Safety stops', { cause }).next); assert.match(act('Safety stops', { cause }), /^Look at what the elbow meets just before it stops/);
  for (const c of ['Safety stops', 'Joint temperature', 'Battery health', 'Shoulder joint current', 'Vacuum at pick', 'Cycle time']) assert.equal(act(c), textFor(c).next, c);
});

test('a machine that needs someone now is a suggested job too, with the step its own reading names', () => {
  const M = (id, level, check, detail) => ({ id: `m:${id}`, name: `Weld cell 2: ${id}`, kind: 'machine', href: `#/machine/${id}`, findings: [{ level, check, detail }] });
  const machines = [M('power source', 'act', 'Shielding gas flow', '11.7 l/min against 15.0 l/min at baseline (−22%). Low gas gives porous welds. Check the bottle, the regulator and the hose.'), M('table', 'watch', 'Alarms', '6 this week')];
  const out = insights({ rows: [], machines, period: 'in the last 7 days' });
  assert.equal(out.length, 1, 'Watch alone does not make a job');
  assert.equal(out[0].title, 'Weld cell 2: power source: shielding gas flow'); assert.equal(out[0].kind, 'maintenance'); assert.equal(out[0].href, '#/machine/power source');
  assert.match(out[0].action, /Check the bottle, the regulator and the hose\./); assert.doesNotMatch(out[0].impact.text, /robot|cycles/);
});

test('spare time: one robot is not sent to a busiest station, and a robot in its first week is not judged', () => {
  const now = Date.parse('2026-12-22T19:00:00Z') / 1000, r = (id, o = {}) => ({ id, name: id, kind: 'arm', href: `#/${id}`, sched: 4000, work: 2800, idle: 1200, level: 'ok', findings: [], since: now - 21 * 86400, ...o });
  const spare = rows => insights({ rows, lines: [], now, tz: 'UTC' }).find(x => x.kind === 'opportunity');
  const one = spare([r('Cell 3')]);
  assert.equal(one.detail, 'Idle 30% (20.0 h) of the time it was scheduled.');
  assert.equal(one.action, 'Give it a second job in the hours it waits, or a longer run of this one.');
  assert.match(spare([r('Cell 3'), r('Cell 4', { idle: 100 })]).action, /^Give it work from the busiest station, or a second job in the hours it waits\.$/);
  assert.equal(spare([r('Cell 3', { since: now - 2 * 86400 })]), undefined);
  assert.equal(spare([r('Cell 3', { since: now - 2 * 86400 }), r('Cell 4')]).title, 'Cell 4 has spare time');
});
