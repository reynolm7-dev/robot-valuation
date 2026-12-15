const TYPES = new Set(['production_order','execution','material','wip']);
/**
 * @typedef {Object} ODataConnectionConfig
 * @property {string} baseUrl
 * @property {string} resourcePath
 * @property {'production_order'|'execution'|'material'|'wip'} entityType
 * @property {string} sourceSystem
 * @property {string} externalIdField
 * @property {string|null} [updatedAtField]
 * @property {Record<string,string>} fieldMap
 * @property {number} pageSize
 * @property {boolean} readOnly
 */
const ORDER_STATUSES = new Set(['draft','planned','released','in_progress','on_hold','completed','cancelled']);
const clean = value => String(value ?? '').normalize('NFKC').trim();
const safeFieldPath = value => typeof value === 'string' && /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(value.trim()) && !value.split('.').some(part => ['__proto__','prototype','constructor'].includes(part));
const dateOk = value => {
  const date = new Date(value);
  return Boolean(clean(value)) && Number.isFinite(date.getTime());
};
const getPath = (record, path) => {
  if (typeof path !== 'string' || !path.trim()) return undefined;
  return path.split('.').reduce((value, part) => {
    if (!value || typeof value !== 'object' || ['__proto__','prototype','constructor'].includes(part)) return undefined;
    return value[part];
  }, record);
};
const numeric = (value, label, errors, { minimum = 0, optional = false } = {}) => {
  if (value === null || value === undefined || value === '') {
    if (optional) return null;
    errors.push(label + ' is required.');
    return null;
  }
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < minimum) errors.push(label + ' must be a number greater than or equal to ' + minimum + '.');
  return Number.isFinite(n) ? n : null;
};

/** @param {Partial<ODataConnectionConfig>} input
 * @returns {{valid:boolean,errors:string[],config:ODataConnectionConfig|null}}
 */
export function validateODataConnection(input = {}) {
  const errors = [];
  let base;
  try { base = new URL(input.baseUrl); } catch { errors.push('Enter a valid OData service URL.'); }
  if (base) {
    if (base.protocol !== 'https:') errors.push('OData connections must use HTTPS.');
    if (base.username || base.password || base.hash || base.search) errors.push('The service URL cannot contain credentials, a query string or a fragment.');
  }
  const resourcePath = clean(input.resourcePath);
  let decodedResource = resourcePath;
  try { decodedResource = decodeURIComponent(resourcePath); } catch { errors.push('Resource path contains invalid URL encoding.'); }
  if (!resourcePath || resourcePath.startsWith('/') || decodedResource.includes('\\') || decodedResource.startsWith('/') || decodedResource.split('/').some(part => part === '..' || part === '.') || /[?#]/.test(resourcePath)) {
    errors.push('Resource path must be a relative path inside the configured OData service.');
  }
  if (!TYPES.has(input.entityType)) errors.push('Choose a supported source record type.');
  if (!clean(input.sourceSystem)) errors.push('Add a source-system name.');
  if (!safeFieldPath(input.externalIdField)) errors.push('Specify a safe source field path that uniquely identifies each record.');
  if (input.updatedAtField && !safeFieldPath(input.updatedAtField)) errors.push('Updated-at field must be a safe source field path.');
  if (input.readOnly === false) errors.push('This connector is read-only. Write access is not supported.');
  const pageSize = input.pageSize === undefined ? 100 : Number(input.pageSize);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) errors.push('Page size must be an integer from 1 to 1,000.');
  const fieldMap = input.fieldMap && typeof input.fieldMap === 'object' && !Array.isArray(input.fieldMap) ? input.fieldMap : {};
  if (['production_order','execution','material','wip'].includes(input.entityType)) {
    const required = {
      production_order: ['name','productExternalId','quantity','unit','status'],
      execution: ['orderExternalId','workCentreExternalId','date','shift','goodQuantity','scrapQuantity','runHours','downtimeMinutes'],
      material: ['sku','name','unit','onHand','allocated','reorderPoint','asOf'],
      wip: ['orderExternalId','operationExternalId','workCentreExternalId','quantity','unit','asOf']
    }[input.entityType];
    required.forEach(key => { if (!safeFieldPath(fieldMap[key])) errors.push('Map a valid source field path for ' + key + '.'); });
    Object.entries(fieldMap).forEach(([key, path]) => { if (!safeFieldPath(path)) errors.push('Field mapping ' + key + ' must be a safe source field path.'); });
  }
  return {
    valid: errors.length === 0, errors,
    config: errors.length ? null : {
      baseUrl: base.toString().replace(/\/$/, ''),
      resourcePath, entityType: input.entityType, sourceSystem: clean(input.sourceSystem),
      externalIdField: clean(input.externalIdField), updatedAtField: clean(input.updatedAtField) || null,
      fieldMap: Object.fromEntries(Object.entries(fieldMap).map(([k,v]) => [k,clean(v)])),
      pageSize, readOnly: true
    }
  };
}

