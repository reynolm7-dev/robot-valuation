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
  assert.match(s, /aims for at least 3 findings and has 0/);
  assert.doesNotMatch(s, /trial terms|free until/);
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
  // The demo's gripper is repaired, holds its two days, and is slow again a week later: that is not a repair that held.
  assert.ok(r.found.some(f => /^Did not hold: it came back on /.test(f.held)));
  assert.match(r.headline, /did not hold/);
  // Another robot's repair held. Only what that one gave back is called verified, never what the first gained in its two days.
  assert.ok(r.found.some(f => /^Held: normal over /.test(f.held)), JSON.stringify(r.found.map(f => f.held)));
  assert.equal(r.worth.filter(w => w.kind === 'verified').length, 1); assert.match(r.headline, /1 has held, 1 did not hold/);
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
  assert.deepEqual([r.found.length, r.older.length, r.worth.length], [0, 1, 0]);
  const s = htmlText(renderPilot(r, meta));
  assert.match(s, /This counts from \d+ December 2026/);
  assert.match(s, /Earlier findings, not in these figures/);
  assert.doesNotMatch(s, /trial aims|stop or go on|Week-four|of the trial|In this trial/);
});

test('stops older than the event readings held are not called patternless', () => {
  const stop = i => [{ at: T0 + i * HOUR + 5, kind: 'Protective stop' }];
  const hours = Array.from({ length: 21 * 24 }, (_, i) => hour(i, { stops: i === 30 || i === 20 * 24 ? stop(i) : [] }));
  const r = pilotReport({ robots: robotWith(hours), window: trialWindow({ first: T0, now: T0 + 21 * DAY }), now: T0 + 21 * DAY, eventsFrom: T0 + 7 * DAY });
  const s = r.missed.join(' ');
  assert.match(s, /1 safety stop before 14 December 2026 could not be checked for a shared sign/);
  assert.match(s, /1 safety stop was recorded since 14 December 2026 and made no finding/);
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

// Findings as ledger.mjs makes them from the hours, with what the site has recorded.
const record = (hours, { now = T0 + hours.length * HOUR, events = [], ...rest } = {}) =>
  ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours, events, weekly: [], base: { cycleSeconds: 30 } }], now, eurPerPart: 2, ...rest });
const report = (hours, findings, now = T0 + hours.length * HOUR, more = {}) => pilotReport({ robots: robotWith(hours), findings, window: trialWindow({ first: T0, now }), now, eurPerPart: 2, normal: { A1: 30 }, ...more });
const run = (days, isSlow, extra = () => ({})) => Array.from({ length: days * 24 }, (_, i) => isSlow(i) ? hour(i, { seconds: 36, findings: slow, ...extra(i) }) : hour(i, { findings: [{ check: 'Cycle time', level: 'ok', detail: '' }], ...extra(i) }));
const stopAt = i => ({ id: i, at: T0 + i * HOUR + 30, kind: 'Protective stop', seconds: 40, samples: [], robot: { serial: 'A1' } });
const stopFinding = () => ({ id: 'A1:safety-stops:x', robot: 'A1', check: 'Safety stops', from: T0 + 3 * DAY, answer: 'right', by: 'Ann', at: T0 + 6 * DAY,
  snap: { found: T0 + 5 * DAY, last: T0 + 5 * DAY, worst: 'act', state: 'confirmed', fact: '3 stops', sure: 'likely', evidence: '3 stops with the same sign', cause: { kind: 'Protective stop', sign: 'current', joint: 'Elbow' }, parts: 4, seconds: 120 } });

