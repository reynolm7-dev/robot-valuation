// The robot workspace (redesign F5): what the Machine, Day and Record views show for one robot or machine, worked out
// from its hourly summaries. Pure functions; the app draws them (site/app/workspace.js).
//
// Every kind of equipment is brought to the same three things:
//   slots(...)  -> [{ from, segs: { work, idle, charge, blocked, starved, fault, maint, off } }]   minutes in each hour
//   parts(...)  -> [{ key, name, unit, digits, points: [[t, v]], normal, watch, act, dir, level, now, note }]
//   events(...) -> [{ at, kind, title, detail, level }]
// A part is something on the drawing with a reading: a joint, a battery, a spindle. Its points are hourly; normal is
// the median of its first three days; watch and act are the limits it is held to (dir 'up': above is worse).
import { JOINTS, LIMITS } from './rules.mjs';
import { HUMANOID_JOINTS, JOINT_WATCH_C, JOINT_ACT_C } from './fleet.mjs';
import { SIGNALS } from './machines.mjs';

const DAY = 86400, BASE_DAYS = 3;
export const STATES = [
  ['work', 'Working'], ['idle', 'Idle'], ['charge', 'Charging'], ['blocked', 'Blocked by the next machine'],
  ['starved', 'Waiting for parts'], ['fault', 'Stopped by a fault'], ['maint', 'Maintenance'], ['off', 'Switched off'],
];
export const STATE_WORD = Object.fromEntries(STATES);

