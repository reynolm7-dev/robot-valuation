import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateODataConnection, buildODataRequest, parseODataPage, normalizeODataRecord,
  resolveODataReferences, checkpointFromODataPage, shouldRetryOData, retryDelayMs, fetchODataPage
} from '../integrations/odata-v4.mjs';
import { mapExternalIdentifier, resolveExternalIdentifier, synchronizeCanonicalEntities } from '../site/app/engine/factory-identity.js';

const orderConfig = {
  baseUrl: 'https://erp.example.com/odata/v4', resourcePath: 'ProductionOrders',
  entityType: 'production_order', sourceSystem: 'ERP', externalIdField: 'OrderId',
  updatedAtField: 'ModifiedAt', fieldMap: {
    name: 'OrderName', productExternalId: 'ProductId', quantity: 'PlannedQuantity', unit: 'Unit', status: 'Status'
  }
};

test('accepts a read-only HTTPS OData resource and rejects unsafe configuration', () => {
  assert.equal(validateODataConnection(orderConfig).valid, true);
  assert.equal(validateODataConnection({ ...orderConfig, baseUrl: 'http://erp.example.com' }).valid, false);
  assert.equal(validateODataConnection({ ...orderConfig, resourcePath: '../admin' }).valid, false);
  assert.equal(validateODataConnection({ ...orderConfig, resourcePath: '%2e%2e/admin' }).valid, false);
  assert.equal(validateODataConnection({ ...orderConfig, resourcePath: 'orders%5c..%5cadmin' }).valid, false);
  assert.equal(validateODataConnection({ ...orderConfig, readOnly: false }).valid, false);
  assert.equal(validateODataConnection({ ...orderConfig, baseUrl: 'https://user:pass@erp.example.com' }).valid, false);
  assert.equal(validateODataConnection({ ...orderConfig, fieldMap: { ...orderConfig.fieldMap, name: 'Order.Name' } }).valid, true);
  assert.equal(validateODataConnection({ ...orderConfig, fieldMap: { ...orderConfig.fieldMap, name: 'OrderName,Secret' } }).valid, false);
});

test('builds a GET-only OData request with explicit incremental watermark and field selection', () => {
  const request = buildODataRequest({ config: orderConfig, watermark: '2026-12-01T00:00:00Z' });
  const url = new URL(request.url);
  assert.equal(request.method, 'GET');
  assert.equal(url.origin, 'https://erp.example.com');
  assert.equal(url.pathname, '/odata/v4/ProductionOrders');
  assert.equal(url.searchParams.get('$top'), '100');
  assert.equal(url.searchParams.get('$filter'), 'ModifiedAt gt 2026-12-01T00:00:00.000Z');
  assert.ok(url.searchParams.get('$select').includes('OrderId'));
});

test('follows same-service pagination and rejects cross-origin or path-escape links', () => {
  const root = buildODataRequest({ config: orderConfig }).url;
  const next = new URL(root); next.searchParams.set('$skiptoken','page-2');
  assert.equal(buildODataRequest({ config: orderConfig, cursor: { nextLink: next.toString() } }).url, next.toString());
  assert.throws(() => buildODataRequest({ config: orderConfig, cursor: { nextLink: 'https://attacker.example/steal' } }), /pagination links/);
  assert.throws(() => buildODataRequest({ config: orderConfig, cursor: { nextLink: 'https://erp.example.com/odata/v4-admin/secret' } }), /pagination links/);
});

test('parses OData pages and rejects malformed payloads', () => {
  const page = parseODataPage({ value: [{ OrderId: 'PO-1' }], '@odata.nextLink': 'https://erp.example.com/odata/v4/ProductionOrders?$skip=1' });
  assert.equal(page.valid, true);
  assert.equal(page.records.length, 1);
  assert.equal(page.nextLink.includes('$skip=1'), true);
  assert.equal(parseODataPage({ value: [], '@odata.nextLink': 'next', '@odata.deltaLink': 'delta' }).valid, false);
  assert.equal(parseODataPage({ results: [] }).valid, false);
});

