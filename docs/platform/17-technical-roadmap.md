# 17. Halberd technical roadmap

Status, 16 December 2026: engineering plan for Halberd Connect and the layers above it. It describes what exists today,
what Halberd should build next and in what order. It is not a promise of dates. A phase ends when its exit criteria are
met, not when its months run out.

**What this replaces.** This document supersedes [07-roadmap.md](07-roadmap.md) wherever the two disagree. Section 16
lists each conflict. It also changes the build order in section 5 of [12-factory-platform.md](12-factory-platform.md):
Connect now comes before the Design and Build workflows, because the strategy is connectivity first.

**What stays true from earlier documents.**
- Halberd only reads equipment. No connector writes to a robot, PLC or machine. Control is out of scope for every phase
  except phase 5, and even there only through separate, authorised, safety-validated control systems that Halberd does
  not provide.
- Every figure comes from the engine in `monitor/` and has one definition in `monitor/metrics.mjs` and
  `monitor/scorecard.mjs`.
- Simulated data is always labelled. Halberd does not monitor humanoids or mobile robots today: `monitor/fleet.mjs` is a
  simulation for the mixed-fleet demo only.
- The agent stays rules-based until Halberd is funded ([15-agent-first-redesign.md](15-agent-first-redesign.md),
  section 5.1).

---

## Contents

1. Principles
2. Current architecture
3. Target architecture
4. Layer 2: connectivity and edge
5. Layer 3: unified factory data model
6. Layer 4: factory intelligence
7. Layer 5: applications and AI
8. API versioning
9. Security programme
10. Reliability and testing
11. Observability
12. Deployment options
13. Integrations sequence
14. Phase-by-phase engineering plan
15. Key technical risks
16. Changes to the older roadmap
17. Decisions log

---

## 1. Principles

1. **Read-only first.** The first release of every connector reads. Write paths are not built, not hidden behind a flag,
   and not present in the code.
2. **Outbound only.** The edge gateway opens connections out to Halberd. Nothing on the internet can open a connection
   into the factory network.
3. **Nothing lost when the internet drops.** Data is written to disk on the gateway before it is sent, and sent in order
   once the link is back.
4. **One model, many sources.** Every connector maps its data onto the same hierarchy and the same signal names. Pages and
   the agent never read a connector's raw format.
5. **Every number has a definition.** A metric has a unit, a calculation, a source, the levels it applies to, a basis
   (measured, calculated, estimated, projected) and data-quality rules. No definition, no metric on screen.
6. **Small and cheap until funded.** The budget today is a few hundred euro a year. Everything in phase 1 runs on free
   tiers. Section 14 says, phase by phase, what needs funding.
7. **Claims follow evidence.** No integration is called working until it has run on real equipment or on an agreed
   validated environment. This rule comes from 07 and stays.

---

## 2. Current architecture

This is the system as it is in the repository today.

```
 Factory network                                   Internet                     Halberd cloud (Supabase, EU region)
 ---------------                                   --------                     -----------------------------------
 UR arm (e-Series, CB3)
   RTDE port 30004  ---read--->  Factory PC                                     Postgres
   Dashboard 29999  ---read--->  monitor/agent.mjs                               monitor_sites (hashed site token)
                                  monitor/rtde.mjs                               monitor_uploads (JSONB per file)
                                  monitor/dashboard.mjs                          monitor_alerts, monitor_activity
                                  monitor/rules.mjs (summaries, findings)        monitor_api_keys, monitor_reports
                                  baseline.json                                  factory_workspaces (+ revisions)
                                  raw/ (gzip JSONL, capped)                      RLS on every table
                                  outbox/ -> sent/ | rejected/                  
                                  monitor/outbox.mjs  ---HTTPS 443 out--->       RPC monitor_ingest(token, kind, name, body)
                                                                                 Triggers: alerts.sql, rules.sql
                                  (offline mode: outbox copied by hand,         pg_cron: quiet-site check
                                   read in with monitor/pull.mjs --from)        Edge Function: functions/hook-relay
                                                                                 Email (Resend via Vault), chat, work orders
 Browser (GitHub Pages)
   site/app/*.js  <--- Supabase Auth + REST/RPC (publishable key, RLS) ---
   site/app/engine/*.js  (copied from monitor/*.mjs by tools/build-site.mjs)
   demo sites generated in the browser (monitor/demo-site.mjs), never stored
```

### Components and files

| Area | What exists | Files |
|---|---|---|
| UR connector | RTDE protocol v2 client that only subscribes to outputs; Dashboard Server queries for model, serial, software version and loaded program | `monitor/rtde.mjs`, `monitor/dashboard.mjs` |
| Edge agent | All-day monitor: hourly summaries, 2-minute stop windows, raw data with a disk cap, baseline learning, reconnect with backoff, clock mapping from controller to PC time | `monitor/agent.mjs`, tests in `monitor/agent.test.mjs` |
| Store and forward | One JSON file per message, written atomically (temp file then rename), sent oldest first, moved to `sent/` or `rejected/`, `sent/` pruned after 60 days | `monitor/outbox.mjs` |
| Setup check | Ten-second check of Node, config, Dashboard Server, one second of RTDE and the upload; result shown on the app's Connect page | `monitor/check.mjs` |
| Ingest | One RPC, `monitor_ingest`, authenticated by a per-site token whose SHA-256 is stored. Size limit 600 kB, 2,000 uploads a day per site, duplicates ignored by `(site_id, name)` | `supabase/monitor.sql` |
| Alerts and rules | Triggers on each upload send email, chat and work orders; work orders go through an Edge Function that refuses private addresses and redirects | `supabase/alerts.sql`, `supabase/rules.sql`, `supabase/functions/hook-relay/` |
| API out | One RPC, `halberd_api(key, action, args)`, with hashed keys scoped to a site and to read or read-write | `supabase/api.sql`, `docs/api.md` |
| Lifecycle profile | Versioned factory profile with provenance on assumptions, stored in its own tables with revisions | `monitor/factory-profile.mjs`, `supabase/factory-workspaces.sql` |
| Operational model | Organisation, site, line, asset, hours and typed events built in memory from one site's loaded data | `monitor/model.mjs`, `monitor/metrics.mjs`, `monitor/scorecard.mjs` |
| Intelligence | Anomalies, what changed, asset economics, Ask Halberd typed answers, insights | `monitor/anomaly.mjs`, `explain.mjs`, `economics.mjs`, `ask.mjs`, `intel.mjs`, `insights.mjs` |
| Applications | Static app: Agent page, command centre modules, Factory Workspace | `site/app/` |
| Build and CI | Engine copied into the browser bundle with a check that no Node module is imported at load; unit tests, Playwright site checks and the SQL and RLS suite | `tools/build-site.mjs`, `tools/checks/`, `.github/workflows/test.yml`, `.github/workflows/pages.yml`, `supabase/tests/run.sh` |

