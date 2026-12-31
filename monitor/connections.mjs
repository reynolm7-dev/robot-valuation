// Halberd Connect: one list of what a site reads from and sends to, with each connection's state, the assets behind
// it, when data last came, what Halberd may do with it, and data-quality checks for each asset. Plus the equipment list
// import (a factory's machines from a spreadsheet) with whether Halberd has a connector for each one.
// Pure functions, no I/O and no Node imports: the app runs this file in the browser (tools/build-site.mjs copies it).
// docs/platform/15-agent-first-redesign.md, sections 4.6 and 4.7.
//
// States:
//   Live          data arriving now (the last reading is within LIVE_HOURS of now), or an outbound hook that is set up
//   Simulated     demo data made in the browser; every connection on a demo site is Simulated or not set up
//   Disconnected  was live, nothing for longer than LIVE_HOURS
//   Delayed       with the one freshness rule (freshness.mjs): readings late by the hours the site planned to run
//   Site closed   with that rule: nothing is expected now
//   Needs setup   a connector Halberd has, not finished for this site
//   Planned       a connector Halberd does not have yet (OPC UA, MQTT) until a gateway reports it
//
// Gateway reports (optional, from a gateway that runs the OPC UA or MQTT connectors): data.gateway or
// data.settings.gateway as { connectors: [{ kind: 'opcua' | 'mqtt', lastAt: seconds or ISO time, assets: [names] }] }.
// Until a connector appears there, its row stays Planned.

export const STATES = ['Live', 'Simulated', 'Delayed', 'Disconnected', 'Site closed', 'Not known', 'Needs setup', 'Planned'];
export const ABILITIES = ['Read', 'Record', 'Tell people'];
export const KIND_LABEL = {
  'ur-rtde': 'Universal Robots arms (RTDE and Dashboard Server)',
  'machine-feed': 'Machine summaries',
  opcua: 'OPC UA',
  mqtt: 'MQTT',
  csv: 'CSV import',
  'webhook-workorders': 'Work orders webhook',
  'webhook-chat': 'Teams, Slack or Google Chat webhook',
};
// Thresholds for the data-quality checks, in hours.
export const QUALITY = { liveHours: 2, staleHours: 3, windowHours: 24, rangeDays: 7 };
export const CHECKS = {
  missing: 'Missing',
  stale: 'Stale',
  range: 'Out of range',
  duplicate: 'Duplicate identity',
};

const HOUR = 3600;
const tsOf = v => v == null ? null : typeof v === 'number' ? v : (t => Number.isNaN(t) ? null : t / 1000)(Date.parse(v));
const bad = v => typeof v === 'number' && !Number.isFinite(v);
const outside = (v, lo, hi) => typeof v === 'number' && (bad(v) || v < lo || v > hi);

// Each asset with its readings, from the three feeds a site's data can hold: UR arms (data.hours), machines
// (data.machines) and the fleet feed of humanoids and mobile robots (data.fleet, simulated in the demos only).
function assetsOf(data) {
  const S = data.settings || {}, out = [];
  const arms = new Map();
  for (const h of data.hours || []) {
    const id = h.robot?.serial; if (!id) continue;
    if (!arms.has(id)) arms.set(id, { id, feed: 'arm', name: S.robots?.[id]?.name || h.robot?.name || [h.robot?.model, id].filter(Boolean).join(' '), model: h.robot?.model || null, recs: [], hours: [] });
    arms.get(id).hours.push(h);
    arms.get(id).recs.push({ t: tsOf(h.periodFrom), end: tsOf(h.periodTo) ?? tsOf(h.periodFrom) + HOUR, problems: armProblems(h.summary) });
  }
  out.push(...arms.values());
  const machines = new Map();
  for (const h of data.machines || []) {
    const id = h.machine?.id; if (!id) continue;
    if (!machines.has(id)) machines.set(id, { id, feed: 'machine', name: h.machine.name || id, model: h.machine.model || null, kind: h.machine.kind || null, recs: [], hours: [] });
    machines.get(id).hours.push(h);
    machines.get(id).recs.push({ t: tsOf(h.periodFrom), end: tsOf(h.periodTo) ?? tsOf(h.periodFrom) + HOUR, problems: machineProblems(h.summary) });
  }
  out.push(...machines.values());
  for (const R of data.fleet?.robots || []) {
    out.push({ id: R.id, feed: 'fleet', name: R.name || R.id, model: [R.maker, R.model].filter(Boolean).join(' ') || null, kind: R.kind,
      recs: (data.fleet.hours || []).filter(h => h.id === R.id).map(h => ({ t: h.from, end: h.from + HOUR, problems: fleetProblems(h) })) });
  }
  for (const a of out) a.recs.sort((x, y) => x.t - y.t);
  return out;
}

