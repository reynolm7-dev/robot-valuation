import test from 'node:test';
import assert from 'node:assert/strict';
import { inbox, countsText, takeUp, settle, findItem, itemOn, itemFor, standingOf, checkingOf, currentWork, askAreas } from './inbox.mjs';
import { rankIssues } from './issues.mjs';
import { suggestionsFrom, checkSuggestions, followupsFrom, named, addTask, approve, closeTask, takeBack } from './work.mjs';
import { findingHref, textFor } from './steps.mjs';

const now = 1_800_000_000, DAY = 86400;
const stops = { level: 'act', check: 'Safety stops', detail: '6 protective stops in 7 days', cause: { sign: 'current', joint: 'Elbow' } };
const cell3 = { id: 'R3', name: 'Cell 3', level: 'act', href: '#/robots/R3', findings: [stops] };
const cell1 = { id: 'R1', name: 'Cell 1', level: 'watch', href: '#/robots/R1', findings: [{ level: 'watch', check: 'Grip time', detail: 'Grip time up 12%' }] };
const issues = rankIssues([cell3, cell1], { every: true });
const job = { ...suggestionsFrom([{ kind: 'maintenance', title: 'Cell 3: safety stops', action: 'Look at the fixture.', issue: 'R3:Safety stops', href: '#/robots/R3' }])[0] };
const spare = { key: 'h:opportunity:x', kind: 'opportunity', title: 'Cell 2 has spare time', action: 'Give it a second job.', href: '#/robots/R2' };
const late = { id: 'J1', name: 'Housings', sev: 'crit', fact: 'Finishes Thu 7 Jan, due Mon 4 Jan', href: '#/job/J1' };
const short = { id: 'Line A', sev: 'warn', fact: '90 of 100 units in 7 days', href: '#/production' };
const all = b => [...b.action, ...b.review, ...b.approval];

test('the same problem from three sources is one item', () => {
  const b = inbox({ issues, suggestions: [job], rules: [{ key: 'r1', id: 'R3:Safety stops', sev: 'crit', title: 'Cell 3: safety stops', href: '#/robot/R3' }], now });
  const on = all(b).filter(i => i.subject === 'R3' || /R3/.test(i.id));
  assert.equal(on.length, 1);
  assert.equal(on[0].suggestion.key, job.key);
  assert.equal(b.approval.length, 0, 'its suggestion does not wait a second time');
});

test('a problem is called what its finding is called, and leads to it', () => {
  const [i] = inbox({ issues, now }).action;
  assert.equal(i.title, textFor('Safety stops', { cause: stops.cause }).title);
  assert.equal(i.title, 'It keeps stopping after a current jump on the elbow');
  assert.deepEqual([i.name, i.href], ['Cell 3', findingHref('R3:Safety stops')]);
});

test('what asks for action now, what to look at and what to approve are apart, and the counts are the items', () => {
  const b = inbox({ issues, orders: [late], lines: [short], suggestions: [job, spare], now });
  assert.deepEqual(b.action.map(i => i.id), ['R3:Safety stops', 'order:J1']);
  assert.deepEqual(b.review.map(i => i.id), ['R1:Grip time', 'line:Line A']);
  assert.deepEqual(b.approval.map(i => i.suggestion.key), [spare.key]);
  assert.deepEqual(b.counts, { action: 2, review: 2, approval: 1, hand: 0, total: 5 });
  assert.equal(all(b).length, b.counts.total);
  assert.equal(countsText(b.counts), '2 to act on, 2 to review, 1 to approve');
  assert.equal(countsText({ action: 0, review: 1, approval: 0 }), '1 to review');
  assert.equal(countsText(inbox({ now }).counts), '');
});

test('a robot with two problems has two items', () => {
  const two = { ...cell3, findings: [stops, { level: 'watch', check: 'Grip time', detail: 'Up 12%' }] };
  const b = inbox({ issues: rankIssues([two], { every: true }), now });
  assert.deepEqual([b.action.length, b.review.length], [1, 1]);
});

test('a problem somebody has taken is in hand, with their name, and no longer counted', () => {
  const work = addTask([], { title: 'Look at the fixture', owner: 'Ana', issue: 'R3:Safety stops' }, { by: 'Tom', now });
  const b = inbox({ issues, work, now });
  assert.equal(b.action.length, 0);
  assert.deepEqual(b.hand.map(i => [i.id, i.owner]), [['R3:Safety stops', 'Ana']]);
  assert.equal(b.counts.total, 1);
  assert.equal(inbox({ issues, work: addTask([], { title: 'x', issue: 'R3:Safety stops' }, { by: 'Tom', now }), now }).hand[0].owner, '', 'nobody named');
});

