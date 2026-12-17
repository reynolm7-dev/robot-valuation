import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mqtt from 'mqtt';
import { Outbox, supabasePoster } from '../outbox.mjs';
import { ReadingBuffer, Uploader } from './buffer.mjs';
import { Connector } from './connector.mjs';
import { Gateway } from '../gateway.mjs';
import { tmpDir, ingestServer, mqttBroker, opcuaServer, until } from './test-servers.mjs';

const conn = (id, kind = 'mqtt') => ({ id, kind });
const r = (i, assetId = 'm1') => ({ assetId, t: 1_800_000_000_000 + i, signal: 'speed', value: i, unit: 'rpm', quality: 'good' });
const key = x => `${x.assetId}|${x.signal}|${x.t}|${x.value}`;
const quiet = () => {};

test('readings wait in the outbox through an outage and all arrive exactly once', async t => {
  const ing = await ingestServer();
  t.after(() => ing.stop());
  const outbox = new Outbox(tmpDir());
  const buf = new ReadingBuffer(outbox, { site: 's', maxPerFile: 100, maxFiles: 1000 });
  const up = new Uploader(outbox, supabasePoster({ ingestUrl: ing.url, anonKey: 'anon', siteToken: 'tok' }));
  const sent = [];
  ing.state.down = true;
  for (let i = 0; i < 250; i++) { const x = r(i, i % 2 ? 'm1' : 'm2'); sent.push(x); buf.add(conn(i % 3 ? 'line-2' : 'press-4'), x); }
  buf.writeAll();
  assert.equal(await up.flush(1000), 0);         // network down
  assert.ok(outbox.pending(['readings']).length >= 3);
  for (let i = 250; i < 400; i++) { const x = r(i); sent.push(x); buf.add(conn('line-2'), x); }
  buf.writeAll();
  assert.equal(await up.flush(2000), 0);         // still backing off, no request made
  ing.state.down = false;
  const waiting = outbox.pending().length;
  assert.equal(await up.flush(1000 + 60_000), waiting);   // back: everything goes, oldest first
  assert.equal(outbox.pending().length, 0);
  const got = [...ing.got.values()].flatMap(j => j.p_body.readings);
  assert.equal(got.length, sent.length);
  assert.deepEqual(new Set(got.map(key)), new Set(sent.map(key)));   // none lost, none twice
  assert.equal(new Set(got.map(key)).size, got.length);
  assert.equal(ing.state.names.length, new Set(ing.state.names).size);   // no file sent twice
  const body = [...ing.got.values()][0];
  assert.equal(body.p_kind, 'readings');
  assert.deepEqual(Object.keys(body.p_body), ['v', 'site', 'connector', 'from', 'to', 'count', 'readings']);
  // A second flush sends nothing again.
  assert.equal(await up.flush(200_000), 0);
  assert.deepEqual(buf.stats().dropped, 0);
});

test('past its cap the buffer drops the oldest readings files only, and counts them', () => {
  const outbox = new Outbox(tmpDir());
  outbox.put('summary-20270101T0000Z.json', { v: 1 });
  const buf = new ReadingBuffer(outbox, { site: 's', maxPerFile: 10, maxFiles: 3 });
  for (let i = 0; i < 55; i++) buf.add(conn('c'), r(i));
  buf.writeAll();
  const left = outbox.pending(['readings']);
  assert.equal(left.length, 3);
  const kept = left.flatMap(n => outbox.read(n).readings.map(x => x.value));
  assert.deepEqual(kept, Array.from({ length: 25 }, (_, i) => 30 + i));   // the newest 25
  assert.deepEqual([buf.stats().dropped, buf.stats().droppedFiles], [30, 3]);
  assert.deepEqual(outbox.pending(['summary']), ['summary-20270101T0000Z.json']);   // never dropped
});

