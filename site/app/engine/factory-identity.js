const rows = value => Array.isArray(value) ? value : [];
const clean = value => String(value ?? '').normalize('NFKC').trim();
const key = value => clean(value).toLocaleLowerCase('en-US');
const defaultId = () => globalThis.crypto?.randomUUID?.() || 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2);

export const CANONICAL_ENTITY_TYPES = Object.freeze([
  'factory', 'site', 'building', 'line', 'cell', 'asset', 'work_centre',
  'product', 'material', 'operation', 'planned_equipment', 'production_order'
]);

export function collectFactoryEntities(profile = {}) {
  const candidates = [];
  const add = (entityType, localRef, name, extra = {}) => {
    if (!clean(localRef) || !clean(name)) return;
    candidates.push({ entityType, localRef: clean(localRef), name: clean(name), ...extra });
  };
  if (profile.id) add('factory', 'factory:' + profile.id, profile.name || 'Factory');
  if (profile.site) add('site', 'site:primary', profile.site.location || (profile.name ? profile.name + ' site' : 'Planned site'));
  if (profile.site?.layout?.footprint?.width > 0 && profile.site?.layout?.footprint?.depth > 0) {
    add('building', 'building:primary', profile.site.buildingName || 'Factory building');
  }
  rows(profile.site?.layout?.zones).forEach((zone, index) => add(
    'cell', zone.id ? 'layout-zone:' + zone.id : 'layout-zone:' + index,
    zone.name || 'Unnamed factory cell', { code: zone.processStepId || null }
  ));
  rows(profile.site?.layout?.lines).forEach((line, index) => add(
    'line', line.id ? 'line:' + line.id : 'line:' + index, line.name || 'Unnamed production line'
  ));
  if (profile.product?.name) add('product', 'product:primary', profile.product.name);
  rows(profile.product?.bom).forEach((item, index) => add(
    'material', item.id ? 'bom:' + item.id : 'bom:' + (item.sku || key(item.name) || index),
    item.name || item.sku || 'Unnamed material', { code: item.sku || null, unit: item.unit || null }
  ));
  rows(profile.processSteps).forEach((step, index) => add(
    'operation', step.id ? 'process-step:' + step.id : 'process-step:' + index,
    step.name || 'Unnamed operation', { code: String(step.order ?? index + 1), unit: 'operation' }
  ));
  rows(profile.product?.equipmentOptions).forEach((item, index) => add(
    'planned_equipment', item.id ? 'equipment-option:' + item.id : 'equipment-option:' + (item.stepId || index) + ':' + key(item.name),
    item.name || 'Unnamed planned equipment', { code: item.stepId || null }
  ));
  rows(profile.site?.assets).forEach((item, index) => add(
    'asset', item.id ? 'asset:' + item.id : 'asset:' + (item.serialNumber || index),
    item.name || item.model || item.serialNumber || 'Unnamed asset',
    { code: item.assetTag || item.serialNumber || null }
  ));
  const operations = profile.site?.operations || {};
  const centres = new Map();
  [...rows(operations.schedule), ...rows(operations.execution), ...rows(operations.workCentreCapacity)].forEach(item => {
    const name = clean(item.workCentre || item.name);
    if (name && !centres.has(key(name))) centres.set(key(name), name);
  });
  centres.forEach(name => add('work_centre', 'work-centre:' + key(name), name));
  rows(operations.orders).forEach((order, index) => add(
    'production_order', order.id ? 'production-order:' + order.id : 'production-order:' + (order.name || index),
    order.name || 'Unnamed production order', { code: order.name || null, unit: order.unit || null }
  ));
  return candidates;
}

export function synchronizeCanonicalEntities(existing = {}, profile = {}, createId = defaultId) {
  const entities = rows(existing.entities).map(item => ({ ...item }));
  const byLocalRef = new Map(entities.map(item => [item.entityType + ':' + item.localRef, item]));
  const now = new Date().toISOString();
  for (const candidate of collectFactoryEntities(profile)) {
    const lookup = candidate.entityType + ':' + candidate.localRef;
    const current = byLocalRef.get(lookup);
    if (current) {
      current.name = candidate.name;
      current.code = candidate.code ?? current.code ?? null;
      current.unit = candidate.unit ?? current.unit ?? null;
      current.updatedAt = now;
      current.status = current.status || 'active';
      continue;
    }
    const entity = {
      canonicalId: 'hal:' + candidate.entityType + ':' + clean(createId()),
      entityType: candidate.entityType,
      localRef: candidate.localRef,
      name: candidate.name,
      code: candidate.code ?? null,
      unit: candidate.unit ?? null,
      status: 'active',
      createdAt: now,
      updatedAt: now
    };
    entities.push(entity);
    byLocalRef.set(lookup, entity);
  }
  return { schemaVersion: 1, entities, externalMappings: rows(existing.externalMappings).map(x => ({ ...x })) };
}

