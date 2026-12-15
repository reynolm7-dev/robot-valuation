# Universal Robots RTDE → Factory Connect

## Purpose

This bridge forwards read-only Universal Robots RTDE observations into the same canonical equipment-event stream used by ERP/MES integrations. It does not install code on the robot, send robot commands, or create production quantities from telemetry.

The first release sends machine-state transitions (`running`, `idle`, or `unknown`), a bounded heartbeat while state remains unchanged, and an allowlisted snapshot of RTDE telemetry. Each event carries the registered workspace, device and canonical asset identities. The server persists the event, deduplicates by device/event ID and sequence, and records the source payload. These are informational observations; they do not become production actuals. The Factory Connect UI refreshes recent events automatically every 15 seconds while the workspace is visible.

## Provisioning

1. Create or select a canonical asset in the Factory Workspace.
2. In Factory Connect, register an equipment device against that canonical asset.
3. Copy the device token once. It is not stored in the workspace profile or emitted in logs.
4. Deploy `factory-equipment-ingest` only after the factory workspace, integration and equipment-event SQL are applied and tested. Because the gateway uses a device bearer token rather than a Supabase user JWT, the function must be deployed with platform JWT verification disabled (`verify_jwt = false`). The gateway sends the project publishable key in `apikey` and the one-time device token in `Authorization: Bearer`; the publishable key is public and is not treated as authentication. The function validates the device token by its stored SHA-256 hash. Do not apply this setting to the user-authenticated ERP/MES source-sync function.
5. Run the bridge on a small PC or industrial gateway on the same network as the robot. The gateway needs outbound HTTPS access to the Halberd Supabase project and TCP access to the robot RTDE port (normally 30004).

## Runtime

Requires Node.js 20 or later. No additional npm package is required.

Set these environment variables on the gateway (use a protected service manager/environment file; do not commit secrets):

| Variable | Required | Meaning |
|---|---|---|
| `HALBERD_RTDE_HOST` | yes | Robot controller hostname or IP reachable from the gateway |
| `HALBERD_FACTORY_CONNECT_URL` | yes | Supabase function URL ending in `/functions/v1/factory-equipment-ingest` |
| `HALBERD_SUPABASE_PUBLISHABLE_KEY` | yes | Project publishable API key, sent in the `apikey` header; it is not the device authentication credential |
| `HALBERD_DEVICE_ID` | yes | Device UUID returned by Factory Connect provisioning |
| `HALBERD_WORKSPACE_ID` | yes | Factory workspace UUID |
| `HALBERD_ASSET_CANONICAL_ID` | yes | Canonical asset ID selected during device registration |
| `HALBERD_DEVICE_TOKEN` | yes | One-time device bearer token |
| `HALBERD_RTDE_PORT` | no | RTDE TCP port; defaults to 30004 |
| `HALBERD_RTDE_HZ` | no | RTDE subscription frequency; defaults to 10 Hz |
| `HALBERD_HEARTBEAT_MS` | no | Minimum interval between unchanged-state events; defaults to 10,000 ms |
| `HALBERD_RTDE_SPOOL_DIR` | no | Durable local queue directory; defaults to `~/.halberd/factory-connect/<device-id>` |
| `HALBERD_SOURCE_SYSTEM` | no | Source-system label; defaults to `universal_robots_rtde` |

Start it with:

```bash
node monitor/factory-connect.mjs
```

The bridge reconnects after controller/network interruption. Events are appended to a local NDJSON spool and fsynced before transmission. Events are acknowledged and removed only after the ingestion endpoint returns a successful response. Sequence numbers survive restarts. A lock prevents two processes from using the same spool directory.

## Running it as a persistent Linux service

The repository includes `monitor/factory-connect.service`, a hardened systemd unit. Install the application at `/opt/halberd/robot-valuation`, create a dedicated `halberd` service account, and prepare the protected spool directory:

```bash
sudo useradd --system --home /var/lib/halberd --shell /usr/sbin/nologin halberd
sudo install -d -o halberd -g halberd -m 0700 /var/lib/halberd/factory-connect
sudo install -d -o root -g halberd -m 0750 /etc/halberd
sudo install -o root -g halberd -m 0640 /dev/null /etc/halberd/factory-connect.env
```

Populate `/etc/halberd/factory-connect.env` with the required variables above, plus:

```bash
HALBERD_RTDE_SPOOL_DIR=/var/lib/halberd/factory-connect/<device-id>
```

Install and start the service:

```bash
sudo install -m 0644 monitor/factory-connect.service /etc/systemd/system/factory-connect.service
sudo systemctl daemon-reload
sudo systemctl enable --now factory-connect.service
sudo systemctl status factory-connect.service
sudo journalctl -u factory-connect.service -f
```

The gateway needs outbound TCP access to the robot's RTDE port and outbound HTTPS to Supabase. Keep the environment file root-owned and group-readable only by the service group. Never put the device token in source control or command-line arguments.

## Trust and production-data boundary

- RTDE is read-only. The bridge only negotiates output fields and subscribes to data.
- The device token is sent only as an HTTPS bearer token to the configured Halberd ingestion endpoint; the project's public publishable key is sent separately in `apikey`.
- The local spool contains operational telemetry; protect it with OS-level access controls and disk encryption where required.
- The bridge labels its clock quality `unknown`. Machine-state telemetry is therefore not eligible to generate production actuals.
- RTDE's standard output fields do not by themselves prove a completed production cycle, order, operation, quantity or unit. Production actuals must come from an explicit, validated cycle/counter integration and canonical mappings; this bridge deliberately does not infer them.
- No robot motion, program upload, configuration change or control command is sent.

## Operational acceptance tests

- Simulated UR controller: successful RTDE negotiation, output setup and stream.
- Network interruption: events remain in the durable spool and are delivered in order after recovery.
- Process restart: next sequence is greater than every previously queued or acknowledged sequence.
- Duplicate submission: server-side event ID/sequence constraints suppress duplicate records.
- Revoked device token: server rejects ingestion and the local spool remains intact.
- Unknown runtime state: event is stored as `unknown`, never guessed as running or stopped.
- Factory Workspace: the event's canonical asset ID resolves to the same asset used by ERP/MES mappings.