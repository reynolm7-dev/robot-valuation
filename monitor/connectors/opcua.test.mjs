import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OpcUaConnector, ALLOWED_SESSION_SERVICES, checkOpcUaConfig } from './opcua.mjs';
import { forbiddenCalls } from './connector.mjs';
import { opcuaServer, until, sleep } from './test-servers.mjs';

const quiet = () => {};
const FORBIDDEN = ['write', 'writeSingleNode', 'call', 'callMethod', 'addNodes', 'deleteNodes', 'addReferences', 'deleteReferences', 'historyUpdate'];

test('the OPC UA connector has no path that writes values or runs methods', () => {
  const src = fs.readFileSync(new URL('./opcua.mjs', import.meta.url), 'utf8');
  assert.deepEqual(forbiddenCalls(src, FORBIDDEN), []);
  assert.deepEqual([...ALLOWED_SESSION_SERVICES].sort(), ['browse', 'close', 'createSubscription2', 'read']);
  // The scan itself catches each form of a forbidden call.
  assert.equal(forbiddenCalls('session.write(x)\nsession["call"](y)\nawait callMethod(z)', FORBIDDEN).length, 3);
});

test('a bad OPC UA config needs setup and never connects', async () => {
  assert.ok(checkOpcUaConfig({ endpoint: 'http://x', signals: [] }).length >= 2);
  assert.match(checkOpcUaConfig({ endpoint: 'opc.tcp://h:4840', auth: { type: 'username', username: 'u', password: 'p' }, signals: [{ nodeId: 'ns=1;i=1', assetId: 'a' }] }).join(), /passwordEnv/);
  assert.match(checkOpcUaConfig({ endpoint: 'opc.tcp://h:4840', securityMode: 'Sign', signals: [{ nodeId: 'ns=1;i=1', assetId: 'a' }] }).join(), /securityMode/);
  assert.match(checkOpcUaConfig({ endpoint: 'opc.tcp://h:4840', signals: [{ nodeId: 'ns=1;i=1', assetId: 'a', stateMap: { 1: 'spinning' } }] }).join(), /not a state/);
  const c = new OpcUaConnector({ id: 'bad', endpoint: 'nope', signals: [] }, { log: quiet });
  await c.connect();
  assert.equal(c.health().state, 'needs-setup');
  assert.match(c.health().problem, /endpoint/);
  await c.close();
});