export function validateCanonicalRegistry(registry = {}) {
  const errors = [], entities = rows(registry.entities), mappings = rows(registry.externalMappings);
  const ids = new Set(), localRefs = new Set(), externalKeys = new Set();
  for (const entity of entities) {
    if (!CANONICAL_ENTITY_TYPES.includes(entity.entityType)) errors.push('Unsupported canonical entity type: ' + entity.entityType);
    if (!clean(entity.canonicalId) || !clean(entity.localRef) || !clean(entity.name)) errors.push('Every canonical entity needs an ID, local reference and name.');
    if (ids.has(entity.canonicalId)) errors.push('Canonical IDs must be unique.');
    ids.add(entity.canonicalId);
    const localKey = entity.entityType + ':' + entity.localRef;
    if (localRefs.has(localKey)) errors.push('Local references must be unique within an entity type.');
    localRefs.add(localKey);
  }
  for (const mapping of mappings) {
    if (!CANONICAL_ENTITY_TYPES.includes(mapping.entityType)) errors.push('External mapping has an unsupported entity type.');
    if (!clean(mapping.sourceSystem) || !clean(mapping.externalId) || !clean(mapping.canonicalId)) errors.push('External mappings need a source system, external ID and canonical ID.');
    const target = entities.find(entity => entity.canonicalId === mapping.canonicalId);
    if (!target || target.entityType !== mapping.entityType) errors.push('External mapping target is missing or has a different entity type.');
    const externalKey = [mapping.entityType, key(mapping.sourceSystem), clean(mapping.externalId)].join(':');
    if (externalKeys.has(externalKey)) errors.push('A source-system external ID can map to only one canonical entity of the same type.');
    externalKeys.add(externalKey);
  }
  return { valid: errors.length === 0, errors };
}

export function mapExternalIdentifier(registry = {}, input = {}) {
  const sourceSystem = clean(input.sourceSystem), externalId = clean(input.externalId);
  const entityType = clean(input.entityType), canonicalId = clean(input.canonicalId);
  if (!sourceSystem || !externalId || !canonicalId || !CANONICAL_ENTITY_TYPES.includes(entityType)) {
    return { valid: false, error: 'Choose an entity, source system and external ID.' };
  }
  const target = rows(registry.entities).find(entity => entity.canonicalId === canonicalId);
  if (!target || target.entityType !== entityType) return { valid: false, error: 'The selected canonical entity does not match the mapping type.' };
  const mappings = rows(registry.externalMappings);
  const existing = mappings.find(item => item.entityType === entityType && key(item.sourceSystem) === key(sourceSystem) && item.externalId === externalId);
  if (existing) {
    if (existing.canonicalId === canonicalId) return { valid: true, unchanged: true, registry: { ...registry, externalMappings: mappings }, mapping: existing };
    return { valid: false, conflict: true, error: 'This source external ID is already mapped to a different canonical entity. Resolve the conflict explicitly before changing it.' };
  }
  const mapping = {
    id: 'map:' + clean(input.id || defaultId()),
    entityType, sourceSystem, externalId, canonicalId,
    connectionId: clean(input.connectionId) || null,
    status: 'confirmed',
    createdAt: input.createdAt || new Date().toISOString()
  };
  const next = { ...registry, externalMappings: [...mappings, mapping] };
  const validation = validateCanonicalRegistry(next);
  if (!validation.valid) return { valid: false, error: validation.errors.join(' ') };
  return { valid: true, registry: next, mapping };
}

export function resolveExternalIdentifier(registry = {}, { entityType, sourceSystem, externalId } = {}) {
  const matches = rows(registry.externalMappings).filter(item =>
    item.entityType === entityType && key(item.sourceSystem) === key(sourceSystem) && item.externalId === clean(externalId)
  );
  if (!matches.length) return { status: 'unmatched', canonicalId: null, mapping: null };
  if (matches.length > 1) return { status: 'ambiguous', canonicalId: null, mapping: null };
  const mapping = matches[0];
  const entity = rows(registry.entities).find(item => item.canonicalId === mapping.canonicalId && item.entityType === entityType);
  if (!entity) return { status: 'conflict', canonicalId: null, mapping };
  return { status: 'matched', canonicalId: entity.canonicalId, entity, mapping };
}

const UNIT_DEFINITIONS = {
  each: ['count', 1], unit: ['count', 1], units: ['count', 1], pc: ['count', 1], pcs: ['count', 1], piece: ['count', 1], pieces: ['count', 1],
  kg: ['mass', 1], g: ['mass', 0.001], mg: ['mass', 0.000001], tonne: ['mass', 1000], t: ['mass', 1000],
  l: ['volume', 1], litre: ['volume', 1], litres: ['volume', 1], ml: ['volume', 0.001], m3: ['volume', 1000],
  m: ['length', 1], cm: ['length', 0.01], mm: ['length', 0.001],
  h: ['time', 1], hr: ['time', 1], hour: ['time', 1], hours: ['time', 1], min: ['time', 1 / 60], minute: ['time', 1 / 60], s: ['time', 1 / 3600], sec: ['time', 1 / 3600]
};
const unitKey = value => clean(value).toLocaleLowerCase('en-US');

export function convertUnit(value, fromUnit, toUnit) {
  const amount = Number(value), from = UNIT_DEFINITIONS[unitKey(fromUnit)], to = UNIT_DEFINITIONS[unitKey(toUnit)];
  if (!Number.isFinite(amount) || !from || !to || from[0] !== to[0]) {
    return { valid: false, value: null, reason: 'Unknown units or incompatible dimensions; an explicit engineering-approved conversion is required.' };
  }
  return { valid: true, value: amount * from[1] / to[1], dimension: from[0] };
}
