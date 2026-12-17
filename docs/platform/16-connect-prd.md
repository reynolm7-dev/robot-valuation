# 16. Halberd Connect: product requirements

Status: draft for review, 16 December 2026. This document defines the first product, Halberd Connect. It does not claim
that planned capabilities exist. What exists today is named with its file path; everything else is a requirement.
[16-capability-audit.md](16-capability-audit.md) grades each existing capability, and
[17-technical-roadmap.md](17-technical-roadmap.md) holds the engineering design that sits under these requirements.

Universal Robots, PolyScope and URSim are names of products made by Universal Robots A/S. Other maker and standard names
in this document (OPC UA, MQTT, Sparkplug, Eclipse Mosquitto) belong to their owners. Halberd has no affiliation with,
endorsement from or partnership with any of them.

## Contents

1. Summary
2. Problem and users
3. Goals and non-goals
4. The founder workflow as user stories
5. Functional requirements by capability
6. Connector specifications
7. Edge gateway requirements
8. Data model
9. Data quality rules
10. Connectivity monitoring
11. API
12. Security and safety requirements
13. Non-functional requirements
14. Success metrics
15. MVP scope and release plan
16. Open questions

---

## 1. Summary

Halberd Connect connects industrial equipment, collects reliable data and makes it usable in one central factory model.
It is the first of five layers:

| Layer | What it is | In Connect phase 1 |
|---|---|---|
| 1. Physical equipment | Robots, CNC machines, conveyors, PLCs, meters | Read only. Halberd never writes to it |
| 2. Connectivity and edge | Adapters, gateway, discovery, local buffering, secure outbound-only transport, health, versioned connectors | The core of this document |
| 3. Unified factory data model | ISA-95-inspired hierarchy: site, area, line, cell, asset, product, process, event. Operating states mapped to a common model | Site, area, line, cell, asset and event. Product and process as references only |
| 4. Factory intelligence | Metrics with explicit definitions and data-quality requirements | Existing metrics, gated by data quality (section 9) |
| 5. Applications and AI | Agent-first interface, with human authorisation for consequential actions | Existing pages and the deterministic agent read Connect data. No new actions |

**The first release is read-only.** No robot commands, program changes, PLC logic changes or machine control. Section 12
says exactly which equipment interfaces Halberd uses and how the control paths are excluded.

**Strategic rule.** Halberd never makes connectivity easier by compromising safety, security or reliability. Where a
requirement in this document conflicts with that rule, the rule wins.

## 2. Problem and users

### The problem

A small or mid-sized factory has equipment from several makers, each with its own interface, clock, naming and idea of
what "running" means. Getting useful data out usually needs an integrator, a project and a budget the factory does not
have. The result is that most equipment is never connected, and the equipment that is connected feeds one-off
dashboards that nobody trusts.

Three things make it hard:
- **Access.** Every interface is different, and some of them can also control the machine, so IT and the integrator are
  right to be cautious.
- **Trust.** Data with gaps, wrong clocks or duplicate names produces confident wrong numbers. A factory that sees one
  wrong OEE figure stops looking.
- **Context.** Raw signals mean nothing until they are attached to a line, a cell and an asset with a stable identity.

### Users

| User | Who they are | What they need from Connect | What they must not have to do |
|---|---|---|---|
| Founder | Runs or is starting a manufacturing business. May set up Halberd alone. Technical, but not an OT specialist | See the whole factory in one model within days, and know which numbers to trust | Learn protocol details, open inbound firewall ports, or risk a machine |
| Operations lead | Runs production and maintenance day to day | Live status, stops and their causes, gaps flagged honestly, equipment they recognise by name | Reconcile Halberd's names with the plant's, or chase missing data |
| Integrator | Installs and services the cells. Often external | A short, predictable install: what to enable on each machine, what the gateway needs on the network, a pass or fail check | Write custom code per site, or grant Halberd control access |

A fourth reader is the factory's IT or OT security contact. They do not use the product daily, but they approve it. Every
requirement in section 12 is written so they can check it.

## 3. Goals and non-goals

### Goals for phase 1

1. A founder can model a factory, add its equipment and see which machines Halberd can connect, without help.
2. A supported machine can be connected read-only in under an hour once the network is ready.
3. Every connected signal arrives with its source, unit, timestamp and data-quality status.
4. Gaps, stale data and identity conflicts are always visible. Nothing missing is shown as zero.
5. Connection state is honest: simulated, planned and disconnected equipment is never shown as live.
6. Onboarding is repeatable enough for three production deployments, or equivalent validated environments.

### Non-goals

| Out of scope | Why |
|---|---|
| Equipment control of any kind: robot commands, program changes, PLC writes, setpoints, remote start or stop | Safety, liability and trust. A separate, safety-validated programme would be needed, and is not planned |
| CAD, BIM or certified factory layout | Not Connect's job. The existing floor plan editor stays a concept view |
| Advanced discrete-event simulation | No evidence it is needed before reliable data exists |
| Marketplace | Removed in December 2026 (`supabase/drop-marketplace.sql`). Not part of Connect |
| Humanoids and mobile robots | Support in development. Halberd does not monitor them today. The demo's humanoids and mobile robots are simulated (`monitor/fleet.mjs`) |
| Writes into ERP, MES or CMMS | Read-only exchange first. The existing work-order webhook only posts a notification |
| Predictive maintenance claims | Not without labelled failure history and validation |
| Active network scanning of the plant | Sweeping an OT network can disrupt older devices. Discovery is passive or address-targeted (section 5.1) |

## 4. The founder workflow as user stories

Each step names what exists today. "Exists" means the code is there; the audit says how far it is proven.

### Step 1: create a factory

> As a founder, I want to create a factory in Halberd so that everything I connect belongs to one place.

Today: two separate objects. A planned factory workspace (`supabase/factory-workspaces.sql`,
`site/app/factory-workspace.js`, `#/factories`) and a monitoring site with an upload token (`monitor_sites`,
`supabase/sites.sql`, created on `#/connect`). They are not linked.

Acceptance criteria:
1. One "Create factory" action creates a factory with a name, time zone and country. No equipment or token is needed.
2. A factory created as a plan can later gain connections without being re-created. Its id does not change.
3. Status shows Planned, In progress, Connected or Simulated, and is never Connected until at least one connection is
   Live.
4. The existing planned-workspace data is kept and linked, not copied.

### Step 2: define buildings, lines and equipment positions

> As a founder, I want to describe my buildings, lines and cells so that data lands in the right place.

Today: areas, lines, line order and asset positions are keys in `monitor_sites.settings` (`areas`, `lines`, `lineOf`,
`place`, `line`), edited in Settings and the floor plan editor. There is no building or cell level.

