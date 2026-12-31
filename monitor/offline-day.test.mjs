import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Agent } from './agent.mjs';

// ICD-4: a reader cut off for 24 hours. The clock is simulated: every minute of the day is stepped through, not waited for.
// The other end keeps one row a file name, as monitor_ingest does (unique site and name, supabase/monitor.sql).
test('ICD-4: after 24 hours cut off every summary arrives once, in order, through a restart and a lost answer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halberd-day-')), t0 = Date.UTC(2027, 0, 12, 0), MIN = 60_000, HOUR = 60 * MIN;
  const rows = [], tries = []; let online = true, loseAnswer = 0;
  const post = async (kind, name) => {
    if (!online) throw new Error('fetch failed');
    tries.push(name);
    if (!rows.includes(name)) rows.push(name);
    if (loseAnswer) { loseAnswer--; throw new Error('timed out'); }   // kept, but the reader never heard so
    return 'ok';
  };
  const start = () => { const a = new Agent({ dir, site: 't', host: 'x' }, { log: () => {} }); a.post = post; a.retryAt = 0; return a; };
  let a = start(); const made = [];
  for (let m = 0; m < 30 * 60; m++) {
    const now = t0 + m * MIN;
    if (m === 2 * 60) online = false;
    if (m === 26 * 60) { online = true; loseAnswer = 3; }
    if (m === 14 * 60 + 20) a = start();                                 // the PC restarts in the middle of it
    if (m % 60 === 0 && m) { a.chunkStart = now - HOUR; a.ingest({ timestamp: (now - HOUR) / 1000, robot_mode: 7, safety_mode: 1, runtime_state: 2, payload: 1,
      actual_q: [0, 0, 0, 0, 0, 0], actual_qd: [0, 0, 0, 0, 0, 0], actual_current: [1, 1, 1, 1, 1, 1], joint_temperatures: [30, 30, 30, 30, 30, 30] }); made.push(a.closeChunk(now)); }
    await a.flush(now);
    if (m === 26 * 60 - 1) { assert.equal(rows.length, 1, 'only what came before the cut'); assert.equal(a.outbox.pending(['summary']).length, 24, 'a day waits on the disk'); }
  }
  assert.equal(made.length, 29); assert.ok(made.every(Boolean));
  assert.deepEqual(rows, made, 'each hour once, oldest first');
  assert.equal(tries.length, made.length + 3, 'three were sent again after a lost answer, and kept once');
  assert.equal(a.outbox.pending().length, 0); assert.equal(fs.readdirSync(path.join(dir, 'rejected')).length, 0);
});
