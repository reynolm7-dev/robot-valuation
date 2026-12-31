import test from 'node:test';
import assert from 'node:assert/strict';
import { freshOf, lastHeard, siteFresh, freshSays } from './freshness.mjs';
import { siteSettings } from './shifts.mjs';

const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '08:00', to: '17:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
const all = siteSettings({ timezone: 'UTC' });   // no shifts typed in: every hour is planned
const at = s => Date.parse(`${s}:00Z`) / 1000;   // 14 Dec 2026 is a Monday
const f = (last, now, more = {}) => freshOf({ last: last && at(last), now: at(now), cfg, ...more });

test('live up to two hours, and the time is always said', () => {
  assert.deepEqual([f('2026-12-15T12:00', '2026-12-15T12:14').state, f('2026-12-15T12:00', '2026-12-15T12:14').text], ['live', 'Live, 14 min ago']);
  assert.equal(f('2026-12-15T12:00', '2026-12-15T14:00').text, 'Live, 2 hours ago');
  assert.equal(f('2026-12-15T12:00', '2026-12-15T12:00').text, 'Live, just now');
});
test('delayed after two planned hours, with the day when it was not today', () => {
  assert.equal(f('2026-12-15T09:00', '2026-12-15T12:00').text, 'Delayed, last reading 09:00');
  assert.equal(f('2026-12-14T14:00', '2026-12-15T09:00').text, 'Delayed, last reading Mon 14:00');   // 3 hours on Monday, 1 on Tuesday
});
test('disconnected past 24 hours when planned hours were missed', () => {
  assert.equal(f('2026-12-15T14:00', '2026-12-16T20:00').text, 'Disconnected since Tue 14:00');
  assert.equal(f('2026-11-03T14:00', '2026-12-16T12:00').text, 'Disconnected since 3 Nov, 14:00');
  assert.equal(freshOf({ last: at('2026-12-15T12:00'), now: at('2026-12-16T18:00'), cfg: all }).state, 'disconnected');
});
test('a closed site is not a fault, at night, at the weekend and as it opens', () => {
  assert.equal(f('2026-12-18T17:00', '2026-12-19T11:00').text, 'Site closed, last reading Fri 17:00');
  assert.equal(f('2026-12-18T17:00', '2026-12-20T23:00').state, 'closed');
  assert.equal(f('2026-12-18T17:00', '2026-12-21T09:30').text, 'Site just opened, last reading Fri 17:00');
  assert.equal(f('2026-12-18T17:00', '2026-12-21T12:00').state, 'disconnected');
  assert.equal(f('2026-12-18T10:00', '2026-12-19T11:00').state, 'disconnected');   // it stopped sending in the middle of Friday's shift
});
test('the reader says it cannot reach the machine: disconnected in planned hours only', () => {
  assert.equal(f('2026-12-15T11:00', '2026-12-15T12:30', { emptyAt: at('2026-12-15T12:00') }).text, 'Disconnected since 11:00');
  assert.equal(f('2026-12-18T17:00', '2026-12-19T11:00', { emptyAt: at('2026-12-19T10:00') }).state, 'closed');
  assert.equal(f('2026-12-15T12:00', '2026-12-15T12:30', { emptyAt: at('2026-12-15T11:00') }).state, 'live');
});
test('nothing ever arrived, or a clock that is wrong, is not known', () => {
  assert.deepEqual([f(null, '2026-12-15T12:00').state, f(null, '2026-12-15T12:00').text], ['unknown', 'No reading yet']);
  assert.equal(f('2026-12-15T15:00', '2026-12-15T12:00').state, 'unknown');
  assert.match(f('2026-12-15T15:00', '2026-12-15T12:00').text, /clock is wrong/);
  assert.equal(f('2026-12-15T12:20', '2026-12-15T12:00').state, 'live');
});
test('demo data is simulated, and a past period is historical', () => {
  assert.equal(f('2026-12-15T09:00', '2026-12-15T09:00', { demo: true }).text, 'Simulated, up to 09:00');
  assert.equal(f('2026-12-15T09:00', '2026-12-15T09:00', { period: 'Week of 7 December' }).text, 'Week of 7 December');
});
test('which figures can be judged', () => {
  assert.deepEqual(['delayed', 'disconnected', 'unknown'].map(s => ({ delayed: f('2026-12-15T09:00', '2026-12-15T12:00'), disconnected: f('2026-12-15T14:00', '2026-12-16T20:00'), unknown: f(null, '2026-12-15T12:00') }[s].old)), [true, true, true]);
  assert.equal(f('2026-12-18T17:00', '2026-12-19T11:00').old, false);
});
test('the last reading is the newest hour with a summary, and an empty file says when nothing was read', () => {
  const h = (a, summary) => ({ periodFrom: `2026-12-15T${a}:00:00Z`, periodTo: `2026-12-15T${String(+a + 1).padStart(2, '0')}:00:00Z`, summary });
  assert.deepEqual(lastHeard([h('08', {}), h('09', { x: 1 }), h('10', null)]), { last: at('2026-12-15T10:00'), emptyAt: at('2026-12-15T11:00') });
  assert.deepEqual(lastHeard([]), { last: null, emptyAt: null });
});