test('normalizes a production order and preserves source identity and timestamp', () => {
  const result = normalizeODataRecord({
    OrderId: 'ERP-100', OrderName: 'PO-100', ProductId: 'P-1', PlannedQuantity: '250',
    Unit: 'units', Status: 'released', ModifiedAt: '2026-12-10T12:30:00Z'
  }, orderConfig);
  assert.equal(result.valid, true);
  assert.equal(result.record.externalId, 'ERP-100');
  assert.equal(result.record.quantity, 250);
  assert.equal(result.record.sourceUpdatedAt, '2026-12-10T12:30:00.000Z');
  assert.equal(normalizeODataRecord({ OrderId: 'X', OrderName: 'bad', ProductId: 'P', PlannedQuantity: '-1', Unit: 'units', Status: 'unknown' }, orderConfig).valid, false);
  assert.equal(normalizeODataRecord({ OrderId: 'X', OrderName: 'bad', ProductId: 'P', PlannedQuantity: null, Unit: 'units', Status: 'planned' }, orderConfig).valid, false);
});

test('maps normalized ERP references only when canonical mappings exist', () => {
  let registry = synchronizeCanonicalEntities({}, {
    id: 'f1', name: 'Factory', product: { name: 'Actuator' },
    site: { operations: { orders: [{ id: 'o1', name: 'PO-100' }] } }
  }, (() => { let n=0; return () => 'id-' + (++n); })());
  const product = registry.entities.find(x => x.entityType === 'product');
  const order = registry.entities.find(x => x.entityType === 'production_order');
  registry = mapExternalIdentifier(registry, { entityType: 'product', sourceSystem: 'ERP', externalId: 'P-1', canonicalId: product.canonicalId }).registry;
  registry = mapExternalIdentifier(registry, { entityType: 'production_order', sourceSystem: 'ERP', externalId: 'ERP-100', canonicalId: order.canonicalId }).registry;
  const normalized = normalizeODataRecord({ OrderId:'ERP-100',OrderName:'PO-100',ProductId:'P-1',PlannedQuantity:250,Unit:'units',Status:'released' }, orderConfig);
  const mapped = resolveODataReferences(normalized.record, { registry, resolveExternalIdentifier });
  assert.equal(mapped.status, 'matched');
  assert.equal(mapped.references.canonicalId, order.canonicalId);
  assert.equal(mapped.references.productCanonicalId, product.canonicalId);
  const unmatched = resolveODataReferences({ ...normalized.record, productExternalId:'P-UNKNOWN' }, { registry, resolveExternalIdentifier });
  assert.equal(unmatched.status, 'unmatched');
});

test('advances checkpoints without moving a watermark backwards', () => {
  const page = parseODataPage({ value: [{ ModifiedAt:'2026-12-02T00:00:00Z' },{ ModifiedAt:'2026-12-03T00:00:00Z' }] });
  assert.equal(checkpointFromODataPage(page, [{sourceUpdatedAt:'2026-12-02T00:00:00Z'},{sourceUpdatedAt:'2026-12-03T00:00:00Z'}], {watermark:'2026-12-01T00:00:00Z'}).watermark, '2026-12-03T00:00:00.000Z');
  assert.equal(checkpointFromODataPage({deltaLink:'https://erp.example.com/delta'}, [], {}).deltaLink, 'https://erp.example.com/delta');
});

test('uses bounded retry policy for transient responses only', () => {
  assert.equal(shouldRetryOData(429), true);
  assert.equal(shouldRetryOData(503), true);
  assert.equal(shouldRetryOData(401), false);
  assert.equal(retryDelayMs(3), 8000);
  assert.equal(retryDelayMs(1, 120), 60000);
});

test('fetches OData only with GET and bearer authentication and rejects redirects', async () => {
  let observed;
  const page = await fetchODataPage({
    config: orderConfig, accessToken: 'server-side-token',
    fetchImpl: async (url, options) => {
      observed = { url, options };
      return { status: 200, ok: true, json: async () => ({ value: [{ OrderId: 'PO-1' }] }) };
    }
  });
  assert.equal(page.records.length, 1);
  assert.equal(observed.options.method, 'GET');
  assert.equal(observed.options.redirect, 'manual');
  assert.equal(observed.options.headers.Authorization, 'Bearer server-side-token');
  await assert.rejects(() => fetchODataPage({
    config: orderConfig, accessToken: 'token',
    fetchImpl: async () => ({ status: 302, ok: false, json: async () => ({}) })
  }), /redirects are not followed/);
  await assert.rejects(() => fetchODataPage({
    config: orderConfig, accessToken: 'token',
    fetchImpl: async () => ({ status: 429, ok: false, headers: { get: () => '3' }, json: async () => ({}) })
  }), error => error.retryable === true && error.retryAfter === '3');
  await assert.rejects(() => fetchODataPage({
    config: orderConfig, accessToken: 'token', maxResponseBytes: 4,
    fetchImpl: async () => ({ status: 200, ok: true, headers: { get: () => '10' }, text: async () => '{"value":[]}' })
  }), /size limit/);
});
