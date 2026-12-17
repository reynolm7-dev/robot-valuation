// The OPC UA connector: reads configured nodes from a machine's or PLC's OPC UA server, with node-opcua (MIT).
// Read-only: it browses, reads and subscribes, nothing else. Every service it uses goes through readOnlyView(), which
// exposes only browse, read, createSubscription2 and close; the test in opcua.test.mjs fails if this file ever
// mentions a value-changing or method service.
//
// Config (one entry in the gateway's "connectors" list; see example.config.json):
//   { "kind": "opcua", "id": "press-4", "endpoint": "opc.tcp://<host>:4840",
//     "securityMode": "None" | "Sign" | "SignAndEncrypt", "securityPolicy": "None" | "Basic256Sha256" | "Aes128_Sha256_RsaOaep" | ...,
//     "auth": { "type": "anonymous" } | { "type": "username", "username": "...", "passwordEnv": "NAME_OF_ENV_VAR" }
//           | { "type": "certificate", "certificateFile": "user-cert.pem", "privateKeyFile": "user-key.pem" },
//     "certificateFile": "...", "privateKeyFile": "...",   (the gateway's own application certificate; made on first run if left out)
//     "pkiDir": "C:\\halberd\\pki", "acceptUnknownServerCertificate": false,
//     "mode": "subscribe" | "poll", "publishingIntervalMs": 1000, "samplingIntervalMs": 500, "pollMs": 5000,
//     "staleAfterS": 120,
//     "signals": [ { "nodeId": "ns=2;s=Press4.Speed", "assetId": "press-4", "signal": "spindle_speed", "unit": "rpm", "scale": 1 },
//                  { "nodeId": "ns=2;s=Press4.Mode", "assetId": "press-4", "signal": "state",
//                    "stateMap": { "1": "running", "2": "idle", "3": "fault" }, "stateDefault": "unknown" } ] }
// Passwords never go in the file: passwordEnv names an environment variable that holds it.
import fs from 'node:fs';
import { X509Certificate } from 'node:crypto';
import {
  OPCUAClient, MessageSecurityMode, SecurityPolicy, AttributeIds, TimestampsToReturn, UserTokenType, OPCUACertificateManager,
  BrowseDirection, NodeClass,
} from 'node-opcua';
import { Connector, readOnlyView, stateTable, mapState } from './connector.mjs';

// The only session services this connector may reach.
export const ALLOWED_SESSION_SERVICES = Object.freeze(['browse', 'read', 'createSubscription2', 'close']);

const MODES = { None: MessageSecurityMode.None, Sign: MessageSecurityMode.Sign, SignAndEncrypt: MessageSecurityMode.SignAndEncrypt };
// Status codes that a retry won't fix: the gateway's identity, certificate or security settings need changing.
const SETUP_PROBLEM = /BadUserAccessDenied|BadIdentityToken|BadSecurityPolicyRejected|BadSecurityModeRejected|BadCertificate|BadSecurityChecksFailed|BadNoValidCertificates|NoSuitableEndpoint|Cannot find endpoint|endpoint.*not.*found/i;

export function checkOpcUaConfig(cfg, env = process.env) {
  const problems = [];
  if (!/^opc\.tcp:\/\/[^\s/]+/.test(cfg.endpoint ?? '')) problems.push('"endpoint" must be an opc.tcp:// address');
  const mode = cfg.securityMode ?? 'None';
  if (!(mode in MODES)) problems.push(`"securityMode" must be one of ${Object.keys(MODES).join(', ')}`);
  const policy = cfg.securityPolicy ?? 'None';
  if (!(policy in SecurityPolicy)) problems.push(`"securityPolicy" ${policy} is not known`);
  if ((mode === 'None') !== (policy === 'None')) problems.push('"securityMode" None goes with "securityPolicy" None, and only with it');
  const auth = cfg.auth ?? { type: 'anonymous' };
  if (auth.type === 'username') {
    if (!auth.username) problems.push('auth: "username" is missing');
    if ('password' in auth) problems.push('auth: put the password in an environment variable and name it in "passwordEnv", not in the file');
    else if (!auth.passwordEnv || env[auth.passwordEnv] == null) problems.push(`auth: environment variable ${auth.passwordEnv ?? '(passwordEnv)'} is not set`);
  } else if (auth.type === 'certificate') {
    if (!auth.certificateFile || !auth.privateKeyFile) problems.push('auth: "certificateFile" and "privateKeyFile" are both needed');
  } else if (auth.type !== 'anonymous') problems.push('auth: "type" must be anonymous, username or certificate');
  if (!Array.isArray(cfg.signals) || !cfg.signals.length) problems.push('"signals" must list at least one node');
  for (const [i, s] of (cfg.signals ?? []).entries()) {
    if (!s.nodeId || typeof s.nodeId !== 'string') problems.push(`signals[${i}]: "nodeId" is missing`);
    if (!s.assetId && !cfg.assetId) problems.push(`signals[${i}]: "assetId" is missing`);
    if (s.stateMap) { try { stateTable({ map: s.stateMap, default: s.stateDefault }, `signals[${i}]`); } catch (e) { problems.push(e.message); } }
  }
  if (cfg.mode && !['subscribe', 'poll'].includes(cfg.mode)) problems.push('"mode" must be subscribe or poll');
  return problems;
}

