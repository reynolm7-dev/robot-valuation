import test from 'node:test';
import assert from 'node:assert/strict';
import { addTask, approve, closeTask, recordRepair, reopenTask, workView } from './work.mjs';
import { STAGES, stageOf, stageNote, approveJob, assignJob, startJob, checkJob, tickStep, setDetail, detailOf, stepsLeft, verdictOf, keepVerdicts, filterKeys, parseFilter, filterQuery, passes, JOBS_BYTES } from './jobs.mjs';

const now = 1_800_000_000, by = { by: 'Ana', now };
const one = (extra = {}, detail = {}) => { const list = addTask([], { title: 'Clean the fixture', ...extra }, by); return setDetail(list, list[0].id, detail); };
const at = (list, v) => stageOf(list[0], v);

test('a job goes from New to Completed, one recorded fact at a time', () => {
  assert.deepEqual(STAGES.map(s => s[1]), ['New', 'Approved', 'Assigned', 'In progress', 'Awaiting verification', 'Completed']);
  let l = one({}, { waits: true, check: true }); const id = l[0].id;
  assert.equal(at(l), 'new');
  l = approveJob(l, id, { by: 'Ben', now: now + 1 }); assert.equal(at(l), 'approved'); assert.deepEqual(l[0].approved, { at: now + 1, by: 'Ben' });
  l = assignJob(l, id, ' Tom '); assert.equal(at(l), 'assigned'); assert.equal(l[0].owner, 'Tom');
  l = startJob(l, id, { by: 'Tom', now: now + 2 }); assert.equal(at(l), 'progress'); assert.deepEqual(l[0].started, { at: now + 2, by: 'Tom' });
  l = closeTask(l, id, { by: 'Tom', now: now + 3 }); assert.equal(at(l), 'verify', 'done is not checked');
  assert.match(stageNote(l[0]), /someone to check/i);
  l = checkJob(l, id, { by: 'Ana', now: now + 4 }); assert.equal(at(l), 'done'); assert.deepEqual(l[0].checked, { at: now + 4, by: 'Ana' });
  assert.equal(stageNote(l[0]), 'Checked by Ana');
  l = reopenTask(l, id); assert.equal(at(l), 'progress'); assert.equal('checked' in l[0] || 'unchecked' in l[0], false);
});

test('a step can\'t be skipped', () => {
  let l = one({}, { waits: true }); const id = l[0].id;
  assert.throws(() => startJob(l, id, by), /approve/i);
  assert.throws(() => closeTask(l, id, by), /approve/i);
  assert.throws(() => checkJob(l, id, by), /not been marked done/i);
  l = approveJob(l, id, by);
  assert.throws(() => approveJob(l, id, by), /already approved/i);
  assert.throws(() => checkJob(l, id, by), /not been marked done/i);
  l = startJob(l, id, by); assert.equal(l[0].owner, 'Ana', 'whoever starts it has it');
  assert.throws(() => startJob(l, id, by), /already started/i);
  l = closeTask(l, id, by);
  assert.equal(at(l), 'done', 'no check was asked for, so done is the end');
  assert.throws(() => checkJob(l, id, by), /nothing waits/i);
  assert.throws(() => startJob(l, id, by), /closed/i);
  assert.throws(() => assignJob(l, id, 'Tom'), /closed/i);
});

test('tasks saved before this keep their meaning', () => {
  const open = { id: 'a', title: 'A', source: 'person', by: 'Ana', at: now, state: 'open', owner: '' };
  assert.equal(stageOf(open), 'approved'); assert.equal(stageOf({ ...open, owner: 'Tom' }), 'assigned');
  const done = { ...open, state: 'done', closedBy: 'Tom', closedAt: now };
  assert.equal(stageOf(done), 'done'); assert.equal(stageNote(done), '', 'and nothing says it was checked');
  assert.equal(stageOf(approve([], { key: 'k', title: 'T' }, by)[0]), 'approved');
});

test('a repair is checked by the readings: done is awaiting, and only held readings complete it', () => {
  let work = addTask([], { title: 'Check the gripper', issue: 'R1:Grip time' }, by);
  work = recordRepair({ work }, { serial: 'R1', checks: ['Grip time'], what: 'Cleaned', at: now, tested: true }, by).work;
  assert.equal(stageOf(work[0]), 'verify');
  assert.match(stageNote(work[0]), /readings/);
  assert.equal(stageOf(work[0], 'checking'), 'verify');
  assert.equal(stageOf(work[0], 'still'), 'verify'); assert.match(stageNote(work[0], 'still'), /still show/);
  assert.equal(stageOf(work[0], 'fixed'), 'done'); assert.equal(stageNote(work[0], 'fixed'), 'The readings held');
  assert.equal(recordRepair({}, { serial: 'R1', checks: ['Grip time'], what: 'Cleaned', at: now, tested: true }, by).fixes[0].tested, true);
  assert.equal('tested' in recordRepair({}, { serial: 'R1', checks: ['Grip time'], what: 'Cleaned', at: now }, by).fixes[0], false);
});

