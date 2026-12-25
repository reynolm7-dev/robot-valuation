import test from 'node:test';
import assert from 'node:assert/strict';
import { signalEpisodes, stopEpisodes, problems, tally, OPENS, CLOSES, STOPS } from './episodes.mjs';
import { ledger, evidence } from './ledger.mjs';
import { judgedNormal, MIN_CYCLES, idle, idleOf } from './rules.mjs';

// levels: one letter an hour, '.' ok, 'w' watch, 'a' act, ' ' an hour that couldn't judge it. Hours follow one another.
const T0 = 1767225600, HOUR = 3600, DAY = 86400;
const word = { '.': 'ok', w: 'watch', a: 'act' };
const hours = (levels, check = 'Grip time') => [...levels].map((c, i) => ({ periodFrom: new Date((T0 + i * HOUR) * 1000).toISOString(), summary: {},
  findings: c === ' ' ? [{ check: 'Safety stops', level: 'ok', detail: '' }] : [{ check, level: word[c], detail: `${c}${i}` }] }));
const only = levels => signalEpisodes(hours(levels));

test('one flagged hour, or a few scattered ones, is not a problem', () => {
  assert.equal(only('....w....a.....').length, 0);
  assert.equal(only('w......w......w......w......w').length, 0, 'never 4 within 12 hours');
  assert.equal(only('.www...........').length, 0, 'three is one short');
});

test('a problem begins at the first of the flagged hours that show it, and says when that was clear', () => {
  const [e] = only('...w.ww.w......'), h = n => T0 + n * HOUR;
  assert.equal(e.from, h(3)); assert.equal(e.found, h(9)); assert.equal(e.last, h(9));
  assert.equal(e.hours, 4); assert.equal(e.judged, 6); assert.equal(e.open, true);
  assert.equal(OPENS.hits, 4);
});

test('it closes after a day of running back at normal, and a later one is a new problem', () => {
  const one = 'aaaa' + '.'.repeat(CLOSES - 1) + 'w', two = 'aaaa' + '.'.repeat(CLOSES) + 'wwww';
  assert.equal(only(one).length, 1); assert.equal(only(one)[0].open, true, '23 normal hours, then flagged: the same problem');
  const [a, b] = only(two);
  assert.equal(a.open, false); assert.equal(a.worst, 'act'); assert.equal(b.open, true); assert.equal(b.worst, 'watch');
});

test('the worst reading is kept while the latest one moves', () => {
  const [e] = only('....waaaww');
  assert.equal(e.level, 'watch'); assert.equal(e.detail, 'w9'); assert.equal(e.worst, 'act'); assert.equal(e.worstDetail, 'a7');
});

test('hours that could not judge the check do not count as normal', () => {
  const [e] = only('wwww' + ' '.repeat(40) + 'w');
  assert.equal(e.open, true); assert.equal(e.hours, 5); assert.equal(e.judged, 5);
});

test('a joint current is listed only while it is high, so its absence closes it', () => {
  const hs = hours('wwww', 'Elbow joint current').concat(hours('.'.repeat(30), 'Joint currents').map((h, i) => ({ ...h, periodFrom: new Date((T0 + (4 + i) * HOUR) * 1000).toISOString() })));
  const [e] = signalEpisodes(hs);
  assert.equal(e.check, 'Elbow joint current'); assert.equal(e.open, false);
});

test('a problem already there when the data begins says it may be older', () => {
  assert.equal(only('wwwwww')[0].cut, true);
  assert.equal(only('.....wwwwww')[0].cut, false);
});

const stop = (day, signs, kind = 'Protective stop') => ({ at: T0 + day * DAY, kind, seconds: 12, signs });
const jump = joint => ({ kind: 'current', joint });

test('three stops with the same sign inside a week are one problem; others are only events', () => {
  assert.equal(stopEpisodes([stop(0, [jump('Elbow')]), stop(1, [jump('Wrist 1')]), stop(2, [])], T0 + 3 * DAY).length, 0);
  const [e] = stopEpisodes([stop(0, [jump('Elbow')]), stop(2, [jump('Elbow')]), stop(3, [{ kind: 'moving' }]), stop(5, [jump('Elbow')])], T0 + 6 * DAY);
  assert.equal(e.stops.length, STOPS.hits); assert.equal(e.level, 'act'); assert.deepEqual(e.cause, { kind: 'Protective stop', sign: 'current', joint: 'Elbow' });
  assert.equal(e.from, T0); assert.equal(e.open, true);
});

test('repeated stops close after a week without another, and stops with no hard sign stay on Watch', () => {
  const list = [0, 1, 2].map(d => stop(d, [{ kind: 'speed' }], 'Safeguard stop'));
  assert.equal(stopEpisodes(list, T0 + 5 * DAY)[0].open, true);
  const [e] = stopEpisodes(list, T0 + 20 * DAY);
  assert.equal(e.open, false); assert.equal(e.level, 'watch');
});

