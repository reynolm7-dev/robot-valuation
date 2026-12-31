import test from 'node:test';
import { demoApprovals } from './approvals-demo.mjs';
import assert from 'node:assert/strict';
import { levelOf, LEVELS, whoCanApprove, recordOf, noteOf, subjectFor, earlierOn, moneyLine, asksFor, waitingFor, decisions, sentBack, attention, requestFor, refOf, withCost } from './approvals.mjs';
import { approve, dismiss, closeTask } from './work.mjs';

const NOW = 1_800_000_000;

test('automatic work, approvals and the things Halberd never offers each have their own level', () => {
  for (const k of ['sort', 'report', 'reminder', 'record']) assert.equal(levelOf(k), 'auto', k);
  for (const k of ['repair', 'purchase', 'schedule', 'time', 'job']) assert.equal(levelOf(k), 'ask', k);
  for (const k of ['machine-setting', 'safety-setting', 'command', 'Safety setting', 'machine settings', 'robot-command']) assert.equal(levelOf(k), 'never', k);
  assert.deepEqual(Object.keys(LEVELS), ['auto', 'ask', 'never']);
});
test('an unknown kind needs approval', () => { assert.equal(levelOf('something-new'), 'ask'); assert.equal(levelOf(''), 'ask'); assert.equal(levelOf(undefined), 'ask'); });
test('the money limit: at it is still automatic, a cent over it needs a yes', () => {
  assert.equal(levelOf('report', { eur: 50 }, { limit: 50 }), 'auto');
  assert.equal(levelOf('report', { eur: 50.01 }, { limit: 50 }), 'ask');
  assert.equal(levelOf('report', { eur: 0 }), 'auto');
  assert.equal(levelOf('report', { eur: 1 }), 'ask');   // the rule as it stands: anything that costs money
  assert.equal(levelOf('command', { eur: 0 }, { limit: 1e9 }), 'never');
});
test('who may decide is said plainly: every member, until there are roles', () => { assert.match(whoCanApprove(), /Every member of this site can approve/); assert.match(whoCanApprove(), /no roles yet/); });

