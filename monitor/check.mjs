// Setup check for the factory PC: about ten seconds, one line per step, and what to do about anything that fails.
// Usage: node monitor/check.mjs --config C:\halberd\agent.json      (or --host 192.168.0.10 for the robot alone)
//
// Read-only, like the monitor: it asks the robot's Dashboard Server who it is and reads one second of RTDE data. When
// the config can upload, it sends the result to Halberd as a status file, so the app's Connect page shows it too.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { RtdeClient } from './rtde.mjs';
import { identify } from './dashboard.mjs';
import { supabasePoster } from './outbox.mjs';
import { VERSION } from './agent.mjs';

const within = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: no answer in ${ms / 1000} s`)), ms))]);

// Reads one second of data over RTDE. Returns { samples, controller }.
export async function rtdeProbe(host, ms = 1000) {
  const r = new RtdeClient(host);
  let failed; const lost = new Promise((_, no) => r.on('error', e => no(failed = e))); lost.catch(() => {});
  try {
    await within(Promise.race([r.connect(), lost]), 5000, 'RTDE');
    const controller = await r.negotiate();
    await r.setupOutputs();
    let samples = 0;
    r.on('data', () => samples++);
    await r.start();
    await new Promise(res => setTimeout(res, ms));
    if (failed) throw failed;
    return { samples, controller };
  } finally { await r.close?.().catch(() => {}); r.sock?.destroy(); }
}

// Why a network call failed, in words a factory IT person can act on.
export function hint(err, port) {
  const m = String(err?.code || err?.message || err);
  if (/ECONNREFUSED/.test(m)) return port === 29999 || port === 30004
    ? `The robot refused port ${port}. On an e-Series robot allow remote access: Settings, Security, Services, enable Dashboard Server and RTDE.`
    : 'Nothing answered on that port.';
  if (/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|no answer|no reply/.test(m)) return `No answer from the robot on port ${port}. Check the IP address in "host", that this PC is on the robot's network, and that no firewall blocks port ${port}.`;
  if (/ENOTFOUND|EAI_AGAIN/.test(m)) return 'This PC cannot look up that name. Use the robot\'s IP address in "host".';
  if (/unknown or inactive site token|28000/.test(m)) return 'Halberd did not accept the site token. Download a new agent.json from the Connect page.';
  if (/fetch failed|ENOTFOUND|certificate|ECONNRESET|abort/i.test(m)) return 'This PC cannot reach Halberd over HTTPS (port 443 outgoing). Ask IT to allow it, or run the monitor in offline mode.';
  return m.slice(0, 200);
}

const CLOCK_SLACK_S = 120;
const span = s => s < 120 ? `${s} seconds` : s < 7200 ? `${Math.round(s / 60)} minutes` : `${Math.round(s / 3600)} hours`;