const row = (name, last, now, more) => ({ name, fresh: f(last, now, more) });
test('a site is as fresh as its newest reading, and one that fell silent is named', () => {
  const now = '2026-12-16T15:00', live = row('Cell 1', '2026-12-16T14:30', now), gone = row('Cell 2', '2026-12-15T09:00', now), late = row('Cell 3', '2026-12-16T11:00', now);
  assert.equal(siteFresh([live]).text, 'Live, 30 min ago');
  assert.equal(siteFresh([live, row('Cell 4', '2026-12-16T14:00', now)]).text, 'Live, 30 min ago');
  assert.deepEqual([siteFresh([live, gone]).text, siteFresh([live, gone]).old], ['Live, 30 min ago, but Cell 2 is disconnected since Tue 09:00', false]);
  assert.equal(siteFresh([live, gone, late]).text, 'Live, 30 min ago, but 2 of 3 are not sending');
  assert.deepEqual([siteFresh([late, gone]).text, siteFresh([late, gone]).old], ['Delayed, last reading 11:00', true]);
  assert.deepEqual([siteFresh([]).text, siteFresh([]).old], ['No reading yet', true]);
  assert.equal(siteFresh([row('Cell 1', null, now), gone]).text, 'Disconnected since Tue 09:00');
});
test('what a machine is doing is said only when a reading says it', () => {
  assert.equal(freshSays('Cell 3', f('2026-12-15T12:00', '2026-12-15T12:14')), '');
  assert.equal(freshSays('Cell 3', f('2026-12-15T09:00', '2026-12-15T12:00')), 'Cell 3 has sent nothing since 09:00, so what it is doing now is not known.');
  assert.equal(freshSays('Cell 3', f('2026-12-18T17:00', '2026-12-19T11:00')), 'The site is closed. The last reading from Cell 3 was Fri 17:00.');
  assert.equal(freshSays('Cell 3', f(null, '2026-12-19T11:00')), 'Cell 3 has sent no reading yet, so what it is doing is not known.');
  assert.equal(freshSays('Cell 3', f('2026-12-15T15:00', '2026-12-15T12:00')), 'The clock on Cell 3 is wrong, so what it is doing now is not known.');
});

// ---- One rule in the places that judge age ---------------------------------------------------------------------------
import { connections, filterConnections } from './connections.mjs';
import { received, attention } from './readers.mjs';
import { robotState } from './scorecard.mjs';
import { shiftsFor } from './shifts.mjs';
const H = 3600, NOW = at('2026-12-16T15:00');
const files = (serial, lastEnd, n = 40) => Array.from({ length: n }, (_, k) => { const to = at(lastEnd) - k * H; return { robot: { serial, model: 'UR10e' }, periodFrom: new Date((to - H) * 1000).toISOString(), periodTo: new Date(to * 1000).toISOString(), summary: { poweredMinutes: 60, productiveShare: 0.9 } }; }).reverse();
const hoursOf = hs => freshOf({ ...lastHeard(hs), now: NOW, cfg: shiftsFor(hs, cfg) });
const rule = { hours: hoursOf, at: last => freshOf({ last, now: NOW, cfg }), site: siteFresh };
test('Connections, Readers and the scorecard agree about the same silence', () => {
  for (const [last, state, feed, check, silent, data] of [['2026-12-16T15:00', 'live', 'Live', undefined, false, 'live'], ['2026-12-16T12:00', 'delayed', 'Delayed', 'stale', false, 'stale'], ['2026-12-15T09:00', 'disconnected', 'Disconnected', 'missing', true, 'missing']]) {
    const hs = files('A', last), c = connections({ data: { hours: hs, settings: {} }, now: NOW, fresh: rule }), ur = c.list.find(x => x.id === 'ur-rtde');
    assert.deepEqual([ur.state, ur.fresh.state, ur.quality[0].issues[0]?.check], [feed, state, check]);
    assert.equal(filterConnections(c.list, 'attention').length, state === 'live' ? 0 : 1);
    const r = received({ robots: [{ serial: 'A', name: 'Cell 1', hours: hs }], cfg, now: NOW, fresh: hoursOf });
    assert.deepEqual([r.robots[0].silent, r.robots[0].fresh.state], [silent, state]);
    if (silent) assert.equal(attention({ received: r, now: NOW })[0].fact, 'Disconnected since Tue 09:00');
    const s = robotState({ hours: hs }, NOW, hoursOf(hs)); assert.equal(s.data, data);
    if (state !== 'live') assert.equal(s.label, hoursOf(hs).word);
  }
});
test('a machine feed and a gateway keep to the same rule, and a demo stays simulated', () => {
  const gw = t => ({ connectors: [{ kind: 'opcua', lastAt: at(t) }] }), of = (data, id) => connections({ data: { settings: {}, ...data }, now: NOW, fresh: rule }).list.find(x => x.id === id);
  assert.equal(of({ gateway: gw('2026-12-15T09:00') }, 'opcua').state, 'Disconnected'); assert.equal(of({ gateway: gw('2026-12-16T14:30') }, 'opcua').state, 'Live');
  assert.equal(of({ demo: true, hours: files('A', '2026-12-15T09:00') }, 'ur-rtde').state, 'Simulated');
});
