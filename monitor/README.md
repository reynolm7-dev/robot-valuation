# Robot monitoring prototype

Reads a Universal Robots arm's live data, finds its cycles, compares them against a baseline and writes a one-page
health report. Plain Node 20; the UR monitor has no dependencies (the OPC UA and MQTT connectors use `node-opcua` and `mqtt`). Runs on a laptop for a one-off check, or all day on the factory's PC.
Plan: Linear STA-57 and "Plan: monitoring first".

**Read-only.** `agent.mjs`, `record.mjs` and `probe.mjs` only read the robot's standard Real-Time Data Exchange
interface (RTDE, port 30004) and Dashboard Server (port 29999). Nothing is installed on the robot and its program
isn't touched. This is enforced in code and tested in `readonly.test.mjs`: the RTDE client can only send the commands
that set up and start an output stream, and the Dashboard helper refuses anything that isn't a read command. The
simulator demo, which does send motion programs, lives in `tools/ursim-demo.mjs`, outside this folder, and only talks
to localhost.

## Try it on the simulator

Universal Robots' simulator (URSim) is free and runs in Docker:

```bash
docker run -d --name ursim -p 29999:29999 -p 30001-30004:30001-30004 -p 6080:6080 universalrobots/ursim_e-series
```

Then (wait about a minute for it to start):

```bash
node monitor/probe.mjs              # identity and one second of data
node tools/ursim-demo.mjs --quick   # about 2 minutes; without --quick, about 7
```

The demo runs a pick-and-place loop with a 1 kg payload as the baseline, stops the program for a while, then runs it
again with 3 kg. The report in `monitor/runs/` flags the higher joint currents and the lost production time. A
finished example is in `sample/simulated-ur5-report.html`. You can watch the simulated robot at
http://localhost:6080/vnc.html.

## On a real robot

```bash
node monitor/record.mjs --host 192.168.0.10 --minutes 60 --out monitor/runs/cell-3.jsonl
node monitor/report.mjs monitor/runs/cell-3.jsonl --baseline-minutes 20
```

The laptop must be on the robot's network, and on e-Series robots the remote interfaces must be allowed (Settings,
Security, Services). Recordings stay in `monitor/runs/`, which git ignores: they're the customer's data.

## Continuous monitoring on the factory's PC

For a trial, `agent.mjs` runs all day on a PC on the robot's network (the factory's, or a small one Halberd lends).
It needs Node 20 or later and nothing else. Every hour it writes a summary of that hour (cycles, currents, stops,
time producing), and around every stop it keeps a 2-minute window of data. Both go into an outbox folder first.

- **Connected mode:** the outbox is uploaded to Halberd's Supabase database over HTTPS (port 443, outgoing only). Files
  wait in the outbox while the network is down and are sent in order when it's back. About 1 MB a day per robot.
  At most `maxEventFiles` stop windows (default 2000) wait at once; past that the oldest are dropped, never the hourly
  summaries. A file that can't be read is moved to `rejected/` so it doesn't hold up the rest.
  Halberd checks each file as it arrives (below). One it can't use also goes to `rejected/`, and the Readers page in the
  app says why.
- **Offline mode:** leave `ingestUrl` out of the config. Files just collect in the outbox, and the factory sends the
  folder each week (a USB stick or a zip by email).
- **Raw data** (every reading, 10 a second) stays on the PC in `raw/`, compressed, one file an hour. The oldest files
  are deleted once the folder passes `rawCapMb` (default 2 GB, a few weeks).
- It reconnects by itself when the robot restarts or the cable is pulled, and reports how long it was cut off.

### What Halberd checks in each file

`monitor_upload_problem()` in `supabase/monitor.sql`. Every file is a JSON object with `v: 1`, at most 600 KB. Anything else
in it is kept and never a reason to refuse.