// Readings that can't be right: minutes outside an hour, shares outside 0 to 1, negative counts or energy, joint
// temperatures no robot runs at, a battery outside 0 to 100 %.
function armProblems(q) {
  if (!q) return [];
  const p = [];
  if (outside(q.poweredMinutes, 0, 61)) p.push(`powered for ${q.poweredMinutes} minutes in an hour`);
  if (outside(q.productiveShare, 0, 1)) p.push(`running share of ${q.productiveShare}`);
  if (outside(q.energyWh, 0, 1e5)) p.push(`energy of ${q.energyWh} Wh`);
  const temps = (q.maxTemperature || []).filter(v => outside(v, -20, 120));
  if (temps.length) p.push(`joint temperature of ${temps[0]} °C`);
  return p;
}
function machineProblems(q) {
  if (!q) return [];
  const p = [], st = q.states || {}, vals = Object.values(st);
  if (vals.some(v => outside(v, 0, 61))) p.push('a state lasting under 0 or over 60 minutes');
  else if (vals.reduce((n, v) => n + (+v || 0), 0) > 61) p.push(`${Math.round(vals.reduce((n, v) => n + (+v || 0), 0))} minutes of states in one hour`);
  if (outside(q.cycles, 0, 1e6)) p.push(`${q.cycles} cycles`);
  return p;
}
function fleetProblems(h) {
  const p = [], mins = ['work', 'idle', 'charge', 'fault', 'maint'].map(k => h[k]).filter(v => typeof v === 'number');
  if (mins.some(v => outside(v, 0, 61))) p.push('a state lasting under 0 or over 60 minutes');
  else if (mins.reduce((n, v) => n + v, 0) > 61) p.push(`${Math.round(mins.reduce((n, v) => n + v, 0))} minutes of states in one hour`);
  const bat = (h.bat || []).filter(v => outside(v, 0, 100));
  if (bat.length) p.push(`battery at ${bat[0]} %`);
  if (outside(h.done, 0, 1e6) || outside(h.failed, 0, 1e6)) p.push('a negative task count');
  return p;
}

// Data-quality checks for each asset against `ref` (seconds): missing, stale, out of range, duplicate identity.
// Returns [{ id, name, feed, last, issues: [{ check, text }] }] for every asset, issues empty when it is clean.
export function dataQuality(assets, ref, q = QUALITY) {
  const nameCount = new Map(), idCount = new Map();
  for (const a of assets) {
    const n = String(a.name || '').trim().toLowerCase(); nameCount.set(n, (nameCount.get(n) || 0) + 1);
    idCount.set(a.id, (idCount.get(a.id) || 0) + 1);
  }
  return assets.map(a => {
    const issues = [], last = a.recs.length ? Math.max(...a.recs.map(r => r.end ?? r.t + HOUR)) : null;
    const inWindow = a.recs.filter(r => r.end > ref - q.windowHours * HOUR && r.t <= ref);
    if (a.fresh) { if (a.fresh.old) issues.push({ check: a.fresh.state === 'delayed' ? 'stale' : 'missing', text: a.fresh.text }); }
    else if (!inWindow.length) issues.push({ check: 'missing', text: last == null ? 'No readings at all yet' : `No readings in the last ${q.windowHours} hours` });
    else if (ref - last > q.staleHours * HOUR) issues.push({ check: 'stale', text: `Last reading ${Math.round((ref - last) / HOUR)} hours ago` });
    const recent = a.recs.filter(r => r.t > ref - q.rangeDays * 24 * HOUR && r.t <= ref && r.problems.length);
    if (recent.length) issues.push({ check: 'range', text: `${recent.length} ${recent.length === 1 ? 'hour' : 'hours'} with impossible values in the last ${q.rangeDays} days, such as ${recent[0].problems[0]}` });
    if (idCount.get(a.id) > 1) issues.push({ check: 'duplicate', text: `The id ${a.id} is reported by more than one feed` });
    if (nameCount.get(String(a.name || '').trim().toLowerCase()) > 1) issues.push({ check: 'duplicate', text: `Another asset has the same name, ${a.name}` });
    const seen = new Set(), twice = new Set();
    for (const r of a.recs) { if (seen.has(r.t)) twice.add(r.t); seen.add(r.t); }
    if (twice.size) issues.push({ check: 'duplicate', text: `${twice.size} ${twice.size === 1 ? 'hour has' : 'hours have'} two readings` });
    return { id: a.id, name: a.name, feed: a.feed, last: a.fresh ? a.fresh.last : last, issues, ...(a.fresh && { fresh: a.fresh }) };
  });
}

