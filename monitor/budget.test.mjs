import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetRefusal, keepBudget, budgetId, totalOf, overBudget } from './budget.mjs';

const me = { by: 'Ann', at: 100 }, L = (...x) => x.map(([kind, cents]) => ({ kind, cents }));
const base = { id: 'job.a', about: 'job', ref: 'a', n: 1, state: 'draft', lines: L(['material', 30000], ['labour', 20000]) };
const kept = (was, now) => { const no = budgetRefusal(was, now); if (no) throw new Error(no); return { ...keepBudget(was, now, me), id: now.id }; };
const yes = () => kept(kept(null, base), { ...base, state: 'approved' });

test('a budget starts as a draft, one for each job or month', () => {
  assert.equal(budgetId('month', '2027-01'), 'month.2027-01');
  assert.equal(budgetRefusal(null, base), '');
  assert.match(budgetRefusal(null, { ...base, state: 'approved' }), /draft until someone approves/);
  assert.match(budgetRefusal(null, { ...base, id: 'other' }), /does not belong/);
  assert.match(budgetRefusal(null, { ...base, id: 'month.2027-13', about: 'month', ref: '2027-13', lines: L(['wages', 5]) }), /choose the job or the month/);
  assert.match(budgetRefusal(null, { ...base, lines: L(['wages', 5]) }), /kind/);
  assert.match(budgetRefusal(null, { ...base, lines: L(['material', 5], ['material', 6]) }), /once/);
  assert.match(budgetRefusal(null, { ...base, lines: L(['material', 1.5]) }), /whole cents/);
  assert.match(budgetRefusal(null, { ...base, lines: L(['material', 0]) }), /above 0/);
});
test('an approved budget never changes: a change is a new version with a reason and a new yes', () => {
  const was = yes(); assert.deepEqual([was.state, was.approvedBy, totalOf(was.lines)], ['approved', 'Ann', 50000]);
  assert.match(budgetRefusal(was, { ...was, lines: L(['material', 1]) }), /does not change/);
  assert.match(budgetRefusal(was, { ...was, state: 'draft' }), /does not change/);
  assert.match(budgetRefusal(was, null), /stays on record/);
  const more = L(['material', 40000], ['labour', 20000]);
  assert.match(budgetRefusal(was, { ...was, next: { lines: more } }), /say why/);
  assert.match(budgetRefusal(was, { ...was, next: { lines: was.lines, why: 'x' } }), /the same/);
  assert.match(budgetRefusal(was, { ...was, n: 2, lines: more }), /nothing waits/);
  const asked = kept(was, { ...was, next: { lines: more, why: ' Bar went up ' } });
  assert.deepEqual([asked.n, totalOf(asked.lines), asked.next.why, asked.next.by], [1, 50000, 'Bar went up', 'Ann'], 'the approved one holds until the new one has its yes');
  assert.match(budgetRefusal(asked, { ...asked, n: 2, lines: L(['material', 9]) }), /nothing waits/);
  const two = kept(asked, { ...asked, n: 2, lines: more });
  assert.deepEqual([two.n, totalOf(two.lines), two.next, two.why, two.versions.length, totalOf(two.versions[0].lines)], [2, 60000, null, 'Bar went up', 1, 50000]);
  assert.equal(kept(asked, { ...asked, next: null }).next, null, 'or it is turned down');
});
test('a draft is approved as it was read, and can be dropped', () => {
  const was = kept(null, base);
  assert.match(budgetRefusal(was, { ...was, state: 'approved', lines: L(['material', 1]) }), /save it first/);
  assert.equal(budgetRefusal(was, null), '');
});
test('over budget: what is known to be above it, by kind and in all; unknown says nothing', () => {
  const b = yes(), at = (spent, kind) => overBudget(b.lines, spent).find(x => x.kind === kind);
  assert.deepEqual(overBudget(b.lines, { material: 300, labour: null }), []);
  assert.equal(at({ material: 310, labour: null }, 'material').by, 1000);
  assert.equal(at({ material: 310, labour: null }, null), undefined, 'part of a sum over it is not yet over the whole');
  assert.equal(at({ material: 600 }, null).by, 10000);
  assert.equal(at({ outside: 20 }, 'outside').budget, 0, 'a cost nobody budgeted');
});
