import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Agent } from './agent.mjs';
import { supabasePoster } from './outbox.mjs';
import { fromWire, mergeSummaries, summarise } from './rules.mjs';
import { signalEpisodes, CLOSES } from './episodes.mjs';

const HOME = [0, -1.57, 1.57, -1.57, -1.57, 0], AWAY = [0.6, -1.2, 1.6, -1.97, -1.57, 0.6];
// Same fake 10 Hz robot as rules.test.mjs, with wall-clock timestamps.
export function* robot({ cycles, t0 = 1_800_000_000, stopAt = -1, amps = 1 }) {
  let t = t0, i = 0;
  const s = (q, moving) => ({ timestamp: +(t += 0.1).toFixed(1), robot_mode: 7, safety_mode: i++ === stopAt ? 3 : 1, runtime_state: 2,
    payload: 1, actual_q: q, actual_qd: q.map(() => moving ? 0.5 : 0), actual_current: [0.5, 3.5, 2.4, 0.4, 0.02, 0.03].map(a => moving ? a * amps : a * 0.6),
    joint_temperatures: [30, 30, 30, 30, 30, 30], speed_scaling: 1 });
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < 5; k++) yield s(HOME, false);
    for (let k = 0; k < 20; k++) yield s(HOME.map((v, j) => v + (AWAY[j] - v) * k / 20), true);
    for (let k = 0; k < 5; k++) yield s(AWAY, false);
    for (let k = 0; k < 20; k++) yield s(AWAY.map((v, j) => v + (HOME[j] - v) * k / 20), true);
  }
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'assay-agent-'));

test('hourly summaries from the agent add up to the whole run', async () => {
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x' }, { log: () => {} });
  const all = [...robot({ cycles: 30 })];
  all.forEach((s, i) => { a.ingest(s); if (i === 400 || i === 977) a.closeChunk(s.timestamp * 1000 + 50); });
  a.closeChunk(all.at(-1).timestamp * 1000 + 50);
  const files = a.outbox.pending().filter(n => n.startsWith('summary-'));
  assert.equal(files.length, 3);
  const parts = files.map(n => fromWire(JSON.parse(fs.readFileSync(path.join(dir, 'outbox', n))).summary));
  assert.equal(mergeSummaries(parts).cycles.length, summarise(all).cycles.length);
  await new Promise(r => setTimeout(r, 100));   // raw files are written asynchronously
  assert.equal(fs.readdirSync(path.join(dir, 'raw')).length, 3);
});

test('two robots sharing one site token write different summary names for the same hour', () => {
  const names = ['192.168.0.10', '192.168.0.11'].map((host, k) => {
    const a = new Agent({ dir: tmp(), site: 't', host }, { log: () => {} });
    if (k === 1) a.robot = { serial: '20245300511' };
    const all = [...robot({ cycles: 5 })];
    all.forEach(s => a.ingest(s));
    a.closeChunk(all.at(-1).timestamp * 1000 + 50);
    return a.outbox.pending().filter(n => n.startsWith('summary-'));
  });
  assert.equal(names[0].length, 1);
  assert.match(names[0][0], /^summary-\d{8}T\d{6}Z-192-168-0-10\.json$/);
  assert.match(names[1][0], /-20245300511\.json$/);
  assert.notEqual(names[0][0], names[1][0]);
});

test('a protective stop gets a window of data from before and after', () => {
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x', eventSeconds: 10 }, { log: () => {} });
  for (const s of robot({ cycles: 10, stopAt: 200 })) a.ingest(s);
  const [ev] = a.outbox.pending().filter(n => n.startsWith('event-'));
  assert.match(ev, /protective-stop/);
  const body = JSON.parse(fs.readFileSync(path.join(dir, 'outbox', ev)));
  assert.equal(body.kind, 'Protective stop');
  assert.ok(body.samples[0].timestamp < body.at && body.samples.at(-1).timestamp >= body.at + 9.5);
  assert.ok(body.samples.length >= 95 && body.samples.length <= 105);   // 20 s at 5 a second
});

