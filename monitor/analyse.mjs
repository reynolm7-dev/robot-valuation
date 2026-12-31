// Everything Halberd works out about one robot, from its hourly summaries and stop windows. Pure functions, no I/O:
// weekly.mjs uses them for the weekly report, and the website's app runs the same code in the browser.
//   hours:  hourly summary files ({ periodFrom, periodTo, robot, summary, findings })
//   events: stop windows ({ at, kind, robot, samples })
//   site:   siteSettings(raw) from shifts.mjs
import { fromWire, mergeSummaries, findings, JOINTS } from './rules.mjs';
import { renderReport, chart, risingJoint } from './render.mjs';
import { productionByShift, renderProduction } from './shifts.mjs';
import { wearTrend, sparesForecast, renderWear, wearVerdict } from './wear.mjs';
import { stopStory, renderStops, stopsFinding } from './stops.mjs';
import { energy, renderEnergy } from './energy.mjs';
import { features, riskScore } from './risk.mjs';
import { renderNotes } from './notes.mjs';

const DAY = 86400;
const day = t => new Date(t * 1000).toISOString().slice(0, 10);
// A typed array sorts numbers without a comparator call per pair.
const median = a => { const s = Float64Array.from(a).sort(), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const t = h => Date.parse(h.periodFrom) / 1000;

// The baseline (first `baselineDays` of data) and the 7 days to `weekEnding` (a date, default: the latest data).
export function analyseRobot({ hours, events = [], site }, { baselineDays = 3, weekEnding, ageYears = null } = {}) {
  const withData = hours.filter(h => h.summary?.samples).sort((a, b) => t(a) - t(b));
  if (!withData.length) return null;
  const first = t(withData[0]);
  const baseEnd = first + baselineDays * DAY;
  const end = weekEnding ? Date.parse(weekEnding + 'T23:59:59Z') / 1000 : Date.parse(withData.at(-1).periodTo ?? withData.at(-1).periodFrom) / 1000;
  const start = Math.max(end - 7 * DAY, baseEnd);
  const base = mergeSummaries(withData.filter(h => t(h) < baseEnd).map(h => fromWire(h.summary)));
  const weekHours = hours.filter(h => t(h) >= start && t(h) < end);
  const now = mergeSummaries(weekHours.filter(h => h.summary?.samples).map(h => fromWire(h.summary)));
  const robot = withData.at(-1).robot ?? {};
  const weekEvents = events.filter(e => e.at >= start && e.at < end).sort((a, b) => a.at - b.at);
  const offline = weekHours.reduce((m, h) => m + (h.agent?.offlineMinutes ?? 0), 0);
  const latest = withData.at(-1);
  if (!now) return { robot, first, baseEnd, end, start, base, now: null, latest, learning: true };
  const trend = wearTrend(hours, base, end);
  const spares = sparesForecast(trend, site.raw.spares ?? []);
  const production = productionByShift(hours, start, end, site);
  const power = energy(now, { priceEurPerKwh: site.raw.priceEurPerKwh, partsPerCycle: site.partsPerCycle, base });
  const stops = weekEvents.map(e => ({ ...stopStory(e), id: e.id ?? null }));
  const risk = riskScore(features({ trend, now, ageYears }));
  // One point a day for the charts: that day's median.
  const days = new Map();
  for (const h of withData) { if (t(h) >= end) continue; const d = Math.floor(t(h) / DAY) * DAY; if (!days.has(d)) days.set(d, []); days.get(d).push(...fromWire(h.summary).cycles); }
  const daily = [...days.entries()].filter(([, c]) => c.length).sort((a, b) => a[0] - b[0]);
  const j = risingJoint(base, now);
  const charts = {
    joint: j,
    cycle: daily.map(([d, c]) => ({ x: d, y: median(c.map(x => x.seconds)) })),
    current: daily.map(([d, c]) => ({ x: d, y: median(c.map(x => x.meanCurrent[j]).filter(v => v != null)) })).filter(p => p.y != null),
  };
  return { robot, first, baseEnd, start, end, base, now, latest, findings: findings(base, now).map(f => f.check === 'Safety stops' ? stopsFinding(f, stops, site?.raw?.causes || {}) : f), trend, spares, production, power,
    stops, risk, charts, offline, learning: end - first < (baselineDays + 1) * DAY };
}

// The weekly report as one HTML page.
export function weeklyReport(data, opts = {}) {
  const a = analyseRobot(data, opts);
  if (!a) throw new Error('no summaries with data');
  if (!a.now) throw new Error(`no data after the ${opts.baselineDays ?? 3}-day baseline, in the week to ${day(a.end)}`);
  const { site } = data;
  const span = `${Math.round((a.end - a.first) / DAY)} days, one point a day`;
  const charts = [
    chart('Cycle time, seconds (median each day)', 's', a.charts.cycle, a.baseEnd, { fromZero: true, span }),
    chart(`${JOINTS[a.charts.joint]} joint, mean current while moving, amps (median each day)`, 'A', a.charts.current, a.baseEnd, { span }),
  ];
  const extra = `${renderProduction(a.production, site)}
${renderWear(a.trend, a.spares)}
${renderEnergy(a.power, site.raw.priceEurPerKwh)}
${renderStops(a.stops, site.timezone, site.raw.causes || {})}
${renderNotes(site.raw.notes || [], a.robot.serial, a.start, a.end, site.timezone)}`;
  const n = a.now.minutes;
  return renderReport({
    robot: { ...a.robot, name: site.raw.robots?.[a.robot.serial]?.name || a.robot.name }, base: a.base, now: a.now, charts, extra, nowLabel: 'This week', title: opts.title || 'Weekly robot health report', list: a.findings,
    verdict: wearVerdict(a.trend, a.spares),
    recorded: `Week to ${day(a.end)}: ${n >= 600 ? `${Math.round(n / 60)} hours` : n >= 60 ? `${(n / 60).toFixed(1)} hours` : `${Math.round(n)} minutes`} of data. Baseline: ${day(a.first)} to ${day(a.baseEnd - 1)}.` +
      (a.offline >= 1 ? ` The monitor couldn't reach the robot for ${Math.round(a.offline)} minutes this week.` : ''),
  });
}

// Splits a site's files by robot serial (a site can have several robots, each with its own monitor).
export function byRobot(hours, events = []) {
  const robots = new Map();
  const key = x => x.robot?.serial || x.robot?.model || 'robot';
  for (const h of hours) { const k = key(h); if (!robots.has(k)) robots.set(k, { serial: k, robot: h.robot ?? {}, hours: [], events: [] }); robots.get(k).hours.push(h); robots.get(k).robot = h.robot ?? robots.get(k).robot; }
  for (const e of events) robots.get(key(e))?.events.push(e);
  return [...robots.values()];
}