test('the same stops showing two signs are one record, by the clearer sign', () => {
  const list = [0, 1, 2].map(d => stop(d, [{ kind: 'hot' }, jump('Elbow')]));
  const out = stopEpisodes(list, T0 + 3 * DAY);
  assert.equal(out.length, 1); assert.equal(out[0].cause.sign, 'current');
});

test('problems joins both kinds, oldest first', () => {
  const event = d => ({ id: d, at: T0 + d * DAY, kind: 'Protective stop', samples: [] });
  assert.deepEqual(problems({ hours: hours('....wwww'), events: [event(0)], now: T0 + DAY }).map(e => e.check), ['Grip time']);
});

// An hour as the monitor uploads it: a ready baseline, the summary's cycles, and only what it flagged.
const uploaded = (i, { findings = [], baseline = { from: 'a', to: 'b' }, cycles = MIN_CYCLES, share = cycles ? 0.95 : 0, grips, vacuum } = {}) => ({ periodFrom: new Date((T0 + i * HOUR) * 1000).toISOString(), baseline, findings,
  summary: { cycles: Array(cycles).fill([0, 30]), productiveShare: share, ...(grips && { grips: Array(grips).fill(0.2) }), ...(vacuum && { vacuum: Array(vacuum).fill(1) }) } });

test('on an uploaded hour a check with no entry was normal only if the hour could judge it', () => {
  const full = uploaded(0, { grips: 10, vacuum: 10 });
  for (const check of ['Cycle time', 'Elbow joint current', 'Joint currents', 'Grip time', 'Vacuum at pick', 'Joint temperature']) assert.equal(judgedNormal(full, check), true, check);
  for (const [why, h] of [['still learning', uploaded(0, { baseline: 'building' })], ['too few cycles', uploaded(0, { cycles: MIN_CYCLES - 1 })], ['no summary', { ...full, summary: null }], ['no baseline field', { ...full, baseline: undefined }]])
    assert.equal(judgedNormal(h, 'Cycle time'), false, why);
  assert.equal(judgedNormal(uploaded(0), 'Grip time'), false, 'no gripper');
  assert.equal(judgedNormal(uploaded(0, { grips: 9 }), 'Grip time'), false);
  assert.equal(judgedNormal(uploaded(0), 'Vacuum at pick'), false);
});

test('uploaded hours close a problem, and do not count a few scattered flags as all of them', () => {
  const slow = [{ check: 'Cycle time', level: 'watch', detail: '' }];
  const run = flags => signalEpisodes(Array.from({ length: 40 }, (_, i) => uploaded(i, { findings: flags.includes(i) ? slow : [] })));
  assert.deepEqual(run([0, 1, 2, 3]).map(e => [e.open, e.hours, e.judged]), [[false, 4, 4]]);
  assert.equal(run([0, 14, 27, 39]).length, 0);
});

// Five days a week, two shifts from 06:00 to 22:00, with the controller left on at night and over the weekend, from Monday
// 5 January 2026. A joint runs hot every working afternoon, and stays hot for the first hour after the last shift.
const MON = Date.parse('2026-01-05T00:00:00Z') / 1000, works = (d, hr) => d % 7 < 5 && hr >= 6 && hr < 22;
const HOT = { check: 'Joint temperature', level: 'watch', detail: 'Hottest: Elbow at 64.0 °C' };
const shifts = (days, hot = (d, hr) => d % 7 < 5 && hr >= 14 && hr < 23) => Array.from({ length: days * 24 }, (_, i) => { const d = Math.floor(i / 24), hr = i % 24, on = works(d, hr);
  return { ...uploaded(0, { cycles: on ? 60 : 0, findings: hot(d, hr) ? [HOT] : [] }), periodFrom: new Date((MON + i * HOUR) * 1000).toISOString() }; })
  .map(h => ({ ...h, summary: { ...h.summary, samples: 36000, minutes: 60, poweredMinutes: 60, stops: [], programStops: [], cycles: h.summary.cycles.map(() => [0, 30, 1, 1, 1, 1, 1, 1]), maxTemperature: Array(6).fill(h.findings.length ? 64 : 40) } }));

test('a robot standing idle does not count as a normal temperature, so a joint hot every afternoon stays one finding', () => {
  const eps = signalEpisodes(shifts(17));
  assert.equal(eps.length, 1); assert.equal(eps[0].open, true);
  // 13 working days of 16 hours; judged from the first hot hour (8 of the first day's) to the last one. 8 hot running hours a day.
  assert.deepEqual([eps[0].hours, eps[0].judged, eps[0].idle], [13 * 8, 13 * 16 - 8, 13]);
  assert.equal(evidence(eps[0]), 'Flagged in 104 of 200 running hours');
  assert.equal(judgedNormal(uploaded(0, { cycles: 0 }), 'Joint temperature'), false);
  assert.equal(judgedNormal(uploaded(0, { cycles: 0 }), 'Safety stops'), false, 'no stop in an idle hour says nothing about running');
  assert.equal(judgedNormal(uploaded(0, { cycles: 1 }), 'Joint temperature'), true, 'one cycle is running');
});