/** @param {ODataConnectionConfig} config */
function serviceRoot(config) {
  const checked = validateODataConnection(config);
  if (!checked.valid || !checked.config) throw new Error(checked.errors.join(' '));
  const root = new URL(config.resourcePath.replace(/^\/+/, ''), checked.config.baseUrl + '/');
  if (root.origin !== new URL(checked.config.baseUrl).origin) throw new Error('Resource path escaped the configured service origin.');
  return { config: checked.config, root };
}

function sameService(next, root) {
  const url = new URL(next, root);
  if (url.protocol !== 'https:' || url.origin !== root.origin || !(url.pathname === root.pathname.replace(/\/$/, '') || url.pathname.startsWith(root.pathname.replace(/\/$/, '') + '/'))) {
    throw new Error('OData pagination links must remain inside the configured HTTPS service path.');
  }
  return url;
}

/** @param {{config:ODataConnectionConfig,cursor?:{nextLink?:string|null,deltaLink?:string|null}|null,watermark?:string|null}} input */
export function buildODataRequest(input = {}) {
  const { config, root } = serviceRoot(input.config || {});
  if (input.cursor?.nextLink) return { method: 'GET', url: sameService(input.cursor.nextLink, root).toString() };
  if (input.cursor?.deltaLink) return { method: 'GET', url: sameService(input.cursor.deltaLink, root).toString() };
  const url = new URL(root);
  url.searchParams.set('$top', String(config.pageSize));
  const selected = [...new Set([config.externalIdField, config.updatedAtField, ...Object.values(config.fieldMap)].filter(Boolean))];
  if (selected.length) url.searchParams.set('$select', selected.join(','));
  if (config.updatedAtField && input.watermark) {
    const watermark = new Date(input.watermark);
    if (!Number.isFinite(watermark.getTime())) throw new Error('Incremental sync watermark must be a valid timestamp.');
    url.searchParams.set('$filter', config.updatedAtField + ' gt ' + watermark.toISOString());
    url.searchParams.set('$orderby', config.updatedAtField + ' asc');
  }
  return { method: 'GET', url: url.toString() };
}

export function parseODataPage(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.value)) {
    return { valid: false, errors: ['OData response must contain a value array.'], records: [], nextLink: null, deltaLink: null };
  }
  const nextLink = payload['@odata.nextLink'] || null;
  const deltaLink = payload['@odata.deltaLink'] || null;
  if (nextLink && deltaLink) return { valid: false, errors: ['OData response cannot advance both a next link and a delta link in one page.'], records: [], nextLink: null, deltaLink: null };
  return { valid: true, errors: [], records: payload.value, nextLink, deltaLink };
}