| Kind | Must have |
|---|---|
| `summary` | `periodFrom` and `periodTo` as dates and times in order; `summary` an object or null; `findings`, if there, a list |
| `event` | `at` (seconds, a number) and `kind` (text) |
| `status` | Nothing more |
| `readings` | `connector.id`, and a list `readings` in which each has `assetId`, `signal` and `t` |

A refused file is kept in `monitor_refused` with its reason for 90 days (the newest 500 a site; the files themselves up to
10 MB). To add a format, teach the check version 2 **before** any reader sends it, and keep taking the old one for 12 months.
Not checked: whether a machine named in a file is one the site knows, as there is no register of machines yet.

### Alerts

Each hourly summary carries its findings against the robot's baseline: its first 3 days (`baselineDays` in the
config), kept in `baseline.json` in the data folder. Until the baseline is set, only temperatures and safety stops
are checked. Cycle time and currents are compared only in hours with at least 10 cycles. When a summary arrives with
an Act now finding on a joint's current, a joint's temperature or safety stops, Supabase emails the factory and Halberd
(`supabase/alerts.sql`). After the robot's program or tooling changes for good, delete `baseline.json` and restart the
monitor to start a new baseline.

### Shifts (production by shift and day)

The weekly report shows how many hours each shift was producing, cycles or parts, speed and stops, by shift and by
day, and how much the robot produced in unattended shifts. Put the factory's shifts in `site.json` in the site's
folder (next to the summaries, for example `monitor/runs/cell-3/site.json`):

```json
{ "timezone": "Europe/Dublin",
  "shifts": [{ "name": "Day", "from": "06:00", "to": "14:00" }, { "name": "Late", "from": "14:00", "to": "22:00" },
             { "name": "Night", "from": "22:00", "to": "06:00" }],
  "unattended": ["Night"], "targetCycleSeconds": 42, "partsPerCycle": 1 }
```

Shift times must be on the hour. Hours outside every shift aren't counted. Without `site.json` the report uses one
shift, all day. `targetCycleSeconds` (the cycle time the cell was designed for) adds a speed column, and
`partsPerCycle` turns cycles into parts. Leave either out if the factory doesn't know it.

More settings in the same `site.json`, all optional:

| Setting | What it adds |
|---|---|
| `"spares": [{ "joint": "Shoulder", "part": "...", "leadTimeWeeks": 4, "priceEur": 2400 }]` | Spare parts to order, and by when, once a joint is wearing (F9) |
| `"priceEurPerKwh": 0.30` | Energy in euro (F10) |

### Gripper checks

