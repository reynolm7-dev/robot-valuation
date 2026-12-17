import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import mqtt from 'mqtt';
import { MqttConnector, topicMatches, mapMessage, parsePlain, checkMqttConfig, ALLOWED_CLIENT_CALLS } from './mqtt.mjs';
import { forbiddenCalls } from './connector.mjs';
import { mqttBroker, until, sleep } from './test-servers.mjs';

const quiet = () => {};
const TOPICS = [
  { topic: 'factory/line2/+/telemetry', qos: 1, format: 'json', assetFrom: 2, timestampPath: 'ts',
    fields: [{ path: 'spindle.speed', signal: 'spindle_speed', unit: 'rpm' }, { path: 'mode', signal: 'state', stateMap: { AUTO: 'running', IDLE: 'idle', ALARM: 'fault' } }] },
  { topic: 'factory/line2/press4/temperature', format: 'plain', assetId: 'press-4', signal: 'temperature', unit: 'C' },
];

test('the MQTT connector never sends a message', () => {
  const src = fs.readFileSync(new URL('./mqtt.mjs', import.meta.url), 'utf8');
  assert.deepEqual(forbiddenCalls(src, ['publish', 'publishAsync']), []);
  assert.deepEqual([...ALLOWED_CLIENT_CALLS].sort(), ['end', 'on', 'subscribe']);
  assert.equal(forbiddenCalls('client.publish("a", "b")', ['publish']).length, 1);
  assert.match(checkMqttConfig({ url: 'mqtt://h', topics: TOPICS, will: { topic: 'x' } }).join(), /will/);
  assert.match(checkMqttConfig({ url: 'mqtt://h', topics: TOPICS, password: 'x' }).join(), /passwordEnv/);
});

test('MQTT topic matching and payload mapping', () => {
  assert.ok(topicMatches('a/+/c', 'a/b/c'));
  assert.ok(topicMatches('a/#', 'a/b/c'));
  assert.ok(!topicMatches('a/+', 'a/b/c'));
  assert.ok(!topicMatches('a/b/c', 'a/b'));
  assert.equal(parsePlain(' 41.5 '), 41.5);
  assert.equal(parsePlain('TRUE'), true);
  assert.equal(parsePlain('ALARM'), 'ALARM');
  const rs = mapMessage(TOPICS[0], 'factory/line2/mill-1/telemetry', '{"ts":1800000000,"spindle":{"speed":1200},"mode":"ALARM"}');
  assert.deepEqual(rs, [
    { assetId: 'mill-1', t: 1_800_000_000_000, signal: 'spindle_speed', value: 1200, unit: 'rpm', quality: 'good' },
    { assetId: 'mill-1', t: 1_800_000_000_000, signal: 'state', value: 'fault', unit: null, quality: 'good', raw: 'ALARM' },
  ]);
  // A missing field is a bad reading, an unmapped state keeps its raw value.
  const [speed, state] = mapMessage(TOPICS[0], 'factory/line2/mill-1/telemetry', '{"mode":"SETUP"}', { now: 5 });
  assert.deepEqual([speed.quality, speed.value, speed.t], ['bad', null, 5]);
  assert.deepEqual([state.value, state.raw], ['unknown', 'SETUP']);
  assert.throws(() => mapMessage(TOPICS[0], 'factory/line2/mill-1/telemetry', 'not json'));
});

test('MQTT: subscribes, maps, counts bad payloads, reconnects after the broker restarts', async t => {
  let broker = await mqttBroker();
  const port = broker.port;
  const c = new MqttConnector({ id: 'line-2', url: broker.url, reconnectMs: 100, staleAfterS: 1, topics: TOPICS }, { log: quiet });
  const got = [];
  c.onData(r => got.push(r));
  const sender = mqtt.connect(broker.url, { reconnectPeriod: 100 });   // the factory's own device, in the test only
  t.after(async () => { await c.close(); sender.end(true); await broker.stop().catch(() => {}); });

  await c.connect();
  assert.equal(c.health().state, 'live');
  await until(() => sender.connected, { what: 'test sender' });
  sender.publish('factory/line2/mill-1/telemetry', JSON.stringify({ ts: 1_800_000_000, spindle: { speed: 900 }, mode: 'AUTO' }), { qos: 1 });
  sender.publish('factory/line2/press4/temperature', '38.2');
  sender.publish('factory/line2/mill-1/telemetry', '{broken');
  sender.publish('factory/other/topic', '1');
  await until(() => got.length >= 3 && c.health().errors.parse >= 1, { what: 'mqtt readings' });
  assert.deepEqual(got.find(r => r.signal === 'state'), { assetId: 'mill-1', t: 1_800_000_000_000, signal: 'state', value: 'running', unit: null, quality: 'good', raw: 'AUTO' });
  assert.equal(got.find(r => r.signal === 'temperature').value, 38.2);
  assert.equal(got.length, 3);

  // Quiet for longer than staleAfterS: still connected, but stale.
  await sleep(1100);
  assert.equal(c.health().stale, true);

  await broker.stop();
  await until(() => c.health().state === 'disconnected', { what: 'disconnected' });
  broker = await mqttBroker({ port });
  await until(() => c.health().state === 'live', { what: 'reconnected' });
  await until(() => sender.connected, { what: 'test sender back' });
  await sleep(100);   // the connector subscribes again on reconnect
  sender.publish('factory/line2/press4/temperature', '39');
  await until(() => got.some(r => r.value === 39), { what: 'reading after reconnect' });
  assert.equal(c.health().reconnects, 1);
  assert.equal(c.health().stale, false);
});

test('MQTT: a refused login needs setup', async t => {
  const broker = await mqttBroker({ authenticate: (client, user, pass, done) => { const e = new Error('no'); e.returnCode = 4; done(e, false); } });
  const c = new MqttConnector({ id: 'locked', url: broker.url, username: 'u', passwordEnv: 'PW', reconnectMs: 0, topics: TOPICS }, { log: quiet, env: { PW: 'wrong' } });
  t.after(async () => { await c.close(); await broker.stop(); });
  await c.connect();
  await until(() => c.health().state === 'needs-setup', { what: 'needs-setup' });
  assert.ok(c.health().errors.setup >= 1);
});
