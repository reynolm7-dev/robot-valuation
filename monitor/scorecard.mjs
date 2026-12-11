// The five headline numbers for a factory, a group of robots or one robot, each with one fixed definition:
// output, uptime, OEE, downtime cost and utilisation. Pure functions over the hourly summaries, so the Home page,
// the scorecard and its drill-downs all give the same number for the same robots and period.
//
// Planned time is the hours inside the site's shifts (Settings); with no shifts set, every hour is planned.
// Every number comes from what the robots recorded and what the site entered. Nothing is estimated from outside.
import { shiftAt } from './shifts.mjs';
import { stopStory } from './stops.mjs';

const HOUR = 3600;
const t = h => Date.parse(h.periodFrom) / 1000;
const quantile = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

// The definitions, as shown beside each number. Keep the wording in step with the arithmetic below.
export const HEADLINE = {
  output: { label: 'Output', unit: 'parts', how: 'Cycles the robots completed, times parts a cycle (Settings). For the factory, counted at the last robot on the line, so a part is not counted twice.' },
  uptime: { label: 'Uptime', unit: '%', how: 'Hours the program was running, as a share of planned hours. Planned hours are the hours inside your shifts (Settings); with no shifts set, every hour counts.' },
  oee: { label: 'OEE', unit: '%', how: 'Availability times performance times quality. Availability is uptime. Performance is cycles made times the ideal cycle time, over the hours running: the ideal is your target cycle (Settings), or else the quickest quarter of the robot\'s own cycles in the period. Quality is good parts over all parts from shift sign-offs; without sign-offs, OEE is shown without quality and says so.' },
  downtimeCost: { label: 'Downtime cost', unit: '€', how: 'Planned hours the program was not running, times the parts an hour the robot makes while running, times the value of a part (Settings). For the factory it is counted at the last robot on the line, like output, since one stopped robot stops the parts that leave the line. It is output not made, not a bill: it leaves out labour and repair costs.' },
  utilisation: { label: 'Utilisation', unit: '%', how: 'Hours the program was running, as a share of every hour in the period, day and night. Room left on the clock, against uptime, which is measured against your shifts.' },
};

// One robot (or several, added together) over [from, to). cfg from siteSettings(); signoffs from Settings.
// Returns the parts the five numbers are made of, then the numbers.
export function tally(robots, { from, to, cfg, partsPerCycle = 1 }) {
  const planned = new Set();
  for (let h0 = Math.floor(from / HOUR) * HOUR; h0 < to; h0 += HOUR) if (!cfg || !cfg.raw?.shifts?.length || shiftAt(h0, cfg)) planned.add(h0);
  const clockHours = Math.max(0, Math.ceil((to - Math.floor(from / HOUR) * HOUR) / HOUR));
  let cycles = 0, running = 0, runningPlanned = 0, idealS = 0, robotsWithData = 0, safetyStops = 0, wh = 0, whKnown = false;
  const restarts = [];
  for (const r of robots) {
    const own = [], hs = (r.hours || []).filter(h => { const x = t(h); return x >= from && x < to; });
    if (hs.length) robotsWithData++;
    for (const h of hs) for (const c of h.summary?.cycles || []) own.push(Array.isArray(c) ? c[1] : c.seconds);
    const ideal = cfg?.target || quantile(own, 0.25);
    for (const h of hs) {
      const s = h.summary || {}, run = (s.productiveShare || 0) * (s.poweredMinutes || 0) / 60, n = (s.cycles || []).length;
      cycles += n; running += run; idealS += ideal ? n * ideal : 0; safetyStops += (s.stops || []).length;
      if (s.energyWh != null) { wh += s.energyWh; whKnown = true; }
      if (planned.has(Math.floor(t(h) / HOUR) * HOUR)) runningPlanned += run;
    }
    for (const e of r.events || []) if (e.at >= from && e.at < to && !/program/i.test(e.kind || '')) { const sec = stopStory(e).seconds; if (sec != null) restarts.push(sec); }
  }
  const n = robots.length;
  return { safetyStops, restarts, energyKwh: whKnown ? wh / 1000 : null, robots: n, robotsWithData, plannedHours: planned.size * n, clockHours: clockHours * n, runningHours: running, runningPlannedHours: runningPlanned,
    cycles, parts: cycles * (partsPerCycle || 1), idealSeconds: idealS };
}

// The five numbers from a tally. quality: { good, scrap } from sign-offs in the period, or null.
export function headline(x, { eurPerPart = null, quality = null, outputParts = null, eurPerKwh = null } = {}) {
  const uptime = x.plannedHours ? Math.min(1, x.runningPlannedHours / x.plannedHours) : null;
  const performance = x.runningHours > 0 && x.idealSeconds > 0 ? Math.min(1, x.idealSeconds / (x.runningHours * 3600)) : null;
  const total = quality ? (+quality.good || 0) + (+quality.scrap || 0) : 0;
  const q = total ? (+quality.good || 0) / total : null;
  const oee = uptime != null && performance != null ? uptime * performance * (q ?? 1) : null;
  const perHour = x.runningHours > 0 ? x.parts / x.runningHours : null;
  const lostHours = Math.max(0, x.plannedHours - x.runningPlannedHours);
  const lostParts = perHour != null ? lostHours * perHour : null;
  return {
    output: outputParts ?? x.parts,
    uptime, utilisation: x.clockHours ? Math.min(1, x.runningHours / x.clockHours) : null,
    oee, availability: uptime, performance, quality: q, oeeWithQuality: q != null,
    lostHours, lostParts, downtimeCost: lostParts != null && eurPerPart > 0 ? lostParts * eurPerPart : null,
    safetyStops: x.safetyStops, mtbf: x.safetyStops ? x.runningHours / x.safetyStops : null, mtbfAtLeast: x.safetyStops ? null : x.runningHours,
    mttr: x.restarts.length ? x.restarts.reduce((a, b) => a + b, 0) / x.restarts.length : null, restartsSeen: x.restarts.length,
    energyKwh: x.energyKwh, kwhPerPart: x.energyKwh != null && x.parts ? x.energyKwh / x.parts : null,
    energyCost: x.energyKwh != null && eurPerKwh > 0 ? x.energyKwh * eurPerKwh : null,
    energyCostPerPart: x.energyKwh != null && eurPerKwh > 0 && x.parts ? x.energyKwh * eurPerKwh / x.parts : null,
  };
}

