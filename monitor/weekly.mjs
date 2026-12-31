// Builds the weekly health report from hourly summaries (connected or offline mode), not from raw data.
// Usage: node monitor/weekly.mjs monitor/runs/<site> [--baseline-days 3] [--week-ending 2027-01-21] [--out report.html]
// The folder holds summary-*.json and event-*.json files, from pull.mjs or from the factory's outbox folder, and
// optionally site.json with the factory's shifts (see shifts.mjs and monitor/README.md). register.json, also from pull.mjs, is
// the site's register of machines and its names for its robots: a robot with a new controller keeps one report.
// One report a robot. A site with several gets a file each, with the robot's serial number in the file's name.
// The baseline is the first few days the monitor ran; the report covers the 7 days to --week-ending (default: the
// latest summary).
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { siteSettings } from './shifts.mjs';
import { weeklyReport, byRobot } from './analyse.mjs';
import { placeReadings } from './register.mjs';

export function loadSite(dir) {
  const read = prefix => fs.readdirSync(dir).filter(n => n.startsWith(prefix) && n.endsWith('.json')).sort()
    .map(n => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  const json = name => { const f = path.join(dir, name); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; };
  const { machines = [], robots = {} } = json('register.json');
  return { ...placeReadings(machines, { hours: read('summary-'), events: read('event-') }), site: siteSettings({ robots, ...json('site.json') }) };
}

// Every robot's report. skipped: robots with nothing to report yet, and why. waiting: hours sent under a name nobody has linked to
// a machine on the register, so in no report.
export function buildReports(dir, opts = {}) {
  const { hours, events, site, aside } = loadSite(dir), reports = [], skipped = [];
  for (const r of byRobot(hours, events)) {
    try { reports.push({ serial: r.serial, html: weeklyReport({ hours: r.hours, events: r.events, site }, opts) }); }
    catch (e) { skipped.push({ serial: r.serial, why: e.message }); }
  }
  return { reports, skipped, waiting: aside.length, names: [...new Set(aside.map(h => h.robot?.serial || 'no name'))] };
}

// The report of a site with one robot.
export function buildWeekly(dir, opts = {}) {
  const { reports, skipped } = buildReports(dir, opts), n = reports.length + skipped.length;
  if (n > 1) throw new Error(`${n} robots here: use buildReports`);
  if (!reports.length) throw new Error(skipped[0]?.why || 'no summaries with data');
  return reports[0].html;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: a, positionals: [dir] } = parseArgs({ allowPositionals: true, options: {
    'baseline-days': { type: 'string', default: '3' }, 'week-ending': { type: 'string' }, out: { type: 'string' } } });
  const out = a.out || path.join(dir, `weekly-${a['week-ending'] || 'latest'}.html`);
  const { reports, skipped, waiting, names } = buildReports(dir, { baselineDays: +a['baseline-days'], weekEnding: a['week-ending'] });
  const many = reports.length + skipped.length > 1;
  for (const r of reports) {
    const file = many ? out.replace(/(\.html?)?$/i, x => `-${r.serial.replace(/[^\w.-]/g, '_')}${x || '.html'}`) : out;
    fs.writeFileSync(file, r.html);
    console.log(file);
  }
  for (const s of skipped) console.error(`No report for ${s.serial}: ${s.why}`);
  if (waiting) console.log(`${waiting} hourly summaries from ${names.join(', ')} are not in any report: nobody has linked that name to a machine. Do it in the app, under Readers.`);
  if (!reports.length) process.exitCode = 1;
}