test('a kept finding whose readings are gone keeps its repair and its working, and is never called back to normal', () => {
  const fixes = [{ serial: 'A1', checks: ['Safety stops'], at: T0 + 7 * DAY, what: 'Fixture tightened', by: 'Ben' }], hours = run(24, () => false);
  const list = record(hours, { stored: [stopFinding()], fixes });
  assert.equal(list[0].state, 'fixed');
  const r = report(hours, list), s = htmlText(renderPilot(r, meta));
  assert.match(r.found[0].repaired, /Fixture tightened/);
  assert.match(r.found[0].held, /^Held: normal over the 96 running hours checked after it/);
  assert.match(s, /1 repair is recorded, 1 has held/);
  assert.match(s, /Kept from when it was answered\. 120 seconds stopped, over this robot's normal cycle, is 4 parts not made/);
  assert.doesNotMatch(s, /back to normal|No repair is recorded|slower than|no longer held/);
  const older = stopFinding(); delete older.snap.seconds;
  assert.match(htmlText(renderPilot(report(hours, record(hours, { stored: [older] })), meta)), /working behind it is no longer held/);
});

test('what is stored keeps the working behind an estimate', () => {
  const hours = run(12, i => i >= 8 * 24), [f] = record(hours);
  const [kept] = answerFinding([], f, { answer: 'right', by: 'Ann', now: T0 + 12 * DAY });
  assert.equal(kept.snap.slower, f.value.estimated.slower);
});

test('a silent or newly connected robot is not claimed as watched', () => {
  const few = report(run(5, () => false), [], T0 + 20 * DAY);
  assert.match(few.headline, /watched Cell 1 on 5 days/);
  const five = report(Array.from({ length: 5 }, (_, i) => hour(i)), [], T0 + 3.5 * DAY);
  assert.match(five.headline, /has readings from Cell 1 on 1 day and has not yet learned what is normal/);
  const two = [...robotWith(run(20, () => false)), { id: 'B2', name: 'Cell 2', hours: run(20, () => false).slice(-36), events: [] }];
  const r = pilotReport({ robots: two, window: trialWindow({ first: T0, now: T0 + 20 * DAY }), now: T0 + 20 * DAY });
  assert.match(r.headline, /Cell 1 on 20 days and Cell 2 on 2 days.*Cell 2 is still being learned/);
  const hours = run(12, i => i >= 8 * 24), quiet = report(hours, record(hours), T0 + 20 * DAY);
  assert.match(quiet.found[0].held, /Still showing when the readings stopped on 19 December 2026/);
});

test('a repair whose problem came back did not hold, in the entry, the headline and what was missed', () => {
  const hours = run(27, i => (i >= 5 * 24 && i < 8 * 24) || i >= 20 * 24);
  const r = report(hours, record(hours, { fixes: [{ serial: 'A1', checks: ['Cycle time'], at: T0 + 9 * DAY, what: 'Replaced a part', by: 'Ben' }] }));
  assert.match(r.found[0].held, /^Did not hold: it came back on /);
  assert.match(r.headline, /1 repair is recorded, 1 did not hold/);
  assert.match(r.missed.join(' '), /1 repair did not hold/);
});

test('stops with no sign known, flagged again after a repair, are said to be neither held nor come back', () => {
  const flags = [{ check: 'Safety stops', level: 'watch', detail: '3 safeguard stops' }], hs = Array.from({ length: 8 * 24 }, (_, i) => ((i >= 96 && i < 120) || i >= 188 ? hour(i, { findings: flags, stops: [0, 1, 2].map(k => ({ at: T0 + i * HOUR + k * 600, kind: 'Safeguard stop' })) }) : hour(i)));
  const now = T0 + 8 * DAY, fixes = [{ serial: 'A1', checks: ['Safety stops'], l: 'watch', at: T0 + 5 * DAY, what: 'Fixture tightened', by: 'Ben' }];
  const findings = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours: hs, events: [], weekly: flags, base: { cycleSeconds: 30 } }], fixes, now }), r = pilotReport({ robots: robotWith(hs), findings, window: trialWindow({ first: T0, now }), now, normal: { A1: 30 } }), text = htmlText(renderPilot(r, meta));
  assert.match(text, /No sign is known for these stops, so Halberd can't say whether it is the same problem or whether the repair held/); assert.doesNotMatch(text, /came back|did not hold|Held:/i); assert.match(r.headline, /none has been shown to hold yet/);
});

test('findings that ran together may share a cause, and three are not called reached', () => {
  const checks = ['Cycle time', 'Grip time', 'Vacuum at pick'];
  const hours = Array.from({ length: 30 * 24 }, (_, i) => hour(i, { findings: checks.map(check => ({ check, level: i >= 8 * 24 ? 'watch' : 'ok', detail: '' })) }));
  const r = report(hours, record(hours));
  assert.deepEqual([r.found.length, r.reached, r.shared[0].numbers], [3, false, [1, 2, 3]]);
  const s = htmlText(renderPilot(r, meta));
  assert.match(s, /Findings 1, 2 and 3 on Cell 1 ran over the same days and may share one cause/);
  assert.match(s, /three separate ones are not yet shown/);
  assert.match(r.headline, /found 3 findings you can act on, which may share one cause\. /, 'the headline says no more than the body');
});

test('the losses and the evidence stop at the end of the report\'s days', () => {
  const hours = run(34, i => i >= 26 * 24), list = record(hours), r = report(hours, list);
  assert.equal(list[0].value.estimated.parts > 1000, true);
  assert.equal(r.window.to, T0 + 28 * DAY);
  assert.match(r.found[0].evidence, /Flagged in 48 of 48 running hours/);
  assert.equal(r.worth[0].parts, 576);
});

