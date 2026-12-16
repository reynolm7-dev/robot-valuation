import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { hookHost, publicIp } from '../hook-relay/address.js';
import {
  validateODataConnection, fetchODataPage, normalizeODataRecord,
  resolveODataReferences, checkpointFromODataPage, retryDelayMs
} from '../../../integrations/odata-v4.mjs';

// Explicit runtime contracts for the shared JavaScript module at the Deno boundary.
type ODataConnectionConfig = {
  baseUrl: string;
  resourcePath: string;
  entityType: 'production_order' | 'execution' | 'material' | 'wip';
  sourceSystem: string;
  externalIdField: string;
  updatedAtField?: string | null;
  fieldMap: Record<string, string>;
  pageSize: number;
  readOnly: boolean;
};
const validateODataConnectionTyped = validateODataConnection as (input: Record<string, unknown>) => {
  valid: boolean; errors: string[]; config: ODataConnectionConfig | null
};
const fetchODataPageTyped = fetchODataPage as (input: {
  config: ODataConnectionConfig;
  cursor?: { nextLink?: string | null; deltaLink?: string | null } | null;
  watermark?: string | null;
  accessToken: string
}) => Promise<any>;
const normalizeODataRecordTyped = normalizeODataRecord as (record: any, config: Record<string, any>) => any;
const retryDelayMsTyped = retryDelayMs as (attempt: number, retryAfter?: string | null) => number;
import { resolveExternalIdentifier } from '../../../site/app/engine/factory-identity.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const readPath = (row: unknown, path: string) => {
  if (!row || typeof row !== 'object') return '';
  return path.split('.').reduce((value: any, part) => {
    if (!value || typeof value !== 'object' || ['__proto__','prototype','constructor'].includes(part)) return undefined;
    return value[part];
  }, row as any);
};
const sha256 = async (value: unknown) => {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2,'0')).join('');
};

async function resolvePublicHost(host: string): Promise<string[]> {
  try {
    const got = await Promise.allSettled([Deno.resolveDns(host, 'A'), Deno.resolveDns(host, 'AAAA')]);
    const ips = got.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    if (ips.length || got.some(result => result.status === 'fulfilled')) return ips;
  } catch { /* use DNS-over-HTTPS when the edge runtime resolver is unavailable */ }
  const ips: string[] = [];
  for (const type of ['A','AAAA']) {
    const response = await fetch('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(host) + '&type=' + type, {
      headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) throw new Error('DNS lookup failed.');
    const body = await response.json();
    for (const answer of body.Answer || []) if (answer.type === 1 || answer.type === 28) ips.push(answer.data);
  }
  return ips;
}

async function assertPublicEndpoint(baseUrl: string) {
  const host = hookHost(baseUrl);
  if (!host) throw new Error('Connector endpoint must be a public HTTPS hostname on port 443.');
  const ips = await resolvePublicHost(host);
  if (!ips.length || !ips.every(publicIp)) throw new Error('Connector hostname did not resolve exclusively to public IP addresses.');
}