// Halberd's time, from the Date header of a request to its address. Null if there's no header.
export async function halberdTime(ingestUrl) {
  const r = await fetch(`${ingestUrl.replace(/\/$/, '')}/rest/v1/`, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
  const d = r.headers.get('date');
  return d ? Date.parse(d) : null;
}

// Runs every step. deps are swapped in tests. Returns { ok, steps: [{ key, ok, text, fix }], robot }.
export async function runChecks(cfg, deps = {}) {
  const { identifyRobot = identify, probe = rtdeProbe, post = cfg.ingestUrl && cfg.siteToken ? supabasePoster(cfg) : null,
    node = process.versions.node, now = () => Date.now(), serverTime = cfg.ingestUrl ? () => halberdTime(cfg.ingestUrl) : null } = deps;
  const steps = [], add = (key, ok, text, fix = '') => { steps.push({ key, ok, text, fix }); return ok; };
  let robot = null;

  add('node', +node.split('.')[0] >= 20, `Node.js ${node}`, 'Install Node.js 20 or later (the LTS version) from nodejs.org.');
  if (!add('config', !!cfg.host, cfg.host ? `Robot address: ${cfg.host}` : 'No robot address', 'Put the robot\'s IP address in "host" in agent.json.')) return finish();

  try {
    robot = await within(identifyRobot(cfg.host), 8000, 'Dashboard Server');
    const known = robot && (robot.model || robot.serial);
    add('dashboard', !!known, known ? `Robot found: ${[robot.model, robot.serial && `serial ${robot.serial}`].filter(Boolean).join(', ')}${robot.software ? ` (${robot.software})` : ''}`
      : 'No answer from the robot on port 29999 (Dashboard Server)', hint({ code: 'ECONNREFUSED' }, 29999));
  } catch (e) { add('dashboard', false, 'Cannot reach the robot on port 29999', hint(e, 29999)); }

  try {
    const { samples } = await probe(cfg.host);
    add('rtde', samples > 0, samples > 0 ? `Live data: ${samples} readings in one second (port 30004)` : 'Connected on port 30004, but no data came',
      'Restart the robot\'s controller, then run this check again.');
  } catch (e) { add('rtde', false, 'Cannot read live data on port 30004', hint(e, 30004)); }

  // Hourly files are named and dated by this PC's clock, so a clock that is minutes out puts readings in the wrong hour.
  if (serverTime) {
    try {
      const t = await within(serverTime(), 8000, 'Halberd');
      if (Number.isFinite(t)) {
        const off = Math.round((now() - t) / 1000), ok = Math.abs(off) <= CLOCK_SLACK_S;
        add('clock', ok, ok ? 'This PC\'s clock matches Halberd\'s' : `This PC's clock is ${span(Math.abs(off))} ${off > 0 ? 'ahead of' : 'behind'} Halberd`,
          'Set the clock to update automatically. On Windows: Settings, Time and language, Date and time, Set time automatically, then Sync now.');
      }
    } catch { /* Halberd unreachable: the upload step says so */ }
  }

  if (!post) add('upload', true, 'Offline mode: no Halberd upload is set, so files collect in the data folder for weekly sending');
  return finish();

  async function finish() {
    const ok = steps.every(s => s.ok);
    if (post) {
      const body = { v: 1, site: cfg.site, check: { at: new Date(now()).toISOString(), version: VERSION, ok, robot: robot && { model: robot.model, serial: robot.serial, software: robot.software },
        steps: steps.map(({ key, ok, text }) => ({ key, ok, text })) } };
      try {
        const said = await post('status', `status-${new Date(now()).toISOString().replace(/[-:]/g, '').slice(0, 15)}-check.json`, body);
        steps.push(said === 'reject' ? { key: 'upload', ok: false, text: 'Halberd was reached but could not use this check', fix: 'Ask Halberd for the current monitor folder and copy it over this one: this copy may not match what Halberd reads now' }
          : { key: 'upload', ok: true, text: 'Halberd received this check: it shows on the Connect page now', fix: '' });
      } catch (e) { steps.push({ key: 'upload', ok: false, text: 'Cannot send to Halberd', fix: hint(e) }); }
    }
    return { ok: steps.every(s => s.ok), steps, robot };
  }
}

export function printChecks(res, log = console.log) {
  for (const s of res.steps) { log(`${s.ok ? 'OK  ' : 'FIX '} ${s.text}`); if (!s.ok && s.fix) log(`     ${s.fix}`); }
  log(res.ok ? '\nAll good. Start the monitor: node monitor/agent.mjs --config <your agent.json>. The robot appears in Halberd within the hour.'
    : '\nFix the lines marked FIX, then run this check again.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: a } = parseArgs({ options: { config: { type: 'string' }, host: { type: 'string' } } });
  let cfg = {};
  try { cfg = a.config ? JSON.parse(fs.readFileSync(a.config, 'utf8')) : {}; }
  catch (e) { console.log(`FIX  Cannot read ${a.config}: ${e.message}\n     Save the agent.json from the Connect page and point --config at it.`); process.exit(1); }
  if (a.host) cfg.host = a.host;
  console.log(`Halberd setup check ${VERSION}\n`);
  const res = await runChecks(cfg);
  printChecks(res);
  process.exit(res.ok ? 0 : 1);
}
