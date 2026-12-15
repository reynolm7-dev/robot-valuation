// Read-only Universal Robots RTDE -> Halberd Factory Connect bridge.
// Streams machine-state and telemetry observations to the canonical equipment-event
// ingestion endpoint. It never writes to the robot and never invents production quantities.
import { open, mkdir, readFile, rename, rm, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { RtdeClient, DEFAULT_FIELDS } from './rtde.mjs';
import { normalizeEquipmentEvent } from '../integrations/equipment-events.mjs';

const TELEMETRY_FIELDS = Object.freeze([
  'timestamp', 'robot_mode', 'safety_mode', 'runtime_state', 'speed_scaling', 'payload',
  'actual_q', 'actual_qd', 'actual_current', 'joint_temperatures', 'joint_mode',
  'actual_TCP_pose', 'actual_main_voltage', 'actual_robot_voltage', 'actual_robot_current',
  'actual_digital_input_bits', 'actual_digital_output_bits', 'standard_analog_input0',
  'standard_analog_input1', 'tool_analog_input0'
]);

const finiteValue = value => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) {
    if (value.length > 12 || !value.every(item => typeof item === 'number' && Number.isFinite(item))) return null;
    return value;
  }
  if (typeof value === 'boolean') return value;
  return null;
};

export function sanitizeRtdeTelemetry(sample = {}) {
  const telemetry = {};
  for (const field of TELEMETRY_FIELDS) {
    if (!Object.hasOwn(sample, field)) continue;
    const value = finiteValue(sample[field]);
    if (value !== null) telemetry[field] = value;
  }
  return telemetry;
}

// RTDE runtime_state: PLAYING=2; STOPPED=1 and PAUSED=4.
// Transition states are deliberately reported as unknown rather than guessed.
export function mapRuntimeState(sample = {}) {
  const value = Number(sample.runtime_state);
  if (value === 2) return 'running';
  if (value === 1 || value === 4) return 'idle';
  return 'unknown';
}

export function shouldEmitMachineState(previousState, currentState, lastEmittedAt, now, heartbeatMs = 10000) {
  if (previousState !== currentState) return true;
  return !Number.isFinite(lastEmittedAt) || now - lastEmittedAt >= heartbeatMs;
}

export function createRtdeMachineStateEvent(sample, device, sequence, now = new Date()) {
  const occurredAt = now.toISOString();
  const raw = {
    eventId: `ur-rtde:${device.id}:${sequence}`,
    sequence,
    occurredAt,
    eventType: 'machine_state',
    state: mapRuntimeState(sample),
    clockSyncStatus: 'unknown',
    telemetry: sanitizeRtdeTelemetry(sample)
  };
  const normalized = normalizeEquipmentEvent(raw, device, occurredAt);
  if (!normalized.valid) throw new Error('RTDE observation failed event validation: ' + normalized.errors.join(' '));
  return normalized.event;
}

async function atomicWrite(path, content) {
  const temp = path + '.tmp-' + process.pid;
  const handle = await open(temp, 'w', 0o600);
  try { await handle.writeFile(content, 'utf8'); await handle.sync(); }
  finally { await handle.close(); }
  await rename(temp, path);
}

export class PersistentEventSpool {
  constructor(directory) {
    this.directory = directory;
    this.queuePath = join(directory, 'events.ndjson');
    this.statePath = join(directory, 'state.json');
    this.lockPath = join(directory, 'bridge.lock');
    this.lastSequence = 0;
    this.lock = null;
  }

