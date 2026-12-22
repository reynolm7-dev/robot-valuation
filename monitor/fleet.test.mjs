import test from 'node:test';
import assert from 'node:assert/strict';
import { MIXED_FLEET, fleetHours, fleetStats, fleetFindings, fleetDays, fleetNow, runtimeOf } from './fleet.mjs';

const end = Date.parse('2026-12-11T22:00:00Z') / 1000, start = end - 6 * 7 * 86400;
const local = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Dublin', hourCycle: 'h23', weekday: 'short', hour: '2-digit' });
const at = t => { const p = Object.fromEntries(local.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value])); return { wd: p.weekday, h: +p.hour }; };
const { hours, tasks } = fleetHours(MIXED_FLEET, { start, end, at });
const of = id => hours.filter(x => x.id === id);
const R = id => MIXED_FLEET.find(r => r.id === id);
const level = (id, check) => fleetFindings(R(id), of(id)).findings.find(f => f.check === check)?.level;

test('fleetHours is deterministic and every hour adds up to 60 minutes', () => {
  assert.deepEqual(fleetHours(MIXED_FLEET, { start, end, at }).hours.slice(0, 5), hours.slice(0, 5));
  for (const x of hours) assert.equal(x.work + x.idle + x.charge + x.fault + x.maint, 60, `${x.id} ${x.from}`);
  assert.ok(tasks.length > 1000 && tasks.every(t => t.at >= end - 3 * 86400 - 3600));
});

test('the demo stories are found: hot knee, weak battery and failed docking, service due', () => {
  assert.equal(level('H-014', 'Joint temperature'), 'act');
  assert.equal(level('AMR-008', 'Battery health'), 'act');
  assert.equal(level('AMR-008', 'Failed tasks'), 'act');
  assert.equal(level('AMR-005', 'Service'), 'watch');
  for (const id of ['H-011', 'H-012', 'AMR-003']) assert.equal(fleetFindings(R(id), of(id)).level, 'ok', id);
});

test('Assembly 2 waits for parts when AMR-008 fails to dock, so its humanoids work less than Assembly 1', () => {
  const lastDays = { from: end - 2 * 86400 };
  const u = id => fleetStats(of(id), lastDays).utilisation;
  assert.ok(u('H-014') < u('H-011') - 0.05);
  assert.ok(u('H-021') < u('H-012'), 'H-021 is idle for part of the late shift');
});

test('fleetStats and runtimeOf', () => {
  const s = fleetStats(of('AMR-003'));
  assert.ok(s.availability > 0.97 && s.availability < 1);
  assert.ok(s.success > 0.98 && s.perHour > 10);
  assert.ok(runtimeOf(of('AMR-003')) > 8);
  assert.equal(fleetNow(R('H-011'), []).status, 'Offline');
  assert.ok(['Working', 'Charging', 'Idle', 'Fault'].includes(fleetNow(R('H-011'), of('H-011')).status));
});

test('the stories hold when the data ends on a weekend', () => {
  const sun = Date.parse('2026-12-13T15:00:00Z') / 1000;
  const f = fleetHours(MIXED_FLEET, { start: sun - 6 * 7 * 86400, end: sun, at });
  const of2 = id => f.hours.filter(x => x.id === id);
  assert.equal(fleetFindings(R('H-014'), of2('H-014')).findings.find(x => x.check === 'Joint temperature').level, 'act');
  assert.equal(fleetFindings(R('AMR-008'), of2('AMR-008')).findings.find(x => x.check === 'Failed tasks').level, 'act');
  assert.ok(f.tasks.length > 1000);
});

test('day by day, a robot\'s last day reads the same as its checks now, from the fifth day on', () => {
  for (const r of MIXED_FLEET) {
    const h = of(r.id), days = fleetDays(r, h);
    if (!h.length) { assert.deepEqual(days, []); continue; }
    assert.ok(days[0].at >= h[0].from + 3 * 86400, r.id);
    assert.ok(days.at(-1).at <= h.at(-1).from, `${r.id}: no day after the data ends`);
    assert.deepEqual(days.at(-1).findings, fleetFindings(r, h).findings, r.id);
  }
});