const stateOfFeed = (demo, last, ref, q) => demo ? 'Simulated' : last == null ? 'Needs setup' : ref - last <= q.liveHours * HOUR ? 'Live' : 'Disconnected';
const FEED = { live: 'Live', delayed: 'Delayed', disconnected: 'Disconnected', closed: 'Site closed', unknown: 'Not known' };
const lastOf = list => { const v = list.map(x => x.last).filter(x => x != null); return v.length ? Math.max(...v) : null; };

// The site's connections. data: the site data the app loads ({ demo, settings, hours, machines, fleet, partsCsv }).
// now: seconds. equipment: rows kept from the equipment list import (parseEquipmentCsv), to show which planned
// connectors the factory's own machines are waiting for.
// fresh: { hours(files), at(seconds), site(assets) } from the one freshness rule, where the page uses it. A demo keeps its own words.
export function connections({ data, now = Date.now() / 1000, equipment = [], q = QUALITY, fresh = null }) {
  const S = data.settings || {}, demo = !!data.demo, assets = assetsOf(data), rule = demo ? null : fresh;
  if (rule) for (const a of assets) a.fresh = a.hours ? rule.hours(a.hours) : rule.at(Math.max(0, ...a.recs.map(r => r.end)));
  const feedState = list => rule && list.length ? (f => ({ state: f.last == null && !list.length ? 'Needs setup' : FEED[f.state], fresh: f }))(rule.site(list)) : { state: stateOfFeed(demo, lastOf(list), ref, q) };
  // A demo's data is made up to its last full hour, so freshness is judged against the end of its data.
  const dataEnd = Math.max(0, ...assets.flatMap(a => a.recs.map(r => r.end ?? r.t + HOUR)));
  const ref = demo && dataEnd ? dataEnd : now;
  // The demo leaves out hours when a cell is off between shifts, so a few quiet hours there are not stale data;
  // a demo asset is only flagged when it has nothing in the whole window. The demo's arms also stop for the weekend while
  // its machines run on, so a demo's window is three days.
  const quality = dataQuality(assets, ref, demo ? { ...q, windowHours: Math.max(q.windowHours, 72), staleHours: Math.max(q.windowHours, 72) } : q), byId = new Map(quality.map(x => [`${x.feed}:${x.id}`, x]));
  const qOf = feed => quality.filter(x => x.feed === feed);
  const gw = (data.gateway || S.gateway)?.connectors || [];
  const eq = (equipment || []).filter(r => !r.errors?.length);
  const out = [];

  const arms = qOf('arm'), urListed = eq.filter(r => r.support?.level === 'supported');
  out.push({ id: 'ur-rtde', kind: 'ur-rtde', name: KIND_LABEL['ur-rtde'], ...feedState(arms),
    assets: arms.length ? arms.map(a => a.name) : urListed.map(r => r.name), assetsFrom: arms.length ? 'data' : urListed.length ? 'equipment list' : null,
    last: lastOf(arms), may: ['Read'], gives: 'States, cycles, stops, joint data, energy', quality: arms });

  const others = [...qOf('machine'), ...qOf('fleet')];
  if (others.length) out.push({ id: 'machine-feed', kind: 'machine-feed',
    name: demo ? `${qOf('fleet').length ? (qOf('machine').length ? 'Machines, mobile robots and humanoids' : 'Mobile robots and humanoids') : 'Machines'} (demo only)` : KIND_LABEL['machine-feed'],
    ...feedState(others), assets: others.map(a => a.name), assetsFrom: 'data', last: lastOf(others), may: ['Read'],
    gives: 'States, cycles and alarms', quality: others,
    note: demo ? 'Generated in the browser for the demo. Halberd has no connector for these yet: it reads Universal Robots arms only today.' : null });

  for (const kind of ['opcua', 'mqtt']) {
    const rep = gw.find(c => c?.kind === kind), listed = eq.filter(r => r.support?.protocol === kind);
    const last = rep ? tsOf(rep.lastAt) : null;
    out.push({ id: kind, kind, name: KIND_LABEL[kind],
      state: !rep ? 'Planned' : demo ? 'Simulated' : last == null ? 'Needs setup' : rule ? FEED[rule.at(last).state] : ref - last <= q.liveHours * HOUR ? 'Live' : 'Disconnected',
      ...(rule && last != null && { fresh: rule.at(last) }),
      assets: rep?.assets?.length ? rep.assets.map(String) : listed.map(r => r.name), assetsFrom: rep?.assets?.length ? 'gateway' : listed.length ? 'equipment list' : null,
      last, may: ['Read'], gives: 'States, cycles and alarms from PLCs and machine controllers', quality: [],
      note: rep ? null : 'Not available yet. Shown so your equipment list is complete.' });
  }

  const sample = demo && data.partsCsv && data.qualityCsv;
  out.push({ id: 'csv', kind: 'csv', name: KIND_LABEL.csv, state: sample ? 'Simulated' : 'Needs setup', assets: [], assetsFrom: null, last: null,
    may: ['Read'], gives: 'Parts, quality and jobs from a spreadsheet', quality: [], note: sample ? 'Sample parts and inspection files made for the demo.' : null });

  const hooks = S.hooks || {};
  out.push({ id: 'webhook-workorders', kind: 'webhook-workorders', name: KIND_LABEL['webhook-workorders'], state: !demo && hooks.workorder ? 'Live' : 'Needs setup',
    assets: [], assetsFrom: null, last: null, may: ['Tell people'], gives: 'Sends approved tasks to the maintenance system', quality: [],
    note: demo ? 'Not available in the demo.' : null });
  out.push({ id: 'webhook-chat', kind: 'webhook-chat', name: KIND_LABEL['webhook-chat'], state: !demo && hooks.chat ? 'Live' : 'Needs setup',
    assets: [], assetsFrom: null, last: null, may: ['Tell people'], gives: 'Posts alerts and reports to a channel', quality: [],
    note: demo ? 'Not available in the demo.' : null });

  const problems = quality.filter(x => x.issues.length);
  return { list: out, quality, problems, ref, demo, byId };
}

