// The five headline numbers for a factory, a group of robots or one robot, each with one fixed definition:
// output, uptime, OEE, downtime cost and utilisation. Pure functions over the hourly summaries, so the Home page,
// the scorecard and its drill-downs all give the same number for the same robots and period.
//
// Planned time is the hours inside the site's shifts (Settings); with no shifts set, the hours each robot usually runs. An unattended
// shift is planned only for the robots that run it (shiftsFor in shifts.mjs).
// Every number comes from what the robots recorded and what the site entered. Nothing is estimated from outside.
import { plannedAt, shiftsFor } from './shifts.mjs';
import { stopStory } from './stops.mjs';

const HOUR = 3600;
const t = h => Date.parse(h.periodFrom) / 1000;
const quantile = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

// The definitions, as shown beside each number. Keep the wording in step with the arithmetic below.
export const HEADLINE = {
  output: { label: 'Output', unit: 'parts', how: 'Cycles the robots completed, times parts a cycle (Settings). With several robots it is counted at the last one on the line, so a part is not counted twice.' },
  uptime: { label: 'Uptime', unit: '%', how: 'Hours running, as a share of planned hours. Running is the program running for an arm, and working on a task for a mobile robot or humanoid. Planned hours are the hours inside your shifts, on their working days (Settings); until you set shifts, they are the hours of the week each robot usually runs. Planned hours no reading came for are left out, and counted beside the figure. This is the availability part of OEE.' },
  oee: { label: 'OEE', unit: '%', how: 'Availability times performance times quality. Availability is uptime. Performance is the work done at the ideal pace over the hours running: for an arm, cycles times the ideal cycle (your target cycle in Settings, or else the quickest quarter of its own cycles in the period); for a mobile robot or humanoid, tasks against the quickest quarter of its own hourly pace. Quality is good parts over all parts from shift sign-offs or linked inspection results, and tasks done first time for a mobile robot or humanoid; without either, OEE is shown without quality and says so.' },
  downtimeCost: { label: 'Downtime cost', unit: '€', how: 'Planned hours the program was not running, not counting hours with no readings, times what the factory says an hour of stopped line costs (Settings). Without that figure: the same hours, times the parts an hour the robot makes while running, times the value of a part (Settings). With several robots it is counted at the last one on the line, like output, since one stopped robot stops the parts that leave the line. It is output not made, not a bill: it leaves out labour and repair costs.' },
  utilisation: { label: 'Utilisation', unit: '%', how: 'Hours running, as a share of every hour in the period, day and night, weekdays and weekends. Planned hours no reading came for are left out; outside them, an hour with no reading counts as not running, since a cell that is switched off sends nothing. The room left on the clock, where uptime is measured against your shifts.' },
};

// Planned and clock hours in [from, to), counted for each robot from its first recorded hour: the time before Halberd
// was watching a robot is not downtime. Hours no reading came for afterwards are taken off by whoever counts them (missing).
const firstOf = ts => ts.length ? Math.min(...ts) : null;
function hoursFrom(from, to, cfg) {
  const h0 = Math.floor(from / HOUR) * HOUR, planned = [];
  for (let h = h0; h < to; h += HOUR) if (plannedAt(h, cfg)) planned.push(h);
  const count = first => {
    if (first == null) return { planned: 0, clock: 0, hours: [] };
    const start = Math.max(h0, Math.floor(first / HOUR) * HOUR);
    const own = planned.filter(h => h >= start);
    return { planned: own.length, hours: own, clock: Math.max(0, Math.ceil((to - start) / HOUR)) };
  };
  return { planned: new Set(planned), count };
}
// The same for each robot, by the shifts that robot works; worked out once for each set of shifts.
function hoursEach(from, to, cfg) { const had = new Map(); return hours => { const own = shiftsFor(hours, cfg); if (!had.has(own)) had.set(own, hoursFrom(from, to, own)); return had.get(own); }; }

