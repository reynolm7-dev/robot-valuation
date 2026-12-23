import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, LOWER_BETTER, validFact, makeFact } from './factnotes.mjs';
import { METRIC_DEFS } from './metrics.mjs';

const ctx = { by: 'Shift lead', now: 1765000000 };

test('makeFact builds each kind with its own fields and tidies the text', () => {
  const g = makeFact({ kind: 'goal', text: '  OEE   of 75% on line 1 ', subject: 'line:l1', metric: 'oee', target: '0.75', per: 'week' }, ctx);
  assert.equal(g.text, 'OEE of 75% on line 1'); assert.equal(g.target, 0.75); assert.equal(g.per, 'week');
  assert.equal(g.by, 'Shift lead'); assert.equal(g.at, ctx.now); assert.equal(g.source, 'person'); assert.match(g.id, /^f/);
  const p = makeFact({ kind: 'problem', text: 'Gripper on R2 slips on wet parts', subject: 'robot:R2' }, ctx);
  assert.equal(p.status, 'open'); assert.equal(p.metric, undefined);
  const d = makeFact({ kind: 'decision', text: 'One shift on cell 3', why: 'Waiting for the new fixture', until: '2027-03-01' }, ctx);
  assert.equal(d.subject, 'site'); assert.equal(d.why, 'Waiting for the new fixture'); assert.equal(d.until, '2027-03-01');
  assert.equal(makeFact({ kind: 'goal', text: 'x', metric: 'oee', target: 1 }, { ...ctx, source: 'demo' }).source, 'demo');
});

test('makeFact refuses a note with no kind or no text', () => {
  assert.throws(() => makeFact({ text: 'Hello' }, ctx), /what kind of note/);
  assert.throws(() => makeFact({ kind: 'problem', text: '   ' }, ctx), /Write the note first/);
});

test('a goal needs a known figure, a numeric target and a period', () => {
  assert.throws(() => makeFact({ kind: 'goal', text: 'Go faster', metric: 'speed', target: 1 }, ctx), /figure this goal/);
  assert.throws(() => makeFact({ kind: 'goal', text: 'OEE up', metric: 'oee', target: 'lots' }, ctx), /target as a number/);
  assert.throws(() => makeFact({ kind: 'goal', text: 'OEE up', metric: 'oee' }, ctx), /target as a number/);
  assert.deepEqual(validFact({ kind: 'goal', text: 'x', subject: 'site', metric: 'oee', target: 1, per: 'month' }), ['Say whether the target is per day or per week.']);
});

test('a decision needs a reason, and a review date must be a date', () => {
  assert.throws(() => makeFact({ kind: 'decision', text: 'One shift' }, ctx), /why it was decided/);
  assert.throws(() => makeFact({ kind: 'decision', text: 'One shift', why: 'Fixture', until: 'March' }, ctx), /review date/);
});

test('validFact checks the subject and a problem status, and passes a good note', () => {
  assert.deepEqual(validFact({ kind: 'problem', text: 'x', subject: 'cell 3', status: 'open' }), ['Say what the note is about: the site, a robot or a line.']);
  assert.deepEqual(validFact({ kind: 'problem', text: 'x', subject: 'robot:R1', status: 'maybe' }), ['A known problem is either open or closed.']);
  assert.deepEqual(validFact({ kind: 'problem', text: 'x', subject: 'robot:R1', status: 'closed' }), []);
  assert.deepEqual(validFact(null), ['Choose what kind of note this is: a goal, a known problem or a decision.']);
});

test('the kinds and lower-is-better metrics line up with the metric registry', () => {
  assert.deepEqual(Object.keys(KINDS), ['goal', 'problem', 'decision']);
  for (const m of LOWER_BETTER) assert.ok(METRIC_DEFS[m], `${m} is in the registry`);
  assert.ok(!LOWER_BETTER.has('oee'));
});

test('closeProblem and reopenProblem change only the open or closed problem named', async () => {
  const { closeProblem, reopenProblem } = await import('./factnotes.mjs');
  const p = makeFact({ kind: 'problem', text: 'Slips', subject: 'robot:R2' }, ctx), g = makeFact({ kind: 'goal', text: 'x', metric: 'oee', target: 1 }, ctx);
  const closed = closeProblem([p, g], p.id, { by: 'Maint', now: ctx.now + 60 });
  assert.equal(closed[0].status, 'closed'); assert.equal(closed[0].closedBy, 'Maint'); assert.equal(closed[0].closedAt, ctx.now + 60);
  assert.equal(closed[1], g);
  assert.deepEqual(closeProblem([g], g.id, { by: 'x', now: 1 }), [g]);
  const back = reopenProblem(closed, p.id)[0];
  assert.equal(back.status, 'open'); assert.ok(!('closedBy' in back) && !('closedAt' in back));
});

