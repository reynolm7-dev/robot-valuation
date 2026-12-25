import test from 'node:test';
import assert from 'node:assert/strict';
import { findingHref } from './steps.mjs';
import { suggestionsFrom, checkSuggestions, followupsFrom, workView, workOn, approve, dismiss, addTask, closeTask, takeBack, recordRepair, reopenTask, openFor, bringBack, madeBy, suggestionKey, WORK_MAX, taskOn, fixedTasks } from './work.mjs';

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
  assert.equal(madeBy(v.open[0]), 'Suggested by George, approved by Ana');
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

test('a repair keeps the cost typed for it, no cost is not nought, and what is not a number is refused', () => {
  const cost = eur => addTask([], { title: 'Re-teach', eur }, { by: 'Ana', now })[0].eur;
  assert.equal(cost('120.5'), 120.5);
  assert.equal(cost('0'), 0);
  for (const none of ['', '  ', null, undefined]) assert.equal(cost(none), undefined, String(none));
  for (const wrong of ['about 100', '-5', '1,500', '€250', '1e9999', 'Infinity', '0x10']) {
    assert.throws(() => cost(wrong), /cost as a number/, wrong);
    assert.throws(() => approve([], { key: 'k', title: 'Re-teach' }, { by: 'Ana', now, eur: wrong }), /cost as a number/, wrong);
  }
  assert.equal(approve([], { key: 'k', title: 'Re-teach' }, { by: 'Ana', now, eur: '80' })[0].eur, 80);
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
  assert.equal(taskOn(items)('H-014:Gripper').title, 'H-014: check the gripper');
  // Still on the floor, or gone but made only minutes ago: not ready to close.
  assert.deepEqual(fixedTasks(items, ['H-014:Gripper'], now + 7200), []);
  assert.deepEqual(fixedTasks(items, [], now + 600), []);
  assert.equal(fixedTasks(items, [], now + 7200).length, 1);
  items = closeTask(items, items[0].id, { by: 'You', now: now + 7300 });
  assert.equal(taskOn(items)('H-014:Gripper'), null);
  assert.deepEqual(fixedTasks(items, [], now + 9000), []);
  // A task with no issue is never offered as fixed.
  assert.deepEqual(fixedTasks(addTask([], { title: 'Tidy the cell' }, { by: 'You', now }), [], now + 9000), []);
});

test('a dismissed suggestion keeps the reason given', () => {
  const s = { key: 'h:watch::x', title: 'X' };
  assert.equal(dismiss([], s, { by: 'You', now: 1, reason: '  Already handled  ' })[0].reason, 'Already handled');
  assert.equal('reason' in dismiss([], s, { by: 'You', now: 1 })[0], false);
});

test('a robot\'s own findings become suggestions that say what to do, with the reading behind them', () => {
  const row = { name: 'Cell 1: lathe tending', href: '#/robots/1', findings: [
    { check: 'Grip time', level: 'watch', detail: '267 ms from grip to gripped against 210 ms at baseline (+27%). Check the gripper\'s air or fingers.' },
    { check: 'Safety stops', level: 'act', detail: '4 protective stops', cause: { sign: 'current', joint: 'Elbow' } }, { check: 'Cycle time', level: 'ok', detail: 'Normal' }] };
  const [grip, ...rest] = checkSuggestions(row);
  assert.equal(rest.length, 0, 'Watch only, unless asked for more');
  assert.equal(grip.title, 'Cell 1: lathe tending: grip time'); assert.equal(grip.level, 'watch'); assert.equal(grip.href, '#/robots/1');
  assert.equal(grip.action, 'Check the gripper\'s air pressure, regulator and hoses, then its fingers.'); assert.match(grip.detail, /^267 ms/);
  assert.equal(grip.key, suggestionKey({ kind: 'watch', title: 'Cell 1: lathe tending: grip time', href: '#/robots/1' }), 'one dismissed before stays dismissed');
  assert.deepEqual(checkSuggestions(row, ['watch', 'act']).map(s => s.level), ['watch', 'act']);
  assert.match(checkSuggestions(row, ['act'])[0].action, /^Look at what the elbow meets/);
  assert.deepEqual(checkSuggestions(null), []);
});