test('the gateway keeps readings local when uploadReadings is off, and reports health', async t => {
  const ing = await ingestServer();
  t.after(() => ing.stop());
  const a = new Connector({ kind: 'test', id: 'a' });
  a.connect = async () => a.tracker.live();
  const g = new Gateway({ site: 's', dir: tmpDir(), ingestUrl: ing.url, anonKey: 'anon', siteToken: 'tok', uploadReadings: false }, { log: quiet, connectors: [a] });
  t.after(() => g.stop());
  await g.start();
  await until(() => [...ing.got.keys()].some(n => n.startsWith('status-')), { what: 'start status sent' });
  a.emit(r(1));
  await until(() => !g.uploader.flushing);
  await g.flush();
  assert.equal(g.outbox.pending(['readings']).length, 1);    // kept: readings upload is switched off
  assert.equal(g.outbox.pending().length, 1);
  const h = g.connectorHealth();
  assert.deepEqual([h.live, h.connectors[0].state, h.upload.uploadReadings, h.buffer.waitingFiles], [1, 'live', false, 1]);
  await g.stop();
  assert.ok([...ing.got.keys()].some(n => /health/.test(n)));
  const health = [...ing.got.values()].find(j => /health/.test(j.p_name)).p_body.health;
  assert.equal(health.connectors[0].id, 'a');
});

test('gateway end to end: OPC UA and MQTT readings through the outbox, across an internet outage', async t => {
  const [ing, broker, srv] = await Promise.all([ingestServer(), mqttBroker(), opcuaServer()]);
  const dir = tmpDir();
  const cfg = { site: 's', dir, ingestUrl: ing.url, anonKey: 'anon', siteToken: 'tok', uploadReadings: true, readingsEverySeconds: 0.1,
    connectors: [
      { kind: 'mqtt', id: 'line-2', url: broker.url, reconnectMs: 100, topics: [{ topic: 'f/+/temp', format: 'plain', assetFrom: 1, signal: 'temperature', unit: 'C' }] },
      { kind: 'opcua', id: 'press-4', endpoint: srv.endpoint, pkiDir: path.join(srv.pki, 'client'), publishingIntervalMs: 100, samplingIntervalMs: 50,
        signals: [{ nodeId: `ns=${srv.nsIndex};s=Press4.Mode`, assetId: 'press-4', signal: 'state', stateMap: { 1: 'running' } }] },
    ] };
  const g = new Gateway(cfg, { log: quiet });
  const sender = mqtt.connect(broker.url);
  t.after(async () => { sender.end(true); await broker.stop(); await srv.stop(); await ing.stop(); });
  ing.state.down = true;   // the internet is down from the start
  await g.start();
  const h = g.connectorHealth();
  assert.deepEqual(h.connectors.map(c => [c.id, c.state]), [['line-2', 'live'], ['press-4', 'live']]);
  await until(() => sender.connected, { what: 'sender' });
  for (let i = 0; i < 20; i++) sender.publish('f/oven-1/temp', String(180 + i), { qos: 1 });
  await until(() => g.buffer.written + g.buffer.buffered >= 21, { what: 'buffered readings' });
  await g.flush();
  assert.equal(ing.got.size, 0);
  assert.ok(fs.readdirSync(path.join(dir, 'outbox')).some(n => n.startsWith('readings-line-2-')));
  ing.state.down = false;
  g.uploader.retryAt = 0;
  await g.stop();
  const readings = [...ing.got.values()].filter(j => j.p_kind === 'readings').flatMap(j => j.p_body.readings);
  const temps = readings.filter(x => x.signal === 'temperature').map(x => x.value);
  assert.deepEqual(temps, Array.from({ length: 20 }, (_, i) => 180 + i));
  assert.ok(readings.some(x => x.assetId === 'press-4' && x.value === 'running' && x.raw === 1));
  assert.equal(fs.readdirSync(path.join(dir, 'outbox')).filter(n => n.endsWith('.json')).length, 0);
});

test('the example config is valid and holds no addresses or secrets', async () => {
  const { checkOpcUaConfig } = await import('./opcua.mjs');
  const { checkMqttConfig } = await import('./mqtt.mjs');
  const text = fs.readFileSync(new URL('./example.config.json', import.meta.url), 'utf8');
  const cfg = JSON.parse(text);
  const env = { HALBERD_OPCUA_PASSWORD: 'x', HALBERD_MQTT_PASSWORD: 'x' };
  assert.deepEqual(checkOpcUaConfig(cfg.connectors.find(c => c.kind === 'opcua'), env), []);
  assert.deepEqual(checkMqttConfig(cfg.connectors.find(c => c.kind === 'mqtt'), env), []);
  assert.doesNotMatch(text, /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b|"password"\s*:/);
});