To time the gripper, name its signals in the agent's config: `"gripper": { "output": 16, "input": 16, "vacuum":
"tool_analog_input0" }`. `output` is the bit that tells the gripper to close and `input` the bit that says it has (0 to
7 standard, 8 to 15 configurable, 16 and 17 the tool connector). Ask the integrator which ones the program uses.
Leave `vacuum` out for a finger gripper. The checks flag a grip that takes 25% longer than at baseline, or vacuum 10%
weaker.

### Other reports and tools (Halberd's side)

| Command | What it makes |
|---|---|
| `node monitor/publish.mjs --site cell-3 --file <report.html> --week-ending 2027-01-21` | Puts a weekly report in the factory's online view (`site/app/`), titled with the robot's serial so each robot keeps its own week. Needs the secret key, as `pull.mjs` does |
| `node monitor/parts.mjs monitor/runs/cell-3 --parts parts.csv --quality quality.csv` | Part traceability and the quality link (F7, F8) from the factory's CSV exports. `--part ID` prints one part |
| `node monitor/line.mjs line.json` | Bottleneck, what-if changes and a planned cell tried on the line (F6, F14, F15). The file format is at the end of `line.mjs` |
| `node monitor/service-record.mjs monitor/runs/cell-3` | A robot's service record (F17), with repairs from `repairs.json` |

The risk score (F18, `risk.mjs`) is internal: its weights are a starting guess until a year of fleet data refits them.

### Setting up a site (Halberd's side)

1. Run `supabase/monitor.sql` and then `supabase/alerts.sql` in the Supabase SQL editor (once, after `schema.sql`).
   For alerts, set the site's contact: `update public.monitor_sites set contact_email = '...' where name = 'cell-3';`
2. In the SQL editor: `select public.monitor_new_site('cell-3');` It returns the site's token once. Put it in the
   config below and don't store it anywhere else. To cut a site off: `update public.monitor_sites set active = false
   where name = 'cell-3';`
3. Each week: `node monitor/pull.mjs --site cell-3` (needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the
   environment, never in a file in this repo), then `node monitor/weekly.mjs monitor/runs/cell-3`. For offline mode,
   `node monitor/pull.mjs --site cell-3 --from <the outbox folder they sent>` instead. Each robot gets its own report. A robot whose
   controller was changed keeps one report, under its name on the register (`register.json`, which `pull.mjs` saves).

### On the factory's PC (Windows)

Untested on Windows so far: check each step on the first site and note what differs.

1. Install Node.js LTS from nodejs.org. Copy the `monitor` folder to `C:\halberd\monitor`.
2. Save the config as `C:\halberd\agent.json`:

   ```json
   { "host": "192.168.0.10", "site": "cell-3", "dir": "C:\\halberd\\data",
     "ingestUrl": "https://<project>.supabase.co", "anonKey": "<publishable key, sb_publishable_...>", "siteToken": "<token from step 2>" }
   ```

3. Run the setup check: `node C:\halberd\monitor\check.mjs --config C:\halberd\agent.json`. In about ten seconds it
   checks Node.js, the config, the Dashboard Server (port 29999: model and serial), one second of RTDE data (port 30004)
   and the upload to Halberd, prints `OK` or `FIX` with what to change for each, and exits 0 only when all pass. With
   upload settings it sends the result as a `status-...-check.json` file, so the app's Connect page shows it within 15
   seconds. `--host <ip>` checks a robot without a config file.

   Then check the monitor by hand: `node C:\halberd\monitor\agent.mjs --config C:\halberd\agent.json`. It should say it's
   connected, and a `summary-` file should appear in `C:\halberd\data\sent` (or `outbox` offline) on the hour. Ctrl+C
   stops it and writes the part-hour.
4. Start it with the PC (an administrator command prompt):

   ```
   schtasks /Create /TN "Halberd monitor" /SC ONSTART /RU SYSTEM /RL HIGHEST /TR "\"C:\Program Files\nodejs\node.exe\" C:\halberd\monitor\agent.mjs --config C:\halberd\agent.json"
   ```

   Stop it with `schtasks /End /TN "Halberd monitor"` and remove it with `schtasks /Delete /TN "Halberd monitor"`.
5. The PC must not sleep: Settings, System, Power, Sleep: Never.

On Linux (a small PC or Raspberry Pi), a systemd service does the same: `ExecStart=/usr/bin/node
/opt/assay/monitor/agent.mjs --config /opt/assay/agent.json` with `Restart=always`.

If the factory's network only allows the internet through a proxy, set `NODE_USE_ENV_PROXY=1` and `HTTPS_PROXY` for
the task (Node 22.21 or later), or use offline mode.

What's sent, so IT can check: the site token, the robot's model, serial number and software version, hourly figures
per cycle (time and mean current of each joint), stops with the minute before and after (joint speeds, currents,
temperatures and modes), and the agent's version. No camera, no program, no files from the PC.

## Connectors (Halberd Connect)

`gateway.mjs` runs several connectors on the factory's PC and sends what they read through the same outbox as the
monitor above: buffered on disk while the internet is down, sent outgoing-only over HTTPS when it's back. Three
connectors so far, all **read-only**:

| Kind | Reads | Library |
|---|---|---|
| `ur` | A Universal Robots arm, through the monitor above (`agent.mjs`, unchanged): hourly summaries, stop windows, raw data | none |
| `opcua` | Configured nodes on an OPC UA server (a PLC, CNC or machine): browse, read and subscribe | `node-opcua` (MIT) |
| `mqtt` | Configured topics on an MQTT broker, JSON or plain payloads | `mqtt` (MIT) |
| `mtconnect` | A CNC machine's MTConnect agent: probe, current and sample, GET only. Tested against a simulated agent only | none |

```bash
node monitor/gateway.mjs --config C:\halberd\gateway.json            # runs until stopped
node monitor/gateway.mjs --config C:\halberd\gateway.json --health   # connects, prints the health summary after 10 s, stops
```

The OPC UA and MQTT connectors need their libraries: run `npm ci --omit=dev` in the repository folder on the PC first
(the UR connector alone needs nothing). A full example config, with placeholders and no real addresses: `connectors/example.config.json`. Each entry in
`connectors` has a `kind`, a unique `id` and its own settings:

- **ur**: `host` and the agent's usual settings (`hz`, `gripper`, ...). Its files are exactly the agent's.
- **opcua**: `endpoint` (`opc.tcp://...`), `securityMode` (`None`, `Sign`, `SignAndEncrypt`) and `securityPolicy`
  (`None`, `Basic256Sha256`, ...; `None` only with `None`), `auth` (`anonymous`, `username` with `passwordEnv`, or
  `certificate` with a PEM `certificateFile` and `privateKeyFile`), and `signals`: each a `nodeId`, `assetId`, `signal`
  name, `unit` and optional `scale`/`offset`. A signal with a `stateMap` is a state signal. `mode` is `subscribe`
  (default) or `poll` (`pollMs`). The gateway's own certificate is made in `pkiDir` on first run; with
  `acceptUnknownServerCertificate` false (the default), move the server's certificate from `pkiDir/rejected` to
  `pkiDir/trusted` once after checking it.
