import { test } from 'node:test';
import assert from 'node:assert/strict';
import { report, nowOf, stepsOf, attention, keptSteps, lastSteps, planWith, beganAt } from './stepwork.mjs';
import { draftPlan, release } from './reserve.mjs';

const steps = [{ station: 'lathe', minutes: 1, note: 'Turn', place: 'Lathe' }, { station: 'mill', minutes: null, note: 'Mill', place: 'Mill' }];
const order = (more = {}) => ({ job: 'a', name: 'Brackets', qty: 100, left: 100, steps, ...more });
const start = (over = {}) => ({ jobs: [{ id: 'a', name: 'Brackets' }], plans: [{ version: 1, orders: [order()] }], work: [], ...over });
let k = 0;
// Sends requests one after another, each with the step's latest number, and gives back what is kept.
const run = (s, asks) => asks.reduce((s, a) => ({ ...s, work: report(s, { id: `r${++k}`, job: 'a', version: 1, n: nowOf(s.work, 'a', a.step)?.n || 0, ...a }, { by: 'Ann', at: 1000 + k }) }), s);
const refused = (s, a, why) => assert.throws(() => run(s, [a]), { message: why });
const go = (step, good, scrap = 0) => [{ step, what: 'start' }, { step, what: 'count', good, scrap }];

