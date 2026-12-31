// app engine
// Readers: the small programs in the factory that read the machines and upload hourly summaries. Here, what arrived from
// them: for each robot the hours its planned time expects against the files that came, the gaps with their times, and what
// each reader reported about itself. Pure functions, no I/O. A missing hour is a missing reading and nothing more: it
// never says the robot was off.
import { shiftsFor, plannedAt } from './shifts.mjs';
import { SAFETY_MODE } from './rules.mjs';

const H = 3600, DAY = 86400;
// Silence is over three days without a reading in which planned time was missed, so a long weekend is not one. After a
// week, in which any weekly pattern comes round, it is silence whatever the plan says.
const SILENT_S = 72 * H, SURELY_S = 7 * DAY;
// A file holds readings when it has a summary. One without says the reader ran and read nothing.
const read = hours => hours.filter(f => f.summary);
const hourOf = f => Math.floor(Date.parse(f.periodFrom) / 1000 / H) * H;
const endOf = f => Math.floor(Date.parse(f.periodTo || f.periodFrom) / 1000);

// robots: [{ serial, name, hours: summary files }]. cfg: siteSettings(). now: the moment to judge at, in seconds.
// grace: hours just finished that are not yet expected, as a file is sent after its hour ends.
// fresh: says how fresh a robot's files are by the one rule (freshness.mjs); then that decides who is silent.
export function received({ robots, cfg, now, days = 7, grace = 1, fresh = null }) {
  const to = (Math.floor(now / H) - grace) * H, total = { expected: 0, arrived: 0, empty: 0, missing: 0 };
  const rows = robots.map(r => {
    const files = new Map();
    for (const f of r.hours) { const t = hourOf(f); if (!files.get(t)?.summary) files.set(t, f); }
    // Only what had arrived by now (with a little room for a factory clock that runs ahead).
    const upTo = list => list.map(endOf).filter(t => t <= now + 300).reduce((a, t) => a == null || t > a ? t : a, null);
    const first = files.size ? Math.min(...files.keys()) : null, lastAt = upTo(read(r.hours)), lastFile = upTo(r.hours);
    const emptyAt = lastFile != null && (lastAt == null || lastFile > lastAt) ? lastFile : null;
    // With no shifts set, the usual hours are learned from hours that were read: an hour with no reading teaches nothing.
    const own = shiftsFor(read(r.hours), cfg);
    const missed = () => { for (let t = Math.ceil(lastAt / H) * H; t < to; t += H) if (plannedAt(t, own)) return true; return false; };
    const f = fresh?.(r.hours), silent = f ? f.state === 'disconnected' || f.state === 'unknown' : lastAt == null || to - lastAt > SILENT_S && (to - lastAt > SURELY_S || missed());
    const from = first == null ? to : Math.max(to - days * DAY, first);
    const n = { expected: 0, arrived: 0, empty: 0, missing: 0 }, gaps = [];
    let open = null;
    for (let t = from; t < to; t += H) {
      const got = files.get(t), planned = plannedAt(t, own);
      // A file with readings ends a gap, planned or not: the reader was plainly there.
      if (got?.summary) open = null;
      if (!planned) continue;
      n.expected++;
      if (got?.summary) { n.arrived++; continue; }
      const kind = got ? 'empty' : 'none';
      n[got ? 'empty' : 'missing']++;
      if (open?.kind === kind) { open.to = t + H; open.hours++; }
      else gaps.push(open = { from: t, to: t + H, hours: 1, kind });
    }
    for (const k of Object.keys(total)) total[k] += n[k];
    return { serial: r.serial, name: r.name, ...n, share: n.expected ? n.arrived / n.expected : null, gaps, lastAt, emptyAt, silent, ...(f && { fresh: f }), since: first != null && first > to - days * DAY ? first : null };   // since: connected within the days asked for
  });
  return { to, days, robots: rows, total: { ...total, share: total.expected ? total.arrived / total.expected : null } };
}

// The demo's readings all arrive. To show what a gap looks like, four planned hours of a day ago are taken out of a copy.
export function exampleGap(hours, cfg, end) {
  const own = shiftsFor(read(hours), cfg);
  const gone = new Set(hours.map(hourOf).filter(t => t < end - DAY && plannedAt(t, own)).sort((a, b) => a - b).slice(-4));
  return hours.filter(f => !gone.has(hourOf(f)));
}

// What a timed message about the day before would say. A robot with nothing to judge by is named, never passed as fine.
export function sayDay({ robots, cfg, now }) {
  const rows = received({ robots, cfg, now, days: 1, grace: 0 }).robots, known = rows.filter(x => !x.silent), quiet = rows.filter(x => x.silent);
  const n = known.reduce((a, x) => a + x.missing + x.empty, 0);
  const said = [n && `${n} ${n === 1 ? 'hour' : 'hours'} without readings`, quiet.length && `no readings from ${quiet.map(x => x.name).join(', ')}`].filter(Boolean);
  return said.join(', and ') || (known.some(x => x.expected) ? 'every planned hour arrived' : 'no planned hour to check');
}