- **mqtt**: `url` (`mqtt://`, `mqtts://`, `ws://`, `wss://`), optional `username` with `passwordEnv`, `tls` (`caFile`,
  `certFile`, `keyFile`, `rejectUnauthorized`, default true) and `topics`: each a `topic` filter (`+` and `#` work),
  `qos`, `format` (`json` with `fields`, each a dotted `path`; or `plain`: a number, true/false or text), the asset
  (`assetId`, or `assetFrom`: which level of the topic names it) and an optional `timestampPath`.
- **mtconnect**: `url` of the machine's agent (`http://` or `https://`), optional `device` name, `pollMs`, `timeoutMs`,
  `maxBytes`, `count`. A wrong value leaves that connector needing setup, said at start; the others run.
  `connectors/mtconnect-sim.mjs` is a made-up agent to try it on; no real machine has been read.

Passwords never go in the config file: `passwordEnv` names an environment variable that holds it, and a config with a
`password` key is refused.

**Readings and states.** Every connector gives readings in one shape: `{ assetId, t, signal, value, unit, quality }`,
`t` in milliseconds, `quality` good, uncertain or bad. A state signal maps the machine's own value to one of
`running`, `idle`, `stopped`, `fault`, `offline` or `unknown` through its `stateMap` (unmapped values get
`stateDefault`, by default `unknown`), and keeps the machine's value in `raw`: a UR robot mode, an OPC UA enumeration
and an MQTT string don't mean the same thing even when they map to the same state. For UR the mapping is fixed in
`connectors/ur.mjs` (a safety stop is `fault`, a running program `running`, then power and brakes).

**Buffering.** OPC UA and MQTT readings are written to the outbox as `readings-<connector>-<time>-<n>.json` every
`readingsEverySeconds` (60) or `maxReadingsPerFile` (2000) readings. Files leave the outbox only once Halberd has them,
oldest first, with the agent's back-off (1, 2, 4 ... 30 minutes). Past `maxReadingFiles` (2000) waiting files the
oldest readings files are dropped and counted in the health summary; summaries, stop windows and status files are
never dropped. Readings are uploaded by default (`uploadReadings`). Halberd keeps them for 7 days, within 10 MB a site
a day; a batch past that budget is skipped, and summaries, stops and status files are never held up by it. Set
`uploadReadings` to false to keep readings on the factory PC only (within the cap).

