import test from 'node:test';
import assert from 'node:assert/strict';
import { siteSettings, shiftAt, productionByShift, renderProduction } from './shifts.mjs';

const SHIFTS = { shifts: [{ name: 'Day', from: '06:00', to: '14:00' }, { name: 'Late', from: '14:00', to: '22:00' },
  { name: 'Night', from: '22:00', to: '06:00' }], unattended: ['Night'], targetCycleSeconds: 60, partsPerCycle: 2 };
const T = iso => Date.parse(iso) / 1000;

test('shift settings are checked', () => {
  assert.throws(() => siteSettings({ shifts: [{ name: 'A', from: '06:30', to: '14:00' }] }), /on the hour/);
  assert.throws(() => siteSettings({ shifts: [{ name: 'A', from: '06:00', to: '14:00' }, { name: 'B', from: '13:00', to: '20:00' }] }), /overlap at 13:00/);
  assert.throws(() => siteSettings({ ...SHIFTS, unattended: ['Weekend'] }), /isn't in the shift list/);
  assert.throws(() => siteSettings({ timezone: 'Mars/Olympus' }));
  assert.deepEqual(siteSettings({}).shifts, [{ name: 'All day', from: 0, to: 24 }]);
});

test('hours go to the right shift and day, on Irish time', () => {
  const cfg = siteSettings(SHIFTS);
  assert.deepEqual(shiftAt(T('2027-01-12T02:00:00Z'), cfg), { shift: 2, day: '2027-01-11' });   // night shift started the evening before
  assert.deepEqual(shiftAt(T('2027-01-12T22:00:00Z'), cfg), { shift: 2, day: '2027-01-12' });
  assert.deepEqual(shiftAt(T('2027-07-01T05:00:00Z'), cfg), { shift: 0, day: '2027-07-01' });   // 06:00 in Dublin, summer time
  assert.equal(shiftAt(T('2027-01-12T05:00:00Z'), siteSettings({ shifts: [{ name: 'Day', from: '06:00', to: '14:00' }] })), null);
});

// One hour's summary in upload form: `share` of the hour producing, cycles of `seconds` each.
const hour = (iso, share, seconds, stops = 0) => {
  const from = T(iso), n = Math.floor(3600 * share / seconds);
  return { periodFrom: iso, summary: { v: 1, from, to: from + 3600, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: share,
    stops: Array.from({ length: stops }, (_, k) => ({ at: from + k, kind: 'Protective stop' })), programStops: [],
    maxTemperature: [30, 30, 30, 30, 30, 30], payloadKg: 1,
    cycles: Array.from({ length: n }, (_, k) => [from + k * seconds, seconds, 0.5, 3.5, 2.4, 0.4, 0.02, 0.03]) } };
};

test('production by shift: hours, share producing, parts, speed, unattended and best and worst shifts', () => {
  const cfg = siteSettings(SHIFTS);
  const hours = [];
  // Tuesday 12 Jan 2027 06:00 to Wednesday 06:00 (Irish time is UTC in winter).
  for (let h = 6; h < 30; h++) {
    const iso = new Date(T('2027-01-12T00:00:00Z') * 1000 + h * 3600_000).toISOString();
    if (h < 14) hours.push(hour(iso, 1, 60));                    // Day: producing all 8 hours, on target
    else if (h < 22) hours.push(hour(iso, 0.75, 75, 1));         // Late: 6 of 8 hours, slower, a stop an hour
    else if (h < 26) hours.push(hour(iso, 0.5, 60));             // Night: half of the first 4 hours, then off (no data)
  }
  const p = productionByShift(hours, T('2027-01-12T06:00:00Z'), T('2027-01-13T06:00:00Z'), cfg);
  assert.equal(p.total.hours, 24);
  assert.equal(p.total.producingHours, 8 + 6 + 2);
  const [day, late, night] = p.shifts;
  assert.equal(day.cycles, 480); assert.equal(day.parts, 960); assert.equal(day.speed, 1); assert.equal(day.producingShare, 1);
  assert.equal(late.cycleSeconds, 75); assert.equal(late.safetyStops, 8); assert.equal(+late.speed.toFixed(2), 0.8);
  assert.equal(night.hours, 8); assert.equal(night.producingShare, 0.25);   // hours with no data count as not producing
  assert.equal(p.unattended.producingHours, 2);
  assert.deepEqual([p.best.shift, p.worst.shift], [0, 2]);
  assert.ok(p.instances.every(i => i.day === '2027-01-12'));

  const html = renderProduction(p, cfg);
  assert.match(html, /producing for <b>16\.0 of the 24 hours<\/b>/);
  assert.match(html, /unattended shifts it produced for 2\.0 of 8 hours \(25%\)/);
  assert.match(html, /Night \(unattended\), 22:00 to 06:00/);
  assert.match(html, /Speed against 60 s target/);
  assert.match(html, /Parts are estimated at 2 a cycle/);
});
