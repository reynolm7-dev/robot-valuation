import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handoverRefusal as no, keepHandover as keep, attention } from './handover.mjs';

const give = (more = {}) => ({ id: 'early-1', shift: 'Early', from: 1000, to: 2000, giver: ' Ann ', note: ' Watch cell 3 ', open: [{ text: 'Step 1 stopped', href: '#/orders/work' }], state: 'given', ...more }), me = { by: 'floor', at: 9 };
test('a handover says who gives it, and keeps what was open as it was', () => {
  assert.equal(no(null, give()), ''); const h = keep(null, give(), me);
  assert.deepEqual([h.giver, h.note, h.gaveAccount, h.gaveAt, h.taker], ['Ann', 'Watch cell 3', 'floor', 9, null]);
  assert.match(no(null, give({ giver: ' ' })), /who is handing over/); assert.match(no(null, give({ state: 'taken' })), /given before/); assert.match(no(null, give({ open: 'x' })), /what is open/);
  assert.match(no(null, give({ open: [{ text: '' }] })), /what is open/); assert.match(no(null, give({ from: 5, to: 5 })), /which shift/); assert.match(no(null, give({ note: 'x'.repeat(1001) })), /1,000/);
});
test('another person takes it over, once, and what was handed over can not change with it', () => {
  const h = { ...keep(null, give(), me), id: 'early-1' };
  assert.match(no(h, { ...h, state: 'taken', taker: '' }), /who is taking over/); assert.match(no(h, { ...h, state: 'taken', taker: 'ANN ' }), /someone else/);
  const now = { ...h, state: 'taken', taker: 'Ben', takerNote: '', note: 'changed', open: [] }; assert.equal(no(h, now), '');
  const t = keep(h, now, { by: 'floor', at: 12 }); assert.deepEqual([t.note, t.open.length, t.taker, t.tookAt, t.gaveAt], ['Watch cell 3', 1, 'Ben', 12, 9]);
  assert.match(no(t, { ...t, note: 'x' }), /taken over already/); assert.match(no(t, null), /can not be removed/); assert.match(no(h, null), /can not be removed/);
  assert.equal(no(h, { ...h, note: 'More' }), '', 'until then whoever gave it may put it right'); assert.match(no(h, { ...h, from: 1 }), /which shift/);
});
test('the newest one that nobody took over is in the inbox', () => {
  const a = { ...keep(null, give(), me), id: 'a' }, b = { ...keep(null, give({ from: 2000, to: 3000 }), me), id: 'b' };
  assert.deepEqual(attention([a, b]).map(x => x.id), ['stepwork:handover:b']); assert.deepEqual(attention([a, { ...b, state: 'taken' }]), []);
});