// The filters on the Connections page: All, Live, Needs attention (disconnected, or an asset with a data-quality problem),
// Not set up (built, and nobody has turned it on: a choice, not a fault) and Planned.
export function filterConnections(list, filter) {
  if (filter === 'live') return list.filter(c => c.state === 'Live');
  if (filter === 'attention') return list.filter(c => ['Disconnected', 'Delayed', 'Not known'].includes(c.state) || c.quality.some(x => x.issues.length));
  if (filter === 'setup') return list.filter(c => c.state === 'Needs setup');
  if (filter === 'planned') return list.filter(c => c.state === 'Planned');
  return list;
}

// ---- Equipment list import ------------------------------------------------------------------------------------------
// A factory's machines from a spreadsheet saved as CSV, comma or semicolon separated, with a header row. Columns, in any
// order and case: name (required), kind, maker, model, line, area, protocol (or interface, connection).
export const EQUIPMENT_COLUMNS = ['name', 'kind', 'maker', 'model', 'line', 'area', 'protocol'];
const COLUMN_ALIASES = { name: ['name', 'machine', 'asset', 'equipment'], kind: ['kind', 'type', 'category'], maker: ['maker', 'manufacturer', 'brand', 'make', 'vendor'],
  model: ['model'], line: ['line', 'production line'], area: ['area', 'cell', 'zone', 'location'],
  protocol: ['protocol', 'interface', 'protocol/interface', 'protocol / interface', 'connection', 'comms'] };
export const MAX_EQUIPMENT = 500;
const MAX_FIELD = 120;

function splitCsv(text, sep) {
  const rows = []; let row = [], field = '', quoted = false, line = 1, start = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else { if (c === '\n') line++; field += c; }
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(x => x.trim() !== '')) rows.push({ line: start, cells: row });
      row = []; line++; start = line;
    } else field += c;
  }
  row.push(field);
  if (row.some(x => x.trim() !== '')) rows.push({ line: start, cells: row });
  return { rows, open: quoted };
}