const REQ = { kind: 'purchase', title: 'Buy a spare regulator', why: 'The last one stuck', affects: 'Cell 1', eur: 165, basis: 'the supplier\'s price', effect: 'A person orders it', subject: 'robot:1', evidence: [] };
test('a decision is saved with what was asked, what was answered and why', () => {
  assert.deepEqual(recordOf(REQ, { answer: 'yes' }), { kind: 'purchase', title: 'Buy a spare regulator', subject: 'robot:1', answer: 'yes', why: '', eur: 165, basis: 'the supplier\'s price', asked: 'The last one stuck', effect: 'A person orders it' });
  assert.equal(recordOf({ ...REQ, eur: undefined, basis: undefined, ref: '1:Grip time' }, { answer: 'no', why: '  Not now ' }).eur, null);
  assert.equal(recordOf({ ...REQ, ref: '1:Grip time' }, { answer: 'no', why: '  Not now ' }).why, 'Not now');
  assert.equal(recordOf({ ...REQ, ref: '1:Grip time' }, { answer: 'yes' }).ref, '1:Grip time');
});
test('rejecting and asking for changes need a reason, and nothing not offered can be approved', () => {
  assert.throws(() => recordOf(REQ, { answer: 'no', why: ' ' }), /why/i);
  assert.throws(() => recordOf(REQ, { answer: 'changes' }), /what should change/i);
  assert.throws(() => recordOf(REQ, { answer: 'maybe' }), /approve/i);
  assert.throws(() => recordOf({ ...REQ, kind: 'safety-setting' }, { answer: 'yes' }), /not offered/i);
});
test('the line in the activity log fits it and says which way it went', () => {
  assert.equal(noteOf(REQ, { answer: 'yes' }), 'Approved: Buy a spare regulator');
  assert.equal(noteOf(REQ, { answer: 'no', why: 'Too dear' }), 'Rejected: Buy a spare regulator. Too dear');
  assert.equal(noteOf(REQ, { answer: 'changes', why: 'Get two prices' }), 'Changes asked: Buy a spare regulator. Get two prices');
  assert.ok(noteOf({ title: 'x'.repeat(200) }, { answer: 'yes' }).length <= 120);
});
test('the activity log takes only a robot, a job or the site', () => {
  assert.equal(subjectFor('robot:2023'), 'robot:2023'); assert.equal(subjectFor('job:J-1'), 'job:J-1');
  assert.equal(subjectFor('stock:bolt'), 'site'); assert.equal(subjectFor(undefined), 'site'); assert.equal(subjectFor('robot:m:lathe'), 'site');
});
test('cost is shown with its basis, and a missing one is not made up', () => {
  assert.equal(moneyLine(1650, 'the supplier\'s price'), '€1,650, from the supplier\'s price');
  assert.equal(moneyLine(0, 'work the team does itself'), '€0, from work the team does itself');
  assert.equal(moneyLine(20, ''), '€20, with no basis given');
  assert.equal(moneyLine(null), 'No cost given');
});
test('earlier decisions are those about the same thing, newest first', () => {
  const r = [{ id: 'a', kind: 'purchase', title: 'Buy a spare regulator', subject: 'robot:1', at: 10 }, { id: 'b', kind: 'repair', title: 'Other', subject: 'robot:1', at: 30 },
    { id: 'c', kind: 'purchase', title: 'Else', subject: 'robot:2', at: 40 }, { id: 'd', kind: 'purchase', title: 'Buy a spare regulator', subject: 'site', at: 50 }];
  assert.deepEqual(earlierOn(r, REQ).map(x => x.id), ['d', 'b', 'a']);
  assert.deepEqual(earlierOn(r, { title: 'New', subject: 'site' }), []);
  assert.deepEqual(earlierOn(r, REQ, 1).map(x => x.id), ['d']);
});
test('what waits for a yes is what asks to be answered, approved or decided again', () => {
  const items = [{ id: '1:Grip time', stands: 'new' }, { id: '1:Cycle time', stands: 'confirmed' }, { id: '1:Vacuum', stands: 'approved' }, { id: '2:Vacuum', stands: 'still' }, { id: 'g', source: 'george' }, { id: '1:service', source: 'service' }, { id: '1:Grip time', stands: 'new' }];
  assert.deepEqual(items.map(asksFor), ['answer', 'approve', null, 'again', 'approve', null, 'answer']);
  assert.equal(asksFor({ id: 'quotes:approve:q:v1', source: 'quotes', sev: 'warn', title: 'A quote waits for approval', href: '#/orders/quotes/q' }), 'open');
  const w = waitingFor(items, [{ id: 'r', answer: 'changes', ref: '1:Cycle time', why: 'Do it Friday', at: 9 }]);
  assert.deepEqual(w.map(x => x.item.id), ['1:Grip time', '1:Cycle time', '2:Vacuum', 'g']);
  assert.equal(w[1].changes.why, 'Do it Friday');
  // A later yes settles the request for changes.
  assert.equal(waitingFor(items, [{ id: 'r', answer: 'changes', ref: '1:Cycle time', at: 9 }, { id: 's', answer: 'yes', ref: '1:Cycle time', at: 12 }])[1].changes, null);
});

