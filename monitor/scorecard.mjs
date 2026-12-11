// The five headline numbers for a factory, a group of robots or one robot, each with one fixed definition:
// output, uptime, OEE, downtime cost and utilisation. Pure functions over the hourly summaries, so the Home page,
// the scorecard and its drill-downs all give the same number for the same robots and period.
//
// Planned time is the hours inside the site's shifts (Settings); with no shifts set, every hour is planned.
// Every number comes from what the robots recorded and what the site entered. Nothing is estimated from outside.
import { shiftAt } from './shifts.mjs';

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
  let cycles = 0, running = 0, runningPlanned = 0, idealS = 0, robotsWithData = 0;
  for (const r of robots) {
    const own = [], hs = (r.hours || []).filter(h => { const x = t(h); return x >= from && x < to; });
    if (hs.length) robotsWithData++;
    for (const h of hs) for (const c of h.summary?.cycles || []) own.push(Array.isArray(c) ? c[1] : c.seconds);
    const ideal = cfg?.target || quantile(own, 0.25);
    for (const h of hs) {
      const s = h.summary || {}, run = (s.productiveShare || 0) * (s.poweredMinutes || 0) / 60, n = (s.cycles || []).length;
      cycles += n; running += run; idealS += ideal ? n * ideal : 0;
      if (planned.has(Math.floor(t(h) / HOUR) * HOUR)) runningPlanned += run;
    }
  }
  const n = robots.length;
  return { robots: n, robotsWithData, plannedHours: planned.size * n, clockHours: clockHours * n, runningHours: running, runningPlannedHours: runningPlanned,
    cycles, parts: cycles * (partsPerCycle || 1), idealSeconds: idealS };
}

// The five numbers from a tally. quality: { good, scrap } from sign-offs in the period, or null.
export function headline(x, { eurPerPart = null, quality = null, outputParts = null } = {}) {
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
