// Tests for why.mjs: where time was lost and what it went on, and one day set beside the days it should be compared with.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lostIn, lostTime, dayBeside, dayNamed, dayAsked, worstSpell, longAsked, monthSpan } from './why.mjs';

const HOUR = 3600, DAY = 86400, T0 = Date.parse('2026-12-07T00:00:00Z') / 1000;   // a Monday
// Hours from 08:00 to 16:00 on weekdays. lose(day, hour) gives the minutes lost in one: { wait, fault, off }.
const feed = (kind, lose = () => ({}), { days = 14, id = kind, from = T0 } = {}) => ({ asset: { id, name: id, kind, href: `#/${id}` }, hours: Array.from({ length: days * 24 }, (_, k) => { const t = from + k * HOUR, d = Math.floor((t - T0) / DAY), h = Math.floor((t - T0) % DAY / HOUR), on = d % 7 < 5 && h >= 8 && h < 16, x = on ? lose(d, h) : {}, gone = (x.wait || 0) + (x.fault || 0) + (x.off || 0) + (x.charge || 0);
  return { t, planned: on ? 60 : 0, work: on ? 60 - gone : 0, units: on ? 60 - gone : 0, wait: x.wait || 0, fault: x.fault || 0, charge: x.charge || 0, maint: 0, off: on ? x.off || 0 : 60 }; }) });
const week = k => ({ from: T0 + k * 7 * DAY, to: T0 + (k + 1) * 7 * DAY });

test('lost time is what was planned and not worked; charging is planned', () => {
  assert.equal(lostIn(feed('arm', () => ({ wait: 6, off: 3 })), week(0)).lost, 5 * 8 * 9);
  assert.deepEqual(lostIn(feed('amr', () => ({ wait: 5, fault: 2, charge: 10 })), week(0)), { planned: 2400, lost: 280, wait: 200, fault: 80, unread: 0 });
});

test('lost time by robot and by cause, this period and the one before, adds up to the same total', () => {
  const arm = feed('arm', d => ({ wait: d < 7 ? 6 : 12 })), amr = feed('amr', d => ({ wait: 3, fault: d < 7 ? 1 : 4 }));
  // Of the arm's time, two stops took 10 minutes and an hour was put down to waiting for parts at the cell; nobody says why for the rest.
  const downOf = (id, from) => ({ rows: from < T0 + 7 * DAY ? [{ label: 'Program not running', kind: 'other', stops: 0, seconds: 1 }] : [{ label: 'Elbow current jump', kind: 'stop', stops: 2, seconds: 600 }, { label: 'Waiting for parts', kind: 'reason', stops: 0, seconds: 3600 }, { label: 'No reason', kind: 'other', stops: 0, seconds: 99999 }] });
  const L = lostTime([arm, amr], week(1), week(0), downOf);
  assert.equal(L.planned, 4800); assert.equal(L.now, 480 + 280); assert.equal(L.before, 240 + 160);
  assert.deepEqual(L.byAsset.map(x => [x.asset.id, x.now, x.before, x.diff]), [['arm', 480, 240, 240], ['amr', 280, 160, 120]]);
  const by = Object.fromEntries(L.causes.map(c => [c.label, [c.now, c.before]]));
  assert.deepEqual(by, { 'No reason given': [410, 240], 'Waiting for work': [120, 120], Faults: [160, 40], 'Waiting for parts': [60, 0], 'Safety stops': [10, 0] });
  assert.equal(L.causes[0].label, 'No reason given'); assert.equal(L.blind, 410); assert.equal(L.arms, 480); assert.deepEqual(L.stops, { n: 2, min: 10 });
  assert.equal(L.causes.reduce((n, c) => n + c.now, 0), L.now); assert.equal(L.causes.reduce((n, c) => n + c.before, 0), L.before);
});

test('time a robot was switched off in a shift is a cause of its own, and named time never passes what was lost', () => {
  const L = lostTime([feed('arm', () => ({ wait: 4, off: 6 }))], week(0), null, () => ({ rows: [{ label: 'Break', kind: 'reason', stops: 0, seconds: 1e6 }] }));
  assert.deepEqual(L.causes.map(c => [c.label, c.now]), [['Switched off', 240], ['Break', 160]]); assert.equal(L.before, null); assert.equal(L.blind, 0);
});

