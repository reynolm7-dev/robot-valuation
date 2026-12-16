import { convertUnit, resolveExternalIdentifier } from '../site/app/engine/factory-identity.js';

export const EQUIPMENT_EVENT_TYPES = Object.freeze([
  'cycle_completed', 'production_counter', 'machine_state', 'alarm', 'quality_result'
]);
const STATES = new Set(['running','idle','stopped','fault','setup','maintenance','unknown']);
const SEVERITIES = new Set(['info','warning','critical']);
const COUNTER_TYPES = new Set(['good','scrap']);
const TELEMETRY_FIELDS = new Set([
  'timestamp','robot_mode','safety_mode','runtime_state','speed_scaling','payload',
  'actual_q','actual_qd','actual_current','joint_temperatures','joint_mode','actual_TCP_pose',
  'actual_main_voltage','actual_robot_voltage','actual_robot_current',
  'actual_digital_input_bits','actual_digital_output_bits','standard_analog_input0',
  'standard_analog_input1','tool_analog_input0'
]);
const clean = value => String(value ?? '').normalize('NFKC').trim();
const iso = value => {
  const d = new Date(value);
  return clean(value) && Number.isFinite(d.getTime()) ? d.toISOString() : null;
};
const quantity = (value, label, errors) => {
  if (value === null || value === undefined || value === '') {
    errors.push(label + ' is required.');
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) errors.push(label + ' must be a non-negative number.');
  return Number.isFinite(n) ? n : null;
};

