// Machines that aren't robot arms: CNC machines, conveyors, palletisers and welding power sources. Read-only, like the
// arms: each machine's adapter sends one summary an hour of what state it was in, how many cycles it made, its alarms
// and a few signals that wear shows up in. Pure functions, no I/O.
//   hour: { v, machine: { id, kind, name, model }, periodFrom, periodTo,
//           summary: { minutes, states: { running, idle, alarm, blocked, starved, off } (minutes), cycles,
//                      alarms: [{ at, code, text, seconds }], signals: { <key>: median this hour } } }
// Blocked: the machine was ready but the next one wasn't taking parts. Starved: it was waiting for parts.

const DAY = 86400;
const t = h => Date.parse(h.periodFrom) / 1000;
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const STATES = ['running', 'idle', 'alarm', 'blocked', 'starved', 'off'];

export const KINDS = {
  cnc: { label: 'CNC machine', cycleWord: 'part' },
  conveyor: { label: 'Conveyor', cycleWord: 'case' },
  palletiser: { label: 'Palletiser', cycleWord: 'pallet' },
  welder: { label: 'Welding power source', cycleWord: 'weld' },
};

// The signals each kind is checked on: a rise (or drop) against the machine's own first days, with what to look at.
export const SIGNALS = {
  cnc: [{ key: 'spindleLoad', label: 'Spindle load while cutting', unit: '%', rise: [0.10, 0.20], digits: 0,
    advice: 'A blunt or chipped tool cuts with more load. Check the tool and its offsets.' }],
  conveyor: [{ key: 'motorCurrent', label: 'Drive motor current', unit: 'A', rise: [0.15, 0.30], digits: 2,
    advice: 'Check the belt tension, the rollers and the gearbox.' }],
  palletiser: [{ key: 'layerSeconds', label: 'Time a layer', unit: 's', rise: [0.10, 0.25], digits: 1,
    advice: 'Check the layer gripper and the infeed.' }],
  welder: [
    { key: 'gasFlow', label: 'Shielding gas flow', unit: 'l/min', drop: [0.10, 0.20], digits: 1,
      advice: 'Low gas gives porous welds. Check the bottle, the regulator and the hose for a leak.' },
    { key: 'wireMotorA', label: 'Wire feed motor current', unit: 'A', rise: [0.15, 0.30], digits: 2,
      advice: 'Wire drags in a worn liner or contact tip. Check and change them.' },
  ],
};
// Share of the time the machine was switched on, and alarms a day against its normal.
export const MACHINE_LIMITS = { blockedShare: [0.08, 0.15], starvedShare: [0.10, 0.20], alarmsPerDay: [2, 4] };

export function byMachine(hours = []) {
  const m = new Map();
  for (const h of hours) {
    const id = h.machine?.id; if (!id) continue;
    if (!m.has(id)) m.set(id, { id, machine: h.machine, hours: [] });
    m.get(id).hours.push(h);
  }
  return [...m.values()].map(x => ({ ...x, hours: x.hours.sort((a, b) => t(a) - t(b)) }));
}

// One period's figures: minutes in each state, cycles, alarms by code and each signal's median.
export function machinePeriod(hours, from, to) {
  const hs = hours.filter(h => t(h) >= from && t(h) < to && h.summary);
  if (!hs.length) return null;
  const states = Object.fromEntries(STATES.map(s => [s, hs.reduce((n, h) => n + (h.summary.states?.[s] ?? 0), 0)]));
  const on = STATES.filter(s => s !== 'off').reduce((n, s) => n + states[s], 0);
  const alarms = hs.flatMap(h => h.summary.alarms ?? []);
  const codes = new Map();
  for (const a of alarms) { const c = codes.get(a.code) ?? { code: a.code, text: a.text, n: 0, seconds: 0 }; c.n++; c.seconds += a.seconds ?? 0; codes.set(a.code, c); }
  const keys = [...new Set(hs.flatMap(h => Object.keys(h.summary.signals ?? {})))];
  const signals = Object.fromEntries(keys.map(k => [k, median(hs.map(h => h.summary.signals?.[k]).filter(v => v != null))]));
  const cycles = hs.reduce((n, h) => n + (h.summary.cycles ?? 0), 0);
  const days = Math.max(1 / 24, (Math.min(to, t(hs.at(-1)) + 3600) - Math.max(from, t(hs[0]))) / DAY);
  return { from, to, hours: hs.length, states, onMinutes: on, cycles, alarms, byCode: [...codes.values()].sort((a, b) => b.n - a.n),
    share: s => on ? states[s] / on : null, alarmsPerDay: alarms.length / days, signals,
    cycleSeconds: cycles && states.running ? states.running * 60 / cycles : null };
}

