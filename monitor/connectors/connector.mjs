// Halberd Connect: the small interface every connector follows, so the gateway can read any machine the same way.
// The first release is read-only. A connector connects, reads (browse, read, subscribe) and reports its health. It
// never sets a value, runs a method, sends a command, changes a program or controls anything.
//
// A connector is an object with:
//   kind            'ur' | 'opcua' | 'mqtt'
//   id              unique in the gateway's config
//   selfBuffered    true when the connector writes its own files to the outbox (UR: hourly summaries and stop windows),
//                   so the gateway doesn't buffer its readings again
//   connect()       starts reading; resolves once the first attempt is made. Never throws for a machine that is down:
//                   it keeps retrying and reports 'disconnected' meanwhile
//   onData(cb)      cb(reading) for every normalised reading; returns a function that removes cb
//   health(now)     { state: 'live' | 'disconnected' | 'needs-setup', lastDataAt, stale, errors, ... }
//   close()         stops reading and releases the connection
//
// A reading: { assetId, t, signal, value, unit, quality } with t in milliseconds since 1970 and quality 'good',
// 'uncertain' or 'bad'. A state reading has signal 'state' (or the configured name), value one of STATES, and `raw`:
// the machine's own value, kept because a UR robot mode, an OPC UA enumeration and an MQTT string don't mean the same
// thing, even when they map to the same state.
// No Node imports: this module is safe to load anywhere.

export const STATES = ['running', 'idle', 'stopped', 'fault', 'offline', 'unknown'];
export const HEALTH_STATES = ['live', 'disconnected', 'needs-setup'];
export const QUALITIES = ['good', 'uncertain', 'bad'];

// One normalised reading. Throws on a malformed one, so a connector bug can't put rubbish in the outbox.
export function reading({ assetId, t, signal, value, unit = null, quality = 'good', raw }) {
  if (!assetId || typeof assetId !== 'string') throw new Error('reading: assetId must be a non-empty string');
  if (!signal || typeof signal !== 'string') throw new Error('reading: signal must be a non-empty string');
  if (!Number.isFinite(t)) throw new Error(`reading: bad time for ${assetId}/${signal}`);
  if (!QUALITIES.includes(quality)) throw new Error(`reading: quality must be one of ${QUALITIES.join(', ')}`);
  const r = { assetId, t: Math.round(t), signal, value: value === undefined ? null : value, unit: unit ?? null, quality };
  if (raw !== undefined) r.raw = raw;
  return r;
}

// A per-connector mapping from the machine's own value to a common state: { map: { "<raw>": "running", ... },
// default: "unknown" }. Keys are compared as strings, so 1, "1" and true/"true" each match their key.
export function stateTable(t, where = 'state map') {
  if (!t || typeof t !== 'object' || !t.map || typeof t.map !== 'object') throw new Error(`${where}: needs a "map" object`);
  const map = {};
  for (const [k, v] of Object.entries(t.map)) {
    if (!STATES.includes(v)) throw new Error(`${where}: "${v}" is not a state (use ${STATES.join(', ')})`);
    map[k] = v;
  }
  const dflt = t.default ?? 'unknown';
  if (!STATES.includes(dflt)) throw new Error(`${where}: default "${dflt}" is not a state`);
  return { map, default: dflt };
}

export function mapState(table, raw) {
  const key = raw && typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
  return { state: Object.hasOwn(table.map, key) ? table.map[key] : table.default, raw };
}

