// The unified Halberd model: one registry of assets with one id each, their hourly records in one shape, and typed
// events (fault, maintenance, safety, program), built from the same site data every page uses. Real and demo sites go
// through the same code; `source` says which. Figures for an asset, a line or the site come from added-up records
// (sumsOf), and the arithmetic is the scorecard's (tally, fleetTally, headline) and metrics.mjs (derive).
// docs/platform/08-foundation.md.
import { tally, fleetTally, signedOff } from './scorecard.mjs';
import { plannedAt, shiftsFor } from './shifts.mjs';
import { byMachine } from './machines.mjs';
import { addSums, derive, emptySums } from './metrics.mjs';

const HOUR = 3600;
const tOf = h => Date.parse(h.periodFrom) / 1000;
export const MAIN_LINE = 'Main line';

// site data (the shape data.js loads: settings, fleet, machines, hours, events, demo) plus the robots grouped by serial
// (analyse.byRobot) and the parsed settings (shifts.siteSettings).
export function buildModel({ data, robots = [], site }) {
  const S = data.settings || {}, source = data.demo ? 'simulated' : 'connected', place = S.place || {};
  const fleet = data.fleet, fleetLines = new Set((S.lines || []).map(L => L.id));
  const lineOf = (id, area) => S.lineOf?.[id] || (area && fleetLines.has(area) ? area : null) || MAIN_LINE;
  const assets = [], events = [], hours = new Map();
  const end = Math.max(0, ...robots.flatMap(r => r.hours.map(h => tOf(h) + HOUR)), ...(fleet?.hours || []).map(h => h.from + HOUR), ...(data.machines || []).map(h => tOf(h) + HOUR));

  // Hours in one shape, minutes and units, from an asset's first record to the end of the site's data. Hours with no
  // record after the first are marked silent: what happened in them is not known, so nothing counts them as down.
  const fill = (first, recs, ran = null) => {
    const out = [], cfg = shiftsFor(ran, site);
    if (first == null) return out;
    for (let t = Math.floor(first / HOUR) * HOUR; t < end; t += HOUR) {
      const r = recs.get(t), planned = plannedAt(t, cfg) ? 60 : 0;
      out.push(r ? { ...r, planned } : { t, planned, work: 0, units: 0, failed: 0, wh: null, cycSec: 0, cycN: 0, fault: 0, wait: 0, charge: 0, maint: 0, silent: true });
    }
    return out;
  };

  for (const r of robots) {
    const id = r.serial, ppc = site.partsPerCycle || 1;
    assets.push({ id, kind: 'arm', name: S.robots?.[id]?.name || r.robot?.name || [r.robot?.model, id].filter(Boolean).join(' '), maker: 'Universal Robots', model: r.robot?.model || 'UR',
      area: place[id] || null, line: lineOf(id), source, installed: r.hours.length ? tOf(r.hours[0]) : null, feed: 'arm', raw: r });
    const recs = new Map();
    for (const x of r.hours) {
      const q = x.summary || {}, on = q.poweredMinutes || 0, work = (q.productiveShare || 0) * on, cyc = q.cycles || [], t = Math.floor(tOf(x) / HOUR) * HOUR;
      if (x.summary === null) continue;   // the reader ran and read nothing
      recs.set(t, { t, work, units: cyc.length * ppc, failed: 0, wh: q.energyWh ?? null, cycSec: cyc.reduce((n, c) => n + (Array.isArray(c) ? c[1] : c.seconds || 0), 0), cycN: cyc.length,
        fault: 0, wait: Math.max(0, on - work), charge: 0, maint: 0, off: Math.max(0, 60 - on) });
      // cat: estop, guard (protective or safeguard stop) or zone; a stop logged as a program stop keeps cat 'program'.
      for (const s of q.stops || []) { const es = /emergency/i.test(s.kind || ''), pr = !es && /program/i.test(s.kind || '');
        events.push({ t: s.at ?? t, asset: id, type: 'safety', cat: es ? 'estop' : pr ? 'program' : 'guard', kind: es ? 'Emergency stop' : s.kind || 'Protective stop', source: 'robot safety system', dur: null, unit: 'min', quality: 'no duration', failure: true }); }
    }
    for (const e of r.events || []) if (/program/i.test(e.kind || '')) events.push({ t: e.at, asset: id, type: 'program', kind: 'Program change', source: 'robot controller', dur: null, unit: 'min', quality: 'ok' });
    hours.set(id, fill(r.hours.length ? tOf(r.hours[0]) : null, recs, r.hours));
  }
  for (const R of fleet?.robots || []) {
    assets.push({ id: R.id, kind: R.kind, name: R.name || R.id, maker: R.maker || null, model: R.model || null, area: R.area || null, line: lineOf(R.id, R.area), source,
      installed: null, feed: 'fleet', raw: { hours: fleet.hours.filter(h => h.id === R.id) } });
    const recs = new Map();
    for (const h of fleet.hours) {
      if (h.id !== R.id) continue;
      recs.set(h.from, { t: h.from, work: h.work, units: h.done, failed: h.failed, wh: h.wh, cycSec: h.work * 60, cycN: h.done + h.failed, fault: h.fault, wait: h.idle, charge: h.charge, maint: h.maint, off: 0 });
      if (h.fault) events.push({ t: h.from, asset: R.id, type: 'fault', kind: 'Fault', source: 'robot status', dur: h.fault, unit: 'min', quality: 'ok', failure: true });
      if (h.maint) events.push({ t: h.from, asset: R.id, type: 'maintenance', kind: 'Planned upkeep', source: 'maintenance schedule', dur: h.maint, unit: 'min', quality: 'ok', labourH: h.maint / 60 });
      // Counted in the hour they were logged (quality 'hour'): the fleet reports a count an hour, not a time.
      for (let i = 0; i < (h.estop || 0); i++) events.push({ t: h.from, asset: R.id, type: 'safety', cat: 'estop', kind: 'Emergency stop', source: 'robot safety system', dur: null, unit: 'min', quality: 'hour', failure: true });
      for (let i = 0; i < (h.zone || 0); i++) events.push({ t: h.from, asset: R.id, type: 'safety', cat: 'zone', kind: 'Restricted zone entry', source: 'robot safety system', dur: null, unit: 'min', quality: 'hour' });
    }
    const first = fleet.hours.find(h => h.id === R.id)?.from ?? null;
    hours.set(R.id, fill(first, recs, fleet.hours.filter(h => h.id === R.id)));
  }
  // Repairs people recorded (Settings: fixes), with the labour hours and parts where they were entered.
  for (const f of S.fixes || []) if (f.serial && f.at) events.push({ t: f.at, asset: f.serial, type: 'maintenance', kind: f.what || 'Repair', source: f.by || 'recorded by the team', dur: f.labourH != null ? f.labourH * 60 : null,
    unit: 'min', quality: f.labourH != null ? 'ok' : 'no duration', labourH: f.labourH ?? null, partsEur: f.partsEur ?? null, note: f.note || '' });
  // The service record (an integrator's annual service, repairs entered by date): counted, priced only with labour hours.
  for (const [serial, list] of Object.entries(data.repairs || S.repairs || {})) for (const x of list || []) { const t = Date.parse(x.date) / 1000; if (!Number.isNaN(t))
    events.push({ t: t + 9 * HOUR, asset: serial, type: 'maintenance', kind: x.what || 'Service', source: x.by || 'service record', dur: x.labourH != null ? x.labourH * 60 : null, unit: 'min',
      quality: x.labourH != null ? 'ok' : 'no duration', labourH: x.labourH ?? null, partsEur: x.partsEur ?? null, note: '' }); }
  // Machines (CNC, conveyor, palletiser, welder): their hourly states in the fleet's shape, so the same tally counts
  // them, and each alarm as a fault event with its length. Alarm minutes are fault time; idle, blocked and starved are
  // waiting. Machines report no scrap, so their quality is left unknown rather than assumed.
  for (const m of byMachine(data.machines || [])) {
    const id = `m:${m.id}`, fh = [];
    const recs = new Map();
    for (const x of m.hours) {
      const q = x.summary || {}, st = q.states || {}, t = Math.floor(tOf(x) / HOUR) * HOUR, run = st.running || 0;
      const h = { from: t, work: run, done: q.cycles || 0, failed: 0, fault: st.alarm || 0, idle: (st.idle || 0) + (st.blocked || 0) + (st.starved || 0), charge: 0, maint: 0, wh: null };
      fh.push(h);
      recs.set(t, { t, work: run, units: h.done, failed: 0, wh: null, cycSec: run * 60, cycN: h.done, fault: h.fault, wait: h.idle, charge: 0, maint: 0, off: st.off || 0 });
      for (const a of q.alarms || []) events.push({ t: a.at ?? t, asset: id, type: 'fault', kind: a.text || `Alarm ${a.code}`, code: a.code ?? null, source: 'machine alarm', dur: (a.seconds || 0) / 60, unit: 'min', quality: a.seconds != null ? 'ok' : 'no duration', failure: true });
    }
    assets.push({ id, kind: 'machine', machineKind: m.machine?.kind || null, name: m.machine?.name || m.id, maker: null, model: m.machine?.model || null,
      area: place[m.id] || null, line: S.lineOf?.[m.id] || S.lineOf?.[id] || MAIN_LINE, source, installed: m.hours.length ? tOf(m.hours[0]) : null, feed: 'machine', raw: { hours: fh }, machine: m });
    hours.set(id, fill(m.hours.length ? tOf(m.hours[0]) : null, recs, fh));
  }
  events.sort((a, b) => a.t - b.t);

  // Lines: each named line and its assets, in the order Settings gives (the last one makes the line's output).
  const order = S.line || [], lines = [];
  for (const a of assets) { let L = lines.find(x => x.id === a.line); if (!L) lines.push(L = { id: a.line, name: a.line, assets: [] }); L.assets.push(a.id); }
  for (const L of lines) {
    const set = S.lines?.find(x => x.id === L.id);
    const counted = L.assets.filter(id => assets.find(a => a.id === id).feed !== 'machine');
    L.last = set?.last || [...order].reverse().find(id => counted.includes(id)) || counted.at(-1) || null;
    L.target = set?.target ?? null;
  }
  const org = { id: `org:${data.id || 'site'}`, name: data.name || 'Site', demo: !!data.demo };
  return { org, site: { id: data.id, name: data.name, timezone: site.timezone, source, end }, lines, assets, events, hours, site_cfg: site, settings: S };
}

