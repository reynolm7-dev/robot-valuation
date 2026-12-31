import { test } from 'node:test';
import assert from 'node:assert/strict';
import { save, move, labelOf, stopOf, approvedFor, attention } from './drawing.mjs';
const who = { by: 'Ann', at: 100 }, body = (rev, more = {}) => ({ number: 'BR-12', name: 'Bracket', part: 'p1', rev, note: `What ${rev} is`, link: null, ...more });
const upTo = (l, was, ...steps) => steps.reduce((x, [to, note]) => { const d = x.find(y => y.id === 'd'); return move(x, 'd', d.version, d.revisions[0].n, to, note ?? null, who); }, l);
const passed = l => upTo(l, 0, ['review'], ['approved']);

test('one revision is approved at a time: approving the next replaces it, and both are kept as they were', () => {
  let l = passed(save([], 'd', 0, body('A'), who)); assert.deepEqual(approvedFor(l, 'p1').map(x => x.label), ['BR-12, revision A']);
  const a = { ...l[0].revisions[0] };
  l = save(l, 'd', l[0].version, body('B'), who); assert.equal(approvedFor(l, 'p1')[0].rev, 'A', 'a draft replaces nothing');
  l = passed(l); assert.deepEqual(l[0].revisions.map(r => [r.rev, r.state]), [['B', 'approved'], ['A', 'replaced']]);
  assert.deepEqual({ ...l[0].revisions[1], state: 'approved' }, a); assert.deepEqual(approvedFor(l, 'p1').map(x => x.rev), ['B']); assert.deepEqual(approvedFor(l, 'p2'), []);
  assert.throws(() => save(l, 'd', l[0].version, body('a'), who), /revision a is already kept/, 'a letter is used once');
});
test('only a draft can be changed, and what is approved is what was seen', () => {
  let l = save([], 'd', 0, body('A'), who); l = save(l, 'd', 1, body('A', { note: 'Better' }), who); assert.equal(l[0].revisions.length, 1); assert.equal(l[0].revisions[0].note, 'Better');
  assert.throws(() => move(l, 'd', 1, 1, 'review', null, who), /changed by Ann/, 'not the one that was on the page');
  l = upTo(l, 0, ['review']); assert.throws(() => save(l, 'd', l[0].version, body('A', { note: 'Slipped in' }), who), /in review, so it can not be changed/);
  assert.throws(() => upTo(l, 0, ['draft']), /say why/); l = upTo(l, 0, ['draft', 'Hole missing'], ['review'], ['approved']);
  assert.throws(() => upTo(l, 0, ['draft', 'x']), /approved can not be marked a draft/); assert.throws(() => save(l, 'd', l[0].version, body('B', { number: 'BR-13' }), who), /number .* can not change/);
});
test('why a revision can not be worked to, in words', () => {
  let l = save([], 'd', 0, body('A'), who); const a = { drawing: 'd', n: 1 };
  assert.equal(labelOf(l, a), 'BR-12, revision A'); assert.equal(stopOf(l, a), 'BR-12, revision A is not approved yet');
  l = passed(l); assert.equal(stopOf(l, a), null); assert.equal(stopOf(l, null), null, 'one typed by hand can not be checked');
  l = passed(save(l, 'd', l[0].version, body('B'), who)); assert.equal(stopOf(l, a), 'BR-12, revision A was replaced by revision B: save a new version first');
  l = upTo(l, 0, ['withdrawn', 'Wrong scale']); assert.equal(stopOf(l, { drawing: 'd', n: 2 }), 'BR-12, revision B was withdrawn: save a new version first');
  assert.throws(() => stopOf(null, a), /not known/); assert.throws(() => labelOf(l, { drawing: 'zz', n: 1 }), /not kept/);
});
test('the inbox is given a revision in review, and no other', () => {
  let l = save([], 'd', 0, body('A'), who); assert.deepEqual(attention(l), []); l = upTo(l, 0, ['review']);
  assert.deepEqual(attention(l).map(x => [x.id, x.name, x.href]), [['drawings:approve:d:v2', 'BR-12, revision A', '#/orders/drawings/d']]);
  assert.deepEqual(attention(upTo(l, 0, ['approved'])), []); assert.throws(() => attention(null), /not known/);
});