### What is real and what is not

| Capability | State |
|---|---|
| UR arms over RTDE and Dashboard Server | Built. Tested on URSim and recorded captures. First factory installation still to come. Windows service set-up untested |
| CNC, conveyors, palletisers, welders | Hour format defined in `monitor/machines.mjs`. Data exists only in demo sites: real sites load `machines: []` in `site/app/data.js`. No machine adapter exists |
| OPC UA, MQTT | Not built |
| Humanoids, mobile robots | Not monitored. Simulated in the demo only |
| CSV import of parts and quality | Built (`monitor/parts.mjs`) |
| Webhooks, chat, email, REST API out | Built |

### Gaps found while writing this plan

These are specific to the current code and shape the phase 1 work.

1. **One shared token per site.** Every gateway on a site uses the same token, sent in the request body. There is no
   device identity, no rotation path other than SQL, and no way to revoke one gateway without the others.
2. **The outbox has no cap.** Raw data is capped by `rawCapMb`, but `outbox/` grows without limit during a long outage.
3. **Head-of-line blocking.** `Outbox.flush` stops at the first failure so that files arrive in order. A file that fails
   for a reason other than the three "reject" patterns (for example a persistent 401 or 413) blocks everything behind it.
4. **Event time is not indexed.** `monitor_uploads` is indexed on `received_at`. After an outage, files arrive late, so
   any query by time of production must read `periodFrom` from the JSON body.
5. **No schema check at ingest.** Bodies carry `v: 1`, but `monitor_ingest` accepts any JSON object under the size limit.
6. **PC clock is trusted.** The agent maps controller time onto the PC clock, but does not check the PC clock itself
   against a time source.
7. **SQL is applied by hand.** Schema files are run in the SQL editor. The SQL and RLS suite runs on pull requests
   (`test.yml`), which corrects a finding in [13-implementation-audit.md](13-implementation-audit.md), but not in the
   deploy workflow (`pages.yml`), and there is no migration history.
8. **The hierarchy lives in JSON settings.** Areas, lines, `lineOf` and `place` are keys in `monitor_sites.settings`.
   `model.mjs` builds one organisation per site.

---

## 3. Target architecture

```
 Layer 5  Applications and AI
          Agent page, Operations, Maintenance, Planning, Financials, Factory Workspace, Reports
          Agent: rules engine today; later a paid language model calling engine tools (read and suggest only)
                                   |  versioned API (v1), typed answers with sources
 Layer 4  Factory intelligence
          Metric registry (definitions, units, data-quality rules), KPI engine, events, anomalies,
          what changed, economics, forecasts, recommendations. Pure modules in monitor/, tested.
                                   |
 Layer 3  Unified factory data model (ISA-95 inspired)
          Organisation > site > area > line > cell > asset; product, process step, signal, event,
          connector, gateway, observation. Relational store + time-series tables + event table.
                                   |  ingest API (v1): signed envelopes, idempotent, schema-checked
 ----------------------------------+-----------------------------  internet, HTTPS 443 outbound only
 Layer 2  Connectivity and edge
          Halberd gateway (one per site or per cell)
            connectors: UR RTDE + Dashboard | OPC UA client | MQTT subscriber | CSV drop folder
            mapping (tags to signals), validation, health, summaries
            disk buffer (outbox, capped) -> uplink (signed, in order, resumable)
            device identity (key pair made on the gateway), signed updates
                                   |  read only
 Layer 1  Physical equipment
          robot controllers, PLCs, CNC controllers, sensors, existing plant brokers and historians
```

The shape is close to today's. The gateway grows from `monitor/agent.mjs`. The cloud stays on Supabase. The engine stays
in pure modules that run in Node and the browser. The main additions are device identity, a connector interface, a
normalised hierarchy and time-series tables, and a versioned API.

---

## 4. Layer 2: connectivity and edge

### 4.1 Components

| Component | Job | Starts from |
|---|---|---|
| Connector interface | One contract every connector meets: `identify()`, `browse()`, `subscribe(signals)`, `health()`, `close()`. No write method exists on the interface | `RtdeClient` in `monitor/rtde.mjs` |
| UR connector | RTDE and Dashboard Server, as today | `monitor/agent.mjs`, `rtde.mjs`, `dashboard.mjs` |
| OPC UA connector | Client that browses the address space, reads and subscribes (monitored items). Session as a read-only user | new |
| MQTT connector | Subscribes to an existing plant broker's topics. Decodes plain JSON and Sparkplug B payloads | new |
| CSV connector | Watches a drop folder for exports (parts, quality, alarms) | `monitor/parts.mjs` |
| Mapping | Turns a connector's tags into Halberd signals with unit, scale and asset id. Stored as a versioned mapping file per site | new |
| Validation | Range, unit, staleness, duplicate and clock checks on every sample before it is summarised | parts of `monitor/rules.mjs` |
| Summariser | Hourly summaries and event windows, as today, now per signal and per asset | `rules.mjs` `summarise`, `toWire` |
| Disk buffer | Outbox with a cap, priorities and a dead-letter folder | `monitor/outbox.mjs` |
| Uplink | Signs and sends envelopes in order, resumes after outages, backs off | `supabasePoster` in `outbox.mjs` |
| Health | Heartbeat, connector state, buffer depth, clock offset, disk space, version | the `agent` block in each summary, `status-` files |
| Discovery and set-up | Finds controllers on the cell network (by address range the factory gives), proposes mappings, runs the setup check | `monitor/check.mjs` |
| Connector manager | Which connectors and versions run on which gateway, recorded in the cloud and shown on the Connect page | new (phase 2) |

### 4.2 Gateway runtime: Node or Go