test('the readings\' answer for a task comes from the record of that problem', () => {
  const t = { id: 'x', issue: 'R1:Grip time', state: 'done', closedAt: now };
  const f = (from, state, status) => ({ subject: 'R1', check: 'Grip time', from, state, steps: { done: { at: now }, checked: status ? { status } : null } });
  assert.equal(verdictOf(t, []), null);
  assert.equal(verdictOf(t, [f(now - 100, 'checking')]), 'checking');
  assert.equal(verdictOf(t, [f(now - 100, 'fixed', 'fixed'), f(now + 100, 'new')]), 'fixed', 'a later problem of the same check does not answer for it');
  assert.equal(verdictOf(t, [f(now - 100, 'still', 'better')]), 'still');
  assert.equal(verdictOf({ ...t, issue: undefined }, [f(now - 100, 'fixed', 'fixed')]), null);
});

test('a checklist, tools, parts, a safety note and the expected time, kept short', () => {
  const d = detailOf({ steps: ' Lock out \n\nFit the  regulator\n' + 'x\n'.repeat(20), tools: 'Spanner '.repeat(40), parts: 'Regulator', safety: 'Air off first', mins: '45', pri: '1', inOrder: 'on' });
  assert.equal(d.steps.length, 12); assert.deepEqual(d.steps.slice(0, 2), [{ t: 'Lock out' }, { t: 'Fit the regulator' }]);
  assert.equal(d.tools.length, 120); assert.equal(d.mins, 45); assert.equal(d.pri, 1); assert.equal(d.inOrder, true);
  assert.deepEqual(detailOf({ steps: '', tools: ' ', mins: '', pri: '2' }), {}, 'nothing typed, nothing stored');
  assert.throws(() => detailOf({ mins: '-1' }), /minutes/i);
  let l = one({}, { steps: 'A\nB' }); l = tickStep(l, l[0].id, 1, by);
  l = setDetail(l, l[0].id, { steps: 'B\nC', owner: 'Tom', due: '2027-01-05' });
  assert.deepEqual(l[0].steps.map(s => [s.t, !!s.ok]), [['B', true], ['C', false]], 'a tick stays with its step');
  assert.equal(l[0].owner, 'Tom'); assert.equal(l[0].due, '2027-01-05');
  l = setDetail(l, l[0].id, { steps: '' }); assert.equal('steps' in l[0], false);
});

test('a step waits for the one before it when the job says so, and the job is not done before them', () => {
  let l = one({}, { steps: 'Lock out\nFit\nTest', inOrder: true }); const id = l[0].id;
  assert.throws(() => tickStep(l, id, 1, by), /Lock out/);
  assert.throws(() => closeTask(l, id, by), /Next: Lock out/);
  l = tickStep(l, id, 0, by); assert.equal(stageOf(l[0]), 'progress', 'ticking a step is work started'); assert.equal(l[0].owner, 'Ana', 'and whoever ticks it has the job'); assert.equal(stepsLeft(l[0]), 2);
  l = tickStep(l, id, 1, by);
  assert.throws(() => tickStep(l, id, 0, by, false), /later/i);
  l = tickStep(l, id, 1, by, false); assert.equal(stepsLeft(l[0]), 2);
  l = tickStep(tickStep(l, id, 1, by), id, 2, by); assert.equal(stageOf(closeTask(l, id, by)[0]), 'done');
  let free = one({}, { steps: 'A\nB' }); free = tickStep(free, free[0].id, 1, by); assert.equal(stageOf(closeTask(free, free[0].id, by)[0]), 'done', 'without an order, ticks do not hold the job');
  let n = one({}, { waits: true, steps: 'A' }); assert.throws(() => tickStep(n, n[0].id, 0, by), /approve/i);
});

test('job details are bounded so the site settings stay small', () => {
  let l = []; const big = { steps: Array(12).fill('y'.repeat(80)).join('\n'), safety: 'z'.repeat(160) };
  assert.throws(() => { for (let k = 0; k < 60; k++) { l = addTask(l, { title: `J${k}` }, { by: 'A', now: now + k }); l = setDetail(l, l[0].id, big); } }, /room/i);
  assert.ok(JSON.stringify(l.slice(1)).length <= JOBS_BYTES);
});

