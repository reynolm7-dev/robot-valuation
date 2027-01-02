import test from 'node:test';
import assert from 'node:assert/strict';
import { nextStep, problemStep, forRole } from './nextstep.mjs';
import { inbox } from './inbox.mjs';
import { addTask } from './work.mjs';
import { AREAS } from './steps.mjs';

const NOW = Date.UTC(2027, 0, 20, 12) / 1000, by = { by: 'Ana', now: NOW };
const issue = { id: 'R1:Grip time', subject: 'R1', name: 'Cell 1', sev: 'crit', title: 'Grip time', fact: 'Grip 0.52 s' };
const only = o => { const B = inbox({ now: NOW, ...o }); return [...B.action, ...B.review, ...B.approval, ...B.hand][0]; };
const step = (o = {}) => nextStep(only({ issues: [issue], ...o }));

test('a problem asks for one thing at a time: is it real, approve, record, then wait', () => {
  assert.deepEqual([step().do, step().text], ['answer', 'Say if it is a real problem']);
  const said = step({ standing: new Map([['R1:Grip time', 'confirmed']]) });
  assert.deepEqual([said.do, said.text], ['approve', 'Approve the repair']);
  const work = addTask([], { title: 'Check it', issue: issue.id }, by);
  assert.deepEqual([step({ work }).do, step({ work }).text], ['record', 'Record the repair']);
  const wait = step({ checking: [issue.id] });
  assert.equal(wait.do, null, 'nothing to press while Halberd reads'); assert.equal(wait.text, 'Halberd is checking the repair');
});

test('an open task and a repair being checked are newer than what the record last said', () => {
  const standing = new Map([['R1:Grip time', 'confirmed']]), work = addTask([], { title: 'Check it', issue: issue.id }, by);
  assert.equal(step({ standing, work }).do, 'record');
  assert.equal(step({ standing, checking: [issue.id] }).do, null);
});

test('a repair that did not hold needs another decision, which is made on the finding', () => {
  const s = step({ standing: new Map([['R1:Grip time', 'still']]) });
  assert.deepEqual([s.do, s.text, s.href], ['again', 'Decide again', '#/finding/R1%3AGrip%20time']);
  assert.equal(s.more.length, 0, 'the main action already opens the finding');
});

test('a problem always keeps its finding one press away', () => {
  for (const o of [{}, { checking: [issue.id] }, { work: addTask([], { title: 'Check it', issue: issue.id }, by) }])
    assert.deepEqual(step(o).more, [{ do: 'open', text: 'Open the finding', href: '#/finding/R1%3AGrip%20time' }]);
});

test('the finding page and the panels word a step the same way', () => {
  assert.equal(problemStep('new').text, step().text);
  assert.equal(problemStep('approved').text, 'Record the repair');
  for (const s of ['fixed', 'gone', 'left', 'wrong']) assert.equal(problemStep(s), null, `${s} asks for nothing`);
});

test('an order opens, a line opens Production, and neither is approved like a repair', () => {
  const order = step({ issues: [], orders: [{ id: 'j1', name: 'Bracket', sev: 'crit', fact: 'Late', href: '#/job/j1' }] });
  assert.deepEqual([order.do, order.text, order.href], ['open', 'Open the order', '#/job/j1']);
  assert.deepEqual(order.more.map(x => x.do), ['take', 'settle']);
  const line = step({ issues: [], lines: [{ id: 'Line A', sev: 'warn', fact: '80 of 100', href: '#/production' }] });
  assert.deepEqual([line.do, line.text, line.href], ['open', 'Open Production', '#/production']);
});

test('a service is booked, then marked done', () => {
  const services = [{ subject: 'R1', name: 'Cell 1', detail: 'Due in 3 days', href: '#/robot/R1' }], due = step({ issues: [], services });
  assert.deepEqual([due.do, due.text], ['take', 'Book the service']);
  const work = addTask([], { title: 'Service', issue: 'R1:service' }, by);
  assert.deepEqual([step({ issues: [], services, work }).do, step({ issues: [], services, work }).text], ['done', 'Mark done']);
});

test('what George suggests is approved or dismissed, and a task whose problem has gone is closed', () => {
  const g = step({ issues: [], suggestions: [{ key: 'k1', title: 'Use the spare hours', action: 'Run Bracket on Cell 2' }] });
  assert.deepEqual([g.do, g.text, g.more.map(x => x.do)], ['approve', 'Approve', ['dismiss']]);
  const work = addTask([], { title: 'Check it', issue: issue.id }, { by: 'Ana', now: NOW - 7200 });
  assert.deepEqual([step({ issues: [], work }).do, step({ issues: [], work }).text], ['close', 'Close task']);
});

test('a robot in fault with nothing read has no finding, so it becomes a task', () => {
  const s = step({ issues: [{ ...issue, id: 'R1:status', title: 'Stopped' }] });
  assert.deepEqual([s.do, s.text, s.more], ['take', 'Make a task', []]);
});