/** @param {Record<string,unknown>} raw @param {ODataConnectionConfig} configInput */
export function normalizeODataRecord(raw = {}, configInput = {}) {
  const checked = validateODataConnection(configInput);
  if (!checked.valid || !checked.config) return { valid: false, errors: checked.errors, record: null };
  const config = checked.config, map = config.fieldMap, errors = [];
  const externalId = clean(getPath(raw, config.externalIdField));
  if (!externalId) errors.push('Source record is missing its external ID.');
  const sourceUpdatedAt = config.updatedAtField ? getPath(raw, config.updatedAtField) : null;
  if (sourceUpdatedAt && !dateOk(sourceUpdatedAt)) errors.push('Source updated-at value is not a valid timestamp.');
  const value = name => getPath(raw, map[name]);
  let record = { entityType: config.entityType, externalId, sourceSystem: config.sourceSystem, sourceUpdatedAt: sourceUpdatedAt ? new Date(sourceUpdatedAt).toISOString() : null };

  if (config.entityType === 'production_order') {
    const quantity = numeric(value('quantity'), 'quantity', errors, { minimum: Number.MIN_VALUE });
    const status = clean(value('status')).toLowerCase();
    if (!clean(value('name')) || !clean(value('productExternalId')) || !clean(value('unit'))) errors.push('Production order needs name, product external ID and unit.');
    if (!ORDER_STATUSES.has(status)) errors.push('Production order status is unsupported.');
    record = { ...record, name: clean(value('name')), productExternalId: clean(value('productExternalId')), quantity, unit: clean(value('unit')), status };
  } else if (config.entityType === 'execution') {
    const goodQuantity = numeric(value('goodQuantity'), 'good quantity', errors);
    const scrapQuantity = numeric(value('scrapQuantity'), 'scrap quantity', errors);
    const runHours = numeric(value('runHours'), 'run hours', errors);
    const downtimeMinutes = numeric(value('downtimeMinutes'), 'downtime minutes', errors);
    if (!clean(value('orderExternalId')) || !clean(value('workCentreExternalId')) || !dateOk(value('date')) || !clean(value('shift'))) errors.push('Execution needs order/work-centre IDs, date and shift.');
    record = { ...record, orderExternalId: clean(value('orderExternalId')), workCentreExternalId: clean(value('workCentreExternalId')), operationExternalId: clean(value('operationExternalId')) || null, date: value('date'), shift: clean(value('shift')), goodQuantity, scrapQuantity, runHours, downtimeMinutes };
  } else if (config.entityType === 'material') {
    const onHand = numeric(value('onHand'), 'on-hand quantity', errors);
    const allocated = numeric(value('allocated'), 'allocated quantity', errors);
    const reorderPoint = numeric(value('reorderPoint'), 'reorder point', errors);
    if (!clean(value('sku')) || !clean(value('name')) || !clean(value('unit')) || !dateOk(value('asOf'))) errors.push('Material needs SKU, name, unit and a valid snapshot date.');
    if (allocated > onHand) errors.push('Allocated quantity cannot exceed on-hand quantity.');
    record = { ...record, sku: clean(value('sku')), name: clean(value('name')), unit: clean(value('unit')), onHand, allocated, reorderPoint, asOf: value('asOf') };
  } else if (config.entityType === 'wip') {
    const quantity = numeric(value('quantity'), 'WIP quantity', errors, { minimum: Number.MIN_VALUE });
    if (!clean(value('orderExternalId')) || !clean(value('operationExternalId')) || !clean(value('workCentreExternalId')) || !clean(value('unit')) || !dateOk(value('asOf'))) errors.push('WIP needs order, operation, work-centre IDs, unit and a valid as-of date.');
    record = { ...record, orderExternalId: clean(value('orderExternalId')), operationExternalId: clean(value('operationExternalId')), workCentreExternalId: clean(value('workCentreExternalId')), quantity, unit: clean(value('unit')), asOf: value('asOf') };
  }
  return { valid: errors.length === 0, errors, record: errors.length ? null : record };
}