// What each robot's reader reported about itself over a period: its version, the files sent, how often it had to connect
// again, the minutes it could not reach the robot, the files still waiting at its last upload and the stops it counted in
// its hourly figures (not the stop recordings, of which only the newest few are loaded).
export function readerLog({ robots, from, to }) {
  return robots.map(r => {
    const files = r.hours.filter(f => hourOf(f) >= from && hourOf(f) < to).sort((a, b) => hourOf(a) - hourOf(b));
    // null where no file says: not known is not none.
    const sum = k => { const v = files.map(f => f.agent?.[k]).filter(x => x != null); return v.length ? Math.round(v.reduce((n, x) => n + +x, 0) * 10) / 10 : null; };
    const versions = [...new Set(files.map(f => f.agent?.version).filter(Boolean))];
    return { serial: r.serial, name: r.name, version: versions.at(-1) ?? null, versions, files: files.length, reconnects: sum('reconnects'),
      offlineMinutes: sum('offlineMinutes'), waiting: files.at(-1)?.agent?.pending ?? null, lastAt: files.length ? endOf(files.at(-1)) : null,
      stops: read(files).length ? read(files).reduce((n, f) => n + (f.summary.stops?.length || 0), 0) : null };
  });
}

// Halberd's own health, from the uploads alone.
export function health(robots) {
  const latest = robots.map(r => r.hours.reduce((a, f) => !a || endOf(f) > endOf(a) ? f : a, null)).filter(Boolean);
  return { lastUpload: latest.length ? Math.max(...latest.map(endOf)) : null, versions: [...new Set(latest.map(f => f.agent?.version).filter(Boolean))].sort() };
}

// Every stop and machine alarm with the controller's own number where the reader has it. A robot reader has the safety
// mode number read over RTDE, not the codes of the robot's error log; an MTConnect reader has the condition's native code.
export function stopCodes({ events = [], files = [], nameOf = s => s }) {
  const out = events.map(e => {
    const s = (e.samples || []).find(x => x.timestamp >= e.at - 1 && x.safety_mode != null && x.safety_mode !== 1);
    return { at: e.at, machine: false, name: nameOf(e.robot?.serial), what: e.kind || SAFETY_MODE[s?.safety_mode] || 'Stop', code: s ? `Safety mode ${s.safety_mode}` : null };
  });
  for (const f of files) for (const r of f.readings || []) if (r.signal?.startsWith('condition') && (r.value === 'fault' || r.value === 'warning'))
    out.push({ at: Math.floor(r.t / 1000), machine: true, name: r.assetId, what: r.raw?.text || (r.value === 'fault' ? 'Fault' : 'Warning'), code: r.raw?.code || null });
  return out.sort((a, b) => b.at - a.at);
}

// The newest reading of each signal from the gateway's readings files.
export function latestReadings(files) {
  const seen = new Map();
  for (const f of files) for (const r of f.readings || []) {
    const k = `${f.connector?.id}|${r.assetId}|${r.signal}`, t = Math.floor(r.t / 1000);
    if (seen.get(k)?.t > t) continue;
    seen.set(k, { connector: f.connector?.id, kind: f.connector?.kind, asset: r.assetId, signal: r.signal, value: r.value, unit: r.unit ?? null, quality: r.quality || 'good', t });
  }
  return [...seen.values()].sort((a, b) => a.asset.localeCompare(b.asset) || a.signal.localeCompare(b.signal));
}

export function connectorsSeen(files) {
  const out = new Map();
  for (const f of files) {
    const id = f.connector?.id; if (!id) continue;
    const x = out.get(id) || { id, kind: f.connector.kind, batches: 0, readings: 0, last: 0 };
    x.batches++; x.readings += f.count ?? f.readings?.length ?? 0; x.last = Math.max(x.last, Math.floor(Date.parse(f.to) / 1000) || 0);
    out.set(id, x);
  }
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id));
}

// Example readings files for a demo's machines, from the last hour of each: CNC machines as an MTConnect reader would
// send them, conveyors over MQTT, the rest over OPC UA. Simulated, and labelled so where shown.
const UNIT = { spindleLoad: '%', motorCurrent: 'A', wireMotorA: 'A', gasFlow: 'l/min', layerSeconds: 's' };
export function demoFiles(machines = []) {
  const by = new Map();
  for (const h of machines) (by.get(h.machine.id) || by.set(h.machine.id, []).get(h.machine.id)).push(h);
  return [...by.values()].map(list => {
    const last = list.reduce((a, h) => endOf(h) > endOf(a) ? h : a), m = last.machine, q = last.summary, t = endOf(last) * 1000;
    const kind = m.kind === 'cnc' ? 'mtconnect' : m.kind === 'conveyor' ? 'mqtt' : 'opcua';
    const read = (signal, value, extra = {}) => ({ assetId: m.name, t, signal, value, unit: UNIT[signal] ?? null, quality: 'good', ...extra });
    const state = (q.states?.running ?? 0) >= (q.states?.idle ?? 0) ? 'running' : 'idle';
    const alarm = list.flatMap(h => h.summary.alarms || []).filter(a => a.at * 1000 > t - 7 * DAY * 1000).sort((a, b) => a.at - b.at).at(-1);
    const readings = [read('state', state), ...Object.entries(q.signals || {}).map(([k, v]) => read(k, v)), read('part_count', q.cycles),
      ...(alarm ? [read('condition', 'warning', { t: Math.round(alarm.at * 1000), raw: { code: alarm.code, text: alarm.text } })] : [])];
    return { v: 1, connector: { id: `${kind}-${m.id}`, kind }, from: new Date(t - H * 1000).toISOString(), to: new Date(t).toISOString(), count: readings.length, readings };
  });
}