test('a step goes from not started to finished, and what was made is a total, not added up twice', () => {
  const s = run(start(), [...go(1, 40), { step: 1, what: 'count', good: 100, scrap: 2 }, { step: 1, what: 'done' }]), now = nowOf(s.work, 'a', 1);
  assert.deepEqual([now.state, now.good, now.scrap, now.n], ['done', 100, 2, 4]);
  assert.equal(now.began, s.work.find(w => w.what === 'start').at);
  assert.equal(s.work.length, 4, 'every report is kept');
});
test('the same request sent twice is kept once, and its ID can not be used for something else', () => {
  const s = start(), a = { id: 'x', job: 'a', step: 1, version: 1, n: 0, what: 'start' }, once = report(s, a, { by: 'Ann', at: 1 });
  assert.equal(report({ ...s, work: once }, a, { by: 'Ann', at: 2 }), once);
  assert.throws(() => report({ ...s, work: once }, { ...a, step: 2 }, { by: 'Ann', at: 2 }), { message: 'this report was already used for another step' });
});
test('two people on one step: the second is told, not merged', () => refused(run(start(), go(1, 10)), { step: 1, n: 1, what: 'count', good: 20, scrap: 0 }, 'there is a newer report on this step, by Ann: look at it again'));
test('a report is for the latest plan, an open order in it and a step it has', () => {
  refused(start({ plans: [] }), { step: 1, what: 'start' }, 'no plan has been released yet');
  refused(start({ plans: [{ version: 2, orders: [order()] }, { version: 1, orders: [order()] }] }), { step: 1, what: 'start' }, 'version 2 of the plan has been released since: read it first');
  refused(start({ plans: [{ version: 1, orders: [] }] }), { step: 1, what: 'start' }, 'that order is not in the plan');
  refused(start({ jobs: [{ id: 'a', name: 'Brackets', finished: { at: 1 } }] }), { step: 1, what: 'start' }, 'Brackets is no longer open');
  refused(start(), { step: 3, what: 'start' }, 'that step is not in the plan');
  refused(start(), { step: 1, what: 'dance' }, 'that is not something a step can be told');
});
test('a step can not begin, take or finish more than the step before has given', () => {
  refused(start(), { step: 2, what: 'start' }, 'nothing good has come from step 1 yet');
  const s = run(start(), [...go(1, 40, 1), ...go(2, 30, 2)]);
  refused(s, { step: 2, what: 'count', good: 39, scrap: 2 }, 'only 40 good have come from step 1');
  refused(s, { step: 1, what: 'count', good: 31, scrap: 0 }, 'step 2 has already taken 32');
  refused(s, { step: 2, what: 'done' }, 'step 1 is not finished');
  const t = run(s, [{ step: 1, what: 'done' }]);
  refused(t, { step: 2, what: 'done' }, '8 are still waiting at this step');
  const u = run(t, [{ step: 2, what: 'count', good: 38, scrap: 2 }, { step: 2, what: 'done' }]);
  refused(u, { step: 1, what: 'reopen' }, 'step 2 is finished: open that one again first');
  assert.equal(nowOf(run(u, [{ step: 2, what: 'reopen' }]).work, 'a', 2).state, 'going');
});
test('counts are whole numbers, and only what is new is kept', () => {
  const s = run(start(), go(1, 10));
  for (const bad of [{ good: '5', scrap: 0 }, { good: -1, scrap: 0 }, { good: 1.5, scrap: 0 }, { good: 1 }, { good: 2e6, scrap: 0 }]) refused(s, { step: 1, what: 'count', ...bad }, 'say how many are good and how many are scrap, as whole numbers');
  refused(s, { step: 1, what: 'count', good: 10, scrap: 0 }, 'those are the figures already kept');
  refused(start(), { step: 1, what: 'count', good: 1, scrap: 0 }, 'start this step first');
  refused(start(), { step: 1, what: 'done' }, 'start this step first');
  refused(run(start(), [{ step: 1, what: 'start' }]), { step: 1, what: 'done' }, 'say how many were made first');
  refused(s, { step: 1, what: 'start' }, 'this step has already begun');
  const d = run(s, [{ step: 1, what: 'done' }]);
  for (const what of ['start', 'count', 'block', 'done']) refused(d, { step: 1, what, good: 11, scrap: 0, why: 'x' }, 'this step is finished: open it again to change it');
  refused(s, { step: 1, what: 'reopen' }, 'this step is not finished');
});
test('a stopped step says why, keeps its count, and goes back to where it was', () => {
  refused(start(), { step: 1, what: 'block', why: '  ' }, 'say what is stopping it, in up to 200 characters');
  const s = run(start(), [{ step: 1, what: 'block', why: ' No bar ' }]); assert.equal(nowOf(s.work, 'a', 1).why, 'No bar');
  refused(s, { step: 1, what: 'block', why: 'y' }, 'this step is already stopped');
  refused(s, { step: 1, what: 'start' }, 'clear what is stopping it first');
  assert.equal(nowOf(run(s, [{ step: 1, what: 'clear' }]).work, 'a', 1).state, 'waiting');
  const t = run(start(), [...go(1, 10), { step: 1, what: 'block', why: 'Tool broke' }, { step: 1, what: 'count', good: 12, scrap: 0 }]), now = nowOf(t.work, 'a', 1);
  assert.deepEqual([now.state, now.good, now.why], ['blocked', 12, 'Tool broke']);
  refused(t, { step: 1, what: 'done' }, 'clear what is stopping it first');
  const u = nowOf(run(t, [{ step: 1, what: 'clear' }]).work, 'a', 1); assert.deepEqual([u.state, u.why], ['going', null]);
  refused(start(), { step: 1, what: 'clear' }, 'this step is not stopped');
});
test('what a page shows: where each step stands, what waits there, and the work it holds; not known stays not known', () => {
  const s = run(start(), [...go(1, 40, 1), ...go(2, 30, 2)]), [a, b] = stepsOf(s.plans[0].orders[0], s.work);
  assert.deepEqual([a.n, a.state, a.good, a.here, a.minutes], [1, 'going', 40, null, 100]);
  assert.deepEqual([b.n, b.state, b.good, b.here, b.minutes], [2, 'going', 30, 8, null]);
  const [c, d] = stepsOf(order(), []); assert.deepEqual([c.state, c.good, d.here, d.ready], ['waiting', null, null, false]);
  assert.equal(c.ready, true); assert.equal(b.ready, true);
});
test('a step reported finished is only ever called finished by a person: the order itself is not', () => {
  const s = run(start(), [...go(1, 100), { step: 1, what: 'done' }, ...go(2, 100), { step: 2, what: 'done' }]);
  assert.deepEqual(s.jobs, start().jobs);
});
test('a stopped step reaches the inbox with its reason; one of an order that is closed or out of the plan does not', () => {
  const s = run(start(), [...go(1, 10), { step: 1, what: 'block', why: 'Tool broke' }]), [n, ...rest] = attention(s);
  assert.equal(rest.length, 0); assert.equal(n.id, 'stepwork:a:1:3'); assert.equal(n.name, 'Brackets'); assert.match(n.fact, /Tool broke/); assert.match(n.fact, /Lathe/); assert.equal(n.href, '#/orders/work/lathe');
  assert.deepEqual(attention({ ...s, jobs: [] }), []); assert.deepEqual(attention({ ...s, plans: [{ version: 2, orders: [] }] }), []); assert.deepEqual(attention({ ...s, work: null }), []);
});

