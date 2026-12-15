// The lifecycle-side factory profile. This is deliberately separate from model.mjs, which is the
// operational projection built from connected/simulated equipment data. Keep this module pure so the
// same contract can be used by the browser, API and migration tests.
export const FACTORY_PROFILE_SCHEMA_VERSION = 1;

export const FACTORY_STATUSES = Object.freeze(['planned', 'in_progress', 'connected']);
export const MANUFACTURING_STAGES = Object.freeze(['pre_production', 'pilot_production', 'scaling', 'established']);
export const DEMAND_PERIODS = Object.freeze(['hour', 'day', 'week', 'month', 'year']);
export const ASSUMPTION_SOURCES = Object.freeze(['user', 'document', 'benchmark']);
export const ASSUMPTION_CONFIDENCE = Object.freeze(['low', 'medium', 'high']);
export const ASSUMPTION_BASES = Object.freeze(['assumption', 'measured', 'derived', 'estimated']);

const EDITABLE_FIELDS = new Set([
  'name', 'industry', 'manufacturingStage', 'targetLaunchDate', 'product', 'demand',
  'operatingCalendar', 'budget', 'site', 'processSteps', 'assumptions', 'status'
]);

const clone = value => structuredClone(value);
const nonBlank = value => typeof value === 'string' && value.trim().length > 0;
const finitePositive = value => Number.isFinite(value) && value > 0;
const snapshotOf = profile => Object.fromEntries([
  'name', 'industry', 'manufacturingStage', 'targetLaunchDate', 'product', 'demand',
  'operatingCalendar', 'budget', 'site', 'processSteps', 'assumptions', 'status'
].map(key => [key, clone(profile[key])]));

// IDs and timestamps are supplied by the caller so that the domain module has no browser or database dependency.
export function createFactoryProfile({ id, name, at, by = null } = {}) {
  if (!nonBlank(id)) throw new TypeError('A stable factory profile id is required');
  if (!nonBlank(name)) throw new TypeError('A factory name is required');
  if (!nonBlank(at)) throw new TypeError('A creation timestamp is required');

  return {
    schemaVersion: FACTORY_PROFILE_SCHEMA_VERSION,
    id: id.trim(),
    name: name.trim(),
    status: 'planned',
    industry: null,
    manufacturingStage: null,
    targetLaunchDate: null,
    product: null,
    demand: null,
    operatingCalendar: null,
    budget: null,
    site: { status: 'not_selected', location: null, constraints: [] },
    processSteps: [],
    assumptions: [],
    version: 1,
    history: [],
    createdAt: at,
    createdBy: by,
    updatedAt: at,
    updatedBy: by
  };
}

// A revision replaces explicitly supplied top-level fields. It never silently deep-merges nested commercial or
// engineering assumptions, and it retains the previous version as an immutable snapshot.
export function reviseFactoryProfile(profile, changes, { at, by = null } = {}) {
  if (!profile || profile.schemaVersion !== FACTORY_PROFILE_SCHEMA_VERSION) {
    throw new TypeError('Unsupported or missing factory profile schema version');
  }
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
    throw new TypeError('Profile changes must be an object');
  }
  if (!nonBlank(at)) throw new TypeError('A revision timestamp is required');

  const keys = Object.keys(changes);
  const unknown = keys.filter(key => !EDITABLE_FIELDS.has(key));
  if (unknown.length) throw new TypeError(`Fields cannot be changed through a profile revision: ${unknown.join(', ')}`);

  const next = clone(profile);
  next.history.push({
    version: profile.version,
    savedAt: profile.updatedAt,
    savedBy: profile.updatedBy,
    snapshot: snapshotOf(profile)
  });
  for (const key of keys) next[key] = clone(changes[key]);
  next.version = profile.version + 1;
  next.updatedAt = at;
  next.updatedBy = by;
  return next;
}

