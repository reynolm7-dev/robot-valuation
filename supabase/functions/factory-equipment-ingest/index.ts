import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import {
  normalizeEquipmentEvent, evaluateEventClock, resolveEquipmentEventReferences,
  deriveCycleProductionActual
} from '../../../integrations/equipment-events.mjs';

// Explicit contracts for shared JS functions consumed by the Deno edge runtime.
const resolveEquipmentEventReferencesTyped = resolveEquipmentEventReferences as (event: any, registry: any) => {
  status: string; references: Record<string, any>
};
const deriveCycleProductionActualTyped = deriveCycleProductionActual as (event: any, options: any) => any;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2,'0')).join('');
};

Deno.serve(async request => {
  if (request.method !== 'POST') return json({ error: 'POST required.' }, 405);
  const authorization = request.headers.get('Authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+([A-Za-z0-9-]{50,100})$/);
  if (!tokenMatch) return json({ error: 'Device bearer token required.' }, 401);
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > 1_000_000) return json({ error: 'Event batch exceeds the 1 MB limit.' }, 413);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return json({ error: 'Equipment ingestion is not configured.' }, 503);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const tokenHash = await sha256(tokenMatch[1]);
  const { data: device, error: deviceError } = await admin.from('factory_event_devices')
    .select('id,workspace_id,source_system,asset_canonical_id,status')
    .eq('token_hash', tokenHash).eq('status','active').single();
  if (deviceError || !device) return json({ error: 'Invalid or revoked device token.' }, 401);

  let body: any;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  if (new TextEncoder().encode(JSON.stringify(body)).length > 1_000_000) return json({ error: 'Event batch exceeds the 1 MB limit.' }, 413);
  if (!Array.isArray(body?.events) || body.events.length < 1 || body.events.length > 1000) {
    return json({ error: 'events must be an array containing 1 to 1,000 items.' }, 400);
  }

  const receivedAt = new Date().toISOString();
  const deviceContext = {
    id: device.id, workspaceId: device.workspace_id,
    sourceSystem: device.source_system, assetCanonicalId: device.asset_canonical_id
  };
  const validEvents = [];
  const invalidEvents = [];
  for (let i=0; i<body.events.length; i++) {
    const normalized = normalizeEquipmentEvent(body.events[i], deviceContext, receivedAt);
    if (!normalized.valid || !normalized.event) {
      invalidEvents.push({ index: i, errors: normalized.errors });
      continue;
    }
    validEvents.push(normalized.event);
  }

  const { data: ingest, error: ingestError } = await admin.rpc('factory_equipment_ingest_batch', {
    p_device: device.id, p_events: validEvents, p_received_at: receivedAt
  });
  if (ingestError || !ingest) return json({ error: 'Could not ingest equipment events.' }, 500);

  const { data: workspace, error: workspaceError } = await admin.from('factory_workspaces')
    .select('profile').eq('id', device.workspace_id).single();
  if (workspaceError || !workspace?.profile) return json({ error: 'Factory workspace not found.' }, 500);
  const registry = workspace.profile?.site?.masterData || { entities: [], externalMappings: [] };

  const { data: pending, error: pendingError } = await admin.from('factory_equipment_events')
    .select('id,source_event_id,source_sequence,occurred_at,received_at,event_type,payload,verification_status,processing_status')
    .eq('device_id', device.id).eq('processing_status','accepted')
    .in('verification_status',['pending','pending_clock','pending_mapping','pending_unit','conflict'])
    .order('source_sequence',{ascending:true}).limit(1000);
  if (pendingError) return json({ error: 'Could not load accepted equipment events.' }, 500);

  let verified = 0, pendingCount = 0, informational = 0;
  for (const row of pending || []) {
    const normalized = normalizeEquipmentEvent(row.payload, deviceContext, row.received_at);
    if (!normalized.valid || !normalized.event) {
      await admin.rpc('factory_equipment_commit_event', {
        p_event: row.id, p_verification_status: 'rejected',
        p_normalized: { sourceEventId: row.source_event_id, sourceSequence: row.source_sequence },
        p_error_reason: 'Stored event failed normalization on processing.'
      });
      continue;
    }
    const event = normalized.event;
    if (event.eventType !== 'cycle_completed') {
      await admin.rpc('factory_equipment_commit_event', {
        p_event: row.id, p_verification_status: 'informational',
        p_normalized: { event, note: event.eventType === 'production_counter'
          ? 'Counter readings are captured; counter-delta materialisation is a later release gate.'
          : 'Operational event captured; this event type does not create production quantities.' }
      });
      informational++;
      continue;
    }

    const clock = evaluateEventClock(event, row.received_at);
    const references = resolveEquipmentEventReferencesTyped(event, registry);
    const orderEntity = registry.entities?.find((item: any) =>
      item.canonicalId === references.references.orderCanonicalId && item.entityType === 'production_order');
    let status = 'pending_mapping', actual = null, reason = '';
    if (clock.status !== 'good') {
      status = 'pending_clock';
      reason = 'Device clock is not synchronised within the accepted tolerance.';
    } else if (references.status === 'conflict') {
      status = 'conflict';
      reason = 'One or more external identifiers have conflicting canonical mappings.';
    } else if (references.status !== 'matched') {
      status = 'pending_mapping';
      reason = 'Asset, order, work-centre or operation has not been mapped to a canonical entity.';
    } else if (!orderEntity?.unit) {
      status = 'pending_unit';
      reason = 'The canonical production order does not define an output unit.';
    } else {
      const derived = deriveCycleProductionActualTyped(event, {
        sequenceStatus: 'in_order', clockStatus: clock.status,
        referenceStatus: references.status, references: references.references,
        canonicalUnit: orderEntity.unit, verifiedAt: receivedAt
      });
      status = derived.status;
      actual = derived.actual;
      if (status !== 'verified') reason = status === 'pending_unit'
        ? 'Event unit is unknown or incompatible with the production-order unit.'
        : 'Event did not satisfy production-actual verification rules.';
    }

    const normalizedRecord = {
      event, canonicalReferences: references.references, clockQuality: clock,
      verificationBasis: {
        sequenceStatus: 'in_order', clockStatus: clock.status,
        referenceStatus: references.status, unitStatus: actual ? 'matched' : 'pending'
      }
    };
    const { error: commitError } = await admin.rpc('factory_equipment_commit_event', {
      p_event: row.id, p_verification_status: status, p_normalized: normalizedRecord,
      p_error_reason: reason || null, p_actual: actual
    });
    if (commitError) return json({ error: 'Could not commit event verification.' }, 500);
    if (status === 'verified') verified++;
    else pendingCount++;
  }

  return json({
    device_id: device.id, received: body.events.length, stored_events: ingest.inserted || 0,
    duplicates: ingest.duplicates || 0, sequence_conflicts: ingest.sequence_conflicts || 0,
    invalid: (ingest.invalid || 0) + invalidEvents.length, invalid_events: invalidEvents,
    verified_actuals: verified, pending_verification: pendingCount, informational_events: informational,
    last_sequence: ingest.last_sequence
  });
});
