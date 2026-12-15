# Equipment event ingestion and verified production actuals

## Purpose

This phase establishes the server-side event contract between a read-only factory edge gateway and Halberd. It accepts authenticated equipment events, preserves their provenance, orders them by device sequence and creates production actuals only when deterministic verification gates pass.

## Device identity and authentication

- Each event device is registered against one workspace, source system and canonical asset.
- Device provisioning requires owner/editor access and a registered canonical asset.
- A high-entropy bearer token is returned once. Only its SHA-256 digest and short prefix are stored.
- Tokens can be rotated or revoked. Revocation clears the active digest.
- The ingestion Edge Function accepts the device token over HTTPS and uses service-role access only after validating the token.
- Browser users cannot insert events or production actuals directly.

## Event contract

Supported event types:
- `cycle_completed`: order, work centre, operation, good/scrap quantities and unit.
- `production_counter`: cumulative counter name/type/value/epoch and production references.
- `machine_state`: running, idle, stopped, fault, setup, maintenance or unknown.
- `alarm`: alarm code and severity.
- `quality_result`: pass/fail result and production references.

Every event carries a source event ID, positive device sequence, occurrence timestamp and clock-synchronisation status. Device and asset identity come from the registered device record, not from user-supplied payload fields.

## Ordering and idempotency

- Event IDs are unique per device.
- Device sequence numbers are unique per device.
- Duplicate event IDs are idempotently ignored.
- Reusing a sequence number for a different event is counted as a conflict.
- A first observed event establishes the sequence baseline.
- Contiguous events are accepted. Events after a gap remain pending until missing sequence numbers arrive.
- When a gap is filled, the stored pending events are advanced in sequence order.
- Events older than the current sequence are marked out of order and never create actuals.

## Verification gates

A `cycle_completed` event creates a verified production actual only when:
1. The device token is valid and the registered asset is still present in the canonical registry.
2. The event is accepted in the contiguous device sequence.
3. The device reports a synchronised clock and offset within 5 seconds; timestamps more than 5 minutes in the future or older than 7 days are not verified.
4. The asset, production order, work centre and operation resolve through canonical IDs and explicit source-system mappings.
5. The production order has a canonical output unit and the event unit can be converted using the explicit unit registry.
6. Good and scrap quantities are valid, non-negative and not both zero.

The derived actual records source event ID, sequence, device, asset, order, work centre, operation, quantities, unit, occurrence time and verification basis.

**Meaning of verified:** the event passed Halberd's device-authentication, sequence, timestamp, identity and unit checks. It is not an independent physical measurement, quality certification or guarantee that a sensor/PLC is calibrated or truthful.

## Event and actual storage

- `factory_equipment_events` stores the event payload, hash, source sequence, processing status, verification status and provenance.
- `factory_production_actuals` is append-only from the application's perspective and stores verified cycle-completion quantities.
- `factory_equipment_counters` provides a place for counter baselines, but counter-delta actual materialisation is not enabled in this phase.
- Machine-state, alarm, quality and production-counter events are retained as informational events; they do not create production quantities in this release.
- Workspace members can read event history and verified actuals. Only service-role functions can ingest or commit them.

## Current limitations

- No OPC UA or MQTT edge gateway/subscriber is included yet. The endpoint accepts the event contract but does not itself connect to PLCs or robots.
- No device provisioning UI is included; the authenticated SQL RPCs exist for controlled setup.
- Production counters are stored as informational events; counter baseline/reset reconciliation and delta actuals remain to be implemented.
- Verified actuals are stored in their own table but are not yet merged into the Factory Operations dashboard's planned-versus-actual views.
- No machine control, PLC writes, robot program changes or safety-control operations are supported.
- The migration and Edge Function are not deployed to the connected Supabase project by this PR.

## Acceptance criteria

- Device tokens are generated once, hashed at rest, rotatable and revocable.
- Device identity is tied to a canonical asset and workspace.
- Event IDs and sequence numbers are idempotent and gap-aware.
- Clock, canonical mapping and unit checks gate actual creation.
- Only accepted cycle-completion events can create verified production actuals.
- Actual creation is idempotent and transactionally linked to its source event.
- RLS prevents browser-side event/actual writes.
- Tests cover token lifecycle, duplicate/conflicting events, sequence gaps, and actual creation.
