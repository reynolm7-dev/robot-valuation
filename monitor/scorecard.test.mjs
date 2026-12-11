import test from 'node:test';
import assert from 'node:assert/strict';
import { tally, headline, change, signedOff, HEADLINE } from './scorecard.mjs';
import { siteSettings } from './shifts.mjs';

const T0 = Date.parse('2026-12-07T00:00:00Z') / 1000, H = 3600;
// A robot that runs 45 of 60 minutes each hour from 06:00 to 14:00 UTC, 30 cycles of 60 s an hour (some slower).
const robot = (serial, hours = 8) => ({ serial, hours: Array.from({ length: hours }, (_, i) => ({ periodFrom: new Date((T0 + (6 + i) * H) * 1000).toISOString(),
  summary: { poweredMinutes: 60, productiveShare: 0.75, cycles: Array.from({ length: 30 }, (_, k) => ({ seconds: k < 24 ? 60 : 90 })) } })) });

test('the five numbers follow their definitions', () => {
  const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00' }] });
  const x = tally([robot('1')], { from: T0, to: T0 + 86400, cfg, partsPerCycle: 2 });
  assert.equal(x.plannedHours, 8); assert.equal(x.clockHours, 24); assert.equal(x.runningHours, 6); assert.equal(x.parts, 480);
  const h = headline(x, { eurPerPart: 1.5, quality: { good: 470, scrap: 10 } });
  assert.equal(h.uptime, 0.75);                          // 6 running hours of 8 planned
  assert.equal(h.utilisation, 0.25);                     // 6 of 24 clock hours
  assert.equal(h.performance, 240 * 60 / (6 * 3600));    // 240 cycles at the 60 s ideal, over 6 hours running
  assert.ok(Math.abs(h.oee - 0.75 * (2 / 3) * (470 / 480)) < 1e-9);
  assert.equal(h.lostHours, 2); assert.equal(h.lostParts, 160); assert.equal(h.downtimeCost, 240);
  // No value of a part, no euro; no sign-offs, OEE without quality and says so.
  const bare = headline(x);
  assert.equal(bare.downtimeCost, null); assert.equal(bare.oeeWithQuality, false); assert.ok(Math.abs(bare.oee - 0.5) < 1e-9);
  // A target cycle from Settings is the ideal.
  const t45 = headline(tally([robot('1')], { from: T0, to: T0 + 86400, cfg: { ...cfg, target: 45 } }));
  assert.equal(t45.performance, 240 * 45 / (6 * 3600));
});

test('with no shifts set every hour is planned; robots add up', () => {
  const cfg = siteSettings({ timezone: 'UTC' });
  const x = tally([robot('1'), robot('2', 4)], { from: T0, to: T0 + 86400, cfg });
  assert.equal(x.plannedHours, 48); assert.equal(x.runningHours, 9); assert.equal(x.robotsWithData, 2);
  assert.equal(headline(x).uptime, 9 / 48);
  assert.equal(headline(tally([], { from: T0, to: T0 + 86400, cfg })).uptime, null);
});

test('changes and sign-offs', () => {
  assert.deepEqual(change({ uptime: 0.8 }, { uptime: 0.75 }, 'uptime').points.toFixed(1), '5.0');
  assert.equal(change({ output: 110 }, { output: 100 }, 'output').share.toFixed(2), '0.10');
  assert.equal(change({ output: 1 }, { output: null }, 'output'), null);
  assert.deepEqual(signedOff([{ at: T0 + 10, good: 5, scrap: 1 }, { at: T0 - 10, good: 9, scrap: 9 }], T0, T0 + 86400), { good: 5, scrap: 1, shifts: 1 });
  for (const m of Object.values(HEADLINE)) assert.ok(m.how.length > 40);
});