test('a robot connected during the earlier period is counted now but never compared', () => {
  const L = lostTime([feed('arm', () => ({ wait: 6 })), feed('amr', () => ({ wait: 6 }), { id: 'new', from: T0 + 3 * DAY, days: 11 })], week(1), week(0));
  assert.equal(L.now, 480); assert.equal(L.before, 240); assert.equal(L.same, 240); assert.equal(L.byAsset.find(x => x.asset.id === 'new').before, null);
});

test('a day is set beside the same weekday a week earlier and the working day before it', () => {
  const F = [feed('arm')], at = d => T0 + d * DAY + 12 * HOUR, now = T0 + 14 * DAY, tz = 'UTC', o = { now, tz }, d = x => x && [(x.from - T0) / DAY, (x.to - x.from) / HOUR];
  const tue = dayBeside(F, at(8), o); assert.deepEqual([d(tue), d(tue.week), d(tue.prev)], [[8, 24], [1, 24], [7, 24]]); assert.equal(tue.planned, 480);
  // Monday looks back past the weekend to Friday; in the first week there is no week before.
  assert.deepEqual(d(dayBeside(F, at(7), o).prev), [4, 24]); assert.equal(dayBeside(F, at(1), o).week, null); assert.equal(dayBeside(F, at(0), o).prev, null);
  // Today is compared up to the same time of day.
  const part = dayBeside(F, at(8), { now: T0 + 8 * DAY + 11 * HOUR, tz }); assert.deepEqual([d(part), d(part.week), d(part.prev)], [[8, 11], [1, 11], [7, 11]]);
  assert.equal(dayBeside(F, at(12), o).planned, 0); assert.deepEqual(d(dayBeside(F, at(12), o).prev), [11, 24]);
  assert.equal(dayBeside([], at(1), o), null);
});

test('a day stays a day when the clocks change', () => {
  const at = Date.parse('2026-10-26T12:00:00Z') / 1000, F = [feed('arm', () => ({}), { from: Date.parse('2026-10-05T00:00:00Z') / 1000, days: 25 })], hours = F[0].hours.map(h => ({ ...h, planned: 60 })), b = dayBeside([{ ...F[0], hours }], at, { now: at + DAY, tz: 'Europe/Dublin' });
  assert.equal(new Date(b.from * 1000).toISOString(), '2026-10-26T00:00:00.000Z'); assert.equal(new Date(b.week.from * 1000).toISOString(), '2026-10-18T23:00:00.000Z');
});

test('the stretch of a day that lost the most, when one stands out', () => {
  const d = { from: T0 + DAY, to: T0 + 2 * DAY }, at = h => T0 + DAY + h * HOUR;
  assert.deepEqual(worstSpell(feed('arm', (k, h) => ({ wait: h >= 10 && h < 13 ? 60 : 3 })), d), { from: at(10), to: at(13), lost: 180, share: 180 / 195 });
  // Two hours a gap apart are two stretches: the longer one is given if it is most of the loss.
  assert.deepEqual(worstSpell(feed('arm', (k, h) => ({ wait: h === 9 ? 20 : h === 11 || h === 12 ? 45 : 0 })), d), { from: at(11), to: at(13), lost: 90, share: 90 / 110 });
  assert.equal(worstSpell(feed('arm', () => ({ wait: 25 })), d), null);
  assert.equal(worstSpell(feed('arm', () => ({})), d), null);
});

test('a day as people name it: the last one before today, or a date', () => {
  const now = Date.parse('2026-12-23T09:00:00Z') / 1000, on = (q, tz = 'UTC') => { const t = dayNamed(q, now, tz); return t && new Date(t * 1000).toISOString().slice(0, 10); };
  assert.deepEqual(['today', 'yesterday', 'tuesday', 'wednesday', 'thursday', '15-dec', '23-dec', '24-dec', '1-jan'].map(q => on(q)), ['2026-12-23', '2026-12-22', '2026-12-22', '2026-12-16', '2026-12-17', '2026-12-15', '2026-12-23', '2025-12-24', '2026-01-01']);
  assert.equal(on('31-feb'), null); assert.equal(on('someday'), null);
  assert.deepEqual(['why was it down on 15 december', 'on december 15th', 'the 3rd of june', 'on tuesday 15 dec', 'why yesterday', 'output on friday', 'so far today', 'decrease 10%', 'line 3 mark 2', 'this week'].map(dayAsked), ['15-dec', '15-dec', '3-jun', '15-dec', 'yesterday', 'friday', 'today', null, null, null]);
  // Just after midnight in Dublin in summer it is still the day before in UTC.
  assert.equal(new Date(dayNamed('yesterday', Date.parse('2026-07-06T23:30:00Z') / 1000, 'Europe/Dublin') * 1000).toLocaleDateString('en-IE', { timeZone: 'Europe/Dublin', day: 'numeric', month: 'short' }), '6 Jul');
});