test('approving a suggestion that comes from a check is approving that finding', () => {
  const row = { id: 'R1', name: 'Cell 1', href: '#/robots/1', findings: [{ check: 'Grip time', level: 'act', detail: '' }] };
  const s = checkSuggestions(row, ['act'])[0]; assert.equal(s.issue, 'R1:Grip time');
  assert.equal(approve([], s, { by: 'Ana', now })[0].issue, 'R1:Grip time');
  const [i] = suggestionsFrom([{ kind: 'maintenance', title: 'Cell 1: grip time', href: '#/robots/1', issue: 'R1:Grip time' }]);
  assert.equal(i.issue, 'R1:Grip time');
  assert.equal(taskOn(approve([], i, { by: 'Ana', now }))('R1:Grip time').by, 'Ana');
  assert.equal('issue' in approve([], { key: 'k', title: 'Line A is short' }, { by: 'Ana', now })[0], false, 'a suggestion about a line has none');
});

test('an approval can be taken back, and the problem is then free to be suggested again', () => {
  const s = { key: 'k', title: 'Cell 1: grip time', issue: 'R1:Grip time' };
  let items = approve(addTask([], { title: 'Tidy the cell' }, { by: 'Ana', now }), s, { by: 'Ana', now });
  items = takeBack(items, items[0].id);
  assert.deepEqual(items.map(i => i.title), ['Tidy the cell']);
  assert.equal(workView({ items, suggestions: [s], now }).approval.length, 1);
  // Work already done stays on the record.
  const done = closeTask(approve([], s, { by: 'Ana', now }), 'x', { by: 'Ben', now }).map(i => ({ ...i, state: 'done', closedBy: 'Ben', closedAt: now }));
  assert.equal(takeBack(done, done[0].id).length, 1, 'only an open task is taken back');
});

test('writing down a repair closes its tasks in the same step, whatever page it is done on', () => {
  let work = addTask([], { title: 'Check the gripper', action: 'Look at the air line', issue: 'R1:Grip time' }, { by: 'Ana', now });
  assert.equal(work[0].action, 'Look at the air line');
  work = addTask(work, { title: 'Clear the outfeed', issue: 'm:c:Blocked by the next machine' }, { by: 'Ana', now });
  const r = recordRepair({ work, fixes: [{ id: 'old' }] }, { serial: 'R1', checks: ['Grip time'], l: 'act', what: 'Replaced a part', note: '  New   regulator ', at: now + 3600, labourH: '1.5', partsEur: '40' }, { by: 'Ben', now: now + 7200 });
  assert.deepEqual(r.fixes.map(f => f.id), [`R1-${now + 3600}`, 'old']);
  assert.deepEqual((({ id, ...f }) => f)(r.fixes[0]), { serial: 'R1', checks: ['Grip time'], l: 'act', what: 'Replaced a part', note: 'New regulator', by: 'Ben', at: now + 3600, labourH: 1.5, partsEur: 40, task: work[1].id });
  assert.deepEqual(r.work.map(i => [i.issue, i.state]), [['m:c:Blocked by the next machine', 'open'], ['R1:Grip time', 'done']]);
  assert.equal(r.work[1].closedBy, 'Ben'); assert.equal(r.work[1].closedAt, now + 7200);
  const m = recordRepair({ work, fixes: [] }, { serial: 'm:c', checks: ['Blocked'], what: 'Cleaned', at: now }, { by: 'Ben', now });
  assert.equal(m.work[0].state, 'done', 'the floor\'s longer name for the check is the same problem'); assert.equal('labourH' in m.fixes[0], false, 'nothing typed, nothing stored');
});

test('a repair needs to say what was done, at a time that can be true', () => {
  const list = { work: [], fixes: [] }, fix = { serial: 'R1', checks: ['Grip time'], what: 'Cleaned', at: now }, by = { by: 'Ben', now };
  assert.throws(() => recordRepair(list, { ...fix, what: '' }, by), /what was done/i);
  assert.throws(() => recordRepair(list, { ...fix, at: now + 3600 }, by), /has not happened yet/);
  assert.throws(() => recordRepair(list, { ...fix, at: NaN }, by), /when it was done/i);
  assert.throws(() => recordRepair(list, { ...fix, after: now + 60 }, by), /before the problem began/);
  assert.throws(() => recordRepair(list, { ...fix, partsEur: '-5' }, by), /0 or more/);
});

