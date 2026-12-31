// Publishes a weekly report to a site's online view (supabase/online.sql). Halberd's side only.
// Needs SUPABASE_URL and SUPABASE_SECRET_KEY in the environment, as pull.mjs does. Never commit the key.
//   node monitor/publish.mjs --site cell-3 --file monitor/runs/cell-3/weekly-latest.html --week-ending 2027-01-21
// Publishing the same title and week again replaces that report. The default title carries the robot's serial, read
// from the report, so two robots on one site don't overwrite each other's week (the table keys on site, title, week).
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { keyHeaders } from './outbox.mjs';

const { values: a } = parseArgs({ options: { site: { type: 'string' }, file: { type: 'string' }, 'week-ending': { type: 'string' },
  title: { type: 'string' } } });
if (!a.site || !a.file || !/^\d{4}-\d{2}-\d{2}$/.test(a['week-ending'] ?? '')) {
  console.error('Usage: node monitor/publish.mjs --site <name> --file <report.html> --week-ending YYYY-MM-DD'); process.exit(1);
}
const url = process.env.SUPABASE_URL?.replace(/\/$/, ''), key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY'); process.exit(1); }
const call = async (q, init = {}) => {
  const r = await fetch(`${url}/rest/v1/${q}`, { ...init, headers: keyHeaders(key, { 'User-Agent': 'halberd-monitor', 'Content-Type': 'application/json', ...init.headers }) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};
const [site] = await call(`monitor_sites?name=eq.${encodeURIComponent(a.site)}&select=id`);
if (!site) { console.error(`No site called ${a.site}`); process.exit(1); }
const html = fs.readFileSync(a.file, 'utf8');
const serial = html.match(/<meta name="halberd-robot" content="([^"]+)">/)?.[1] || html.match(/serial ([A-Za-z0-9-]+)/)?.[1];
a.title ??= serial ? `Weekly robot health report, serial ${serial}` : 'Weekly robot health report';
await call('monitor_reports?on_conflict=site_id,title,week_ending', { method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  body: JSON.stringify({ site_id: site.id, title: a.title, week_ending: a['week-ending'], html }) });
console.log(`Published "${a.title}" for the week to ${a['week-ending']} to ${a.site}`);