export function validateFactoryProfile(profile, { allowIncomplete = true } = {}) {
  const errors = [];
  const warnings = [];
  const missing = (field, message) => (allowIncomplete ? warnings : errors).push({ field, message });
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return { valid: false, errors: [{ field: 'profile', message: 'A factory profile is required' }], warnings };
  }

  if (profile.schemaVersion !== FACTORY_PROFILE_SCHEMA_VERSION) {
    errors.push({ field: 'schemaVersion', message: 'Unsupported factory profile schema version' });
  }
  if (!nonBlank(profile.id)) errors.push({ field: 'id', message: 'A stable profile id is required' });
  if (!nonBlank(profile.name)) errors.push({ field: 'name', message: 'A factory name is required' });
  if (!FACTORY_STATUSES.includes(profile.status)) errors.push({ field: 'status', message: 'Choose a supported factory status' });
  if (profile.industry == null || profile.industry === '') missing('industry', 'Industry has not been specified');
  else if (!nonBlank(profile.industry)) errors.push({ field: 'industry', message: 'Industry must be a non-empty label' });
  if (profile.manufacturingStage != null && !MANUFACTURING_STAGES.includes(profile.manufacturingStage)) {
    errors.push({ field: 'manufacturingStage', message: 'Choose a supported manufacturing stage' });
  }
  if (!profile.product) missing('product', 'The product being manufactured has not been described');
  else if (!nonBlank(profile.product.name)) errors.push({ field: 'product.name', message: 'Product name is required' });

  if (profile.demand == null) missing('demand', 'Production demand has not been specified');
  else {
    if (!finitePositive(profile.demand.quantity)) errors.push({ field: 'demand.quantity', message: 'Demand quantity must be greater than zero' });
    if (!nonBlank(profile.demand.unit)) errors.push({ field: 'demand.unit', message: 'Demand must include a unit, such as units or parts' });
    if (!DEMAND_PERIODS.includes(profile.demand.period)) errors.push({ field: 'demand.period', message: 'Demand must include a supported time basis' });
  }

  if (!Array.isArray(profile.processSteps)) errors.push({ field: 'processSteps', message: 'Process steps must be a list' });
  else {
    if (profile.processSteps.length === 0) missing('processSteps', 'No production process steps have been defined');
    const ids = new Set(), orders = new Set();
    for (const [index, step] of profile.processSteps.entries()) {
      const prefix = `processSteps[${index}]`;
      if (!step || typeof step !== 'object') { errors.push({ field: prefix, message: 'Process step must be a record' }); continue; }
      if (!nonBlank(step.id)) errors.push({ field: `${prefix}.id`, message: 'Process step needs a stable id' });
      else if (ids.has(step.id)) errors.push({ field: `${prefix}.id`, message: 'Process step ids must be unique' });
      else ids.add(step.id);
      if (!Number.isInteger(step.order) || step.order < 1) errors.push({ field: `${prefix}.order`, message: 'Process step order must be a positive integer' });
      else if (orders.has(step.order)) errors.push({ field: `${prefix}.order`, message: 'Process step order values must be unique' });
      else orders.add(step.order);
      if (!nonBlank(step.name)) errors.push({ field: `${prefix}.name`, message: 'Process step name is required' });
      if (step.cycleTimeSeconds != null && !finitePositive(step.cycleTimeSeconds)) {
        errors.push({ field: `${prefix}.cycleTimeSeconds`, message: 'Cycle time must be greater than zero seconds' });
      }
      if (step.yieldPercent != null && (!Number.isFinite(step.yieldPercent) || step.yieldPercent <= 0 || step.yieldPercent > 100)) {
        errors.push({ field: `${prefix}.yieldPercent`, message: 'Yield must be greater than 0 and no more than 100 percent' });
      }
      if (step.assumptionSource != null && !ASSUMPTION_SOURCES.includes(step.assumptionSource)) {
        errors.push({ field: `${prefix}.assumptionSource`, message: 'Process-step source must be user, document or benchmark' });
      }
    }
  }

  if (!Array.isArray(profile.assumptions)) errors.push({ field: 'assumptions', message: 'Assumptions must be a list' });
  else {
    const ids = new Set();
    for (const [index, item] of profile.assumptions.entries()) {
      const prefix = `assumptions[${index}]`;
      if (!item || typeof item !== 'object') { errors.push({ field: prefix, message: 'Assumption must be a record' }); continue; }
      if (!nonBlank(item.id)) errors.push({ field: `${prefix}.id`, message: 'Assumption needs a stable id' });
      else if (ids.has(item.id)) errors.push({ field: `${prefix}.id`, message: 'Assumption ids must be unique' });
      else ids.add(item.id);
      if (!nonBlank(item.subject)) errors.push({ field: `${prefix}.subject`, message: 'Assumption subject is required' });
      if (item.value == null || (typeof item.value === 'number' && !Number.isFinite(item.value))) {
        errors.push({ field: `${prefix}.value`, message: 'Assumption value must be present and finite when numeric' });
      }
      if (!nonBlank(item.unit)) errors.push({ field: `${prefix}.unit`, message: 'Assumption unit is required' });
      if (!ASSUMPTION_SOURCES.includes(item.sourceType)) errors.push({ field: `${prefix}.sourceType`, message: 'Assumption source must be user, document or benchmark' });
      if (!ASSUMPTION_BASES.includes(item.basis)) errors.push({ field: `${prefix}.basis`, message: 'Assumption basis must be explicit' });
      if (!ASSUMPTION_CONFIDENCE.includes(item.confidence)) errors.push({ field: `${prefix}.confidence`, message: 'Assumption confidence must be low, medium or high' });
    }
  }

  if (profile.version != null && (!Number.isInteger(profile.version) || profile.version < 1)) {
    errors.push({ field: 'version', message: 'Profile version must be a positive integer' });
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function profileCompletion(profile) {
  const result = validateFactoryProfile(profile);
  const required = ['name', 'industry', 'product', 'demand', 'processSteps'];
  const complete = required.filter(field => {
    if (field === 'processSteps') return Array.isArray(profile?.processSteps) && profile.processSteps.length > 0;
    if (field === 'product') return nonBlank(profile?.product?.name);
    if (field === 'demand') return profile?.demand && finitePositive(profile.demand.quantity)
      && nonBlank(profile.demand.unit) && DEMAND_PERIODS.includes(profile.demand.period);
    return nonBlank(profile?.[field]);
  });
  return { completed: complete.length, total: required.length, percent: Math.round(complete.length / required.length * 100),
    valid: result.valid, warnings: result.warnings };
}
