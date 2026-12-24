import test from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, LEVELS, WHO, recordOf, noteOf, subjectFor, earlierOn, moneyLine, asksFor, waitingFor, decisions, sentBack, attention, demoApprovals, requestFor, refOf } from './approvals.mjs';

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
test('who may decide is said plainly: every member, until there are roles', () => { assert.match(WHO, /Every member of this site can approve/); assert.match(WHO, /no roles yet/); });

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
  const items = [{ id: '1:Grip time', stands: 'new' }, { id: '1:Joint current', stands: 'confirmed' }, { id: '1:Vacuum', stands: 'approved' }, { id: '2:Vacuum', stands: 'still' }, { id: 'g', source: 'george' }, { id: '1:service', source: 'service' }, { id: '1:Grip time', stands: 'new' }];
  assert.deepEqual(items.map(asksFor), ['answer', 'approve', null, 'again', 'approve', null, 'answer']);
  const w = waitingFor(items, [{ id: 'r', answer: 'changes', ref: '1:Joint current', why: 'Do it Friday', at: 9 }]);
  assert.deepEqual(w.map(x => x.item.id), ['1:Grip time', '1:Joint current', '2:Vacuum', 'g']);
  assert.equal(w[1].changes.why, 'Do it Friday');
  // A later yes settles the request for changes.
  assert.equal(waitingFor(items, [{ id: 'r', answer: 'changes', ref: '1:Joint current', at: 9 }, { id: 's', answer: 'yes', ref: '1:Joint current', at: 12 }])[1].changes, null);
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
  const f = { id: '1:Joint current:20261201', subject: '1', kind: 'arm', name: 'Cell 1', area: 'Machining', check: 'Joint current', title: 'A joint is drawing more current', next: 'Look at the joint.', fact: 'Shoulder 18% above normal', evidence: 'Flagged in 30 of 40 running hours', value: { estimated: { parts: 40 } } };
  const r = requestFor({ id: '1:Joint current', stands: 'confirmed' }, f);
  assert.deepEqual([r.kind, r.title, r.subject, r.ref, r.eur], ['repair', 'A joint is drawing more current, Cell 1', 'robot:1', '1:Joint current', null]);
  assert.match(r.basis, /written down when the repair is recorded/); assert.match(r.effect, /task for a person/); assert.match(r.effect, /40 parts/);
  assert.deepEqual(r.affects, ['Cell 1', 'Machining']); assert.equal(r.evidence[0].href, '#/finding/1%3AJoint%20current%3A20261201'); assert.equal(levelOf(r.kind, r), 'ask');
  const j = requestFor({ id: 'h:x', source: 'george', title: 'Move the job to Cell 2', next: 'Move it.', fact: 'Due Friday', href: '#/job/J1', suggestion: {} });
  assert.deepEqual([j.kind, j.title, j.subject, j.ref, j.eur, j.basis], ['job', 'Move the job to Cell 2', 'job:J1', 'h:x', null, '']);
  assert.equal(requestFor({ id: 'h:y', title: 't', href: '#/robot/9/timeline' }).subject, 'robot:9');
  assert.equal(refOf({ id: 'h:z', suggestion: { issue: '1:Vacuum' } }), '1:Vacuum');
});
