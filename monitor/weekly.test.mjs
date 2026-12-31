import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Agent } from './agent.mjs';
import { execFileSync } from 'node:child_process';
import { buildWeekly, buildReports } from './weekly.mjs';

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

// Days of summaries for one robot, as its monitor writes them.
function days(dir, serial, from, to, amps = 1) {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'assay-agent-')), a = new Agent({ dir: own, site: 't', host: 'x' }, { log: () => {} });
  const t0 = Date.UTC(2027, 0, 4) / 1000, box = path.join(own, 'outbox');
  for (let d = from; d < to; d++) for (let h = 8; h < 10; h++) {
    const start = t0 + d * 86400 + h * 3600;
    a.chunkStart = start * 1000;
    for (const s of cycles(4, start, amps)) a.ingest(s);
    a.closeChunk((start + 3600) * 1000);
    a.last = null; a.state = {}; a.prev = null;
  }
  for (const n of fs.readdirSync(box).filter(x => x.startsWith('summary-'))) {
    const b = JSON.parse(fs.readFileSync(path.join(box, n), 'utf8'));
    b.robot = { ...b.robot, model: 'UR5e', serial };
    fs.writeFileSync(path.join(dir, n.replace('summary-', `summary-${serial}-`)), JSON.stringify(b));
  }
}
const link = (name, from, to) => ({ source: 'controller', name, from, to, wrong: false });

test('one report a robot, each from its own hours only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assay-two-'));
  days(dir, 'A1', 0, 8); days(dir, 'B2', 0, 8, 3);
  const { reports, waiting } = buildReports(dir);
  assert.deepEqual(reports.map(r => r.serial), ['A1', 'B2']);
  assert.equal(waiting, 0);
  for (const r of reports) { assert.match(r.html, new RegExp(`UR5e, serial ${r.serial}\\.`)); assert.doesNotMatch(r.html, /Act now/, `${r.serial} is steady, the two only differ`); }
  assert.throws(() => buildWeekly(dir), /2 robots/);
});

test('a robot with a new controller keeps one report, under its name, and unlinked hours are said, not dropped in silence', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assay-swap-')), swap = Date.UTC(2027, 0, 9) / 1000;
  days(dir, 'A1', 0, 5); days(dir, 'N9', 5, 9); days(dir, 'X7', 7, 8);
  fs.writeFileSync(path.join(dir, 'register.json'), JSON.stringify({ machines: [{ id: 'HM-1', name: 'Cell 1 <b>', alias: 'A1', links: [link('A1', null, swap), link('N9', swap, null)] }], robots: {} }));
  const { reports, waiting } = buildReports(dir);
  assert.equal(reports.length, 1);
  assert.match(reports[0].html, /Cell 1 &lt;b&gt;, UR5e, serial A1, now on controller N9\./);
  assert.match(reports[0].html, /<meta name="halberd-robot" content="A1">/);
  assert.match(reports[0].html, /Baseline: 2027-01-04 to 2027-01-07/, 'the baseline is from the first controller');
  assert.equal(waiting, 2);
  // The name the site gave it wins over the register's.
  fs.writeFileSync(path.join(dir, 'register.json'), JSON.stringify({ machines: [{ id: 'HM-1', name: 'Cell 1', alias: 'A1', links: [link('A1', null, swap), link('N9', swap, null)] }], robots: { A1: { name: 'Press tending' } } }));
  assert.match(buildReports(dir).reports[0].html, /Press tending, UR5e, serial A1/);
  const said = execFileSync(process.execPath, [new URL('./weekly.mjs', import.meta.url).pathname, dir], { encoding: 'utf8' });
  assert.match(said, /weekly-latest\.html/); assert.match(said, /2 hourly summaries .* not in any report/);
});