  async open() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await chmod(this.directory, 0o700);
    try {
      this.lock = await open(this.lockPath, 'wx', 0o600);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const owner = Number((await readFile(this.lockPath, 'utf8').catch(() => '')).trim());
      let ownerAlive = Number.isSafeInteger(owner) && owner > 0;
      if (ownerAlive) {
        try { process.kill(owner, 0); }
        catch (probeError) { if (probeError.code === 'ESRCH') ownerAlive = false; }
      } else ownerAlive = false;
      if (ownerAlive) throw new Error('A Factory Connect bridge is already using this spool directory.');
      await rm(this.lockPath, { force: true });
      this.lock = await open(this.lockPath, 'wx', 0o600).catch(retryError => {
        if (retryError.code === 'EEXIST') throw new Error('A Factory Connect bridge is already using this spool directory.');
        throw retryError;
      });
    }
    await this.lock.writeFile(String(process.pid), 'utf8');
    await this.lock.sync();
    try {
      const state = JSON.parse(await readFile(this.statePath, 'utf8').catch(error => error.code === 'ENOENT' ? '{}' : Promise.reject(error)));
      this.lastSequence = Number.isSafeInteger(state.lastSequence) && state.lastSequence >= 0 ? state.lastSequence : 0;
      const queued = await this.read();
      for (const event of queued) this.lastSequence = Math.max(this.lastSequence, event.sequence);
      return this;
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  nextSequence() { return this.lastSequence + 1; }

  async read() {
    const content = await readFile(this.queuePath, 'utf8').catch(error => error.code === 'ENOENT' ? '' : Promise.reject(error));
    return content.split('\n').filter(Boolean).map(line => {
      try { return JSON.parse(line); }
      catch { throw new Error('Factory Connect spool contains a corrupt event line; refusing to discard it.'); }
    });
  }

  async enqueue(event) {
    if (event.sequence !== this.nextSequence()) throw new Error('Event sequence is not the next durable sequence.');
    const handle = await open(this.queuePath, 'a', 0o600);
    try { await handle.writeFile(JSON.stringify(event) + '\n', 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    this.lastSequence = event.sequence;
    await atomicWrite(this.statePath, JSON.stringify({ lastSequence: this.lastSequence }) + '\n');
  }

  async acknowledge(eventIds) {
    const acknowledged = new Set(eventIds);
    const remaining = (await this.read()).filter(event => !acknowledged.has(event.eventId));
    await atomicWrite(this.queuePath, remaining.map(event => JSON.stringify(event)).join('\n') + (remaining.length ? '\n' : ''));
  }

  async close() {
    try { await this.lock?.close(); } catch { /* already closed */ }
    this.lock = null;
    try { await rm(this.lockPath, { force: true }); } catch { /* best effort */ }
  }
}

function validateConfig(env = process.env) {
  const required = ['HALBERD_RTDE_HOST','HALBERD_FACTORY_CONNECT_URL','HALBERD_DEVICE_ID',
    'HALBERD_WORKSPACE_ID','HALBERD_ASSET_CANONICAL_ID','HALBERD_DEVICE_TOKEN','HALBERD_SUPABASE_PUBLISHABLE_KEY'];
  const missing = required.filter(key => !String(env[key] || '').trim());
  if (missing.length) throw new Error('Missing required environment variables: ' + missing.join(', '));
  const endpoint = new URL(env.HALBERD_FACTORY_CONNECT_URL);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Factory Connect endpoint must be an HTTPS URL without embedded credentials or fragments.');
  }
  if (!endpoint.pathname.endsWith('/functions/v1/factory-equipment-ingest')) {
    throw new Error('Factory Connect URL must target /functions/v1/factory-equipment-ingest.');
  }
  if (!/^[0-9a-f-]{36}$/i.test(env.HALBERD_DEVICE_ID) || !/^[0-9a-f-]{36}$/i.test(env.HALBERD_WORKSPACE_ID)) {
    throw new Error('Device and workspace IDs must be UUIDs.');
  }
  if (!/^[A-Za-z0-9-]{50,100}$/.test(env.HALBERD_DEVICE_TOKEN)) throw new Error('Device token format is invalid.');
  const hz = Number(env.HALBERD_RTDE_HZ || 10);
  const port = Number(env.HALBERD_RTDE_PORT || 30004);
  const heartbeatMs = Number(env.HALBERD_HEARTBEAT_MS || 10000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('HALBERD_RTDE_PORT must be an integer from 1 to 65535.');
  if (!Number.isFinite(hz) || hz < 1 || hz > 125) throw new Error('HALBERD_RTDE_HZ must be between 1 and 125.');
  if (!Number.isFinite(heartbeatMs) || heartbeatMs < 1000 || heartbeatMs > 300000) throw new Error('HALBERD_HEARTBEAT_MS must be between 1000 and 300000.');
  return {
    host: env.HALBERD_RTDE_HOST,
    port,
    hz,
    heartbeatMs,
    endpoint: endpoint.toString(),
    device: {
      id: env.HALBERD_DEVICE_ID,
      workspaceId: env.HALBERD_WORKSPACE_ID,
      assetCanonicalId: env.HALBERD_ASSET_CANONICAL_ID,
      sourceSystem: env.HALBERD_SOURCE_SYSTEM || 'universal_robots_rtde'
    },
    token: env.HALBERD_DEVICE_TOKEN,
    apiKey: env.HALBERD_SUPABASE_PUBLISHABLE_KEY,
    spoolDirectory: env.HALBERD_RTDE_SPOOL_DIR || join(os.homedir(), '.halberd', 'factory-connect', env.HALBERD_DEVICE_ID)
  };
}

export async function postEventBatch({ endpoint, token, apiKey, events, fetchImpl = fetch }) {
  if (!events.length) return { accepted: 0 };
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, apikey: apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ events }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('Factory Connect ingestion returned HTTP ' + response.status + '.');
  const result = await response.json();
  const stored = Number(result.stored_events ?? result.inserted ?? 0);
  const duplicates = Number(result.duplicates || 0);
  if (Number(result.invalid || 0) > 0 || Number(result.sequence_conflicts || 0) > 0 ||
      stored + duplicates !== events.length) {
    throw new Error('Factory Connect did not durably accept the complete event batch; the local spool was retained.');
  }
  return result;
}

export async function runFactoryConnect(config = validateConfig()) {
  const spool = await new PersistentEventSpool(config.spoolDirectory).open();
  let stopped = false, client = null, previousState = null, lastEmittedAt = 0, processing = Promise.resolve();
  let flushInFlight = null;
  const stop = () => { stopped = true; client?.sock?.destroy(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  const flush = async () => {
    if (flushInFlight) return flushInFlight;
    flushInFlight = (async () => {
      const batch = (await spool.read()).slice(0, 100);
      if (!batch.length) return;
      try {
        await postEventBatch({ endpoint: config.endpoint, token: config.token, apiKey: config.apiKey, events: batch });
        await spool.acknowledge(batch.map(event => event.eventId));
      } catch (error) {
        process.stderr.write('[factory-connect] queued for retry: ' + error.message + '\n');
      }
    })();
    try { await flushInFlight; } finally { flushInFlight = null; }
  };

  try {
    while (!stopped) {
      client = new RtdeClient(config.host, { port: config.port });
      client.on('error', error => process.stderr.write('[factory-connect] RTDE: ' + error.message + '\n'));
      client.on('message', message => process.stderr.write('[factory-connect] controller: ' + message + '\n'));
      try {
        await client.connect();
        const controller = await client.negotiate();
        const setup = await client.setupOutputs([...DEFAULT_FIELDS], config.hz);
        process.stdout.write('[factory-connect] connected to UR controller ' +
          [controller.major,controller.minor,controller.bugfix].join('.') +
          '; streaming ' + setup.fields.length + ' fields' +
          (setup.missing.length ? '; unavailable: ' + setup.missing.join(',') : '') + '\n');

        const closed = new Promise(resolve => client.once('close', resolve));
        client.on('data', sample => {
          processing = processing.then(async () => {
            const now = Date.now(), state = mapRuntimeState(sample);
            if (!shouldEmitMachineState(previousState, state, lastEmittedAt, now, config.heartbeatMs)) return;
            const event = createRtdeMachineStateEvent(sample, config.device, spool.nextSequence(), new Date(now));
            await spool.enqueue(event);
            previousState = state;
            lastEmittedAt = now;
            await flush();
          }).catch(error => process.stderr.write('[factory-connect] event pipeline: ' + error.message + '\n'));
        });
        await client.start();
        await closed;
      } catch (error) {
        process.stderr.write('[factory-connect] connection failed: ' + error.message + '\n');
      } finally {
        try { await client.close(); } catch { /* socket may already be closed */ }
        client = null;
      }
      if (!stopped) await new Promise(resolve => setTimeout(resolve, 3000));
    }
  } finally {
    await processing;
    await flush();
    await spool.close();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runFactoryConnect().catch(error => {
    process.stderr.write('[factory-connect] ' + error.message + '\n');
    process.exitCode = 1;
  });
}
