// The MQTT connector: subscribes to configured topics on a broker, with mqtt.js (MIT), and turns each message into
// normalised readings. Read-only: it subscribes and never sends a message to any topic. The client is reached only
// through readOnlyView(), which exposes subscribe, on and end; the test in mqtt.test.mjs fails if this file ever
// mentions the client's sending call. No last-will message is set either (the broker would send it for us).
//
// Config (one entry in the gateway's "connectors" list; see example.config.json):
//   { "kind": "mqtt", "id": "line-2", "url": "mqtts://<broker>:8883", "clientId": "halberd-gateway-line-2",
//     "username": "...", "passwordEnv": "NAME_OF_ENV_VAR",
//     "tls": { "caFile": "ca.pem", "certFile": "client.pem", "keyFile": "client-key.pem", "rejectUnauthorized": true },
//     "staleAfterS": 120,
//     "topics": [
//       { "topic": "factory/line2/+/telemetry", "qos": 1, "format": "json", "assetFrom": 2, "timestampPath": "ts",
//         "fields": [ { "path": "spindle.speed", "signal": "spindle_speed", "unit": "rpm" },
//                     { "path": "mode", "signal": "state", "stateMap": { "AUTO": "running", "IDLE": "idle", "ALARM": "fault" } } ] },
//       { "topic": "factory/line2/press4/temperature", "format": "plain", "assetId": "press-4", "signal": "temperature", "unit": "C" } ] }
// assetFrom: which level of the topic (counting from 0) names the asset, for a wildcard topic. Passwords never go in
// the file: passwordEnv names an environment variable that holds it.
import fs from 'node:fs';
import mqtt from 'mqtt';
import { Connector, readOnlyView, stateTable, mapState, pick, toMs } from './connector.mjs';

export const ALLOWED_CLIENT_CALLS = Object.freeze(['subscribe', 'on', 'end']);
// CONNACK codes that a retry won't fix (MQTT 3.1.1: 4 bad user name or password, 5 not authorised; MQTT 5: 134, 135).
const AUTH_CODES = new Set([4, 5, 134, 135]);

// MQTT topic filter matching: + is one level, # the rest.
export function topicMatches(filter, topic) {
  const f = filter.split('/'), t = topic.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (i >= t.length || (f[i] !== '+' && f[i] !== t[i])) return false;
  }
  return f.length === t.length;
}

export function checkMqttConfig(cfg, env = process.env) {
  const problems = [];
  if (!/^(mqtts?|wss?|tcp|tls|ssl):\/\/[^\s/]+/.test(cfg.url ?? '')) problems.push('"url" must be an mqtt://, mqtts://, ws:// or wss:// address');
  if ('password' in cfg) problems.push('put the password in an environment variable and name it in "passwordEnv", not in the file');
  if (cfg.passwordEnv && env[cfg.passwordEnv] == null) problems.push(`environment variable ${cfg.passwordEnv} is not set`);
  if ('will' in cfg) problems.push('"will" is not allowed: the gateway sends nothing to the broker');
  if (!Array.isArray(cfg.topics) || !cfg.topics.length) problems.push('"topics" must list at least one topic');
  for (const [i, t] of (cfg.topics ?? []).entries()) {
    if (!t.topic) problems.push(`topics[${i}]: "topic" is missing`);
    if (!['json', 'plain'].includes(t.format ?? 'json')) problems.push(`topics[${i}]: "format" must be json or plain`);
    if (!t.assetId && t.assetFrom == null && !cfg.assetId) problems.push(`topics[${i}]: "assetId" or "assetFrom" is needed`);
    if ((t.format ?? 'json') === 'json' && !Array.isArray(t.fields)) problems.push(`topics[${i}]: a json topic needs "fields"`);
    if (t.format === 'plain' && !t.signal && !t.stateMap) problems.push(`topics[${i}]: a plain topic needs "signal"`);
    for (const f of [t, ...(t.fields ?? [])]) {
      if (f.stateMap) { try { stateTable({ map: f.stateMap, default: f.stateDefault }, `topics[${i}]`); } catch (e) { problems.push(e.message); } }
    }
  }
  return problems;
}

// A plain payload: a number, true/false, or text.
export function parsePlain(text) {
  const s = text.trim();
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  return s;
}