// A stand-in for Supabase's RPC endpoint that fails the first request, like a network outage.
function stubServer() {
  const got = new Map(); let calls = 0;
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', d => b += d); req.on('end', () => {
      calls++;
      if (calls === 1) { res.writeHead(503); return res.end('down'); }
      const j = JSON.parse(b);
      if (req.url !== '/rest/v1/rpc/monitor_ingest' || req.headers.apikey !== 'anon' || j.p_token !== 'tok') { res.writeHead(401); return res.end(); }
      if (JSON.stringify(j.p_body).length > 600000) { res.writeHead(400); return res.end('{"message":"upload too large"}'); }
      const dup = got.has(j.p_name); got.set(j.p_name, j);
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(dup ? 'duplicate' : 'stored'));
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, got, url: `http://127.0.0.1:${srv.address().port}` })));
}

test('uploads wait in the outbox through an outage, then all arrive once', async () => {
  const { srv, got, url } = await stubServer();
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x' }, { log: () => {}, post: supabasePoster({ ingestUrl: url, anonKey: 'anon', siteToken: 'tok' }) });
  for (const s of robot({ cycles: 5 })) a.ingest(s);
  a.closeChunk();
  assert.equal(await a.flush(1000), 0);           // server down
  assert.equal(a.outbox.pending().length, 1);
  assert.equal(await a.flush(1000), 0);           // still backing off
  assert.equal(await a.flush(1000 + 60_000), 1);  // after the wait
  assert.equal(a.outbox.pending().length, 0);
  assert.equal(got.size, 1);
  const [body] = [...got.values()];
  assert.equal(body.p_kind, 'summary');
  srv.close();
});

test('offline mode keeps everything in the outbox', async () => {
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x' }, { log: () => {} });
  for (const s of robot({ cycles: 3 })) a.ingest(s);
  a.closeChunk();
  assert.equal(await a.flush(), 0);
  assert.equal(a.outbox.pending().length, 1);
});

test('raw data is capped: the oldest files go first', async () => {
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x', rawCapMb: 0.002 }, { log: () => {} });
  const all = [...robot({ cycles: 20 })];
  for (let k = 0; k < 4; k++) {
    all.slice(k * 250, (k + 1) * 250).forEach(s => a.ingest(s));
    a.closeChunk(all[(k + 1) * 250 - 1].timestamp * 1000 + 50);
    await a.rawClosed;
  }
  const left = fs.readdirSync(path.join(dir, 'raw')).sort();
  assert.ok(left.length < 4 && left.length >= 1);
  assert.equal(left.at(-1), fs.readdirSync(path.join(dir, 'raw')).sort().at(-1));
});

test('each summary carries its findings against the baseline, which survives a restart', () => {
  const dir = tmp(), cfg = { dir, site: 't', host: 'x', baselineDays: 200 / 86400 };   // a 200-second baseline
  const t0 = 1_800_000_000, hour = (a, k, amps = 1) => {
    const all = [...robot({ cycles: 30, t0: t0 + 150 * k, amps })];
    all.forEach(s => a.ingest(s));
    const name = a.closeChunk(all.at(-1).timestamp * 1000 + 50);
    return JSON.parse(fs.readFileSync(path.join(dir, 'outbox', name)));
  };
  const a = new Agent(cfg, { log: () => {} });
  const first = hour(a, 0);
  assert.equal(first.baseline, 'building');
  assert.deepEqual(first.findings, []);
  hour(a, 1);
  const same = hour(a, 2);                    // starts after the 200 s: baseline is set, nothing has changed
  assert.ok(same.baseline.from && same.baseline.to);
  assert.deepEqual(same.findings, []);
  const b = new Agent(cfg, { log: () => {} });  // restarted: same baseline from disk
  b.chunkStart = null;
  const heavier = hour(b, 3, 1.5);             // 50% more current on every joint while moving
  const acts = heavier.findings.filter(f => f.level === 'act').map(f => f.check);
  assert.ok(acts.includes('Shoulder joint current'), JSON.stringify(heavier.findings));
  assert.ok(heavier.findings.every(f => f.level !== 'ok'));
});

test('the agent puts the loaded program and its changes in the hour summary', () => {
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x' }, { log: () => {} });
  const all = [...robot({ cycles: 4 })];
  a.noteProgram('a.urp', all[0].timestamp * 1000);
  all.forEach((s, i) => { a.ingest(s); if (i === 50) a.noteProgram('b.urp', s.timestamp * 1000); });
  const name = a.closeChunk(all.at(-1).timestamp * 1000 + 50);
  const body = JSON.parse(fs.readFileSync(path.join(dir, 'outbox', name), 'utf8'));
  assert.equal(body.programs.loaded, 'b.urp');
  assert.deepEqual(body.programs.changes.map(c => c[1]), ['b.urp']);
  a.closeChunk(all.at(-1).timestamp * 1000 + 3_600_000);
  a.stop();
});

