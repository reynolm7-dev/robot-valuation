import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, demoJobs } from './schedule.mjs';
import { siteSettings } from './shifts.mjs';

const H = 3600, MON = Date.parse('2026-12-07T06:00:00Z') / 1000;   // a Monday, 06:00 UTC
const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });

test('orders fill the planned hours in due-date order at the line rate; started orders first', () => {
  const s = schedule([
    { id: 'b', name: 'B', left: 400, due: MON + 2 * 86400 },
    { id: 'a', name: 'A', left: 200, due: MON + 86400, started: false },
    { id: 'c', name: 'C', left: 100, due: MON + 9 * 86400, started: true },
  ], { now: MON, rate: 100, cfg });
  assert.deepEqual(s.rows.map(r => r.id), ['c', 'a', 'b']);
  assert.equal(s.rows[0].end, MON + H);                     // 100 parts at 100 an hour
  assert.equal(s.rows[1].start, MON + H); assert.equal(s.rows[1].end, MON + 3 * H);
  assert.equal(s.rows[2].end, MON + 7 * H);                 // all on Monday's shift
  assert.ok(s.rows.every(r => !r.late));
  assert.equal(s.extraHours, 0);
});

test('nights and weekends are skipped; a late order says how late and how many extra hours would save it', () => {
  const fri = MON + 4 * 86400 + 6 * H;                      // Friday 12:00: two hours of the shift left
  const s = schedule([{ id: 'x', name: 'X', left: 500, due: fri + 86400 }], { now: fri, rate: 100, cfg });
  const r = s.rows[0];
  assert.equal(r.start, fri);
  assert.equal(r.end, MON + 7 * 86400 + 3 * H);             // 200 on Friday, 300 on Monday from 06:00
  assert.ok(r.late);
  assert.equal(s.extraHours, 3);                            // the three Monday hours after the due date
});

test('no rate, no plan; orders beyond the horizon are marked', () => {
  assert.equal(schedule([{ id: 'x', name: 'X', left: 5, due: null }], { now: MON, rate: 0, cfg }).rows[0].end, null);
  const s = schedule([{ id: 'x', name: 'X', left: 1e6, due: null }], { now: MON, rate: 10, cfg, horizonDays: 2 });
  assert.ok(s.rows[0].beyond);
});

test('demo orders sit around the end of the data, scaled to the line', () => {
  const j = demoJobs(MON, { perDay: 1000 });
  assert.equal(j.length, 5);
  assert.equal(j[0].qty, 5000);
  assert.ok(j.every(x => x.name && x.qty > 0 && /^\d{4}-\d\d-\d\d/.test(x.due)));
});
