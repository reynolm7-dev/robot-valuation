import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { armSlots, fleetSlots, machineSlots, daysOf, dayOf, armParts, humanoidParts, amrParts, machineParts, armEvents, fleetEvents, machineEvents, eventsIn, firstPart } from './workspace.mjs';

const d = demoSite({ factory: 'mixed', now: Date.UTC(2026, 11, 18, 22) / 1000 });
const dayStart = t => Math.floor(t / 86400) * 86400;
const bySerial = new Map(); for (const h of d.hours) { const s = h.robot.serial; if (!bySerial.has(s)) bySerial.set(s, []); bySerial.get(s).push(h); }
const arm = [...bySerial.values()][0];

test('every hour of every kind adds up to 60 minutes', () => {
  const sum = s => Object.values(s.segs).reduce((n, v) => n + (v || 0), 0);
  for (const s of armSlots(arm)) assert.ok(Math.abs(sum(s) - 60) < 0.01);
  for (const s of fleetSlots(d.fleet.hours.filter(h => h.id === 'H-014'))) assert.ok(Math.abs(sum(s) - 60) < 0.01);
  const m = d.machines.filter(h => h.machine.id === 'x-lathe');
  for (const s of machineSlots(m)) assert.ok(Math.abs(sum(s) - 60) < 0.6);
});

test('days come newest first and a day totals its slots', () => {
  const slots = armSlots(arm), days = daysOf(slots, dayStart);
  assert.ok(days.length > 20 && days[0] > days[1]);
  const D = dayOf(slots, days[0]);
  assert.ok(D.slots.length > 0 && D.on > 0 && D.workShare > 0 && D.workShare <= 1);
});

test('arm joints have a current reading, a normal and limits 15% and 30% above it', () => {
  const ps = armParts(arm);
  assert.equal(ps.length, 6);
  for (const p of ps) { assert.ok(p.normal > 0); assert.ok(Math.abs(p.watch - p.normal * 1.15) < 1e-9 && Math.abs(p.act - p.normal * 1.3) < 1e-9); assert.ok(p.temp != null); }
});

test('the hot knee on H-014 is the part shown first, past its 70 °C limit', () => {
  const ps = humanoidParts(d.fleet.hours.filter(h => h.id === 'H-014'));
  const p = firstPart(ps);
  assert.equal(p.name, 'Left knee'); assert.equal(p.level, 'act'); assert.equal(p.act, 70);
  assert.ok(ps.some(x => x.key === 'bat' && x.dir === 'down'));
});

test('AMR-008 docking failures show on its charging contacts', () => {
  const ps = amrParts(d.fleet.hours.filter(h => h.id === 'AMR-008'));
  const dock = ps.find(p => p.key === 'dock');
  assert.notEqual(dock.level, 'ok');
});

test('the lathe spindle load drifts up against its normal', () => {
  const lathe = d.machines.filter(h => h.machine.id === 'x-lathe');
  const [p] = machineParts(lathe[0], lathe);
  assert.equal(p.dir, 'up'); assert.ok(p.normal > 0 && p.watch > p.normal);
});

test('events are sorted and fall in their day', () => {
  const fe = fleetEvents(d.fleet.hours.filter(h => h.id === 'AMR-008'), d.fleet.tasks.filter(t => t.id === 'AMR-008'));
  assert.ok(fe.some(e => e.kind === 'fail'));
  for (let i = 1; i < fe.length; i++) assert.ok(fe[i].at >= fe[i - 1].at);
  const me = machineEvents(d.machines.filter(h => h.machine.id === 'x-lathe'));
  const day = dayStart(me.at(-1).at);
  assert.ok(eventsIn(me, day).every(e => e.at >= day && e.at < day + 86400));
  assert.ok(Array.isArray(armEvents(arm)));
});
