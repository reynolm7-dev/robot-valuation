import test from 'node:test';
import assert from 'node:assert/strict';
import { noteSignals, signalsLine, searchNotes, ruleSuggestions, suggestedRule, renderNotes } from './notes.mjs';
import { ruleProblems } from './automations.mjs';
import { hour } from './test-helpers.mjs';

const H = 3600, t0 = Date.parse('2026-11-02T00:00:00Z') / 1000;
const run = (t, n, grip) => Array.from({ length: n }, (_, k) => { const h = hour(t + k * H); h.summary.grips = h.summary.cycles.map(() => grip); return h; });
// Three days of normal, then a slow gripper.
const hours = [...run(t0, 72, 0.21), ...run(t0 + 72 * H, 24, 0.3)];

test('noteSignals pins what was flagged and the key values from the hours before the note', () => {
  const s = noteSignals(hours, t0 + 80 * H + 1200);
  assert.deepEqual(s.flagged, [{ check: 'Grip time', level: 'watch' }]);
  assert.equal(s.gripMs, 300); assert.equal(s.cycle, 30); assert.equal(s.stops, 0);
  assert.equal(s.from, t0 + 79 * H); assert.equal(s.to, t0 + 81 * H);
  assert.equal(signalsLine(s), 'Grip time at Watch; cycle 30 s, grip 300 ms, hottest joint 30 °C');
});

test('noteSignals is null with no data from around the note, and flags nothing while learning', () => {
  assert.equal(noteSignals(hours, t0 + 200 * H), null);
  assert.equal(signalsLine(null), 'No robot data from around then');
  assert.deepEqual(noteSignals(hours, t0 + 10 * H).flagged, []);
});

const note = (id, at, flagged, text = 'Gripper hisses') => ({ id, subject: 'robot:A1', text, by: 'Maintenance', at, signals: { flagged } });
const notes = [note('1', 100, [{ check: 'Grip time', level: 'act' }]), note('2', 200, [{ check: 'Grip time', level: 'watch' }], 'Slow to close, hissing'),
  note('3', 300, [{ check: 'Elbow joint current', level: 'watch' }], 'Elbow knocks')];

test('searchNotes matches every word in the text, the writer or the flagged check, newest first', () => {
  assert.deepEqual(searchNotes(notes, 'hiss').map(n => n.id), ['2', '1']);
  assert.deepEqual(searchNotes(notes, 'grip maintenance').map(n => n.id), ['2', '1']);
  assert.deepEqual(searchNotes(notes, 'elbow current').map(n => n.id), ['3']);
  assert.equal(searchNotes(notes, '').length, 3);
});

test('ruleSuggestions: two notes with the same check on one robot make a valid rule, unless a rule covers it', () => {
  const [s, ...rest] = ruleSuggestions(notes);
  assert.equal(rest.length, 0);
  assert.equal(s.check, 'Grip time'); assert.equal(s.level, 'watch'); assert.deepEqual(s.notes.map(n => n.id), ['2', '1']);
  const r = suggestedRule(s, 'abcd1234');
  assert.deepEqual(ruleProblems(r), []);
  assert.deepEqual(r.if, { robots: ['A1'] }); assert.equal(r.name, 'Slow to close, hissing');
  assert.equal(ruleSuggestions(notes, [r]).length, 0);
  assert.equal(ruleSuggestions(notes, [{ ...r, when: { ...r.when, level: 'act' } }]).length, 1);
});

test('renderNotes lists the week\'s notes for one robot, and nothing when there are none', () => {
  const html = renderNotes([{ ...notes[0], at: t0 + H, signals: null }], 'A1', t0, t0 + 7 * 86400);
  assert.match(html, /Notes from the floor/); assert.match(html, /Gripper hisses/); assert.match(html, /No robot data from around then/);
  assert.equal(renderNotes(notes, 'B2', 0, 1e12), '');
});