test('a repair being checked is in hand, not asked for again', () => {
  const b = inbox({ issues, checking: ['R3:Safety stops'], now });
  assert.deepEqual([b.action.length, b.hand[0].checking], [0, true]);
});

test('a task whose problem the readings no longer show asks to be closed', () => {
  const work = addTask([], { title: 'Look at the fixture', issue: 'R9:Grip time' }, { by: 'Tom', now: now - DAY });
  const b = inbox({ issues: [], work, now });
  assert.equal(b.review.length, 1);
  assert.deepEqual([b.review[0].source, b.review[0].task.id], ['fixed', work[0].id]);
});

test('service comes once, whether the floor or the plan says so, and overdue asks for action', () => {
  const services = followupsFrom({ rows: [{ id: 'A1', name: 'Arm 1', href: '#/robots/A1', service: { overdue: true, hours: 30 } }, { id: 'A2', name: 'Arm 2', href: '#/robots/A2', service: { days: 5, hours: 40 } }], now });
  const b = inbox({ issues: rankIssues([], { service: [{ id: 'A2', hoursLeft: 40 }] }), services, now });
  assert.deepEqual(b.action.map(i => i.id), ['A1:service']);
  assert.deepEqual(b.review.map(i => i.id), ['A2:service']);
});

test('an order marked done stays away for a week, or until it gets worse', () => {
  const warn = { ...late, sev: 'warn' }, item = inbox({ orders: [warn], now }).review[0], work = settle([], item, { by: 'Tom', now });
  assert.equal(inbox({ orders: [warn], work, now: now + DAY }).counts.total, 0);
  assert.equal(inbox({ orders: [late], work, now: now + DAY }).counts.total, 1);
  assert.equal(inbox({ orders: [warn], work, now: now + 8 * DAY }).counts.total, 1);
});

test('a service the floor ranks, with no plan to back it, also stays away once done', () => {
  const floor = rankIssues([], { service: [{ id: 'A5', hoursLeft: 40 }] }), item = inbox({ issues: floor, now }).review[0];
  assert.equal(item.source, 'service');
  assert.equal(inbox({ issues: floor, work: settle([], item, { by: 'Tom', now }), now }).counts.total, 0);
});

test('taking an item on makes one task for it, in George\'s name when he suggested it', () => {
  const b = inbox({ issues, orders: [late], suggestions: [job], now });
  const [w] = takeUp([], b.action[0], { by: 'Tom', now, owner: 'Ana', due: '2027-02-01' });
  assert.deepEqual([w.title, w.action, w.issue, w.owner, w.due, w.source], ['It keeps stopping after a current jump on the elbow, Cell 3', 'Look at the fixture.', 'R3:Safety stops', 'Ana', '2027-02-01', 'halberd']);
  // A cost typed with it is kept, on George's suggestion and on any other item.
  for (const item of [b.action[0], b.action[1]]) assert.equal(takeUp([], item, { by: 'Tom', now, eur: '40' })[0].eur, 40);
  const [o] = takeUp([], b.action[1], { by: 'Tom', now, action: 'Ring them.' });
  assert.deepEqual([o.issue, o.action, o.source, findingHref(o.issue)], ['order:J1', 'Ring them.', 'person', null]);
  const mine = takeUp([], b.action[1], { by: 'Tom', now });
  assert.equal(inbox({ orders: [late], work: mine, now }).hand.length, 1);
  assert.equal(inbox({ orders: [late], work: takeBack(mine, mine[0].id), now }).action.length, 1);
});

test('good to know is never counted, an empty site has no items and one robot works', () => {
  const info = [{ id: 'reasons', title: 'Give a reason for 3 hours', href: '#/why' }];
  const b = inbox({ info, now });
  assert.deepEqual([b.info, b.counts.total], [info, 0]);
  assert.deepEqual(inbox().counts, { action: 0, review: 0, approval: 0, hand: 0, total: 0 });
  assert.equal(inbox({ issues: rankIssues([cell1], { every: true }), now }).counts.total, 1);
});

