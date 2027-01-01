import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean, stage, sums, lacks, save, move, accept, agreedPrice, draftLines, stateOf, attention } from './quote.mjs';
import * as D from './drawing.mjs';
const date = '2026-12-31', L = (kind, cents, more = {}) => ({ kind, what: kind, cents, basis: 'estimated', source: 'Typed', date, drawing: 'BR-12 rev C', ...more });
const full = { customer: 'Acme', name: 'Bracket', qty: 200, drawing: 'BR-12 rev C', delivery: '2027-02-01', valid: '2027-01-20', each: 450, lines: [L('material', 30000), L('machine', 20000), L('labour', 10000)] };
const who = { by: 'Ann', at: 100, today: '2027-01-02' };

test('CDD-5: a hundred lines add up to the same cent in any order', () => {
  let seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  const lines = Array.from({ length: 100 }, (_, i) => L(['material', 'machine', 'labour'][i % 3], Math.floor(rnd() * 1e6) + 1)), right = lines.reduce((n, l) => n + BigInt(l.cents), 0n);
  for (let k = 0; k < 200; k++) { const mixed = lines.map(l => [rnd(), l]).sort((a, b) => a[0] - b[0]).map(x => x[1]); assert.equal(BigInt(sums(clean({ ...full, lines: mixed })).cost), right); }
  assert.throws(() => clean({ ...full, lines: [L('material', 10.5)] }), /whole cents/);
});
test('a cost that is not known is kept as not known, never 0 and never left out', () => {
  const b = clean({ ...full, lines: [L('material', 30000)] });
  assert.deepEqual(b.lines.map(l => [l.kind, l.cents]), [['material', 30000], ['machine', null], ['labour', null]]);
  const x = sums(b); assert.equal(x.cost, null); assert.equal(x.left, null); assert.equal(x.known, 30000); assert.equal(x.unknown, 2);
  assert.equal(stage(b), 'review'); assert.deepEqual(lacks(b), ['the cost of machine time', 'the cost of labour']);
  assert.equal(sums(clean({ ...full, lines: [...full.lines, L('delivery', 0)] })).cost, 60000, '0 with a source is a real 0');
  assert.throws(() => clean({ ...full, lines: [L('material', 5, { source: ' ' })] }), /where the cost of material comes from/);
});
test('a change is a new version, needs approving again, and leaves the old one as it was', () => {
  let q = save([], 'q', 0, full, who); assert.equal(q[0].state, 'costed');
  q = move(q, 'q', 1, 'awaiting', null, who); q = move(q, 'q', 1, 'approved', null, who); const v1 = JSON.stringify(q[0].versions[0]);
  q = save(q, 'q', 1, { ...full, each: 440 }, who);
  assert.equal(q[0].state, 'costed'); assert.equal(q[0].version, 2); assert.equal(JSON.stringify(q[0].versions[1]), v1);
  assert.throws(() => move(q, 'q', 2, 'sent', null, who), /costed can not be marked sent/); assert.throws(() => move(q, 'q', 1, 'awaiting', null, who), /version 2 was saved by Ann/);
  assert.equal(save(q, 'q', 1, { ...full, each: 440 }, who), q, 'the same save twice is kept once');
});
test('accepted once, it becomes one order; past its date it does not', () => {
  let q = save([], 'q', 0, full, who); for (const to of ['awaiting', 'approved', 'sent']) q = move(q, 'q', 1, to, null, who);
  assert.equal(stateOf(q[0], '2027-01-21'), 'expired'); assert.throws(() => accept(q, [], 'q', 1, { robot: 'r', start: 's' }, { ...who, today: '2027-01-21' }), /valid until 2027-01-20/);
  const a = accept(q, [], 'q', 1, { robot: 'r', start: 's' }, who);
  assert.deepEqual(a.order, { id: 'q1', name: 'Bracket', customer: 'Acme', qty: 200, robot: 'r', start: 's', due: '2027-02-01', quote: { id: 'q', number: 1, version: 1, drawing: 'BR-12 rev C' } });
  assert.equal(accept(a.quotes, [a.order], 'q', 1, { robot: 'r', start: 's' }, who).order, null); assert.throws(() => save(a.quotes, 'q', 1, full, who), /accepted, so it can not be changed/);
});
test('a first draft says where each cost comes from, and what the factory has not entered stays not known', () => {
  const part = { name: 'Bracket', material: [{ item: 'bar', qty: 0.5 }, { item: 'cap', qty: 1 }], route: [{ station: 'r1', minutes: 2 }, { station: 'r2', minutes: 3 }, { station: 'conv', minutes: 1 }] };
  const lines = draftLines({ part, qty: 60, date, items: [{ id: 'bar', name: 'Bar', unit: 'kg', cost: 4 }, { id: 'cap', name: 'Cap', unit: 'pc' }], names: { r1: 'Cell 1', r2: 'Cell 2', conv: 'Conveyor' },
    rates: { r1: { perHour: 10 }, r2: { perHour: 20 } }, times: [{ serial: 'r2', part: 'bracket', minutes: 4, orders: 2 }], month: { name: 'December 2026', labour: 5, overhead: null } });
  assert.deepEqual(lines.map(l => [l.kind, l.what, l.cents, l.basis]), [['material', 'Bar', 12000, 'calculated'], ['material', 'Cap', null, null], ['machine', 'Cell 1', 2000, 'estimated'], ['machine', 'Cell 2', 8000, 'calculated'],
    ['machine', 'Conveyor', null, null], ['labour', 'Wages', 3000, 'estimated'], ['overhead', 'Rent and other factory costs', null, null]]);
  assert.match(lines[3].source, /measured on 2 finished orders/); assert.match(lines[6].source, /Not entered for December 2026/);
  assert.deepEqual(clean({ ...full, lines }).lines.map(l => l.cents), lines.map(l => l.cents), 'a draft can be saved as it is');
  assert.ok(draftLines({ part: null, qty: 1, date }).every(l => l.cents === null));
});

