# Halberd Connect connectors (monitor/connectors/)

- Interface and shared pieces live in `monitor/connectors/connector.mjs` (no Node imports). `gateway.mjs` loads
  connector modules lazily, so a UR-only setup never loads node-opcua or mqtt. Never add a connector module to the
  build's ENGINE list: they import Node-only packages.
- `ur.mjs` wraps `agent.mjs` by replacing `agent.ingest`/`agent.log` on the instance; the Agent itself is untouched.
  `connector.test.mjs` checks the outbox files are byte-identical with and without the wrapper (except
  `agent.offlineMinutes`, which depends on construction time).
- Read-only is enforced twice: `readOnlyView()` exposes only allowed client methods, and tests run
  `forbiddenCalls()` over the module source. Keep words like `.write(`, `call(`, `publish` out of `opcua.mjs` and
  `mqtt.mjs`, comments included.
- `readings-` files upload by default. `monitor_ingest` gives readings their own budget (10 MB a site a day, kept
  7 days) and returns 'skipped' past it instead of raising, so a busy PLC can't block summaries or hit the 2000 a day
  cap that the other kinds share.
- node-opcua gotcha: an async function that returns a promise waits for it. `#session()` returns `{ lost }` wrapped.
- node-opcua 2.183+ needs Node 22.13; CI runs Node 20, so it is pinned at 2.182.2. aedes 1.x needs Node 20+.
- Test servers (`connectors/test-servers.mjs`): an OPC UA server starts in under a second; a fresh PKI folder per test
  is fine. Run `node` with output to a file when debugging: a killed process loses piped stdout.