const median = v => { const s = v.filter(x => x != null && Number.isFinite(x)).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r = (v, d = 1) => v == null ? null : Math.round(v * 10 ** d) / 10 ** d;
const armT = h => h.summary?.from ?? Date.parse(h.periodFrom) / 1000;

// ---- Hourly states ----------------------------------------------------------------------------------------------
export function armSlots(hours) {
  return hours.filter(h => h.summary).map(h => { const s = h.summary, on = Math.min(60, s.poweredMinutes ?? 0), work = on * (s.productiveShare ?? 0);
    return { from: armT(h), segs: { work, idle: on - work, off: 60 - on } }; });
}
export function fleetSlots(hours) {
  return hours.map(h => ({ from: h.from, segs: { work: h.work, idle: h.idle, charge: h.charge, fault: h.fault, maint: h.maint, off: Math.max(0, 60 - h.sched) } }));
}
export function machineSlots(hours) {
  return hours.filter(h => h.summary).map(h => { const s = h.summary.states || {};
    return { from: armT(h), segs: { work: s.running || 0, idle: s.idle || 0, blocked: s.blocked || 0, starved: s.starved || 0, fault: s.alarm || 0, off: s.off || 0 } }; });
}

// The days that have data, newest first, as day starts in the site's time zone.
export function daysOf(slots, dayStartOf) {
  return [...new Set(slots.map(s => dayStartOf(s.from)))].sort((a, b) => b - a);
}
// One day's slots, with what the day added up to.
export function dayOf(slots, day) {
  const list = slots.filter(s => s.from >= day && s.from < day + DAY);
  const total = Object.fromEntries(STATES.map(([k]) => [k, list.reduce((n, s) => n + (s.segs[k] || 0), 0)]));
  const on = STATES.filter(([k]) => k !== 'off').reduce((n, [k]) => n + total[k], 0);
  return { day, slots: list, total, on, workShare: on ? total.work / on : null };
}

// ---- Parts and their readings -----------------------------------------------------------------------------------
// Level of a part from its last 16 readings against its limits.
// worst: the worst of those readings, which is what a watched or past-its-limit part shows.
function levelOf(points, watch, act, dir = 'up') {
  const last = points.slice(-16).map(p => p[1]).filter(v => v != null);
  if (!last.length) return { level: 'ok', worst: null };
  const worst = dir === 'up' ? Math.max(...last) : Math.min(...last);
  if (watch == null) return { level: 'ok', worst };
  const past = (v, lim) => lim != null && (dir === 'up' ? v >= lim : v <= lim);
  return { level: past(worst, act) ? 'act' : past(worst, watch) ? 'watch' : 'ok', worst };
}
function part(p) {
  const t0 = p.points[0]?.[0];
  const normal = p.normal !== undefined ? p.normal : median(p.points.filter(x => x[0] < t0 + BASE_DAYS * DAY).map(x => x[1]));
  const watch = typeof p.watch === 'function' ? p.watch(normal) : p.watch, act = typeof p.act === 'function' ? p.act(normal) : p.act;
  const now = p.points.at(-1)?.[1] ?? null;
  const { level, worst } = levelOf(p.points, watch, act, p.dir);
  return { dir: 'up', digits: 1, ...p, normal, watch, act, now, worst, level };
}

// Arm: the six joints, each its mean current while moving (from the cycles) against its own normal, with the hottest
// temperature of the hour alongside. Limits as the weekly checks: +15% watch, +30% act.
export function armParts(hours) {
  const hs = hours.filter(h => h.summary);
  return JOINTS.map((name, j) => {
    const points = hs.map(h => { const c = h.summary.cycles || []; const v = c.length ? c.reduce((n, x) => n + (x[2 + j] || 0), 0) / c.length : null; return [armT(h), v == null ? null : r(v, 3)]; }).filter(p => p[1] != null);
    const temps = hs.map(h => [armT(h), h.summary.maxTemperature?.[j] ?? null]).filter(p => p[1] != null);
    return part({ key: `j${j}`, name, unit: 'A', digits: 2, what: 'Mean current while moving', points,
      watch: n => n == null ? null : n * (1 + LIMITS.currentRise[0]), act: n => n == null ? null : n * (1 + LIMITS.currentRise[1]),
      temp: temps.at(-1)?.[1] ?? null, tempPoints: temps, tempLimits: LIMITS.temperatureC });
  });
}
// Humanoid: its six joints' temperatures against the fleet limits, and its battery.
export function humanoidParts(hours) {
  const joints = HUMANOID_JOINTS.map((name, j) => part({ key: `j${j}`, name, unit: '°C', digits: 0, what: 'Joint temperature',
    points: hours.filter(h => h.jointC).map(h => [h.from, h.jointC[j]]), watch: JOINT_WATCH_C, act: JOINT_ACT_C }));
  return [...joints, batteryPart(hours)];
}
// Mobile robot: battery, the safety scanner (slowdowns and zone entries), drive (distance) and docking.
export function amrParts(hours) {
  return [batteryPart(hours),
    part({ key: 'scan', name: 'Safety scanner', unit: '', digits: 0, what: 'Slowdowns and zone entries an hour', points: hours.map(h => [h.from, (h.slow || 0) + (h.zone || 0)]), watch: null, act: null }),
    part({ key: 'drive', name: 'Drive wheels', unit: 'm', digits: 0, what: 'Distance driven an hour', points: hours.map(h => [h.from, h.distM || 0]), watch: null, act: null }),
    part({ key: 'dock', name: 'Charging contacts', unit: '', digits: 0, what: 'Failed dockings an hour', points: hours.map(h => [h.from, h.fails?.['Docking failed'] || 0]), normal: 0, watch: 1, act: 3 })];
}
function batteryPart(hours) {
  // The level at the end of each hour; it charges below 18%, so 25% is watched and 18% is the limit.
  return part({ key: 'bat', name: 'Battery', unit: '%', digits: 0, what: 'Charge at the end of the hour', points: hours.map(h => [h.from, h.bat?.[1] ?? null]).filter(p => p[1] != null),
    dir: 'down', watch: 25, act: 18 });
}
// Machine: each of its signals against its normal, with the rise (or drop) limits of its weekly check.
export function machineParts(m, hours) {
  return (SIGNALS[m.machine.kind] || []).map(s => {
    const dir = s.drop ? 'down' : 'up', lim = s.rise || s.drop || [];
    return part({ key: s.key, name: s.label, unit: s.unit, digits: s.digits ?? 1, what: s.label, advice: s.advice, dir,
      points: hours.filter(h => h.summary?.signals?.[s.key] != null).map(h => [armT(h), h.summary.signals[s.key]]),
      watch: n => n == null || lim[0] == null ? null : n * (dir === 'up' ? 1 + lim[0] : 1 - lim[0]),
      act: n => n == null || lim[1] == null ? null : n * (dir === 'up' ? 1 + lim[1] : 1 - lim[1]) });
  });
}

// ---- Events -----------------------------------------------------------------------------------------------------
export function armEvents(hours) {
  const out = [];
  for (const h of hours) { const s = h.summary; if (!s) continue;
    for (const x of s.stops || []) out.push({ at: x.at, kind: 'stop', title: x.kind, detail: 'A safety stop: the arm stopped and waited to be restarted.', level: 'watch' });
    for (const at of s.programStops || []) out.push({ at, kind: 'program', title: 'Program stopped', detail: 'The program was stopped at the pendant.', level: 'info' });
    for (const c of h.programs?.changes || []) out.push({ at: c.at ?? armT(h), kind: 'change', title: `Program changed to ${c.to ?? c.name ?? 'another program'}`, detail: '', level: 'info' });
  }
  return out.sort((a, b) => a.at - b.at);
}
export function fleetEvents(hours, tasks = []) {
  const out = tasks.filter(t => !t.ok).map(t => ({ at: t.at, kind: 'fail', title: `Task failed: ${t.reason.toLowerCase()}`, detail: t.task, level: 'watch' }));
  for (const h of hours) {
    if (h.estop) out.push({ at: h.from + 1800, kind: 'stop', title: 'Emergency stop', detail: 'Someone pressed the emergency stop in this hour.', level: 'act' });
    if (h.fault >= 4) out.push({ at: h.from + 600, kind: 'fault', title: `Fault, ${Math.round(h.fault)} min`, detail: 'Stopped by a fault and restarted.', level: h.fault > 20 ? 'act' : 'watch' });
    if (h.maint) out.push({ at: h.from, kind: 'maint', title: `Planned upkeep, ${Math.round(h.maint)} min`, detail: '', level: 'info' });
    if (h.zone) out.push({ at: h.from + 2400, kind: 'zone', title: 'Entered a safety zone', detail: 'The scanner saw something in its path and slowed the robot.', level: 'info' });
  }
  return out.sort((a, b) => a.at - b.at);
}
export function machineEvents(hours) {
  return hours.flatMap(h => (h.summary?.alarms || []).map(a => ({ at: a.at, kind: 'alarm', title: `${a.code}: ${a.text}`, detail: a.seconds ? `In alarm ${Math.max(1, Math.round(a.seconds / 60))} min.` : '', level: 'watch' })))
    .sort((a, b) => a.at - b.at);
}
export const eventsIn = (events, day) => events.filter(e => e.at >= day && e.at < day + DAY);

// The part to show first: the worst, then the one furthest from its normal.
export function firstPart(parts) {
  const order = { act: 0, watch: 1, ok: 2 };
  const off = p => p.normal ? Math.abs((p.now ?? p.normal) - p.normal) / Math.abs(p.normal) : 0;
  return [...parts].sort((a, b) => order[a.level] - order[b.level] || off(b) - off(a))[0] || null;
}