test('stops inside a finding about how often a robot stops are not called findingless', () => {
  const hours = Array.from({ length: 10 * 24 }, (_, i) => hour(i, { stops: i >= 96 ? [{ at: T0 + i * HOUR + 5, kind: 'Protective stop' }] : [] }));
  const rate = { id: 'A1:r', subject: 'A1', name: 'Cell 1', check: 'Safety stops', title: 'It stops more than normal', from: T0 + 4 * DAY, last: T0 + 10 * DAY, found: T0 + 4 * DAY, state: 'new', open: true, sure: 'clear', why: 'w', next: 'n', fact: 'f', evidence: 'e', repairs: [], result: null, value: {}, stops: null, steps: {} };
  assert.doesNotMatch(report(hours, [rate]).missed.join(' '), /made no finding|not part of any finding/);
});

test('the weekly note compares only like weeks and leaves out money the factory rejected', () => {
  const part = weeklyNote({ findings: [], robots: robotWith(run(8, () => false)), now: T0 + 8 * DAY, ...meta });
  assert.match(part.text, /do not hold a similar number of hours/);
  assert.equal(part.improved.length + part.worse.length, 0);
  const wrong = { id: 'x', subject: 'A1', name: 'Cell 1', title: 'T', state: 'wrong', open: false, from: T0, steps: {}, repairs: [], value: { confirmed: { eur: 500, at: T0 + 7 * DAY, how: 'h' } } };
  assert.doesNotMatch(weeklyNote({ findings: [wrong], robots: robotWith(run(8, () => false)), now: T0 + 8 * DAY, ...meta }).text, /500/);
});

test('ten full days read a little into the next hour are missing nothing', () => {
  assert.equal(report(run(10, () => false), [], T0 + 10 * DAY + 2100).watched[0].missing, 0);
});

test('what only became clear, or was only read, after the report\'s days is not in it', () => {
  const stopped = days => days.map(d => Math.round(d * 24));
  const make = at => { const hours = run(34, () => false), events = stopped(at).map(i => ({ ...stopAt(i) })); return { hours, events }; };
  const late = make([26, 27, 30]), stories = late.events.map(e => ({ id: e.id, at: e.at, kind: e.kind, seconds: 40, signs: [{ kind: 'current', joint: 'Elbow' }] }));
  const list = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours: late.hours, events: [], stories, weekly: [], base: { cycleSeconds: 30 } }], now: T0 + 34 * DAY });
  const r = report(late.hours, list);
  assert.equal(r.found.length + r.other.length, 0);
  assert.match(r.missed.join(' '), /1 problem that began in these days was only clear after them/);
  assert.match(r.headline, /found no problem you can act on\. .*1 problem became clear after these days\.$/);
  assert.match(report(late.hours, list.map(f => ({ ...f, from: T0 + 29 * DAY }))).missed.join(' '), /1 problem began after these days/);
  const stopped3 = late.hours.map((h, i) => [26, 27].some(d => d * 24 === i) ? { ...h, summary: { ...h.summary, stops: [{ at: T0 + i * HOUR + 30, kind: 'Protective stop' }] } } : h);
  assert.doesNotMatch(report(stopped3, list).missed.join(' '), /made no finding/);
  const early = stories.map((s, k) => ({ ...s, at: T0 + [22, 23, 24][k] * DAY })).concat({ ...stories[0], id: 'z', at: T0 + 30 * DAY });
  const more = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours: late.hours, events: [], stories: early, weekly: [{ check: 'Safety stops', level: 'watch', detail: '4 protective stops' }], base: { cycleSeconds: 30 } }], now: T0 + 34 * DAY });
  const [f] = report(late.hours, more).found;
  assert.match(f.fact + ' ' + f.evidence, /^3 stops with the same sign 3 stops with the same sign$/);
});

// ---- The first days, and answers older than what is held ----------------------------------------------------------------
const signed = days => days.map((d, k) => ({ id: `s${k}`, at: T0 + d * DAY + 30, kind: 'Protective stop', seconds: 40, signs: [{ kind: 'current', joint: 'Elbow' }] }));
const withStops = (hours, stops) => hours.map(h => { const from = Date.parse(h.periodFrom) / 1000, own = stops.filter(s => s.at >= from && s.at < from + HOUR).map(s => ({ at: s.at, kind: s.kind })); return own.length ? { ...h, summary: { ...h.summary, stops: own } } : h; });
const learningHours = n => Array.from({ length: n }, (_, i) => ({ ...hour(i), baseline: 'building', findings: [] }));