export function normalizeEquipmentEvent(raw = {}, device = {}, receivedAt = new Date().toISOString()) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { valid: false, errors: ['Event must be an object.'], event: null };
  const eventId = clean(raw.eventId);
  const sequence = Number(raw.sequence);
  const occurredAt = iso(raw.occurredAt);
  const eventType = clean(raw.eventType);
  const clockSyncStatus = clean(raw.clockSyncStatus || 'unknown');
  const clockOffsetMs = raw.clockOffsetMs === null || raw.clockOffsetMs === undefined ? null : Number(raw.clockOffsetMs);
  if (!eventId || eventId.length > 160) errors.push('Event ID is required and must be at most 160 characters.');
  if (!Number.isSafeInteger(sequence) || sequence < 1) errors.push('Event sequence must be a positive safe integer.');
  if (!occurredAt) errors.push('Event timestamp must be valid.');
  if (!EQUIPMENT_EVENT_TYPES.includes(eventType)) errors.push('Unsupported equipment event type.');
  if (!['synced','unsynced','unknown'].includes(clockSyncStatus)) errors.push('Clock sync status is invalid.');
  if (clockOffsetMs !== null && !Number.isFinite(clockOffsetMs)) errors.push('Clock offset must be numeric.');
  if (!clean(device.id) || !clean(device.workspaceId) || !clean(device.assetCanonicalId) || !clean(device.sourceSystem)) {
    errors.push('Registered device, workspace, asset and source-system identity are required.');
  }
  const event = {
    eventId, sequence, occurredAt, receivedAt: iso(receivedAt) || new Date().toISOString(),
    eventType, clockSyncStatus, clockOffsetMs,
    deviceId: clean(device.id), workspaceId: clean(device.workspaceId),
    sourceSystem: clean(device.sourceSystem), assetCanonicalId: clean(device.assetCanonicalId)
  };

  if (eventType === 'cycle_completed') {
    event.orderExternalId = clean(raw.orderExternalId);
    event.workCentreExternalId = clean(raw.workCentreExternalId);
    event.operationExternalId = clean(raw.operationExternalId);
    event.goodQuantity = quantity(raw.goodQuantity, 'Good quantity', errors);
    event.scrapQuantity = quantity(raw.scrapQuantity, 'Scrap quantity', errors);
    event.unit = clean(raw.unit);
    if (!event.orderExternalId || !event.workCentreExternalId || !event.operationExternalId || !event.unit) {
      errors.push('Cycle completion needs order, work-centre and operation IDs plus a unit.');
    }
    if (event.goodQuantity === 0 && event.scrapQuantity === 0) errors.push('Cycle completion must record good or scrap output.');
    if (raw.cycleDurationMs !== undefined) event.cycleDurationMs = quantity(raw.cycleDurationMs, 'Cycle duration', errors);
  } else if (eventType === 'production_counter') {
    event.orderExternalId = clean(raw.orderExternalId);
    event.workCentreExternalId = clean(raw.workCentreExternalId);
    event.operationExternalId = clean(raw.operationExternalId);
    event.counterName = clean(raw.counterName);
    event.counterType = clean(raw.counterType);
    event.counterValue = quantity(raw.counterValue, 'Counter value', errors);
    event.counterEpoch = clean(raw.counterEpoch);
    event.unit = clean(raw.unit);
    if (!event.orderExternalId || !event.workCentreExternalId || !event.operationExternalId ||
        !event.counterName || !COUNTER_TYPES.has(event.counterType) || !event.counterEpoch || !event.unit) {
      errors.push('Production counter needs order/work-centre/operation IDs, counter name/type/epoch and unit.');
    }
  } else if (eventType === 'machine_state') {
    event.state = clean(raw.state);
    if (!STATES.has(event.state)) errors.push('Machine state is unsupported.');
    if (raw.telemetry !== undefined) {
      if (!raw.telemetry || typeof raw.telemetry !== 'object' || Array.isArray(raw.telemetry)) {
        errors.push('Machine telemetry must be an object.');
      } else {
        const telemetry = {};
        for (const [key, value] of Object.entries(raw.telemetry)) {
          if (!TELEMETRY_FIELDS.has(key)) { errors.push('Machine telemetry contains an unsupported field.'); continue; }
          const valid = typeof value === 'boolean' ||
            (typeof value === 'number' && Number.isFinite(value)) ||
            (Array.isArray(value) && value.length <= 12 && value.every(item => typeof item === 'number' && Number.isFinite(item)));
          if (!valid) errors.push('Machine telemetry values must be finite numbers, booleans or numeric vectors.');
          else telemetry[key] = value;
        }
        if (new TextEncoder().encode(JSON.stringify(telemetry)).length > 16000) errors.push('Machine telemetry exceeds 16 KB.');
        event.telemetry = telemetry;
      }
    }
  } else if (eventType === 'alarm') {
    event.alarmCode = clean(raw.alarmCode);
    event.severity = clean(raw.severity);
    event.description = clean(raw.description);
    if (!event.alarmCode || !SEVERITIES.has(event.severity)) errors.push('Alarm needs a code and supported severity.');
  } else if (eventType === 'quality_result') {
    event.orderExternalId = clean(raw.orderExternalId);
    event.workCentreExternalId = clean(raw.workCentreExternalId);
    event.operationExternalId = clean(raw.operationExternalId);
    event.result = clean(raw.result);
    event.sampleQuantity = raw.sampleQuantity === undefined || raw.sampleQuantity === null ? null : quantity(raw.sampleQuantity, 'Sample quantity', errors);
    if (!event.orderExternalId || !event.workCentreExternalId || !event.operationExternalId || !['pass','fail'].includes(event.result)) {
      errors.push('Quality result needs order/work-centre/operation IDs and pass or fail.');
    }
  }
  return { valid: errors.length === 0, errors, event: errors.length ? null : event };
}

export function classifyEventSequence(sequence, lastSequence = null) {
  const seq = Number(sequence);
  if (!Number.isSafeInteger(seq) || seq < 1) return { status: 'invalid', nextSequence: lastSequence };
  if (lastSequence === null || lastSequence === undefined) return { status: 'in_order', nextSequence: seq };
  if (seq === Number(lastSequence) + 1) return { status: 'in_order', nextSequence: seq };
  if (seq > Number(lastSequence) + 1) return { status: 'gap', nextSequence: lastSequence };
  return { status: 'out_of_order', nextSequence: lastSequence };
}

