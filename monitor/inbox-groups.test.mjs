import test from 'node:test';
import assert from 'node:assert/strict';
import { inbox } from './inbox.mjs';
import { withJobs } from './inbox-jobs.mjs';
import { groupsOf, groupOrder, parseInbox, inboxQuery, passesInbox, undoOf } from './inbox-groups.mjs';
import { nextStep } from './nextstep.mjs';
import { reopenTask } from './work.mjs';

const NOW = 1_800_000_000, H = 3600, DAY = 86400;
const job = (id, x = {}) => ({ id, title: `Job ${id}`, source: 'person', by: 'Ann', at: NOW - 2 * DAY, state: 'open', owner: '', due: '', ...x });
const issue = { id: 'R1:Safety stops', sev: 'crit', subject: 'R1', name: 'Cell 1', title: 'Safety stops', says: 'It keeps stopping', fact: '4 stops' };
const ids = g => Object.fromEntries(Object.entries(g).map(([k, l]) => [k, l.map(x => x.key)]));

test('a job that waits for a yes is counted with the approvals, once', () => {
  const work = [job('a', { waits: true }), job('b', { waits: true, issue: 'R1:Safety stops' }), job('c')];
  const before = inbox({ issues: [issue], work, now: NOW }), B = withJobs(before, work);
  assert.equal(before.counts.total, 0);
  assert.deepEqual(B.approval.map(i => i.id), ['R1:Safety stops', 'task:a']); assert.equal(B.hand.length, 0);
  assert.deepEqual(B.counts, { action: 0, review: 0, approval: 2, hand: 0, total: 2 });
  assert.match(B.approval[1].fact, /^Asked by Ann/); assert.deepEqual([nextStep(B.approval[0]).do, nextStep(B.approval[1]).text], ['approve', 'Approve']);
});
test('the first two groups hold exactly what is counted', () => {
  const work = [job('a', { waits: true }), job('c')], B = withJobs(inbox({ issues: [issue], work, now: NOW }), work), g = groupsOf(B, { work, me: 'Ann', now: NOW });
  assert.equal(g.attention.length + g.approval.length, B.counts.total); assert.deepEqual(ids(g).attention, ['R1:Safety stops']);
});
test('to do is mine or nobody\'s; what someone else has, or has begun, is in progress', () => {
  const work = [job('mine', { owner: 'ann ' }), job('free'), job('toms', { owner: 'Tom' }), job('begun', { started: { at: NOW, by: 'Ann' } }), job('ticked', { due: '2027-01-01' })], g = groupsOf(inbox({ now: NOW }), { work, me: 'Ann', now: NOW });
  assert.deepEqual(ids(g).todo, ['task:ticked', 'task:mine', 'task:free']); assert.deepEqual(ids(g).progress, ['task:toms', 'task:begun']);
});
test('high priority comes first, then what is due first, in to do and in progress', () => {
  const four = more => [job('a', more), job('b', { due: '2027-01-02', ...more }), job('c', { pri: 1, ...more }), job('d', { pri: 3, due: '2027-01-01', ...more })];
  const todo = work => groupsOf(inbox({ now: NOW }), { work, me: 'Ann', now: NOW });
  assert.deepEqual(ids(todo(four())).todo, ['task:c', 'task:b', 'task:a', 'task:d']); assert.deepEqual(ids(todo(four({ owner: 'Tom' }))).progress, ['task:c', 'task:b', 'task:a', 'task:d']);
});
test('a task whose problem has gone stands with what needs attention, not twice', () => {
  const work = [job('x', { issue: 'R9:Grip time' })], g = groupsOf(inbox({ work, now: NOW }), { work, me: 'Ann', now: NOW });
  assert.deepEqual(ids(g).attention, ['fixed:x']); assert.equal(g.todo.length, 0);
});
test('a repair being checked is in progress; done work a person must check is to do', () => {
  const B = inbox({ issues: [issue], checking: ['R1:Safety stops'], now: NOW }), work = [job('k', { state: 'done', closedAt: NOW - 3 * DAY, closedBy: 'Tom', check: true, unchecked: true })], g = groupsOf(B, { work, me: 'Ann', now: NOW });
  assert.deepEqual([ids(g).progress, ids(g).todo], [['R1:Safety stops'], ['task:k']]);
});
test('closed within a day is recently changed, within 14 days completed, before that older', () => {
  const d = (id, ago, x = {}) => job(id, { state: 'done', closedAt: NOW - ago, closedBy: 'Tom', ...x });
  const work = [d('now', H), d('week', 7 * DAY), d('old', 20 * DAY), { ...job('no'), state: 'dismissed', closedAt: NOW - H, closedBy: 'Ann' }, job('again', { reopened: { at: NOW - 2 * H, by: 'Ann' } })];
  const findings = [{ id: 'R1:safety-stops:20270101', answer: 'wrong', at: NOW - H, by: 'Ann', why: 'We tested it' }, { id: 'R1:x:20260101', answer: 'wrong', at: NOW - 3 * DAY }];
  const g = groupsOf(inbox({ now: NOW }), { work, findings, me: 'Ann', now: NOW });
  assert.deepEqual(g.recent.map(x => [x.key, x.did]), [['task:now', 'closed'], ['task:no', 'dismissed'], ['finding:R1:safety-stops:20270101', 'wrong'], ['task:again', 'reopened']]);
  assert.deepEqual([ids(g).completed, ids(g).older], [['task:week'], ['task:old']]);
});
test('opening a task again says who and when', () => {
  assert.deepEqual(reopenTask([job('a', { state: 'done', closedAt: NOW })], 'a', { by: 'Ann', now: NOW })[0].reopened, { by: 'Ann', at: NOW });
  assert.equal('reopened' in reopenTask([job('a', { state: 'done', closedAt: NOW })], 'a')[0], false);
});
test('the filter lives in the address, and an unknown value is ignored', () => {
  const f = parseInbox('#/tasks?urgency=now&due=week&who=Tom&from=nonsense&item=R1%3ASafety%20stops');
  assert.deepEqual(f, { urgency: 'now', who: 'Tom', due: 'week', item: 'R1:Safety stops' });
  assert.deepEqual(parseInbox(`#/tasks${inboxQuery(f)}`), f); assert.equal(inboxQuery({}), '');
});
test('the date filter reads the due date; no date is never late', () => {
  const day = n => new Date((NOW + n * DAY) * 1000).toISOString().slice(0, 10), on = (due, f) => passesInbox({ key: 'task:a', task: job('a', { due }) }, { due: f }, NOW);
  assert.deepEqual([on(day(-2), 'late'), on(day(0), 'late'), on(day(0), 'today'), on(day(5), 'week'), on(day(9), 'week'), on('', 'late'), on('', 'none')], [true, false, true, true, false, false, true]);
  assert.equal(passesInbox({ key: 'R1:Safety stops', item: { ...issue, source: 'check' } }, { from: 'robots', urgency: 'now' }, NOW), true);
  assert.equal(passesInbox({ key: 'finding:x', did: 'wrong' }, { who: 'Tom' }, NOW), false);
});
test('undo puts back what one press changed, and leaves what others did since', () => {
  const a = job('a'), was = [a, job('b')], after = [job('new'), { ...a, state: 'done' }, was[1]], later = [job('else'), ...after];
  assert.deepEqual(undoOf(was, after)(later).map(t => [t.id, t.state]), [['else', 'open'], ['a', 'open'], ['b', 'open']]);
  assert.equal(undoOf(was, was), null);
});

test('the inbox opens on what a role acts on first, and keeps every group', () => {
  assert.equal(groupOrder('owner')[0], 'approval');
  assert.equal(groupOrder('technician')[0], 'todo');
  for (const role of ['manager', 'viewer', undefined]) assert.deepEqual(groupOrder(role), ['attention', 'approval', 'todo', 'progress', 'recent']);
  for (const role of ['owner', 'technician']) assert.deepEqual([...groupOrder(role)].sort(), [...groupOrder()].sort());
});