test('before three days it lists what it found, asks only about that, and denies nothing it holds', () => {
  const none = report(learningHours(48), []), quiet = htmlText(renderPilot(none, meta));
  assert.match(none.headline, /still learning what is normal, which takes three days\. Until then only safety stops and joint temperature are judged, and nothing has been found in them\.$/);
  assert.match(quiet, /Nothing yet\. Safety stops and joint temperature are judged from the first hour/);
  assert.doesNotMatch(none.next.join(' '), /Finding \d/);
  const stops = signed([0.5, 1, 1.5]), hours = withStops(learningHours(48), stops), now = T0 + 2 * DAY;
  const list = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours, events: [], stories: stops, weekly: [], base: null }], now }), r = report(hours, list), s = htmlText(renderPilot(r, meta));
  assert.match(r.headline, /are judged\. Halberd found 1 problem you can act on so far\. The factory has confirmed none yet; no repair is recorded\.$/);
  assert.match(s, /1\. [^.]*\(Cell 1\) Seen/); assert.match(s, /Finding 1, Cell 1: say if it is a real problem/);
  assert.doesNotMatch(s, /a normal cycle of/); assert.doesNotMatch(s, /Nothing yet|nothing can be called|Findings start|undefined|NaN/);
});

test('a finding answered long ago and never repaired is still asked about, with what is known', () => {
  const stops = signed([4, 5, 6]), full = withStops(run(7, () => false), stops), list = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours: full, events: [], stories: stops, weekly: [], base: { cycleSeconds: 30 } }], now: T0 + 7 * DAY });
  const stored = answerFinding([], list[0], { answer: 'right', by: 'Ann', now: T0 + 7 * DAY }), hours = full.slice(0, 6 * 24 + 5), now = T0 + 21 * DAY;
  const old = ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours, events: [], stories: [], stopsSince: T0 + 7 * DAY, weekly: [], base: { cycleSeconds: 30 } }], now, stored });
  const r = report(hours, old, now, { eventsFrom: T0 + 7 * DAY }), s = htmlText(renderPilot(r, meta));
  assert.match(r.found[0].held, /^The readings it was seen in are no longer held\. There are too few days of readings since then/);
  assert.match(r.next.join(' '), /Finding 1, Cell 1: approve the repair/);
  assert.doesNotMatch(s, /back to normal|3 safety stops before/);
});

test('an earlier finding shows its year, and one still open is asked about', () => {
  const f = { id: 'o', subject: 'A1', name: 'Cell 1', check: 'Grip time', title: 'The gripper is slow to close', state: 'confirmed', open: true, old: true, waits: { held: false, again: false, need: 24 }, from: T0 - 300 * DAY, last: T0 - 299 * DAY, found: T0 - 300 * DAY, sure: 'clear', why: 'w', next: 'Check the air.', fact: 'f', evidence: 'e', repairs: [], result: null, value: {}, stored: {}, steps: { confirmed: { at: T0 - 299 * DAY, by: 'Ann', note: '' } } };
  const r = report(run(40, () => false), [f]), s = htmlText(renderPilot(r, meta));
  assert.match(s, /10 February 2026/); assert.match(r.older[0].stands, /Ann, 11 February 2026.*no longer held/);
  assert.match(r.next.join(' '), /Earlier finding, Cell 1, the gripper is slow to close: approve the repair\. Check the air\./);
});

test('stops outside a finding are counted against all the stops there were', () => {
  const at = [2, 3, ...Array.from({ length: 48 }, (_, i) => 96 + i)], hours = Array.from({ length: 10 * 24 }, (_, i) => hour(i, { stops: at.includes(i) ? [{ at: T0 + i * HOUR + 5, kind: 'Protective stop' }] : [] }));
  const rate = { id: 'A1:r', subject: 'A1', name: 'Cell 1', check: 'Safety stops', title: 'It stops more than normal', from: T0 + 4 * DAY, last: T0 + 6 * DAY, found: T0 + 4 * DAY, state: 'new', open: true, sure: 'clear', why: 'w', next: 'n', fact: 'f', evidence: 'e', repairs: [], result: null, value: {}, stops: null, steps: {}, stored: null };
  assert.match(report(hours, [rate]).missed.join(' '), /2 of the 50 safety stops recorded made no finding\./);
});

test('an old figure whose normal is no longer held reads as a sentence', () => {
  const s = { id: 'A1:cycle-time:x', robot: 'A1', check: 'Cycle time', from: T0 + 2 * DAY, answer: 'right', by: 'Ann', at: T0 + 4 * DAY, snap: { found: T0 + 2 * DAY, last: T0 + 4 * DAY, worst: 'watch', state: 'confirmed', fact: 'slow', sure: 'clear', evidence: 'Flagged in 48 of 48 running hours', parts: 576, slower: 0.2 } };
  const hours = run(20, () => false), r = report(hours, record(hours, { stored: [s] }));
  assert.match(r.worth[0].how, /ran 20% slower than normal, which is 576 parts not made/); assert.match(r.found[0].held, /^The readings went back to normal with no repair recorded/);
});
