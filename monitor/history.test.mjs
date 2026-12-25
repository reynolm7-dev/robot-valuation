import test from 'node:test';
import assert from 'node:assert/strict';
import { history, reach } from './history.mjs';

const T = 1_800_000_000, D = 86400, H = 3600;
const F = { id: 'R3:Elbow joint current:20270101', subject: 'R3', name: 'Cell 3', title: 'A joint is drawing more current', check: 'Elbow joint current', from: T, found: T + H, evidence: 'Flagged in 30 of 40 running hours',
  steps: { found: { at: T + H, by: 'Halberd' }, confirmed: { at: T + D, by: 'Cell lead', note: '' }, approved: { at: T + D, by: 'Cell lead', owner: 'Maintenance', due: '2027-01-20', task: 't1' },
    done: { at: T + 3 * D, by: 'Maintenance', what: 'Replaced a part' }, checked: { at: T + 5 * D, by: 'Halberd', status: 'fixed' } },
  repairs: [{ at: T + 3 * D, by: 'Maintenance', what: 'Replaced a part', note: 'New bearing' }] };
const work = [{ id: 't1', title: 'A joint is drawing more current, Cell 3', source: 'person', issue: 'R3:Elbow joint current', by: 'Cell lead', at: T + D, owner: 'Maintenance', due: '2027-01-20', state: 'done', closedBy: 'Maintenance', closedAt: T + 3 * D }];
const activity = [
  { at: T + D + 1, who: 'Cell lead', what: 'Confirmed and approved: A joint is drawing more current, Cell 3', kind: 'change', subject: 'robot:R3' },
  { at: T + 3 * D, who: 'Maintenance', what: 'Repaired: A joint is drawing more current, Cell 3. Replaced a part: New bearing', kind: 'change', subject: 'robot:R3' },
  { at: T + 4 * D, who: 'Ann', what: 'Still a bit warm on Friday', kind: 'comment', subject: 'robot:R3' },
];
const approvals = [{ id: 'r', kind: 'repair', title: 'Repair Cell 3', ref: 'R3:Elbow joint current', subject: 'robot:R3', answer: 'yes', by: 'Cell lead', at: T + D + 2, eur: 120, basis: 'a quote' }];
const steps = list => list.map(e => e.step);

test('the Cell 3 problem shows found, confirmed, approved, assigned, repaired and checked, in order, each once', () => {
  for (const about of [{ finding: F.id }, { robot: 'R3' }, { task: 't1' }]) {
    const list = history({ about, findings: [F], work, activity, approvals });
    const core = list.filter(e => e.step !== 'comment');
    assert.deepEqual(steps(core), ['found', 'confirmed', 'approved', 'assigned', 'repaired', 'checked'], JSON.stringify(about));
    assert.equal(core[0].who, 'Halberd'); assert.equal(core[0].halberd, true); assert.equal(core[2].who, 'Cell lead'); assert.equal(core[2].halberd, false);
    assert.equal(core[2].eur, 120); assert.match(core[3].text, /Maintenance/); assert.match(core[4].text, /Replaced a part\. New bearing/); assert.match(core[5].text, /held/);
  }
});
test('a robot also shows its comments and its service log; a finding does not', () => {
  const list = history({ about: { robot: 'R3' }, findings: [F], work, activity, repairs: { R3: [{ date: '2027-02-01', what: 'Annual service', by: 'Integrator' }] } });
  assert.ok(steps(list).includes('comment') && steps(list).includes('service'));
  assert.ok(!steps(history({ about: { finding: F.id }, findings: [F], work, activity })).includes('comment'));
});
test('other robots stay out of it', () => {
  assert.deepEqual(history({ about: { robot: 'R9' }, findings: [F], work, activity, approvals }), []);
});
test('a note that says something no record holds is kept', () => {
  const list = history({ about: { finding: F.id }, findings: [F], work, activity: [...activity, { at: T + D + 30, who: 'Ann', what: 'Took back the approval: A joint is drawing more current, Cell 3', kind: 'change', subject: 'robot:R3' }] });
  assert.equal(list.filter(e => e.step === 'note').length, 1);
});
test('a real site with only its activity log and tasks still has a history', () => {
  const list = history({ about: { robot: 'R1' }, work: [{ id: 'w', title: 'Check the air line', source: 'person', issue: 'R1:Grip time', by: 'Ann', at: T, owner: 'Bo', state: 'done', closedBy: 'Bo', closedAt: T + H }],
    activity: [{ at: T - D, who: 'Ann', what: 'Renamed the robot', kind: 'change', subject: 'robot:R1' }] });
  assert.deepEqual(steps(list), ['note', 'approved', 'assigned', 'closed']);
});
test('an order: its approvals, tasks and notes, and no one else\'s', () => {
  const list = history({ about: { order: 'J1' }, work: [{ id: 'w', title: 'Chase the material', source: 'halberd', href: '#/job/J1', by: 'Ann', at: T, state: 'open' }],
    approvals: [{ id: 'a', title: 'Saturday shift for J1', subject: 'job:J1', answer: 'no', why: 'Not needed', by: 'Bo', at: T + H }, { id: 'b', title: 'Else', subject: 'job:J2', answer: 'yes', by: 'Bo', at: T }],
    activity: [{ at: T + H, who: 'Bo', what: 'Rejected: Saturday shift for J1. Not needed', kind: 'change', subject: 'job:J1' }] });
  assert.deepEqual(steps(list), ['approved', 'rejected']);
  assert.match(list[1].text, /Not needed/);
});
test('two tasks for one problem in two seasons stay with their own runs', () => {
  const later = { ...F, id: 'R3:Elbow joint current:20270301', from: T + 60 * D, found: T + 60 * D, steps: { found: { at: T + 60 * D, by: 'Halberd' } }, repairs: [] };
  assert.deepEqual(steps(history({ about: { finding: later.id }, findings: [F, later], work, activity, approvals })), ['found']);
});
test('a finding left as it is, or called no problem, says so', () => {
  const left = history({ about: { finding: 'x' }, findings: [{ ...F, id: 'x', steps: { found: F.steps.found }, repairs: [], left: { why: 'New one ordered', by: 'Bo', at: T + D } }] });
  assert.deepEqual(steps(left), ['found', 'rejected']); assert.match(left[1].text, /New one ordered/);
});
test('on a real site the history says from when it is complete, never that nothing happened before', () => {
  assert.equal(reach({ demo: true }), '');
  const log = n => Array.from({ length: n }, (_, i) => ({ at: T - i * H }));
  const short = reach({ readingsFrom: T - 40 * D, activity: log(5) });
  assert.match(short, /readings here go back to 6 Dec 2026/); assert.match(short, /Earlier steps may be missing/); assert.doesNotMatch(short, /activity log holds|nothing happened/i);
  assert.match(reach({ readingsFrom: T, activity: log(300) }), /activity log holds its last 300 entries, back to 2 Jan 2027/);
  assert.match(reach({ activity: [] }), /no readings/);
});