test('the outbox keeps at most maxEventFiles stop windows waiting, and never drops summaries', () => {
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x', eventSeconds: 2, maxEventFiles: 3 }, { log: () => {} });
  for (let k = 0; k < 6; k++) a.outbox.put(`summary-2027010${k}T000000Z-x.json`, { v: 1 });
  for (let k = 0; k < 6; k++) for (const s of robot({ cycles: 3, stopAt: 20, t0: 1_800_000_000 + k * 1000 })) a.ingest(s);
  assert.equal(a.outbox.pending(['event']).length, 3);
  assert.equal(a.outbox.pending(['summary']).length, 6);
});

test('a file Halberd refuses is set aside and said, and the ones behind it still go', async t => {
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(/T00/.test(JSON.parse(b).p_name) ? 'refused' : 'stored')); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); t.after(() => { srv.closeAllConnections(); srv.close(); });
  const dir = tmp(), said = [], a = new Agent({ dir, site: 't', host: 'x' }, { log: m => said.push(m), post: supabasePoster({ ingestUrl: `http://127.0.0.1:${srv.address().port}`, anonKey: 'anon', siteToken: 'tok' }) });
  a.outbox.put('summary-20270101T000000Z-x.json', { v: 9 }); a.outbox.put('summary-20270101T020000Z-x.json', { v: 1 });
  assert.equal(await a.flush(1000), 1);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'rejected')), ['summary-20270101T000000Z-x.json']);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'sent')), ['summary-20270101T020000Z-x.json']);
  assert.ok(said.some(m => /Halberd could not use summary-20270101T000000Z-x\.json/.test(m)), said.join('\n'));
});

test('an unreadable outbox file is set aside instead of blocking the rest', async () => {
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x' }, { log: () => {} });
  a.outbox.put('summary-20270101T000000Z-x.json', { v: 1 });
  fs.writeFileSync(path.join(dir, 'outbox', 'summary-20270101T010000Z-x.json'), '{"half');
  a.outbox.put('summary-20270101T020000Z-x.json', { v: 1 });
  const got = [];
  assert.equal(await a.outbox.flush(async (k, n) => { got.push(n); return 'ok'; }), 2);
  assert.deepEqual(got, ['summary-20270101T000000Z-x.json', 'summary-20270101T020000Z-x.json']);
  assert.ok(fs.existsSync(path.join(dir, 'rejected', 'summary-20270101T010000Z-x.json')));
});

// The monitor uploads only what an hour flagged, so the app has to tell "judged and normal" from "not judged" itself.
test('a problem in the hours the monitor uploads closes once enough later hours were judged normal', () => {
  const dir = tmp(), a = new Agent({ dir, site: 't', host: 'x', baselineDays: 200 / 86400 }, { log: () => {} });
  let k = 0;
  const hour = (amps = 1, cycles = 30) => {
    const all = [...robot({ cycles, t0: 1_800_000_000 + 150 * k++, amps })];
    all.forEach(s => a.ingest(s));
    return JSON.parse(fs.readFileSync(path.join(dir, 'outbox', a.closeChunk(all.at(-1).timestamp * 1000 + 50))));
  };
  const hours = [hour(), hour()];
  for (let i = 0; i < 8; i++) hours.push(hour(1.5));
  const some = () => signalEpisodes(hours).find(e => e.check === 'Shoulder joint current');
  assert.deepEqual([some().open, some().hours, some().judged], [true, 8, 8]);
  for (let i = 0; i < 30; i++) hours.push(hour(1, 3));                        // too few cycles to compare currents: not judged
  assert.deepEqual([some().open, some().judged], [true, 8]);
  for (let i = 0; i < CLOSES - 1; i++) hours.push(hour());
  assert.ok(hours.at(-1).findings.every(f => f.level !== 'ok'), 'the upload has no ok entry');
  assert.equal(some().open, true);
  hours.push(hour());
  assert.equal(some().open, false);
});