const assetsIn = (M, scope = {}) => scope.asset ? M.assets.filter(a => a.id === scope.asset) : scope.line ? M.assets.filter(a => a.line === scope.line) : M.assets;

// Added-up records for one asset, a line or the site over [from, to). A line or the site is its robots, as on the
// scorecard; pass machines: true to add the machines too. An asset scope counts that asset whatever it is.
export function sumsOf(M, scope, { from, to }) {
  const list = [];
  for (const a of assetsIn(M, scope)) {
    if (a.feed === 'machine' && !scope.asset && !scope.machines) continue;
    const x = a.feed === 'arm' ? tally([a.raw], { from, to, cfg: M.site_cfg, partsPerCycle: M.site_cfg.partsPerCycle || 1 }) : fleetTally([a.raw], { from, to, cfg: M.site_cfg });
    const s = { ...emptySums(), ...x, good: a.feed === 'machine' ? 0 : x.good || 0, scrap: a.feed === 'machine' ? 0 : x.scrap || 0 };
    const hs = (M.hours.get(a.id) || []).filter(h => h.t >= from && h.t < to);
    const ev = M.events.filter(e => e.asset === a.id && e.t >= from && e.t < to);
    s.faultMin = hs.reduce((n, h) => n + (h.fault || 0), 0);
    s.maintMin = ev.filter(e => e.type === 'maintenance' && e.dur != null).reduce((n, e) => n + e.dur, 0);
    s.failures = ev.filter(e => e.failure).length;
    s.zone = ev.filter(e => e.kind === 'Restricted zone entry').length;
    const faults = ev.filter(e => e.type === 'fault');
    s.repairSec = (x.restarts || []).reduce((n, v) => n + v, 0) + faults.reduce((n, e) => n + e.dur * 60, 0);
    s.repairsKnown = (x.restarts || []).length + faults.length;
    s.whKnownAssets = x.energyKwh != null ? 1 : 0;
    list.push(s);
  }
  const out = addSums(list);
  // The arms' quality comes from shift sign-offs, which are kept for the site, so it joins only the site's sums.
  if (!scope.asset && !scope.line && M.assets.some(a => a.feed === 'arm')) { const so = signedOff(M.settings.signoffs || [], from, to); if (so) { out.good += so.good || 0; out.scrap += so.scrap || 0; } }
  return out;
}

