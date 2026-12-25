import test from 'node:test';
import assert from 'node:assert/strict';
import { addTask, approve, closeTask, dismiss, takeBack, recordRepair, reopenTask, workView } from './work.mjs';
import { STAGES, stageOf, stageLabel, stageNote, approveJob, startJob, checkJob, tickStep, setDetail, detailOf, stepsLeft, verdictOf, keepVerdicts, filterKeys, parseFilter, filterQuery, passes, JOBS_BYTES } from './jobs.mjs';
import { ledger, answerFinding } from './ledger.mjs';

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
  assert.equal(stageOf(held, 'unsure'), 'done'); assert.equal(stageNote(held, 'unsure'), 'The readings held');
  assert.deepEqual(keepVerdicts([held], [unsure]), [held], 'what is saved is not undone by "can\'t tell"');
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
  const back = keepVerdicts(held, record([...span(0, 72, false), ...span(72, 102, true), ...span(102, 162, false)], held, fixes).map(x => ({ ...x, returned: { at: null } })), { since: T0 });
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

test('recent history is given up before anyone is refused, and a refusal names a way out that works', () => {
  const day = 86400, at = n => ({ by: 'A', now: now + n });
  let l = job([], 'Repair', now - 9 * day); l = closeTask(l, l[0].id, at(-9 * day));
  for (let k = 0; k < 59; k++) l = dismiss(l, { key: `k${k}`, title: `T${k}` }, at(-20 * day + k));
  for (const next of [addTask(l, { title: 'New' }, at(0)), dismiss(l, { key: 'n', title: 'N' }, at(0)), approve(l, { key: 'm', title: 'M' }, at(0))]) {
    assert.equal(next.length, 60); assert.ok(next.some(t => t.title === 'Repair'), 'the waiting repair stays'); assert.equal(next.some(t => t.key === 'k0'), false, 'the oldest goes'); }
  // Nothing but open and waiting work: refused, and each way the message names makes room.
  let full = addTask([], { title: 'Mine' }, at(0)); full = addTask(full, { title: 'Checked by hand' }, at(1)); full = setDetail(full, full[0].id, { check: true }); full = closeTask(full, full[0].id, at(2));
  for (let k = 0; k < 58; k++) { full = addTask(full, { title: `R${k}`, issue: `R${k}:Grip time` }, at(3 + k)); full = closeTask(full, full[0].id, at(3 + k)); }
  assert.equal(full.length, 60);
  assert.throws(() => addTask(full, { title: 'More' }, at(100)), /finish a task you added.*under To check or Done.*Put back/is);
  const add = list => addTask(list, { title: 'More' }, at(100)), id = title => full.find(t => t.title === title).id;
  assert.ok(add(closeTask(full, id('Mine'), at(99))));
  assert.ok(add(checkJob(full, id('Checked by hand'), at(99))));
  assert.ok(add(takeBack(reopenTask(full, id('R0')), id('R0'))));
});

// A repair made at hour 102 on a fault flagged from hour 72.
const failing = () => repair(job([], 'Grip', T0 + 80 * HOUR), [], 'Cleaned', T0 + 102 * HOUR);
const good = span(0, 72, false), stillBad = [...good, ...span(72, 162, true)];

test('a failed repair stays failed when another is approved or the finding is left', () => {
  let { work, fixes } = failing();
  const again = job(work, 'Again', T0 + 161 * HOUR), f = record(stillBad, again, fixes);
  assert.equal(f.find(x => x.repairs.length).state, 'approved');
  assert.equal(verdictOf(work[0], f), 'still');
  assert.equal(verdictOf(work[0], record(stillBad, work, fixes).map(x => ({ ...x, state: 'left' }))), 'still');
});

test('neither answer is saved before the first check is complete', () => {
  let { work, fixes } = failing();
  const slow = [...good, ...span(72, 116, true)], first = record([...slow, ...span(116, 128, false)], work, fixes);
  assert.equal(verdictOf(work[0], first, { since: T0 }), 'still', 'the first day says still');
  assert.equal(keepVerdicts(work, first, { since: T0 }), work);
  const full = record([...slow, ...span(116, 160, false)], work, fixes);
  assert.equal(keepVerdicts(work, full, { since: T0 })[0].checked?.read, true);
});

test('a repair the record can\'t judge is never saved as failed, whatever state it is in', () => {
  const { work, fixes } = failing();
  const f = record(stillBad, work, fixes).map(x => ({ ...x, unsure: { at: null, why: 'sign' } }));
  assert.equal(f[0].state, 'still');
  assert.equal(verdictOf(work[0], f), 'unsure');
  assert.equal(keepVerdicts(work, f), work);
});