// The planned hours no reading came for. What happened in them is not known, so they are neither running nor down.
const missing = (planned, ts) => { const had = new Set(ts.map(x => Math.floor(x / HOUR) * HOUR)); return planned.filter(h => !had.has(h)).length; };

// One robot (or several, added together) over [from, to). cfg from siteSettings(); signoffs from Settings.
// Returns the parts the five numbers are made of, then the numbers. unreadHours: the planned hours no reading came for. They are left out
// of plannedHours and clockHours, and whoever shows a figure says how many there were. A night with no reading stays on the clock: a cell that
// is switched off sends nothing. A robot with no reading in the whole period is not known (headline).
export function tally(robots, { from, to, cfg, partsPerCycle = 1 }) {
  const of = hoursEach(from, to, cfg);
  let plannedHours = 0, clockHours = 0, unreadHours = 0;
  let cycles = 0, running = 0, runningPlanned = 0, idealS = 0, robotsWithData = 0, safetyStops = 0, wh = 0, whKnown = false;
  const restarts = [];
  for (const r of robots) {
    const { planned, count } = of(r.hours), own = [], hs = (r.hours || []).filter(h => { const x = t(h); return h.summary !== null && x >= from && x < to; });
    if (hs.length) robotsWithData++;
    const c = count(firstOf((r.hours || []).map(t))), gone = missing(c.hours, hs.map(t)); plannedHours += c.planned - gone; clockHours += c.clock - gone; unreadHours += gone;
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
  return { safetyStops, restarts, energyKwh: whKnown ? wh / 1000 : null, robots: n, robotsWithData, plannedHours, clockHours, unreadHours, runningHours: running, runningPlannedHours: runningPlanned,
    cycles, parts: cycles * (partsPerCycle || 1), idealSeconds: idealS };
}

// The same tally for mobile robots and humanoids, from their hourly records ({ from, work, done, failed, estop, wh },
// minutes and counts; see fleet.mjs). robots: [{ hours }], one entry a robot. Running is the minutes spent working on
// a task; output is tasks done; quality comes from tasks done first time.
export function fleetTally(robots, { from, to, cfg }) {
  const of = hoursEach(from, to, cfg);
  let plannedHours = 0, clockHours = 0, unreadHours = 0;
  let running = 0, runningPlanned = 0, cycles = 0, good = 0, scrap = 0, idealS = 0, robotsWithData = 0, safetyStops = 0, wh = 0, whKnown = false;
  for (const r of robots) {
    const { planned, count } = of(r.hours), hs = (r.hours || []).filter(h => h.from >= from && h.from < to);
    if (hs.length) robotsWithData++;
    const c = count(firstOf((r.hours || []).map(h => h.from))), gone = missing(c.hours, hs.map(h => h.from)); plannedHours += c.planned - gone; clockHours += c.clock - gone; unreadHours += gone;
    const pace = hs.filter(h => h.work > 0 && h.done + h.failed > 0).map(h => h.work * 60 / (h.done + h.failed));
    const ideal = quantile(pace, 0.25);
    for (const h of hs) {
      const run = (h.work || 0) / 60, n = (h.done || 0) + (h.failed || 0);
      running += run; cycles += h.done || 0; good += h.done || 0; scrap += h.failed || 0; idealS += ideal ? n * ideal : 0; safetyStops += h.estop || 0;
      if (h.wh != null) { wh += h.wh; whKnown = true; }
      if (planned.has(Math.floor(h.from / HOUR) * HOUR)) runningPlanned += run;
    }
  }
  const n = robots.length;
  return { safetyStops, restarts: [], energyKwh: whKnown ? wh / 1000 : null, robots: n, robotsWithData, plannedHours, clockHours, unreadHours,
    runningHours: running, runningPlannedHours: runningPlanned, cycles, parts: cycles, idealSeconds: idealS, good, scrap };
}

// Several tallies added together, so a group of robots of any kind gets its numbers from the same arithmetic.
export function addTallies(list) {
  const out = { safetyStops: 0, restarts: [], energyKwh: null, robots: 0, robotsWithData: 0, plannedHours: 0, clockHours: 0, unreadHours: 0, runningHours: 0, runningPlannedHours: 0, cycles: 0, parts: 0, idealSeconds: 0 };
  for (const x of list) {
    for (const k of ['safetyStops', 'robots', 'robotsWithData', 'plannedHours', 'clockHours', 'unreadHours', 'runningHours', 'runningPlannedHours', 'cycles', 'parts', 'idealSeconds']) out[k] += x[k] || 0;
    out.restarts.push(...(x.restarts || []));
    if (x.energyKwh != null) out.energyKwh = (out.energyKwh || 0) + x.energyKwh;
  }
  return out;
}

const NOT_KNOWN = Object.fromEntries(['output', 'uptime', 'utilisation', 'oee', 'availability', 'performance', 'quality', 'lostHours', 'lostParts', 'downtimeCost', 'safetyStops', 'mtbf', 'mtbfAtLeast', 'mttr', 'energyKwh', 'kwhPerPart',
  'energyCost', 'energyCostPerPart'].map(k => [k, null]).concat([['oeeWithQuality', false], ['restartsSeen', 0]]));
// The five numbers from a tally. quality: { good, scrap } from sign-offs in the period, or null.
export function headline(x, { eurPerPart = null, eurPerStoppedHour = null, quality = null, outputParts = null, eurPerKwh = null } = {}) {
  // No reading from any robot in the period: nothing is known, which is not the same as nothing made.
  if (x.robots > 0 && x.robotsWithData === 0) return { ...NOT_KNOWN, unreadHours: x.unreadHours };
  if (!quality && x.good != null && x.good + x.scrap > 0) quality = { good: x.good, scrap: x.scrap };
  const uptime = x.plannedHours ? Math.min(1, x.runningPlannedHours / x.plannedHours) : null;
  const performance = x.runningHours > 0 && x.idealSeconds > 0 ? Math.min(1, x.idealSeconds / (x.runningHours * 3600)) : null;
  const total = quality ? (+quality.good || 0) + (+quality.scrap || 0) : 0;
  const q = total ? (+quality.good || 0) / total : null;
  const oee = uptime != null && performance != null ? uptime * performance * (q ?? 1) : null;
  const perHour = x.runningHours > 0 ? x.parts / x.runningHours : null;
  const lostHours = Math.max(0, x.plannedHours - x.runningPlannedHours);
  const lostParts = perHour != null ? lostHours * perHour : null;
  return {
    unreadHours: x.unreadHours, output: outputParts ?? x.parts,
    uptime, utilisation: x.clockHours ? Math.min(1, x.runningHours / x.clockHours) : null,
    oee, availability: uptime, performance, quality: q, oeeWithQuality: q != null,
    lostHours, lostParts, downtimeCost: eurPerStoppedHour > 0 ? lostHours * eurPerStoppedHour : lostParts != null && eurPerPart > 0 ? lostParts * eurPerPart : null,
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
// fresh: how fresh its readings are by the one rule (freshness.mjs), where the page uses it: then its words are said.
export function robotState(r, now, fresh = null) {
  const h = (r.hours || []).at(-1);
  if (!h) return { state: 'nodata', label: fresh?.word || STATES.nodata, data: 'missing', at: null };
  const at = Date.parse(h.periodTo || h.periodFrom) / 1000, age = now - at;
  const data = age <= 2 * HOUR ? 'live' : age <= 24 * HOUR ? 'stale' : 'missing';
  if (fresh && (fresh.old || fresh.state === 'closed')) return { state: 'nodata', label: fresh.word, data: fresh.state === 'delayed' ? 'stale' : fresh.old ? 'missing' : 'closed', at };
  if (data === 'missing' && !fresh) return { state: 'nodata', label: STATES.nodata, data, at };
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