const finding = { id: '1:Grip time:20261201', subject: '1', name: 'Cell 1', title: 'The gripper is slow', check: 'Grip time', state: 'approved', steps: { approved: { at: 1000, by: 'Plant manager', task: 't1' } } };
test('every decision is listed once, wherever it was noted', () => {
  const work = [{ id: 't1', source: 'person', state: 'open', by: 'Plant manager', at: 1000, issue: '1:Grip time', title: 'The gripper is slow, Cell 1' },
    { id: 't2', source: 'halberd', state: 'open', by: 'Ann', at: 2000, title: 'Move the job', href: '#/job/J1' },
    { id: 't3', source: 'halberd', state: 'dismissed', by: 'Ann', at: 3000, reason: 'Not now', title: 'Clean the cell' },
    { id: 't4', source: 'person', state: 'open', by: 'Ann', at: 3500, title: 'Order gloves' }];
  const records = [{ id: 'r1', kind: 'repair', title: 'Repair Cell 1', ref: '1:Grip time', answer: 'yes', by: 'Plant manager', at: 1002, eur: 165, basis: 'quote', subject: 'robot:1' }];
  const list = decisions({ records, work, findings: [finding] });
  assert.deepEqual(list.map(d => [d.title, d.answer, d.who]), [['Clean the cell', 'no', 'Ann'], ['Move the job', 'yes', 'Ann'], ['The gripper is slow, Cell 1', 'yes', 'Plant manager']]);
  assert.equal(list[2].eur, 165); assert.equal(list[2].basis, 'quote'); assert.equal(list[0].why, 'Not now');
  assert.deepEqual(list[2].about, { kind: 'finding', id: '1:Grip time:20261201' });
  assert.deepEqual(list[1].about, { kind: 'task', id: 't2' });
});
test('a finding left or called no problem is a no, with the reason', () => {
  const list = decisions({ findings: [{ ...finding, steps: {}, left: { why: 'New one ordered', by: 'Bo', at: 50 } }, { ...finding, id: 'x', steps: {}, wrong: { why: 'It is meant to', by: 'Cy', at: 60 } }] });
  assert.deepEqual(list.map(d => [d.answer, d.why, d.who]), [['no', 'It is meant to', 'Cy'], ['no', 'New one ordered', 'Bo']]);
});
test('a request sent back for changes needs a person until it is decided', () => {
  const r = [{ id: 'a', kind: 'purchase', title: 'Buy it', answer: 'changes', why: 'Two prices', by: 'Ann', at: 5, subject: 'site' }, { id: 'b', title: 'Other', answer: 'changes', why: 'x', at: 6 }, { id: 'c', title: 'Other', answer: 'yes', at: 7 }];
  assert.deepEqual(sentBack(r).map(x => x.id), ['a']);
  const [a] = attention({ records: r });
  assert.deepEqual([a.id, a.source, a.sev, a.title, a.href], ['approvals:a', 'approvals', 'warn', 'Sent back for changes: Buy it', '#/approvals']);
  assert.match(a.fact, /Ann: Two prices/); assert.ok(a.next);
});
test('each demo factory has examples of all three answers, from its own robots and orders, before its data ends', () => {
  const robots = [{ serial: '1', name: 'Cell 1: lathe tending' }, { serial: '2', name: 'Cell 2: mill tending' }, { serial: '3', name: 'Cell 3' }];
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const list = demoApprovals({ factory, robots, jobs: [{ id: 'J1', name: 'Housings' }], end: NOW });
    assert.deepEqual(new Set(list.map(r => r.answer)), new Set(['yes', 'no', 'changes']), factory);
    for (const r of list) { assert.ok(r.at < NOW && r.by && r.title && r.id.startsWith('demo-')); assert.equal(r.demo, true); if (r.answer !== 'yes') assert.ok(r.why); if (r.eur != null) assert.ok(r.basis); }
  }
  assert.ok(demoApprovals({ factory: 'shop', robots: [], jobs: [], end: NOW }).length === 0);
});

