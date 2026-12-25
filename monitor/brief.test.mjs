import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteSummary } from './brief.mjs';

const asset = (name, diff, top) => ({ asset: { name }, diff, top });
const changed = (now, before, byAsset) => ({ total: { now, before }, byAsset });

test('leads with the rise and the asset that made most of it, with why', () => {
  const s = noteSummary({ changed: changed(1097, 1000, [asset('Cell 1', 134, ['speed', 97]), asset('Cell 3', -41, ['fault', -30])]), waiting: [] });
  assert.equal(s, 'Output is up 97 units on last week, most of it from Cell 1 (running faster). No job is suggested right now.');
});

test('a fall names where it happened', () => {
  const s = noteSummary({ changed: changed(900, 1005, [asset('Line A', -120, ['wait', -80]), asset('Line B', 15, null)]) });
  assert.match(s, /^Output is down 105 units on last week, most of it at Line A \(waiting more for work\)\./);
});

test('counts the jobs in words and says which comes first', () => {
  const s = noteSummary({ changed: changed(10, 10, [asset('Cell 1', 0, null)]), waiting: [{ title: 'Cell 3: deburr and pack: safety stops' }, { title: 'Cell 2: mill tending has spare time' }] });
  assert.equal(s, 'Output is level with last week. George suggests two jobs, the first about Cell 3: deburr and pack, safety stops.');
});

test('one job and no week to compare', () => {
  const s = noteSummary({ changed: null, waiting: [{ kind: 'opportunity', title: 'Cell 2: mill tending has spare time' }] });
  assert.equal(s, 'There is not a full week to compare yet, so this note starts with what needs a decision. George suggests one job, because Cell 2: mill tending has spare time.');
});

test('the job that comes first is said as a sentence, whatever it is about', () => {
  const says = (...waiting) => noteSummary({ changed: null, early: 'So far.', waiting }).replace('So far. ', '');
  const pal = { kind: 'maintenance', title: 'It raises more alarms than normal, End-of-line palletiser', says: 'It raises more alarms than normal', name: 'End-of-line palletiser' };
  const order = { kind: 'order', title: 'Housings will be late at this pace' }, line = { kind: 'priority', title: 'Line A is 12% below target' };
  assert.equal(says(pal), 'George suggests one job, on End-of-line palletiser because it raises more alarms than normal.');
  assert.equal(says(pal, order), 'George suggests two jobs, the first on End-of-line palletiser because it raises more alarms than normal.');
  assert.equal(says({ ...pal, says: 'The gripper is slow to close', name: 'Cell 1: load press' }), 'George suggests one job, on Cell 1: load press because the gripper is slow to close.');
  assert.equal(says(order), 'George suggests one job, because Housings will be late at this pace.');
  assert.equal(says(line, order), 'George suggests two jobs, the first because Line A is 12% below target.');
});

test('never invents a cause it was not given', () => {
  const s = noteSummary({ changed: changed(1050, 1000, [asset('Cell 1', 50, null)]) });
  assert.match(s, /most of it from Cell 1\./);
});

test('goals: the one furthest short is named with who set it, and met goals are said plainly', async () => {
  const { goalSentence } = await import('./brief.mjs');
  const at = Date.parse('2026-12-03T10:00:00Z') / 1000;
  const goal = (metric, target, per = 'week') => ({ kind: 'goal', metric, target, per, by: 'You', at });
  assert.equal(goalSentence([{ goal: goal('oee', 0.75), actual: 0.712, state: 'short', about: 'Cell 2' }]),
    'OEE on Cell 2 is 71.2% against your goal of 75% (set by You on 3 Dec).');
  assert.equal(goalSentence([{ goal: goal('volume', 150, 'day'), actual: 120.4, state: 'short' }, { goal: goal('oee', 0.7), actual: 0.6, state: 'short' }]),
    'Production volume averages 120 a day against your goal of 150 a day (set by You on 3 Dec). One other goal is short too.');
  assert.equal(goalSentence([{ goal: goal('oee', 0.75), actual: 0.8, state: 'met' }]), 'You are meeting your goal for OEE: 80% against 75%.');
  assert.equal(goalSentence([{ goal: goal('oee', 0.75), actual: 0.8, state: 'met' }, { goal: goal('availability', 0.9), actual: 0.95, state: 'met' }]), 'You are meeting both of your goals that have data.');
  assert.equal(goalSentence([{ goal: goal('availability', 0.9), actual: 0.95, state: 'met' }]), 'You are meeting your goal for uptime: 95% against 90%.');
  assert.equal(goalSentence([{ goal: goal('oee', 0.75), actual: null, state: 'none' }]), '');
  const s = noteSummary({ changed: changed(10, 10, [asset('Cell 1', 0, null)]), goals: [{ goal: goal('oee', 0.75), actual: 0.8, state: 'met' }] });
  assert.equal(s, 'Output is level with last week. You are meeting your goal for OEE: 80% against 75%. No job is suggested right now.');
});

test('decisions past their review date are named in the note', async () => {
  const { reviewSentence } = await import('./brief.mjs');
  assert.equal(reviewSentence([]), '');
  assert.equal(reviewSentence([{ text: 'Cell 3 runs one shift' }]), 'One decision is due to be looked at again: "Cell 3 runs one shift".');
  assert.equal(reviewSentence([{ text: 'A' }, { text: 'B' }]), 'Two decisions are due to be looked at again, starting with "A".');
  assert.match(noteSummary({ changed: null, reviews: [{ text: 'A' }] }), /One decision is due to be looked at again: "A"\. No job is suggested/);
});

test('leads with finished parts when the site counts them, not with every robot\'s cycles added up', () => {
  const last = (diff, top) => ({ total: { now: 15390, before: 13207 }, byAsset: [asset('Cell 1', 811, ['speed', 700]), { ...asset('Cell 3', diff, top), asset: { id: 'c3', name: 'Cell 3' } }] });
  const note = (week, before, diff, top) => noteSummary({ changed: last(diff, top), made: { week, before, id: 'c3' } });
  assert.equal(note(6229, 5317, 912, ['wait', 800]), 'You made 6,229 parts in the last 7 days, 912 more than the week before, most of it from less time waiting for work. No job is suggested right now.');
  assert.match(note(5000, 5300, -300, ['fault', -100]), /^You made 5,000 parts in the last 7 days, 300 fewer than the week before, the largest part from more time lost to faults\. /, 'a third is not "most"');
  assert.match(note(6000, 6010, -10, ['wait', -10]), /^You made 6,000 parts in the last 7 days, level with the week before\. No job/);
  assert.match(note(6229, 5317, -40, ['wait', -50]), /, 912 more than the week before\. No job/, 'no cause that points the other way');
  assert.match(note(6229, 5317, 912, null), /, 912 more than the week before\. No job/);
  assert.match(noteSummary({ changed: null, made: { week: 900, before: null, id: 'c3' } }), /^There is not a full week to compare yet/);
  assert.match(noteSummary({ changed: last(912, null) }), /^Output is up 2,183 units on last week/, 'a site where no robot counts finished parts still gets its units');
});

test('before there are two weeks to compare, the note says what it does know', () => {
  const early = '608 parts so far today. I\'m still learning what normal looks like for Cell 2. Findings start on Thursday 24 December.';
  assert.equal(noteSummary({ changed: null, early }), `${early} No job is suggested right now.`);
  assert.match(noteSummary({ changed: null, early, waiting: [{ title: 'Cell 2: safety stops' }] }), /24 December\. George suggests one job, about Cell 2: safety stops\.$/);
  assert.match(noteSummary({ changed: null }), /^There is not a full week to compare yet/);
});
