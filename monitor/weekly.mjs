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
import { siteSettings } from './shifts.mjs';
import { weeklyReport } from './analyse.mjs';


export function loadSite(dir) {
  const read = prefix => fs.readdirSync(dir).filter(n => n.startsWith(prefix) && n.endsWith('.json')).sort()
    .map(n => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  const settings = path.join(dir, 'site.json');
  return { hours: read('summary-'), events: read('event-'),
    site: siteSettings(fs.existsSync(settings) ? JSON.parse(fs.readFileSync(settings, 'utf8')) : {}) };
}

export function buildWeekly(dir, opts = {}) {
  return weeklyReport(loadSite(dir), opts);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: a, positionals: [dir] } = parseArgs({ allowPositionals: true, options: {
    'baseline-days': { type: 'string', default: '3' }, 'week-ending': { type: 'string' }, out: { type: 'string' } } });
  const out = a.out || path.join(dir, `weekly-${a['week-ending'] || 'latest'}.html`);
  fs.writeFileSync(out, buildWeekly(dir, { baselineDays: +a['baseline-days'], weekEnding: a['week-ending'] }));
  console.log(out);
}
