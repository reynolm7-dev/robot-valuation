// What one press did, named (acts.mjs): every move of work.mjs, jobs.mjs and ledger.mjs turned into its actions and played back
// gives the same lists, and a role that may not is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actsFrom, play } from './acts.mjs';
import { addTask, approve, bringBack, closeTask, dismiss, recordRepair, reopenTask, takeBack } from './work.mjs';
import { findingId } from './steps.mjs';
import { approveJob, checkJob, setDetail, startJob, tickStep } from './jobs.mjs';

const T = 1_800_000_000, ana = { by: 'Ana', now: T }, owner = { me: 'Ana', role: 'owner', limit: null, now: T };
const tech = { ...owner, me: 'Tim', role: 'technician' }, tim = { by: 'Tim', now: T }, boss = limit => ({ ...owner, me: 'Mo', role: 'manager', limit }), mo = { by: 'Mo', now: T };
const S = (extra = {}) => ({ work: [], findings: [], fixes: [], ...extra });
// The change as actions, played on the lists as they were.
const both = (was, now, who = owner, earlier) => { const acts = actsFrom(was, now, earlier); return { acts, does: acts.map(a => a.do), out: play(was, acts, who) }; };
const same = (was, now, who, does, earlier) => { const r = both(was, now, who, earlier); assert.deepEqual(r.does, does); assert.deepEqual(r.out, now); return r; };
const work = l => ({ work: l });
const ISSUE = '20235300101:Grip time', repair = (who, extra = {}) => addTask([], { title: 'Slow grip', issue: ISSUE, ...extra }, who);
const no = (was, now, who, why) => assert.throws(() => both(was, now, who), why);

test('every move on a task is one named action, and playing it gives the same list', () => {
  let l = []; const go = (next, does, who = owner) => { same(S(work(l)), S(work(next)), who, does); l = next; };
  go(addTask(l, { title: 'Order gloves' }, ana), ['add']); const id = l[0].id;
  go(setDetail(l, id, { steps: 'One\nTwo', inOrder: true, tools: 'Key', check: true, owner: 'Bo', due: '2027-02-01', waits: true }), ['set']);
  go(approveJob(l, id, ana), ['approve']); go(startJob(l, id, ana), ['start']);
  go(tickStep(l, id, 0, ana), ['tick']); go(tickStep(l, id, 1, ana), ['tick']); go(tickStep(l, id, 1, ana, false), ['tick']); go(tickStep(l, id, 1, ana), ['tick']);
  go(closeTask(l, id, ana), ['done']); go(checkJob(l, id, ana), ['check']); go(reopenTask(l, id, ana), ['reopen']); go(takeBack(l, id), ['remove']);
  const s = { key: 'h:watch::x', title: 'Grip', action: 'Look', href: null, issue: ISSUE };
  go(dismiss(l, s, { ...ana, reason: 'Not now' }), ['dismiss']); go(bringBack(l, s.key), ['remove']); go(approve(l, s, { ...ana, owner: 'Bo', eur: '250' }), ['add']);
});

test('a task added and finished in one press, and one added with its details', () => {
  const a = addTask([], { title: 'Late order', issue: 'order:j1' }, ana);
  same(S(), S(work(closeTask(a, a[0].id, ana))), owner, ['add', 'done']); same(S(), S(work(setDetail(a, a[0].id, { steps: 'One', pri: 1 }))), owner, ['add']);
});

test('a repair closes its task in the same step', () => {
  const was = S(work(repair(ana, { owner: 'Bo' }))), r = recordRepair(was, { serial: '20235300101', checks: ['Grip time'], what: 'New valve', at: T - 60, labourH: 1 }, ana);
  same(was, { ...was, ...r }, owner, ['repair']);
});

test('what the readings said about a repair is kept as Halberd’s', () => {
  const done = [{ ...repair(ana)[0], state: 'done', closedBy: 'Ana', closedAt: T, unchecked: true }], { unchecked, ...rest } = done[0];
  same(S(work(done)), S(work([{ ...rest, checked: { at: T, by: 'Halberd', read: true } }])), owner, ['verdict']); same(S(work(done)), S(work([{ ...rest, missed: 'still' }])), owner, ['verdict']);
});

const F = { id: findingId('20235300101', 'Grip time', T - 9e5), robot: '20235300101', check: 'Grip time', from: T - 9e5, snap: { state: 'new', last: T - 60 } };
test('every move on an answer is one named action', () => {
  const at = { by: 'Ana', at: T }, go = (a, b, does) => same(S({ findings: a }), S({ findings: b }), owner, does);
  go([], [{ ...F, answer: 'right', cause: 'Valve', ...at }], ['answer']); go([F], [{ ...F, left: { why: 'Later', ...at } }], ['leave']);
  go([{ ...F, answer: 'wrong', cause: 'Test', ...at }], [F], ['open']); go([{ ...F, left: { why: 'Later', ...at } }], [F], ['open']);
  go([F], [{ ...F, worth: { eur: 9, how: 'Hours', ...at } }], ['worth']); go([F], [{ ...F, credit: { share: 0.5, ...at } }], ['credit']); go([F], [{ ...F, same: 'f2' }], ['same']); go([{ ...F, same: 'f2' }], [F], ['same']);
  go([F], [{ ...F, snap: { ...F.snap, last: T } }], ['snap']); go([F], [], ['unsay']);
});

test('taking a press back puts the version before it there', () => {
  const l = repair(ana), done = closeTask(l, l[0].id, ana);
  assert.deepEqual(actsFrom(S(work(done)), S(work(l)), new Map([[l[0].id, l[0]]])), [{ do: 'back', in: 'work', id: l[0].id }]);
});

