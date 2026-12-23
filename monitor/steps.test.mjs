import test from 'node:test';
import assert from 'node:assert/strict';
import { textFor, readingOf , findingHref, sayCheck } from './steps.mjs';
import { insights } from './intel.mjs';
import { checkSuggestions } from './work.mjs';

test('a check has the same next step under the name the app shows it by', () => {
  assert.deepEqual(textFor('Blocked by the next machine'), textFor('Blocked'));
  assert.match(textFor('Blocked by the next machine').next, /^Find what holds up the machine after it/);
});

test('a reading is said on its own, without the advice the next step already gives', () => {
  const gas = '11.7 l/min against 15.0 l/min at baseline (−22%). Low gas gives porous welds. Check the bottle, the regulator and the hose for a leak.';
  assert.equal(readingOf(gas, textFor('Shielding gas flow', { detail: gas })), '11.7 l/min against 15.0 l/min in its first days (−22%).');
  assert.equal(readingOf('For 16% of the time it was on, it was ready but the next machine wasn\'t taking parts. Look at the machine after it.', textFor('Blocked')),
    'For 16% of the time it was on, it was ready but the next machine wasn\'t taking parts.');
  assert.equal(readingOf('Hottest: Shoulder at 61.4 °C', textFor('Joint temperature')), 'The shoulder joint reached 61.4 °C.');
  // What is not advice stays: the alarm that comes up most is part of the reading.
  assert.match(readingOf('12 this week, 1.7 a day against 0.0 in its first days. Most often: Pallet dispenser empty (12)', textFor('Alarms')), /Most often: Pallet dispenser empty \(12\)\.$/);
  assert.equal(readingOf(''), ''); assert.equal(readingOf(null), '');
});

test('a check is called what its finding is called, and a check that is fine or a service keeps its own name', () => {
  assert.equal(sayCheck({ level: 'act', check: 'Safety stops', cause: { sign: 'current', joint: 'Elbow' }, detail: '' }), 'It keeps stopping after a current jump on the elbow');
  assert.equal(sayCheck({ level: 'watch', check: 'Grip time' }), 'The gripper is slow to close');
  assert.equal(sayCheck({ level: 'ok', check: 'Grip time' }), 'Grip time');
  assert.equal(sayCheck({ level: 'watch', check: 'Service' }), 'Service');
});

test('a suggested job never says its advice twice', () => {
  const detail = '11.7 l/min against 15.0 l/min at baseline (−22%). Low gas gives porous welds. Check the bottle, the regulator and the hose for a leak.';
  const [job] = insights({ rows: [], machines: [{ id: 'm:g', name: 'Weld cell 2: power source', kind: 'machine', href: '#/machine/g', findings: [{ level: 'act', check: 'Shielding gas flow', detail }] }], period: 'in the last 7 days' });
  assert.match(job.action, /Check the bottle/); assert.doesNotMatch(job.detail, /bottle|porous/); assert.doesNotMatch(job.evidence[0].value, /bottle/); assert.match(job.detail, /^11\.7 l\/min against 15\.0 l\/min in its first days/);
  const [s] = checkSuggestions({ id: '1', name: 'Cell 1', href: '#/robot/1', findings: [{ level: 'watch', check: 'Grip time', detail: '310 ms from grip to gripped against 240 ms at baseline (+29%). Check the gripper\'s air or fingers.' }] });
  assert.equal(s.detail, '310 ms from grip to gripped against 240 ms in its first days (+29%).');
});

test('a joint over its limit is inspected before the next shift, not only given easier moves', () => {
  const over = 'Left knee reached 77 °C, against 56 °C in its first days. Above the 70 °C limit: inspect before the next shift';
  assert.match(textFor('Joint temperature', { detail: over }).next, /^Inspect the joint before the next shift/);
  assert.doesNotMatch(textFor('Joint temperature', { detail: 'Left knee reached 64 °C, against 56 °C in its first days' }).next, /before the next shift/);
  assert.match(readingOf(over, textFor('Joint temperature', { detail: over })), /Above the 70 °C limit\.$/);
});

test('the step for a machine\'s alarms names the alarm, when the reading does', () => {
  assert.equal(textFor('Alarms', { detail: '12 this week, 1.7 a day against 0.0 in its first days. Most often: Pallet dispenser empty (12)' }).next, 'Find out why "Pallet dispenser empty" keeps coming up.');
  assert.equal(textFor('Alarms').next, 'Start with the alarm that comes up most.');
});

test('a problem on the floor or on Tasks links to its finding; a service or a robot in fault has none', () => {
  assert.equal(findingHref('R1:Grip time'), '#/finding/R1%3AGrip%20time');
  assert.equal(findingHref('m:c:Blocked by the next machine'), '#/finding/m%3Ac%3ABlocked');
  for (const none of ['R1:service', 'R1:status', 'AMR-005:Service', 'm:c:Service', '', null, undefined]) assert.equal(findingHref(none), null);
});
