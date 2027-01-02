import test from 'node:test';
import assert from 'node:assert/strict';
import { fiveFigures, plannedOf, committedOf, lostAt, lesson, judge, monthSpent } from './jobmoney.mjs';
import { costOrders } from './profit.mjs';
import { stillToCome } from './stock.mjs';

// The plan's own first test, on made-up figures: one job of 100 aluminium brackets, quoted, budgeted, planned, bought for, made and invoiced. Every sum is done by hand below.
const HOUR = 3600, T0 = Date.UTC(2026, 11, 7, 8) / 1000, day = '2026-12-07';
const hours = Array.from({ length: 10 }, (_, k) => ({ periodFrom: new Date((T0 + k * HOUR) * 1000).toISOString(), robot: { serial: 'r1' }, summary: { productiveShare: 1, poweredMinutes: 60, cycles: Array.from({ length: 10 }, (_, c) => T0 + k * HOUR + c * 360) } }));
const job = { id: 'a', name: 'Bracket', part: 'p', qty: 100, robot: 'r1', quote: { id: 'q', number: 1, version: 2 } };
const part = { id: 'p', name: 'Bracket', material: [{ item: 'bar', qty: 0.5 }], route: [{ station: 'r1', minutes: 6 }] }, items = [{ id: 'bar', name: 'Bar', unit: 'm', cost: 4 }];
const L = (kind, cents) => ({ kind, what: '', cents, source: 's', basis: 'estimated', date: day, drawing: 'D1' });
const quote = { each: 1200, qty: 100, drawing: 'D1', lines: [L('material', 19000), L('machine', 30000), L('labour', 25000), L('outside', 6000), L('overhead', 10000)] };
const month = { id: 'm', month: '2026-12', wages: 16000, rent: 3200, outside: 800, other: 0 };
const step = more => ({ id: 'w', job: 'a', step: 1, n: 3, began: T0, state: 'done', good: 98, scrap: 2, rework: 0, mended: 3, hours: null, by: 'Ann', at: T0, ...more });
const ctx = more => ({ robots: [{ serial: 'r1', name: 'Cell', hours, cfg: { shifts: [{ name: 'Day', from: '08:00', to: '18:00' }], timezone: 'UTC' } }], rates: { r1: { perHour: 30 } }, parts: [part], items, moves: [], months: [month], cellHoursAMonth: 160, quotes: [{ id: 'q', versions: [{ version: 2, body: quote }] }], work: [], labour: { perHour: 28, typical: false }, bills: [], ...more });
const costed = more => costOrders([{ job, made: 100, status: 'done', from: T0, to: T0 + 10 * HOUR }], ctx(more))[0];
const line = (o, k) => o.lines.find(l => l.key === k)?.eur;
const bill = { id: 'b', way: 'in', number: 'X1', party: 'Plater', job: 'a', purchase: null, kind: 'outside', date: day, net: 6500, vat: 0, cur: 'EUR' };

