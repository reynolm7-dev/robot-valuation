# Secure read-only ERP/MES source connections

## Purpose

This phase turns the generic OData v4 adapter into a tenant-scoped connection and ingestion service. A workspace editor can register an OData source, keep its bearer credential in Supabase Vault, trigger a read-only sync and inspect imported source records. It does not write to the source ERP/MES.

## Connection security

- Connection metadata lives in `factory_source_connections`; credentials do not.
- The credential is created/rotated directly in Supabase Vault. Public rows contain only an opaque `secret_id`.
- The authenticated create/rotate RPCs require owner/editor membership. Only an owner can delete a connection.
- The Edge Function checks the caller's JWT and workspace role before retrieving a secret.
- The secret retrieval RPC is executable only by `service_role`; it is SECURITY INVOKER so Vault's service-role grants remain in force.
- A delete trigger removes the Vault secret when the connection is deleted, including workspace cascades.
- Workspace members can read connection metadata, sync runs and staged records. Browser clients cannot write sync runs or imported records.

## Read-only sync

The `factory-source-sync` Edge Function:
1. Authenticates the caller and confirms owner/editor membership.
2. Loads connection metadata under workspace RLS and retrieves the credential through the service-role-only secret RPC.
3. Requires a public HTTPS hostname on port 443 and rejects private/reserved DNS results.
4. Uses GET-only OData requests, rejects redirects and constrains pagination links to the configured service path.
5. Applies bounded retries, response-size limits and a 20-page invocation cap.
6. Normalizes source records, resolves references through canonical mappings and preserves unmatched/conflict/invalid records for review.
7. Upserts source records idempotently by connection, entity type and external ID; older source timestamps cannot overwrite newer records.
8. Records checkpoints, provenance hashes and per-run counts.

A partial run retains its next-page cursor so the next manual invocation can continue. A partial unique index prevents concurrent runs for the same connection; abandoned locks older than 30 minutes are marked failed before a new run starts.

## Staging model

- `factory_source_sync_runs` records run status, checkpoints, timestamps and counts.
- `factory_source_records` stores selected source payload, normalized values, source timestamp/hash, canonical ID (when resolved), mapping status and first/last-seen timestamps.
- Composite foreign keys prevent a source record or sync run from being attached to a different workspace's connection.
- Statuses are `matched`, `unmatched`, `conflict` and `invalid`.

Imported execution records are staged, not automatically written into `site.operations`. A matched source record means its identifiers resolved to Halberd entities; it does not prove that the underlying production quantity or quality result is physically correct. The later equipment-event pipeline must add device identity, sequence/time checks and verification before it can create trusted production actuals.

## Current limitations

- OData v4 is a generic adapter, not a vendor-certified SAP, Dynamics or MES connector.
- Only static bearer credentials are supported; OAuth refresh flows and client-certificate authentication are not included.
- The endpoint must be publicly reachable over HTTPS/443. Private on-prem systems need a customer-side edge gateway.
- Sync is manually triggered; no scheduler, webhook subscription or background polling is configured yet.
- Connection creation UI and imported-record review UI are not included in this backend phase.
- The migration and Edge Function are not deployed to the connected Supabase project by this PR.

## Deployment gate

Before a customer can use this:
- Apply `factory-integrations.sql` after `factory-workspaces.sql` in the Supabase project where Vault is enabled.
- Deploy `factory-source-sync` with the existing Supabase URL, anon key and service-role key Edge Function secrets.
- Keep JWT verification enabled; the function also validates the caller with `auth.getUser()`.
- Run the SQL/RLS test suite and a controlled test against a non-production OData endpoint.
- Confirm that the customer ERP credential is read-only and limited to the required resource/fields.

## Acceptance criteria

- Secrets never appear in browser-readable connection metadata or logs.
- Viewers can read but cannot create, rotate, delete or trigger sync.
- Editors can create/rotate and trigger sync; only owners can delete.
- Service-role-only secret retrieval works and authenticated users cannot invoke it.
- Cross-workspace records/runs and overlapping syncs are rejected.
- Sync is GET-only, public-HTTPS constrained, bounded, incremental and idempotent.
- Unknown/conflicting mappings remain staged and do not become production actuals automatically.
