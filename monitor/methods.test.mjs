import { test } from 'node:test';
import assert from 'node:assert/strict';
import { methodRefusal as no, keepMethod as keep, methodId, current, attention, checksSaid } from './methods.mjs';

const body = (more = {}) => ({ part: 'p', step: 1, station: 'lathe', n: 1, title: 'Turn the bore', lines: ['Load the bar', 'Turn to 20 mm'], checks: [{ what: 'Bore', unit: 'mm', low: 19.9, high: 20.1 }, { what: 'No burrs', unit: '', low: null, high: null }], note: null, state: 'draft', ...more });
const rec = (more = {}) => { const b = body(more); return { ...b, id: methodId(b) }; }, me = { by: 'Ann', at: 5 };
const made = (more, was = null, list = []) => { const r = { ...was, ...rec({ ...was, ...more }) }, w = no(was, r, list); if (w) throw new Error(w); return { ...keep(was, r, me), id: r.id }; };

test('a new instruction is a draft for one step of one part, with its own number', () => {
  assert.equal(no(null, rec(), []), '');
  assert.match(no(null, rec({ part: '' }), []), /part it is for/); assert.match(no(null, rec({ step: 0 }), []), /step it is for/); assert.match(no(null, rec({ station: '' }), []), /step it is for/);
  assert.match(no(null, rec({ state: 'approved' }), []), /draft until/); assert.match(no(null, rec({ n: 2 }), []), /revision 1 is the next/);
  assert.match(no(null, { ...rec(), id: 'other' }, []), /id/);
  for (const bad of [{ title: ' ' }, { lines: [] }, { lines: ['a', ' '] }, { lines: Array(31).fill('a') }, { lines: 'a' }, { checks: [{ what: '' }] }, { checks: [{ what: 'a', unit: '', low: 2, high: 1 }] }, { checks: [{ what: 'a', unit: '', low: '2', high: null }] }]) assert.ok(no(null, rec(bad), []), JSON.stringify(bad));
});
test('only a draft is changed, and an approved revision never is', () => {
  const d = made({}), r = made({ state: 'review' }, d), a = made({ state: 'approved' }, r);
  assert.equal(no(d, { ...d, title: 'Better' }, [d]), ''); assert.match(no(d, { ...d, state: 'approved' }, [d]), /send it for approval first/);
  assert.match(no(r, { ...r, title: 'Better', state: 'approved' }, [r]), /in review, so it can not be changed/);
  assert.match(no(r, { ...r, state: 'draft', why: '' }, [r]), /why it goes back/); assert.equal(no(r, { ...r, state: 'draft', why: 'Wrong size' }, [r]), '');
  assert.equal(a.approvedBy, 'Ann'); assert.match(no(a, { ...a, lines: ['x'] }, [a]), /does not change: write the next revision/); assert.match(no(a, { ...a, state: 'draft', why: 'x' }, [a]), /does not change/);
  assert.match(no(a, { ...a, state: 'withdrawn', why: ' ' }, [a]), /why it is withdrawn/);
  assert.match(no(d, { ...d, part: 'q' }, [d]), /stays with its step/);
  assert.equal(no(d, null, [d]), ''); assert.match(no(r, null, [r]), /stays on record/);
});
test('the next revision says what changed, and there is one open at a time', () => {
  const a = made({ state: 'approved' }, made({ state: 'review' }, made({})));
  assert.match(no(null, rec({ n: 2 }), [a]), /what changed/); const b = made({ n: 2, note: 'New insert' }, null, [a]);
  assert.match(no(null, rec({ n: 3, note: 'x' }), [a, b]), /revision 2 is still open/);
  assert.equal(current([a, b], 'p', 1, 'lathe').n, 1, 'people work to the approved one until the next is approved');
  const B = made({ state: 'approved' }, made({ state: 'review' }, b)); assert.equal(current([a, B], 'p', 1, 'lathe').n, 2);
  const W = made({ state: 'withdrawn', why: 'Unsafe grip' }, B); assert.equal(current([a, W], 'p', 1, 'lathe').state, 'withdrawn', 'the one before does not come back by itself');
  assert.equal(current([a], 'p', 1, 'mill'), null, 'the step has moved to another place'); assert.equal(current([a], 'p', 2, 'lathe'), null); assert.equal(current([a], null, 1, 'lathe'), null);
});
test('what was found is held against each check', () => {
  const { checks } = body();
  assert.equal(checksSaid(checks, [20, true]), ''); assert.match(checksSaid(checks, [20]), /each check/); assert.match(checksSaid(checks, ['20', true]), /each check/); assert.match(checksSaid(checks, null), /each check/);
  assert.match(checksSaid(checks, [20.2, true]), /^Bore is outside its limits/); assert.match(checksSaid(checks, [20, false]), /^No burrs is outside its limits/);
  assert.equal(checksSaid([{ what: 'Length', unit: 'mm', low: 5, high: null }], [5]), '');
});
test('the inbox is told of one that waits for a yes', () => {
  const r = made({ state: 'review' }, made({})); const [x] = attention([r, made({ part: 'q' })], () => 'Brackets');
  assert.equal(x.id, `stepwork:approve:${r.id}`); assert.match(x.name, /Brackets, step 1/); assert.equal(attention([r]).length, 1);
});