// Change against the period before, as a share (+0.05 is up 5%) for counts and money, or in points for percentages.
export function change(now, before, key) {
  const a = now?.[key], b = before?.[key];
  if (a == null || b == null) return null;
  if (HEADLINE[key].unit === '%') return { points: (a - b) * 100 };
  return b ? { share: (a - b) / b } : null;
}

// Good and scrap parts signed off in [from, to).
export function signedOff(signoffs = [], from, to) {
  const s = signoffs.filter(x => { const at = x.at ?? x.from; return at >= from && at < to; });
  return s.length ? { good: s.reduce((n, x) => n + (+x.good || 0), 0), scrap: s.reduce((n, x) => n + (+x.scrap || 0), 0), shifts: s.length } : null;
}

// A robot's state now, from its last hourly summary, in one standard set. Each hourly summary says what the robot did
// in that hour, so "now" is the last hour Halberd has; data more than 2 hours old is stale, more than a day is missing.
export const STATES = {
  running: 'Running', idle: 'Switched on, not running', stopped: 'Safety stop', off: 'Switched off', nodata: 'No data',
};
export function robotState(r, now) {
  const h = (r.hours || []).at(-1);
  if (!h) return { state: 'nodata', label: STATES.nodata, data: 'missing', at: null };
  const at = Date.parse(h.periodTo || h.periodFrom) / 1000, age = now - at;
  const data = age <= 2 * HOUR ? 'live' : age <= 24 * HOUR ? 'stale' : 'missing';
  if (data === 'missing') return { state: 'nodata', label: STATES.nodata, data, at };
  const s = h.summary || {};
  const state = !s.poweredMinutes ? 'off' : (s.productiveShare || 0) >= 0.5 ? 'running' : (s.stops || []).length ? 'stopped' : 'idle';
  return { state, label: STATES[state], data, at };
}

// Every number Halberd shows, in one dictionary: what it is, its unit, where it comes from and whether it is measured
// by the robot, worked out from measured data, taken from what the site entered, or an estimate.
export const METRICS = [
  { id: 'output', category: 'Production', label: 'Output', unit: 'parts', source: 'Robot cycles, parts a cycle from Settings', kind: 'Worked out', how: HEADLINE.output.how },
  { id: 'uptime', category: 'Reliability', label: 'Uptime', unit: '%', source: 'Robot program state, shifts from Settings', kind: 'Worked out', how: HEADLINE.uptime.how },
  { id: 'utilisation', category: 'Production', label: 'Utilisation', unit: '%', source: 'Robot program state', kind: 'Worked out', how: HEADLINE.utilisation.how },
  { id: 'oee', category: 'Production', label: 'OEE', unit: '%', source: 'Robot cycles and state, target cycle and shift sign-offs', kind: 'Worked out', how: HEADLINE.oee.how },
  { id: 'downtime_cost', category: 'Money', label: 'Downtime cost', unit: '€', source: 'Robot state and cycles, value of a part from Settings', kind: 'Estimate', how: HEADLINE.downtimeCost.how },
  { id: 'mtbf', category: 'Reliability', label: 'Time between stops (MTBF)', unit: 'h', source: 'Robot safety mode', kind: 'Worked out', how: 'Hours running divided by safety stops (protective, safeguard and emergency stops) in the period. With no stops it shows the hours run without one.' },
  { id: 'mttr', category: 'Reliability', label: 'Time to restart (MTTR)', unit: 'min', source: 'Robot state around each stop', kind: 'Measured', how: 'Average time from a safety stop until the program ran again in normal mode, over the stops whose restart Halberd recorded.' },
  { id: 'safety_stops', category: 'Safety', label: 'Safety stops', unit: 'stops', source: 'Robot safety mode', kind: 'Measured', how: 'Protective, safeguard and emergency stops. More stops are not more safety: they usually mean a jam, a reach into the cell or a tuning problem.' },
  { id: 'energy', category: 'Energy', label: 'Energy', unit: 'kWh', source: 'Robot joint current and voltage', kind: 'Measured', how: 'Energy the arm drew, from its own current and voltage readings. The controller cabinet and tools are not included.' },
  { id: 'energy_per_part', category: 'Energy', label: 'Energy cost a part', unit: '€', source: 'Robot energy, price of a kWh from Settings', kind: 'Worked out', how: 'Energy cost in the period divided by the parts the robot made.' },
  { id: 'status', category: 'Status', label: 'Status', unit: '', source: 'Last hourly summary', kind: 'Measured', how: 'Running if the program ran half the last hour or more; else a safety stop if one happened, switched on, or switched off. Data older than 2 hours is stale; older than a day shows as no data.' },
];