test('it still closes after 24 hours of running at a normal temperature', () => {
  const eps = signalEpisodes(shifts(12, (d, hr) => d < 5 && hr >= 14 && hr < 22));
  assert.deepEqual(eps.map(e => [e.open, e.hours]), [[false, 40]]);
});

test('a repair on Friday is judged by the running hours after it, not by the idle weekend', () => {
  const fri = MON + 4 * DAY + 21.5 * HOUR, fixes = [{ id: 'f', serial: 'A', checks: ['Joint temperature'], l: 'watch', at: fri, by: 'Ann', what: 'Fan cleaned', note: '' }];
  const at = (days, hot) => ledger({ arms: [{ id: 'A', name: 'Cell 1', hours: shifts(days, hot), events: [], weekly: [], base: null }], fixes, now: MON + days * DAY });
  const sunday = at(7); assert.deepEqual(sunday.map(f => [f.state, f.result.ran]), [['checking', 0]]);
  // It held: 24 running hours after the repair are normal, on Tuesday.
  const held = at(9, (d, hr) => d < 5 && hr >= 14 && hr < 22); assert.deepEqual(held.map(f => f.state), ['fixed']);
  // It didn't: the same one finding, still there, and never "came back".
  const not = at(9); assert.deepEqual(not.map(f => [f.state, f.back]), [['still', false]]);
});

test('hot only while standing idle: the evidence says so, and claims no running hours', () => {
  const [e] = signalEpisodes(shifts(3, (d, hr) => hr < 5));
  assert.deepEqual([e.hours, e.judged > 0, e.idle], [0, true, 15]);
  assert.equal(evidence(e), 'Flagged in 15 hours while the robot was not running');
});

test('the share of a week counts running hours only, and for time producing the hours it was switched on', () => {
  const hs = shifts(7), t = tally(hs, 'Joint temperature');
  assert.deepEqual([t.hours, t.judged, t.idle], [40, 80, 5]);
  const off = hs.map(h => ({ ...h, summary: { ...h.summary, productiveShare: h.summary.cycles.length ? 0.95 : 0 }, findings: h.summary.cycles.length ? [] : [{ check: 'Time producing', level: 'act', detail: '' }] })), p = tally(off, 'Time producing');
  assert.deepEqual([p.hours, p.judged], [88, 168]);
  assert.equal(evidence({ check: 'Time producing', ...p }), 'Flagged in 88 of 168 hours switched on');
});

// A robot that never comes to rest at one pose has no cycles the monitor can find, although its program runs.
test('an hour with no cycle found but the program running is a running hour', () => {
  const run = (n, hot) => Array.from({ length: n }, (_, i) => uploaded(i, { cycles: 0, share: 0.95, findings: hot(i) ? [HOT] : [] })), [e, ...more] = signalEpisodes(run(21 * 24, i => i < 24));
  assert.deepEqual([more.length, e.open, e.hours, e.judged, e.idle], [0, false, 24, 24, undefined]);
  assert.equal(evidence(e), 'Flagged in 24 of 24 running hours');
  assert.equal(signalEpisodes(run(29 * 24, i => i % 168 === 0 && i < 672)).length, 0, 'four hot hours a week apart are no problem');
  for (const check of ['Joint temperature', 'Safety stops']) assert.equal(judgedNormal(uploaded(0, { cycles: 0, share: 0.1 }), check), true, check);
  for (const share of [0, null]) { const h = uploaded(0, { cycles: 0, share }); assert.equal(idle(h), true); assert.equal(judgedNormal(h, 'Joint temperature'), false); }
});

// Five days a week from 06:00 to 22:00; at night and over the weekend the program is stopped, or left running to wait for a part.
test('a robot that shows cycles is idle in an hour with none, also with its program left running', () => {
  for (const share of [0, 1]) {
    const hs = shifts(21, (d, hr) => d % 7 < 5 && hr >= 14 && hr < 22).map(h => (h.summary.cycles.length ? h : { ...h, summary: { ...h.summary, productiveShare: share } })), eps = signalEpisodes(hs);
    assert.deepEqual(eps.map(e => [e.open, e.hours, e.judged]), [[true, 15 * 8, 15 * 16 - 8]], `program ${share ? 'left running' : 'stopped'}`);
    assert.equal(idleOf(hs)(hs[0]), true); assert.equal(idleOf([hs[0]])(hs[0]), share === 0, 'with no cycle in any hour held, the program tells');
    const week = hs.slice(14 * 24).filter(h => !h.summary.cycles.length || h.findings.length);
    assert.deepEqual([tally(week, 'Joint temperature', idleOf(hs)).judged, tally(week.filter(h => !h.summary.cycles.length), 'Joint temperature', idleOf(hs)).judged], [40, 0]);
  }
});