test('a question that names a month, or longer', () => {
  for (const [q, want] of [['what caused most of our lost time this month', 'month'], ['how many parts so far this month', 'month'], ['how many parts have we made in the month to date', 'month'], ['what did we make last month', 'lastmonth'],
    ['lost time in the last 30 days', 'thirty'], ['lost time over the past month', 'thirty'], ['how many parts did we make in november', 'nov'], ['parts made in may', 'may'], ['how many parts did we make this year', 'year'], ['lost time last quarter', 'quarter'],
    ['what do the robots save us a month', null], ['will we be done by the end of the month', null], ['how many parts this week', null], ['what happened on 15 december', null], ['may i ask something', null], ['what should i do next month', null]]) assert.equal(longAsked(q), want, q);
});

test('a month runs from its first day where the factory is, with the same days of the month before beside it', () => {
  const at = s => Date.parse(s) / 1000, now = at('2026-12-23T12:00:00Z'), tz = 'Europe/Dublin', m = monthSpan('month', now, tz);
  assert.deepEqual([m.from, m.to, m.before], [at('2026-12-01T00:00:00Z'), now, { from: at('2026-11-01T00:00:00Z'), to: at('2026-11-23T12:00:00Z') }]); assert.equal(m.when, 'so far this month');
  assert.deepEqual([monthSpan('lastmonth', now, tz).from, monthSpan('lastmonth', now, tz).to], [at('2026-11-01T00:00:00Z'), at('2026-12-01T00:00:00Z')]);
  assert.deepEqual([monthSpan('thirty', now, tz).from, monthSpan('thirty', now, tz).before.from], [now - 30 * DAY, now - 60 * DAY]);
  // A month named is the last one there was; summer time and the turn of the year are the factory's own.
  assert.deepEqual([monthSpan('nov', now, tz).from, monthSpan('nov', now, tz).when], [at('2026-11-01T00:00:00Z'), 'in November']); assert.equal(monthSpan('dec', now, tz).when, 'so far this month');
  assert.equal(monthSpan('jun', now, tz).from, at('2026-05-31T23:00:00Z')); assert.equal(monthSpan('dec', at('2027-01-05T12:00:00Z'), tz).from, at('2026-12-01T00:00:00Z')); assert.equal(monthSpan('month', at('2027-01-05T12:00:00Z'), tz).before.from, at('2026-12-01T00:00:00Z'));
  // March has more days than February: its last days have none beside them.
  assert.equal(monthSpan('month', at('2027-03-30T12:00:00Z'), tz).before.to, at('2027-03-01T00:00:00Z')); assert.equal(monthSpan('year', now, tz), null);
});

test('the reasons given at the cell are read for the whole period, not its first week', () => {
  const seen = []; lostTime([feed('arm', () => ({ wait: 6 }))], { from: T0, to: T0 + 14 * DAY }, null, (id, from, to) => { seen.push([from, to]); return null; });
  assert.deepEqual(seen, [[T0, T0 + 14 * DAY]]);
});

test('hours no reading came for are not lost time, and say how many there were', () => {
  const F = feed('arm', () => ({ wait: 6 })), gone = t => t >= T0 + DAY && t < T0 + 2 * DAY;   // all of Tuesday
  F.hours = F.hours.map(h => gone(h.t) ? { ...h, work: 0, units: 0, wait: 0, off: 0, silent: true } : h);
  const L = lostTime([F], week(0), null, () => ({ rows: [] }));
  assert.equal(L.planned, 4 * 480); assert.equal(L.now, 4 * 48); assert.equal(L.unread, 480); assert.deepEqual(L.causes.map(c => c.label), ['No reason given']);
  // The day itself was planned but not read, and it is never the day another is set beside.
  const at = d => T0 + d * DAY + 12 * HOUR, o = { now: T0 + 14 * DAY, tz: 'UTC' }, tue = dayBeside([F], at(1), o), wed = dayBeside([F], at(2), o);
  assert.equal(tue.planned, 480); assert.equal(tue.read, 0); assert.equal((wed.prev.from - T0) / DAY, 0); assert.equal(dayBeside([F], at(8), o).week, null);
  assert.equal(worstSpell(F, { from: T0 + DAY, to: T0 + 2 * DAY }), null);
});