| | Node (today) | Go |
|---|---|---|
| Fit with existing code | `agent.mjs`, `rules.mjs` and the engine already run on Node 20. Summaries are computed by the same code as the browser | Would mean porting `rules.mjs` and keeping two copies in step |
| OPC UA library | `node-opcua`: mature, wide coverage of the specification, MIT licence | `gopcua`: usable, smaller feature set |
| MQTT library | `mqtt` (MQTT.js): mature | `paho.mqtt.golang`: mature |
| Footprint | Larger. Needs Node installed, or a single executable build | Small single binary, easy cross-compilation |
| Skills today | One codebase, one language | New language for a one-person team |

**Recommendation: Node for phases 1 and 2.** It reuses the summariser and the engine, and `node-opcua` is the most
complete open-source OPC UA stack in either language. Reduce the footprint later with Node's single-executable
applications or a pinned portable Node. **Revisit Go** if the gateway has to run on small ARM devices with tight memory,
or if a hardware partner needs a single static binary. This is decision D1.

**Dependencies.** Today the repository has no runtime dependencies, and 07 said to add none. The gateway will need two
(`node-opcua`, `mqtt`). Rule from now on: the gateway lives in its own folder (`gateway/`, proposed) with its own
`package.json` and lockfile, every dependency pinned to an exact version and reviewed for licence and maintenance, and a
software bill of materials produced at build. The browser engine (`ENGINE` in `tools/build-site.mjs`) stays free of
dependencies. Gateway modules that import Node built-ins must never be added to `ENGINE`; the build already fails if
one is.

### 4.3 OPC UA

- **Library:** `node-opcua` client. Alternatives: open62541 (C, needs bindings), Eclipse Milo (Java), the OPC
  Foundation .NET stack. All are heavier for a Node gateway.
