import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestionsFrom, followupsFrom, workView, approve, dismiss, addTask, closeTask, reopenTask, madeBy, suggestionKey, WORK_MAX, tasksByIssue, fixedTasks } from './work.mjs';

const now = 1_800_000_000;
const ins = [{ kind: 'priority', title: 'Line A is 12% below target', action: 'Check the docking station.', href: '#/fleet/AMR-008' },
  { kind: 'maintenance', title: 'Cell 2: joint temperature', action: 'Schedule an inspection.', href: '#/robot/1' }];

test('suggestions wait for approval until approved or dismissed, and keep their key as numbers move', () => {
  const sug = suggestionsFrom(ins);
  let items = [];
  assert.equal(workView({ items, suggestions: sug }).approval.length, 2);
  items = approve(items, sug[0], { by: 'Ana', now, owner: 'Maintenance', due: '2027-01-08' });
  items = dismiss(items, sug[1], { by: 'Ana', now });
  let v = workView({ items, suggestions: sug });
  assert.equal(v.approval.length, 0);
  assert.equal(v.open.length, 1);
  assert.equal(v.open[0].owner, 'Maintenance');
  assert.equal(madeBy(v.open[0]), 'Suggested by Halberd, approved by Ana');
  const later = suggestionsFrom([{ ...ins[0], title: 'Line A is 14% below target' }, ins[1]]);
  assert.equal(later[0].key, sug[0].key);
  assert.equal(workView({ items, suggestions: later }).approval.length, 0);
  assert.notEqual(suggestionKey({ kind: 'priority', title: 'Line B is 3% below target' }), sug[0].key);
});

test('people add, close and reopen tasks, and the row says who assigned it', () => {
  let items = addTask([], { title: '  Re-teach   the pick point ', owner: 'Tom', due: 'soon' }, { by: 'Ana', now });
  assert.equal(items[0].title, 'Re-teach the pick point');
  assert.equal(items[0].due, '');
  assert.equal(madeBy(items[0]), 'Assigned by Ana');
  assert.throws(() => addTask(items, { title: ' ' }, { by: 'Ana', now }), /title/);
  items = closeTask(items, items[0].id, { by: 'Tom', now: now + 60 });
  let v = workView({ items });
  assert.equal(v.open.length, 0);
  assert.equal(v.done[0].closedBy, 'Tom');
  items = reopenTask(items, items[0].id);
  v = workView({ items });
  assert.equal(v.open.length, 1);
  assert.equal(v.open[0].closedBy, undefined);
});

test('follow-ups: service due soon or overdue, and investigations left for a week', () => {
  const rows = [{ name: 'Cell 1', href: '#/robot/1', service: { overdue: true, hours: 12, days: 0 } },
    { name: 'Cell 2', href: '#/robot/2', service: { overdue: false, hours: 80, days: 5 } },
    { name: 'Cell 3', href: '#/robot/3', service: { overdue: false, hours: 900, days: 60 } }];
  const f = followupsFrom({ rows, investigations: [{ id: 'a', title: 'Throughput', at: now - 8 * 86400 }, { id: 'b', title: 'New', at: now - 3600 }], now });
  assert.deepEqual(f.map(x => x.title), ['Cell 1: service overdue', 'Cell 2: service due in about 5 days', 'Investigation not looked at for 8 days: Throughput']);
});

test('the stored list stays under its cap without losing open tasks', () => {
  let items = [];
  for (let k = 0; k < 10; k++) items = addTask(items, { title: `Open ${k}` }, { by: 'A', now: now + k });
  for (let k = 0; k < 80; k++) { items = addTask(items, { title: `Done ${k}` }, { by: 'A', now: now + 100 + k }); items = closeTask(items, items[0].id, { by: 'A', now: now + 100 + k }); }
  assert.equal(items.length, WORK_MAX);
  assert.equal(items.filter(i => i.state === 'open').length, 10);
});

test('a suggestion that matches a known problem is listed as known, not waiting for approval', () => {
  const note = { id: 'f1', kind: 'problem', text: 'Light curtain trips', status: 'open', subject: 'robot:R3' };
  const sug = [{ key: 'a', title: 'A' }, { key: 'b', title: 'B', known: note }];
  const v = workView({ items: [], suggestions: sug });
  assert.deepEqual(v.approval.map(s => s.key), ['a']); assert.deepEqual(v.known.map(s => s.key), ['b']);
  assert.deepEqual(workView({ items: [{ key: 'b', state: 'dismissed' }], suggestions: sug }).known, []);
});

test('a suggestion a decision covers is held back with the known ones', () => {
  const sug = [{ key: 'a', title: 'A' }, { key: 'c', title: 'C', decided: { text: 'decided' } }];
  const v = workView({ suggestions: sug });
  assert.deepEqual(v.approval.map(s => s.key), ['a']); assert.deepEqual(v.known.map(s => s.key), ['c']);
});

test('a task made for a floor issue is followed until the readings no longer show it', () => {
  const now = 1_800_000_000;
  let items = addTask([], { title: 'H-014: check the gripper', issue: 'H-014:Gripper' }, { by: 'You', now });
  assert.equal(items[0].issue, 'H-014:Gripper');
  assert.equal(tasksByIssue(items).get('H-014:Gripper').title, 'H-014: check the gripper');
  // Still on the floor, or gone but made only minutes ago: not ready to close.
  assert.deepEqual(fixedTasks(items, ['H-014:Gripper'], now + 7200), []);
  assert.deepEqual(fixedTasks(items, [], now + 600), []);
  assert.equal(fixedTasks(items, [], now + 7200).length, 1);
  items = closeTask(items, items[0].id, { by: 'You', now: now + 7300 });
  assert.equal(tasksByIssue(items).size, 0);
  assert.deepEqual(fixedTasks(items, [], now + 9000), []);
  // A task with no issue is never offered as fixed.
  assert.deepEqual(fixedTasks(addTask([], { title: 'Tidy the cell' }, { by: 'You', now }), [], now + 9000), []);
});

test('a dismissed suggestion keeps the reason given', () => {
  const s = { key: 'h:watch::x', title: 'X' };
  assert.equal(dismiss([], s, { by: 'You', now: 1, reason: '  Already handled  ' })[0].reason, 'Already handled');
  assert.equal('reason' in dismiss([], s, { by: 'You', now: 1 })[0], false);
});