test('a finding someone already has in hand is not suggested again, whichever page they took it from', () => {
  const s = { key: 'h:maintenance:x', title: 'Cell 1: grip time', issue: 'R1:Grip time' }, other = { key: 'h:watch:y', title: 'Cell 2', issue: 'R2:Cycle time' };
  const items = addTask([], { title: 'From the floor', issue: 'R1:Grip time' }, { by: 'Ana', now });
  assert.deepEqual(workView({ items, suggestions: [s, other], now }).approval.map(x => x.key), ['h:watch:y']);
  // The floor calls a machine's check "Blocked by the next machine"; the record calls it "Blocked".
  const m = addTask([], { title: 'Outfeed', issue: 'm:c:Blocked' }, { by: 'Ana', now });
  assert.equal(workView({ items: m, suggestions: [{ key: 'k', title: 'C', issue: 'm:c:Blocked by the next machine' }], now }).approval.length, 0);
});

test('a problem that comes back is suggested again: done work counts for a week, a dismissal for a month', () => {
  const s = { key: 'h:maintenance:x', title: 'Cell 1: grip time', issue: 'R1:Grip time' }, DAY = 86400, seen = (items, at) => workView({ items, suggestions: [s], now: at }).approval.length;
  const done = closeTask(approve([], s, { by: 'Ana', now }), approve([], s, { by: 'Ana', now })[0].id, { by: 'Ben', now });
  const closed = [{ ...approve([], s, { by: 'Ana', now })[0], state: 'done', closedBy: 'Ben', closedAt: now + DAY }];
  assert.equal(done.length, 1); assert.equal(seen(closed, now + 2 * DAY), 0); assert.equal(seen(closed, now + 9 * DAY), 1);
  const no = dismiss([], s, { by: 'Ana', now, reason: 'Known' });
  assert.equal(no[0].issue, 'R1:Grip time'); assert.equal(seen(no, now + 20 * DAY), 0); assert.equal(seen(no, now + 31 * DAY), 1);
  assert.equal(seen(approve([], s, { by: 'Ana', now }), now + 90 * DAY), 0, 'an open task holds until it is closed');
});

test('a task made on a machine\'s record is the floor\'s task too, though the floor words the check its own way', () => {
  const now = 1_800_000_000, items = addTask([], { title: 'Clear the outfeed', issue: 'm:c:Blocked' }, { by: 'Ana', now });
  assert.equal(taskOn(items)('m:c:Blocked by the next machine')?.title, 'Clear the outfeed');
  assert.equal(taskOn(items)('m:c:Alarms'), null);
  // While the floor still shows it, an hour later, nobody is told the readings say it is fixed.
  assert.deepEqual(fixedTasks(items, ['m:c:Blocked by the next machine'], now + 7200), []);
  assert.equal(fixedTasks(items, ['m:c:Alarms'], now + 7200).length, 1);
});

