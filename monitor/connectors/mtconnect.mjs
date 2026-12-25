// The MTConnect connector: reads a CNC machine through its MTConnect agent, the open read-only HTTP and XML standard.
// Read-only: the standard's probe, current and sample requests, all GET, and nothing else exists here. Tested against a
// simulated agent (mtconnect-sim.mjs) only, never a real machine.
//
// Config (one entry in the gateway's "connectors" list; see example.config.json):
//   { "kind": "mtconnect", "id": "mill-1", "url": "http://<agent address>:5000", "device": "Mill-1",
//     "pollMs": 2000, "timeoutMs": 5000, "maxBytes": 2000000, "count": 500, "staleAfterS": 120 }
// "device" is optional: without it every device the agent serves is read, each named as the agent names it.
//
// Following the standard: /current gives every value and the next sequence number, then /sample?from=<next> gives what
// is new. A changed instanceId means the agent restarted and its sequences began again. A "from" older than the agent's
// buffer means readings were lost: they are counted, and reading starts again from /current.
import { Connector, stateTable, mapState, toMs } from './connector.mjs';

const EXECUTION = stateTable({ map: { ACTIVE: 'running', READY: 'idle', WAIT: 'idle', INTERRUPTED: 'stopped', FEED_HOLD: 'stopped', OPTIONAL_STOP: 'stopped',
  PROGRAM_STOPPED: 'stopped', PROGRAM_COMPLETED: 'idle', STOPPED: 'stopped' } }, 'MTConnect Execution');
// The data items read, by the element name an agent gives them. Anything else is left alone.
const SIGNALS = { PartCount: ['part_count', 'count'], SpindleSpeed: ['spindle_speed', 'rpm'], RotaryVelocity: ['spindle_speed', 'rpm'], Load: ['load', '%'],
  PathFeedrate: ['feedrate', 'mm/s'], Temperature: ['temperature', 'C'], Program: ['program', null], ControllerMode: ['mode', null], EmergencyStop: ['emergency_stop', null] };
const CONDITIONS = new Set(['Normal', 'Warning', 'Fault', 'Unavailable']);
const MAX_DEPTH = 40, MAX_PAGES = 20;

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); return n <= 0x10ffff ? String.fromCodePoint(n) : all; }
  return ENTITY[e] ?? all;
});
const local = n => n.slice(n.indexOf(':') + 1);