export function evaluateEventClock(event, receivedAt = event?.receivedAt, {
  maxOffsetMs = 5000, futureSkewMs = 300000, maxAgeMs = 7 * 24 * 60 * 60 * 1000
} = {}) {
  const occurred = new Date(event?.occurredAt).getTime();
  const received = new Date(receivedAt).getTime();
  if (!Number.isFinite(occurred) || !Number.isFinite(received)) return { status: 'invalid', offsetMs: null, ageMs: null };
  const offsetMs = event.clockOffsetMs;
  const ageMs = received - occurred;
  if (occurred - received > futureSkewMs) return { status: 'future', offsetMs, ageMs };
  if (ageMs > maxAgeMs) return { status: 'stale', offsetMs, ageMs };
  if (event.clockSyncStatus !== 'synced' || !Number.isFinite(offsetMs) || Math.abs(offsetMs) > maxOffsetMs) {
    return { status: 'unsynced', offsetMs, ageMs };
  }
  return { status: 'good', offsetMs, ageMs };
}

/**
 * @param {Record<string,any>} event
 * @param {Record<string,any>} registry
 * @returns {{status:string,references:{assetCanonicalId:string|null,orderCanonicalId?:string|null,workCentreCanonicalId?:string|null,operationCanonicalId?:string|null}}}
 */
export function resolveEquipmentEventReferences(event, registry = {}) {
  const entities = Array.isArray(registry.entities) ? registry.entities : [];
  const asset = entities.find(item => item.canonicalId === event.assetCanonicalId && item.entityType === 'asset' && item.status !== 'inactive');
  if (!asset) return { status: 'unmatched', references: { assetCanonicalId: null } };
  const references = { assetCanonicalId: asset.canonicalId };
  const fields = [];
  if (event.orderExternalId) fields.push(['orderExternalId','production_order','orderCanonicalId']);
  if (event.workCentreExternalId) fields.push(['workCentreExternalId','work_centre','workCentreCanonicalId']);
  if (event.operationExternalId) fields.push(['operationExternalId','operation','operationCanonicalId']);
  const results = fields.map(([field, entityType, target]) => {
    const result = resolveExternalIdentifier(registry, {
      entityType, sourceSystem: event.sourceSystem, externalId: event[field]
    });
    references[target] = result.canonicalId;
    return result;
  });
  const required = event.eventType === 'cycle_completed' || event.eventType === 'production_counter' || event.eventType === 'quality_result'
    ? ['orderCanonicalId','workCentreCanonicalId','operationCanonicalId'] : [];
  if (required.some(key => !references[key])) {
    return {
      status: results.some(result => ['ambiguous','conflict'].includes(result.status)) ? 'conflict' : 'unmatched',
      references
    };
  }
  if (results.some(result => ['ambiguous','conflict'].includes(result.status))) return { status: 'conflict', references };
  if (results.some(result => result.status !== 'matched')) return { status: 'unmatched', references };
  return { status: 'matched', references };
}

/**
 * @param {Record<string,any>} event
 * @param {{sequenceStatus?:string,clockStatus?:string,referenceStatus?:string,references?:{assetCanonicalId?:string|null,orderCanonicalId?:string|null,workCentreCanonicalId?:string|null,operationCanonicalId?:string|null},canonicalUnit?:string,verifiedAt?:string}} options
 */
