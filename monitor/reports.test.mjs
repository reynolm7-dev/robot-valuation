import test from 'node:test';
import assert from 'node:assert/strict';
import { trialWindow, pilotReport, renderPilot, normalSheet, renderNormal, weeklyNote, productRows } from './reports.mjs';
import { ledger, answerFinding, leaveFinding } from './ledger.mjs';
import { demoSite } from './demo-site.mjs';
import { byRobot, analyseRobot } from './analyse.mjs';
import { siteSettings } from './shifts.mjs';

const DAY = 86400, HOUR = 3600, T0 = Date.parse('2026-12-07T00:00:00Z') / 1000;
const iso = t => new Date(t * 1000).toISOString();
// An hour of a robot running: 60 cycles of the seconds given.
const hour = (i, { seconds = 30, findings = [], stops = [], amps = 1, program = 'deburr' } = {}) => ({ periodFrom: iso(T0 + i * HOUR), periodTo: iso(T0 + (i + 1) * HOUR), robot: { serial: 'A1', model: 'UR5e' }, programs: { loaded: program, changes: [] },
  summary: { v: 1, from: T0 + i * HOUR, to: T0 + (i + 1) * HOUR, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: 0.95, stops, programStops: [], maxTemperature: [30, 31, 32, 30, 30, 30], payloadKg: 1,
    cycles: Array.from({ length: 60 }, (_, c) => [T0 + i * HOUR + c * 60, seconds, amps, amps, amps, amps, amps, amps]) }, findings });
const slow = [{ check: 'Cycle time', level: 'watch', detail: '36 s a cycle against 30 s at baseline (+20%)' }];
const robotWith = hours => [{ serial: 'A1', id: 'A1', name: 'Cell 1', model: 'UR5e', hours, events: [] }];
const meta = { site: 'Trial site', timezone: 'Europe/Dublin' };
const build = (hours, { now = T0 + hours.length * HOUR, stored = [], demo = false, eurPerPart = null } = {}) => {
  const robots = robotWith(hours), win = trialWindow({ first: T0, now, demo });
  const list = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours, events: [], weekly: [], base: { cycleSeconds: 30 } }], stored, now, eurPerPart });
  return pilotReport({ robots, findings: list, window: win, now, eurPerPart, normal: { A1: 30 } });
};
const htmlText = h => h.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/\s+/g, ' ');

test('the trial is the first 28 days; the demo and a site past what the app holds show the last 28', () => {
  assert.equal(trialWindow({ first: null, now: T0 }).stage, 'none');
  assert.equal(trialWindow({ first: T0, now: T0 + 30 * HOUR }).stage, 'learning');
  const run = trialWindow({ first: T0, now: T0 + 21 * DAY });
  assert.deepEqual([run.stage, run.from, run.to, run.day, run.recent], ['running', T0, T0 + 21 * DAY, 21, false]);
  const done = trialWindow({ first: T0, now: T0 + 33 * DAY });
  assert.deepEqual([done.stage, done.to, done.recent], ['done', T0 + 28 * DAY, false]);
  const long = trialWindow({ first: T0, now: T0 + 42 * DAY });
  assert.equal(trialWindow({ first: T0, now: T0 + 37 * DAY }).recent, false);
  assert.deepEqual([long.from, long.to, long.recent], [T0 + 14 * DAY, T0 + 42 * DAY, true]);
  assert.equal(trialWindow({ first: T0, now: T0 + 33 * DAY, demo: true }).recent, true);
});

test('a trial with nothing found says so, what was watched and for how long', () => {
  const r = build(Array.from({ length: 30 * 24 }, (_, i) => hour(i)));
  assert.equal(r.found.length, 0);
  assert.equal(r.watched[0].days, 28);
  assert.equal(r.watched[0].missing, 0);
  const s = htmlText(renderPilot(r, meta));
  assert.match(s, /found no problem you can act on/);
  assert.match(s, /28 days/);
  assert.match(s, /free until there are three/);
  assert.doesNotMatch(s, /€|NaN|undefined|per robot per month|per site per month/);
});

test('hours with no reading are counted as missed, not as quiet', () => {
  const hours = Array.from({ length: 10 * 24 }, (_, i) => hour(i)).filter((_, i) => i < 100 || i >= 124);
  const r = build(hours, { now: T0 + 10 * DAY });
  assert.equal(r.watched[0].missing, 24);
  assert.match(htmlText(renderPilot(r, meta)), /No readings for 24 of 240 hours on Cell 1/);
});