test('a robot\'s page shows its open tasks and only what nobody has taken on, wherever the work was started', () => {
  const items = [{ id: 'a', state: 'open', at: now, title: 'From the floor', href: '#/robots/R1', issue: 'R1:Grip time' }, { id: 'b', state: 'open', at: now, title: 'From its finding', href: '#/finding/R1%3Agrip-time%3A20261207', issue: 'R1:Safety stops' },
    { id: 'c', state: 'open', at: now, title: 'By hand', href: '#/robots/R1' }, { id: 'd', state: 'open', at: now, title: 'Another robot', href: '#/robots/R10', issue: 'R10:Grip time' }, { id: 'e', state: 'done', at: now, closedAt: now, href: '#/robots/R1', issue: 'R1:Cycle time' }];
  const s = (issue, href = `#/robots/${issue.split(':')[0]}`) => ({ key: `k:${issue}`, title: `Cell 1: ${issue.split(':').at(-1).toLowerCase()}`, issue, href });
  const w = workOn('R1', { items, suggestions: [s('R1:Grip time'), s('R1:Cycle time'), s('R10:Battery')], checks: [{ ...s('R1:Vacuum at pick'), level: 'watch' }, { ...s('R1:Joint temperature'), level: 'act' }], now });
  assert.deepEqual(w.open.map(t => t.id), ['a', 'b', 'c']);
  assert.deepEqual(w.pending.map(x => x.issue), ['R1:Joint temperature', 'R1:Vacuum at pick'], 'act now first; the problems in hand are not asked twice');
  // A check the site's list already speaks of is shown once, as the list says it, with how bad the check is.
  const one = workOn('R1', { items: [], suggestions: [{ ...s('R1:Grip time'), title: 'Check the gripper on Cell 1: grip time' }], checks: [{ ...s('R1:Grip time'), level: 'act' }], now });
  assert.equal(one.pending.length, 1); assert.deepEqual([one.pending[0].title, one.pending[0].level], ['Check the gripper on Cell 1: grip time', 'act']);
  // A machine's tasks are named by the machine's own id and linked to its page.
  assert.deepEqual(workOn('m:pal', { items: [{ id: 'p', state: 'open', at: now, href: '#/machine/pal' }, { id: 'q', state: 'open', at: now, href: '#/finding/x', issue: 'm:pal:Alarms' }], now }).open.map(t => t.id), ['p', 'q']);
});

test('one open task for one problem: a done one is not reopened beside it', () => {
  const by = { by: 'Ana', now }, done = l => closeTask(l, l[0].id, { by: 'Tom', now: now + 60 });
  const old = done(addTask([], { title: 'First', issue: 'R1:Safety stops' }, by)), both = addTask(old, { title: 'Second', issue: 'r1:safety stops' }, by);
  assert.equal(reopenTask(both, old[0].id), null, 'someone already has it');
  assert.equal(reopenTask(done(both), old[0].id).filter(i => i.state === 'open').length, 1, 'with the other one done it can be');
  assert.equal(reopenTask(reopenTask(old, old[0].id), old[0].id), null, 'nor one that is open already');
  assert.equal(reopenTask([], old[0].id), null, 'nor one that is gone');
  const plain = done(addTask([], { title: 'Sweep up' }, by)), two = addTask(plain, { title: 'Sweep up' }, by);
  assert.equal(reopenTask(two, plain[0].id).filter(i => i.state === 'open').length, 2, 'tasks about no problem do not stand in each other\'s way');
});

test('the open task for a suggestion is found by its problem, or by the suggestion itself', () => {
  const s = { key: 'h:a|b', title: 'Spare time', issue: null }, work = approve([], s, { by: 'Ana', now });
  assert.equal(openFor(work, { issue: null, key: 'h:a|b' }).id, work[0].id);
  assert.equal(openFor(work, { issue: 'R1:Alarms', key: 'other' }), null);
  assert.equal(openFor(closeTask(work, work[0].id, { by: 'Ana', now }), s), null);
  assert.equal(openFor(work, {}), null);
  assert.throws(() => dismiss(work, s, { by: 'Tom', now }), /already/, 'dismissing it does not take someone\'s task away');
});
test('a suggestion\'s key is never a problem\'s id', () => { assert.equal(findingHref('h:opportunity:#/fleet/H-021:h-# has spare time'), null); });
test('taking back removes the one task pressed, not every task on the problem', () => {
  const two = [{ id: 'new', issue: 'R1:Grip time', state: 'open' }, { id: 'old', issue: 'R1:Grip time', state: 'open' }];
  assert.deepEqual(takeBack(two, 'old').map(i => i.id), ['new']);
});
test('bringing a suggestion back undoes the one dismissal and no earlier decision', () => {
  const items = [{ id: 'c', key: 'k', state: 'dismissed' }, { id: 'b', key: 'k', state: 'done' }, { id: 'a', key: 'k', state: 'dismissed' }];
  assert.deepEqual(bringBack(items, 'k').map(i => i.id), ['b', 'a']);
  assert.deepEqual(bringBack([items[1]], 'k').map(i => i.id), ['b']);
});
