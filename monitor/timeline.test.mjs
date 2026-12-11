import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventLog, timelineFor, byDay, KINDS } from './timeline.mjs';

const T = Date.parse('2026-12-08T10:00:00Z') / 1000, H = 3600;
const robots = [{ serial: 'A1', name: 'Cell 1', stops: [
  { id: 's1', at: T, kind: 'Protective stop', seconds: 20 },
  { id: 's2', at: T + 2 * H, kind: 'Protective stop', seconds: null },
  { id: 's3', at: T + 3 * H, kind: 'Program stopped', seconds: 30 },
  { id: 's4', at: T + 26 * H, kind: 'Protective stop', seconds: 10 }] }];

test('stops are grouped per robot per day, and a noted cause is its own win', () => {
  const log = eventLog({ robots, causes: { s2: { text: 'Gripper pad worn', at: T + 5 * H }, nope: { text: 'x', at: T } }, now: T + 30 * H });
  const stops = log.filter(e => e.kind === 'stops');
  assert.equal(stops.length, 2);
  assert.equal(stops[1].title, '3 stops');
  assert.match(stops[1].detail, /2 protective stop, 1 program stopped; 1 took over a minute/);
  assert.equal(stops[0].title, 'Stopped: Protective stop');
  assert.match(stops[0].detail, /within a minute/);
  const cause = log.filter(e => e.kind === 'cause');
  assert.equal(cause.length, 1, 'a cause for an unknown stop is left out');
  assert.equal(cause[0].tone, 'good'); assert.equal(cause[0].subject, 'robot:A1');
  assert.deepEqual(log.map(e => e.at), [...log.map(e => e.at)].sort((a, b) => b - a), 'newest first');
});

test('jobs, shifts, service, alerts and people\'s entries all land on the right record', () => {
  const log = eventLog({ robots, now: T + 40 * H,
    jobs: [{ job: { id: 'j1', name: 'Valve bodies', customer: 'Order 1060', qty: 100, start: '2026-12-07T06:00' }, p: { status: 'done', qty: 100, eta: T + 20 * H, due: T + 30 * H, note: 'Done' } },
      { job: { id: 'j2', name: 'Later', qty: 5, start: '2026-12-20T06:00' }, p: { status: 'waiting', qty: 5 } }],
    signoffs: [{ key: 'k', shift: 'Late', from: T, at: T + 9 * H, good: 98, scrap: 2, counted: 103, by: 'MR' }],
    repairs: { A1: [{ date: '2026-12-07', what: 'Gripper foam pads replaced', by: 'Maintenance' }] },
    alerts: [{ subject: 'Act now: Cell 1, safety stops', sent_at: new Date((T + H) * 1000).toISOString() }],
    activity: [{ id: 7, at: T + 8 * H, who: 'mr', what: 'Pads ordered', kind: 'comment', subject: 'job:j1', mine: true },
      { at: T + 9 * H, who: 'mr', what: 'Signed off the Late shift of Tue 8 Dec: 98 good, 2 scrap' },
      { at: T + 4 * H, who: 'mr', what: 'Saved the settings' }] });
  const job = timelineFor(log, 'job:j1');
  assert.deepEqual(job.map(e => e.kind), ['job-done', 'comment', 'job-start']);
  assert.match(job[0].detail, /on time/);
  assert.ok(!log.some(e => e.subject === 'job:j2'), 'a job that hasn\'t started has nothing yet');
  const shift = log.find(e => e.kind === 'shift');
  assert.match(shift.detail, /98 good, 2 scrap; 3 fewer than Halberd counted/);
  assert.equal(log.filter(e => /Signed off/.test(e.title)).length, 1, 'the sign-off shows once');
  assert.equal(log.find(e => e.kind === 'alert').subject, 'robot:A1');
  assert.equal(log.find(e => e.kind === 'service').who, 'Maintenance');
  assert.equal(log.find(e => e.kind === 'change').subject, 'site');
  assert.equal(timelineFor(log, 'site').length, log.length);
  const robot = timelineFor(log, 'robot:A1');
  assert.ok(robot.every(e => e.subject === 'robot:A1') && robot.some(e => e.kind === 'service'));
  const days = byDay(log, 'UTC');
  assert.equal(days[0].day, '2026-12-09');
  assert.equal(days.reduce((n, d) => n + d.entries.length, 0), log.length);
  assert.equal(log.filter(KINDS.find(k => k[0] === 'jobs')[2]).length, 2);
});

test('nothing from the future', () => {
  assert.equal(eventLog({ robots, now: T - 1 }).length, 0);
});