test('compareGoals ranks goals furthest short first, then met, then no data, and knows lower-is-better figures', async () => {
  const { compareGoals } = await import('./factnotes.mjs');
  const g = (metric, target, text) => makeFact({ kind: 'goal', text, metric, target }, ctx);
  const goals = [g('oee', 0.75, 'oee'), g('downtime', 10, 'down'), g('volume', 1000, 'vol'), g('availability', 0.9, 'up'), g('failures', 5, 'fail')];
  const actual = { oee: 0.71, downtime: 14, volume: 1200, availability: null, failures: 3 };
  const r = compareGoals([...goals, makeFact({ kind: 'problem', text: 'x' }, ctx)], x => actual[x.metric]);
  assert.deepEqual(r.map(x => [x.goal.text, x.state]), [['down', 'short'], ['oee', 'short'], ['vol', 'met'], ['fail', 'met'], ['up', 'none']]);
  assert.ok(Math.abs(r[1].gap + 0.04) < 1e-9); assert.equal(r[4].actual, null);
  assert.deepEqual(compareGoals([g('oee', 0.5, 'nan')], () => NaN).map(x => x.state), ['none']);
  assert.deepEqual(compareGoals(), []);
});

test('matchProblem finds an open problem on the same robot with a word in common, and nothing else', async () => {
  const { matchProblem, closeProblem } = await import('./factnotes.mjs');
  const p = makeFact({ kind: 'problem', text: 'Safety stops from the light curtain on Cell 3', subject: 'robot:R3' }, ctx);
  const grip = makeFact({ kind: 'problem', text: 'Gripper slips on wet parts', subject: 'robot:R2' }, ctx);
  const site = makeFact({ kind: 'problem', text: 'Conveyor sensor misreads in low light', subject: 'site' }, ctx);
  const s = { title: 'Cell 3: deburr and pack: safety stops', action: 'Look at what trips the stops.' };
  assert.equal(matchProblem(s, [grip, p], { subject: 'robot:R3', name: 'Cell 3: deburr and pack' }), p);
  assert.equal(matchProblem(s, [p], { subject: 'robot:R2' }), null, 'different robot');
  assert.equal(matchProblem(s, closeProblem([p], p.id, { by: 'x', now: 1 }), { subject: 'robot:R3' }), null, 'closed');
  assert.equal(matchProblem({ title: 'Cell 2: grip time rising' }, [grip], { subject: 'robot:R2', name: 'Cell 2' }), grip, 'stems: gripper meets grip');
  assert.equal(matchProblem({ title: 'Cell 3: deburr and pack has spare time' }, [p], { subject: 'robot:R3', name: 'Cell 3: deburr and pack' }), null, 'only the name and filler in common');
  assert.equal(matchProblem({ title: 'Conveyor sensor faults' }, [site]), site, 'site-wide finding meets site problem');
});

test('a decision holds until its review date, then is due to be looked at again', async () => {
  const { activeDecisions, dueForReview } = await import('./factnotes.mjs');
  const now = Date.parse('2027-03-01T15:00:00Z') / 1000;
  const d = (text, until, subject = 'robot:R1') => makeFact({ kind: 'decision', text, why: 'because', until, subject }, ctx);
  const list = [d('open-ended', ''), d('today', '2027-03-01'), d('passed', '2027-02-28'), d('older', '2027-01-10'), d('other robot', '', 'robot:R2'),
    makeFact({ kind: 'problem', text: 'x', subject: 'robot:R1' }, ctx)];
  assert.deepEqual(activeDecisions(list, 'robot:R1', now).map(n => n.text), ['open-ended', 'today']);
  assert.deepEqual(activeDecisions(list, null, now).map(n => n.text), ['open-ended', 'today', 'other robot']);
  assert.deepEqual(dueForReview(list, now).map(n => n.text), ['older', 'passed']);
});

test('a decision in force holds back a suggestion on the same robot until its review date', async () => {
  const { matchDecision } = await import('./factnotes.mjs');
  const now = Date.parse('2027-03-01T15:00:00Z') / 1000;
  const d = makeFact({ kind: 'decision', text: 'Run Cell 2 at reduced speed', why: 'new fixture', until: '2027-03-10', subject: 'robot:R2' }, ctx);
  const s = { title: 'Cell 2: speed below plan', action: 'Check the speed override' };
  assert.equal(matchDecision(s, [d], { subject: 'robot:R2', name: 'Cell 2', now }), d);
  assert.equal(matchDecision(s, [d], { subject: 'robot:R3', name: 'Cell 3', now }), null, 'other robot');
  assert.equal(matchDecision({ title: 'Cell 2: gripper slow' }, [d], { subject: 'robot:R2', name: 'Cell 2', now }), null, 'no word in common');
  assert.equal(matchDecision(s, [d], { subject: 'robot:R2', name: 'Cell 2', now: Date.parse('2027-03-11T09:00:00Z') / 1000 }), null, 'review date passed');
});

test('words that are in nearly every answer can be left out when a note is matched', async () => {
  const { related } = await import('./factnotes.mjs');
  const n = { text: 'Mobile robots charge in the break, not between runs', why: 'Charging between runs left Assembly 2 waiting for parts' };
  const said = 'About 900 units of time were lost to faults and waiting';
  assert.equal(related(n, said), true);
  assert.equal(related(n, said, '', new Set(['wait'])), false);
  assert.equal(related(n, 'AMR-008 spent four hours charging', '', new Set(['wait'])), true);
});