Acceptance criteria:
1. The founder can add areas (a building or hall is an area of kind "building"), lines within an area and cells within a
   line, and rename or reorder them.
2. Deleting a level that holds assets is refused until the assets are moved.
3. The hierarchy is stored as records with stable ids, not as free-form settings keys.
4. A line can name the asset where its output is counted, as `settings.lines[].last` does today.

### Step 3: add machines or import an equipment list

> As a founder, I want to add machines one by one or import my equipment list so I don't type it all in.

Today: not built. Arms appear only once their first hourly summary arrives, identified by serial.

Acceptance criteria:
1. A machine can be added by hand with name, kind, maker, model, serial (optional) and position in the hierarchy.
2. An equipment list can be imported as CSV (schema in section 6.4). The import shows a preview with row-level errors and
   writes nothing until confirmed.
3. Re-importing the same file changes nothing. A changed row updates its asset and records the change in the audit log.
4. Each asset gets a Halberd id at creation that never changes, whatever its name or serial.

### Step 4: see which machines have supported connections

> As a founder, I want to see, for each machine, whether Halberd can connect to it and how.

Today: not built. The Connect page (`connectPage` in `site/app/app.js`) covers Universal Robots arms only.

Acceptance criteria:
1. Each asset shows a connection route: Universal Robots RTDE, OPC UA, MQTT, CSV file, or None known.
2. Each route shows its state: Available (a connector Halberd has, proven on that kind of equipment), Needs setup,
   Planned (Halberd does not have it yet) or Not supported.
3. A route is suggested from the kind, maker and model, and the founder can change it.
4. Planned routes are never shown as available or as a button that appears to work.
5. Each available route lists what must be enabled on the machine and the network, in plain words.

### Step 5: install and configure the gateway

> As a founder or integrator, I want to install the gateway on a PC on the factory network and know it works.

Today: `monitor/agent.mjs` on Node 20, configured by an `agent.json` that the Connect page generates with the site
token, and checked by `monitor/check.mjs`. The README covers Windows (untested) and Linux.

Acceptance criteria:
1. The founder registers a gateway in the app and gets a one-time enrolment code (per-gateway identity, section 12).
2. Installation is a documented sequence of at most ten steps for Windows and for Linux, tested on both.
3. The gateway runs as a service under a dedicated, non-administrator account.
4. The setup check reports pass or fix for: runtime version, configuration, clock, each configured connection and the
   uplink to Halberd. Its result appears in the app within 15 seconds, as today.
5. The gateway needs only outbound HTTPS on port 443, optionally through the factory's proxy.

### Step 6: connect equipment

> As a founder or integrator, I want to point the gateway at each machine and see data start to arrive.

Today: one agent process per UR arm, with the robot's address in `host`.

Acceptance criteria:
1. One gateway can hold several connections, each bound to one asset (or, for OPC UA and MQTT, a mapping of several
   assets).
2. Adding a connection runs a connection test before it is saved: reachable, identity read, one sample of data.
3. Data from a new connection appears in the app as Live within two minutes of the test passing.
4. Connection settings changes are recorded in the audit log with who made them.

### Step 7: validate data quality and identity

> As a founder, I want to confirm that each connection is the machine I think it is and that its data is sound.

Today: the Connect page shows setup check, monitor started and first hourly summary (`setupLines` in `site/app/app.js`,
`setupStatus` in `site/app/data.js`). Identity is the robot's serial from the Dashboard Server.

Acceptance criteria:
1. The identity read from the equipment (serial, model, software version, OPC UA application URI) is shown beside the
   asset the founder chose. A mismatch needs an explicit confirmation.
2. The same identity on two assets, or two identities on one asset, raises a duplicate identity issue (section 9).
3. After the first hour, each connection shows completeness, freshness and out-of-range counts.
4. A connection is marked Validated only when the founder confirms identity and the first full hour passes the quality
   rules. Metrics that need validated data wait for it.

### Step 8: see the factory become visible

> As a founder, I want to see my factory fill in as machines connect, with honest gaps.

Today: once summaries arrive, the robot appears on Overview, Fleet and the robot pages, built from the unified model
(`monitor/model.mjs`).

Acceptance criteria:
1. A factory view shows every asset in its place in the hierarchy, coloured by connection state (section 10).
2. A count reads, for example, "7 of 12 machines live, 3 need setup, 2 planned".
3. Assets without data show "No data yet", never zero output or zero uptime.
4. Metrics appear only when their data-quality requirements are met (section 9.3), and say what is missing otherwise.

## 5. Functional requirements by capability

Requirement ids are stable so tests and issues can refer to them. "Now" says what exists.

### 5.1 Equipment discovery

| Id | Requirement | Now |
|---|---|---|
| DIS-1 | Discovery is address-targeted: the user enters an address or range they own; Halberd probes only the ports of the connector chosen | `check.mjs` probes one address on 29999 and 30004 |
| DIS-2 | No subnet sweeps, broadcast probes or port scans in phase 1 | Met: none exist |
| DIS-3 | For OPC UA, call GetEndpoints on the given URL and list the server's security modes and identity | Planned |
| DIS-4 | For MQTT, subscribe to a user-given topic filter for a set time (default 60 s) and list the topics seen, with sample payloads | Planned |
| DIS-5 | Discovered identity (serial, model, software, application URI) is proposed for matching to a registered asset, never applied silently | Partial: UR identity is read and used as the asset id |

### 5.2 Industrial connectivity