async function fetchPageWithRetry(args: Parameters<typeof fetchODataPageTyped>[0]) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await fetchODataPageTyped(args); }
    catch (error) {
      const e = error as Error & { retryable?: boolean; retryAfter?: string | null };
      if (!e.retryable || attempt === 2) throw error;
      await delay(retryDelayMsTyped(attempt, e.retryAfter || null));
    }
  }
  throw new Error('OData request retry limit reached.');
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json({ error: 'POST required.' }, 405);
  const authorization = request.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+$/i.test(authorization)) return json({ error: 'Authentication required.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: 'Connector service is not configured.' }, 503);

  const userDb = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const adminDb = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: userResult, error: authError } = await userDb.auth.getUser();
  const user = userResult?.user;
  if (authError || !user) return json({ error: 'Authentication required.' }, 401);

  let body: any;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  const connectionId = typeof body?.connection_id === 'string' ? body.connection_id : '';
  if (!/^[0-9a-f-]{36}$/i.test(connectionId)) return json({ error: 'A valid connection_id is required.' }, 400);

  const { data: connection, error: connectionError } = await userDb
    .from('factory_source_connections')
    .select('id,workspace_id,provider,source_system,base_url,resource_path,entity_type,external_id_field,updated_at_field,field_map,page_size,sync_cursor,status')
    .eq('id', connectionId).single();
  if (connectionError || !connection) return json({ error: 'Connection not found or workspace access denied.' }, 404);
  const { data: workspaceRole } = await userDb.rpc('factory_workspace_role', { p_workspace: connection.workspace_id });
  if (!['owner','editor'].includes(workspaceRole)) return json({ error: 'Workspace editor access required.' }, 403);
  if (connection.status === 'paused') return json({ error: 'This source connection is paused.' }, 409);

  const { data: workspace, error: workspaceError } = await userDb
    .from('factory_workspaces').select('profile').eq('id', connection.workspace_id).single();
  if (workspaceError || !workspace?.profile) return json({ error: 'Factory workspace not found.' }, 404);

  const configInput = {
    baseUrl: connection.base_url, resourcePath: connection.resource_path,
    entityType: connection.entity_type, sourceSystem: connection.source_system,
    externalIdField: connection.external_id_field, updatedAtField: connection.updated_at_field,
    fieldMap: connection.field_map, pageSize: connection.page_size, readOnly: true
  };
  const validated = validateODataConnectionTyped(configInput);
  if (!validated.valid || !validated.config || connection.provider !== 'odata_v4') return json({ error: 'Connector configuration is invalid.', details: validated.errors }, 422);
  const config: ODataConnectionConfig = validated.config;

  let token: string;
  const { data: secret, error: secretError } = await adminDb.rpc('factory_source_secret', { p_connection: connection.id });
  if (secretError || typeof secret !== 'string' || !secret) return json({ error: 'Connector credential is unavailable.' }, 503);
  token = secret;

  const profileRegistry = workspace.profile?.site?.masterData || { entities: [], externalMappings: [] };
  const cursorBefore = connection.sync_cursor && typeof connection.sync_cursor === 'object' ? connection.sync_cursor : {};
  const staleBefore = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  await adminDb.from('factory_source_sync_runs').update({
    status: 'failed', completed_at: new Date().toISOString(), error_summary: 'Recovered an abandoned sync lock.'
  }).eq('connection_id', connection.id).eq('status', 'running').lt('started_at', staleBefore);
  const { data: run, error: runError } = await adminDb.from('factory_source_sync_runs').insert({
    workspace_id: connection.workspace_id, connection_id: connection.id,
    status: 'running', checkpoint_before: cursorBefore, triggered_by: user.id
  }).select('id').single();
  if (runError || !run) return json({ error: runError?.code === '23505' ? 'A source sync is already running for this connection.' : 'Could not start source sync.' }, runError?.code === '23505' ? 409 : 500);

  let cursor: any = { ...cursorBefore };
  let requestCursor: any = cursor.nextLink ? { nextLink: cursor.nextLink } : cursor.deltaLink ? { deltaLink: cursor.deltaLink } : null;
  let watermark = cursor.watermark || null;
  let pagesRead = 0, recordsSeen = 0, recordsInserted = 0, recordsUpdated = 0;
  let recordsUnchanged = 0, recordsUnmatched = 0, recordsConflict = 0, recordsInvalid = 0;
  let complete = false;

  try {
    while (pagesRead < 20) {
      await assertPublicEndpoint(config.baseUrl);
      const page = await fetchPageWithRetry({
        config, cursor: requestCursor, watermark, accessToken: token
      });
      pagesRead++;
      recordsSeen += page.records.length;
      const deduped = new Map<string, any>();

      for (const raw of page.records) {
        const normalized = normalizeODataRecordTyped(raw, config);
        if (normalized.record?.sourceUpdatedAt && (!watermark || new Date(normalized.record.sourceUpdatedAt).getTime() > new Date(watermark).getTime())) {
          watermark = normalized.record.sourceUpdatedAt;
        }
        const externalId = normalized.record?.externalId || String(readPath(raw, config.externalIdField) ?? '').trim();
        if (!externalId) { recordsInvalid++; continue; }
        let mappingStatus = 'invalid', normalizedValue: any = null, canonicalId: string | null = null;
        if (normalized.valid && normalized.record) {
          const resolved = resolveODataReferences(normalized.record, {
            registry: profileRegistry, resolveExternalIdentifier
          });
          mappingStatus = resolved.status;
          normalizedValue = { ...normalized.record, canonicalReferences: resolved.references };
          canonicalId = resolved.references.canonicalId || null;
          if (mappingStatus === 'unmatched') recordsUnmatched++;
          if (mappingStatus === 'conflict') recordsConflict++;
        } else {
          recordsInvalid++;
        }
        const payloadSize = new TextEncoder().encode(JSON.stringify(raw)).length;
        if (payloadSize > 65536) { recordsInvalid++; continue; }
        const row = {
          workspace_id: connection.workspace_id, connection_id: connection.id, sync_run_id: run.id,
          entity_type: connection.entity_type, external_id: externalId,
          source_updated_at: normalized.record?.sourceUpdatedAt || null,
          source_hash: await sha256(raw), payload: raw, normalized: normalizedValue,
          canonical_id: canonicalId, mapping_status: mappingStatus, last_seen_at: new Date().toISOString()
        };
        deduped.set(externalId, row);
      }

      const rows = [...deduped.values()];
      if (rows.length) {
        const ids = rows.map(row => row.external_id);
        const { data: prior, error: priorError } = await adminDb.from('factory_source_records')
          .select('external_id,source_hash,source_updated_at,mapping_status,normalized,first_seen_at')
          .eq('connection_id', connection.id).eq('entity_type', connection.entity_type).in('external_id', ids);
        if (priorError) throw new Error('Could not compare source records before upsert.');
        const priorMap = new Map<string, any>((prior || []).map((item: any) => [item.external_id, item] as [string, any]));
        const upserts = [];
        for (const row of rows) {
          const old = priorMap.get(row.external_id);
          if (old?.source_updated_at && row.source_updated_at &&
              new Date(old.source_updated_at).getTime() > new Date(row.source_updated_at).getTime()) {
            recordsUnchanged++;
            continue;
          }
          if (!old) recordsInserted++;
          else if (old.source_hash === row.source_hash && old.mapping_status === row.mapping_status &&
                   JSON.stringify(old.normalized) === JSON.stringify(row.normalized)) recordsUnchanged++;
          else recordsUpdated++;
          upserts.push({ ...row, first_seen_at: old?.first_seen_at || new Date().toISOString() });
        }
        if (upserts.length) {
          const { error: upsertError } = await adminDb.from('factory_source_records')
            .upsert(upserts, { onConflict: 'connection_id,entity_type,external_id' });
          if (upsertError) throw new Error('Could not persist imported source records.');
        }
      }

      if (page.nextLink) {
        cursor = { nextLink: page.nextLink, watermark };
        requestCursor = { nextLink: page.nextLink };
        continue;
      }
      const checkpoint = checkpointFromODataPage(page, rows.map(row => ({ sourceUpdatedAt: row.source_updated_at })), { watermark });
      cursor = page.deltaLink ? { deltaLink: page.deltaLink, watermark } : { watermark: checkpoint.watermark };
      complete = true;
      break;
    }

    const status = complete ? (recordsInvalid || recordsUnmatched || recordsConflict ? 'partial' : 'succeeded') : 'partial';
    const finishedAt = new Date().toISOString();
    const counts = {
      pages_read: pagesRead, records_seen: recordsSeen, records_inserted: recordsInserted,
      records_updated: recordsUpdated, records_unchanged: recordsUnchanged,
      records_unmatched: recordsUnmatched, records_conflict: recordsConflict, records_invalid: recordsInvalid
    };
    const { error: finishError } = await adminDb.from('factory_source_sync_runs').update({
      status, completed_at: finishedAt, checkpoint_after: cursor, ...counts
    }).eq('id', run.id);
    if (finishError) throw new Error('Could not complete source sync run.');
    const { error: connectionUpdateError } = await adminDb.from('factory_source_connections').update({
      status: 'active', sync_cursor: cursor, last_sync_at: finishedAt, last_sync_status: status, updated_at: finishedAt
    }).eq('id', connection.id);
    if (connectionUpdateError) throw new Error('Could not update source connection checkpoint.');
    return json({ status, run_id: run.id, ...counts, checkpoint: cursor });
  } catch (error) {
    const finishedAt = new Date().toISOString();
    const summary = error instanceof Error ? error.message.slice(0, 500) : 'Source sync failed.';
    await adminDb.from('factory_source_sync_runs').update({
      status: 'failed', completed_at: finishedAt, error_summary: summary,
      pages_read: pagesRead, records_seen: recordsSeen, checkpoint_after: cursorBefore
    }).eq('id', run.id);
    await adminDb.from('factory_source_connections').update({
      status: 'error', last_sync_at: finishedAt, last_sync_status: 'failed', updated_at: finishedAt
    }).eq('id', connection.id);
    return json({ error: 'Source sync failed.', detail: summary, run_id: run.id }, 502);
  } finally {
    token = '';
  }
});