export function resolveODataReferences(record, registry = {}) {
  const { resolveExternalIdentifier } = registry;
  if (typeof resolveExternalIdentifier !== 'function') throw new Error('Provide the canonical external-identifier resolver.');
  const references = {};
  const resolve = (field, entityType) => {
    const externalId = record[field];
    if (!externalId) return null;
    const result = resolveExternalIdentifier(registry.registry, { entityType, sourceSystem: record.sourceSystem, externalId });
    references[field.replace('ExternalId','CanonicalId')] = result.canonicalId;
    return result;
  };
  if (record.entityType === 'production_order') {
    const own = resolveExternalIdentifier(registry.registry, { entityType: 'production_order', sourceSystem: record.sourceSystem, externalId: record.externalId });
    const product = resolve('productExternalId','product');
    references.canonicalId = own.canonicalId;
    const statuses = [own.status, product?.status].filter(Boolean);
    return { status: statuses.every(x => x === 'matched') ? 'matched' : statuses.some(x => ['ambiguous','conflict'].includes(x)) ? 'conflict' : 'unmatched', references };
  }
  const needed = record.entityType === 'execution'
    ? [['orderExternalId','production_order'],['workCentreExternalId','work_centre'],...(record.operationExternalId ? [['operationExternalId','operation']] : [])]
    : record.entityType === 'wip'
      ? [['orderExternalId','production_order'],['workCentreExternalId','work_centre'],['operationExternalId','operation']]
      : [['externalId','material']];
  const results = needed.map(([field, type]) => field === 'externalId'
    ? resolveExternalIdentifier(registry.registry, { entityType: type, sourceSystem: record.sourceSystem, externalId: record.externalId })
    : resolve(field, type));
  if (record.entityType === 'material') references.canonicalId = results[0]?.canonicalId || null;
  return {
    status: results.every(x => x.status === 'matched') ? 'matched' : results.some(x => ['ambiguous','conflict'].includes(x.status)) ? 'conflict' : 'unmatched',
    references
  };
}

export function checkpointFromODataPage(page, records = [], previous = {}) {
  if (page.deltaLink) return { deltaLink: page.deltaLink, watermark: previous.watermark || null };
  if (page.nextLink) return { nextLink: page.nextLink, watermark: previous.watermark || null };
  const timestamps = records.map(x => x.sourceUpdatedAt).filter(dateOk).map(x => new Date(x).toISOString()).sort();
  return { nextLink: null, deltaLink: null, watermark: timestamps.at(-1) || previous.watermark || null };
}

export function shouldRetryOData(status) {
  return status === 408 || status === 425 || status === 429 || (Number(status) >= 500 && Number(status) <= 599);
}

/** @param {number} attempt @param {string|null} [retryAfter] @param {number} [baseMs] @param {number} [maxMs] */
export function retryDelayMs(attempt, retryAfter = null, baseMs = 1000, maxMs = 60000) {
  if (retryAfter !== null && retryAfter !== undefined && retryAfter !== '') {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(maxMs, seconds * 1000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.min(maxMs, Math.max(0, date - Date.now()));
  }
  const n = Math.max(0, Math.floor(Number(attempt) || 0));
  return Math.min(maxMs, baseMs * (2 ** Math.min(n, 16)));
}

/** @param {{config:ODataConnectionConfig,cursor?:{nextLink?:string|null,deltaLink?:string|null}|null,watermark?:string|null,accessToken:string,fetchImpl?:typeof fetch,timeoutMs?:number,maxResponseBytes?:number}} options */
export async function fetchODataPage({ config, cursor, watermark, accessToken, fetchImpl = fetch, timeoutMs = 15000, maxResponseBytes = 5000000 } = {}) {
  if (!clean(accessToken)) throw new Error('A server-side access token is required.');
  const request = buildODataRequest({ config, cursor, watermark });
  const response = await fetchImpl(request.url, {
    method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json', Authorization: 'Bearer ' + accessToken }
  });
  if (response.status >= 300 && response.status < 400) throw new Error('OData redirects are not followed.');
  if (!response.ok) {
    const error = new Error('OData request failed with HTTP ' + response.status + '.');
    error.status = response.status;
    error.retryable = shouldRetryOData(response.status);
    error.retryAfter = response.headers?.get?.('Retry-After') || null;
    throw error;
  }
  const contentLength = Number(response.headers?.get?.('Content-Length'));
  if (Number.isFinite(contentLength) && contentLength > maxResponseBytes) throw new Error('OData response exceeded the configured size limit.');
  let payload;
  if (typeof response.text === 'function') {
    const body = await response.text();
    if (new TextEncoder().encode(body).length > maxResponseBytes) throw new Error('OData response exceeded the configured size limit.');
    try { payload = JSON.parse(body); } catch { throw new Error('OData response was not valid JSON.'); }
  } else {
    payload = await response.json();
  }
  const page = parseODataPage(payload);
  if (!page.valid) throw new Error(page.errors.join(' '));
  if (page.nextLink) sameService(page.nextLink, serviceRoot(config).root);
  if (page.deltaLink) sameService(page.deltaLink, serviceRoot(config).root);
  return page;
}