test('an entry dropped to keep the list short is not a removal, and an unknown change is an error', () => {
  const old = dismiss([], { title: 'x', key: 'k' }, ana), next = addTask([], { title: 'New' }, ana);
  assert.deepEqual(actsFrom(S(work(old)), S(work(next))).map(a => a.do), ['add']);
  assert.throws(() => actsFrom(S(work(next)), S(work([{ ...next[0], at: 5 }]))), /can.t be named/); assert.throws(() => actsFrom(S(work(next)), S(work([{ ...next[0], colour: 'red' }]))), /can.t be named/);
  const done = closeTask(next, next[0].id, ana); assert.throws(() => actsFrom(S(work(done)), S(work([{ ...done[0], closedAt: T + 9 }]))), /can.t be named/);
});

test('a technician works, and approves nothing', () => {
  const take = repair(tim, { owner: 'Tim' }), other = repair(tim, { owner: 'Bo' }), free = addTask([], { title: 'Sweep' }, tim);
  same(S(), S(work(take)), tech, ['add']); same(S(), S(work(free)), tech, ['add']);
  no(S(), S(work(other)), tech, /needs an owner or a manager/); no(S(), S(work(repair(tim))), tech, /needs an owner or a manager/);
  no(S(work(other)), S(work([{ ...other[0], owner: 'Tim' }])), tech, /owner or a manager/); no(S(work(other)), S(work([])), tech, /owner or a manager/); same(S(work(take)), S(work([])), tech, ['remove']);
  same(S(work(other)), S(work(closeTask(other, other[0].id, tim))), tech, ['done']);
  const waits = setDetail(free, free[0].id, { waits: true }); no(S(work(waits)), S(work(approveJob(waits, free[0].id, tim))), tech, /owner or a manager/);
  const said = a => [{ ...F, ...a, by: 'Tim', at: T }]; same(S(), S({ findings: said({ answer: 'right', cause: '' }) }), tech, ['answer']);
  no(S(), S({ findings: said({ answer: 'wrong', cause: 'No' }) }), tech, /not one/); no(S({ findings: [F] }), S({ findings: [{ ...F, left: { why: 'x', by: 'Tim', at: T } }] }), tech, /not one/);
});

test('the three ways past the old check are closed', () => {
  const shut = { ...F, answer: 'wrong', cause: 'Test', by: 'Ana', at: T - 9e4 };
  // 1. The kept copy of a closed problem stays as it was, so it can't be moved over a new one.
  assert.deepEqual(both(S({ findings: [shut] }), S({ findings: [{ ...shut, snap: { ...F.snap, last: T + 9e6 } }] }), tech).out.findings, [shut]);
  // 2. The date a task was closed is nobody's to send: one put on an action is not read.
  const l = repair(ana, { owner: 'Bo' }), t = l[0];
  assert.equal(play(S(work(l)), [{ do: 'done', in: 'work', id: t.id, closedAt: 5, at: 5, by: 'X' }], tech).work[0].closedAt, T);
  // 3. What is left out is not touched: only a named removal removes, and it asks who may.
  assert.deepEqual(play(S({ work: l, findings: [shut] }), [], tech), S({ work: l, findings: [shut] }));
  assert.throws(() => play(S({ findings: [shut] }), [{ do: 'unsay', in: 'findings', id: F.id }], tech), /owner or a manager/);
});

test('a new answer can not open what someone closed, nor say it is about another problem', () => {
  const shut = { ...F, answer: 'wrong', cause: 'Test', by: 'Ana', at: T - 9e4 }, id = findingId(F.robot, F.check, T - 86400), problem = { robot: F.robot, check: F.check, from: T - 86400 };
  const say = { do: 'answer', in: 'findings', id, answer: 'right', cause: '', problem, snap: { state: 'new', last: T } };
  assert.throws(() => play(S({ findings: [shut] }), [say], tech), /not one/); assert.equal(play(S({ findings: [shut] }), [say], owner).findings.length, 2);
  assert.throws(() => play(S(), [{ ...say, id: 'other' }], tech), /not the problem/);
});

test('a kept copy brings no approval that no task holds', () => {
  const l = repair(ana, { owner: 'Bo' }), snap = by => ({ ...F.snap, approved: { at: T, by, owner: 'Bo' } }), get = by => play(S({ work: l, findings: [F] }), [{ do: 'snap', in: 'findings', id: F.id, snap: snap(by) }], tech).findings[0].snap;
  assert.deepEqual(get('Ana'), snap('Ana')); assert.deepEqual(get('Mick'), F.snap);
});

test('someone takes on a repair nobody has, and none is added as waiting instead of approved', () => {
  const free = repair(ana); same(S(work(free)), S(work([{ ...free[0], owner: 'Tim' }])), tech, ['set']);
  no(S(), S(work(setDetail(repair(tim, { owner: 'Bo' }).map(t => ({ ...t, id: 'w9' })), 'w9', { waits: true }))), tech, /owner or a manager/);
});

test('a manager approves up to their limit, and an unknown cost is not nought', () => {
  const with_ = eur => S(work(repair(mo, { owner: 'Bo', ...(eur != null && { eur }) })));
  same(S(), with_('250'), boss(250), ['add']); no(S(), with_('251'), boss(250), /over your limit of 250 euro/); no(S(), with_(), boss(250), /give the cost/); same(S(), with_(), boss(null), ['add']);
  same(S(), S({ findings: [{ ...F, answer: 'wrong', cause: 'No', by: 'Mo', at: T }] }), boss(0), ['answer']);
});

test('a viewer, or a role that is not known, changes nothing', () => {
  for (const role of ['viewer', null, 'boss']) assert.throws(() => play(S(), [{ do: 'add', in: 'work', id: 'w1', title: 'x' }], { ...owner, role }), /can look but not change/);
});