**Health.** `Gateway.connectorHealth()` gives, per connector: `state` (`live`, `disconnected`, `needs-setup` for a
config problem or a refused login, certificate or security setting), `lastDataAt`, `stale` (live but nothing for
`staleAfterS` seconds), error counts by kind and the last error, and reconnects; plus the buffer (waiting, written,
dropped) and the upload. The gateway sends it as a `status-...-health.json` file every `healthEveryMinutes` (60) and at
shutdown. Connectors reconnect by themselves when a machine, server or broker comes back.

**Read-only guarantee.** No connector writes a value, calls a method, sends an MQTT message, changes a program or
controls anything. The OPC UA connector reaches its session only through a narrow view with `browse`, `read`,
`createSubscription2` and `close`; the MQTT connector reaches its client only through `subscribe`, `on` and `end`, and
sets no last-will message. Tests scan both modules' source and fail if a value-writing, method or message-sending
call appears in them.

**Tests.** `npm test` runs them with the rest, offline: `connectors/*.test.mjs` start a local OPC UA server
(node-opcua) with changing variables and a local MQTT broker (`aedes`, a dev dependency) on free ports, and cover
connecting, reading and subscribing, mapping, states, disconnects, reconnects, health and buffering through an internet
outage. To run only those: `node --test monitor/connectors/*.test.mjs` (a few seconds).

Universal Robots, OPC UA and MQTT are named only to say what Halberd reads; Halberd is not affiliated with or endorsed
by Universal Robots A/S or the OPC Foundation.

## Files