// An OPC UA value as something JSON can hold.
export function plain(v) {
  if (v == null) return null;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (v instanceof Date) return v.toISOString();
  if (ArrayBuffer.isView(v) || Array.isArray(v)) return Array.from(v, plain);
  if (typeof v.text === 'string') return v.text;            // LocalizedText
  if (typeof v.name === 'string' && 'namespaceIndex' in v) return v.name;   // QualifiedName
  if (typeof v.toString === 'function' && v.toString !== Object.prototype.toString) return v.toString();
  return JSON.parse(JSON.stringify(v));
}

const qualityOf = sc => (!sc || sc.isGood?.() ? 'good' : sc.isBad?.() ? 'bad' : 'uncertain');

export class OpcUaConnector extends Connector {
  constructor(cfg, { log = console.log, env = process.env } = {}) {
    super({ kind: 'opcua', id: cfg.id ?? 'opcua', staleAfterS: cfg.staleAfterS ?? 120 });
    this.cfg = { mode: 'subscribe', publishingIntervalMs: 1000, samplingIntervalMs: 500, pollMs: 5000, retryMs: 2000, maxRetryMs: 60_000, ...cfg };
    this.log = log;
    this.env = env;
    this.closed = false;
    this.problems = checkOpcUaConfig(this.cfg, env);
    if (this.problems.length) this.tracker.needsSetup(this.problems.join('; '));
    this.signals = (this.cfg.signals ?? []).map(s => ({ ...s, assetId: s.assetId ?? this.cfg.assetId, signal: s.signal ?? (s.stateMap ? 'state' : s.nodeId),
      table: s.stateMap ? stateTable({ map: s.stateMap, default: s.stateDefault }) : null }));
  }

  // Starts reading in the background. Resolves after the first attempt, connected or not.
  async connect() {
    if (this.problems.length) return;   // a config problem: nothing to try until it's fixed
    this.closed = false;
    let first;
    const firstTry = new Promise(r => { first = r; });
    this.loop = this.#loop(first);
    await firstTry;
  }