// The figures for a scope. A line's output is counted at its last asset; the site's is its lines' output added up, so
// a part that passes three robots is counted once.
export function factsOf(M, scope, period) {
  const s = sumsOf(M, scope, period), f = derive(s);
  if (!scope.asset) {
    const lines = scope.line ? M.lines.filter(L => L.id === scope.line) : M.lines;
    const lastSums = lines.filter(L => L.last).map(L => sumsOf(M, { asset: L.last }, period));
    const vol = lastSums.reduce((n, x) => n + x.parts, 0), run = lastSums.reduce((n, x) => n + x.runningHours, 0);
    f.volume = vol; f.throughput = run > 0 ? vol / run : null; f.energyPerUnit = f.energy != null && vol ? f.energy / vol : null;
  }
  return { ...f, sums: s };
}

// One asset's events, newest first, optionally of some types and in a period.
export function historyOf(M, id, { types = null, from = -Infinity, to = Infinity } = {}) {
  return M.events.filter(e => e.asset === id && e.t >= from && e.t < to && (!types || types.includes(e.type))).reverse();
}

// What recorded maintenance cost: labour hours times the labour rate, plus parts where a repair records them. Events
// with no recorded length are counted but not priced.
export function maintenanceSpend(M, scope, { from = -Infinity, to = Infinity } = {}, { labour }) {
  const ids = new Set(assetsIn(M, scope).map(a => a.id));
  const ev = M.events.filter(e => e.type === 'maintenance' && ids.has(e.asset) && e.t >= from && e.t < to);
  const priced = ev.filter(e => e.labourH != null);
  const labourEur = priced.reduce((n, e) => n + e.labourH * labour, 0), partsEur = ev.reduce((n, e) => n + (e.partsEur || 0), 0);
  return { events: ev.length, priced: priced.length, hours: priced.reduce((n, e) => n + e.labourH, 0), labourEur, partsEur, total: labourEur + partsEur };
}

// Each asset's hours for the anomaly checks and "what changed" (anomaly.mjs, explain.mjs), planned by the shifts.
export function feedHours(M, rowOf = a => a) {
  return M.assets.filter(a => a.feed !== 'machine').map(a => ({ asset: rowOf(a), hours: M.hours.get(a.id) || [] })).filter(x => x.asset);
}
