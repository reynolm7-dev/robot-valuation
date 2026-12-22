// Runs on the factory's PC next to the robot, all day. Read-only: it subscribes to the robot's RTDE data and never
// sends the robot anything. Every hour it writes a summary, and around every stop it keeps a 2-minute window, both into
// an outbox that's uploaded to Halberd (connected mode) or sent by the factory each week (offline mode). The raw data
// stays on the PC, compressed, up to a disk cap.
// Each hourly summary also carries its findings against the robot's baseline (its first few days, kept in
// baseline.json), so Halberd can email the factory the hour something turns to Act now (STA-64). Delete baseline.json
// to start a new baseline, for example after the robot's program or tooling changes for good.
//
// Usage: node monitor/agent.mjs --config C:\halberd\agent.json
// Config (JSON): { "host": "192.168.0.10", "site": "short-name", "dir": "C:\\halberd\\data",
//   "ingestUrl": "https://<project>.supabase.co", "anonKey": "<public anon key>", "siteToken": "<from monitor_new_site>",
//   "hz": 10, "chunkMinutes": 60, "rawCapMb": 2000, "eventSeconds": 60, "baselineDays": 3, "maxEventFiles": 2000,
//   "gripper": { "output": 16, "input": 16, "vacuum": "tool_analog_input0" } }   (gripper optional: which signals, see README)
// Leave out ingestUrl for offline mode.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { RtdeClient } from './rtde.mjs';
import { identify, dashboard, programName } from './dashboard.mjs';
import { summarise, toWire, fromWire, mergeSummaries, findings, SAFETY_MODE } from './rules.mjs';
import { Outbox, supabasePoster } from './outbox.mjs';

export const VERSION = '0.2.0';
const PLAYING = 2, NORMAL = 1, REDUCED = 2;
const round = (v, k = 1e4) => Array.isArray(v) ? v.map(x => round(x, k)) : typeof v === 'number' ? Math.round(v * k) / k : v;
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');   // 20261207T100000Z
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Which robot a file is from, in its name: its serial, or its address until the serial is known. Without it two robots
// sharing one site token write the same name each hour, and Halberd keeps only the first (one name per site).
const whoOf = (robot, host) => slug(String(robot?.serial || host || 'robot')).slice(0, 40) || 'robot';
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const MIN_CYCLES = 10;   // fewer cycles than this in an hour is too few to compare cycle time and currents
const EVENT_FIELDS = ['timestamp', 'robot_mode', 'safety_mode', 'runtime_state', 'speed_scaling', 'actual_q', 'actual_qd', 'actual_current', 'joint_temperatures'];

export class Agent {
  constructor(cfg, { log = console.log, post } = {}) {
    this.cfg = { hz: 10, chunkMinutes: 60, rawCapMb: 2000, eventSeconds: 60, baselineDays: 3, ...cfg };
    this.log = log;
    this.outbox = new Outbox(this.cfg.dir);
    this.post = post ?? (this.cfg.ingestUrl ? supabasePoster(this.cfg) : null);
    this.rawDir = path.join(this.cfg.dir, 'raw');
    fs.mkdirSync(this.rawDir, { recursive: true });
    this.baselineFile = path.join(this.cfg.dir, 'baseline.json');
    try { this.baseline = JSON.parse(fs.readFileSync(this.baselineFile, 'utf8')); } catch { this.baseline = { hours: [] }; }
    Object.assign(this, { buffer: [], ring: [], events: [], last: null, prev: null, state: {}, robot: {},
      reconnects: 0, offlineSince: Date.now(), offlineMs: 0, retryAt: 0, retryMs: 60_000, raw: null, chunkStart: null,
      program: undefined, programChanges: [] });
  }

  // The program the robot has loaded (null: none). A change is kept with its time for this hour's summary.
  noteProgram(name, at = Date.now()) {
    if (name === undefined || name === this.program) return;
    if (this.program !== undefined) this.programChanges.push([Math.round(at / 1000), name]);
    this.program = name;
  }

