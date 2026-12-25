import test from 'node:test';
import assert from 'node:assert/strict';
import { addTask, approve, closeTask, dismiss, recordRepair, reopenTask, workView } from './work.mjs';
import { STAGES, stageOf, stageNote, approveJob, startJob, checkJob, tickStep, setDetail, detailOf, stepsLeft, verdictOf, keepVerdicts, filterKeys, parseFilter, filterQuery, passes, JOBS_BYTES } from './jobs.mjs';
import { ledger } from './ledger.mjs';

const now = 1_800_000_000, by = { by: 'Ana', now };
const one = (extra = {}, detail = {}) => { const list = addTask([], { title: 'Clean the fixture', ...extra }, by); return setDetail(list, list[0].id, detail); };
const at = (list, v) => stageOf(list[0], v);

test('a job goes from New to Completed, one recorded fact at a time', () => {
  assert.deepEqual(STAGES.map(s => s[1]), ['New', 'Approved', 'Assigned', 'In progress', 'Awaiting verification', 'Did not hold', 'Completed']);
  let l = one({}, { waits: true, check: true }); const id = l[0].id;
  assert.equal(at(l), 'new');
  l = approveJob(l, id, { by: 'Ben', now: now + 1 }); assert.equal(at(l), 'approved'); assert.deepEqual(l[0].approved, { at: now + 1, by: 'Ben' });
  l = setDetail(l, id, { owner: ' Tom ' }); assert.equal(at(l), 'assigned'); assert.equal(l[0].owner, 'Tom');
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
  assert.throws(() => setDetail(l, id, { owner: 'Tom' }), /closed/i);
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
  assert.equal(stageOf(work[0], 'still'), 'missed', 'a repair that did not hold is not waiting for anything'); assert.match(stageNote(work[0], 'still'), /still show/);
  assert.equal(stageOf(work[0], 'unknown'), 'verify'); assert.match(stageNote(work[0], 'unknown'), /can't tell/);
  assert.equal(stageOf(work[0], 'fixed'), 'done'); assert.equal(stageNote(work[0], 'fixed'), 'The readings held');
  assert.equal(recordRepair({}, { serial: 'R1', checks: ['Grip time'], what: 'Cleaned', at: now, tested: true }, by).fixes[0].tested, true);
  assert.equal('tested' in recordRepair({}, { serial: 'R1', checks: ['Grip time'], what: 'Cleaned', at: now }, by).fixes[0], false);
});

test('the readings\' answer for a task comes from the record of that problem', () => {
  const t = { id: 'x', issue: 'R1:Grip time', state: 'done', closedAt: now };
  const f = (from, state, status, task = 'x') => ({ subject: 'R1', check: 'Grip time', from, state, repairs: [{ at: now, task }], steps: { checked: status ? { status } : null } });
  assert.equal(verdictOf(t, []), null);
  assert.equal(verdictOf(t, [f(now - 100, 'checking')]), 'checking');
  assert.equal(verdictOf(t, [f(now - 100, 'fixed', 'fixed'), f(now + 100, 'new', null, 'other')]), 'fixed', 'a later problem of the same check does not answer for it');
  assert.equal(verdictOf(t, [f(now - 100, 'still', 'better')]), 'still');
  assert.equal(verdictOf({ ...t, issue: undefined }, [f(now - 100, 'fixed', 'fixed')]), null);
  // A state this rule does not know, or an unsure repair, is never held; and a "held" written before is taken back.
  const unsure = { ...f(now - 100, 'fixed', 'fixed'), unsure: { at: null } };
  for (const x of [unsure, f(now - 100, 'something new', 'fixed')]) assert.equal(verdictOf(t, [x]), 'unsure');
  assert.equal(verdictOf(t, [{ ...f(now - 100, 'fixed', 'fixed'), returned: { at: now } }]), 'still');
  const held = { ...t, checked: { at: now, by: 'Halberd', read: true } };
  assert.equal(stageOf(held, 'unsure'), 'verify'); assert.equal(stageNote(held, 'unsure'), 'Not known if it held');
  const [back] = keepVerdicts([held], [unsure]); assert.equal(back.checked, undefined); assert.equal(back.unchecked, true);
});

// The findings record itself, on made-up hours: 'bad' hours are flagged and run slow.
const T0 = now - 400 * 3600, HOUR = 3600;
const hour = (i, bad, flag = bad) => { const from = T0 + i * HOUR, cycle = bad ? 66 : 60, cycles = Array.from({ length: Math.floor(HOUR * 0.9 / cycle) }, (_, k) => [from + k * cycle, cycle, 1, 5, 3, 1, 0.3, 0.2]);
  return { periodFrom: new Date(from * 1000).toISOString(), periodTo: new Date((from + HOUR) * 1000).toISOString(), robot: { serial: 'R1' }, findings: [{ check: 'Grip time', level: flag ? 'act' : 'ok', detail: flag ? 'slow' : 'normal' }],
    summary: { v: 1, from, to: from + HOUR, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: 0.9, stops: [], programStops: [], maxTemperature: [30, 30, 30, 30, 30, 30], payloadKg: 1, grips: cycles.map(() => bad ? 0.32 : 0.2), cycles } }; };
const span = (a, b, bad, flag) => Array.from({ length: b - a }, (_, k) => hour(a + k, bad, flag));
const record = (hours, work, fixes = []) => ledger({ arms: [{ id: 'R1', name: 'Cell 1', hours, events: [], weekly: [], base: { cycleSeconds: 60 } }], work, fixes, now: Date.parse(hours.at(-1).periodTo) / 1000 });
const job = (work, title, at) => addTask(work, { title, issue: 'R1:Grip time' }, { by: 'Ana', now: at });
const repair = (work, fixes, what, at) => recordRepair({ work, fixes }, { serial: 'R1', checks: ['Grip time'], l: 'act', what, at }, { by: 'Ana', now: at });

test('only the repair a job was closed for is judged: a later one that holds does not close an earlier one as held', () => {
  let { work, fixes } = repair(job([], 'First', T0 + 80 * HOUR), [], 'Cleaned', T0 + 102 * HOUR);
  const bad = [...span(0, 72, false), ...span(72, 162, true)], f1 = record(bad, work, fixes);
  assert.equal(verdictOf(work[0], f1), 'still');
  ({ work, fixes } = repair(job(work, 'Second', T0 + 150 * HOUR), fixes, 'Replaced a part', T0 + 162 * HOUR));
  const f2 = record([...bad, ...span(162, 222, false)], work, fixes), second = work.find(t => t.title === 'Second'), first = work.find(t => t.title === 'First');
  assert.equal(f2.find(f => f.repairs.length).state, 'fixed');
  assert.equal(verdictOf(second, f2), 'fixed'); assert.equal(verdictOf(first, f2), 'followed');
  const kept = keepVerdicts(work, f2), k = title => kept.find(t => t.title === title);
  assert.equal(k('Second').checked.read, true); assert.equal(k('First').checked, undefined); assert.equal(k('First').missed, 'followed'); assert.equal('unchecked' in k('First'), false);
  assert.equal(stageOf(k('First')), 'missed'); assert.equal(stageNote(k('First')), 'Followed by another repair');
});

test('a normal learned from the faulty days never counts, and what was said is kept when the readings are gone', () => {
  const { work, fixes } = repair(job([], 'Grip', T0 + 80 * HOUR), [], 'Cleaned', T0 + 102 * HOUR);
  // The good days have dropped off: the loaded hours start in the fault, and after the repair nothing is flagged.
  const late = [...span(72, 102, true), ...span(102, 162, true, false)];
  const f = record(late, work, fixes), since = T0 + 72 * HOUR;
  assert.equal(f.find(x => x.repairs.length).state, 'fixed', 'the record can only compare with what is loaded');
  assert.equal(verdictOf(work[0], f, { since }), 'unknown');
  assert.equal(keepVerdicts(work, f, { since }), work, 'nothing is written');
  assert.equal(verdictOf(work[0], record([...span(0, 72, false), ...span(72, 102, true), ...span(102, 162, false)], work, fixes), { since: id => (assert.equal(id, 'R1'), T0) }), 'fixed');
  // Written while the readings were there, it stays, and says they are gone.
  const held = keepVerdicts(work, record([...span(0, 72, false), ...span(72, 102, true), ...span(102, 162, false)], work, fixes), { since: T0 });
  assert.equal(stageNote(held[0], null, { since: T0 + 200 * HOUR }), 'The readings held. Those readings are no longer loaded');
  // The record turns to still (it came back): the task stops saying it held, and says so for good.
  const back = keepVerdicts(held, record([...span(0, 72, false), ...span(72, 102, true), ...span(102, 162, false)], held, fixes).map(x => ({ ...x, state: 'still' })), { since: T0 });
  assert.equal(back[0].checked, undefined); assert.equal(back[0].missed, 'still'); assert.match(stageNote(back[0]), /did not hold/i);
  assert.equal('missed' in reopenTask(back, back[0].id)[0], false);
});

test('a task about a finding waits for the readings however it is closed', () => {
  const l = job([], 'Grip', now); const done = closeTask(l, l[0].id, by);
  assert.equal(done[0].unchecked, true); assert.equal(stageOf(done[0]), 'verify');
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

const big = { steps: Array(12).fill('y'.repeat(80)).join('\n'), safety: 'z'.repeat(160) };
const size = l => new TextEncoder().encode(JSON.stringify(l.map(t => [t.steps, t.safety, t.tools, t.parts]))).length;
test('job details are bounded, and finished jobs give theirs up, oldest first, before anyone is refused', () => {
  let l = [];
  const add = k => { l = addTask(l, { title: `J${k}` }, { by: 'A', now: now + k }); l = setDetail(l, l[0].id, big); };
  assert.throws(() => { for (let k = 0; k < 60; k++) add(k); }, /finish another job/i);
  assert.ok(size(l.slice(1)) <= JOBS_BYTES);
  const [second, first] = l.filter(t => t.title === 'J1' || t.title === 'J0');
  l = closeTask(closeTask(l, first.id, { by: 'A', now: now + 100 }), second.id, { by: 'A', now: now + 101 });
  l = setDetail(l, l[0].id, big);
  const j = title => l.find(t => t.title === title);
  assert.equal(j('J0').steps, undefined); assert.equal(j('J0').trimmed, true, 'and it says so'); assert.ok(l[0].steps);
  assert.ok(size(l) <= JOBS_BYTES + 100);
  // Over the limit already (saved another way): making a job smaller is never refused.
  const over = [...l, ...l.map((t, k) => ({ ...t, ...big, steps: [{ t: 'y'.repeat(80) }], id: `o${k}`, state: 'open' }))].map(t => t.state === 'open' ? { ...t, safety: 'z'.repeat(2000) } : t);
  assert.ok(setDetail(over, over.find(t => t.state === 'open').id, { safety: '' }));
});

test('a tick stays with its own step when two read the same', () => {
  let l = one({}, { steps: 'Check torque\nFit stop\nCheck torque', inOrder: true }); l = tickStep(l, l[0].id, 0, by);
  l = setDetail(l, l[0].id, { steps: 'Check torque\nFit stop\nCheck torque', owner: 'Tom' });
  assert.deepEqual(l[0].steps.map(s => !!s.ok), [true, false, false]);
});

test('work that waits for a check is never dropped silently, and never pushes out what was just dismissed or closed', () => {
  let l = [];
  const waits = k => { l = addTask(l, { title: `W${k}` }, { by: 'A', now: now + k }); l = setDetail(l, l[0].id, { check: true }); l = closeTask(l, l[0].id, { by: 'A', now: now + k }); };
  for (let k = 0; k < 60; k++) waits(k);
  assert.throws(() => dismiss(l, { key: 'k', title: 'T' }, { by: 'A', now: now + 100 }), /list is full/i);
  assert.throws(() => addTask(l, { title: 'One more' }, { by: 'A', now: now + 100 }), /list is full/i);
  // Settled history goes first, oldest first, and a fresh dismissal stays.
  l = checkJob(l, l.find(t => t.title === 'W5').id, { by: 'B', now: now + 101 });
  l = dismiss(l, { key: 'k', title: 'T' }, { by: 'A', now: now + 9 * 86400 });
  assert.equal(l.length, 60); assert.ok(l.some(t => t.state === 'dismissed')); assert.equal(l.some(t => t.title === 'W5'), false);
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
  const record = [{ subject: 'R1', check: 'Grip time', from: now - 100, state: 'fixed', repairs: [{ at: now, task: 'x' }], steps: { checked: { at: now + 500, status: 'fixed' } } }];
  assert.equal(verdictOf(t, record, { since: now - 100 - 3 * 86400 }), 'fixed');
  assert.equal(verdictOf(t, record, { since: now + 10 }), null, 'a real site loads only its latest weeks: later hours do not answer for an earlier repair');
  assert.match(stageNote(t, null, { since: now + 10 }), /no longer loaded/);
  assert.equal(stageOf(t), 'verify');
  const kept = keepVerdicts([t, { ...t, id: 'y', issue: 'R2:Grip time' }], record);
  assert.deepEqual(kept[0].checked, { at: now + 500, by: 'Halberd', read: true }); assert.equal('unchecked' in kept[0], false);
  assert.equal(stageOf(kept[0]), 'done'); assert.equal(stageNote(kept[0]), 'The readings held');
  assert.equal(kept[1].unchecked, true);
  const same = [{ ...t, issue: 'R2:Grip time' }]; assert.equal(keepVerdicts(same, record), same, 'nothing to keep, nothing changed');
});