test('the agreed price is read from the accepted version of the quote, and is never guessed', () => {
  const v = (version, each) => ({ version, body: { each } }), quotes = [{ id: 'q', versions: [v(3, 900), v(2, 450)] }], job = { id: 'q1', quote: { id: 'q', version: 2 } };
  assert.deepEqual(agreedPrice(job, quotes), { each: 450, why: null }, 'the version that was accepted, not the newest');
  assert.deepEqual(agreedPrice({ id: 'a' }, quotes), { each: null, why: 'none' });
  for (const l of [null, undefined, [], [{ id: 'q', versions: [v(3, 900)] }], [{ id: 'q', versions: [v(2, null)] }]]) assert.deepEqual(agreedPrice(job, l), { each: null, why: 'unread' });
  assert.deepEqual(agreedPrice(job, quotes, false), { each: null, why: 'role' }, 'someone who may not see it, whatever is held');
  assert.deepEqual(agreedPrice({ ...job, quote: { ...job.quote, each: 1 } }, null), { each: null, why: 'unread' }, 'a copy left on an older order is not used');
});
test('the inbox is given the quotes that wait for approval, by version, and no others', () => {
  let l = save([], 'a', 0, full, who); l = save(l, 'b', 0, { ...full, name: 'Plate', qty: 1200 }, who);
  assert.deepEqual(attention(l), []);
  l = move(l, 'b', 1, 'awaiting', null, who);
  assert.deepEqual(attention(l), [{ id: 'quotes:approve:b:v1', source: 'quotes', sev: 'warn', name: 'Quote 2, Plate', title: 'A quote waits for approval', fact: '1,200 for Acme, version 1', next: 'Open it to approve it or send it back', href: '#/orders/quotes/b' }]);
  assert.equal(attention(move(l, 'b', 1, 'approved', null, who)).length, 0);
  l = move(save(l, 'b', 1, { ...full, each: 460 }, who), 'b', 2, 'awaiting', null, who);
  assert.equal(attention(l)[0].id, 'quotes:approve:b:v2', 'a task about the version before does not cover this one');
  assert.throws(() => attention(null), /not known/, 'quotes that were not read are not none');
});

test('MSI-012: a cost worked out for another drawing revision does not count, and says so', () => {
  const b = clean({ ...full, lines: [L('material', 30000, { drawing: 'BR-12 rev B' }), L('machine', 20000), L('labour', 10000, { drawing: null })] });
  assert.equal(stage(b), 'review'); const x = sums(b); assert.equal(x.cost, null); assert.equal(x.left, null); assert.equal(x.known, 20000); assert.equal(x.unknown, 2);
  assert.deepEqual(lacks(b), ['the cost of material, which was worked out for BR-12 rev B', 'the cost of labour, which was worked out before there was a drawing']);
  assert.deepEqual(lacks({ ...b, lines: b.lines.map(l => ({ ...l, drawing: 'BR-12 rev B' })) }), [`${b.lines.length} costs, which were worked out for BR-12 rev B`], 'said once, not for each');
  const l = save([], 'q', 0, b, who); assert.throws(() => move(l, 'q', 1, 'awaiting', null, who), /in review can not be marked awaiting/);
  const kept = { ...full, lines: full.lines.map(({ drawing, ...y }) => y) }; assert.equal(sums(kept).cost, 60000, 'one kept before revisions were is as it was');
});
test('a quote on a revision that has been replaced is not approved, sent or accepted', () => {
  let d = D.save([], 'd', 0, { number: 'BR-12', name: 'Bracket', part: 'p1', rev: 'A', note: 'First' }, who); const on = l => ({ ...who, drawings: l }), step = to => { d = D.move(d, 'd', d[0].version, d[0].revisions[0].n, to, null, who); };
  const label = 'BR-12, revision A', body = { ...full, drawing: 'typed over', revision: { drawing: 'd', n: 1 }, lines: full.lines.map(l => ({ ...l, drawing: label })) };
  let q = save([], 'q', 0, body, on(d)); assert.equal(q[0].versions[0].body.drawing, label, 'its name is the kept one'); assert.equal(q[0].state, 'costed');
  assert.throws(() => move(q, 'q', 1, 'awaiting', null, on(d)), /revision A is not approved yet/); step('review'); step('approved');
  q = move(q, 'q', 1, 'awaiting', null, on(d)); const waits = q; q = move(q, 'q', 1, 'approved', null, on(d)); const yes = q; q = move(q, 'q', 1, 'sent', null, on(d));
  d = D.save(d, 'd', d[0].version, { number: 'BR-12', name: 'Bracket', part: 'p1', rev: 'B', note: 'Hole moved' }, who); step('review'); step('approved');
  for (const [l, to] of [[waits, 'approved'], [yes, 'sent']]) assert.throws(() => move(l, 'q', 1, to, null, on(d)), /revision A was replaced by revision B: save a new version first/);
  assert.throws(() => accept(q, [], 'q', 1, { robot: 'r', start: 's' }, on(d)), /replaced by revision B/); assert.equal(move(q, 'q', 1, 'lost', null, on(d))[0].state, 'lost');
  assert.throws(() => save([], 'q', 0, { ...body, revision: { drawing: 'zz', n: 1 } }, on(d)), /not kept/); assert.throws(() => move(waits, 'q', 1, 'approved', null, who), /not known/, 'drawings that were not read stop it too');
});
