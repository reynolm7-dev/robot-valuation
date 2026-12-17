import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { reading, stateTable, mapState, HealthTracker, Connector, connectorHealth, readOnlyView, pick, toMs, STATES } from './connector.mjs';
import { UrConnector, urState } from './ur.mjs';
import { Agent } from '../agent.mjs';
import { tmpDir } from './test-servers.mjs';

// The fake 10 Hz robot of agent.test.mjs (copied: importing that file would run its tests here too).
const HOME = [0, -1.57, 1.57, -1.57, -1.57, 0], AWAY = [0.6, -1.2, 1.6, -1.97, -1.57, 0.6];
function* robot({ cycles, t0 = 1_800_000_000, stopAt = -1 }) {
  let t = t0, i = 0;
  const s = (q, moving) => ({ timestamp: +(t += 0.1).toFixed(1), robot_mode: 7, safety_mode: i++ === stopAt ? 3 : 1, runtime_state: 2,
    payload: 1, actual_q: q, actual_qd: q.map(() => moving ? 0.5 : 0), actual_current: [0.5, 3.5, 2.4, 0.4, 0.02, 0.03].map(a => moving ? a : a * 0.6),
    joint_temperatures: [30, 30, 30, 30, 30, 30], speed_scaling: 1 });
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < 5; k++) yield s(HOME, false);
    for (let k = 0; k < 20; k++) yield s(HOME.map((v, j) => v + (AWAY[j] - v) * k / 20), true);
    for (let k = 0; k < 5; k++) yield s(AWAY, false);
    for (let k = 0; k < 20; k++) yield s(AWAY.map((v, j) => v + (HOME[j] - v) * k / 20), true);
  }
}

test('readings have one shape and refuse rubbish', () => {
  assert.deepEqual(reading({ assetId: 'a', t: 1.4, signal: 's', value: 3 }), { assetId: 'a', t: 1, signal: 's', value: 3, unit: null, quality: 'good' });
  assert.deepEqual(reading({ assetId: 'a', t: 1, signal: 'state', value: 'idle', raw: 5 }).raw, 5);
  assert.throws(() => reading({ assetId: '', t: 1, signal: 's' }));
  assert.throws(() => reading({ assetId: 'a', t: NaN, signal: 's' }));
  assert.throws(() => reading({ assetId: 'a', t: 1, signal: 's', quality: 'great' }));
});

test('state tables map native values and keep them', () => {
  const t = stateTable({ map: { 1: 'running', true: 'idle', ALARM: 'fault' } });
  assert.deepEqual(mapState(t, 1), { state: 'running', raw: 1 });
  assert.deepEqual(mapState(t, '1'), { state: 'running', raw: '1' });
  assert.deepEqual(mapState(t, true), { state: 'idle', raw: true });
  assert.deepEqual(mapState(t, 7), { state: 'unknown', raw: 7 });
  assert.throws(() => stateTable({ map: { 1: 'busy' } }), /not a state/);
  assert.throws(() => stateTable({ map: {}, default: 'maybe' }), /default/);
  assert.deepEqual(STATES, ['running', 'idle', 'stopped', 'fault', 'offline', 'unknown']);
});

test('health: live, stale, disconnected, needs setup, errors', () => {
  const h = new HealthTracker({ staleAfterS: 10 });
  assert.equal(h.snapshot().state, 'disconnected');
  h.live(1000); h.data(2000);
  assert.deepEqual([h.snapshot(5000).state, h.snapshot(5000).stale, h.snapshot(5000).ageSeconds], ['live', false, 3]);
  assert.equal(h.snapshot(12_001).stale, true);
  h.error('connect', new Error('refused')); h.error('connect', 'again'); h.error('parse', 'x');
  h.disconnected();
  const s = h.snapshot(13_000);
  assert.deepEqual([s.state, s.stale, s.errorCount, s.errors.connect, s.reconnects], ['disconnected', false, 3, 2, 1]);
  h.needsSetup('bad password'); h.disconnected();
  assert.equal(h.snapshot().state, 'needs-setup');
  h.live();
  assert.equal(h.snapshot().state, 'live');

  const a = new Connector({ kind: 'x', id: 'a', staleAfterS: 10 }), b = new Connector({ kind: 'x', id: 'b' });
  a.tracker.live(); a.emit({ assetId: 'm', t: 1, signal: 's', value: 1 });
  b.tracker.needsSetup('no address');
  const sum = connectorHealth([a, b]);
  assert.deepEqual([sum.live, sum.needsSetup, sum.ok], [1, 1, false]);
  assert.deepEqual(sum.connectors.map(c => c.id), ['a', 'b']);
  assert.throws(() => new Connector({ kind: 'x', id: 'has space' }));
});