test('the form is told what is asked, what it would do and what it costs, without making a figure up', () => {
  const f = { id: '1:Elbow joint current:20261201', subject: '1', kind: 'arm', name: 'Cell 1', area: 'Machining', check: 'Elbow joint current', title: 'A joint is drawing more current', next: 'Look at the joint.', fact: 'Shoulder 18% above normal', evidence: 'Flagged in 30 of 40 running hours', value: { estimated: { parts: 40 } } };
  const r = requestFor({ id: '1:Elbow joint current', stands: 'confirmed' }, f);
  assert.deepEqual([r.kind, r.title, r.subject, r.ref, r.eur], ['repair', 'A joint is drawing more current, Cell 1', 'robot:1', '1:Elbow joint current', null]);
  assert.match(r.basis, /written down when the repair is recorded/); assert.match(r.effect, /task for a person/); assert.match(r.why, /40 parts/); assert.doesNotMatch(r.effect, /parts/);
  assert.deepEqual(r.affects, ['Cell 1', 'Machining']); assert.equal(r.evidence[0].href, '#/finding/1%3AElbow%20joint%20current%3A20261201'); assert.equal(levelOf(r.kind, r), 'ask');
  const j = requestFor({ id: 'h:x', source: 'george', title: 'Move the job to Cell 2', next: 'Move it.', fact: 'Due Friday', href: '#/job/J1', suggestion: {} });
  assert.deepEqual([j.kind, j.title, j.subject, j.ref, j.eur, j.basis], ['job', 'Move the job to Cell 2', 'job:J1', 'h:x', null, '']);
  assert.equal(requestFor({ id: 'h:y', title: 't', href: '#/robot/9/timeline' }).subject, 'robot:9');
  assert.equal(refOf({ id: 'h:z', suggestion: { issue: '1:Vacuum' } }), '1:Vacuum');
});

test('settings, programs and commands of a machine or its safety are never offered, however they are worded', () => {
  for (const k of ['robot program', 'plc command', 'speed setting', 'safety limits', 'safety-zone', 'force limit']) assert.equal(levelOf(k), 'never', k);
  for (const k of ['repair', 'purchase', 'job', 'schedule', 'time', 'report']) assert.notEqual(levelOf(k), 'never', k);
});