// One confirmed finding, read every day to day 90 as a real site loads it: hourly readings for 42 days, stops for 14.
// Eight running hours a day, ten cycles an hour. The repair is on day 9 and Tasks is saved on every day after it is
// written down.
const D0 = Date.parse('2027-03-01T06:00:00Z') / 1000, DAYS = 86400;
const stamped = at => new Date(at * 1000).toISOString();
function shift(day, k, bad, stops) {
  const from = D0 + day * DAYS + k * 3600, cycle = bad ? 396 : 360, cycles = Array.from({ length: bad ? 9 : 10 }, (_, i) => [from + i * cycle, cycle, 1, 5, 3, 1, 0.3, 0.2]);
  return { periodFrom: stamped(from), periodTo: stamped(from + 3600), robot: { serial: 'R1' }, findings: [{ check: 'Grip time', level: bad ? 'act' : 'ok', detail: bad ? 'slow' : 'normal' }],
    summary: { v: 1, from, to: from + 3600, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: 0.9, stops: stops.filter(s => s.at >= from && s.at < from + 3600).map(s => ({ at: s.at, kind: s.kind })),
      programStops: [], maxTemperature: [30, 30, 30, 30, 30, 30], payloadKg: 1, grips: cycles.map(() => bad ? 0.32 : 0.2), cycles } };
}
const halt = day => ({ at: D0 + day * DAYS + 600, kind: 'Protective stop', seconds: 30, signs: [{ kind: 'current', joint: 'Elbow' }], id: `s${day}` });
// kind 'twice': the stop is back on day 14, soon enough to be the same problem; 'spare': it is not. Either way a second repair is recorded on day 15, and
// Tasks is not saved on day 14.
function story(kind, lag) {
  const again = kind === 'twice' || kind === 'spare', stops = ({ stops: [4, 5, 6, 25, 26, 27], twice: [6, 7, 8, 14], spare: [6, 7, 8] }[kind] || []).map(halt), check = stops.length ? 'Safety stops' : 'Grip time', bad = day => !stops.length && day >= 4 && (day < 9 || kind === 'failed');
  const all = Array.from({ length: 90 }, (_, day) => Array.from({ length: 8 }, (_, k) => shift(day, k, bad(day), stops))).flat();
  const repairedAt = D0 + 9 * DAYS - 3600, written = repairedAt + lag;
  let work = addTask([], { title: 'Repair', issue: `R1:${check}` }, { by: 'Ana', now: D0 + 8 * DAYS }), fixes = [], stored = [], stage = null, settled = null;
  const seen = [];
  for (let day = 8; day <= 90; day++) {
    const now = D0 + day * DAYS + 12 * 3600, since = Math.max(D0, now - 42 * DAYS), stopsSince = now - 14 * DAYS;
    const hours = all.filter(h => Date.parse(h.periodFrom) / 1000 >= since && Date.parse(h.periodTo) / 1000 <= now);
    if (!fixes.length && now >= written) ({ work, fixes } = recordRepair({ work, fixes }, { serial: 'R1', checks: [check], l: 'act', what: 'Cleaned', at: repairedAt }, { by: 'Ana', now: written }));
    if (again && fixes.length === 1 && day === 15) ({ work, fixes } = recordRepair({ work, fixes }, { serial: 'R1', checks: [check], l: 'act', what: 'Replaced a part', at: now - 3600 }, { by: 'Ana', now }));
    const list = ledger({ arms: [{ id: 'R1', name: 'Cell 1', hours, events: [], weekly: [], base: { cycleSeconds: 360 }, stories: stops.filter(s => s.at >= stopsSince && s.at <= now), stopsSince, hoursSince: now - 42 * DAYS }], work, fixes, stored, now });
    if (day === 8) stored = answerFinding([], list[0], { answer: 'right', cause: 'Loose', by: 'Ann', now }, list);
    if (!fixes.length || (again && day === 14)) continue;
    const opts = { since: () => since, stopsSince };
    work = keepVerdicts(work, list, opts);
    const t = work[0], next = stageOf(t, verdictOf(t, list, opts) || 'unknown'), at = `${kind}, ${lag / 3600} h late, day ${day}`;
    if (settled) assert.ok(next === stage || (stage === 'done' && next === 'missed'), `${at}: ${stage} became ${next}`);
    if (settled) assert.ok(t.checked || t.missed, `${at}: the saved answer was lost`);
    stage = next; if (t.checked || t.missed) { settled = true; seen.push(next); }
  }
  return { first: seen[0], last: seen.at(-1) };
}

test('once a repair is settled its answer only ever turns from held to did not hold, to day 90', () => {
  for (const lag of [0, 8 * 3600, 3 * DAYS]) {
    assert.deepEqual(story('held', lag), { first: 'done', last: 'done' }, `held, ${lag}`);
    assert.deepEqual(story('failed', lag), { first: 'missed', last: 'missed' }, `failed, ${lag}`);
    assert.deepEqual(story('stops', lag), { first: 'done', last: 'missed' }, `stops, ${lag}`);
  }
  assert.deepEqual(story('twice', 0), { first: 'done', last: 'missed' }, 'it came back and was repaired again before anyone saved');
  assert.deepEqual(story('spare', 0), { first: 'done', last: 'done' }, 'a second repair with nothing seen since the first does not undo it');
});

test('a task saved before jobs reads Done, never Completed: nobody asked whether its repair held, and a reopened job forgets what it gave up', () => {
  const old = { id: 'o', title: 'O', issue: 'R1:Grip time', state: 'done', closedAt: now };
  assert.equal(stageOf(old, 'unsure'), 'done');
  assert.equal(stageLabel(old), 'Done');
  assert.equal(stageLabel({ ...old, checked: { by: 'Ann', at: now } }), 'Completed'); assert.equal(stageLabel({ ...old, unchecked: true }, 'fixed'), 'Completed'); assert.equal(stageLabel({ ...old, unchecked: true }, 'still'), 'Did not hold');
  assert.equal(stageLabel({ ...old, issue: undefined }), 'Completed', 'a task with nothing to check is simply completed');
  assert.equal('trimmed' in reopenTask([{ ...old, trimmed: true }], 'o')[0], false);
});
