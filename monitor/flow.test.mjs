import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { demoParts, DEMO_ITEMS } from './demo-parts.mjs';

test('every demo order has a part by its name, routed over stations the factory has', () => {
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const data = demoSite({ factory, now: Date.parse('2026-12-24T10:00:00Z') / 1000 }), parts = demoParts(data);
    const stations = new Set([...data.hours.map(h => h.robot.serial), ...data.machines.map(m => m.machine.id)]);
    for (const job of data.settings.jobs) {
      const p = parts.find(x => x.name === job.name);
      assert.ok(p, `${factory}: ${job.name}`);
      assert.ok(p.route.some(s => s.station === job.robot), `${factory}: ${job.name} passes the robot that counts it`);
      for (const s of p.route) { assert.ok(stations.has(s.station), `${factory}: ${s.station}`); assert.ok(s.minutes > 0); for (const a of s.also || []) assert.ok(stations.has(a)); }
      for (const m of p.material) assert.ok(DEMO_ITEMS[m.item], m.item);
    }
  }
});