- **Security:** connect with `SignAndEncrypt` and the Basic256Sha256 or newer policy where the server supports it. The
  gateway has its own application instance certificate, made on first start. The server's certificate is trusted
  explicitly at set-up (shown to the factory's engineer with its thumbprint), never trusted automatically. `None` is
  allowed only on an isolated test bench and is logged as a warning on every connect.
- **Read-only, twice.** The factory creates a user on the OPC UA server with browse, read and subscribe rights only. In
  Halberd's code, the connector wraps the session and exposes no write or method-call function. A test checks that the
  connector module never references the library's write or call methods.
- **Subscriptions over polling.** Monitored items with a sampling interval per signal (typically 100 ms to 1 s) and a
  queue on the server side, so short gaps do not lose changes.
- **Information models.** Start with plain browsing and a mapping file. Add OPC UA companion specifications (machinery,
  robotics, machine tools) as mapping templates once a real server exposes them.

### 4.4 MQTT

- **Role in phase 1:** Halberd's gateway is a subscriber on the factory's own broker. It publishes nothing to the plant
  network. Its broker credentials should allow subscribe only; the factory sets that in the broker's access list.
- **Client:** MQTT.js, MQTT 3.1.1 and 5, TLS where the broker offers it.
- **Payloads:** JSON with a mapping file; Sparkplug B decoding (protobuf) for plants that use it.
- **Broker for tests and for sites with none:** Eclipse Mosquitto. Small, well known, runs in CI as a container. Other
  choices, such as EMQX, HiveMQ and VerneMQ, suit a cloud broker at scale. Halberd does not need a cloud broker in phases
  1 and 2, because the uplink is HTTPS (see 4.6). This is decision D3.

### 4.5 Device identity and authentication

Today a site token identifies the site. The target is one identity per gateway.

1. **Enrolment.** A site member creates a gateway in the app and gets a one-time enrolment code that lasts 24 hours.
2. **Key pair on the device.** On first start the gateway makes an Ed25519 key pair. The private key never leaves the
   device and is stored with file permissions limited to the service account (on Windows, the account the scheduled task
   runs as; later, the Windows certificate store or a TPM where available).
3. **Registration.** The gateway sends its public key with the enrolment code. The cloud records it in a `gateways`
   table, linked to the site and the organisation, and burns the code.
4. **Signed uploads.** Each request carries the gateway id, a timestamp, a nonce and a signature over the body hash. An
   Edge Function checks the signature, the clock window (for example five minutes) and the nonce, then writes through the
   same insert path as `monitor_ingest`.
5. **Revocation and rotation.** Revoking a gateway is one click and affects only that gateway. Keys rotate by a signed
   request from the old key that registers a new one.
6. **Migration.** `monitor_ingest` with a site token stays during phase 1 for existing installs, and is switched off per
   site once its gateway has enrolled.

Alternative considered: mutual TLS with client certificates. It is the stronger industry pattern, but managed Supabase
does not terminate client certificates for Halberd, so it would need a separate ingress service. Signed requests give
per-device identity on the free tier. Revisit mutual TLS with a dedicated ingest service when funded (decision D4).

### 4.6 Outbound-only sync

- **Transport:** HTTPS on port 443, initiated by the gateway. Works through most factory firewalls and proxies; the
  gateway already supports `HTTPS_PROXY` on Node 22.21 or later (see `monitor/README.md`).
- **Envelope (v1):**
  `{ v: 1, kind, gateway, site, seq, id, periodFrom, periodTo, schema, body, sha256 }`.
  `id` is the idempotency key (today the file name does this job, with `unique (site_id, name)`). `seq` is a per-gateway
  counter so the cloud can see gaps.
- **Order and resumption:** sent oldest first, as today. The cloud returns the highest `seq` it holds, so a gateway that
  restarts knows where to resume.
- **No commands down.** The cloud can return only an acknowledgement and, from phase 2, a pointer to a signed
  configuration or update the gateway may choose to fetch. It cannot instruct the gateway to write to equipment, because
  no such function exists on the gateway.
- **Offline mode stays.** A factory that allows no internet link keeps the outbox and sends it by hand, as today
  (`monitor/pull.mjs --from`).

### 4.7 Buffering on disk

| Item | Today | Target |
|---|---|---|
| Format | One JSON file per message | Keep it. Simple, inspectable by IT, survives power cuts with the temp-then-rename write already in `Outbox.put`. Revisit an embedded database (SQLite) only if file counts become a problem |
| Cap | None on `outbox/` | Cap by size (default 1 GB) and by age. When full, drop the oldest event windows first, then raw-derived extras, and keep hourly summaries and health longest. Every drop is counted and reported |
| Priorities | One queue | Health and summaries first, event windows next, bulk last |
| Poison files | A persistent non-reject failure blocks the queue | After N attempts over M hours, move the file to `deadletter/`, report it in health and continue |
| Integrity | None | SHA-256 of the body in the envelope, checked by the cloud |
| Raw data | Capped gzip JSONL in `raw/` | Unchanged. Raw high-rate data stays on site unless the factory asks otherwise |

### 4.8 Versioned connector management

- Each connector has a semantic version and a conformance record (section 10). The gateway reports the versions it runs
  in every heartbeat (it already reports `agent.version`).
- Phase 1: updates are manual. The engineer copies a release and restarts the service.
- Phase 2: releases are signed (section 9.5). The gateway may fetch an approved update from the cloud, verify the
  signature, keep the previous version and roll back if the new one fails its health check.
- A site can pin a version. Nothing updates during a production shift unless the factory allows it.

---

## 5. Layer 3: unified factory data model

### 5.1 Target hierarchy

ISA-95 inspired, not a full implementation. Names follow Halberd's plain style.

```
Organisation                      (ISA-95 enterprise)
 └─ Site                          (site)            timezone, calendar, shifts
     └─ Area                      (area)            kind: work, charging, restricted, store
         └─ Line                  (work centre)     target, output asset
             └─ Cell              (work unit)       optional; a line may have assets directly
                 └─ Asset         (equipment)       stable id, kind, maker, model, serial, lifecycle state
                     ├─ Signal    tag mapped to a canonical name, unit, scale, source connector
                     ├─ Observation  hourly and event-level values with event time and ingest time
                     └─ Event     fault, stop, alarm, maintenance, program change, quality, note
Product, product revision          what is made
Process step                       ordered operations with cycle time and yield (from factory-profile processSteps)
Connector, gateway                 where data comes from, with version and health
Data-quality observation           freshness, gaps, invalid values, clock offset, per signal and hour
```

### 5.2 Where each piece comes from today

| Target entity | Today | File |
|---|---|---|
| Organisation | Made up per site: `org:${data.id}` | `monitor/model.mjs` `buildModel` |
| Site | `monitor_sites` row plus `settings`; planned factories in `factory_workspaces` | `supabase/monitor.sql`, `supabase/factory-workspaces.sql` |
| Area | `settings.areas`, placement in `settings.place` | `monitor/model.mjs` |
| Line | `settings.lines`, `settings.lineOf`, `settings.line`; default `Main line` | `monitor/model.mjs` |
| Cell | Not modelled | |
| Asset | Built in memory: arm by serial, fleet robots by id, machines as `m:<id>` | `monitor/model.mjs` |
| Signal | Fixed RTDE field list | `DEFAULT_FIELDS` in `monitor/rtde.mjs` |
| Observation | Hourly summaries as JSONB files | `monitor_uploads` |
| Event | Typed events built in memory from stops, alarms, repairs, fixes | `monitor/model.mjs` |
| Product, process step | Planned factory profile only | `monitor/factory-profile.mjs` |

### 5.3 Migration steps

Each step ships with tests, keeps existing pages working and can be rolled back.

1. **Contract first.** A pure module (`monitor/hierarchy.mjs`, proposed) defines ids, levels, kinds and validation, in
   the style of `factory-profile.mjs`. Ids are stable and never reused. An arm's asset keeps its serial as its external
   id, so URLs and reports do not change.
2. **Organisations.** Tables `organisations` and `organisation_members` with roles. Each existing `monitor_sites` row and
   each `factory_workspaces` row gets an `organisation_id`. RLS moves from site membership alone to organisation
   membership plus site membership. Tests in `supabase/tests/`.
3. **Hierarchy tables.** `areas`, `lines`, `cells`, `assets`, each with `site_id`, `organisation_id`, provenance and
   `valid_from` and `valid_to`, so a move keeps its history.
4. **Backfill.** A one-off, re-runnable script reads `settings.areas`, `lines`, `lineOf`, `place` and `robots` and writes
   the tables. The settings keys stay as they are and are not deleted.
5. **Read both.** `model.mjs` reads the hierarchy tables when present and falls back to settings. A reconciliation test
   checks that both paths give the same model for every demo site.
6. **Write once.** The app's Settings pages write to the tables. Settings keys become read-only, then are removed one at
   a time.
7. **Signals and observations.** A `signals` table (asset, canonical name, unit, source) and an hourly observation table
   filled from each upload (section 5.4). `monitor_uploads` stays as the raw landing zone.
8. **Planned to installed.** A planned asset in a factory profile links to an asset id when it is delivered, and records
   any substitution, as [12-factory-platform.md](12-factory-platform.md) section 3 requires.

### 5.4 Stores

| Data | Store | Reason |
|---|---|---|
| Hierarchy, products, profiles, users, roles, audit | Postgres tables | Relational, small, needs RLS and joins |
| Hourly summaries per asset and signal | Postgres table partitioned by month, indexed on `(asset_id, period_from)` | A few thousand rows a day per site. Plain Postgres handles years of this |
| Events (stops, alarms, faults, notes) | Postgres table with event time and ingest time | Needed for timelines and agent citations |
| Raw uploads | `monitor_uploads`, as today | Audit trail and re-processing |
| High-rate raw data | Stays on the gateway | Volume and customer preference |

**Time-series choice (decision D2).** Plain Postgres with monthly partitions and hourly rollups is enough for hourly data
on the free tier. TimescaleDB adds compression and continuous aggregates, but its availability on managed Supabase
depends on the Postgres version, so check the current position before relying on it. Dedicated time-series databases
(InfluxDB, QuestDB, ClickHouse) only become worth their running cost if Halberd starts storing sub-second data in the
cloud, which phases 1 and 2 do not plan.

### 5.5 Data rules

The ten model rules in section 3 of [12-factory-platform.md](12-factory-platform.md) and the rules in
[05-data-model.md](05-data-model.md) apply. Three matter most for Connect:
- every observation stores event time and ingest time;
- units are canonical inside, converted at the edge by the mapping;
- missing values stay missing. A gap is shown as a gap, never as zero.

---

## 6. Layer 4: factory intelligence

| Component | Today | Next |
|---|---|---|
| Metric registry | 32 metrics with unit, calculation, source, levels, basis (`monitor/metrics.mjs`) | Add for each metric: required signals, minimum data coverage (for example 80% of planned hours), staleness limit and what the page shows when the rule fails |
| KPIs | `scorecard.mjs` `HEADLINE` and `derive()` | Read from hierarchy and observation tables instead of in-memory settings |
| Events | Built in memory in `model.mjs` | Read from the events table, with source and quality |
| Anomalies | Median and MAD baselines (`anomaly.mjs`) | Same method; add data-quality gating |
| What changed | `explain.mjs` | Unchanged |
| Economics | `economics.mjs` | Unchanged; inputs gain provenance |
| Forecasts | Capacity planner (`planner.mjs`, `schedule.mjs`) | Calibration table: store each prediction and compare it with the outcome (07 stage 5, now phase 3) |
| Recommendations | Typed statements in `ask.mjs` | Unchanged shape; every recommendation names the evidence |

The engine stays pure and runs in both Node and the browser. Heavy queries move to SQL views or functions only when a
page becomes too slow in the browser, and then with a test that the SQL and the engine agree.

---

## 7. Layer 5: applications and AI

### 7.1 Applications

The app structure is set out in [15-agent-first-redesign.md](15-agent-first-redesign.md) section 4. For Connect, the
priorities are:
- **Connections** (step 5 of the 15 build plan): every gateway and connector with its state (Live, Simulated,
  Disconnected, Needs setup, Planned), data quality and access, which reads Read only for all of them.
- **Asset import**: create the hierarchy from a CSV or spreadsheet export (phase 2).
- **Integrator administration**: an integrator sees the sites of the organisations that invited them (phase 2).

The large UI files (`site/app/app.js`, `site/app/command.js`) are a known risk. New Connect pages go in focused modules.

### 7.2 AI foundation

This follows section 5.1 of [15-agent-first-redesign.md](15-agent-first-redesign.md).

**Now (free, rules-based):**
- The agent answers from `monitor/ask.mjs` and the engine. No AI service is called.
- Questions the matcher misses are logged in the browser only, so the first model work starts from real questions.
- Engineering to do now, at no cost:
  - Describe each engine function the agent uses (`ask`, `economics`, `whatChanged`, anomaly lists, scorecard) as a tool
    with a JSON schema for its arguments and its typed result, in a pure module.
  - Keep the typed statement shape (fact, calculated, estimate, prediction, recommendation) as the only answer format.
  - Build an evaluation set: questions, the expected tool calls and the expected figures, run in `npm test` against the
    demo sites.

**Once funded (paid language model):**
- The model calls engine tools and words the result. It never computes a figure itself. Every figure in an answer must
  match a tool result; a check rejects any answer whose numbers do not.
- Tools are read and suggest only. A suggestion becomes a card that waits for a person. There is no tool that writes to
  equipment, and none that sends anything outside Halberd without approval.
- The rules engine stays as the fallback when the model is unavailable or over budget. `?agent=off` remains the test for
  neither answering.
- The model is called from a server-side function (a Supabase Edge Function), with the provider key held in the platform's
  secret store, never in the browser or the repository. A per-organisation monthly budget cap stops calls when reached.
- Customer data is not used to train a model. Each organisation opts in. Only the data the tools return for that question
  is sent.
- Release gate: the evaluation set passes on figure accuracy, citation coverage, correct abstention and refusal of any
  action outside the tool list.

---

## 8. API versioning

Today there are two unversioned interfaces: `monitor_ingest` for gateways and `halberd_api(key, action, args)` for
customers (`supabase/api.sql`, `docs/api.md`).

| Rule | Detail |
|---|---|
| Versions in the name | `/v1/ingest` and `/v1/...` as Edge Functions, or `halberd_api_v1` as an RPC. The current functions become v0 and keep working |
| Envelope version | Gateways already send `v: 1`. The cloud rejects versions it does not know with a clear error, rather than storing them |
| Additive changes only within a version | New optional fields and new actions are fine. Renaming or removing a field needs a new version |
| Deprecation | At least six months' notice for customer APIs, shown in the response headers and in `docs/api.md`. Gateways older than two minor versions are flagged on the Connect page |
| Documentation | An OpenAPI description kept in the repository and checked in CI against the functions' actual inputs |
| Contract tests | Each version has tests that call it with recorded requests and compare responses |
| Writes | API writes stay limited to Halberd's own data (settings, reasons, causes). No API version will reach equipment |

---

## 9. Security programme

### 9.1 Reference

ISA/IEC 62443 is the reference. Halberd is a supplier of a component (the gateway) and a service (the cloud). The parts
that matter most are 62443-4-1 (secure development life cycle), 62443-4-2 (technical requirements for components) and
62443-3-3 (system requirements, zones and conduits). The aim in phases 1 and 2 is to follow their practices and keep
evidence. Formal certification is a funded, later step.

### 9.2 Threat model summary

| Asset | Threat | Main control |
|---|---|---|
| Robot or machine | Gateway used to send commands | No write path in any connector; read-only accounts on OPC UA and MQTT; RTDE inputs never configured |
| Factory network | Gateway used as a way in | Outbound only; no listening ports; runs as a non-admin service account where possible; on the cell network or a DMZ the factory chooses |
| Gateway | Stolen device or copied key | Per-device key, revocable in one click; disk holds only summaries and capped raw data |
| Uploads | Forged or replayed data | Signed envelopes, timestamp window, nonce, idempotency key |
| Cloud data | Cross-tenant access | RLS by organisation and site, tested in `supabase/tests/` |
| Customer API | Leaked key | Hashed keys, scope, last-used time, revoke (exists in `supabase/api.sql`) |
| Webhooks | Server-side request forgery | `hook-relay` refuses private addresses and redirects (exists) |
| Updates | Malicious update | Signed releases, verified on the gateway before install |
| Agent (later) | Prompt injection leading to actions | Read and suggest tools only; approvals for anything outside Halberd |

### 9.3 Identity and least privilege

- People: Supabase Auth, roles per organisation (owner, admin, engineer, viewer, integrator) and per site.
- Gateways: per-device keys (section 4.5).
- Halberd staff: `profiles.is_staff`, as today. Staff access to customer data is logged.
- The secret key (`sb_secret_...` or `service_role`) is used only by `monitor/pull.mjs` on Halberd's machine and by Edge
  Functions. Never in the browser, the gateway or the repository.

### 9.4 Secrets handling

- Cloud secrets in Supabase Vault and Edge Function secrets (already used for email and the relay address).
- Gateway secrets in a config file readable only by the service account. The enrolment code is single-use.
- CI has no production secrets. GitHub secret scanning and push protection on.
- A written rotation procedure for each secret, tried once a year.

### 9.5 Update signing

- Phase 1: releases are tagged in Git, built in CI, and published with a SHA-256 list. The engineer checks the hash.
- Phase 2: releases are signed (minisign or Sigstore cosign). The gateway verifies the signature against a public key
  it shipped with before applying anything. Windows code signing needs a paid certificate and waits for funding.

### 9.6 Encrypted transport and storage

- TLS for every link off the gateway. OPC UA SignAndEncrypt where offered; MQTT over TLS where offered. Where a plant
  protocol has no encryption, the gateway should sit on the same segment as the equipment and the factory should record
  that choice in the commissioning record.
- Supabase encrypts the database and backups at rest (see `supabase/README.md`).

### 9.7 Audit logging

- Extend `monitor_activity` into an append-only audit log per organisation: sign-ins, role changes, gateway enrolment and
  revocation, mapping changes, API key changes, exports, staff access.
- Gateways log locally: connections, reconnects, configuration changes, update attempts. The last 24 hours of these go up
  with health.

### 9.8 Segmentation

Halberd's set-up guide recommends:
- the gateway on the cell network, or a DMZ the factory chooses, with a firewall rule allowing only HTTPS out to
  Halberd's ingest host;
- equipment ports reachable only from the gateway;
- no inbound rule of any kind.

The guide also gives IT a one-page data list. It extends the "What's sent" paragraph in `monitor/README.md`.

### 9.9 External OT security review

- **Before the first production deployment** that uses the new gateway (phase 1): a focused review by a specialist OT
  security practitioner of the gateway, the connectors' read-only design, the enrolment and signing scheme and the
  installation guide. This needs funding or a partner arrangement. Until it is done, deployments are labelled as trials
  on networks the factory has segmented.
- **Before multi-site or integrator-managed deployments** (end of phase 2): a penetration test of the cloud and the
  gateway, and a gap review against 62443-4-1 and 4-2.
- **Before any phase 5 orchestration work**: a full safety and security assessment by qualified parties. Halberd would
  not be the control system.

---

## 10. Reliability and testing

### 10.1 What runs today

- `npm test`: unit tests for the engine and the agent (`monitor/*.test.mjs`), including `agent.test.mjs`.
- `node tools/checks/run-all.mjs`: Playwright checks of every page.
- `bash supabase/tests/run.sh`: schema, RLS and function tests on Postgres 16, run in `test.yml` on pull requests and
  branch pushes.

### 10.2 What to add

| Test | How | Where it runs |
|---|---|---|
| Connector conformance | One suite every connector passes: identity, browse, subscribe, units, clock handling, reconnect after the server restarts, reconnect after the network drops, gap reported, no write calls | `npm test` with fakes; CI with simulators |
| Read-only proof | For RTDE, a fake controller records every command byte the client sends and fails on anything but version, setup-outputs, start and pause. For OPC UA, a static check plus a test server that fails on any write or call | `npm test` |
| URSim | `universalrobots/ursim_e-series` as a container, then `probe.mjs` and a short `tools/ursim-demo.mjs --quick` run | A separate workflow, weekly and on demand, because the image is large and slow to start |
| OPC UA test server | A `node-opcua` sample server with a known address space, started in the test | `npm test` in the gateway package |
| MQTT broker | Eclipse Mosquitto as a CI service container | Gateway CI |
| Connection loss and recovery | A fault proxy (Toxiproxy, or a small Node proxy) between gateway and simulator, and between gateway and a fake ingest server: drops, delays, resets, half-open sockets, 500s, 401s, 413s | Gateway CI |
| Long outage | Fake clock: 72 hours offline, then reconnect. Check order, no duplicates, cap respected, drops counted | `npm test` |
| Power cut | Kill the process during `Outbox.put` and during flush; check no half files and no losses | `npm test` |
| Data integrity | Upload a recorded week, pull it back with `pull.mjs`, re-run `weekly.mjs`, compare with the local result byte for byte | CI |
| Clock drift | Controller clock slow, PC clock wrong by minutes; check the gateway reports the offset | `npm test` |
| Ingest | Envelope schema, signature, replay, idempotency, size, rate limit | `supabase/tests/` |
| Migrations | Each migration applied to a copy of the previous schema with sample data, then the RLS suite | `test.yml` |
| Soak | A gateway against URSim for seven days on a spare machine, before each gateway release | Manual, logged |

Also run the SQL suite in `pages.yml`, so a deploy cannot pass with failing database tests.

### 10.3 Reliability targets for phase 1

- No data loss for outages up to 72 hours at default caps.
- Reconnect to the robot within 60 seconds of it coming back (the current backoff tops out at 60 seconds).
- Upload backlog cleared within one hour of the link returning, for a 24-hour outage.
- Every gap visible on the Connect page with its start, end and cause where known.

---

## 11. Observability

| Signal | Source | Shown where |
|---|---|---|
| Gateway heartbeat | Hourly summary `agent` block (version, reconnects, offline minutes, pending files) today; a five-minute heartbeat from phase 1 | Connect page, quiet-site alert (`monitor_check_quiet` in `supabase/alerts.sql`) |
| Connector state | Gateway health per connector | Connections list |
| Data freshness | Newest event time per asset | Asset and site headers, agent answers |
| Ingest lag | `received_at` minus `periodTo` | Staff view; alert when it passes a threshold |
| Buffer depth and drops | Gateway health | Connect page |
| Clock offset | Gateway health | Connect page; data-quality flag when above a limit |
| Data quality per hour | Validation results | Metric pages hide or flag figures that fail their coverage rule |
| Cloud errors | Supabase logs, Edge Function logs | Staff view |
| Alert delivery | `monitor_alerts`, `monitor_hook_outbox` status | Staff view, as today |

Phase 1 uses only what Supabase and the gateway provide. A hosted error and log service, or OpenTelemetry export to one,
waits for funding.

---

## 12. Deployment options

| Option | What runs where | State |
|---|---|---|
| Cloud | Gateway on site, everything else in Halberd's Supabase project (EU region) and on GitHub Pages | Today's model |
| Edge only | Gateway keeps all data on site. The outbox is copied out by hand and read with `pull.mjs --from` | Today's offline mode |
| Hybrid | Gateway buffers and summarises locally and keeps raw data; the cloud holds summaries, events and the model | The phase 1 and 2 target. It is today's model with a stronger gateway |
| Customer-hosted cloud | Halberd's cloud stack on the customer's own infrastructure. Supabase is open source and can be self-hosted | Later, on request, funded. Needs packaging, upgrade and support processes |
| Local viewing during outages | The gateway serves a read-only local status page on the cell network | Phase 2 option; adds a listening port on the local network only, so it needs its own review |

---

## 13. Integrations sequence

Read first. Writes into another system only with an agreed ownership rule, audit and approval.

| Order | Integration | Direction | Phase | State |
|---|---|---|---|---|
| 1 | CSV import: parts, quality | In | 1 | Built (`monitor/parts.mjs`) |
| 2 | REST API out, CSV export | Out | 1 | Built (`docs/api.md`) |
| 3 | Email, chat, work-order webhooks | Out | 1 | Built (`supabase/alerts.sql`, `rules.sql`, `hook-relay`) |
| 4 | Asset and hierarchy import from spreadsheet | In | 2 | Planned |
| 5 | Maintenance systems (CMMS): read work orders and asset lists | In | 3 | Planned |
| 6 | ERP: production orders, products, routings | In | 3 | Planned |
| 7 | MES: order status, counts, scrap | In | 3 | Planned |
| 8 | Quality systems: inspection results, non-conformances | In | 3 to 4 | Planned |
| 9 | Historians (where a site already has one): read through their OPC UA or REST interface | In | 2 to 3 | Planned |
| 10 | Writing work orders into a CMMS directly (beyond the webhook) | Out, approved | 3 | Planned |
| 11 | Equipment makers' cloud APIs | In | As customers need | Planned |

---

## 14. Phase-by-phase engineering plan

Planning assumptions, not calendar promises. Each phase starts when the one before has met its exit criteria.

### Phase 1: connectivity foundation (planning assumption 0 to 6 months)

| Work | Detail |
|---|---|
| Reliable UR connector | Close the gaps in section 2: outbox cap, dead-letter folder, priorities, clock check in `check.mjs`, Windows service tested and documented |
| Connector interface | Extract the contract from `rtde.mjs` and `agent.mjs`; UR becomes the first connector behind it |
| OPC UA foundation | Read-only client, certificate handling, browse, subscribe, mapping file; tested against a test server in CI. Not called working until it has run on a real server |
| MQTT foundation | Subscriber with JSON and Sparkplug B decoding; tested against Mosquitto in CI. Same rule on claims |
| Edge gateway architecture | `gateway/` package with its own lockfile; health heartbeat; signed envelopes; per-device enrolment |
| Equipment registry | `gateways`, `connectors`, `assets` tables; Connect page lists them |
| Unified asset hierarchy | Migration steps 1 to 5 in section 5.3 |
| Data validation and health | Validation at the edge; data-quality fields per hour; metric coverage rules |
| Secure cloud ingestion | `/v1/ingest` Edge Function: signature, schema, idempotency, event-time index |
| Read-only monitoring | Existing app pages read from the new tables, with the old path as fallback |
| Security | Threat model written up; audit log; installation and segmentation guide; external OT review booked before the first production deployment of the new gateway |
| Tests | Conformance suite, fault proxy, long outage, power cut, SQL in `pages.yml` |

**Exit criteria:**
- Three production deployments, or equivalent validated environments agreed in writing, running for at least four weeks
  each with no unexplained data loss.
- Onboarding repeatable from the written guide: a new site goes from unboxed gateway to first data in one visit, and the
  setup check passes first time on at least two of the three.
- Documented value for each deployment: what was found, what changed, what it was worth to the factory, recorded with the
  factory's agreement.
- Recovery behaviour documented and tested: robot restart, cable pull, internet outage of at least 24 hours, gateway power
  cut.
- OPC UA and MQTT connectors pass conformance in CI. They are only listed as available on equipment they have been run
  against.

**Free tier versus funding:**

| Runs free now | Needs funding |
|---|---|
| Supabase free plan for development and trials; GitHub Actions and Pages for a public repository; URSim, Mosquitto and a `node-opcua` test server in CI; Node and open-source libraries | Supabase paid plan before production data that a factory relies on (free projects can be paused when idle and lack point-in-time recovery; check current terms); external OT security review; a small hardware bench (a PLC or controller with an OPC UA server) if no partner lends one; gateway hardware to lend to sites |

### Phase 2: repeatable connectivity (planning assumption 6 to 12 months)

| Work | Detail |
|---|---|
| Multi-site and multi-line | Organisations in full; site switcher across an organisation; line and cell views |
| Connector management | Versions per gateway, pinning, signed updates with rollback |
| Reusable onboarding | Mapping templates per equipment type; discovery on a given address range; set-up wizard on the Connect page |
| Local edge buffering | Priorities and caps tuned from phase 1 data; optional local status page |
| Improved API and model | `halberd_api_v1` with OpenAPI; migration steps 6 to 8; settings keys retired |
| Factory set-up and asset import | Hierarchy from a spreadsheet; planned assets from the Factory Workspace linked to installed ones |
| Integrator administration | Integrator role across the organisations that invite them; audit of every integrator action |

**Exit criteria:** a new site of a supported type onboarded by someone other than the person who built the gateway, using
templates; at least one organisation with two or more sites or lines; signed updates applied and rolled back in the field;
the first penetration test done and its high findings fixed.

**Free versus funding:** the free tier covers development. Production hosting, the penetration test, a Windows
code-signing certificate and a hosted error service need funding.

### Phase 3: operations platform (planning assumption 12 to 24 months)

| Work | Detail |
|---|---|
| Production monitoring | Orders against output, from MES or ERP where connected |
| Maintenance intelligence | Failures, repairs, MTBF and MTTR from CMMS records plus connected data; calibration of predictions |
| Downtime analysis | Causes from events and operator reasons across sites |
| Performance | OEE per line and site with coverage rules |
| Financial metrics | Economics with sourced inputs |
| AI assistant | The paid language model per section 7.2, if funded, behind the evaluation gate |
| ERP and MES integrations | Read first, per section 13 |

**Exit criteria:** recurring use at several sites; operational metrics reconcile to source records in tests; the
assistant passes its evaluation set; no integration writes without an agreed ownership rule.

**Funding:** needed for the language model, production hosting at scale and integration test accounts.

### Phase 4: design and build (planning assumption 24 to 36 months)

Planning, equipment selection records, capacity modelling, digital architecture planning, commissioning workflows,
project management and templates, building on `monitor/factory-profile.mjs`, `supabase/factory-workspaces.sql`,
`monitor/planner.mjs` and `monitor/line.mjs`, and on the Design and Build specification in
[12-factory-platform.md](12-factory-platform.md).

**Exit criteria:** a planned asset keeps its identity from plan through purchase, installation, connection and operation,
with evidence at each step; a project's status reconciles to its records.

### Phase 5: long term

Simulation, optimisation, multi-factory intelligence with consent, a marketplace, a partner ecosystem. Controlled
orchestration only through separate, authorised, safety-validated control systems, never through Halberd's read-only
connectors, and only after the assessment in section 9.9.

---

## 15. Key technical risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A connector is seen as a way to control equipment | Low | Very high | No write code; read-only accounts; tests that prove it; external review |
| Data lost during long outages | Medium | High | Outbox cap with priorities, drop counting, long-outage and power-cut tests |
| One bad file stops all uploads | Medium today | High | Dead-letter folder after bounded retries |
| Shared site token leaks | Medium | Medium | Per-device keys, revocation, phase-out of site tokens |
| OPC UA servers differ widely | High | Medium | Mapping templates; conformance suite; claim support per server type only after a real run |
| Free-tier limits or pauses affect a production site | Medium | High | Move production data to a paid plan before relying on it; keep the edge buffer large enough to cover a pause |
| Time-series growth outgrows plain Postgres | Low in phases 1 and 2 | Medium | Hourly data only in the cloud; partitions; revisit D2 with real volumes |
| PC or controller clocks wrong | Medium | Medium | Clock offset in health; data-quality flags; event time and ingest time both kept |
| Windows behaviour untested | High | Medium | Test on the first sites; document differences; consider a lent Linux gateway |
| Dependency supply chain | Medium | High | Pinned versions, lockfile, licence review, bill of materials, update by signed release only |
| Large UI files slow change | High | Medium | New pages in focused modules; logic in `monitor/` |
| Single maintainer | High | High | Tests, written runbooks, this roadmap, simple technology choices |
| Language model gives wrong figures (later) | Medium | High | Figures only from tools; numeric check; evaluation gate; rules fallback |

---

## 16. Changes to the older roadmap

[07-roadmap.md](07-roadmap.md) was written before the connectivity-first strategy. Where they conflict, this document
wins.

| 07 said | Now |
|---|---|
| "No new runtime dependencies" | Still true for the browser engine and the site. The gateway may take pinned, reviewed dependencies (`node-opcua`, `mqtt`) in its own package (section 4.2) |
| Second connector (OPC UA and MQTT) "after the first trials", vendor interfaces "as customers ask" | OPC UA and MQTT foundations are phase 1 work. Vendor-specific connectors (for example FANUC, ABB, KUKA) follow when a site needs them |
| Organisations "after 3 paying sites" | Organisations are an engineering prerequisite for multi-site and integrator administration, so they start in phase 1 (migration step 2) and finish in phase 2 |
| Permissions and audit log "Later" | Audit logging is phase 1, because gateway enrolment and mapping changes need it |
| A language model "to read free text", "Later (paid)" | Replaced by section 7.2 and 15 section 5.1: the model calls engine tools; the rules engine stays as fallback |
| Calibration "after the first trials" | Phase 3, once sites have months of connected data |
| Capacity forecast "Next" | Kept in the engine (`planner.mjs`, `schedule.mjs`); productised in phase 4 |

07's rules still hold: read before changing, logic in `monitor/` with tests, nothing sends commands to equipment, no
integration called working until tested on real equipment, and every release recorded in the
[README](README.md) changelog.

[12-factory-platform.md](12-factory-platform.md) section 5 put the Design and Build workflows (steps 2 and 3) before
Connect hardening (step 4). The order is now Connect first (phases 1 and 2), Operate and Intelligence next (phase 3),
then Design and Build (phase 4). Its product definition, data model rules and out-of-scope list are unchanged.

---

## 17. Decisions log

Open choices, the recommendation and when each must be decided.

| Id | Decision | Options | Recommendation | Decide by | State |
|---|---|---|---|---|---|
| D1 | Gateway runtime | Node; Go; Rust | Node, single executable later | Start of phase 1 | Proposed |
| D2 | Cloud time-series store | Plain Postgres with partitions; TimescaleDB; dedicated time-series database | Plain Postgres; review with real volumes | Phase 1 migration step 7 | Proposed |
| D3 | MQTT role and broker | Subscribe to plant broker; Halberd cloud broker; local broker on the gateway | Subscribe to the plant broker; Mosquitto for tests and sites with none; no cloud broker in phases 1 and 2 | Phase 1 | Proposed |
| D4 | Gateway authentication | Site token (today); signed requests with per-device keys; mutual TLS | Signed requests now; mutual TLS with a dedicated ingest service when funded | Phase 1 | Proposed |
| D5 | Ingest path | Postgres RPC (today); Edge Function | Edge Function for `/v1/ingest` (signature checks), writing through the same table | Phase 1 | Proposed |
| D6 | Outbox format | Files (today); SQLite | Files, capped, with dead-letter folder | Phase 1 | Proposed |
| D7 | Gateway code location | Stay in `monitor/`; new `gateway/` package | `gateway/` with its own lockfile; engine stays in `monitor/` | Phase 1 | Proposed |
| D8 | Schema migrations | Hand-run SQL (today); Supabase CLI migrations | Numbered migration files, applied by the CLI, tested in CI | Phase 1 | Proposed |
| D9 | Update signing tool | minisign; Sigstore cosign | Either; choose the one that verifies easily from Node on Windows | Phase 2 | Open |
| D10 | Gateway hardware | Factory's PC; lent industrial PC; small ARM board | Factory's PC for trials; a lent industrial PC for production when funded | End of phase 1 | Open |
| D11 | OPC UA information models | Plain mapping files; companion specification templates | Mapping files first; templates when a real server exposes them | Phase 2 | Open |
| D12 | Local status page on the gateway | None; read-only page on the cell network | None in phase 1; review in phase 2 | Phase 2 | Open |
| D13 | Language model hosting | Called from an Edge Function; separate service | Edge Function with a budget cap | When funded | Open |
| D14 | Organisation and RLS model | Site membership only (today); organisation plus site | Organisation plus site | Phase 1 migration step 2 | Proposed |
