import test from 'node:test';
import assert from 'node:assert/strict';
import { firstWindow, dayOneFacts, dayOneEmail, surprise } from './dayone.mjs';
import { siteSettings } from './shifts.mjs';

const H = 3600, T0 = Date.parse('2026-12-14T15:00:00Z') / 1000;   // monitoring starts mid-afternoon, Dublin = UTC in winter
const cfg = siteSettings({ timezone: 'Europe/Dublin', targetCycleSeconds: 40, partsPerCycle: 2, unattended: ['Night'],
  shifts: [{ name: 'Day', from: '06:00', to: '14:00' }, { name: 'Late', from: '14:00', to: '22:00' }, { name: 'Night', from: '22:00', to: '06:00' }] });
// One hour: share of 60 powered minutes producing, n cycles of `sec` seconds, stops at given minutes past the hour.
const hour = (at, share, { n = 60, sec = 44, stops = [], prog = 0 } = {}) => ({ periodFrom: new Date(at * 1000).toISOString(),
  summary: { poweredMinutes: 60, productiveShare: share, cycles: Array.from({ length: n }, (_, k) => [at + k * 50, sec]),
    stops: stops.map(m => ({ at: at + m * 60, kind: 'Protective stop' })), programStops: Array.from({ length: prog }, (_, k) => at + k) } });
// 30 hours from 15:00: staffed hours at 80%, the night shift (22:00 to 06:00) at 30%.
const hours = Array.from({ length: 30 }, (_, i) => { const at = T0 + i * H, h = (15 + i) % 24, night = h >= 22 || h < 6;
  return hour(at, night ? 0.3 : 0.8, { stops: night && h < 2 ? [5, 40] : [], prog: h === 9 ? 1 : 0 }); });

test('the window is the first full shift after monitoring began', () => {
  const w = firstWindow(hours, cfg, T0 + 30 * H);
  assert.equal(w.kind, 'shift'); assert.equal(w.from, T0 + 7 * H); assert.equal(w.to, T0 + 15 * H);   // 22:00 to 06:00
  assert.match(w.label, /^Night shift on .*, 22:00 to 06:00$/);
  // No shifts set: the first full day; too early for one: the hours so far.
  const all = siteSettings({ timezone: 'Europe/Dublin' });
  assert.equal(firstWindow(hours, all, T0 + 34 * H).kind, 'day');
  assert.equal(firstWindow(hours, all, T0 + 5 * H).kind, 'hours');
  assert.equal(firstWindow([], cfg, T0), null);
});

test('the facts come from the canonical tally and the hours in the window', () => {
  const w = firstWindow(hours, cfg, T0 + 30 * H), f = dayOneFacts(hours, cfg, w);
  assert.equal(f.plannedHours, 8); assert.equal(f.producingHours, 8 * 0.3 * 1); assert.equal(f.cycles, 480); assert.equal(f.parts, 960);
  assert.equal(f.stops, 4); assert.deepEqual(f.stopKinds, [['Protective stop', 4]]); assert.equal(f.medianCycle, 44);
  assert.deepEqual(f.unattended, { hours: 8, producing: 8 * 0.3, shifts: ['Night'] });
  assert.equal(f.staffed, null);
});

test('the surprising sentence follows its rules in order', () => {
  // A whole day with both staffed and unattended hours: the night gap wins.
  const day = { from: T0 + 9 * H, to: T0 + 29 * H, kind: 'day' };   // 00:00 to 20:00, where the data ends
  const f = dayOneFacts(hours, cfg, day);
  assert.match(surprise(f, cfg.timezone), /^With no one on the floor \(Night shift\), it was producing for 30% of the time, against 80% on staffed shifts\.$/);
  // Night only: the four stops in two hours win.
  const n = dayOneFacts(hours, cfg, firstWindow(hours, cfg, T0 + 30 * H));
  assert.equal(surprise(n, cfg.timezone), 'All 4 of its safety stops came between 00:00 and 02:00.');
  // A stretch standing still, then a slow cycle, then the plain uptime.
  const still = { ...n, unattended: null, stops: 0, slots: n.slots.map((s, i) => ({ ...s, run: i < 3 ? 0 : 1 })) };
  assert.equal(surprise(still, cfg.timezone), 'It stood still for 3 planned hours in a row, from 22:00 to 01:00.');
  const slow = { ...still, slots: still.slots.map(s => ({ ...s, run: 1 })) };
  assert.equal(surprise(slow, cfg.timezone), 'Its middle cycle took 44 seconds, 10% slower than your target of 40.');
  assert.match(surprise({ ...slow, target: null }, cfg.timezone), /^It was producing for 30% of its planned hours\.$/);
  assert.equal(surprise({ ...slow, programStops: 12, runningHours: 2 }, cfg.timezone), 'The program stopped 12 times, about once every 10 minutes it was producing.');
});