test('open tasks are listed by priority, then by when they are due', () => {
  let l = [];
  for (const [title, due, pri] of [['low', '2027-01-01', '3'], ['normal later', '2027-03-01', ''], ['normal soon', '2027-02-01', ''], ['high', '', '1']]) {
    l = addTask(l, { title, due }, by); l = setDetail(l, l[0].id, { pri }); }
  assert.deepEqual(workView({ items: l }).open.map(t => t.title), ['high', 'normal soon', 'normal later', 'low']);
});

test('the filter: by source, urgency, person and stage, and it lives in the address', () => {
  const k = x => filterKeys(x, { now });
  assert.deepEqual(k({ source: 'check', sev: 'crit' }), { from: 'robots', urgency: 'now', who: '', stage: 'new' });
  assert.deepEqual(k({ source: 'order', sev: 'warn', task: { owner: 'Tom', state: 'open' } }), { from: 'orders', urgency: 'soon', who: 'Tom', stage: 'assigned' });
  assert.equal(k({ source: 'george', sev: 'idea' }).urgency, 'later');
  assert.equal(k({ source: 'service', sev: 'attn' }).from, 'service');
  assert.deepEqual(k({ state: 'open', source: 'person', owner: '', at: now }), { from: 'people', urgency: 'soon', who: '', stage: 'approved' });
  assert.equal(k({ state: 'open', source: 'person', at: now, pri: 1 }).urgency, 'now');
  assert.equal(k({ state: 'open', source: 'person', at: now, due: '2020-01-01' }).urgency, 'now', 'late is urgent');
  assert.equal(k({ state: 'open', source: 'person', at: now, issue: 'order:12' }).from, 'orders');
  assert.equal(k({ state: 'open', source: 'person', at: now, issue: 'R1:Service' }).from, 'service');
  assert.equal(k({ state: 'open', source: 'halberd', at: now, issue: 'R1:Grip time', sev: 'crit' }).from, 'robots');
  const f = parseFilter('#/tasks?from=robots&who=Tom%20B&urgency=nonsense&x=1');
  assert.deepEqual(f, { from: 'robots', who: 'Tom B' });
  assert.equal(filterQuery(f), '?from=robots&who=Tom+B'); assert.equal(filterQuery({}), '');
  assert.equal(passes({ from: 'robots', urgency: 'now', who: 'Tom B', stage: 'new' }, f), true);
  assert.equal(passes({ from: 'robots', who: '' }, { who: '-' }), true, '"-" asks for what nobody has');
  assert.equal(passes({ from: 'robots', who: 'Ana' }, { who: '-' }), false);
});

test('readings that are no longer loaded settle nothing, and a verdict once seen is kept', () => {
  const t = { id: 'x', title: 'T', issue: 'R1:Grip time', state: 'done', closedAt: now, unchecked: true };
  const record = [{ subject: 'R1', check: 'Grip time', from: now - 100, state: 'fixed', steps: { checked: { at: now + 500, status: 'fixed' } } }];
  assert.equal(verdictOf(t, record, { since: now - 10 }), 'fixed');
  assert.equal(verdictOf(t, record, { since: now + 10 }), null, 'a real site loads only its latest weeks: later hours do not answer for an earlier repair');
  assert.match(stageNote(t, null, { since: now + 10 }), /no longer loaded/);
  assert.equal(stageOf(t), 'verify');
  const kept = keepVerdicts([t, { ...t, id: 'y', issue: 'R2:Grip time' }], record);
  assert.deepEqual(kept[0].checked, { at: now + 500, by: 'Halberd', read: true }); assert.equal('unchecked' in kept[0], false);
  assert.equal(stageOf(kept[0]), 'done'); assert.equal(stageNote(kept[0]), 'The readings held');
  assert.equal(kept[1].unchecked, true);
  const same = [{ ...t, issue: 'R2:Grip time' }]; assert.equal(keepVerdicts(same, record), same, 'nothing to keep, nothing changed');
});

test('a full list drops checked work before work that still waits for a check', () => {
  let l = addTask([], { title: 'Waits' }, by); l = setDetail(l, l[0].id, { check: true }); l = closeTask(l, l[0].id, by);
  for (let k = 0; k < 70; k++) { l = addTask(l, { title: `D${k}` }, { by: 'A', now: now + 1 + k }); l = closeTask(l, l[0].id, { by: 'A', now: now + 1 + k }); }
  assert.ok(l.some(t => t.title === 'Waits'));
});