test('OPC UA: reads, subscribes, maps signals and states, survives a server restart', async t => {
  let srv = await opcuaServer();
  const ns = srv.nsIndex, pki = srv.pki;
  const cfg = { id: 'press-4', endpoint: srv.endpoint, publishingIntervalMs: 100, samplingIntervalMs: 50, retryMs: 200, maxRetryMs: 400, staleAfterS: 1,
    pkiDir: `${pki}/client`, acceptUnknownServerCertificate: true,
    auth: { type: 'username', username: 'reader', passwordEnv: 'HALBERD_TEST_OPCUA' },
    signals: [
      { nodeId: `ns=${ns};s=Press4.Speed`, assetId: 'press-4', signal: 'spindle_speed', unit: 'rpm', scale: 10 },
      { nodeId: `ns=${ns};s=Press4.Temperature`, assetId: 'press-4', signal: 'temperature', unit: 'C' },
      { nodeId: `ns=${ns};s=Press4.Mode`, assetId: 'press-4', signal: 'state', stateMap: { 1: 'running', 2: 'idle', 3: 'fault' }, stateDefault: 'unknown' },
    ] };
  const c = new OpcUaConnector(cfg, { log: quiet, env: { HALBERD_TEST_OPCUA: 'test-only' } });
  const got = [];
  c.onData(r => got.push(r));
  t.after(async () => { await c.close(); await srv.stop().catch(() => {}); });

  await c.connect();
  assert.equal(c.health().state, 'live');
  // The first read gives every signal once.
  const first = got.slice(0, 3);
  assert.deepEqual(first.map(r => r.signal).sort(), ['spindle_speed', 'state', 'temperature']);
  const temp = first.find(r => r.signal === 'temperature');
  assert.deepEqual({ ...temp, t: 0 }, { assetId: 'press-4', t: 0, signal: 'temperature', value: 41.5, unit: 'C', quality: 'good' });
  assert.deepEqual(first.find(r => r.signal === 'state'), { ...first.find(r => r.signal === 'state'), value: 'running', raw: 1, unit: null });

  // Subscription: the speed keeps changing and is scaled.
  await until(() => got.filter(r => r.signal === 'spindle_speed').length >= 5, { what: 'speed changes' });
  const speeds = got.filter(r => r.signal === 'spindle_speed').map(r => r.value);
  assert.ok(speeds.every(v => v % 10 === 0) && speeds.at(-1) > speeds[0], speeds.join());

  // A state change, and an unmapped value keeps its raw value with the default state.
  srv.setMode(3);
  await until(() => got.some(r => r.signal === 'state' && r.value === 'fault' && r.raw === 3), { what: 'fault state' });
  srv.setMode(9);
  await until(() => got.some(r => r.signal === 'state' && r.value === 'unknown' && r.raw === 9), { what: 'unmapped state' });
  // A bad value from the server is passed on as bad quality and counted.
  srv.setTemperature(0, true);
  await until(() => got.some(r => r.signal === 'temperature' && r.quality === 'bad'), { what: 'bad quality' });
  assert.ok(c.health().errors['bad-value'] >= 1);

  // Browse (read-only) finds the variables.
  const objects = await c.browse();
  const press = objects.find(o => o.browseName.endsWith('Press4'));
  assert.ok(press, JSON.stringify(objects));
  const vars = await c.browse(press.nodeId);
  assert.deepEqual(vars.map(v => v.browseName.split(':').pop()).sort(), ['Mode', 'Speed', 'Temperature']);

  // The session the connector holds can't write or run methods.
  assert.equal(c.session.write, undefined);
  assert.equal(c.session.call, undefined);
  assert.ok(Object.isFrozen(c.session));

  // The server goes away: disconnected, with the error counted.
  const port = srv.port;
  await srv.stop();
  await until(() => c.health().state === 'disconnected', { what: 'disconnected' });
  await sleep(300);
  assert.ok(c.health().errors.connect >= 1);
  const before = got.length;

  // ...and comes back on the same port: the connector reconnects and readings resume.
  srv = await opcuaServer({ port, pki });
  await until(() => c.health().state === 'live', { timeoutMs: 8000, what: 'reconnect' });
  await until(() => got.length > before + 3, { what: 'readings after reconnect' });
  const h = c.health();
  assert.equal(h.reconnects, 1);
  assert.equal(h.stale, false);
  assert.ok(Date.parse(h.lastDataAt) > Date.now() - 2000);

  await c.close();
  assert.equal(c.health().state, 'disconnected');
});

test('OPC UA: a wrong password needs setup, poll mode reads on a timer', async t => {
  const srv = await opcuaServer();
  const ns = srv.nsIndex;
  const base = { endpoint: srv.endpoint, retryMs: 200, pkiDir: `${srv.pki}/client`, signals: [{ nodeId: `ns=${ns};s=Press4.Temperature`, assetId: 'p', signal: 'temperature' }] };
  const bad = new OpcUaConnector({ ...base, id: 'wrong-pw', auth: { type: 'username', username: 'reader', passwordEnv: 'PW' } }, { log: quiet, env: { PW: 'nope' } });
  const poll = new OpcUaConnector({ ...base, id: 'poller', mode: 'poll', pollMs: 100 }, { log: quiet });
  t.after(async () => { await bad.close(); await poll.close(); await srv.stop(); });
  await bad.connect();
  assert.equal(bad.health().state, 'needs-setup');
  assert.ok(bad.health().errors.setup >= 1);
  const got = [];
  poll.onData(r => got.push(r));
  await poll.connect();
  await until(() => got.length >= 3, { what: 'polled readings' });
  assert.ok(got.every(r => r.signal === 'temperature' && r.value === 41.5));
});