| Id | Requirement | Now |
|---|---|---|
| CON-1 | Connectors for UR RTDE with Dashboard Server, OPC UA, MQTT and CSV file ingestion, each specified in section 6 | UR only (`monitor/rtde.mjs`, `monitor/dashboard.mjs`) |
| CON-2 | Each connector exposes read functions only. There is no write, method call or publish path in its code | UR: by construction, not yet enforced by a test |
| CON-3 | Each connector reports a version, its configuration hash and its state | UR: agent version only |
| CON-4 | A connector that cannot read a configured field reports it as missing in health and data quality, not only in a local log | UR: logged locally (`this controller has no ...`) |
| CON-5 | A few selected equipment APIs (for example a CNC maker's read API) may be added after validation on real equipment, each as its own versioned connector | Planned |

### 5.3 Edge gateway

Requirements are in section 7.

### 5.4 Data normalisation

| Id | Requirement | Now |
|---|---|---|
| NOR-1 | Every value is stored in a canonical unit (section 8.4) with its original unit recorded at the boundary | Partial: UR units are fixed by the protocol |
| NOR-2 | Operating states map to the common state model (section 8.3), with the source signal and mapping version kept | Partial: arms map stops and program state in `monitor/rules.mjs`; machine states in `monitor/machines.mjs` (demo only) |
| NOR-3 | A mapping never pretends native data is identical: where a common state cannot be observed, it is Unknown, not guessed | Partial: blocked and starved are not inferred for arms |
| NOR-4 | Hourly records share one shape across connectors, as `fill` in `monitor/model.mjs` does today | Exists for arms, demo fleet and demo machines |

### 5.5 Asset registry

| Id | Requirement | Now |
|---|---|---|
| REG-1 | A persistent asset table with a Halberd id, kind, maker, model, position in the hierarchy and lifecycle status (planned, installed, connected, retired) | Planned. Today assets are built in the browser from uploads (`buildModel` in `monitor/model.mjs`) |
| REG-2 | External identities (UR serial, OPC UA application URI plus node id, MQTT topic prefix, CSV tag) are linked to an asset, many to one | Planned. Arms use the serial as the id |
| REG-3 | Each asset has one id everywhere: URL, API, exports, reports | Met for arms (rule 1 in [05-data-model.md](05-data-model.md)) |
| REG-4 | A planned asset keeps its id when it becomes installed and connected. A substitution is recorded, not overwritten | Planned |

### 5.6 Event collection

| Id | Requirement | Now |
|---|---|---|
| EVT-1 | Events have a type (fault, safety, maintenance, program, state change, connection), asset, source, equipment time, gateway time, received time and quality flag | Partial: model events in `monitor/model.mjs` carry type, source and quality |
| EVT-2 | Stops keep a window of data before and after | UR: 60 s each side at 5 Hz (`#closeEvent` in `monitor/agent.mjs`) |
| EVT-3 | Alarms from machines keep their code, text and length | Shape defined in `monitor/machines.mjs`; no real source |
| EVT-4 | Events are deduplicated by a stable id so retries never double-count | Met by `unique (site_id, name)` in `supabase/monitor.sql`, with the naming defect in section 13.6 |

### 5.7 Data quality

Rules are in section 9.

### 5.8 Historical data

| Id | Requirement | Now |
|---|---|---|
| HIS-1 | Hourly records kept for the life of the site, subject to the storage plan in section 13.4 | Rule 8 in [05-data-model.md](05-data-model.md) |
| HIS-2 | High-rate raw data stays on the gateway, capped by size | `rawCapMb`, default 2 GB, in `monitor/agent.mjs` |
| HIS-3 | Records are queryable by equipment time, not only by received time | Planned: `monitor_uploads` is indexed on `received_at` |
| HIS-4 | Late data after an outage lands in the hour it belongs to | Met in the app, which reads `periodFrom` from the body |
| HIS-5 | A factory can export all of its records as CSV and JSON | Partial: hours and stops CSV in the app |

### 5.9 API and integrations

Requirements are in section 11.

### 5.10 Connectivity monitoring

Requirements are in section 10.

## 6. Connector specifications

### 6.1 Universal Robots: RTDE and Dashboard Server

**Interfaces Halberd uses.**

| Interface | Port | Use | Direction of data |
|---|---|---|---|
| Real-Time Data Exchange (RTDE), protocol version 2 | 30004 | Subscribe to output fields at 10 Hz (configurable) | Robot to gateway |
| Dashboard Server, query commands only | 29999 | Identity once per connection; loaded program once a minute | Robot to gateway |

**Interfaces Halberd does not use.** These can move the robot, run programs or change state, and are excluded:

| Interface | Port | Why it is excluded |
|---|---|---|
| Primary and secondary client interfaces | 30001, 30002 | Accept URScript, which moves the robot |
| Real-time client interface | 30003 | Accepts URScript |
| RTDE inputs (setup inputs, input data packages) | 30004 | Write registers and outputs the program can act on |
| Dashboard Server control commands (power, brake release, load, play, pause, stop, unlock protective stop, shutdown and others) | 29999 | Change the robot's state |
| Interpreter mode socket | 30020 | Runs URScript statements |
| Modbus TCP server | 502 | Can write registers and outputs |
| Any URCap or software installed on the robot | n/a | Halberd installs nothing on the robot |

**How control paths are excluded today and in phase 1.**

1. **RTDE client** (`monitor/rtde.mjs`): sends only the version request, controller version request, setup outputs, start
   and pause. It has no function to send setup inputs or input data. Requirement SAF-1 adds a unit test that fails if any
   other command byte is ever written.
2. **Dashboard Server** (`monitor/dashboard.mjs`): today `dashboard(host, cmd)` will send any string. The gateway calls it
   only with `PolyscopeVersion`, `get serial number`, `get robot model` and `get loaded program`. Requirement SAF-2
   replaces this with a fixed allowlist of query commands enforced inside the module, with a test, so a control command
   cannot be sent even by mistake.
3. **Simulator demo** (now `tools/ursim-demo.mjs`) sends motion programs on port 30002 and Dashboard control commands, hard-wired
   to 127.0.0.1. Requirement SAF-3: it is removed from the gateway package, so it is never copied to a factory PC.
4. **Robot settings.** The install guide asks the integrator to enable only the Dashboard Server and RTDE under the
   robot's security settings, and to leave the robot in local control unless the factory needs remote control for its
   own reasons. Whether every read Halberd uses works in local control on each software version is open question 2.

**Fields read over RTDE** (`DEFAULT_FIELDS` in `monitor/rtde.mjs`). All are standard outputs on e-Series and on CB3 from
software 3.4. Fields a controller does not know are dropped and reported, not fatal.

| Field | Type | Unit | Used for |
|---|---|---|---|
| `timestamp` | double | s since controller start | Time base, mapped to gateway time |
| `robot_mode` | int32 | enum | State mapping (section 8.3) |
| `safety_mode` | int32 | enum | Protective, safeguard and emergency stops |
| `runtime_state` | uint32 | enum | Program playing, paused or stopped |
| `speed_scaling` | double | 0 to 1 | Running at reduced speed |
| `payload` | double | kg | Payload changes |
| `actual_q` | vector6d | rad | Cycle detection from the rest pose |
| `actual_qd` | vector6d | rad/s | Moving or still |
| `actual_current` | vector6d | A | Joint current per cycle, wear trend |
| `joint_temperatures` | vector6d | °C | Hottest joint |
| `joint_mode` | vector6int32 | enum | Recorded in raw data; not yet used by the rules |
| `actual_TCP_pose` | vector6d | m and rad (axis-angle) | Recorded in raw data for context |
| `actual_main_voltage` | double | V | Recorded in raw data; not yet used |
| `actual_robot_voltage` | double | V | Energy estimate (voltage times current, in `summarise` in `monitor/rules.mjs`) |
| `actual_robot_current` | double | A | Energy estimate |
| `actual_digital_input_bits` | uint64 | bit field | Gripper confirmation, if configured |
| `actual_digital_output_bits` | uint64 | bit field | Gripper command, if configured |
| `standard_analog_input0`, `standard_analog_input1` | double | A or V, as set on the robot | Optional signals, such as vacuum |
| `tool_analog_input0` | double | A or V, as set on the robot | Vacuum at the tool, if configured |

**Fields read over the Dashboard Server:** software version, serial number, robot model and loaded program name. The
program's content is never read.

**What leaves the factory:** the hourly summary (cycles with time and mean current per joint, stops, powered minutes,
share producing, hottest joint, payload, energy where computed, grip times), stop windows (the fields `timestamp`,
`robot_mode`, `safety_mode`, `runtime_state`, `speed_scaling`, `actual_q`, `actual_qd`, `actual_current`,
`joint_temperatures` at 5 Hz for 60 s before and after), identity, program name and gateway health. Raw 10 Hz data stays
on the gateway. This list is what `monitor/README.md` gives IT, and it must be kept in step with the code.

### 6.2 OPC UA

Planned. Design detail is in section 4.3 of [17-technical-roadmap.md](17-technical-roadmap.md).

**Services used: browse, read, subscribe only.**

| Allowed | Not allowed |
|---|---|
| GetEndpoints, FindServers | Write, HistoryUpdate |
| CreateSession, ActivateSession, CloseSession | Call (methods) |
| Browse, BrowseNext, TranslateBrowsePathsToNodeIds | AddNodes, DeleteNodes, AddReferences, DeleteReferences |
| Read (values and attributes) | Any vendor extension that changes state |
| CreateSubscription, CreateMonitoredItems, ModifyMonitoredItems, DeleteMonitoredItems, Publish | |
| HistoryRead (optional, for back-fill after an outage, where the server offers it) | |

Read-only is enforced twice: the factory creates a server user with browse, read and subscribe rights only, and the
connector module exposes no write or call function, checked by a test (SAF-4).

**Security modes.**

| Mode | Allowed |
|---|---|
| SignAndEncrypt with Basic256Sha256, Aes128_Sha256_RsaOaep or Aes256_Sha256_RsaPss | Yes. Preferred, in that order of preference from newest supported |
| Sign only | Only if the server offers nothing stronger, flagged as a warning on the connection |
| None | Refused in production configuration. Allowed only on an isolated test bench with a warning on every connect |
| Deprecated policies (Basic128Rsa15, Basic256) | Refused |

User authentication: a username and password for a read-only user, or an X.509 user certificate where the server
supports it. Anonymous access is refused in production.

**Certificate handling.**
1. The gateway creates its own application instance certificate on first start, with an application URI that includes
   the gateway id. Validity two years.
2. The server's certificate is shown to the engineer with its thumbprint at setup and trusted explicitly. It is never
   trusted automatically.
3. The gateway's certificate must be accepted on the server by the factory's engineer. The setup check reports when it
   has not been.
4. Both certificates' expiry dates are reported in gateway health, with a warning 30 days ahead.
5. A changed server certificate stops the connection and raises Needs setup. It is not re-trusted silently.
6. Private keys are readable only by the gateway's service account.

**Mapping.** A mapping file per connection lists node ids (or browse paths), the asset each belongs to, the canonical
signal name, unit, sampling interval (100 ms to 10 s) and, for state nodes, the state mapping. Companion information
models (machinery, machine tools, robotics) become mapping templates once a real server exposes them.

**Data rules.** Use the server's source timestamp where present, else the server timestamp, and record both with the
gateway time. A value with a Bad status code is stored as missing with its code; Uncertain is stored with a quality flag.

### 6.3 MQTT

Planned. Design detail is in section 4.4 of [17-technical-roadmap.md](17-technical-roadmap.md).

**Role.** The gateway subscribes to the factory's own broker. It publishes nothing on the plant network. Its health and
data go to Halberd over HTTPS, not over the factory's broker.

**Protocol.** MQTT 3.1.1 and 5. QoS 1 subscriptions by default, so a reconnect does not lose messages the broker holds.
Persistent session with a stable client id per gateway connection.

**Topics.** The user gives one or more topic filters (for example `plant/line1/+/state`). Discovery (DIS-4) lists what
arrives. Each mapping rule binds a topic pattern to an asset and signal:

| Mapping field | Example | Meaning |
|---|---|---|
| `topic` | `plant/line1/{asset}/spindle/load` | Pattern with named wildcards |
| `asset` | `{asset}` or a fixed Halberd id | Which asset the value belongs to |
| `signal` | `spindle_load` | Canonical signal name |
| `payload` | `json:$.value`, `number`, `text`, `sparkplug` | How to read the value |
| `timestamp` | `json:$.ts` or `receipt` | Where the equipment time comes from |
| `unit` | `%` | Unit as sent; converted to canonical at ingest |
| `state_map` | `{ "RUN": "running", "ALM": "fault" }` | For state topics |

Retained messages are accepted but flagged as retained, and their timestamp is not taken as fresh unless the payload
carries one. Sparkplug B decoding follows after JSON, for plants that use it.

**TLS and credentials.** TLS 1.2 or later, with the broker's certificate verified against the system store or a CA the
factory provides. Plain TCP on 1883 is allowed only on an isolated test bench, with a warning. Authentication by client
certificate or username and password. The broker's access list should give the gateway subscribe rights only; the setup
check tries a harmless publish to a test topic and reports a warning if it succeeds, then stops.

### 6.4 CSV and structured file ingestion

Two kinds of file.

**Equipment list** (step 3). UTF-8, comma or semicolon separated (detected), header row, at most 5 MB or 5,000 rows.

| Column | Required | Rule |
|---|---|---|
| `asset_ref` | Yes | Unique in the file and in the factory. The factory's own tag. Used to match on re-import |
| `name` | Yes | 1 to 80 characters |
| `kind` | Yes | One of `robot_arm`, `cnc`, `conveyor`, `palletiser`, `welder`, `plc`, `meter`, `other` |
| `maker` | No | Free text |
| `model` | No | Free text |
| `serial` | No | Unique per maker when given. Used for duplicate identity checks |
| `area`, `line`, `cell` | No | Names. Missing levels are created only after the user confirms |
| `connection` | No | `ur_rtde`, `opcua`, `mqtt`, `csv`, `none` or `unknown` |
| `address` | No | IP address or host name, OPC UA endpoint URL, or MQTT topic prefix. Never a password |
| `notes` | No | Up to 500 characters |

**Production and state files.** Today `monitor/parts.mjs` reads a parts log (`part_id,cell,start,end`) and inspection
results (`part_id,result,reason`), and `jobsFromCsv` in `monitor/business.mjs` reads open orders. Connect adds two
generic forms for equipment with no live interface:
- **Readings:** `asset_ref,timestamp,signal,value,unit`.
- **States:** `asset_ref,from,to,state`, where `state` is one of the common states in section 8.3 or a value in the
  connection's state map.

**Validation, all kinds.**
1. Times in ISO 8601 with a UTC offset. Times without an offset are refused, not guessed.
2. Numbers use a dot as the decimal mark; a comma decimal is refused with a clear message.
3. Every row is checked before anything is written. The preview shows counts of good rows and each bad row with its
   reason.
4. The user chooses to import the good rows or none. Partial imports are recorded as such.
5. Re-importing the same file is idempotent: the file's SHA-256 and row keys prevent duplicates.
6. Imported data carries provenance "imported", with the file name and who imported it, and is never labelled live.
7. Formula-like cells (starting with `=`, `+`, `-` or `@`) are stored as text, and escaped again on export.

## 7. Edge gateway requirements

The gateway today is `monitor/agent.mjs` with `monitor/outbox.mjs`, one process per robot. Targets below align with
[17-technical-roadmap.md](17-technical-roadmap.md) sections 4.5 to 4.8 and 10.3.

| Id | Area | Requirement | Now |
|---|---|---|---|
| GW-1 | Buffering | All outbound records go to a disk outbox before upload, written atomically | Met (`Outbox.put`, temp then rename) |
| GW-2 | Buffering size | Outbox capped by size, default 1 GB, with a warning at 80% | No cap |
| GW-3 | Buffering duration | No data loss for outages up to 72 hours at default caps; hourly summaries and health kept for at least 30 days of outage | Duration not measured |
| GW-4 | Buffering priority | When the cap is reached, drop event windows oldest first, then extras; keep summaries and health longest; count and report every drop | One queue |
| GW-5 | Poison files | A file that fails repeatedly for a reason other than rejection moves to a dead-letter folder after a set number of tries and is reported | Blocks the queue |
| GW-6 | Raw data | High-rate raw data stays local, compressed, capped by size (default 2 GB) | Met (`rawCapMb`) |
| GW-7 | Outbound only | The gateway opens no listening port. All traffic to Halberd is HTTPS on 443, initiated by the gateway, optionally through a proxy | Met |
| GW-8 | No commands down | Responses from Halberd can carry only an acknowledgement (and later a pointer to signed configuration). The gateway has no function that could act on a command to equipment | Met by construction |
| GW-9 | Equipment reconnection | Reconnect with backoff from 5 s to at most 60 s; report the time cut off | Met (`run()` in `agent.mjs`) |
| GW-10 | Uplink reconnection | Retry with backoff from 1 minute to at most 30 minutes; files sent oldest first | Met (`flush()`) |
| GW-11 | Backlog | A 24-hour backlog clears within one hour of the link returning | Not measured |
| GW-12 | Clock | The setup check and every heartbeat compare the gateway clock with Halberd's server time; skew over 2 s is a warning, over 60 s an error that marks timestamps as low quality | Not checked |
| GW-13 | Clock | Equipment time and gateway time are both kept. The mapping from controller time to gateway time is recorded per connection | Mapped, not recorded (re-mapped on drift over 2 s) |
| GW-14 | Time zone | All stored times are UTC. Days and shifts are cut in the factory's time zone | Met (rule 2 in [05-data-model.md](05-data-model.md)) |
| GW-15 | Versioning | Gateway and each connector have a semantic version, reported in every upload and heartbeat | Gateway version only (`VERSION` in `agent.mjs`) |
| GW-16 | Versioning | Phase 1 updates are manual, from a release with a published checksum. Signed releases and opt-in fetch come in phase 2 | Manual copy, no checksum |
| GW-17 | Health heartbeat | A heartbeat every 5 minutes with: versions, each connection's state, last sample time per connection, outbox depth and age, disk free, clock skew, certificate expiry | Hourly summary and a start file only |
| GW-18 | Multi-connection | One gateway serves several connections, each with its own state and outbox identity | One process per robot |
| GW-19 | Idempotent names | Every outbound record has an id unique across all gateways and connections on a site | Defect: see section 13.6 |
| GW-20 | Offline mode | A factory that allows no internet link keeps the outbox and sends it by hand | Met (`monitor/pull.mjs --from`) |
| GW-21 | Platforms | Windows 10 or later and a current long-term Linux, on a PC that stays on. Tested on both before the first production deployment | Linux tried; Windows untested |
| GW-22 | Footprint | Under 300 MB memory and under 5% of one core with ten connections | Not measured |

## 8. Data model

### 8.1 Entities

Inspired by ISA-95. Halberd does not claim conformance to it.

| Entity | Key fields | Notes | Now |
|---|---|---|---|
| Organisation | id, name | Owns factories and users | One per site, built in the browser |
| Factory (site) | id, organisation, name, time zone, status | Planned, In progress, Connected or Simulated | `monitor_sites` and `factory_workspaces`, unlinked |
| Area | id, factory, name, kind (building, hall, zone) | A building is an area | `settings.areas` |
| Line | id, area, name, output asset, target rate | | `settings.lines`, `lineOf` |
| Cell | id, line, name | | Not present |
| Asset | id, cell or line, kind, maker, model, lifecycle status | Halberd id never changes | Built per load in `model.mjs` |
| External identity | asset, source (ur_serial, opcua, mqtt, csv), value, first seen, last seen | Many to one with asset | Serial is the id |
| Gateway | id, factory, public key, versions, last heartbeat | | Not present |
| Connection | id, gateway, connector, connector version, configuration hash, state | | Not present |
| Signal | id, asset, connection, canonical name, unit, source address | | Implicit in summaries |
| Hour record | asset, hour start, minutes by state, cycles, units, energy, quality flags | One shape for all connectors | `fill` in `model.mjs` |
| Event | id, asset, type, equipment time, gateway time, received time, source, measures, quality | | Model events |
| Data-quality observation | asset or connection, rule, period, severity, detail | Section 9 | Not present |
| Product | id, name, revision | Reference only in phase 1 | Factory profile (`monitor/factory-profile.mjs`) |
| Process step | id, product, order, name, cycle-time assumption | Reference only in phase 1 | Factory profile |

### 8.2 Relationships

```
Organisation 1─n Factory 1─n Area 1─n Line 1─n Cell 1─n Asset
Factory 1─n Gateway 1─n Connection n─n Asset (through Signal)
Asset 1─n External identity
Asset 1─n Hour record, Asset 1─n Event, Connection 1─n Data-quality observation
Factory 1─n Product 1─n Process step (reference only)
```

### 8.3 Common operating states

Halberd keeps the native state and the mapped common state side by side. Where a common state cannot be observed from a
source, the mapping says Unknown rather than guessing. Mappings are versioned per connector, and CNC and conveyor mappings
are configured per machine because controllers differ.

| Common state | Meaning | Universal Robots arm (RTDE) | CNC machine (typical, configured per controller) | Conveyor (from PLC over OPC UA or MQTT) |
|---|---|---|---|---|
| Running | Producing at any speed | `robot_mode` 7 (running) and `runtime_state` 2 (playing) and `safety_mode` 1 or 2 | Execution active in automatic mode | Running bit on and product present |
| Idle | Powered and able to run, not producing, no fault | `robot_mode` 5 or 7 with program stopped or paused, `safety_mode` 1 | Ready, program not running or completed | Running, no product, not blocked or starved |
| Blocked | Ready, but the next step is not taking parts | Not observable from RTDE alone. Unknown unless a configured input says so | Usually not observable; from a configured signal | Downstream full signal |
| Starved | Ready, waiting for parts | Not observable from RTDE alone. Unknown unless a configured input says so | From a configured signal (for example door or loader) | Upstream empty signal |
| Safety stop | Stopped by a protective function, recoverable | `safety_mode` 3, 5, 12 or 13 | Door open or guard interlock, where exposed | Guard or light curtain trip |
| Emergency stop | Emergency stop active | `safety_mode` 6 or 7 | Emergency stop triggered | Emergency stop circuit open |
| Fault | Stopped by an alarm or fault | `safety_mode` 8 or 9, or a joint in fault | Alarm active | Fault bit or drive alarm |
| Setup | Manual or setup mode | Not distinguished in phase 1 (the robot's manual mode is not in the field list) | Manual, jog or MDI mode | Manual mode bit |
| Off | Powered down | `robot_mode` 3 (power off) or controller off | Controller off or not ready | Drive off |
| Unknown | No data, or not mappable | No sample, `robot_mode` -1 or 0, or connection down | No data | No data |

Planned downtime (breaks, changeovers, maintenance) is not an equipment state. It comes from shifts and from reasons
people record, as today (`settings.reasons`, shifts in `monitor/shifts.mjs`). The existing machine hour format already
uses running, idle, alarm, blocked, starved and off (`monitor/machines.mjs`); the common model adds safety stop,
emergency stop, setup and unknown.

### 8.4 Units

| Quantity | Canonical unit | Shown as |
|---|---|---|
| Duration | seconds, or minutes for hourly state totals | s, min or h |
| Angle | radians | degrees where people read it |
| Angular speed | rad/s | rad/s |
| Current | A | A |
| Voltage | V | V |
| Temperature | °C | °C |
| Energy | Wh | kWh |
| Mass | kg | kg |
| Share | 0 to 1 | % |
| Counts | integer | number |
| Time | UTC instant, ISO 8601 | Factory time zone |

Conversions happen once, at the connector boundary, and the source unit is recorded. A value whose unit cannot be
determined is stored as missing, not as a number without a unit.

### 8.5 Identity

1. An asset's Halberd id is assigned at creation and never reused.
2. External identities attach to an asset; an asset may have several (a robot's serial and the PLC tag of its cell).
3. Arms today use the UR serial as their id. Migration keeps those ids as external identities and as URL aliases so
   existing links keep working.
4. Identity from the equipment wins over typed identity only after the user confirms it (step 7).

## 9. Data quality rules

### 9.1 Rules

| Rule | Detection | Severity | How it is shown | Effect on figures |
|---|---|---|---|---|
| Missing | An expected hourly record is absent, or a configured field is not delivered (for example RTDE `NOT_FOUND`) | Warning per hour; error if over 10% of a day's planned hours | Hatched cell in the hour strip and the asset's history, labelled "No data"; field-level gaps listed on the connection | Hours with no data count as unknown, not as down and not as running. Figures say "n/a" or "based on N of M hours" |
| Stale | No sample from a connection within its freshness window (UR: 2 minutes; OPC UA and MQTT: three times the expected interval, at least 2 minutes; CSV: the period the user set) | Warning, then Disconnected after 10 minutes | Connection state turns Disconnected with "last reading 14 minutes ago" | Live figures stop at the last good reading and say so |
| Out of range | A value outside its physical or configured range: joint temperature below -20 or above 120 °C, current beyond the joint's limit, share outside 0 to 1, negative counts or durations, equipment time more than 5 minutes in the future or before the asset existed | Warning per value; error if repeated | The value is greyed with a "Rejected: out of range" tip; a count shows on the connection | Rejected values are excluded and counted, never clipped |
| Duplicate identity | The same external identity on two assets, two identities claiming one asset, or two connections sending the same asset and signal | Error | Banner on both assets and the connection: "This serial is also on Cell 4" with a resolve action | Both assets' figures are held as "unvalidated" until resolved |
| Clock skew | Gateway clock differs from Halberd's server time by over 2 s (warning) or 60 s (error) | Warning or error | Shown on the gateway and in the setup check | Over 60 s, affected records carry a low-quality time flag |
| Unit unknown | A value without a determinable unit | Error | Listed on the connection | Value stored as missing |

### 9.2 Principles

- A gap is never filled, interpolated or shown as zero.
- Every rejected value is counted and inspectable.
- Quality is computed per hour and per connection, and stored as data-quality observations, so a figure can show what it
  rests on.
- The rules run at the edge where they can (missing fields, ranges, clock) and again at ingest.

### 9.3 Metric gates

Metrics keep their single definitions (`monitor/scorecard.mjs`, `monitor/metrics.mjs`). Connect adds gates:

| Metric | Shown only when |
|---|---|
| Availability (uptime) | Planned time is defined by shifts, and at least 90% of planned hours have data |
| Performance | An ideal cycle time is set by the factory, or the figure is labelled "against its own best quarter" |
| Quality | Good and scrap counts exist for the period from sign-offs or inspection |
| OEE | All three above are met. **No OEE without reliable quality, availability and counts.** Today OEE is shown with quality taken as 100% when no counts exist (`headline` in `monitor/scorecard.mjs`), labelled as such; Connect changes this to "OEE not available: no quality counts" |
| Output and throughput | Counts come from a validated connection |

## 10. Connectivity monitoring

### 10.1 States

The Connections page follows section 4.6 of [15-agent-first-redesign.md](15-agent-first-redesign.md).

| State | Rule | Shown with |
|---|---|---|
| Live | A validated connection with a sample within its freshness window and a gateway heartbeat within 10 minutes | Last reading time |
| Simulated | Demo data generated in the browser | Always labelled; never mixed with real data on one site |
| Disconnected | Was Live; no sample within the freshness window plus 10 minutes, or no heartbeat | How long ago, and which side failed: equipment unreachable (gateway alive) or gateway silent |
| Needs setup | A connector Halberd has, added for this asset and not yet validated, or a connection that needs action (certificate not trusted, identity mismatch) | The next action, in plain words |
| Planned | A connector Halberd does not have yet, listed so the register is complete | "Not available yet". No setup button |

Today the app derives Working, Idle, Fault and Offline from hourly data (`command.js`, Offline after 2 hours of silence),
and Halberd staff get a quiet-site email after 2 hours (`monitor_check_quiet` in `supabase/alerts.sql`). Connect
replaces the 2-hour delay with the 5-minute heartbeat (GW-17).

### 10.2 What each row shows

System, protocol, assets behind it, data it gives (states, cycles, alarms, energy), access (Read only for every
connector), data quality for the last 24 hours (completeness, rejected values, issues), gateway, connector version, and
the last change to its configuration with who made it.

### 10.3 Notifications

- A connection Disconnected for 30 minutes in planned time notifies the factory's chosen contact once, and again only
  after it has been Live in between.
- A gateway silent for 30 minutes notifies the factory and Halberd.
- Certificate expiry within 30 days notifies the factory weekly.
- Notifications use the existing email, chat and webhook routes (`supabase/alerts.sql`, `supabase/rules.sql`).

## 11. API

Today: one unversioned RPC, `halberd_api(key, action, args)` in `supabase/api.sql`, documented in `docs/api.md`. Keys
belong to one site, are shown once and stored hashed, and have read or write scope. Write scope changes only Halberd's
own data (settings, reasons, causes). The gateway uploads through `monitor_ingest` in `supabase/monitor.sql`.

| Id | Requirement |
|---|---|
| API-1 | A versioned API, `v1`, as described in section 8 of [17-technical-roadmap.md](17-technical-roadmap.md). Today's functions become v0 and keep working until retired with notice |
| API-2 | Read-only first: factory, hierarchy, assets, connections and their states, hour records, events, data-quality observations |
| API-3 | Every response carries provenance (connected, imported, entered, simulated) and quality flags with the values |
| API-4 | Authentication by site-scoped key in a header, hashed at rest, revocable, with last-used time, as today. Organisation-scoped keys come with organisations |
| API-5 | Cursor pagination on every list; time filters by equipment time |
| API-6 | Rate limits per key, with clear errors |
| API-7 | An OpenAPI description in the repository, checked in CI against the functions |
| API-8 | No API version, scope or key can send anything to equipment. Writes stay limited to Halberd's own records |
| API-9 | Every API write is in the audit log with the key's name |

## 12. Security and safety requirements

Reference: ISA/IEC 62443 (zones and conduits, least privilege, secure development). Halberd uses it as a reference and
does not claim certification or conformance.

### 12.1 Safety

| Id | Requirement |
|---|---|
| SAF-1 | RTDE client sends only the commands listed in section 6.1; a unit test fails on any other command |
| SAF-2 | Dashboard Server module enforces an allowlist of query commands, with a test |
| SAF-3 | Simulator tools that send motion or control commands (`tools/ursim-demo.mjs`) are not part of the gateway package |

SAF-1 to SAF-3 were met on 17 December 2026; `monitor/readonly.test.mjs` holds the tests.
| SAF-4 | OPC UA connector exposes no write or method call; MQTT connector exposes no publish; each checked by a test |
| SAF-5 | Halberd never presents itself as a safety system. Safety stops are counted from the equipment's own records, as `METRIC_DEFS.safetyEvents` says today |
| SAF-6 | Any recommendation about a machine says to follow the machine's safety procedure |
| SAF-7 | Any future capability that writes to equipment needs a separate safety, security and validation programme and is out of scope for Connect |

### 12.2 Security

| Id | Requirement | Now |
|---|---|---|
| SEC-1 | Per-customer isolation enforced in the database | Row-level security per site (`is_site_member`), tested in `supabase/tests/` |
| SEC-2 | Per-device identity: each gateway enrols with a one-time code and its own key pair, revocable alone | One shared token per site (`monitor_new_site`, `monitor_create_my_site`) |
| SEC-3 | Least privilege on the gateway: a dedicated non-administrator service account; files readable only by it | The README's Windows task runs as SYSTEM with highest privileges |
| SEC-4 | Least privilege on equipment: read-only users on OPC UA servers and brokers; only Dashboard Server and RTDE enabled on robots | Documented for UR only |
| SEC-5 | Encrypted transport: TLS 1.2 or later for every uplink, with certificate verification left on | HTTPS with the runtime's defaults |
| SEC-6 | Secrets never in the repository, the browser or logs. Gateway credentials stored with restricted file permissions | Site token in a plain `agent.json` |
| SEC-7 | Audit log of gateway enrolment, connection changes, mapping changes, key creation and use, and exports | Settings changes and comments only (`supabase/activity.sql`) |
| SEC-8 | Network segmentation guide: the gateway sits in the zone with the equipment, or in a boundary zone between OT and IT; outbound 443 only; no inbound rules; no route from Halberd into the plant network | Not written |
| SEC-9 | Secure updates: published checksums in phase 1; signed releases with rollback in phase 2 | None |
| SEC-10 | A specialist OT security review of the gateway, its install guide and its network design before the first production deployment | Not booked |
| SEC-11 | Upload abuse limits: size and rate per gateway | Per site: 600 kB per file, 2,000 files a day |
| SEC-12 | Dependencies pinned, reviewed and listed in a software bill of materials for the gateway | No runtime dependencies today |

## 13. Non-functional requirements

### 13.1 Reliability

- No data loss for outages up to 72 hours at default caps (GW-3).
- Reconnect to equipment within 60 seconds of it returning (GW-9).
- Connector reliability of at least 99% of planned hours delivered within 2 hours, per connection, over four weeks.
- Ingest is idempotent: a retried record is stored once.
- Recovery tested for: equipment restart, cable pull, internet outage of 24 hours, gateway power cut.

### 13.2 Latency

| Path | Target |
|---|---|
| New connection to Live | Under 2 minutes after the connection test passes |
| Heartbeat to connection state | Under 1 minute after arrival |
| Stop window to the app | Under 3 minutes after the stop (60 s window plus the 60 s upload cycle) |
| Hourly record to the app | Under 5 minutes after the hour ends |
| Disconnected shown | Within the freshness window plus 10 minutes |

### 13.3 Retention

| Data | Where | Kept |
|---|---|---|
| High-rate raw | Gateway | Up to the raw cap (default 2 GB) |
| Sent copies | Gateway | 60 days (`Outbox.prune`) |
| Hour records, events, quality observations | Halberd | Life of the factory, subject to 13.4 |
| Stop windows | Halberd | 90 days in the database, then summarised (proposal) |
| Audit log | Halberd | At least 2 years |
| Deleted factory | Halberd | Removed within 30 days of a confirmed request, with an export first |

### 13.4 Cost ceiling

Halberd has a very small budget, so Connect must run on what costs nothing or close to it until it is funded.
- No server that Halberd runs around the clock. Ingest, storage and checks stay on the hosted database, its functions
  and static hosting.
- The gateway runs on a PC the factory already has, or a small low-power computer.
- The README estimates about 1 MB a day per robot uploaded, mostly stop windows. At that rate a handful of robots would
  fill the hosted database's free storage within months. Before the third deployment, stop windows older than 90 days
  must be summarised or moved to cheaper storage, and per-asset storage must be measured.
- A paid database plan is needed before a factory relies on Halberd for production data, as section 14 of
  [17-technical-roadmap.md](17-technical-roadmap.md) says.

### 13.5 Accessibility and usability

Follow the design system ([10-design-system.md](10-design-system.md)): AA contrast, keyboard access, visible focus,
status shapes as well as colours, plain words. Every setup error says what to change, as `hint()` in `monitor/check.mjs`
does today.

### 13.6 Known defect that blocks multi-robot sites

Summary file names come only from the hour (`summary-${stamp(startMs)}.json` in `closeChunk`), and the database ignores a
repeated name for the same site (`unique (site_id, name)`). If two monitors share a site token, both write
`summary-20270115T080000Z.json` for the same hour, and the second is stored as a duplicate and lost without an error.
This was reproduced with two `Agent` instances on 16 December 2026.

Fixed on 17 December 2026: summary, event and start-status names now end with the robot's serial, or its address until
the serial is known (`summary-20270115T080000Z-20245300511.json`). A test in `monitor/agent.test.mjs` runs two agents on
the same hour and checks the names differ. Older monitors still on the hour-only name keep the defect until updated.

## 14. Success metrics

| Metric | Definition | Phase 1 target |
|---|---|---|
| Time to first machine | From gateway service started to the first Live connection | Under 1 hour for a UR arm on a prepared network |
| Time to full cell | From arrival on site to every machine in one cell Live or honestly Planned | Under 1 working day for a UR and CNC cell |
| Engineering hours per deployment | Halberd and integrator hours, on and off site, from kick-off to all connections validated | Under 16 hours for the first, falling to under 8 by the third |
| Connector reliability | Share of planned hours whose record arrived within 2 hours, per connection | At least 99% over four weeks |
| Data completeness | Share of expected hourly records present and passing the quality rules | At least 98% over four weeks |
| Setup check first-time pass | Share of installs where the setup check passes on the first run after following the guide | Two of three deployments |
| Unexplained data loss | Records known to exist at the edge but missing in Halberd | Zero |
| Documented customer value | A written note per deployment of what was found and changed, agreed with the factory | One per deployment |

## 15. MVP scope and release plan

### 15.1 MVP scope cut

| In the MVP | After the MVP |
|---|---|
| UR RTDE and Dashboard Server connector, hardened (SAF-1 to SAF-3, GW-2 to GW-5, GW-12, GW-17, GW-19) | Selected equipment APIs |
| OPC UA connector: browse, read, subscribe, certificates, mapping file, proven on at least one real CNC controller or validated environment | OPC UA history back-fill, companion-model templates |
| MQTT connector: JSON payloads, TLS, mapping file | Sparkplug B |
| CSV: equipment list import, readings and states files | Scheduled file pick-up from a shared folder |
| Factory, area, line, cell and asset records; external identities | Organisations with several factories |
| Connections page with the five states, data quality per connection | Agent routines on connection health |
| Per-gateway enrolment and signed uploads | Mutual TLS with a dedicated ingest service |
| Versioned read-only API v1 | Write actions beyond today's |
| Data-quality rules and metric gates | Automated anomaly detection on quality |

### 15.2 Release plan for the first 90 days

Aligned to the 90-day plan from mid-December 2026, which is kept outside this repository. Each release ends with the
tests, site checks and a written note of what is real.

| Window | Release | Contents | Exit |
|---|---|---|---|
| Days 1 to 30 | R1: a UR arm you can trust | Fix GW-19 (file names); SAF-1 to SAF-3; outbox cap, dead letter and priorities; clock check in the setup check; 5-minute heartbeat; Windows service tested as a non-administrator account; install and segmentation guide drafted; first production deployment or validated environment | One UR site running two weeks with no unexplained loss; this audit's UR rows move up only on that evidence |
| Days 31 to 60 | R2: the factory model and files | Factory, area, line, cell and asset tables linked to the planned workspace; equipment list import; readings and states CSV; Connections page with states and data quality; per-gateway enrolment; OPC UA connector against a test server in CI | Founder workflow steps 1 to 4 and 8 work without help; OPC UA passes conformance in CI |
| Days 61 to 90 | R3: CNC and MQTT | OPC UA on a real CNC controller; MQTT subscriber with TLS; data-quality rules and metric gates; API v1 read; OT security review completed; second and third deployments or validated environments | Phase 1 exit criteria in progress: three deployments or equivalent, repeatable onboarding from the guide, documented value |

### 15.3 Phase 1 exit criteria

From the strategy, with detail in section 14 of [17-technical-roadmap.md](17-technical-roadmap.md):
1. Three production deployments, or equivalent validated environments agreed in writing, each running at least four
   weeks with no unexplained data loss.
2. Repeatable onboarding: a new site goes from unboxed gateway to first data in one visit, following the written guide.
3. Documented customer value for each deployment.

## 16. Open questions

1. **Per-device identity.** Signed requests through a database function, as the roadmap proposes, or a dedicated
   ingest service with mutual TLS? Which one passes the OT security review on the free tier?
2. **UR local control.** Do all the Dashboard Server queries and RTDE outputs Halberd uses work with the robot in local
   control on every software version in the first deployments? Can the remaining services be switched off without
   affecting the cell?
3. **First CNC controllers.** Which controllers are in the first deployments, and do they expose OPC UA natively, need a
   paid controller option, or need a maker's API? This decides whether CNC lands in R3.
4. **Storage.** What is the real upload per asset per day, and what is the retention and summarising plan that keeps
   three deployments inside the free storage limit until funding?
5. **Gateway hardware and patching.** Who provides the gateway PC, who keeps its operating system patched, and what is the
   minimum specification Halberd supports?
6. **Quality counts.** Where do good and scrap counts come from at the first sites (sign-offs, inspection CSV, a PLC
   counter), given that OEE is gated on them?
7. **MQTT ownership.** If a factory has no broker, does Halberd recommend one, or decline MQTT for that site?
8. **Clock source.** Can the gateway rely on the factory's time server, and what happens on isolated networks with none?
9. **Packaging.** Node with a pinned runtime, or a single executable, for the first Windows installs?
10. **OT security reviewer.** Who reviews, against which parts of ISA/IEC 62443, and before which deployment?
