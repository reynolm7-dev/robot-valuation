// Builds the weekly health report from hourly summaries (connected or offline mode), not from raw data.
// Usage: node monitor/weekly.mjs monitor/runs/<site> [--baseline-days 3] [--week-ending 2027-01-21] [--out report.html]
// The folder holds summary-*.json and event-*.json files, from pull.mjs or from the factory's outbox folder, and
// optionally site.json with the factory's shifts (see shifts.mjs and monitor/README.md).
// The baseline is the first few days the monitor ran; the report covers the 7 days to --week-ending (default: the
// latest summary).
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { fromWire, mergeSummaries, JOINTS } from './rules.mjs';
import { renderReport, chart, risingJoint } from './report.mjs';
import { siteSettings, productionByShift, renderProduction } from './shifts.mjs';
import { wearTrend, sparesForecast, renderWear } from './wear.mjs';

const DAY = 86400;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = t => new Date(t * 1000).toISOString().slice(0, 10);
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

export function loadSite(dir) {
  const read = prefix => fs.readdirSync(dir).filter(n => n.startsWith(prefix) && n.endsWith('.json')).sort()
    .map(n => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  const settings = path.join(dir, 'site.json');
  return { hours: read('summary-'), events: read('event-'),
    site: siteSettings(fs.existsSync(settings) ? JSON.parse(fs.readFileSync(settings, 'utf8')) : {}) };
}

export function buildWeekly(dir, { baselineDays = 3, weekEnding } = {}) {
  const { hours, events, site } = loadSite(dir);
  const withData = hours.filter(h => h.summary?.samples);
  if (!withData.length) throw new Error(`no summaries with data in ${dir}`);
  const t = h => Date.parse(h.periodFrom) / 1000;
  const first = t(withData[0]);
  const baseEnd = first + baselineDays * DAY;
  const end = weekEnding ? Date.parse(weekEnding + 'T23:59:59Z') / 1000 : Date.parse(withData.at(-1).periodTo) / 1000;
  const start = Math.max(end - 7 * DAY, baseEnd);
  const base = mergeSummaries(withData.filter(h => t(h) < baseEnd).map(h => fromWire(h.summary)));
  const weekHours = hours.filter(h => t(h) >= start && t(h) < end);
  const now = mergeSummaries(weekHours.filter(h => h.summary?.samples).map(h => fromWire(h.summary)));
  if (!now) throw new Error(`no data after the ${baselineDays}-day baseline, in the week to ${day(end)}`);
  const offline = weekHours.reduce((m, h) => m + (h.agent?.offlineMinutes ?? 0), 0);
  const robot = withData.at(-1).robot;
  const weekEvents = events.filter(e => e.at >= start && e.at < end);

  // One point an hour: that hour's median, over everything recorded up to the end of this week.
  const shown = withData.filter(h => t(h) < end).map(h => ({ at: t(h), s: fromWire(h.summary) })).filter(p => p.s.cycles.length);
  const j = risingJoint(base, now);
  const span = `${Math.round((end - first) / DAY)} days, one point an hour`;
  const charts = [
    chart('Cycle time, seconds (median each hour)', 's', shown.map(p => ({ x: p.at, y: p.s.cycleSeconds })), baseEnd, { fromZero: true, span }),
    chart(`${JOINTS[j]} joint, mean current while moving, amps (median each hour)`, 'A',
      shown.map(p => ({ x: p.at, y: median(p.s.cycles.map(c => c.meanCurrent[j])) })), baseEnd, { span }),
  ];
  const trend = wearTrend(hours, base, end);
  const extra = `${renderProduction(productionByShift(hours, start, end, site), site)}
${renderWear(trend, sparesForecast(trend, site.raw.spares))}
<h2>Stops this week</h2>
${weekEvents.length ? `<div class="tablewrap"><table><tr><th>When (UTC)</th><th>What</th></tr>
${weekEvents.map(e => `<tr><td class="num">${esc(new Date(e.at * 1000).toISOString().slice(0, 16).replace('T', ' '))}</td><td>${esc(e.kind)}</td></tr>`).join('\n')}
</table></div>` : '<p>None recorded.</p>'}`;
  return renderReport({
    robot, base, now, charts, extra, nowLabel: 'This week', title: 'Weekly robot health report',
    recorded: `Week to ${day(end)}: ${now.minutes >= 600 ? `${Math.round(now.minutes / 60)} hours` : now.minutes >= 60 ? `${(now.minutes / 60).toFixed(1)} hours` : `${Math.round(now.minutes)} minutes`} of data. Baseline: ${day(first)} to ${day(baseEnd - 1)}.` +
      (offline >= 1 ? ` The monitor couldn't reach the robot for ${Math.round(offline)} minutes this week.` : ''),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: a, positionals: [dir] } = parseArgs({ allowPositionals: true, options: {
    'baseline-days': { type: 'string', default: '3' }, 'week-ending': { type: 'string' }, out: { type: 'string' } } });
  const out = a.out || path.join(dir, `weekly-${a['week-ending'] || 'latest'}.html`);
  fs.writeFileSync(out, buildWeekly(dir, { baselineDays: +a['baseline-days'], weekEnding: a['week-ending'] }));
  console.log(out);
}