// Turns one message into readings with a topic's mapping. Pure, so it's tested without a broker.
export function mapMessage(t, topic, payload, { defaultAssetId, now = Date.now() } = {}) {
  const assetId = t.assetId ?? (t.assetFrom != null ? topic.split('/')[t.assetFrom] : defaultAssetId);
  if (!assetId) throw new Error(`no asset for topic ${topic}`);
  const text = Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload);
  const one = (f, value, ts) => {
    if (f.stateMap) {
      const m = mapState(stateTable({ map: f.stateMap, default: f.stateDefault }), value);
      return { assetId, t: ts, signal: f.signal ?? 'state', value: m.state, unit: null, quality: value === undefined ? 'bad' : 'good', raw: m.raw ?? null };
    }
    let v = value === undefined ? null : value;
    if (typeof v === 'string' && f.number) v = Number(v);
    if (typeof v === 'number' && f.scale != null) v = v * f.scale + (f.offset ?? 0);
    const ok = v === null ? 'bad' : (typeof v === 'number' && !Number.isFinite(v)) ? 'bad' : 'good';
    return { assetId, t: ts, signal: f.signal, value: ok === 'bad' ? null : v, unit: f.unit ?? null, quality: ok };
  };
  if ((t.format ?? 'json') === 'plain') return [one(t, parsePlain(text), now)];
  const body = JSON.parse(text);
  const ts = toMs(t.timestampPath ? pick(body, t.timestampPath) : null) ?? now;
  return t.fields.filter(f => !f.optional || pick(body, f.path) !== undefined).map(f => one(f, pick(body, f.path), ts));
}

export class MqttConnector extends Connector {
  constructor(cfg, { log = console.log, env = process.env, connectFn = mqtt.connect } = {}) {
    super({ kind: 'mqtt', id: cfg.id ?? 'mqtt', staleAfterS: cfg.staleAfterS ?? 120 });
    this.cfg = { reconnectMs: 2000, connectTimeoutMs: 10_000, ...cfg };
    Object.assign(this, { log, env, connectFn });
    this.problems = checkMqttConfig(this.cfg, env);
    if (this.problems.length) this.tracker.needsSetup(this.problems.join('; '));
  }

  #options() {
    const c = this.cfg, tls = c.tls ?? {};
    const o = { clientId: c.clientId ?? `halberd-${this.id}-${Math.random().toString(16).slice(2, 8)}`, clean: c.clean ?? true,
      reconnectPeriod: c.reconnectMs, connectTimeout: c.connectTimeoutMs, protocolVersion: c.protocolVersion ?? 4, resubscribe: true };
    if (c.username) o.username = c.username;
    if (c.passwordEnv) o.password = this.env[c.passwordEnv];
    if (tls.caFile) o.ca = fs.readFileSync(tls.caFile);
    if (tls.certFile) o.cert = fs.readFileSync(tls.certFile);
    if (tls.keyFile) o.key = fs.readFileSync(tls.keyFile);
    if (tls.servername) o.servername = tls.servername;
    o.rejectUnauthorized = tls.rejectUnauthorized ?? true;
    return o;
  }

  // Connects and subscribes; mqtt.js reconnects and subscribes again by itself. Resolves once the first attempt
  // has connected or failed.
  async connect() {
    if (this.problems.length) return;
    const raw = this.connectFn(this.cfg.url, this.#options());
    this.client = readOnlyView(raw, ALLOWED_CLIENT_CALLS);
    let first;
    const firstTry = new Promise(r => { first = r; });
    const c = this.client;
    c.on('connect', () => {
      this.tracker.live();
      this.log(`${this.id}: connected to the MQTT broker`);
      const subs = Object.fromEntries(this.cfg.topics.map(t => [t.topic, { qos: t.qos ?? 0 }]));
      c.subscribe(subs, (err, granted) => {
        if (err) { this.tracker.error('subscribe', err); this.log(`${this.id}: subscribe failed: ${err.message}`); }
        for (const g of granted ?? []) if (g.qos === 128) this.tracker.error('subscribe', `broker refused ${g.topic}`);
        first();
      });
    });
    c.on('message', (topic, payload) => this.handle(topic, payload));
    c.on('error', e => {
      this.tracker.error(AUTH_CODES.has(e.code) ? 'setup' : 'connect', e);
      if (AUTH_CODES.has(e.code)) this.tracker.needsSetup(`the broker refused the login (code ${e.code})`);
      first();
    });
    c.on('close', () => { if (this.tracker.state === 'live') this.log(`${this.id}: MQTT connection lost`); this.tracker.disconnected(); first(); });
    c.on('offline', () => this.tracker.disconnected());
    let timer;
    await Promise.race([firstTry, new Promise(r => { timer = setTimeout(r, this.cfg.connectTimeoutMs); })]);
    clearTimeout(timer);
  }

  // One message: every topic mapping it matches gives its readings. A payload that can't be read is counted, not fatal.
  handle(topic, payload) {
    const out = [];
    for (const t of this.cfg.topics) {
      if (!topicMatches(t.topic, topic)) continue;
      try {
        for (const r of mapMessage(t, topic, payload, { defaultAssetId: this.cfg.assetId })) out.push(this.emit(r));
      } catch (e) { this.tracker.error('parse', `${topic}: ${e.message}`); }
    }
    return out;
  }

  async close() {
    const c = this.client;
    this.client = null;
    if (c) await new Promise(r => c.end(true, {}, r));
    this.tracker.disconnected();
  }
}
