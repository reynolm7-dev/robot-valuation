// Halberd Connect gateway: runs several read-only connectors on the factory's PC (a Universal Robots arm, OPC UA
// servers, MQTT brokers) and sends what they read through the same outbox as the UR monitor: buffered on disk while
// the internet is down, sent outgoing-only over HTTPS when it's back. For a single UR arm, agent.mjs alone still does
// the same job as before.
//
// Usage: node monitor/gateway.mjs --config C:\halberd\gateway.json
// Config: { "site": "short-name", "dir": "C:\\halberd\\data", "ingestUrl": "...", "anonKey": "...", "siteToken": "...",
//   "uploadReadings": true, "readingsEverySeconds": 60, "maxReadingsPerFile": 2000, "maxReadingFiles": 2000,
//   "healthEveryMinutes": 60, "connectors": [ { "kind": "ur", ... }, { "kind": "opcua", ... }, { "kind": "mqtt", ... } ] }
// See connectors/example.config.json and the Connectors section of README.md.
// uploadReadings: readings files are sent with everything else. Halberd keeps them 7 days, within 10 MB a site a day
// (batches past that are skipped, never blocking summaries). Set it false to keep readings on this PC only.
// A batch goes every readingsEverySeconds or every maxReadingsPerFile readings, whichever comes first.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { Outbox, supabasePoster } from './outbox.mjs';
import { ReadingBuffer, Uploader } from './connectors/buffer.mjs';
import { connectorHealth } from './connectors/connector.mjs';

export const GATEWAY_VERSION = '0.1.0';
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

// Loads only the connector modules a config uses, so a UR-only gateway never loads node-opcua or mqtt.
export async function createConnector(c, { site, dir, log, env }) {
  if (c.kind === 'ur') {
    const { UrConnector } = await import('./connectors/ur.mjs');
    // The gateway sends the shared outbox itself, so the UR monitor inside it doesn't upload on its own.
    const { ingestUrl, anonKey, siteToken, ...own } = c;
    return new UrConnector({ site, dir, ...own }, { log });
  }
  if (c.kind === 'opcua') { const { OpcUaConnector } = await import('./connectors/opcua.mjs'); return new OpcUaConnector(c, { log, env }); }
  if (c.kind === 'mqtt') { const { MqttConnector } = await import('./connectors/mqtt.mjs'); return new MqttConnector(c, { log, env }); }
  if (c.kind === 'mtconnect') { const { MtConnectConnector } = await import('./connectors/mtconnect.mjs'); const x = new MtConnectConnector(c, { log }); if (x.problems.length) log(`${x.id} needs setup and reads nothing until it is put right: ${x.problems.join('; ')}`); return x; }
  throw new Error(`connector kind "${c.kind}" is not known (ur, opcua, mqtt, mtconnect)`);
}

export class Gateway {
  // connectors: already-made connectors (tests); otherwise made from cfg.connectors by start().
  constructor(cfg, { log = console.log, post, connectors, env = process.env } = {}) {
    this.cfg = { readingsEverySeconds: 60, maxReadingsPerFile: 2000, maxReadingFiles: 2000, healthEveryMinutes: 60, uploadReadings: true, ...cfg };
    Object.assign(this, { log, env, connectors: connectors ?? null });
    this.outbox = new Outbox(this.cfg.dir);
    this.buffer = new ReadingBuffer(this.outbox, { site: this.cfg.site, maxPerFile: this.cfg.maxReadingsPerFile, maxFiles: this.cfg.maxReadingFiles });
    const p = post ?? (this.cfg.ingestUrl ? supabasePoster(this.cfg) : null);
    const kinds = this.cfg.uploadReadings ? undefined : ['summary', 'event', 'status'];
    this.uploader = new Uploader(this.outbox, p, { kinds, log });
  }

  async start() {
    if (!this.connectors) {
      const ids = new Set();
      this.connectors = [];
      for (const c of this.cfg.connectors ?? []) {
        if (ids.has(c.id)) throw new Error(`two connectors are called "${c.id}"`);
        ids.add(c.id);
        this.connectors.push(await createConnector(c, { site: this.cfg.site, dir: this.cfg.dir, log: this.log, env: this.env }));
      }
    }
    for (const c of this.connectors) if (!c.selfBuffered) c.onData(r => this.buffer.add(c, r));
    this.log(`Halberd gateway ${GATEWAY_VERSION}: ${this.connectors.map(c => `${c.kind}:${c.id}`).join(', ') || 'no connectors'}${this.uploader.post ? ', uploading to Halberd' : ', offline mode'}`);
    this.outbox.put(`status-${stamp(Date.now())}-gateway-start.json`, { v: 1, site: this.cfg.site, agent: { kind: 'gateway', version: GATEWAY_VERSION, node: process.version, platform: process.platform },
      connectors: this.connectors.map(c => ({ id: c.id, kind: c.kind })) });
    this.writeTimer = setInterval(() => this.#safe(() => this.buffer.writeAll()), this.cfg.readingsEverySeconds * 1000);
    this.flushTimer = setInterval(() => this.flush(), 60_000);
    this.healthTimer = setInterval(() => this.#safe(() => this.reportHealth()), this.cfg.healthEveryMinutes * 60_000);
    await Promise.all(this.connectors.map(c => c.connect().catch(e => { c.tracker?.error('connect', e); this.log(`${c.id}: ${e.message}`); })));
    this.flush();
  }

  #safe(f) { try { return f(); } catch (e) { this.log(`gateway: ${e.message}`); } }

  // The health of every connector, plus the buffer and the upload.
  connectorHealth(now = Date.now()) {
    return { ...connectorHealth(this.connectors ?? [], now), buffer: this.buffer.stats(),
      upload: { configured: !!this.uploader.post, uploadReadings: !!this.cfg.uploadReadings, waiting: this.outbox.pending(this.uploader.kinds).length, failures: this.uploader.failures, lastError: this.uploader.lastError } };
  }

  // A status file with the health summary, sent like the rest (hourly and at shutdown).
  reportHealth(now = Date.now()) {
    return this.outbox.put(`status-${stamp(now)}-health.json`, { v: 1, site: this.cfg.site, agent: { kind: 'gateway', version: GATEWAY_VERSION }, health: this.connectorHealth(now) });
  }

  async flush(now = Date.now()) {
    this.buffer.writeAll();
    return this.uploader.flush(now);
  }

  async stop() {
    clearInterval(this.writeTimer); clearInterval(this.flushTimer); clearInterval(this.healthTimer);
    await Promise.all((this.connectors ?? []).map(c => c.close().catch(e => this.log(`${c.id}: ${e.message}`))));
    this.buffer.writeAll();
    this.reportHealth();
    this.uploader.retryAt = 0;
    while (this.uploader.flushing) await new Promise(r => setTimeout(r, 100));
    await this.uploader.flush();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: a } = parseArgs({ options: { config: { type: 'string' }, health: { type: 'boolean' } } });
  if (!a.config) { console.error('Usage: node monitor/gateway.mjs --config gateway.json'); process.exit(1); }
  const cfg = JSON.parse(fs.readFileSync(a.config, 'utf8'));
  cfg.dir ??= 'monitor/runs/gateway';
  cfg.site ??= 'unnamed';
  const g = new Gateway(cfg, { log: m => console.log(`${new Date().toISOString().slice(0, 19)} ${m}`) });
  let stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await g.stop(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  await g.start();
  if (a.health) { setTimeout(() => { console.log(JSON.stringify(g.connectorHealth(), null, 2)); stop(); }, 10_000); }
}