| File | What it does |
|---|---|
| `rtde.mjs` | RTDE client (protocol version 2): subscribes to output fields at a set rate |
| `business.mjs` | Parts made today against the same day last week, wins worth telling the team, customer jobs tracked from the cycle count, and shift sign-offs against it. Pure, runs in the browser |
| `timeline.mjs` | The event log behind each timeline: stops grouped by day, causes found, service, alerts, jobs started and done, shift sign-offs, changes and comments, each on its robot, job or the site. Pure, runs in the browser |
| `automations.mjs` | Rules: "when this happens, if this holds, then do this". Checks a rule, says it as one sentence and works out when each would fire (once per rule, subject and day). Triggers: a check reaching a level, many stops in a day, a job behind, a service due, a shift count off. Actions only tell people. Pure, runs in the browser; `supabase/rules.sql` sends the chat, work order and email ones |
| `scorecard.mjs` | The five headline numbers (output, uptime, OEE, downtime cost, utilisation) with one fixed definition each, for the factory, any group of robots or one robot. Planned time comes from the site's shifts. Pure, runs in the browser |
| `money.mjs` | What each robot saves while it runs (measured running hours times the entered people and labour rate), less energy and running costs, and its payback from the entered price and start date. Says which entered figure is missing. Pure, runs in the browser |
| `fixes.mjs` | Verified fixed: after a to-do is marked done with what was done, checks the same signal over the first 48 running hours after the fix against the robot's own normal (Fixed, checked / Better, still flagged / Still high; needs 24 running hours first), and counts parts made against the same number of running hours before. Pure, runs in the browser |
| `notes.mjs` | Notes from the floor: the signals around the moment a note was pinned (what was flagged against the robot's normal, cycle, grip, stops, hottest joint), note search, rule suggestions when one robot gets notes with the same check flagged, and the weekly report's notes section. Pure, runs in the browser |
| `fleet.mjs` | The simulated humanoids and mobile robots in the mixed-fleet demo: tasks, status, battery, joint temperature and position, from a seed. Simulated only: Halberd does not read humanoids or mobile robots yet. Tests in `fleet.test.mjs` |
| `fleetview.mjs` | One list of every robot on a site, whatever its kind: arms from `analyse.mjs`, humanoids and mobile robots from the fleet data, with OEE, uptime, utilisation and output on the same footing. Pure, runs in the browser |
| `costs.mjs` | Typical owning and running costs per kind of robot, as estimates the customer can change: cost per operating hour and per task, savings and payback. Pure, runs in the browser |
| `intel.mjs` | The command centre's insights and its built-in answers to set questions, each with the evidence it came from. No AI service. Pure, runs in the browser |
| `dashboard.mjs` | Dashboard Server queries (read only): model, serial number, software version, and the loaded program once a minute (from 0.2.0), sent in each hourly summary |
| `rules.mjs` | Cycle detection, summaries and findings. Pure functions; tests in `rules.test.mjs` (`npm test`) |
| `shifts.mjs` | Production by shift and day for the weekly report, from `site.json` |
| `wear.mjs` | Wear trend and spare parts forecast |
| `stops.mjs` | What happened before each stop, and repeated causes |
| `energy.mjs` | Energy of the arm per week, per part and while idle |
| `parts.mjs`, `line.mjs`, `service-record.mjs`, `risk.mjs`, `publish.mjs` | See "Other reports and tools" |
| `record.mjs` | Records samples to JSON Lines, one per line |
| `report.mjs` | Builds the HTML report from a recording |
| `render.mjs` | The report page and its charts (pure, shared with the website's app) |
| `analyse.mjs` | Everything about one robot in a week: findings, shifts, wear, spares, energy, stops, risk, and the weekly report. Pure; `weekly.mjs` and the app both use it |
| `demo-site.mjs` | The website's demo factory: three simulated robots, six weeks ending now, stops, parts log and inspection results. Tests in `demo-site.test.mjs` |
| `sha256.mjs` | SHA-256 without Node, for the service record's fingerprint in the browser |
| `readonly.test.mjs` | Proves the robot connections are read-only: RTDE commands, Dashboard allowlist, no control code in this folder |
| `probe.mjs` | Quick connection check |
| `check.mjs` | Ten-second setup check for IT, with fixes, sent to the Connect page. Tests in `check.test.mjs` |
| `agent.mjs` | All-day monitor: hourly summaries, stop windows, raw data with a cap, reconnects. Tests in `agent.test.mjs` |
| `outbox.mjs` | Outbox folder and the upload to Supabase, with retries |
| `gateway.mjs` | Halberd Connect: runs several read-only connectors through the outbox, with health. See "Connectors" |
| `connectors/connector.mjs` | The connector interface, the reading shape, states and state tables, health, the read-only view. No Node imports |
| `connectors/ur.mjs`, `opcua.mjs`, `mqtt.mjs`, `mtconnect.mjs` | The connectors. `ur.mjs` is a thin adapter around `agent.mjs` |
| `connectors/buffer.mjs` | Readings into the outbox, with a cap, and the upload with back-off |
| `pull.mjs` | Halberd's side: downloads a site's uploads, or copies in an offline outbox |
| `weekly.mjs` | Weekly report from hourly summaries (reads the site folder, then `analyse.mjs`) |

The website's app (`site/app/`) runs the same analysis in the browser: the build copies `rules`, `render`, `shifts`,
`wear`, `stops`, `energy`, `risk`, `analyse`, `line`, `parts`, `service-record`, `sha256` and `demo-site` to
`app/engine/`. Those files must not import a Node module at load (the build fails if one does); a command-line
part imports `node:fs` and the rest inside its `if (process.argv...)` block.

## Limits to know

- Thresholds (`LIMITS` in `rules.mjs`) are starting values, not manufacturer limits. Calibrate them on real robots.
- The simulator reports fixed joint temperatures, and its cycle times don't drift, so those checks are only tested
  with made-up data in the tests.
- Cycles are found from the pose where the robot first rests. A program with no repeated rest pose won't show cycles.
- Universal Robots arms get the full analysis. OPC UA and MQTT machines give readings and states (see Connectors),
  not yet the cycle and wear analysis. FANUC, ABB and KUKA need their own readers.
