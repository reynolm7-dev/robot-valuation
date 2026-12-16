import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  sanitizeRtdeTelemetry, mapRuntimeState, shouldEmitMachineState,
  createRtdeMachineStateEvent, PersistentEventSpool, postEventBatch
} from './factory-connect.mjs';

const device = {
  id: '12345678-1234-4234-8234-123456789012',
  workspaceId: '22345678-1234-4234-8234-123456789012',
  assetCanonicalId: 'asset:ur5e-01',
  sourceSystem: 'universal_robots_rtde'
};

test('maps only known stable RTDE runtime states', () => {
  assert.equal(mapRuntimeState({ runtime_state: 2 }), 'running');
  assert.equal(mapRuntimeState({ runtime_state: 1 }), 'idle');
  assert.equal(mapRuntimeState({ runtime_state: 4 }), 'idle');
  assert.equal(mapRuntimeState({ runtime_state: 3 }), 'unknown');
  assert.equal(mapRuntimeState({}), 'unknown');
});

test('emits on state transitions and bounded heartbeat intervals', () => {
  assert.equal(shouldEmitMachineState('idle', 'running', 1000, 1001, 10000), true);
  assert.equal(shouldEmitMachineState('running', 'running', 1000, 10999, 10000), false);
  assert.equal(shouldEmitMachineState('running', 'running', 1000, 11000, 10000), true);
});

test('sanitizes RTDE telemetry to an explicit finite-value allowlist', () => {
  assert.deepEqual(sanitizeRtdeTelemetry({
    runtime_state: 2, actual_q: [1,2,3,4,5,6], payload: 12.5,
    ignored_secret: 'never persist', actual_TCP_pose: [1,NaN,3,4,5,6],
    standard_analog_input0: Infinity
  }), { runtime_state: 2, actual_q: [1,2,3,4,5,6], payload: 12.5 });
});

test('creates a validated, canonical machine-state event without production quantities', () => {
  const event = createRtdeMachineStateEvent({ runtime_state: 2, speed_scaling: 0.8 }, device, 7,
    new Date('2026-12-15T12:00:00.000Z'));
  assert.equal(event.eventId, 'ur-rtde:' + device.id + ':7');
  assert.equal(event.sequence, 7);
  assert.equal(event.eventType, 'machine_state');
  assert.equal(event.state, 'running');
  assert.equal(event.assetCanonicalId, device.assetCanonicalId);
  assert.equal(event.clockSyncStatus, 'unknown');
  assert.deepEqual(event.telemetry, { runtime_state: 2, speed_scaling: 0.8 });
  assert.equal('goodQuantity' in event, false);
});

test('spool persists ordered events and only removes acknowledged IDs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'halberd-factory-connect-'));
  try {
    const spool = await new PersistentEventSpool(dir).open();
    const first = createRtdeMachineStateEvent({ runtime_state: 2 }, device, 1);
    const second = createRtdeMachineStateEvent({ runtime_state: 1 }, device, 2);
    await spool.enqueue(first);
    await spool.enqueue(second);
    assert.equal(spool.nextSequence(), 3);
    await spool.acknowledge([first.eventId]);
    assert.deepEqual((await spool.read()).map(event => event.eventId), [second.eventId]);
    await spool.close();

    const reopened = await new PersistentEventSpool(dir).open();
    assert.equal(reopened.nextSequence(), 3);
    assert.deepEqual((await reopened.read()).map(event => event.sequence), [2]);
    await reopened.close();
    assert.match(await readFile(join(dir, 'state.json'), 'utf8'), /"lastSequence":2/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('spool prevents two bridge processes from sharing one queue', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'halberd-factory-connect-lock-'));
  const first = await new PersistentEventSpool(dir).open();
  try {
    await assert.rejects(() => new PersistentEventSpool(dir).open(), /already using this spool/);
  } finally {
    await first.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('posts event batches with the device bearer token and rejects non-success responses', async () => {
  let request;
  const result = await postEventBatch({
    endpoint: 'https://example.supabase.co/functions/v1/factory-equipment-ingest',
    token: 'device-token', apiKey: 'sb_publishable_test',
    events: [{ eventId: 'one' }],
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ stored_events: 1, invalid: 0 }) };
    }
  });
  assert.equal(result.stored_events, 1);
  assert.equal(request.options.headers.authorization, 'Bearer device-token');
  assert.equal(request.options.headers.apikey, 'sb_publishable_test');
  assert.equal(JSON.parse(request.options.body).events.length, 1);
  await assert.rejects(() => postEventBatch({
    endpoint: 'https://example.supabase.co/functions/v1/factory-equipment-ingest',
    token: 'device-token', apiKey: 'sb_publishable_test', events: [{ eventId: 'two' }],
    fetchImpl: async () => ({ ok: false, status: 503 })
  }), /HTTP 503/);
  await assert.rejects(() => postEventBatch({
    endpoint: 'https://example.supabase.co/functions/v1/factory-equipment-ingest',
    token: 'device-token', apiKey: 'sb_publishable_test', events: [{ eventId: 'three' }],
    fetchImpl: async () => ({ ok: true, json: async () => ({ stored_events: 0, duplicates: 0, sequence_conflicts: 1, invalid: 0 }) })
  }), /local spool was retained/);
});