test('what was found, what the factory said, and an estimate with its working', () => {
  const hours = Array.from({ length: 12 * 24 }, (_, i) => i >= 8 * 24 ? hour(i, { seconds: 36, findings: slow }) : hour(i));
  const first = build(hours, { eurPerPart: 2 });
  assert.equal(first.found.length, 1);
  assert.match(first.found[0].said, /Nobody has said yet/);
  assert.match(first.found[0].repaired, /No repair is recorded/);
  const est = first.worth.find(w => w.kind === 'estimated');
  assert.match(est.how, /20% slower than the normal 30\.0 s/);
  assert.match(est.how, /× €2\.00 a part/);
  const f = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours, events: [], weekly: [], base: { cycleSeconds: 30 } }], now: T0 + 12 * DAY })[0];
  const wrong = build(hours, { stored: answerFinding([], f, { answer: 'wrong', cause: 'We ran a heavier part', by: 'Ann', now: T0 + 12 * DAY }) });
  assert.equal(wrong.found.length, 0);
  assert.equal(wrong.other.length, 1);
  assert.match(wrong.missed.join(' '), /not a problem/);
  const s = htmlText(renderPilot(wrong, meta));
  assert.match(s, /We ran a heavier part/);
  assert.equal(wrong.worth.length, 0);
  const left = build(hours, { stored: leaveFinding([], f, { why: 'Running out the order', by: 'Ann', now: T0 + 12 * DAY }) });
  assert.match(left.found[0].said, /Running out the order/);
});

test('what typed text says is escaped in the report', () => {
  const hours = Array.from({ length: 12 * 24 }, (_, i) => i >= 8 * 24 ? hour(i, { seconds: 36, findings: slow }) : hour(i));
  const r = build(hours);
  r.found[0].said = '<img src=x onerror=1>';
  assert.doesNotMatch(renderPilot(r, { site: '<b>x</b>', timezone: 'Europe/Dublin' }), /<img|<b>x/);
});

test('the demo shop: the repaired finding says whether it held', () => {
  const now = Date.parse('2026-12-24T12:00:00Z') / 1000, d = demoSite({ factory: 'shop', now }), cfg = siteSettings(d.settings);
  const robots = byRobot(d.hours, d.events), end = Math.max(...d.hours.map(h => Date.parse(h.periodTo) / 1000));
  const arms = robots.map(r => { const a = analyseRobot({ hours: r.hours, events: r.events, site: cfg }); return { id: r.serial, name: r.serial, hours: r.hours, events: r.events, weekly: a.findings, base: a.base }; });
  const list = ledger({ arms, work: d.work, fixes: d.fixes, stored: d.findings, now: end, eurPerPart: 3.5 });
  const r = pilotReport({ robots: robots.map(x => ({ ...x, id: x.serial, name: x.serial })), findings: list, window: trialWindow({ first: Date.parse(d.hours[0].periodFrom) / 1000, now: end, demo: true }), now: end, eurPerPart: 3.5, normal: Object.fromEntries(arms.map(a => [a.id, a.base.cycleSeconds])) });
  assert.ok(r.found.length >= 3);
  assert.ok(r.found.some(f => /^Held/.test(f.held)));
  assert.ok(r.worth.some(w => w.kind === 'verified' && /running hours after the repair/.test(w.how)));
  assert.doesNotMatch(htmlText(renderPilot(r, meta)), /NaN|undefined|\[object/);
});

test('what was normal is only written after three days, from the first three', () => {
  const site = siteSettings({});
  const early = normalSheet({ name: 'Cell 1', hours: Array.from({ length: 30 }, (_, i) => hour(i)), analysis: analyseRobot({ hours: Array.from({ length: 30 }, (_, i) => hour(i)), site }) });
  assert.equal(early.learned, false);
  assert.equal(early.hoursLeft, 42);
  const hours = Array.from({ length: 6 * 24 }, (_, i) => i < 72 ? hour(i) : hour(i, { seconds: 50 }));
  const s = normalSheet({ name: 'Cell 1', hours, analysis: analyseRobot({ hours, site }) });
  assert.equal(s.learned, true);
  const cycle = s.rows.find(r => r.check === 'Cycle time');
  assert.deepEqual([cycle.normal, cycle.watch, cycle.act], ['30.0 s', '33.0 s or more', '37.5 s or more']);
  const html = htmlText(renderNormal([s], meta));
  assert.match(html, /Agreed/);
  assert.match(html, /Signature/);
  assert.doesNotMatch(html, /NaN|undefined/);
});

test('the weekly note: what needs a decision, and nothing measured is said plainly', () => {
  const hours = Array.from({ length: 16 * 24 }, (_, i) => i >= 12 * 24 ? hour(i, { seconds: 36, findings: slow }) : hour(i));
  const list = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours, events: [], weekly: [], base: { cycleSeconds: 30 } }], now: T0 + 16 * DAY });
  const n = weeklyNote({ findings: list, robots: robotWith(hours), now: T0 + 16 * DAY, ...meta });
  assert.equal(n.decide.length, 1);
  assert.match(n.worth.join(' '), /Nothing was measured/);
  assert.match(n.text, /Needs a decision/);
  assert.match(n.subject, /Trial site/);
  assert.doesNotMatch(n.text, /NaN|undefined|<|€/);
  const none = weeklyNote({ findings: [], robots: robotWith(hours.slice(0, 30)), now: T0 + 30 * HOUR, ...meta });
  assert.equal(none.decide.length, 0);
  assert.match(none.text, /Nothing needs a decision/);
});