// Whether Halberd can read a machine today: a Universal Robots arm via RTDE is supported; OPC UA or MQTT is planned;
// anything else is not yet supported, though its hourly figures can come in by CSV. Humanoids and mobile robots are
// never shown as supported.
export function equipmentSupport({ kind = '', maker = '', model = '', protocol = '' } = {}) {
  const k = kind.toLowerCase(), mk = maker.toLowerCase(), md = model.toLowerCase(), pr = protocol.toLowerCase();
  const fleetKind = /humanoid|mobile robot|\bamr\b|\bagv\b|autonomous mobile/.test(`${k} ${md}`);
  const ur = !fleetKind && (/universal robots?/.test(mk) || mk.trim() === 'ur' || /^ur\s?\d+e?\b/.test(md) || /\bur(3|5|10|16|20|30)e?\b/.test(md));
  if (ur) return { level: 'supported', protocol: 'ur-rtde', label: 'Supported', note: 'Universal Robots arm, read through RTDE and the Dashboard Server.' };
  if (/opc[\s_-]?ua/.test(pr)) return { level: 'planned', protocol: 'opcua', label: 'Planned', note: 'OPC UA connector is planned, not available yet.' };
  if (/mqtt/.test(pr)) return { level: 'planned', protocol: 'mqtt', label: 'Planned', note: 'MQTT connector is planned, not available yet.' };
  if (fleetKind) return { level: 'none', protocol: null, label: 'Not yet supported', note: 'Halberd does not monitor humanoids or mobile robots yet.' };
  return { level: 'none', protocol: null, label: 'Not yet supported', note: 'No connector yet. Hourly figures can come in by CSV.' };
}

// Parses and checks an equipment list. Returns { rows, errors, columns, ok, skipped }: each row has its line number,
// its fields, its errors (empty when it is fine) and its support; file-level errors stop the import.
export function parseEquipmentCsv(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  if (!src.trim()) return { rows: [], errors: ['The file is empty.'], columns: [], ok: 0, skipped: 0 };
  const firstLine = src.split(/\r?\n/, 1)[0];
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : (firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',');
  const { rows, open } = splitCsv(src, sep);
  const errors = [];
  if (open) errors.push('A quote mark is opened and never closed.');
  const [head, ...body] = rows;
  const heads = head.cells.map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const at = {};
  heads.forEach((h, i) => { for (const [k, names] of Object.entries(COLUMN_ALIASES)) if (names.includes(h) && at[k] == null) at[k] = i; });
  if (at.name == null) errors.push('There is no name column. The first row must name the columns, such as name, kind, maker, model, line, area, protocol.');
  if (!body.length) errors.push('There are no rows under the header.');
  if (body.length > MAX_EQUIPMENT) errors.push(`The list has ${body.length} rows; up to ${MAX_EQUIPMENT} can be imported at once.`);
  const columns = EQUIPMENT_COLUMNS.filter(k => at[k] != null);
  if (errors.length) return { rows: [], errors, columns, ok: 0, skipped: 0 };
  const names = new Map();
  const out = body.map(({ line, cells }) => {
    const get = k => at[k] == null ? '' : String(cells[at[k]] ?? '').trim();
    const r = { line, name: get('name'), kind: get('kind'), maker: get('maker'), model: get('model'), lineName: get('line'), area: get('area'), protocol: get('protocol'), errors: [] };
    if (cells.length > heads.length && cells.slice(heads.length).some(c => c.trim())) r.errors.push(`Has ${cells.length} values; the header has ${heads.length}`);
    if (!r.name) r.errors.push('Name is missing');
    const long = EQUIPMENT_COLUMNS.find(k => (k === 'line' ? r.lineName : r[k]).length > MAX_FIELD);
    if (long) r.errors.push(`The ${long} is longer than ${MAX_FIELD} characters`);
    if (/^[=+\-@]/.test(r.name)) r.errors.push('Name starts with a formula character');
    const key = r.name.toLowerCase();
    if (key) { if (names.has(key)) r.errors.push(`Same name as line ${names.get(key)}`); else names.set(key, line); }
    r.support = equipmentSupport(r);
    return r;
  });
  const ok = out.filter(r => !r.errors.length).length;
  return { rows: out, errors: [], columns, ok, skipped: out.length - ok };
}

// The counts the import preview leads with.
export function equipmentSummary(rows) {
  const good = rows.filter(r => !r.errors?.length);
  return { total: rows.length, ok: good.length, errors: rows.length - good.length,
    supported: good.filter(r => r.support?.level === 'supported').length,
    planned: good.filter(r => r.support?.level === 'planned').length,
    none: good.filter(r => r.support?.level === 'none').length };
}