// ---- The next version of the plan ----
const S = over => ({ items: [], moves: [], promises: [], drawings: [], ...start(), ...over });
const rows = [{ id: 'a', name: 'Brackets', qty: 100, left: 100, cell: 'lathe', place: 'Lathe', from: 1, to: 2, due: null, begun: false, was: [] }];
test('an order with work reported keeps its steps and its place in the next version, even when its route has changed', () => {
  const s = S({ work: run(start(), go(1, 10)).work }), part = { id: 'p', name: 'Brackets', route: [{ station: 'saw', minutes: 1, note: 'Cut' }, ...steps], material: [] };
  const d = draftPlan({ rows, parts: [part], partOf: () => part, s, pick: { a: false }, placeOf: id => id.toUpperCase() });
  assert.equal(d.orders[0].in, true); assert.equal(d.orders[0].worked, true); assert.equal(d.orders[0].rerouted, true); assert.deepEqual(d.orders[0].steps, steps);
  const fresh = draftPlan({ rows, parts: [part], partOf: () => part, s: S(), placeOf: id => id.toUpperCase() }).orders[0];
  assert.equal(fresh.steps.length, 3); assert.equal(fresh.steps[0].place, 'SAW'); assert.ok(!fresh.worked);
});
test('a release that would drop or change a step with work reported is refused, and one that changes only later steps is not', () => {
  const s = S({ work: run(start(), go(1, 10)).work }), who = { by: 'Ann', at: 1, seq: 1 }, rel = orders => release(s, { version: 2, key: 'k', orders }, who);
  const other = [{ ...steps[0], note: 'Turn twice' }, steps[1]], b = { job: 'b', name: 'Plates', steps: [] };
  assert.throws(() => release({ ...s, jobs: [...s.jobs, { id: 'b' }] }, { version: 2, key: 'k', orders: [b] }, who), { message: 'Brackets has work reported at step 1, so that step stays in the plan' });
  assert.throws(() => rel([order({ steps: other })]), { message: 'Brackets has work reported at step 1, so that step stays in the plan' });
  assert.equal(rel([order({ steps: [steps[0], { ...steps[1], note: 'Mill twice' }] })]).plans.length, 2);
  assert.equal(release({ ...s, jobs: [{ id: 'a', finished: {} }, { id: 'b' }] }, { version: 2, key: 'k', orders: [b] }, who).plans.length, 2);
  assert.deepEqual(keptSteps(s), [{ job: 'a', name: 'Brackets', step: 1, was: steps[0] }]);
});

test('the last step of an order says what it has made, and no other step does', () => {
  const plans = [{ version: 1, orders: [{ job: 'a', steps: [{}] }] }, { version: 2, orders: [{ job: 'a', steps: [{}, {}] }, { job: 'b', steps: [{}] }, { job: 'c', steps: [] }] }], w = (job, step, n, good, state) => ({ job, step, n, good, state, at: n });
  assert.deepEqual(lastSteps({ plans, work: [w('a', 1, 1, 50, 'done'), w('b', 1, 1, 5, 'going'), w('b', 1, 2, 9, 'done')] }), { b: { good: 9, at: 2, done: true } });
  assert.deepEqual(lastSteps({ plans: [], work: [] }), {});
});
test('what was made of an order stays known when a later plan leaves it out', () => {
  const plans = [{ version: 2, orders: [{ job: 'b', steps: [{}] }] }, { version: 1, orders: [{ job: 'a', steps: [{}, {}] }, { job: 'b', steps: [{}, {}] }] }], w = (job, step, good) => ({ job, step, n: 1, good, state: 'done', at: 9 });
  assert.deepEqual(lastSteps({ plans, work: [w('a', 2, 40), w('b', 1, 5), w('b', 2, 3)] }), { a: { good: 40, at: 9, done: true }, b: { good: 5, at: 9, done: true } });
  assert.equal(planWith(plans, 'a').version, 1); assert.equal(planWith(plans, 'b').version, 2); assert.equal(planWith(plans, 'x'), null);
});