export function deriveCycleProductionActual(event, {
  sequenceStatus = 'in_order', clockStatus = 'good', referenceStatus = 'matched',
  references = {}, canonicalUnit, verifiedAt = new Date().toISOString()
} = {}) {
  if (event?.eventType !== 'cycle_completed') return { status: 'not_production_event', actual: null };
  if (sequenceStatus !== 'in_order') return { status: sequenceStatus === 'duplicate' ? 'duplicate' : 'pending_sequence', actual: null };
  if (clockStatus !== 'good') return { status: 'pending_clock', actual: null };
  if (referenceStatus !== 'matched') return { status: referenceStatus === 'conflict' ? 'conflict' : 'pending_mapping', actual: null };
  const unit = clean(canonicalUnit);
  if (!unit) return { status: 'pending_unit', actual: null };
  const good = convertUnit(event.goodQuantity, event.unit, unit);
  const scrap = convertUnit(event.scrapQuantity, event.unit, unit);
  if (!good.valid || !scrap.valid) return { status: 'pending_unit', actual: null };
  if (!references.assetCanonicalId || !references.orderCanonicalId || !references.workCentreCanonicalId || !references.operationCanonicalId) {
    return { status: 'pending_mapping', actual: null };
  }
  if (good.value + scrap.value <= 0) return { status: 'invalid', actual: null };
  return {
    status: 'verified',
    actual: {
      sourceEventId: event.eventId, sourceSequence: event.sequence, deviceId: event.deviceId,
      sourceSystem: event.sourceSystem, assetCanonicalId: references.assetCanonicalId,
      orderCanonicalId: references.orderCanonicalId, workCentreCanonicalId: references.workCentreCanonicalId,
      operationCanonicalId: references.operationCanonicalId, goodQuantity: good.value,
      scrapQuantity: scrap.value, unit, occurredAt: event.occurredAt, verifiedAt
    }
  };
}

export function calculateCounterDelta(previous, current) {
  if (!current || !Number.isFinite(Number(current.value)) || Number(current.value) < 0) {
    return { status: 'invalid', delta: null };
  }
  if (!previous) return { status: 'baseline_required', delta: null };
  if (clean(previous.epoch) !== clean(current.epoch)) return { status: 'counter_reset', delta: null };
  const before = Number(previous.value), after = Number(current.value);
  if (!Number.isFinite(before) || before < 0) return { status: 'invalid', delta: null };
  if (after < before) return { status: 'counter_reset', delta: null };
  if (after === before) return { status: 'no_change', delta: 0 };
  return { status: 'delta', delta: after - before };
}

export function deriveCounterProductionActual(event, {
  previousCounter = null, sequenceStatus = 'in_order', clockStatus = 'good',
  referenceStatus = 'matched', references = {}, canonicalUnit, verifiedAt = new Date().toISOString()
} = {}) {
  if (event?.eventType !== 'production_counter') return { status: 'not_production_event', actual: null };
  if (sequenceStatus !== 'in_order') return { status: sequenceStatus === 'duplicate' ? 'duplicate' : 'pending_sequence', actual: null };
  if (clockStatus !== 'good') return { status: 'pending_clock', actual: null };
  if (referenceStatus !== 'matched') return { status: referenceStatus === 'conflict' ? 'conflict' : 'pending_mapping', actual: null };
  const delta = calculateCounterDelta(previousCounter, { value: event.counterValue, epoch: event.counterEpoch });
  if (delta.status !== 'delta') return { status: delta.status, actual: null };
  const unit = clean(canonicalUnit);
  const converted = convertUnit(delta.delta, event.unit, unit);
  if (!unit || !converted.valid) return { status: 'pending_unit', actual: null };
  if (!references.assetCanonicalId || !references.orderCanonicalId || !references.workCentreCanonicalId || !references.operationCanonicalId) {
    return { status: 'pending_mapping', actual: null };
  }
  return {
    status: 'verified',
    actual: {
      sourceEventId: event.eventId, sourceSequence: event.sequence, deviceId: event.deviceId,
      sourceSystem: event.sourceSystem, assetCanonicalId: references.assetCanonicalId,
      orderCanonicalId: references.orderCanonicalId, workCentreCanonicalId: references.workCentreCanonicalId,
      operationCanonicalId: references.operationCanonicalId,
      goodQuantity: event.counterType === 'good' ? converted.value : 0,
      scrapQuantity: event.counterType === 'scrap' ? converted.value : 0,
      unit, occurredAt: event.occurredAt, verifiedAt
    }
  };
}
