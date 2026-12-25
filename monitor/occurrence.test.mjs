import test from 'node:test';
import assert from 'node:assert/strict';
import { occurrenceOf, runFor } from './occurrence.mjs';

const D = 86400, KEY = '1:Grip time';
const run = (from, more = {}) => ({ subject: '1', check: 'Grip time', from: from * D, last: (from + 5) * D, ...more });
const task = (at, more = {}) => ({ id: `t${at}`, issue: KEY, state: 'open', at: at * D, ...more });
const done = (at, closed, more = {}) => task(at, { state: 'done', closedAt: closed * D, ...more });
const fix = at => ({ serial: '1', checks: ['Grip time'], at: at * D });
// [what happened, records, the day a yes was given, the day asked about, whether that yes still holds then]
const TABLE = [
  ['a problem that never went away', { runs: [run(10, { last: 90 * D })] }, 11, 90, true],
  ['it went back to normal and began again', { runs: [run(10), run(40)] }, 11, 41, false],
  ['given after it began again', { runs: [run(10), run(40)] }, 41, 45, true],
  ['its repair was recorded in the run', { runs: [run(10, { repairs: [{ at: 20 * D }] })] }, 11, 30, false],
  ['the repair ends the occurrence it was given for, not before', { runs: [run(10, { repairs: [{ at: 20 * D }] })] }, 11, 20, true],
  ['a repair written down, read straight from the list', { runs: [run(10)], fixes: [fix(20)] }, 11, 30, false],
  ['a repair of another check ends nothing', { runs: [run(10)], fixes: [{ serial: '1', checks: ['Vacuum'], at: 20 * D }] }, 11, 30, true],
  ['it was left as it is', { runs: [run(10, { left: { at: 20 * D } })] }, 11, 30, false],
  ['it was called no problem', { runs: [run(10, { wrong: { at: 20 * D } })] }, 11, 30, false],
  ['the suggestion was rejected', { runs: [run(10)], work: [task(20, { state: 'dismissed' })] }, 11, 30, false],
  ['its task was closed', { runs: [run(10)], work: [done(11, 20)] }, 11, 30, false],
  ['readings do not reach the start, and nothing shows it ended', { runs: [run(30, { cut: true, last: 90 * D })] }, 3, 90, true],
  ['readings do not reach the start, and it was repaired before them', { runs: [run(30, { cut: true })], fixes: [fix(20)] }, 3, 40, false],
  ['readings do not reach the start, and an older record says it went', { runs: [run(2, { old: true, stored: { snap: { state: 'gone' } } }), run(30, { cut: true })] }, 3, 40, false],
  ['an older copy that never saw it end says nothing', { runs: [run(2, { old: true, stored: { snap: { state: 'confirmed' } } }), run(30, { cut: true })] }, 3, 40, true],
  ['the same, from the stored entry as saved', { runs: [run(30, { cut: true })], stored: [{ robot: '1', check: 'Grip time', from: 2 * D, snap: { state: 'gone', last: 7 * D } }] }, 3, 40, false],
  ['an earlier run in the readings, then one already there at their start', { runs: [run(10), run(30, { cut: true })] }, 11, 40, false],
  ['closing an old task left open ends nothing in the present run', { runs: [run(10), run(40)], work: [done(11, 45)] }, 41, 50, true],
  ['nor does closing it after a newer yes, where the start is not held', { runs: [run(30, { cut: true })], work: [done(3, 45), task(40)] }, 40, 50, true],
  ['nothing on record at all', {}, 3, 90, true],
];
for (const [name, records, given, asked, holds] of TABLE) test(`which occurrence: ${name}`, () => {
  const of = occurrenceOf(KEY, records);
  assert.equal(of(given * D) === of(asked * D), holds);
});

test('a moment belongs to the run it was in, and to one already there when the readings start if nothing ended since', () => {
  const runs = [run(10, { id: 'a' }), run(40, { id: 'b' })], of = occurrenceOf(KEY, { runs });
  assert.deepEqual([runFor(11 * D, runs, of)?.id, runFor(39 * D, runs, of)?.id, runFor(41 * D, runs, of)?.id, runFor(3 * D, runs, of)], ['a', 'a', 'b', null]);
  const cut = [run(30, { id: 'c', cut: true })];
  assert.equal(runFor(3 * D, cut, occurrenceOf(KEY, { runs: cut }))?.id, 'c');
});

// A run only the week's check flags: its start moves a day forward each day, so it says nothing by itself.
const loose = (from, more = {}) => run(from, { loose: true, last: 90 * D, ...more });
for (const [name, runs, holds] of [
  ['a start that only moves is not an end', [loose(20)], true],
  ['nor beside the run that closed while the week\'s check still flagged it', [run(2, { last: 20 * D, open: false }), loose(14)], true],
  ['back after that run had ended', [run(2, { last: 20 * D }), loose(30)], false],
  ['back after a quiet week in the readings', [loose(40, { began: 30 * D })], false],
  ['flagged now and then since before the yes, then all the time', [run(20, { began: 4 * D, last: 90 * D })], true],
  ['the same, already there when the readings start', [run(20, { began: null, last: 90 * D })], true],
  ['the same, with an earlier record that says it had gone', [run(2, { old: true, last: 10 * D, stored: { snap: { state: 'gone' } } }), run(20, { began: null, last: 90 * D })], false],
  ['flagged now and then since after the yes, then all the time', [run(20, { began: 15 * D, last: 90 * D })], false],
]) test(`which occurrence: ${name}`, () => { const of = occurrenceOf(KEY, { runs }); assert.equal(of(5 * D) === of(90 * D), holds); });