// Fix round 1: "Decided" is worked out from what really happened.
const task = (id, more) => ({ id, source: 'person', state: 'open', by: 'Ann', at: 1000, issue: '1:Grip time', title: 'The gripper is slow, Cell 1', ...more });
const yes = more => ({ id: 'r1', kind: 'repair', title: 'The gripper is slow, Cell 1', ref: '1:Grip time', answer: 'yes', by: 'Ann', at: 1001, made: 'task:t1', ...more });
test('an approval whose task was undone, or never made, does not read as approved', () => {
  assert.deepEqual(decisions({ records: [yes()], work: [] }), []);
  assert.equal(decisions({ records: [yes()], work: [task('t1')] }).length, 1);
});
test('but one older than the tasks still kept is not taken for undone', () => {
  const work = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, source: 'person', state: 'done', title: 'x', at: 5000 + i }));
  assert.equal(decisions({ records: [yes()], work }).length, 1);
});
test('two approvals of one problem are two entries, and one approval is one', () => {
  const work = [task('t2', { by: 'Bo', at: 500000 }), task('t1', { state: 'done' })];
  const f = { ...finding, steps: { approved: { at: 500000, by: 'Bo', task: 't2' } } };
  assert.deepEqual(decisions({ work, findings: [f] }).map(d => d.who), ['Bo', 'Ann']);
  // Its readings have gone, so the kept copy no longer names the task.
  const gone = { ...finding, old: true, title: 'The gripper is slow to close', steps: { approved: { at: 1000, by: 'Ann' } } };
  assert.equal(decisions({ work: [task('t1', { source: 'halberd' })], findings: [gone] }).length, 1);
  assert.equal(decisions({ work: [], findings: [gone] }).length, 0);
});
test('a task made for an order or a service is nobody\'s approval', () => {
  const work = [task('a', { issue: 'order:J1' }), task('b', { issue: '1:service' }), task('c', { issue: undefined })];
  assert.deepEqual(decisions({ work }), []);
  assert.equal(decisions({ work: [task('d', { issue: undefined, approval: true })] }).length, 1);
});
test('a cost recorded with the repair is shown as recorded', () => {
  const f = { ...finding, repairs: [{ at: 2000, by: 'Bo', what: 'Replaced a part', partsEur: 165, labourH: 2 }] };
  const [d] = decisions({ work: [task('t1', { state: 'done' })], findings: [f] });
  assert.deepEqual([d.eur, d.hours, d.basis], [165, 2, 'the parts recorded with the repair']);
});
const back = more => ({ id: 'c1', kind: 'job', title: 'Move the job', ref: 'h:x', answer: 'changes', why: 'Do it Friday', by: 'Ann', at: 900, ...more });
test('a request sent back is settled when the thing is approved anywhere', () => {
  const work = [{ id: 't9', source: 'halberd', key: 'h:x', state: 'open', by: 'Ann', at: 1000, title: 'Move the job' }];
  assert.equal(sentBack([back()], decisions({ records: [back()], work })).length, 0);
  assert.equal(sentBack([back()], decisions({ records: [back()] })).length, 1);
  // Asked for after that approval, it stands again.
  assert.equal(sentBack([back({ at: 1100 })], decisions({ records: [back({ at: 1100 })], work })).length, 1);
  assert.equal(waitingFor([{ id: 'h:x', source: 'george' }], [back()], decisions({ work }))[0].changes, null);
});
const po = more => ({ id: 'p1', item: 'i1', name: 'Regulator', unit: 'pc', qty: 2, cost: 50, state: 'draft', by: 'Ann', at: 800, ...more });
test('a purchase request is decided by what Stock says of it', () => {
  assert.deepEqual(decisions({ purchases: [po()] }), []);
  const [d] = decisions({ purchases: [po({ state: 'ordered', approvedBy: 'Bo', approvedAt: 1000, at: 2000 })] });
  assert.deepEqual([d.answer, d.who, d.at, d.eur, d.title], ['yes', 'Bo', 1000, 100, 'Order 2 pc of Regulator']);
  assert.equal(decisions({ purchases: [po({ state: 'rejected', said: 'Too dear' })] })[0].why, 'Too dear');
  // A yes on record with the request still a draft did not happen.
  assert.deepEqual(decisions({ records: [yes({ made: 'purchase:p1', ref: 'purchase:p1' })], purchases: [po()] }), []);
  const c = back({ ref: 'purchase:p1', title: 'Order 2 pc of Regulator' });
  assert.equal(sentBack([c], decisions({ records: [c], purchases: [po()] })).length, 1);
  assert.equal(sentBack([c], decisions({ records: [c], purchases: [po({ state: 'approved', approvedAt: 1000 })] })).length, 0);
  assert.equal(attention({ records: [c], purchases: [po({ state: 'cancelled' })] }).length, 0);
});
test('a record says what its yes made', () => {
  assert.equal(recordOf(REQ, { answer: 'yes', made: 'task:t1' }).made, 'task:t1');
  assert.ok(!('made' in recordOf(REQ, { answer: 'yes' })));
});
test('a cost typed as it was approved is the cost of that decision', () => {
  const [d] = decisions({ work: [task('t1', { eur: 250 })] });
  assert.deepEqual([d.eur, d.basis], [250, 'typed when it was approved']);
  assert.deepEqual([withCost({ eur: null, basis: 'x' }, '250').eur, withCost({ eur: null, basis: 'x' }, '250').basis], [250, 'typed when it was approved']);
  assert.equal(withCost({ eur: null, basis: 'x' }, '').basis, 'x');
});