test('with no hours typed, wages stay in the shared costs and labour has no actual, as before', () => {
  const o = costed();
  assert.equal(line(o, 'robot:r1'), 300); assert.equal(line(o, 'material'), 200);
  assert.equal(line(o, 'factory'), 1250, '10 h of (16,000 + 3,200 + 800) over 160 h');
  assert.equal(line(o, 'labour'), undefined);
});
test('hours typed at its steps are its labour, and wages leave its share of the month: never both', () => {
  const o = costed({ work: [step({ hours: 8 })] });
  assert.equal(line(o, 'labour'), 224, '8 h at 28'); assert.equal(line(o, 'factory'), 250, '10 h of (3,200 + 800) over 160 h');
  assert.equal(o.lines.find(l => l.key === 'factory').label, 'Rent and other factory costs');
  const part_ = costed({ work: [step({ hours: 8 }), step({ id: 'v', step: 2, hours: null })] });
  assert.ok(part_.missing.includes('Labour: no hours typed at step 2')); assert.equal(line(part_, 'factory'), 250);
  assert.ok(!costed({ work: [step({ hours: null })] }).missing.some(m => /^Labour/.test(m)), 'nobody types hours here');
  assert.equal(line(costed({ work: [step({ n: 2, hours: 5 }), step({ n: 3, hours: 8 })] }), 'labour'), 224, 'hours are so far, never added up');
});
test('outside work invoiced for the job is its own cost, and leaves its share of the month', () => {
  const o = costed({ work: [step({ hours: 8 })], bills: [bill, { ...bill, id: 'c', job: 'z' }, { ...bill, id: 'd', purchase: 'p1', kind: null }] });
  assert.equal(line(o, 'bill:outside'), 65); assert.equal(line(o, 'factory'), 200, '10 h of 3,200 over 160 h');
  assert.equal(o.cost, 300 + 200 + 224 + 65 + 200);
});
test('planned: the released plan\'s minutes and the recipe, at the factory\'s own rates', () => {
  const lines = plannedOf({ order: { qty: 100, steps: [{ station: 'r1', minutes: 6 }] }, part, items, rates: { r1: { perHour: 30 } }, names: { r1: 'Cell' }, month: { name: 'December', labour: 25, overhead: 20 }, date: day });
  const at = k => lines.filter(l => l.kind === k).map(l => l.cents);
  assert.deepEqual([at('material'), at('machine'), at('labour'), at('overhead')], [[20000], [30000], [25000], [20000]]);
  assert.match(lines.find(l => l.kind === 'machine').source, /released plan/);
  assert.equal(plannedOf({ order: { qty: 100, steps: [{ station: 'r1', minutes: null }] }, part, items, rates: {}, names: {}, month: null, date: day }).find(l => l.kind === 'machine').cents, null);
});
test('committed: what was ordered for the job and has not come, falling as it comes', () => {
  const p = { id: 'p1', item: 'bar', job: 'a', state: 'ordered', qty: 50, cost: 4, delivery: 10, received: 0 }, c = (...x) => committedOf('a', x).eur;
  assert.equal(c(p), 210); assert.equal(c({ ...p, received: 25 }), 105); assert.equal(stillToCome({ ...p, received: 50 }), 0); assert.equal(c({ ...p, received: 50 }), 0);
  assert.equal(c({ ...p, state: 'draft' }), 0); assert.equal(c({ ...p, job: 'b' }), 0);
  assert.equal(c({ ...p, cost: null }), null, 'no price: not known, and not 0');
  assert.equal(committedOf('a', null).eur, null);
  assert.equal(committedOf('a', [{ ...p, job: null }], ['bar']).loose, 1, 'an open order for its material that names no job');
});
test('the five figures side by side, each sum by hand, never added together', () => {
  const o = costed({ work: [step({ hours: 8 })], bills: [bill] });
  const planned = plannedOf({ order: { qty: 100, steps: [{ station: 'r1', minutes: 6 }] }, part, items, rates: { r1: { perHour: 30 } }, names: { r1: 'Cell' }, month: { name: 'December', labour: 25, overhead: 20 }, date: day });
  const budget = [{ kind: 'material', cents: 19500 }, { kind: 'labour', cents: 21000 }, { kind: 'machine', cents: 30000 }];
  const f = fiveFigures({ quote, budget, planned, committed: { eur: 105 }, cost: o, price: 1200, over: true }), row = k => { const r = f.rows.find(x => x.kind === k); return [r.quoted, r.budget, r.planned, r.committed, r.actual]; };
  assert.deepEqual(row('material'), [190, 195, 200, 105, 200]);
  assert.deepEqual(row('machine'), [300, 300, 300, null, 300]);
  assert.deepEqual(row('labour'), [250, 210, 250, null, 224]);
  assert.deepEqual(row('outside'), [60, null, null, null, 65]);
  assert.deepEqual(row('overhead'), [100, null, 200, null, 200]);
  assert.deepEqual(f.totals, { quoted: 900, budget: 705, planned: null, committed: 105, actual: 989, known: 989 }, 'planned says nothing of outside work, so it has no whole');
  assert.equal(f.left, 211); assert.deepEqual(f.over.map(x => [x.kind, x.by]), [['material', 500], ['labour', 1400], ['outside', 6500], ['overhead', 20000], [null, 28400]]);
});
test('with nothing kept, nothing is 0', () => {
  const f = fiveFigures({ quote: null, budget: null, planned: null, committed: { eur: null }, cost: null, price: null, over: false });
  assert.deepEqual(f.totals, { quoted: null, budget: null, planned: null, committed: null, actual: null, known: null }); assert.deepEqual(f.over, []);
  assert.ok(f.rows.every(r => [r.quoted, r.budget, r.planned, r.committed, r.actual].every(v => v === null)));
});
test('scrap and rework have a line of their own', () => {
  assert.deepEqual(lostAt('a', [step({})], part, items), { scrap: 2, waiting: 0, mended: 3, eur: 4 });
  assert.equal(lostAt('a', [step({})], part, [{ id: 'bar', name: 'Bar' }]).eur, null);
  assert.equal(lostAt('a', null, part, items), null); assert.equal(lostAt('a', [], part, items), null);
});
test('after the job: the largest difference from the quote, and only once it is made', () => {
  const f = fiveFigures({ quote, budget: null, planned: null, committed: { eur: 0 }, cost: costed({ work: [step({ hours: 8 })], bills: [bill] }), price: 1200, over: true });
  assert.deepEqual([lesson(f.rows, true).kind, lesson(f.rows, true).diff], ['overhead', 100]); assert.equal(lesson(f.rows, false), null);
});

