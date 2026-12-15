# Read-only OData v4 connector engine

## Purpose

This phase adds the first protocol adapter for ERP/MES sources that expose an OData v4 API. It is a reusable read-only adapter, not a claim that a particular SAP, Microsoft Dynamics or MES vendor installation has been certified or connected.

## Supported contract

A connector definition specifies:
- HTTPS service base URL and a relative OData resource path.
- Source-system name and source external-ID field.
- Record type: production order, execution actual, material snapshot or WIP.
- Explicit source-field mappings for each required normalized field.
- Optional source updated-at field for incremental polling.
- Page size, bounded from 1 to 1,000 records.

The adapter builds OData `$select`, `$top`, `$filter` and `$orderby` requests. It supports `@odata.nextLink` pagination and `@odata.deltaLink` checkpoints. Continuation links must remain on the configured HTTPS service path.

## Normalization and identity

Source records are normalized into Halberd's production-order, execution, material and WIP shapes. Each record retains its source system, external ID and source update timestamp.

Referenced products, orders, work centres, operations and materials are resolved through the canonical external-ID registry. Unknown references remain unmatched. Conflicting or ambiguous references are not silently attached to a canonical entity.

This phase does not infer a field mapping, unit conversion, order relationship or production quantity. Required fields must be configured explicitly and pass validation.

## Reliability

- GET is the only supported HTTP method.
- Redirects are rejected.
- Incremental watermarks advance only from valid source timestamps; delta links and next links are retained as cursors.
- Retry classification is limited to timeout, rate-limit and server-error responses. Authentication and validation errors are not retried.
- Retry delay is exponential and capped; a valid Retry-After value is honoured within the cap.

## Security boundary

The adapter accepts a server-side access token as an argument and does not store or expose it. It must only be invoked by a trusted server/Edge Function. The eventual connection service must retrieve credentials from Supabase Vault, validate the caller's workspace membership, enforce HTTPS and public-address/SSRF checks, use GET only, disable redirects, and never expose the token to browser code.

The current phase provides the tested adapter and normalization engine. It does not yet include a customer connection UI, Vault-backed per-workspace credential lifecycle, scheduled sync worker or persistence of imported source records. Those are the next connector implementation gates.

## Acceptance criteria

- Validates HTTPS OData resource configuration and explicit field mappings.
- Rejects unsafe URLs, unsupported record types and any write-enabled configuration.
- Builds deterministic read-only OData requests and incremental filters.
- Parses pages, validates same-service continuation links and advances checkpoints.
- Normalizes the four supported source record types.
- Resolves references only through canonical mappings and preserves unmatched state.
- Classifies retryable errors without retrying authentication/validation failures.
- Tests use an injected fetch implementation and verify that requests are GET-only with server-side bearer authentication.