const lvl = (v, [w, a]) => v >= a ? 'act' : v >= w ? 'watch' : 'ok';
const pct = x => { const n = Math.round(x * 100); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`; };

// The checks for one machine this week against its first `baselineDays`, in the same shape as a robot's findings.
export function machineFindings(kind, base, now) {
  const out = [];
  const run = now.share('running');
  if (run != null) out.push({ check: 'Time running', level: base?.share('running') != null && run < base.share('running') - 0.10 ? 'watch' : 'ok',
    detail: `Running ${Math.round(run * 100)}% of the time it was on${base?.share('running') != null ? `, against ${Math.round(base.share('running') * 100)}% in its first days` : ''}` });
  for (const s of ['blocked', 'starved']) {
    const v = now.share(s);
    if (v == null || (kind !== 'conveyor' && v < 0.02)) continue;
    const l = lvl(v, MACHINE_LIMITS[`${s}Share`]);
    out.push({ check: s === 'blocked' ? 'Blocked' : 'Waiting for parts', level: l,
      detail: `For ${Math.round(v * 100)}% of the time it was on, it ${s === 'blocked' ? 'was ready but the next machine wasn\'t taking parts' : 'waited for parts from the machine before it'}${l !== 'ok' ? (s === 'blocked' ? '. Look at the machine after it.' : '. Look at the machine before it.') : ''}` });
  }
  const baseRate = base?.alarmsPerDay ?? 0, rate = now.alarmsPerDay;
  // Against at least 0.3 a day, so a machine with no alarms in its first days isn't flagged for its first one or two.
  const rel = rate / Math.max(baseRate, 0.3);
  const top = now.byCode[0];
  out.push({ check: 'Alarms', level: now.alarms.length < 3 ? 'ok' : lvl(rel, MACHINE_LIMITS.alarmsPerDay),
    detail: now.alarms.length ? `${now.alarms.length} this week, ${rate.toFixed(1)} a day against ${+baseRate.toFixed(1) ? baseRate.toFixed(1) : 'none'} in its first days. Most often: ${top.text} (${top.n})` : 'None' });
  for (const sig of SIGNALS[kind] ?? []) {
    const b = base?.signals?.[sig.key], v = now.signals?.[sig.key];
    if (b == null || v == null || !b) continue;
    const change = v / b - 1, l = sig.rise ? lvl(change, sig.rise) : lvl(-change, sig.drop);
    out.push({ check: sig.label, level: l, detail: `${v.toFixed(sig.digits)} ${sig.unit} against ${b.toFixed(sig.digits)} ${sig.unit} at baseline (${pct(change)}).${l !== 'ok' ? ` ${sig.advice}` : ''}` });
  }
  return out;
}

// The checks as they stood on each day: the 7 days up to it against the machine's first days, so a problem has the day it
// began. [{ at (the day's start), findings }], oldest first; the last day ends where the data does.
export function machineDays(m, { baselineDays = 3, end = null } = {}) {
  if (!m.hours.length) return [];
  const first = t(m.hours[0]), last = end ?? t(m.hours.at(-1)) + 3600, baseEnd = first + baselineDays * DAY, base = machinePeriod(m.hours, first, baseEnd), out = [];
  for (let at = Math.floor(baseEnd / DAY + 1) * DAY; at < last; at += DAY) {
    const to = Math.min(last, at + DAY), now = machinePeriod(m.hours, Math.max(to - 7 * DAY, baseEnd), to);
    if (now) out.push({ at, findings: machineFindings(m.machine.kind, base, now) });
  }
  return out;
}

// Everything for one machine: this week, its baseline, findings, and a point a day for each signal's chart.
export function analyseMachine(m, { baselineDays = 3, end = null } = {}) {
  if (!m.hours.length) return null;
  const first = t(m.hours[0]), last = end ?? t(m.hours.at(-1)) + 3600;
  const baseEnd = first + baselineDays * DAY, start = Math.max(last - 7 * DAY, baseEnd);
  const base = machinePeriod(m.hours, first, baseEnd), now = machinePeriod(m.hours, start, last);
  if (!now || last - first < (baselineDays + 1) * DAY) return { machine: m.machine, first, baseEnd, start, end: last, now: null, learning: true };
  const daily = {};
  for (const sig of SIGNALS[m.machine.kind] ?? []) {
    const days = new Map();
    for (const h of m.hours) { const v = h.summary?.signals?.[sig.key]; if (v == null) continue; const d = Math.floor(t(h) / DAY) * DAY; if (!days.has(d)) days.set(d, []); days.get(d).push(v); }
    daily[sig.key] = [...days.entries()].sort((a, b) => a[0] - b[0]).map(([x, v]) => ({ x, y: median(v) }));
  }
  return { machine: m.machine, first, baseEnd, start, end: last, base, now, findings: machineFindings(m.machine.kind, base, now), daily };
}
