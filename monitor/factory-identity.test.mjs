import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectFactoryEntities, synchronizeCanonicalEntities, validateCanonicalRegistry,
  mapExternalIdentifier, resolveExternalIdentifier, convertUnit
} from '../site/app/engine/factory-identity.js';

const profile = {
  id: 'factory-1', name: 'Northstar',
  site: { location: 'Dublin', operations: {
    orders: [{ id: 'order-1', name: 'PO-100', unit: 'units' }],
    schedule: [{ id: 'schedule-1', workCentre: 'CNC-01' }],
    workCentreCapacity: [{ name: 'CNC-01' }]
  }},
  product: { name: 'Actuator', bom: [{ id: 'bom-1', sku: 'AL-1', name: 'Aluminium', unit: 'kg' }],
    equipmentOptions: [{ id: 'option-1', name: 'UR10e', stepId: 'step-1' }] },
  processSteps: [{ id: 'step-1', name: 'CNC machining' }]
};

test('collects canonical factory entities across the lifecycle model', () => {
  const found = collectFactoryEntities(profile);
  for (const type of ['factory','site','product','material','operation','planned_equipment','work_centre','production_order']) {
    assert.ok(found.some(item => item.entityType === type), 'missing ' + type);
  }
  assert.equal(found.filter(item => item.entityType === 'work_centre').length, 1);
});

test('synchronization assigns canonical IDs once and preserves them on later edits', () => {
  let n = 0;
  const first = synchronizeCanonicalEntities({}, profile, () => 'test-' + (++n));
  const edited = structuredClone(profile);
  edited.product.name = 'Actuator Mk II';
  const second = synchronizeCanonicalEntities(first, edited, () => 'new-' + (++n));
  assert.equal(second.entities.length, first.entities.length);
  const oldId = first.entities.find(x => x.entityType === 'product').canonicalId;
  assert.equal(second.entities.find(x => x.entityType === 'product').canonicalId, oldId);
  assert.equal(second.entities.find(x => x.entityType === 'product').name, 'Actuator Mk II');
});

test('canonical registry rejects duplicate IDs and duplicate local references', () => {
  const registry = { entities: [
    { canonicalId: 'hal:product:1', entityType: 'product', localRef: 'product:1', name: 'A' },
    { canonicalId: 'hal:product:1', entityType: 'product', localRef: 'product:1', name: 'B' }
  ], externalMappings: [] };
  const result = validateCanonicalRegistry(registry);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(x => x.includes('Canonical IDs')));
  assert.ok(result.errors.some(x => x.includes('Local references')));
});

test('source mappings are idempotent and prevent external ID reassignment', () => {
  const registry = synchronizeCanonicalEntities({}, profile, () => Math.random().toString(16).slice(2));
  const product = registry.entities.find(x => x.entityType === 'product');
  const secondProduct = { ...product, canonicalId: 'hal:product:second', localRef: 'product:secondary', name: 'Second actuator' };
  registry.entities.push(secondProduct);
  const first = mapExternalIdentifier(registry, {
    entityType: 'product', sourceSystem: 'ERP', externalId: 'P-100', canonicalId: product.canonicalId
  });
  assert.equal(first.valid, true);
  const repeated = mapExternalIdentifier(first.registry, {
    entityType: 'product', sourceSystem: 'erp', externalId: 'P-100', canonicalId: product.canonicalId
  });
  assert.equal(repeated.valid, true);
  assert.equal(repeated.unchanged, true);
  const conflict = mapExternalIdentifier(first.registry, {
    entityType: 'product', sourceSystem: 'ERP', externalId: 'P-100', canonicalId: secondProduct.canonicalId
  });
  assert.equal(conflict.valid, false);
  assert.equal(conflict.conflict, true);
});

test('external identifiers resolve to canonical entities or remain explicitly unmatched', () => {
  const registry = synchronizeCanonicalEntities({}, profile, () => 'fixed-' + Math.random());
  const order = registry.entities.find(x => x.entityType === 'production_order');
  const mapped = mapExternalIdentifier(registry, {
    entityType: 'production_order', sourceSystem: 'MES', externalId: 'WO-900', canonicalId: order.canonicalId
  });
  assert.equal(resolveExternalIdentifier(mapped.registry, {
    entityType: 'production_order', sourceSystem: 'MES', externalId: 'WO-900'
  }).status, 'matched');
  assert.equal(resolveExternalIdentifier(mapped.registry, {
    entityType: 'production_order', sourceSystem: 'MES', externalId: 'WO-901'
  }).status, 'unmatched');
});

test('unit conversion is explicit and refuses incompatible or unknown units', () => {
  assert.equal(convertUnit(2500, 'g', 'kg').value, 2.5);
  assert.equal(convertUnit(60, 'min', 'h').value, 1);
  assert.equal(convertUnit(1, 'kg', 'each').valid, false);
  assert.equal(convertUnit(1, 'widgets', 'each').valid, false);
});