// ---- Rework, instructions and the check before a step is finished ----
const method = (n, more = {}) => ({ id: `p.1.${n}`, part: 'p', step: 1, station: 'lathe', n, title: 'Turn', lines: ['Turn it'], checks: [], state: 'approved', ...more });
const worked = (...methods) => start({ plans: [{ version: 1, orders: [order({ part: 'p' })] }], methods });
test('rework waits to be put right, and is neither good nor scrap until someone says how it came out', () => {
  const s = run(start(), [{ step: 1, what: 'start' }, { step: 1, what: 'count', good: 30, scrap: 1, rework: 5 }]), now = nowOf(s.work, 'a', 1);
  assert.deepEqual([now.good, now.scrap, now.rework, now.mended], [30, 1, 5, 0]);
  refused(s, { step: 1, what: 'done' }, '5 are still waiting for rework'); refused(s, { step: 1, what: 'mend', good: 4, scrap: 2 }, 'only 5 are waiting for rework'); refused(s, { step: 1, what: 'mend', good: 0, scrap: 0 }, 'say how many came good and how many are scrap, as whole numbers');
  const t = run(s, [{ step: 1, what: 'mend', good: 4, scrap: 1 }]), m = nowOf(t.work, 'a', 1); assert.deepEqual([m.good, m.scrap, m.rework, m.mended], [34, 2, 0, 4]);
  refused(t, { step: 1, what: 'mend', good: 1, scrap: 0 }, 'nothing is waiting for rework at this step'); refused(t, { step: 1, what: 'count', good: 3, scrap: 2 }, '4 came good after rework, so good can not be less');
  assert.equal(nowOf(run(t, [{ step: 1, what: 'done' }]).work, 'a', 1).state, 'done');
});
test('rework takes its parts from the step before, like any other', () => {
  const s = run(start(), go(1, 10)); refused(run(s, [{ step: 2, what: 'start' }]), { step: 2, what: 'count', good: 8, scrap: 1, rework: 2 }, 'only 10 good have come from step 1');
  const t = run(s, [{ step: 2, what: 'start' }, { step: 2, what: 'count', good: 7, scrap: 0, rework: 2 }]); assert.equal(stepsOf(order(), t.work)[1].here, 1); refused(t, { step: 1, what: 'count', good: 8, scrap: 0 }, 'step 2 has already taken 9');
});
test('a report names the revision its sender worked to, and an older one is refused', () => {
  const s = worked(method(1)); refused(s, { step: 1, what: 'start' }, 'revision 1 of the instruction is the one to work to: read it first');
  const on = run(s, [{ step: 1, what: 'start', method: 'p.1.1' }]); assert.equal(on.work[0].method, 'p.1.1');
  const two = { ...on, methods: [method(1), method(2)] }; refused(two, { step: 1, what: 'count', good: 1, scrap: 0, method: 'p.1.1' }, 'revision 2 of the instruction is the one to work to: read it first');
  assert.equal(run(two, [{ step: 1, what: 'block', why: 'No bar' }]).work[0].state, 'blocked', 'a stop is always heard');
  refused({ ...on, methods: [method(1, { state: 'withdrawn' })] }, { step: 1, what: 'count', good: 1, scrap: 0, method: 'p.1.1' }, 'the instruction for this step was withdrawn. Only a stop can be reported until there is a new one');
  refused({ ...on, methods: null }, { step: 1, what: 'count', good: 1, scrap: 0 }, 'the instructions could not be read, so what this step is worked to is not known');
});
test('a step with checks is finished only when what was found is inside the limits', () => {
  const m = method(1, { checks: [{ what: 'Bore', unit: 'mm', low: 19.9, high: 20.1 }] }), M = { method: 'p.1.1' }, s = run(worked(m), [{ step: 1, what: 'start', ...M }, { step: 1, what: 'count', good: 9, scrap: 0, ...M }, { step: 1, what: 'done', ...M }]);
  assert.equal(nowOf(s.work, 'a', 1).state, 'checking'); refused(s, { step: 1, what: 'count', good: 10, scrap: 0, ...M }, 'this step waits for its check: pass it or send it back'); refused(s, { step: 1, what: 'block', why: 'x' }, 'this step waits for its check: pass it or send it back');
  refused(s, { step: 1, what: 'pass', found: [20.5], ...M }, 'Bore is outside its limits: send the step back instead'); refused(s, { step: 1, what: 'fail', why: '', ...M }, 'say what is wrong, in up to 200 characters');
  const back = run(s, [{ step: 1, what: 'fail', why: 'Bore too big', ...M }]); assert.deepEqual([back.work[0].state, back.work[0].why], ['going', 'Bore too big']);
  const ok = run(back, [{ step: 1, what: 'done', ...M }, { step: 1, what: 'pass', found: [20], ...M }]).work[0]; assert.deepEqual([ok.state, ok.found, ok.why], ['done', { values: [20], finished: 'Ann' }, null]);
  refused(run(worked(), go(1, 3)), { step: 1, what: 'pass', found: [] }, 'this step is not waiting for a check');
});
test('a report made earlier keeps the time it was made, and one too old is refused', () => {
  const s = run(start(), [{ step: 1, what: 'start', made: 900 }]); assert.deepEqual([s.work[0].made, s.work[0].began], [900, 900]);
  assert.equal(run(start(), [{ step: 1, what: 'start', made: 9e9 }]).work[0].made, null, 'a clock that runs ahead is not believed');
  assert.throws(() => report(start(), { id: 'o', job: 'a', step: 1, version: 1, n: 0, what: 'start', made: 1 }, { by: 'Ann', at: 8 * 86400 }), { message: 'this was reported more than 7 days ago: look at the step and report it again' });
});
test('a finished step that waits for its check is in the inbox', () => {
  const order = { job: 'a', name: 'A', qty: 5, steps: [{ station: 'L', place: 'Lathe' }] }, work = [{ job: 'a', step: 1, n: 3, state: 'checking', good: 5, scrap: 0, began: 1, by: 'Ann', at: 2 }];
  const [x] = attention({ jobs: [{ id: 'a' }], plans: [{ version: 1, orders: [order] }], work });
  assert.deepEqual([x.id, x.title, x.fact], ['stepwork:check:a:1:3', 'A finished step waits for its check', 'Step 1, at Lathe. Finished by Ann.']);
});
test('hours spent at a step are a total so far, kept apart from its counts', () => {
  const s = { jobs: [{ id: 'a', name: 'A' }], plans: [{ version: 1, orders: [{ job: 'a', name: 'A', part: 'p', steps: [{ station: 'r' }] }] }], work: [], holds: [], inspections: [], methods: [] }, me = { by: 'Ann', at: 10 };
  const go = (what, more = {}) => { s.work = report(s, { id: `h${s.work.length}`, job: 'a', step: 1, version: 1, n: s.work.length, what, ...more }, me); return s.work[0]; };
  assert.throws(() => go('hours', { hours: 2 }), /start this step first/); assert.equal(go('start').hours, null);
  for (const hours of [0, -1, '2', null, 1.234, 100001]) assert.throws(() => go('hours', { hours }), /say the hours spent at this step so far/);
  assert.deepEqual([go('hours', { hours: 2.25 }).hours, s.work[0].state, s.work[0].good], [2.25, 'going', 0]);
  assert.throws(() => go('hours', { hours: 2.25 }), /already kept/);
  assert.equal(go('count', { good: 3, scrap: 0 }).hours, 2.25, 'they stay on the next report'); go('done'); assert.throws(() => go('hours', { hours: 3 }), /finished: open it again/);
});