  // One sample from the robot. Timestamps become wall-clock seconds so periods line up across controller restarts.
  ingest(s) {
    s = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, round(v)]));
    if (this.chunkStart == null) this.chunkStart = s.timestamp * 1000;
    this.#writeRaw(s);
    this.buffer.push(s);
    const last = this.last;
    if (last) {
      const a = last.safety_mode, b = s.safety_mode;
      if (a === NORMAL && b !== NORMAL && b !== REDUCED) this.#openEvent(s, SAFETY_MODE[b] || `Safety mode ${b}`);
      else if (last.runtime_state === PLAYING && s.runtime_state !== PLAYING) this.#openEvent(s, 'Program stopped');
    }
    for (const e of this.events) e.after.push(s);
    this.events = this.events.filter(e => {
      if (s.timestamp - e.at < this.cfg.eventSeconds) return true;
      this.#closeEvent(e); return false;
    });
    this.ring.push(s);
    while (this.ring.length && s.timestamp - this.ring[0].timestamp > this.cfg.eventSeconds) this.ring.shift();
    this.last = s;
  }

  #openEvent(s, kind) {
    this.events.push({ at: s.timestamp, kind, before: this.ring.slice(), after: [] });
    this.log(`${new Date(s.timestamp * 1000).toISOString()} ${kind}`);
  }

  // Keeps 5 readings a second and the fields that explain a stop, so a window is about 100 kB.
  #closeEvent(e) {
    const step = Math.max(1, Math.round(this.cfg.hz / 5));
    const samples = [...e.before, ...e.after].filter((_, i) => i % step === 0)
      .map(s => Object.fromEntries(EVENT_FIELDS.filter(f => f in s).map(f => [f, f === 'timestamp' ? s[f] : round(s[f], 1e3)])));
    const ms = Math.round(e.at * 1000);
    this.outbox.put(`event-${stamp(ms)}-${String(ms % 1000).padStart(3, '0')}-${whoOf(this.robot, this.cfg.host)}-${slug(e.kind)}.json`,
      { v: 1, site: this.cfg.site, robot: this.robot, at: e.at, kind: e.kind, samples });
    const dropped = this.outbox.cap('event', this.cfg.maxEventFiles ?? 2000);
    if (dropped) this.log(`outbox: ${dropped} oldest stop window${dropped === 1 ? '' : 's'} dropped to stay under ${this.cfg.maxEventFiles ?? 2000} waiting`);
  }

  // Ends the current period: summary into the outbox, raw file closed. Called on the hour and at shutdown.
  closeChunk(endMs = Date.now()) {
    const samples = this.buffer;
    this.buffer = [];
    const startMs = this.chunkStart ?? endMs;
    this.chunkStart = this.last ? endMs : null;
    // The cap is checked once the closed file is fully on disk, so its real size counts.
    if (this.raw) { const out = this.rawOut; this.raw.end(); this.raw = null; this.rawClosed = new Promise(r => out.once('close', r)).then(() => this.#capRaw()); }
    else this.#capRaw();
    const offlineMs = this.offlineMs + (this.offlineSince ? endMs - Math.max(this.offlineSince, startMs) : 0);
    this.offlineMs = 0;
    if (this.offlineSince) this.offlineSince = endMs;
    const body = { v: 1, site: this.cfg.site, robot: this.robot, agent: { version: VERSION, reconnects: this.reconnects,
      offlineMinutes: Math.round(offlineMs / 600) / 100, pending: this.outbox.pending().length },
      periodFrom: new Date(startMs).toISOString(), periodTo: new Date(endMs).toISOString(), summary: null };
    this.reconnects = 0;
    if (this.program !== undefined) body.programs = { loaded: this.program, changes: this.programChanges };
    this.programChanges = [];
    if (samples.length) {
      const s = summarise(samples, this.prev, { ...this.state, gripper: this.cfg.gripper });
      this.state = { ref: s.ref, carry: s.carry };
      this.prev = samples.at(-1);
      body.summary = toWire(s);
      this.#addToBaseline(body.summary, startMs);
      const b = this.baseline;
      body.baseline = b.ready ? { from: b.from, to: b.to } : 'building';
      body.findings = findings(b.ready && s.cycles.length >= MIN_CYCLES ? b : null, s).filter(f => f.level !== 'ok');
    }
    return this.outbox.put(`summary-${stamp(startMs)}-${whoOf(this.robot, this.cfg.host)}.json`, body);
  }

  // The baseline is every hour with data in the first baselineDays after the first one, as in the weekly report.
  // Once that period has passed it's reduced to the medians the checks compare against.
  #addToBaseline(wire, startMs) {
    const b = this.baseline;
    if (b.ready) return;
    b.firstMs ??= startMs;
    const endMs = b.firstMs + this.cfg.baselineDays * 86_400_000;
    if (startMs < endMs) b.hours.push(wire);
    else {
      const m = mergeSummaries(b.hours.map(fromWire));
      this.baseline = { ready: true, from: new Date(b.firstMs).toISOString(), to: new Date(endMs).toISOString(),
        cycles: m?.cycles.length ?? 0, cycleSeconds: m?.cycleSeconds ?? null, meanCurrent: m?.meanCurrent ?? null, productiveShare: m?.productiveShare ?? null,
        gripSeconds: m?.grips?.length ? median(m.grips) : null, vacuum: m?.vacuum?.length ? median(m.vacuum) : null };
      this.log(`baseline set from ${this.baseline.cycles} cycles`);
    }
    const tmp = `${this.baselineFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.baseline));
    fs.renameSync(tmp, this.baselineFile);
  }

  #writeRaw(s) {
    if (!this.raw) {
      const file = path.join(this.rawDir, `${stamp(s.timestamp * 1000)}.jsonl.gz`);
      this.raw = zlib.createGzip();
      this.rawOut = fs.createWriteStream(file);
      this.raw.pipe(this.rawOut);
    }
    this.raw.write(JSON.stringify(s) + '\n');
  }

  // Deletes the oldest raw files once the folder is over the cap. The current file is never deleted.
  #capRaw() {
    const files = fs.readdirSync(this.rawDir).filter(n => n.endsWith('.jsonl.gz')).sort()
      .map(n => ({ n, size: fs.statSync(path.join(this.rawDir, n)).size }));
    let total = files.reduce((t, f) => t + f.size, 0);
    const cap = this.cfg.rawCapMb * 1024 * 1024;
    for (const f of files.slice(0, -1)) {
      if (total <= cap) break;
      fs.rmSync(path.join(this.rawDir, f.n)); total -= f.size;
    }
  }

  // Sends the outbox. After a failure, waits 1, 2, 4 ... up to 30 minutes before trying again.
  async flush(now = Date.now()) {
    if (!this.post || now < this.retryAt || this.flushing) return 0;
    this.flushing = true;
    try {
      const n = await this.outbox.flush(this.post);
      this.retryMs = 60_000; this.retryAt = 0;
      this.outbox.prune();
      return n;
    } catch (e) {
      this.retryAt = now + this.retryMs;
      this.log(`upload failed, ${this.outbox.pending().length} files waiting, next try in ${this.retryMs / 60_000} min: ${e.message}`);
      this.retryMs = Math.min(this.retryMs * 2, 30 * 60_000);
      return 0;
    } finally { this.flushing = false; }
  }

  // Connects to the robot and keeps reconnecting (robot restarts, cable pulls). Resolves when stop() is called.
  async run() {
    const { host, hz } = this.cfg;
    this.stopped = false;
    let wait = 5000;
    this.#schedule();
    this.flushTimer = setInterval(() => this.flush(), 60_000);
    this.log(`Halberd monitor ${VERSION}: reading ${host}${this.post ? ', uploading to Halberd' : ', offline mode'}`);
    this.outbox.put(`status-${stamp(Date.now())}-${whoOf(this.robot, this.cfg.host)}-start.json`, { v: 1, site: this.cfg.site, agent: { version: VERSION, node: process.version, platform: process.platform } });
    this.flush();
    while (!this.stopped) {
      const r = new RtdeClient(host);
      try {
        await r.connect();
        await r.negotiate();
        const { missing } = await r.setupOutputs(undefined, hz);
        if (missing.length) this.log(`this controller has no ${missing.join(', ')}`);
        this.robot = await identify(host).catch(() => ({}));
        this.noteProgram(programName(this.robot.loadedProgram));
        // The loaded program, once a minute, so the hourly summary can say when it changed. A read-only command.
        const poll = setInterval(() => dashboard(host, 'get loaded program').then(x => this.noteProgram(programName(x)), () => {}), 60_000);
        r.once('close', () => clearInterval(poll));
        let offset = null;
        r.on('data', d => {
          // Controller time counts from its last start; map it onto the PC clock. Re-map if the two drift more than
          // 2 s apart (seen on the simulator, whose clock runs slow).
          const est = Date.now() / 1000 - d.timestamp;
          if (offset == null || Math.abs(est - offset) > 2) offset = est;
          this.ingest({ ...d, timestamp: Math.round((d.timestamp + offset) * 1000) / 1000 });
        });
        const closed = new Promise(res => { r.once('close', res); this.closeRobot = () => r.close(); });
        await r.start();
        if (this.offlineSince) { this.offlineMs += Date.now() - this.offlineSince; this.offlineSince = null; }
        this.log(`connected to ${this.robot.model || 'robot'} ${this.robot.serial || ''}`.trim());
        wait = 5000;
        await closed;
        if (!this.stopped) this.log('robot connection closed');
      } catch (e) {
        this.log(`cannot read the robot: ${e.message}`);
        r.sock?.destroy();
      }
      if (this.stopped) break;
      if (!this.offlineSince) { this.offlineSince = Date.now(); this.reconnects++; }
      this.last = null;   // don't read a reconnect as a stop
      await new Promise(res => { this.wake = res; setTimeout(res, wait); });
      wait = Math.min(wait * 2, 60_000);
    }
  }

  #schedule() {
    const ms = this.cfg.chunkMinutes * 60_000, next = Math.ceil((Date.now() + 1) / ms) * ms;
    this.chunkTimer = setTimeout(() => { this.closeChunk(next); this.flush(); this.#schedule(); }, next - Date.now());
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.chunkTimer); clearInterval(this.flushTimer);
    await this.closeRobot?.();
    this.wake?.();
    for (const e of this.events) this.#closeEvent(e);
    this.events = [];
    this.closeChunk();
    this.retryAt = 0;
    while (this.flushing) await new Promise(res => setTimeout(res, 100));
    await this.flush();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {   // works on Windows paths too
  const { values: a } = parseArgs({ options: { config: { type: 'string' }, host: { type: 'string' }, dir: { type: 'string' },
    'chunk-minutes': { type: 'string' } } });
  const cfg = a.config ? JSON.parse(fs.readFileSync(a.config, 'utf8')) : {};
  if (a.host) cfg.host = a.host;
  if (a.dir) cfg.dir = a.dir;
  if (a['chunk-minutes']) cfg.chunkMinutes = +a['chunk-minutes'];
  cfg.dir ??= 'monitor/runs/agent';
  cfg.site ??= 'unnamed';
  if (!cfg.host) { console.error('Set "host" in the config file, or pass --host'); process.exit(1); }
  const agent = new Agent(cfg, { log: m => console.log(`${new Date().toISOString().slice(0, 19)} ${m}`) });
  let stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await agent.stop(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  await agent.run();
}
