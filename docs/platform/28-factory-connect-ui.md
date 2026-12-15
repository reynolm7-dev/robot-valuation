# Factory Connect workspace interface

## What the UI adds

The Factory Workspace now has a Connect section with three areas:

1. **ERP/MES source connections**
   - Configure an OData v4 service URL and relative resource path.
   - Choose one record type: production orders, execution, material snapshots or WIP.
   - Map source fields using safe dotted paths.
   - Enter a read-only bearer credential; it is sent only to the credential-provisioning RPC and cleared from the input after success.
   - Trigger a manual sync through the authenticated `factory-source-sync` Edge Function.
   - Rotate or delete a connection credential through the role-gated RPCs.

2. **Equipment event devices**
   - Register a gateway against an existing canonical asset.
   - The device bearer token is displayed once after creation or rotation; the UI selects it for copying and does not persist it in the factory profile.
   - Device metadata shows status, token prefix, last contiguous sequence and last-seen time.
   - Revoke a device credential when the gateway is retired or compromised.
   - Provisioning is disabled until the workspace contains a canonical asset entity.

3. **Verified production actuals**
   - Read the latest 20 records from `factory_production_actuals`.
   - Show occurrence time, canonical order/operation references, good/scrap quantities, unit and source sequence.
   - These are the cycle-completion actuals that passed the event verification gates documented in [27-equipment-event-pipeline.md](27-equipment-event-pipeline.md).

## Permissions and secret handling

- Workspace members can view connection/device/actual metadata under RLS.
- Owner/editor permissions are enforced by the SQL RPCs, not trusted to the UI.
- Only owners can delete ERP/MES connections; owners and editors can create/rotate source credentials and device tokens.
- The UI never reads the Vault secret, source bearer token or device token hash.
- Source credentials are not included in the versioned factory profile.
- The device token is shown only in the immediate create/rotate response. Store it in the edge gateway's secret manager.

## Current limitations

- OData sync remains manual; no background schedule is configured.
- The source-record list/reconciliation queue is not yet a full UI. Imported rows remain in the staging tables and unmatched mappings require canonical identity work.
- The equipment event endpoint is available as a server contract, but no OPC UA/MQTT gateway/subscriber is included.
- Verified actuals are visible here but are not yet merged into the Factory Operations planned-versus-actual calculations.
- The Edge Functions and SQL migrations must be deployed to the connected Supabase project before these controls become operational.
- No machine control, PLC writes or robot program changes are supported.