test('when people say an order began: the earliest start at any of its steps', () => {
  const work = [{ job: 'a', step: 2, n: 1, began: 900 }, { job: 'a', step: 1, n: 1, began: 500 }, { job: 'a', step: 1, n: 2, began: 500 }, { job: 'a', step: 3, n: 1, began: null }, { job: 'b', step: 1, n: 1, began: 100 }];
  assert.equal(beganAt(work, 'a'), 500); assert.equal(beganAt(work, 'c'), null); assert.equal(beganAt(null, 'a'), null);
});

// People (engine/eligible.js): a machine that asks for something is worked by someone who has it.
const crew = (more = {}) => ({ today: '2027-01-04', people: [{ id: 'p', name: 'Ann' }, { id: 'q', name: 'Bo' }], needs: [{ id: 'run.lathe', station: 'lathe', work: 'run', permit: true, proof: false, certs: [] }], proofs: [], permits: [{ person: 'p', work: 'run', station: 'lathe', from: '2026-01-01', until: null, other: false, state: 'given' }], ...more });
test('a step at a machine that asks for something begins only with someone who may, and keeps who it is', () => {
  const s = start({ crew: crew() }); refused(s, { step: 1, what: 'start' }, 'say who is doing this step'); refused(s, { step: 1, what: 'start', person: 'q' }, 'Bo can not do this: they have no permission to run it'); refused(s, { step: 1, what: 'start', person: 'z' }, 'that person is not on the list');
  const on = run(s, [{ step: 1, what: 'start', person: 'p' }, { step: 1, what: 'count', good: 5, scrap: 0, person: 'q' }]); assert.equal(nowOf(on.work, 'a', 1).person, 'p', 'a count does not change who it is');
  assert.equal(nowOf(run(start({ crew: crew({ needs: [] }) }), [{ step: 1, what: 'start' }]).work, 'a', 1).person, null, 'where nothing is asked nobody need be named');
});
test('someone else takes a step over, if they may', () => {
  const s = run(start({ crew: crew() }), go(1, 5).map(a => ({ ...a, person: 'p' }))); refused(s, { step: 1, what: 'take' }, 'say who takes it over'); refused(s, { step: 1, what: 'take', person: 'p' }, 'that is who is doing it already'); refused(s, { step: 1, what: 'take', person: 'q' }, 'Bo can not do this: they have no permission to run it');
  refused(start({ crew: crew() }), { step: 1, what: 'take', person: 'p' }, 'start this step first');
  const both = { ...s, crew: crew({ permits: ['p', 'q'].map(person => ({ ...crew().permits[0], person })) }) }, now = nowOf(run(both, [{ step: 1, what: 'take', person: 'q' }]).work, 'a', 1); assert.deepEqual([now.person, now.good, now.state], ['q', 5, 'going']);
});
test('a stop is cleared, and a finished step opened again, only with someone who still may', () => {
  const s = run(start({ crew: crew() }), [...go(1, 5).map(a => ({ ...a, person: 'p' })), { step: 1, what: 'block', why: 'Jam' }]), gone = { ...s, crew: crew({ permits: [{ ...crew().permits[0], state: 'taken' }] }) };
  refused(gone, { step: 1, what: 'clear' }, 'Ann can not do this: their permission to run it was taken back'); assert.equal(nowOf(run(s, [{ step: 1, what: 'clear' }]).work, 'a', 1).state, 'going');
  const done = run(s, [{ step: 1, what: 'clear' }, { step: 1, what: 'done' }]); refused({ ...done, crew: gone.crew }, { step: 1, what: 'reopen' }, 'Ann can not do this: their permission to run it was taken back');
});
test('a report made with no connection is judged by the day it was made, and by what stands when it arrives', () => {
  const day = t => t < 500 ? '2027-01-03' : '2027-01-05', until = { ...crew().permits[0], until: '2027-01-03' }, s = start({ crew: crew({ permits: [until], dayAt: day }) });
  assert.equal(nowOf(run(s, [{ step: 1, what: 'start', person: 'p', made: 400 }]).work, 'a', 1).person, 'p'); refused(s, { step: 1, what: 'start', person: 'p' }, 'Ann can not do this: their permission to run it ended on 3 January 2027');
  refused({ ...s, crew: crew({ dayAt: day, permits: [{ ...until, state: 'taken' }] }) }, { step: 1, what: 'start', person: 'p', made: 400 }, 'Ann can not do this: their permission to run it was taken back');
});
test('what is asked could not be read: a step does not begin, and a stop can still be reported', () => {
  refused(start({ crew: null }), { step: 1, what: 'start' }, 'what this machine asks for could not be read, so who may do it is not known'); assert.equal(run(start({ crew: null }), [{ step: 1, what: 'block', why: 'x' }]).work.length, 1);
});
test('a step whose hours are kept by name takes no total', () => {
  const s = { ...run(start(), go(1, 5)), times: [{ id: 't', job: 'a', step: 1, state: 'sent', hours: 1 }] }; refused(s, { step: 1, what: 'hours', hours: 2 }, 'the hours at this step are kept by name, so no total is typed');
});