test('products compared are the programs each robot ran', () => {
  const hours = Array.from({ length: 48 }, (_, i) => i < 24 ? hour(i) : hour(i, { program: 'flange', seconds: 40, stops: i === 30 ? [{ at: T0 + i * HOUR + 5, kind: 'Protective stop' }] : [] }));
  const rows = productRows(robotWith(hours), { from: T0, to: T0 + 2 * DAY, ppc: 2 });
  assert.deepEqual(rows.map(r => [r.product, r.parts, r.cycle, r.stops]), [['deburr', 2880, 30, 0], ['flange', 2880, 40, 1]]);
});

test('readings that stopped are said to have stopped, and the trial days go on', () => {
  const hours = Array.from({ length: 10 * 24 }, (_, i) => hour(i));
  const r = build(hours, { now: T0 + 20 * DAY });
  assert.deepEqual([r.window.day, r.watched[0].missing], [20, 240]);
  assert.match(r.missed.join(' '), /No readings from Cell 1 since 17 December 2026/);
});

test('past the 42 days a real site loads, the report says from when it counts and keeps what the record holds', () => {
  const hours = Array.from({ length: 40 * 24 }, (_, i) => hour(i)), now = T0 + 40 * DAY;
  assert.equal(trialWindow({ first: T0, now }).recent, true);
  const robots = robotWith(hours), old = { id: 'A1:old', subject: 'A1', name: 'Cell 1', check: 'Grip time', title: 'The gripper is slow to close', state: 'gone', from: T0 - 9 * DAY, last: T0 - 8 * DAY, found: T0 - 9 * DAY, sure: 'clear', why: 'w', next: 'n', fact: 'f', evidence: 'Flagged in 9 hours', repairs: [], result: null, value: {}, stored: { id: 'A1:old' }, steps: { confirmed: { by: 'Ann', at: T0 - 8 * DAY } } };
  const r = pilotReport({ robots, findings: [old], window: trialWindow({ first: T0, now }), now });
  assert.equal(r.found.length, 1);
  const s = htmlText(renderPilot(r, meta));
  assert.match(s, /This counts from \d+ December 2026/);
  assert.match(s, /only where someone answered/);
});

test('stops older than the event readings held are not called patternless', () => {
  const stop = i => [{ at: T0 + i * HOUR + 5, kind: 'Protective stop' }];
  const hours = Array.from({ length: 21 * 24 }, (_, i) => hour(i, { stops: i === 30 || i === 20 * 24 ? stop(i) : [] }));
  const r = pilotReport({ robots: robotWith(hours), window: trialWindow({ first: T0, now: T0 + 21 * DAY }), now: T0 + 21 * DAY, eventsFrom: T0 + 7 * DAY });
  const s = r.missed.join(' ');
  assert.match(s, /1 safety stop before 14 December 2026 could not be checked for a shared sign/);
  assert.match(s, /1 safety stop since then was recorded and made no finding/);
});

test('a robot with no readings in the weeks is named, never counted as none', () => {
  const quiet = [...robotWith(Array.from({ length: 48 }, (_, i) => hour(i))), { id: 'B2', name: 'Cell 2', hours: [] }];
  const r = pilotReport({ robots: quiet, window: trialWindow({ first: T0, now: T0 + 2 * DAY }), now: T0 + 2 * DAY });
  assert.match(r.missed.join(' '), /No readings at all from Cell 2 in these weeks/);
  const n = weeklyNote({ findings: [], robots: robotWith(Array.from({ length: 48 }, (_, i) => hour(i))), now: T0 + 30 * DAY, ...meta });
  assert.match(n.text, /No readings from Cell 1 since 9 December 2026/);
  assert.match(n.text, /nothing can be compared/);
  assert.doesNotMatch(n.text, /Nothing moved far enough/);
});