test('read-only view exposes only the named methods', () => {
  const client = { read() { return 1; }, write() { throw new Error('must not be reachable'); } };
  const v = readOnlyView(client, ['read']);
  assert.equal(v.read(), 1);
  assert.equal(v.write, undefined);
  assert.throws(() => { v.write = () => {}; });
  assert.throws(() => readOnlyView(client, ['browse']));
});

test('payload helpers', () => {
  assert.equal(pick({ a: { b: [1, { c: 2 }] } }, 'a.b.1.c'), 2);
  assert.equal(pick({ a: 1 }, 'x.y'), undefined);
  assert.equal(toMs(1_800_000_000), 1_800_000_000_000);
  assert.equal(toMs('1800000000000'), 1_800_000_000_000);
  assert.equal(toMs('2026-12-16T10:00:00Z'), Date.parse('2026-12-16T10:00:00Z'));
  assert.equal(toMs('soon'), null);
});

test('UR states: a safety stop wins, then the program, then power', () => {
  assert.equal(urState({ robot_mode: 7, safety_mode: 1, runtime_state: 2 }).state, 'running');
  assert.equal(urState({ robot_mode: 7, safety_mode: 3, runtime_state: 2 }).state, 'fault');
  assert.equal(urState({ robot_mode: 7, safety_mode: 1, runtime_state: 4 }).state, 'idle');
  assert.equal(urState({ robot_mode: 7, safety_mode: 1, runtime_state: 1 }).state, 'idle');
  assert.equal(urState({ robot_mode: 3, safety_mode: 1, runtime_state: 1 }).state, 'stopped');
  assert.equal(urState({ robot_mode: 0 }).state, 'offline');
  assert.deepEqual(urState({ robot_mode: 7, safety_mode: 1, runtime_state: 2 }).raw, { robot_mode: 7, safety_mode: 1, runtime_state: 2 });
});

// The adapter must not change what the UR monitor writes: same data in, same files out.
test('the UR connector leaves the monitor\'s outbox exactly as it was', () => {
  const plainDir = tmpDir(), wrapDir = tmpDir();
  const plain = new Agent({ dir: plainDir, site: 't', host: 'x', eventSeconds: 10 }, { log: () => {} });
  const ur = new UrConnector({ id: 'cell-3', dir: wrapDir, site: 't', host: 'x', eventSeconds: 10 }, { log: () => {} });
  const states = [];
  ur.onData(r => states.push(r));
  const all = [...robot({ cycles: 12, stopAt: 300 })];
  for (const a of [plain, ur.agent]) {
    all.forEach((s, i) => { a.ingest({ ...s }); if (i === 400) a.closeChunk(s.timestamp * 1000 + 50); });
    a.closeChunk(all.at(-1).timestamp * 1000 + 50);
  }
  const files = d => fs.readdirSync(path.join(d, 'outbox')).sort();
  assert.deepEqual(files(wrapDir), files(plainDir));
  assert.ok(files(plainDir).some(n => n.startsWith('event-')) && files(plainDir).filter(n => n.startsWith('summary-')).length === 2);
  const norm = b => { if (b.agent) b.agent.offlineMinutes = 0; return b; };   // depends on when each Agent was made
  for (const n of files(plainDir)) {
    const read = d => norm(JSON.parse(fs.readFileSync(path.join(d, 'outbox', n), 'utf8')));
    assert.deepEqual(read(wrapDir), read(plainDir), n);
  }
  // Only state changes come out as readings: running, the protective stop, running again.
  assert.deepEqual(states.map(r => r.value), ['running', 'fault', 'running']);
  assert.deepEqual(states[1].raw, { robot_mode: 7, safety_mode: 3, runtime_state: 2 });
  assert.equal(states[0].assetId, 'cell-3');
  assert.equal(ur.selfBuffered, true);
  const h = ur.health();
  assert.equal(h.state, 'live');
  assert.equal(h.kind, 'ur');
});

test('the UR connector counts the monitor\'s connection problems', async () => {
  const ur = new UrConnector({ id: 'cell-1', dir: tmpDir(), site: 't', host: 'x' }, { log: () => {} });
  ur.agent.log('cannot read the robot: connect ECONNREFUSED');
  assert.deepEqual([ur.health().state, ur.health().errors.connect], ['disconnected', 1]);
  ur.agent.log('connected to UR5e 2023');
  assert.equal(ur.health().state, 'live');
  const none = new UrConnector({ id: 'cell-2', dir: tmpDir(), site: 't' }, { log: () => {} });
  await none.connect();
  assert.equal(none.health().state, 'needs-setup');
});