test('with no hours typed, wages are in the overhead: labour and overhead are judged as one', () => {
  const lines = [{ kind: 'labour', cents: 30000 }, { kind: 'overhead', cents: 20000 }], rows = (labour, overhead) => [{ kind: 'labour', actual: labour, quoted: 300 }, { kind: 'overhead', actual: overhead, quoted: 200, diff: overhead - 200 }];
  assert.deepEqual(judge(lines, rows(null, 450)), [], '450 of wages and rent is within 300 and 200');
  assert.deepEqual(judge(lines, rows(null, 550)).map(o => [o.kind, o.by]), [['overhead', 5000], [null, 5000]]);
  assert.deepEqual(judge(lines, rows(100, 250)).map(o => o.kind), ['overhead'], 'once hours are typed each stands by itself');
  assert.deepEqual(lesson(rows(null, 450), true), { kind: 'overhead', label: 'Labour and overhead', quoted: 500, actual: 450, diff: -50 }, 'and the next quote is told of the two as one');
  assert.equal(lesson(rows(null, 500), true), null);
});
test('what a month has cost by kind: what was not entered is not known, never 0', () => {
  assert.deepEqual(monthSpent({ month: '2027-01', wages: 100, rent: 0, materials: '', outside: 5 }), { wages: 100, rent: 0, materials: null, outside: 5, other: null });
  assert.equal(monthSpent(null), null);
});

test('a cost known only in part counts for what is known: the rows come to the cost Profit has', () => {
  const cost = { cost: 1000, lines: [{ key: 'material', eur: 600 }, { key: 'robot:R1', eur: 300 }, { key: 'factory', eur: 100 }], missing: ["Machine time on a conveyor: machine costs aren't entered"] }, R = fiveFigures({ quote: null, budget: [{ kind: 'machine', cents: 20000 }, { kind: 'material', cents: 100000 }, { kind: 'overhead', cents: 90000 }], planned: null, committed: { eur: 0 }, cost, price: null, over: false });
  const machine = R.rows.find(r => r.kind === 'machine'); assert.deepEqual([machine.actual, machine.known], [null, 300]);
  assert.equal(R.rows.reduce((n, r) => n + (r.actual ?? r.known ?? 0), 0), 1000); assert.equal(R.totals.known, 1000);
  assert.deepEqual(R.over, [{ kind: 'machine', budget: 20000, spent: 30000, by: 10000 }], 'the known part alone is over');
});