const wk = over => ({ source: 'halberd', key: 'h:spare', title: 'H-021 has spare time', state: 'open', ...over });
test('deciding the same suggestion again adds a line, and an earlier no stays', () => {
  const s = { key: 'h:spare', title: 'H-021 has spare time', action: '' }, D = 86400;
  let work = dismiss([], s, { by: 'Ann', now: 1000, reason: 'Keep it free' });
  work = approve(work, s, { by: 'Bo', now: 1000 + 40 * D });
  work = closeTask(work, work[0].id, { by: 'Bo', now: 1000 + 41 * D });
  work = approve(work, s, { by: 'Cy', now: 1000 + 60 * D });
  assert.deepEqual(decisions({ work }).map(d => [d.who, d.answer]), [['Cy', 'yes'], ['Bo', 'yes'], ['Ann', 'no']]);
});
test('a no stays after the finding is opened again, and an undone one does not', () => {
  const no = { id: 'n', kind: 'repair', title: 'x', ref: '1:Grip time', answer: 'no', why: 'Not now', by: 'Ann', at: 1000, made: `finding:${finding.id}` };
  const open = { ...finding, steps: {}, left: null, wrong: null };
  assert.equal(decisions({ records: [no], findings: [{ ...open, stored: { id: finding.id } }] }).length, 1);
  assert.equal(decisions({ records: [no], findings: [{ ...open, stored: null }] }).length, 0);
});
test('a repair\'s cost goes on the approval of its own occurrence, or on none', () => {
  const D = 86400, t = task('t1', { at: D, state: 'done', closedAt: 2 * D });
  const first = { ...finding, from: 0, last: 3 * D, steps: {}, repairs: [{ at: 2 * D, what: 'Task closed' }] };
  const second = { ...finding, id: '1:Grip time:again', from: 50 * D, last: 55 * D, steps: {}, repairs: [{ at: 52 * D, by: 'Bo', what: 'Replaced a part', partsEur: 300 }] };
  assert.deepEqual(decisions({ work: [t], findings: [first, second] }).map(d => [d.who, d.eur]), [['Ann', null]]);
});
test('one repair of a problem that two findings hold is counted once', () => {
  // The hours' run has closed and the week's check still flags it: two findings, one start, the same repair.
  const t = task('t1', { at: 10000, state: 'done', closedAt: 12000 }), fix = { id: 'r1', at: 12000, by: 'Bo', what: 'Replaced a part', partsEur: 50, labourH: 2, task: 't1' };
  const f = { ...finding, from: 0, steps: {}, repairs: [fix] }, week = { ...f, loose: true, began: null, repairs: [{ ...fix }] };
  const cost = list => decisions({ work: [t], findings: list }).map(d => [d.eur, d.hours]);
  assert.deepEqual([cost([f]), cost([f, week])], [[[50, 2]], [[50, 2]]]);
  assert.deepEqual(cost([f, { ...week, repairs: [{ ...fix, id: 'r2', partsEur: 20, labourH: 1 }] }]), [[70, 3]], 'two repairs are still two');
});
test('a repair done shortly before its approval, naming the task, is that approval\'s cost', () => {
  const t = task('t1', { at: 10000, state: 'done', closedAt: 11000 });
  const f = { ...finding, from: 0, steps: {}, repairs: [{ at: 8200, by: 'Bo', what: 'Replaced a part', partsEur: 50, task: 't1' }] };
  assert.equal(decisions({ work: [t], findings: [f] })[0].eur, 50);
  // Named, but approved long before in another occurrence: on nobody's.
  const later = { ...f, id: 'x', from: 50 * 86400, repairs: [{ ...f.repairs[0], at: 52 * 86400 }] };
  assert.equal(decisions({ work: [t], findings: [{ ...f, repairs: [], last: 11000 }, later] })[0].eur, null);
});
test('a sent-back request about a suggestion that is gone asks nothing of anyone', () => {
  const c = { id: 'c', title: 'Move it', ref: 'h:x', answer: 'changes', why: 'Friday', at: 5 };
  assert.equal(attention({ records: [c] }).length, 0);
  assert.equal(attention({ records: [c], suggested: ['h:x'] }).length, 1);
});

test('with roles, who may approve and what you may do are said, and never a limit that is not known', () => {
  const say = (role, limit = null) => whoCanApprove({ role, limit });
  for (const r of ['owner', 'manager', 'technician', 'viewer']) { assert.match(say(r), /^Owners can approve any amount, and managers up to their limit\./); assert.doesNotMatch(say(r), /no roles|Every member/); }
  assert.match(say('manager', 500), /Your limit is €500\./); assert.match(say('manager'), /You have no limit\./); assert.match(say('manager', 0), /Your limit is €0\./);
  assert.match(say('technician'), /You can take a repair on yourself, but not approve one for someone else\./); assert.match(say('viewer'), /You can look but not approve\./);
});