  async #loop(first) {
    let wait = this.cfg.retryMs;
    while (!this.closed) {
      try {
        const { lost } = await this.#session();
        wait = this.cfg.retryMs;
        first();
        await lost;
        if (!this.closed) this.log(`${this.id}: OPC UA connection lost`);
      } catch (e) {
        const msg = String(e?.message ?? e);
        if (SETUP_PROBLEM.test(msg)) { this.tracker.needsSetup(`the server refused the connection: ${msg.slice(0, 120)}`); this.tracker.error('setup', e); }
        else { this.tracker.error('connect', e); this.tracker.disconnected(); }
        this.log(`${this.id}: cannot read the OPC UA server: ${msg.slice(0, 200)}`);
        first();
      }
      await this.#teardown();
      if (this.closed) break;
      if (this.tracker.state === 'live') this.tracker.disconnected();
      await new Promise(r => { this.wake = r; this.retryTimer = setTimeout(r, wait); });
      wait = Math.min(wait * 2, this.cfg.maxRetryMs);
    }
  }

  #clientOptions() {
    const c = this.cfg, o = {
      applicationName: 'Halberd gateway', endpointMustExist: false, keepSessionAlive: true,
      securityMode: MODES[c.securityMode ?? 'None'], securityPolicy: SecurityPolicy[c.securityPolicy ?? 'None'],
      connectionStrategy: { maxRetry: 0, initialDelay: 500, maxDelay: 1000 },   // the loop above does the retrying
      requestedSessionTimeout: 60_000,
    };
    if (c.certificateFile) o.certificateFile = c.certificateFile;
    if (c.privateKeyFile) o.privateKeyFile = c.privateKeyFile;
    if (c.pkiDir) o.clientCertificateManager = new OPCUACertificateManager({ rootFolder: c.pkiDir, automaticallyAcceptUnknownCertificate: !!c.acceptUnknownServerCertificate });
    return o;
  }

  #identity() {
    const a = this.cfg.auth ?? { type: 'anonymous' };
    if (a.type === 'username') return { type: UserTokenType.UserName, userName: a.username, password: this.env[a.passwordEnv] };
    if (a.type === 'certificate') {
      const pem = fs.readFileSync(a.certificateFile);
      return { type: UserTokenType.Certificate, certificateData: new X509Certificate(pem).raw, privateKey: fs.readFileSync(a.privateKeyFile, 'utf8') };
    }
    return { type: UserTokenType.Anonymous };
  }

  // Connects, reads every node once, then subscribes (or polls). Resolves with { lost }, a promise that settles
  // when the connection is lost.
  async #session() {
    const client = this.client = OPCUAClient.create(this.#clientOptions());
    const lost = new Promise(r => { client.once('connection_lost', r); client.once('close', r); this.stopWaiting = r; });
    await client.connect(this.cfg.endpoint);
    const raw = await client.createSession(this.#identity());
    this.session = readOnlyView(raw, ALLOWED_SESSION_SERVICES);
    this.tracker.live();
    this.log(`${this.id}: connected to ${this.cfg.endpoint}`);
    await this.readAll();
    if (this.cfg.mode === 'poll') {
      this.pollTimer = setInterval(() => this.readAll().catch(e => this.tracker.error('read', e)), this.cfg.pollMs);
    } else {
      const sub = this.subscription = await this.session.createSubscription2({ requestedPublishingInterval: this.cfg.publishingIntervalMs,
        requestedLifetimeCount: 100, requestedMaxKeepAliveCount: 10, maxNotificationsPerPublish: 1000, publishingEnabled: true, priority: 1 });
      for (const s of this.signals) {
        const item = await sub.monitor({ nodeId: s.nodeId, attributeId: AttributeIds.Value },
          { samplingInterval: this.cfg.samplingIntervalMs, queueSize: 10, discardOldest: true }, TimestampsToReturn.Both);
        item.on('changed', dv => this.#emitValue(s, dv));
        item.on('err', e => this.tracker.error('subscribe', e));
      }
    }
    return { lost };   // wrapped: an async function returning the promise itself would wait for it
  }

  // Reads every configured node once (also the poll in "poll" mode). Returns the readings.
  async readAll() {
    if (!this.session) throw new Error('not connected');
    const dvs = await this.session.read(this.signals.map(s => ({ nodeId: s.nodeId, attributeId: AttributeIds.Value })));
    return dvs.map((dv, i) => this.#emitValue(this.signals[i], dv));
  }

  #emitValue(s, dv) {
    const t = (dv.sourceTimestamp ?? dv.serverTimestamp ?? new Date()).getTime();
    const quality = qualityOf(dv.statusCode);
    if (quality === 'bad') this.tracker.error('bad-value', `${s.nodeId}: ${dv.statusCode?.name ?? 'bad'}`);
    let value = plain(dv.value?.value);
    if (s.table) {
      const m = mapState(s.table, value);
      return this.emit({ assetId: s.assetId, t, signal: s.signal, value: quality === 'bad' ? 'unknown' : m.state, unit: null, quality, raw: m.raw });
    }
    if (typeof value === 'number' && s.scale != null) value = value * s.scale + (s.offset ?? 0);
    return this.emit({ assetId: s.assetId, t, signal: s.signal, value, unit: s.unit ?? null, quality });
  }

  // Lists the children of a node (default: the Objects folder), to find node ids when setting up. Read-only.
  async browse(nodeId = 'ns=0;i=85') {
    if (!this.session) throw new Error('not connected');
    const r = await this.session.browse({ nodeId, browseDirection: BrowseDirection.Forward, includeSubtypes: true, resultMask: 63, referenceTypeId: 'HierarchicalReferences' });
    return (r.references ?? []).map(x => ({ nodeId: x.nodeId.toString(), browseName: x.browseName.toString(), name: x.displayName?.text ?? null, nodeClass: NodeClass[x.nodeClass] }));
  }

  async #teardown() {
    clearInterval(this.pollTimer); this.pollTimer = null;
    const { session, client, subscription } = this;
    this.session = null; this.client = null; this.subscription = null;
    const quick = p => Promise.race([Promise.resolve(p).catch(() => {}), new Promise(r => setTimeout(r, 1000))]);
    if (subscription) await quick(subscription.terminate());
    if (session) await quick(session.close());
    if (client) await quick(client.disconnect());
  }

  async close() {
    this.closed = true;
    clearTimeout(this.retryTimer); this.wake?.(); this.stopWaiting?.();
    await this.loop;
    await this.#teardown();
    if (this.tracker.state === 'live') this.tracker.disconnected();
  }
}
