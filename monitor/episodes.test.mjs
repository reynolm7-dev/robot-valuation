import test from 'node:test';
import assert from 'node:assert/strict';
import { signalEpisodes, stopEpisodes, problems, OPENS, CLOSES, STOPS } from './episodes.mjs';
import { judgedNormal, MIN_CYCLES } from './rules.mjs';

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
const uploaded = (i, { findings = [], baseline = { from: 'a', to: 'b' }, cycles = MIN_CYCLES, grips, vacuum } = {}) => ({ periodFrom: new Date((T0 + i * HOUR) * 1000).toISOString(), baseline, findings,
  summary: { cycles: Array(cycles).fill([0, 30]), productiveShare: 0.95, ...(grips && { grips: Array(grips).fill(0.2) }), ...(vacuum && { vacuum: Array(vacuum).fill(1) }) } });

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