test('the email fills what the data gives and leaves the rest in brackets', () => {
  const e = dayOneEmail({ robot: { name: 'Cell 1', model: 'UR10e', serial: '2021300123' }, hours, cfg, now: T0 + 30 * H, firstName: 'Aoife' });
  assert.equal(e.subject, 'Cell 1: its first shift on Halberd');
  assert.match(e.text, /^Hi Aoife,/);
  assert.match(e.text, /reading Cell 1 \(UR10e, serial 2021300123\) since 15:00 on Monday 14 December\./);
  assert.match(e.text, /- Producing: 2\.4 of 8 planned hours \(30%\)/);
  assert.match(e.text, /- Cycles: 480 \(960 parts\)/);
  assert.match(e.text, /- Stops: 4 protective stops/);
  assert.match(e.text, /\(your target is 40\)/);
  assert.match(e.text, /- Thursday 17 December: Halberd will have learned/);
  assert.match(e.text, /\[who gets alerts\]/); assert.match(e.text, /\[day and time\]/); assert.match(e.text, /\[link\]/);
  assert.doesNotMatch(e.text, /undefined|NaN|null/);
});

test('with no shifts set, the email counts clock hours and never calls a quiet night planned time lost', () => {
  const none = siteSettings({ timezone: 'Europe/Dublin' }), robot = { name: 'Cell 2', model: 'UR10e', serial: '9' };
  // From 15:00 on Monday: runs until 22:00, still until 06:00, then all of Tuesday until 22:00.
  const two = Array.from({ length: 33 }, (_, i) => { const h = (15 + i) % 24, on = h >= 6 && h < 22; return hour(T0 + i * H, on ? 0.9 : 0, { n: on ? 60 : 0 }); });
  const early = dayOneEmail({ robot, hours: two.slice(0, 20), cfg: none, now: T0 + 20 * H });
  assert.match(early.text, /- Producing: 10\.8 of the 20 hours read so far/);
  assert.match(early.text, /It stood still for 8 hours in a row, from 22:00 to 06:00\. If that is outside your shifts, send me your shift times and Halberd will count only those hours\./);
  const day = dayOneEmail({ robot, hours: two, cfg: none, now: T0 + 33 * H });
  assert.equal(day.window.kind, 'day');
  assert.match(day.text, /Here's its first full day, Tue 15 Dec, midnight to midnight:/);
  assert.match(day.text, /- Producing: 14\.4 of 24 hours/);
  for (const e of [early, day]) assert.doesNotMatch(e.text, /planned/, 'nobody has typed a plan');
  // A robot that never stood still for long: its hours of running, not a share of a plan nobody typed.
  const busy = dayOneEmail({ robot, hours: Array.from({ length: 20 }, (_, i) => hour(T0 + i * H, 0.9)), cfg: none, now: T0 + 20 * H });
  assert.match(busy.text, /\nIt made 1,200 cycles in the 18 hours it was producing\.\n/);
  assert.equal(day.facts.plannedHours, null);
});

test('hours no reading came for are said, and never called standing still', () => {
  // The day shift of the first full day, with 08:00 to 11:00 missing.
  const day = { from: T0 + 15 * H, to: T0 + 23 * H, kind: 'shift', label: 'Day shift' }, gappy = hours.filter(h => { const x = Date.parse(h.periodFrom) / 1000; return x < T0 + 17 * H || x >= T0 + 20 * H; });
  const f = dayOneFacts(gappy, cfg, day); assert.equal(f.plannedHours, 5); assert.equal(f.unreadHours, 3); assert.equal(Math.round(f.uptime * 100), 80);
  assert.doesNotMatch(surprise({ ...f, stops: 0, target: null }, cfg.timezone), /stood still/);
  const night = firstWindow(hours, cfg, T0 + 30 * H), some = hours.filter(h => { const x = Date.parse(h.periodFrom) / 1000; return x < night.from + H || x >= night.from + 3 * H; });
  const n = dayOneFacts(some, cfg, night); assert.equal(n.unattended.hours, 6);
  const mail = dayOneEmail({ robot: { name: 'Cell 1', serial: '1' }, hours: some, cfg, now: T0 + 30 * H });
  assert.match(JSON.stringify(mail), /No readings: 2 planned hours, left out of the figure above/);
});
