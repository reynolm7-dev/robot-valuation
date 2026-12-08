import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Agent } from './agent.mjs';
import { buildWeekly } from './weekly.mjs';

const HOME = [0, -1.57, 1.57, -1.57, -1.57, 0], AWAY = [0.6, -1.2, 1.6, -1.97, -1.57, 0.6];
function* cycles(n, t0, amps) {
  let t = t0;
  const s = (q, moving) => ({ timestamp: +(t += 0.1).toFixed(1), robot_mode: 7, safety_mode: 1, runtime_state: 2, payload: 1,
    actual_q: q, actual_qd: q.map(() => moving ? 0.5 : 0), actual_current: [0.5, 3.5, 2.4, 0.4, 0.02, 0.03].map(a => moving ? a * amps : a * 0.6),
    joint_temperatures: [30, 30, 30, 30, 30, 30] });
  for (let c = 0; c < n; c++) {
    for (let k = 0; k < 5; k++) yield s(HOME, false);
    for (let k = 0; k < 20; k++) yield s(HOME.map((v, j) => v + (AWAY[j] - v) * k / 20), true);
    for (let k = 0; k < 5; k++) yield s(AWAY, false);
    for (let k = 0; k < 20; k++) yield s(AWAY.map((v, j) => v + (HOME[j] - v) * k / 20), true);
  }
}

test('weekly report from hourly summaries flags a rise after the baseline', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assay-weekly-'));
  const a = new Agent({ dir, site: 't', host: 'x' }, { log: () => {} });
  const t0 = Date.UTC(2027, 0, 4) / 1000;
  // 10 days, 4 hours a day with a few cycles each. From day 6 the shoulder works 40% harder.
  for (let d = 0; d < 10; d++) for (let h = 8; h < 12; h++) {
    const start = t0 + d * 86400 + h * 3600;
    a.chunkStart = start * 1000;
    for (const s of cycles(4, start, d >= 5 ? 1.4 : 1)) a.ingest(s);
    a.closeChunk((start + 3600) * 1000);
    a.last = null; a.state = {}; a.prev = null;
  }
  fs.writeFileSync(path.join(dir, 'outbox', 'site.json'), JSON.stringify({ shifts: [{ name: 'Day', from: '08:00', to: '16:00' },
    { name: 'Night', from: '16:00', to: '08:00' }], unattended: ['Night'] }));
  const html = buildWeekly(path.join(dir, 'outbox'), { baselineDays: 3 });
  assert.match(html, /Weekly robot health report/);
  assert.match(html, /Production by shift/);
  assert.match(html, /Night \(unattended\), 16:00 to 08:00/);
  assert.match(html, /In unattended shifts it produced for 0\.0 of/);
  assert.match(html, /Shoulder joint current/);
  assert.match(html, /Act now/);
  assert.match(html, /Baseline: 2027-01-04 to 2027-01-07/);
});