test('a rule\'s to-do that no finding stands behind is made a task or marked done, whatever check it names', () => {
  for (const id of ['R1:Any check', 'R1:Joint current', 'R1:Grip time']) {
    const rules = [{ key: 'r|R1|d', id, sev: 'attn', title: 'Cell 1: Grip time at Watch', fact: 'From the rule Slow grip', href: '#/robot/R1' }], s = step({ issues: [], rules });
    assert.deepEqual([s.do, s.text, s.more.map(x => x.do)], ['take', 'Make a task', ['settle']], id);
    const work = addTask([], { title: 'Check it', issue: id }, by), t = step({ issues: [], rules, work });
    assert.deepEqual([t.do, t.text], ['done', 'Mark done'], `${id}, once it is a task`);
  }
  const listed = step({ rules: [{ key: 'r', id: 'R1:Grip time', sev: 'attn', title: 'x' }] });
  assert.equal(listed.do, 'answer', 'a problem the floor lists is the one that counts');
});

test('a task made from a mark only a lens draws is marked done: there is no finding to record a repair on', () => {
  for (const what of ['safety', 'lost', 'request', 'service']) {
    const task = addTask([], { title: 'Check it', issue: `R1:${what}` }, by)[0];
    assert.equal(nextStep({ id: task.issue }).do, 'take', what);
    assert.deepEqual([nextStep({ id: task.issue, task }).do, nextStep({ id: task.issue, task }).text], ['done', 'Mark done'], what);
  }
  const task = addTask([], { title: 'Check it', issue: 'R1:Safety stops' }, by)[0];
  assert.equal(nextStep({ id: task.issue, task }).do, 'record', 'a real finding\'s task still asks for the repair');
});

test('a robot or machine at its normal opens its full record', () => {
  assert.deepEqual(nextStep(null, { href: '#/robot/R1' }), { do: 'open', text: 'Open the full record', href: '#/robot/R1', more: [] });
});

test('a task added by hand is marked done: there is no problem behind it to record a repair on', async () => {
  const { itemFor } = await import('./inbox.mjs'), { addTask } = await import('./work.mjs');
  const t = addTask([], { title: 'Sweep the outfeed' }, { by: 'Ana', now: 1 })[0];
  assert.equal(nextStep(itemFor({ action: [], review: [], approval: [], hand: [] }, t)).text, 'Mark done');
});

test('an area\'s item opens its page, with a task beside it and no Done; with a task it is marked done', () => {
  const item = { id: 'quality:hold:h1', source: 'quality', sev: 'crit', name: 'Lot 7', title: 'Parts are on hold', fact: '', next: '', href: '#/quality' };
  const s = step({ issues: [], areas: [item] });
  assert.deepEqual([s.do, s.text, s.href], ['open', 'Open Quality', '#/quality']);
  assert.deepEqual(s.more, [{ do: 'take', text: 'Make a task' }]);
  assert.equal(step({ issues: [], areas: [item], work: addTask([], { title: 'Look', issue: item.id }, by) }).do, 'done');
});

test('every area is called what its page is called', async () => {
  const { MODULES } = await import('../site/app/modules.js');
  for (const [k, label] of Object.entries(AREAS)) if (!['quotes', 'drawings', 'stepwork', 'money'].includes(k)) assert.equal(MODULES.find(m => m.key === k)?.label, label);   // these are parts of Orders and of Profit
  const s = step({ issues: [], areas: [{ id: 'quotes:approve:q:v1', source: 'quotes', sev: 'warn', name: 'Quote 2', title: 'A quote waits for approval', fact: '', next: '', href: '#/orders/quotes/q' }] });
  assert.deepEqual([s.do, s.text, s.href], ['open', 'Open the quote', '#/orders/quotes/q']);
});

test('nobody is offered a press their role would be refused', () => {
  const as = (role, o) => { const x = only({ issues: [issue], ...o }); return forRole(nextStep(x), x, role); }, said = { standing: new Map([['R1:Grip time', 'confirmed']]) }, work = addTask([], { title: 'Check it', issue: issue.id }, by);
  for (const role of ['owner', 'manager', undefined]) assert.deepEqual(as(role, said), step(said), String(role));
  assert.equal(as('technician').do, 'answer'); assert.equal(as('technician', { work }).do, 'record');
  assert.deepEqual([as('technician', said).do, as('technician', said).text], ['approve', 'Take the repair on']);
  const job = { source: 'job', id: 'task:1' }, waits = forRole(nextStep(job), job, 'technician'); assert.deepEqual([waits.do, waits.text], [null, 'Waits for an owner or a manager']);
  const george = { source: 'george', id: 'g' }; assert.deepEqual([forRole(nextStep(george), george, 'technician').text, forRole(nextStep(george), george, 'technician').more.map(m => m.do)], ['Take it on', ['dismiss']]);
  const looks = as('viewer', said); assert.equal(looks.do, null); assert.equal(looks.text, 'Waits for approval'); assert.deepEqual(looks.more.map(m => m.do), ['open'], 'a link still leads somewhere');
  assert.equal(as('viewer', { work }).text, 'Waits for the repair');
  const none = forRole(nextStep(null, { href: '#/robot/R1' }), null, 'viewer'); assert.equal(none.href, '#/robot/R1');
});