// Files Halberd could not use (supabase/monitor.sql keeps each with one of these reasons). What was wrong, and what to do.
const COPY = 'Ask Halberd for the current reader and copy it over this one';
export const WHY = {
  version: ['It is in a format Halberd does not know', COPY],
  shape: ['It is not laid out as a reader lays it out', COPY],
  kind: ['It is a kind of file Halberd does not take', COPY],
  name: ['Its file name has characters Halberd does not take', COPY],
  period: ['It does not say which hour it covers', 'Check the clock on the factory PC, then ask Halberd for the current reader'],
  figures: ['Its figures cannot be read', COPY],
  stop: ['It does not say when the stop was, or what it was', COPY],
  readings: ['A reading in it has no machine, signal or time', 'Check the machine names and signals in the gateway settings'],
  size: ['It is larger than 600 KB', 'Lower the number of readings in each file in the gateway settings'],
  budget: ['The day\'s limit of 10 MB of machine readings was reached', 'Read fewer signals, or read them less often'],
};
const KINDS = { summary: 'Hourly summary', event: 'Stop recording', status: 'Reader report', readings: 'Machine readings' };
const gotAt = x => Math.floor(Date.parse(x.received_at) / 1000);
const filesIn = rows => rows.reduce((n, x) => n + (x.times || 1), 0);

// One row for each kind of file and reason, the newest first.
export function refusals(rows) {
  const by = new Map();
  for (const x of rows || []) { const k = `${x.kind}|${x.why}`; (by.get(k) || by.set(k, []).get(k)).push(x); }
  return [...by.values()].map(list => {
    const { kind, why } = list[0], [says, next] = WHY[why] || ['Halberd gave no reason this page knows', COPY], at = list.map(gotAt);
    return { kind, why, what: KINDS[kind] || 'Unknown file', says, next, files: filesIn(list), from: Math.min(...at), to: Math.max(...at) };
  }).sort((a, b) => b.to - a.to);
}

// The hours of a gap whose summary did reach Halberd and was refused. The file's name gives its hour and robot (agent.mjs).
export function refusedHours(rows, serial, gap) {
  const hours = new Set();
  for (const x of rows || []) {
    const m = x.kind === 'summary' && /^summary-(\d{4})(\d\d)(\d\d)T(\d\d)\d{4}Z-(.+)\.json$/.exec(x.name); if (!m || m[5] !== serial) continue;
    const t = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4]) / 1000;
    if (t >= gap.from && t < gap.to) hours.add(t);
  }
  return hours.size;
}

// For the demo, where nothing is refused: what a refusal looks like.
export const exampleRefused = end => [0, 1, 2].map(k => ({ kind: 'summary', name: `summary-example-${k}.json`, why: 'version', times: 1, received_at: new Date((end - k * H) * 1000).toISOString() }));

// What needs a person: a robot with readings missing in the period, or silent, and files refused in the last three days.
export function attention({ received: r, refused, now }) {
  const late = (refused || []).filter(x => gotAt(x) > now - 3 * DAY), n = filesIn(late), top = refusals(late)[0];
  const files = top ? [{ id: 'readers:refused', source: 'readers', sev: 'warn', name: 'Readers', title: 'Files Halberd could not use', fact: `${n} ${n === 1 ? 'file' : 'files'} in the last three days. ${top.says}`, next: top.next, href: '#/readers' }] : [];
  return [...(r?.robots || []).filter(x => x.missing + x.empty > 0 || x.silent).map(x => ({ id: `readers:${x.serial}`, source: 'readers', sev: 'warn', name: x.name,
    title: 'Readings missing', fact: x.lastAt == null ? 'No readings in what Halberd has loaded' : x.silent && x.fresh ? `${x.fresh.text}` : x.silent ? `No readings for ${Math.floor((r.to - x.lastAt) / DAY)} days` : `${x.missing + x.empty} ${x.missing + x.empty === 1 ? 'hour' : 'hours'} of planned time without readings in ${r.days} days`,
    next: 'Check the factory PC, its network and the cable to the robot', href: '#/readers' })), ...files];
}