test('a problem answered "not a problem" leaves the floor and the inbox; the next one on the robot takes its place', () => {
  const two = { ...cell3, findings: [stops, { level: 'watch', check: 'Grip time', detail: 'Up 12%' }] }, skip = ['R3:Safety stops'];
  assert.deepEqual(rankIssues([two], { skip }).map(i => [i.id, i.sev]), [['R3:Grip time', 'warn']]);
  assert.equal(rankIssues([cell3], { skip }).length, 0);
  assert.equal(rankIssues([{ ...cell3, status: 'Fault' }], { skip })[0].title, 'In fault');
});

test('a suggestion about a problem is named as the finding is, and keeps its key', () => {
  const [s] = checkSuggestions(cell1);
  assert.equal(named(s), 'The gripper is slow to close, Cell 1');
  assert.equal(named(spare), spare.title);
  assert.equal(approve([], s, { by: 'Tom', now })[0].title, named(s));
  assert.equal(closeTask(approve([], s, { by: 'Tom', now }), 'none', { by: 'x', now })[0].state, 'open');
});

test('a problem says what was read, without the advice its next step already gives', () => {
  const box = inbox({ issues: [{ id: 'R1:Grip time', subject: 'R1', name: 'Cell 1', title: 'Grip time', sev: 'warn', fact: '294 ms from grip to gripped against 210 ms at baseline (+40%). Check the gripper\'s air or fingers.' }] });
  assert.equal(box.review[0].fact, '294 ms from grip to gripped against 210 ms in its first days (+40%).');
  assert.match(box.review[0].next, /^Check the gripper's air pressure/);
});

test('a suggestion about a problem somebody closed as no problem does not come back', () => {
  const s = { key: 'fault:m:pal:Alarms', issue: 'm:pal:Alarms', title: 'It raises more alarms than normal', action: 'Find out why.' };
  assert.equal(inbox({ suggestions: [s], now: 1 }).counts.approval, 1);
  assert.equal(inbox({ suggestions: [s], skip: ['m:pal:Alarms'], now: 1 }).counts.total, 0);
});

test('a page finds an item by its id, and the worst one on a robot', () => {
  const at = (check, sev) => ({ id: `R1:${check}`, subject: 'R1', name: 'Cell 1', sev, title: check, fact: '' });
  const work = addTask([], { title: 'Check it', issue: 'R1:Grip time' }, { by: 'Ana', now });
  const B = inbox({ issues: [at('Cycle time', 'warn'), at('Grip time', 'crit')], work, now });
  assert.equal(itemOn(B, 'R1').id, 'R1:Grip time', 'the worst, even when someone has it');
  assert.equal(findItem(B, 'R1:Cycle time').stands, 'new');
  assert.equal(itemOn(B, 'R2'), null); assert.equal(findItem(B, 'nothing'), null);
});

test('of two equal problems, the one that came first stays the one, even once it has a task', () => {
  const at = check => ({ id: `R1:${check}`, subject: 'R1', name: 'Cell 1', sev: 'crit', title: check, fact: '' }), two = [at('Grip time'), at('Cycle time')];
  assert.equal(itemOn(inbox({ issues: two, now }), 'R1').id, 'R1:Grip time');
  const work = addTask([], { title: 'Check it', issue: 'R1:Grip time' }, { by: 'Ana', now }), B = inbox({ issues: two, work, now });
  assert.equal(itemOn(B, 'R1').id, 'R1:Grip time');
  assert.deepEqual([B.action.map(i => i.id), B.hand.map(i => i.id)], [['R1:Cycle time'], ['R1:Grip time']], 'the lists are as before');
});

test('an item is found however a page words its id, and among what waits for approval', () => {
  const B = inbox({ issues: rankIssues([], { service: [{ id: 'A2', hoursLeft: 40 }] }), suggestions: [spare], now });
  assert.equal(findItem(B, 'A2:Service').id, 'A2:service');
  assert.equal(findItem(B, spare.key).source, 'george');
});

test('where a problem stands is the newest open record of it, under the id the inbox uses', () => {
  const r = (check, state, from, open = true) => ({ subject: 'R1', check, state, from, open });
  const at = standingOf([r('Grip time', 'still', 200), r('Grip time', 'confirmed', 100), r('Cycle time', 'wrong', 300, false), r('Cycle time', 'approved', 50), r('Joint current', 'fixed', 10, false),
    { subject: 'm:pal', check: 'Blocked by the next machine', state: 'checking', from: 1, open: true }, { subject: 'A1', check: 'service', state: 'new', from: 1, open: true }]);
  assert.deepEqual([...at].sort(), [['A1:service', 'new'], ['R1:Cycle time', 'approved'], ['R1:Grip time', 'still'], ['m:pal:Blocked', 'checking']]);
  assert.equal(standingOf([]).size, 0);
});

test('once the findings record is read, it alone says which repairs are being checked', () => {
  // One repair over two checks: as the arm's own hours tell it, every one of them is still being checked.
  const asTold = ['R3:Safety stops', 'R1:Grip time'], record = [{ subject: 'R3', check: 'Safety stops', open: true, state: 'new', from: now }, { subject: 'R1', check: 'Grip time', open: true, state: 'checking', from: now }];
  assert.deepEqual(checkingOf(null, asTold), asTold, 'before it is read, the hours are all there is');
  const b = inbox({ issues, checking: checkingOf(record, asTold), standing: standingOf(record), now });
  assert.equal(findItem(b, 'R3:Safety stops').stands, 'new');
  assert.equal(findItem(b, 'R1:Grip time').stands, 'checking');
});

test('a rule does not bring back a problem somebody closed as no problem', () => {
  const rule = { key: 'k', id: 'R1:Grip time', sev: 'attn', title: 'Cell 1: Grip time at Watch', fact: '', href: '#/robot/R1' };
  assert.equal(inbox({ rules: [rule], now }).counts.total, 1);
  assert.equal(inbox({ rules: [rule], skip: ['R1:Grip time'], now }).counts.total, 0);
  assert.equal(inbox({ rules: [{ ...rule, id: '' }], skip: ['R1:Grip time'], now }).counts.total, 1, 'one about no problem stays');
});

test('a task is drawn from its own item, and stands for itself when the list has none', () => {
  const [a, b] = ['First', 'Second'].map((title, k) => addTask([], { title, issue: 'R3:Safety stops' }, { by: 'Tom', now: now - k })[0]);
  const own = itemFor(inbox({ issues, work: [a], now }), a);
  assert.deepEqual([own.id, own.name, own.task.id], ['R3:Safety stops', 'Cell 3', a.id]);
  const B = inbox({ issues, work: [a, b], now });
  assert.deepEqual([a, b].map(t => itemFor(B, t).task.id), [a.id, b.id], 'two on one problem: each keeps its own');
  const [loose] = addTask([], { title: 'Sweep up' }, { by: 'Tom', now });
  assert.deepEqual([itemFor(B, loose).id, itemFor(B, loose).title, itemFor(B, loose).name], [loose.id, 'Sweep up', '']);
});

test('done on something a person already has closes their task, and makes no second entry', () => {
  const o = { ...late, sev: 'warn' }, item = inbox({ orders: [o], now }).review[0], work = takeUp([], item, { by: 'Ana', now }), after = settle(work, item, { by: 'Tom', now: now + 5 });
  assert.deepEqual(after.map(t => [t.id, t.state, t.closedBy]), [[work[0].id, 'done', 'Tom']]);
});

test('marked done twice, the second finds it done: one entry, and nothing to save', () => {
  const o = { ...late, sev: 'warn' }, item = inbox({ orders: [o], now }).review[0], once = settle([], item, { by: 'Ana', now });
  assert.equal(settle(once, item, { by: 'Tom', now: now + 5 }), null);
  assert.equal(settle(settle(takeUp([], item, { by: 'Ana', now }), item, { by: 'Ana', now }), item, { by: 'Tom', now: now + 5 }), null, 'nor when the first closed a task');
  assert.equal(settle(once, { ...item, sev: 'crit' }, { by: 'Tom', now: now + 5 }).length, 2, 'but one that has got worse since is listed again, and can be');
  assert.equal(settle(once, item, { by: 'Tom', now: now + 8 * DAY }).length, 2, 'and so is one done over a week ago');
});

test('an open finding the readings no longer flag stays in the list, once, until it is closed', () => {
  const kept = [{ id: 'R5:Safety stops', subject: 'R5', name: 'Cell 5', sev: 'crit', title: 'Safety stops', says: 'It keeps stopping', next: 'Look at the fixture.', fact: 'The readings it was seen in are no longer held.' }, { id: 'R3:Safety stops', subject: 'R3', name: 'Cell 3', sev: 'crit', title: 'Safety stops', says: 'x', next: '', fact: '' }];
  const b = inbox({ issues, kept, standing: new Map([['R5:Safety stops', 'confirmed']]), now }), i = b.action.find(x => x.subject === 'R5');
  assert.deepEqual([i.title, i.href, i.stands, i.fact], ['It keeps stopping', findingHref('R5:Safety stops'), 'confirmed', kept[0].fact]);
  assert.equal(all(b).filter(x => x.subject === 'R3').length, 1, 'one the floor flags too is listed once');
  const work = addTask([], { title: 'x', issue: 'R5:Safety stops' }, { by: 'Ann', now });
  assert.ok(inbox({ issues, kept, work, now }).hand.some(x => x.subject === 'R5'));
});
test('an old open task does not cover a problem that went away and began again, and a new yes can be given', () => {
  const id = 'R3:Grip time', D = 86400, issues = [{ id, sev: 'crit', subject: 'R3', name: 'Cell 3', title: 'Grip time', fact: 'Slow.' }];
  const rec = (from, more) => ({ subject: 'R3', check: 'Grip time', from, last: from + D, ...more });
  const work = [{ id: 'old', issue: id, title: 'x', state: 'open', at: 11 * D, owner: 'Bo' }];
  const stayed = inbox({ issues, work, records: [rec(10 * D, { open: true, state: 'approved' })], now: 90 * D });
  assert.equal(stayed.hand[0].stands, 'approved');
  const records = [rec(10 * D, { open: false, state: 'gone' }), rec(40 * D, { open: true, state: 'new' })];
  const again = inbox({ issues, work, records, standing: standingOf(records), now: 90 * D });
  assert.deepEqual([again.counts.action, again.counts.hand, again.action[0].stands], [1, 0, 'new']);
  assert.match(again.action[0].fact, /^Slow\. An earlier yes was for the time before, so this needs its own answer\.$/);
  const taken = takeUp(currentWork(records, work), again.action[0], { by: 'Ann', now: 90 * D });
  assert.equal(inbox({ issues, work: [taken[0], ...work], records, now: 90 * D }).hand[0].task.id, taken[0].id);
});

// ---- The areas' items (site/app/areas.js) ----
const held = { id: 'quality:hold:h1', source: 'quality', sev: 'crit', name: 'Lot 7', title: 'Parts are on hold', fact: 'Bore too large', next: 'Decide what happens to them', href: '#/quality' };
const low = { id: 'stock:low:tips', source: 'stock', sev: 'warn', name: 'Tips', title: 'It is below its minimum', fact: '3 in stock', next: 'Ask for more.', href: '#/stock/item/tips' };
const ask = { id: 'stock:approve:p1', source: 'stock', sev: 'warn', name: 'Tips', title: 'A purchase request waits for a yes', fact: '20 pieces', next: 'Approve or reject it.', href: '#/stock/buying' };

test('an area\'s items go in the same groups: act now, review, and a request that waits for a yes', () => {
  const b = inbox({ areas: [low, ask, held], now });
  assert.deepEqual([b.action, b.review, b.approval].map(g => g.map(i => i.id)), [[held.id], [low.id], [ask.id]]);
  assert.equal(b.counts.total, 3);
  const quote = { ...ask, id: 'quotes:approve:q1:v2', source: 'quotes', name: 'Quote 2', title: 'A quote waits for approval' }, one = inbox({ areas: [quote], now });
  assert.deepEqual([one.approval.map(i => i.id), one.counts.total], [[quote.id], 1]);
  assert.equal(findingHref(quote.id), null);
  assert.equal(b.action[0].source, 'quality'); assert.equal(b.action[0].href, '#/quality');
  assert.equal(findingHref(held.id), null, 'not a finding');
  assert.equal(inbox({ areas: [{ ...low, title: 'Tips are low' }], now }).review[0].name, '', 'a title that names it is not followed by the name again');
});

test('a task takes an area\'s item on, done keeps it off for a week unless it got worse', () => {
  const work = takeUp([], inbox({ areas: [low], now }).review[0], { by: 'Ana', now });
  const b = inbox({ areas: [low], work, now });
  assert.deepEqual([b.counts.total, b.hand[0].id], [0, low.id]);
  const done = closeTask(work, work[0].id, { by: 'Ana', now });
  assert.equal(done[0].unchecked, undefined, 'no readings check it');
  assert.equal(inbox({ areas: [low], work: done, now: now + DAY }).counts.total, 0);
  assert.equal(inbox({ areas: [{ ...low, sev: 'crit' }], work: done, now: now + DAY }).counts.action, 1);
  assert.equal(inbox({ areas: [low], work: done, now: now + 8 * DAY }).counts.total, 1);
});

test('a task for an area is called done with only when that area has answered', () => {
  const work = takeUp([], low, { by: 'Ana', now: now - DAY });
  assert.equal(inbox({ work, now }).review.length, 0, 'the area is not read yet, or could not be');
  const [i] = inbox({ work, read: ['stock'], now }).review;
  assert.equal(i.source, 'fixed'); assert.match(i.fact, /Stock no longer lists this/);
});

test('one thing is listed once: what the inbox has already wins over an area that says the same', () => {
  const flow = { id: 'flow:wait:R1:R3', source: 'flow', sev: 'warn', name: 'Cell 3', title: 'Cell 3 has stopped', fact: '', next: '', href: '#/flow', same: ['readers:R3', 'orders:stopped:R3'] };
  const gone = { id: 'readers:R3', source: 'readers', sev: 'warn', name: 'Cell 3', title: 'Readings missing', fact: '', next: '', href: '#/readers' };
  assert.deepEqual(all(inbox({ areas: [gone, flow], now })).map(i => i.id), ['readers:R3']);
  assert.deepEqual(all(inbox({ areas: [flow], now })).map(i => i.id), [flow.id], 'alone it is listed');
  const own = { id: 'readers:R3:stops', source: 'readers', sev: 'crit', name: 'Cell 3', title: 'Past your limit', fact: '', next: '', href: '#/readers/alerts', same: ['R3:Safety stops'] };
  assert.equal(all(inbox({ issues, areas: [own], now })).filter(i => /R3/.test(i.id)).length, 1);
  assert.equal(all(inbox({ areas: [own], skip: ['R3:Safety stops'], now })).length, 0, 'someone said it is not a problem');
  const back = { id: 'approvals:a1', source: 'approvals', sev: 'warn', name: '', title: 'Sent back for changes: x', fact: '', next: '', href: '#/approvals', same: [spare.key] };
  assert.deepEqual(all(inbox({ suggestions: [spare], areas: [back], now })).map(i => i.source), ['george']);
  const work = takeUp([], own, { by: 'Ana', now: now - DAY }), b = inbox({ issues, areas: [own], work, read: ['readers'], now });
  assert.equal(b.hand.length, 1, 'one someone already has a task for stays with them'); assert.equal(b.review.filter(i => i.source === 'fixed').length, 0);
});

test('an area that fails leaves the others, and is not taken to have answered', () => {
  const got = askAreas([{ key: 'stock', needs: () => [low] }, { key: 'people', needs: () => { throw new Error('no'); } }, { key: 'quality', needs: () => [held] }]);
  assert.deepEqual(got, { areas: [low, held], read: ['stock', 'quality'] });
});

test('each area names what says the same as its item', async () => {
  const { attention: flow } = await import('./flow.mjs'), { attention: orders } = await import('./orderplan.mjs'), { attention: approvals } = await import('./approvals.mjs');
  const stop = { stopped: { silent: false, phrase: 'has made nothing since 10:00' }, pile: null, to: 'R3', toName: 'Cell 3' };
  const cells = [{ serial: 'R3', name: 'Cell 3', stopped: 6, orders: ['Lids'] }], two = flow({ waiting: [{ from: 'R1', fromName: 'Cell 1', ...stop }, { from: 'R2', fromName: 'Cell 2', ...stop }] });
  assert.deepEqual(all(inbox({ areas: two, now })).map(i => i.id), ['flow:wait:R1:R3'], 'one stopped station, however many feed it');
  assert.deepEqual(all(inbox({ areas: [...orders({ cells }), ...two], now })).map(i => i.id), ['orders:stopped:R3'], 'the orders waiting on it make it act now');
  const [pile] = flow({ waiting: [{ from: 'R1', fromName: 'Cell 1', to: 'm-conv', toName: 'Conveyor', pile: 90, hours: 6, sure: 'count' }] });
  assert.ok(pile.same.includes('m:m-conv:Waiting for parts') && pile.same.includes('R1:Blocked'), 'the inbox never says that a machine waits for parts and that parts pile up before it');
  const [back] = approvals({ records: [{ id: 'a1', title: 'Order tips', answer: 'changes', why: 'Fewer', by: 'Ana', at: now, ref: 'purchase:p1' }], purchases: [{ id: 'p1', state: 'draft' }] });
  assert.deepEqual(all(inbox({ areas: [ask, back], now })).map(i => i.id), [ask.id], 'a purchase request sent back is still Stock\'s one request');
});