// Fix round 1.
test('a task made for an order or a service is added, not approved', () => {
  for (const issue of ['order:J1', 'R1:service']) {
    const list = history({ about: { robot: 'R1', order: 'J1' }.robot && issue.startsWith('R1') ? { robot: 'R1' } : { order: 'J1' },
      work: [{ id: 'w', title: 'Chase it', source: 'person', issue, href: issue.startsWith('R1') ? '#/robot/R1' : '#/job/J1', by: 'Ann', at: T, state: 'done', closedBy: 'Ann', closedAt: T }] });
    assert.deepEqual(steps(list), ['task', 'closed'], issue);
  }
});
test('a robot shows the work linked to it by address alone, and a machine its own', () => {
  for (const [robot, href] of [['R1', '#/robots/R1'], ['R1', '#/robot/R1/timeline'], ['m:lathe', '#/machine/lathe']])
    assert.deepEqual(steps(history({ about: { robot }, work: [{ id: 'w', title: 'Look at it', source: 'person', href, by: 'Ann', at: T, state: 'open' }] })), ['task'], href);
});
test('a machine shows the comments filed on it', () => {
  assert.deepEqual(steps(history({ about: { robot: 'm:lathe' }, activity: [{ at: T, who: 'Ann', what: 'Noisy', kind: 'comment', subject: 'machine:lathe' }] })), ['comment']);
});
test('another repair within the hour is not taken for the same one', () => {
  const fixes = [{ serial: 'R3', checks: ['Elbow joint current'], at: T + 3 * D, what: 'Replaced a part', by: 'M' }, { serial: 'R3', checks: ['Vacuum'], at: T + 3 * D + 1800, what: 'Cleaned', by: 'M', partsEur: 20 }];
  const list = history({ about: { robot: 'R3' }, findings: [F], work, fixes }).filter(e => e.step === 'repaired');
  assert.equal(list.length, 2); assert.equal(list[1].eur, 20); assert.equal(list[1].basis, 'the parts recorded with the repair');
});
test('a yes that made nothing, or was undone, is not listed as approved', () => {
  const approvals = [{ id: 'r', title: 'Repair Cell 3', ref: 'R3:Elbow joint current', subject: 'robot:R3', answer: 'yes', by: 'C', at: T + D, made: 'task:gone' }];
  assert.ok(!steps(history({ about: { robot: 'R3' }, findings: [{ ...F, steps: { found: F.steps.found }, repairs: [] }], approvals })).includes('approved'));
});
test('the note under a list of decisions says decisions', () => { assert.match(reach({ readingsFrom: T, what: 'decisions' }), /Earlier decisions may be missing/); });
test('a long problem keeps an approval given before the readings held now', () => {
  const f = { ...F, from: T + 3 * D, last: T + 60 * D, cut: true, steps: { found: { at: T + 3 * D, by: 'Halberd' }, approved: { at: T, by: 'Ann', task: 't1' }, checked: { at: T + 44 * D, by: 'Halberd', status: 'fixed' } },
    repairs: [{ at: T + 42 * D, by: 'Bo', what: 'Replaced a part' }] };
  const w = [{ ...work[0], by: 'Ann', at: T, owner: '', closedAt: T + 42 * D }];
  assert.deepEqual(steps(history({ about: { finding: f.id }, findings: [f], work: w })), ['approved', 'repaired', 'checked']);
  // The kept copy knows when it was found. Never the approval's time.
  const saved = history({ about: { finding: f.id }, findings: [{ ...f, stored: { snap: { found: T - 9 * D } } }], work: w });
  assert.deepEqual([saved[0].step, saved[0].at], ['found', T - 9 * D]);
});

test('a stray flagged hour before a run does not move when it was found, unless the yes is older than that', () => {
  const f = { ...F, from: T + 10 * D, found: T + 10 * D + H, began: T, steps: { found: { at: T + 10 * D + H, by: 'Halberd' } }, repairs: [] };
  const found = x => history({ about: { finding: x.id }, findings: [x] }).filter(e => e.step === 'found').map(e => e.at);
  assert.deepEqual([found(f), found({ ...f, began: null })], [[T + 10 * D + H], [T + 10 * D + H]]);
  const yes = { ...f.steps, approved: { at: T + D, by: 'Ann', task: 't1' } };
  assert.deepEqual([found({ ...f, steps: yes }), found({ ...f, began: null, steps: yes })], [[T + H], []]);
});
