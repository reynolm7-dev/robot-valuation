import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeRefusal, keepTime, holds, hoursAt, byName, attention } from './worktime.mjs';

const ctx = (times = []) => ({ people: [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bo' }], plans: [{ version: 1, orders: [{ job: 'j', steps: [{ station: 'L' }, { station: 'M' }] }] }], work: [{ job: 'j', step: 1, n: 1, began: 5 }], times, today: '2027-01-04' });
const e = (id, more = {}) => ({ id, person: 'a', job: 'j', step: 1, on: '2027-01-04', hours: 2, what: 'work', note: null, instead: null, state: 'sent', ...more });
test('hours are sent for a step that began, on a day that has come, and no more than a day holds', () => {
  const no = (more, times) => timeRefusal(null, e('x', more), ctx(times)); assert.equal(no({}), '');
  assert.match(timeRefusal(null, e('x'), { ...ctx(), work: [{ job: 'j', step: 1, n: 1, began: null }] }), /start this step first/, 'a stop reported before it began is not a start'); assert.match(no({ step: 2 }), /start this step first/); assert.match(no({ step: 3 }), /not in a released plan/); assert.match(no({ on: '2027-01-05' }), /today or earlier/); assert.match(no({ person: 'z' }), /not on the list/); assert.match(no({ state: 'approved' }), /sent first/);
  for (const hours of [0, -1, 24.5, 1.005, '2', null, NaN]) assert.match(no({ hours }), /give the hours/);
  assert.match(no({ hours: 5 }, [e('1', { hours: 20 })]), /more than 24 hours/); assert.equal(no({ hours: 5 }, [e('1', { hours: 20, state: 'back' })]), ''); assert.equal(no({ hours: 5 }, [e('1', { hours: 20, person: 'b' })]), '');
});
test('approved hours never change: a correction takes their place once it is approved', () => {
  const was = e('1', { state: 'approved' }), fix = e('2', { instead: '1', hours: 1.5, note: 'Half an hour was a break' }); assert.match(timeRefusal(was, { ...was, hours: 3 }, ctx([was])), /do not change/); assert.match(timeRefusal(was, null, ctx([was])), /stay on record/);
  assert.equal(timeRefusal(null, fix, ctx([was])), ''); assert.match(timeRefusal(null, { ...fix, note: '' }, ctx([was])), /what was wrong/); assert.match(timeRefusal(null, e('3', { instead: '1', note: 'x' }), ctx([was, fix])), /being corrected already/);
  assert.equal(timeRefusal(null, { ...fix, hours: 0 }, ctx([was])), '', 'a correction can take them all away'); assert.equal(timeRefusal(null, { ...fix, hours: 20 }, ctx([{ ...was, hours: 20 }])), '', 'what it replaces is not counted beside it'); assert.match(timeRefusal(null, { ...fix, person: 'b' }, ctx([was])), /of theirs/);
  assert.deepEqual(hoursAt([was, fix], 'j').get(1), { hours: 2, waiting: 1.5 }); assert.deepEqual(hoursAt([was, { ...fix, state: 'approved' }], 'j').get(1), { hours: 1.5, waiting: 0 }); assert.equal(holds([was, { ...fix, state: 'approved' }]).length, 1);
});
test('hours are approved as they were sent, or sent back with why', () => {
  const was = e('1', { sentBy: 'Ann', sentAt: 1 }), no = now => timeRefusal(was, { ...was, ...now }, ctx([was]));
  assert.equal(no({ state: 'approved' }), ''); assert.match(no({ state: 'approved', hours: 3 }), /save them first/); assert.match(no({ state: 'back' }), /say why/); assert.equal(no({ state: 'back', why: 'Wrong day' }), ''); assert.match(no({ person: 'b' }), /stay with their person/);
  const back = { ...was, state: 'back' }; assert.match(timeRefusal(back, { ...back, state: 'approved' }, ctx([back])), /sent again/); assert.equal(timeRefusal(back, { ...back, state: 'sent', hours: 3 }, ctx([back])), '');
  const kept = keepTime(was, { ...was, state: 'approved', sentBy: 'X', decidedBy: 'X' }, { by: 'Mo', at: 9 }); assert.deepEqual([kept.sentBy, kept.decidedBy, kept.decidedAt], ['Ann', 'Mo', 9]);
});
test('a step sent back alone is not kept by name, and the inbox asks each for their own', () => {
  assert.equal(byName([e('1', { state: 'back' })], 'j', 1), false); assert.equal(byName([e('1')], 'j', 1), true);
  const times = [e('1'), e('2'), e('3', { state: 'back', why: 'Wrong day', person: 'b' })], of = o => attention({ times, people: ctx().people, ...o }).map(x => x.title);
  assert.deepEqual(of({}), ['Hours wait to be approved', 'Hours were sent back']); assert.deepEqual(of({ may: false, mine: 'a' }), []); assert.deepEqual(of({ may: false, mine: 'b' }), ['Hours were sent back']);
});