// A small XML reader for what an agent sends: elements, attributes and text. No DTD and no entities of its own, so a
// document can't expand into something larger. Throws on anything not well formed.
export function parseXml(src) {
  const bad = why => { throw new Error(`bad XML: ${why}`); };
  if (/<!(DOCTYPE|ENTITY)/i.test(src)) bad('a DTD is not allowed');
  const token = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([^\s<>/]+)\s*>|<([^\s<>/!?]+)((?:\s+[^\s<>/=]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)|(<)/g;
  const stack = []; let root = null;
  for (let m; (m = token.exec(src));) {
    const [, cdata, close, open, attrs, empty, text, stray] = m, top = stack.at(-1);
    if (stray) bad('a tag that is not closed properly');
    if (cdata != null) { if (!top) bad('data outside the document'); top.text += cdata; }
    else if (text != null) { if (top) top.text += decode(text); else if (text.trim()) bad('text outside the document'); }
    else if (close) { if (!top || top.tag !== close) bad(`</${close}> closes nothing`); stack.pop(); top.text = top.text.trim(); }
    else if (open) {
      const node = { tag: open, name: local(open), attrs: {}, children: [], text: '' };
      for (const a of attrs.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[a[1]] = decode(a[2] ?? a[3]);
      if (top) top.children.push(node); else if (root) bad('two documents'); else root = node;
      if (!empty) { if (stack.push(node) > MAX_DEPTH) bad('nested too deeply'); }
    }
  }
  if (!root) bad('no document');
  if (stack.length) bad(`<${stack.at(-1).tag}> is never closed`);
  return root;
}

const find = (node, name) => node.children.find(c => c.name === name);
const each = (node, name, out = []) => { for (const c of node.children) { if (c.name === name) out.push(c); else each(c, name, out); } return out; };

// What an agent answered: { error: code } or { header, observations: [{ device, item, element, category, sequence, t, value, attrs }] }.
export function parseDocument(src) {
  const root = parseXml(src);
  if (root.name === 'MTConnectError') return { error: each(root, 'Error')[0]?.attrs.errorCode || 'UNKNOWN' };
  if (root.name !== 'MTConnectStreams') throw new Error(`not an MTConnect streams document (<${root.name}>)`);
  const h = find(root, 'Header')?.attrs || {};
  const header = { instanceId: h.instanceId, firstSequence: +h.firstSequence, lastSequence: +h.lastSequence, nextSequence: +h.nextSequence };
  if (!header.instanceId || !Number.isFinite(header.nextSequence)) throw new Error('not an MTConnect streams document: no instance or sequence');
  const observations = [];
  for (const d of each(root, 'DeviceStream')) for (const cs of each(d, 'ComponentStream')) for (const group of cs.children) {
    if (!['Samples', 'Events', 'Condition'].includes(group.name)) continue;
    for (const e of group.children) observations.push({ device: d.attrs.name || d.attrs.uuid, item: e.attrs.dataItemId, element: e.name, category: group.name,
      sequence: +e.attrs.sequence, t: toMs(e.attrs.timestamp), value: e.text, attrs: e.attrs });
  }
  observations.sort((a, b) => a.sequence - b.sequence);
  return { header, observations };
}

export function checkMtConnectConfig(cfg) {
  const problems = [];
  let u = null;
  try { u = new URL(cfg.url); } catch { /* said below */ }
  if (!u || !/^https?:$/.test(u.protocol)) problems.push('"url" must be an http:// or https:// address of an MTConnect agent');
  else if (u.username || u.password) problems.push('"url" must not hold a user name or password');
  if (cfg.device != null && !/^[A-Za-z0-9_. -]{1,80}$/.test(cfg.device) || cfg.device === '.' || cfg.device === '..') problems.push('"device" is the device name the agent gives: letters, digits, spaces, . _ -');
  // A rate or a limit that is not a sensible number is refused, not guessed at: a poll every 0 ms would hammer the agent.
  for (const [key, min, max, unit] of [['pollMs', 1000, 3_600_000, ' milliseconds'], ['timeoutMs', 100, 60_000, ' milliseconds'], ['count', 1, 10_000, ''], ['maxBytes', 1000, 50_000_000, ' bytes']]) {
    const v = cfg[key];
    if (v !== undefined && !(Number.isInteger(v) && v >= min && v <= max)) problems.push(`"${key}" must be a whole number from ${min} to ${max}${unit}`);
  }
  return problems;
}

export class MtConnectConnector extends Connector {
  constructor(cfg, { log = console.log } = {}) {
    super({ kind: 'mtconnect', id: cfg.id ?? 'mtconnect', staleAfterS: cfg.staleAfterS ?? 120 });
    this.cfg = { pollMs: 2000, timeoutMs: 5000, maxBytes: 2_000_000, count: 500, ...cfg };
    Object.assign(this, { log, instance: null, next: null, restarts: 0, lost: 0, closed: false });
    this.problems = checkMtConnectConfig(this.cfg);
    if (this.problems.length) this.tracker.needsSetup(this.problems.join('; '));
  }

  health(now) { return { ...super.health(now), restarts: this.restarts, lost: this.lost }; }

  // The one way out: a GET of one of the standard's three requests, with a time limit, a size limit and no redirects.
  async get(request, query = '') {
    const base = this.cfg.url.replace(/\/+$/, ''), device = this.cfg.device ? `/${encodeURIComponent(this.cfg.device)}` : '';
    const res = await fetch(`${base}${device}/${request}${query}`, { method: 'GET', redirect: 'error', headers: { Accept: 'application/xml' }, signal: AbortSignal.timeout(this.cfg.timeoutMs) });
    const parts = [];
    let size = 0;
    for await (const chunk of res.body ?? []) {
      size += chunk.length;
      if (size > this.cfg.maxBytes) throw new Error(`the answer is larger than ${this.cfg.maxBytes} bytes`);
      parts.push(chunk);
    }
    const text = Buffer.concat(parts).toString('utf8');
    // An agent sends its errors as XML with an error status; anything else with one is not an agent's answer.
    if (!res.ok && !text.includes('MTConnectError')) throw new Error(`HTTP ${res.status}`);
    return parseDocument(text);
  }

  async current() {
    const d = await this.get('current');
    if (d.error) throw new Error(`the agent answered ${d.error}`);
    this.instance = d.header.instanceId;
    this.next = d.header.nextSequence;
    this.tracker.live();
    this.take(d.observations);
    return d;
  }

  // Everything new since the last time.
  async read() {
    if (this.next == null) return void await this.current();
    for (let page = 0; page < MAX_PAGES; page++) {
      const d = await this.get('sample', `?from=${this.next}&count=${this.cfg.count}`);
      if (d.error === 'OUT_OF_RANGE') {
        // Either the agent restarted or readings have left its buffer.
        const was = { instance: this.instance, next: this.next }, now = await this.current();
        if (now.header.instanceId !== was.instance) this.restarted();
        else this.lose(now.header.firstSequence - was.next);
        return;
      }
      if (d.error) throw new Error(`the agent answered ${d.error}`);
      if (d.header.instanceId !== this.instance) { this.restarted(); return void await this.current(); }
      if (d.header.firstSequence > this.next) this.lose(d.header.firstSequence - this.next);
      this.tracker.live();
      this.take(d.observations);
      this.next = d.header.nextSequence;
      if (!d.observations.length || this.next > d.header.lastSequence) return;
    }
  }

  restarted() { this.restarts++; this.log(`${this.id}: the MTConnect agent restarted; reading afresh`); }
  lose(n) { if (n > 0) { this.lost += n; this.log(`${this.id}: ${n} readings left the agent's buffer before they were read`); } }

  take(observations) {
    for (const o of observations) {
      const assetId = this.cfg.assetId || o.device;
      if (!assetId || o.t == null) continue;
      const gone = o.value === 'UNAVAILABLE', put = (signal, value, unit = null, raw) => this.emit({ assetId, t: o.t, signal, value: gone ? null : value, unit, quality: gone ? 'bad' : 'good', ...(raw !== undefined && { raw }) });
      if (o.category === 'Condition') {
        if (!CONDITIONS.has(o.element) || !o.item) continue;
        this.emit({ assetId, t: o.t, signal: `condition:${o.item}`, value: o.element === 'Unavailable' ? null : o.element.toLowerCase(), quality: o.element === 'Unavailable' ? 'bad' : 'good',
          raw: { code: o.attrs.nativeCode || null, text: o.value.slice(0, 200) || null } });
      } else if (o.element === 'Execution') put('state', gone ? null : mapState(EXECUTION, o.value).state, null, o.value);
      else if (o.element === 'Availability') { if (gone) this.emit({ assetId, t: o.t, signal: 'state', value: 'offline', quality: 'good', raw: o.value }); }
      else if (SIGNALS[o.element]) {
        const [signal, unit] = SIGNALS[o.element], number = unit && !gone ? Number(o.value) : o.value;
        put(signal, Number.isNaN(number) || number === '' ? null : typeof number === 'string' ? number.slice(0, 200) : number, unit);
      }
    }
  }

  // One round: never throws, so a machine that is down is counted and tried again.
  async poll() {
    if (this.problems.length) return;
    try { await this.read(); }
    catch (e) {
      this.tracker.error('read', e?.cause?.message ? `${e.message}: ${e.cause.message}` : e);
      this.tracker.disconnected();
    }
  }

  async connect() {
    if (this.problems.length) return;
    this.closed = false;
    await this.poll();
    const again = () => { if (!this.closed) this.timer = setTimeout(async () => { this.running = this.poll(); await this.running; again(); }, this.cfg.pollMs); };
    again();
  }

  async close() {
    this.closed = true;
    clearTimeout(this.timer);
    await this.running;
    this.tracker.disconnected();
  }
}