// Error counts and the time of the last reading. Messages are kept short and never include config values.
export class HealthTracker {
  constructor({ staleAfterS = 120 } = {}) {
    this.staleAfterS = staleAfterS;
    this.state = 'disconnected';
    this.lastDataAt = null;
    this.connectedAt = null;
    this.errors = {};
    this.lastError = null;
    this.reconnects = 0;
  }
  live(now = Date.now()) { if (this.state !== 'live') this.connectedAt = now; this.state = 'live'; this.problem = null; }
  disconnected() { if (this.state === 'live') this.reconnects++; if (this.state !== 'needs-setup') this.state = 'disconnected'; }
  needsSetup(why) { this.state = 'needs-setup'; this.problem = String(why).slice(0, 200); }
  data(t = Date.now()) { this.lastDataAt = Math.max(this.lastDataAt ?? 0, t); }
  error(kind, e) {
    this.errors[kind] = (this.errors[kind] ?? 0) + 1;
    this.lastError = { kind, message: String(e?.message ?? e).slice(0, 200), at: Date.now() };
  }
  snapshot(now = Date.now()) {
    const age = this.lastDataAt == null ? null : Math.max(0, Math.round((now - this.lastDataAt) / 1000));
    return {
      state: this.state,
      lastDataAt: this.lastDataAt == null ? null : new Date(this.lastDataAt).toISOString(),
      ageSeconds: age,
      // Connected but quiet for too long: the machine may be off, or the configured signals never change.
      stale: this.state === 'live' && now - (this.lastDataAt ?? this.connectedAt ?? now) > this.staleAfterS * 1000,
      staleAfterSeconds: this.staleAfterS,
      errors: { ...this.errors },
      errorCount: Object.values(this.errors).reduce((a, b) => a + b, 0),
      lastError: this.lastError ? { ...this.lastError, at: new Date(this.lastError.at).toISOString() } : null,
      reconnects: this.reconnects,
      ...(this.state === 'needs-setup' && this.problem ? { problem: this.problem } : {}),
    };
  }
}

// Shared plumbing for connectors: listeners, health and reading checks. Subclasses implement connect() and close().
export class Connector {
  constructor({ kind, id, staleAfterS, selfBuffered = false }) {
    if (!id || !/^[A-Za-z0-9._-]{1,40}$/.test(id)) throw new Error(`connector id "${id}": letters, digits, . _ - only, up to 40`);
    this.kind = kind;
    this.id = id;
    this.selfBuffered = selfBuffered;
    this.tracker = new HealthTracker({ staleAfterS });
    this.listeners = new Set();
  }
  onData(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  emit(r) {
    const x = reading(r);
    this.tracker.data(Date.now());
    for (const cb of this.listeners) {
      try { cb(x); } catch (e) { this.tracker.error('listener', e); }
    }
    return x;
  }
  health(now = Date.now()) { return { id: this.id, kind: this.kind, ...this.tracker.snapshot(now) }; }
  async connect() { throw new Error(`${this.kind}: connect() not implemented`); }
  async close() {}
}

// The summary the gateway reports: one row per connector, and how many are live, quiet or need attention.
export function connectorHealth(connectors, now = Date.now()) {
  const rows = connectors.map(c => c.health(now));
  return {
    at: new Date(now).toISOString(),
    live: rows.filter(r => r.state === 'live' && !r.stale).length,
    stale: rows.filter(r => r.stale).length,
    disconnected: rows.filter(r => r.state === 'disconnected').length,
    needsSetup: rows.filter(r => r.state === 'needs-setup').length,
    ok: rows.length > 0 && rows.every(r => r.state === 'live' && !r.stale),
    connectors: rows,
  };
}

// Read-only guard: a narrow view of a client object with only the named methods, bound. Anything else (a value write,
// a method call, a publish) simply isn't there to reach.
export function readOnlyView(target, allowed) {
  const view = {};
  for (const name of allowed) {
    if (typeof target[name] !== 'function') throw new Error(`read-only view: ${name} is not available`);
    view[name] = target[name].bind(target);
  }
  return Object.freeze(view);
}

// Finds forbidden client calls in a module's source: obj.name, obj['name'] or name(. Used by the connectors' tests to
// prove the read-only modules contain no path that changes a machine.
export function forbiddenCalls(source, names) {
  const hits = [];
  const lines = source.split('\n');
  for (const n of names) {
    const re = new RegExp(`(\\.\\s*${n}\\b|\\[\\s*['"\`]${n}['"\`]\\s*\\]|\\b${n}\\s*\\()`);
    lines.forEach((l, i) => { if (re.test(l)) hits.push(`${n} on line ${i + 1}: ${l.trim()}`); });
  }
  return hits;
}

// Gets a value out of a parsed payload by a dotted path: "spindle.speed", "axes.0.temp".
export function pick(obj, p) {
  if (p == null || p === '' || p === '.') return obj;
  return String(p).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

// Turns a timestamp in a payload (ms or s since 1970, or an ISO string) into ms; null when there isn't a usable one.
export function toMs(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v < 1e11 ? v * 1000 : v;
  if (v instanceof Date) return v.getTime();
  if (/^\s*\d+(\.\d+)?\s*$/.test(v)) return toMs(+v);
  const n = Date.parse(v);
  return Number.isFinite(n) ? n : null;
}
