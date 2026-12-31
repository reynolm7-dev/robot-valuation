// Downloads a site's uploads from Supabase into monitor/runs/<site>/, for weekly.mjs. Halberd's side only.
// Needs SUPABASE_URL and SUPABASE_SECRET_KEY (the sb_secret_... key, or an older service_role key) in the environment,
// from Supabase, Project Settings, API Keys. Never commit it or put it on a factory PC: it bypasses every security rule.
//   node monitor/pull.mjs --site cell-3
// Offline mode: copy the factory's outbox folder in instead:
//   node monitor/pull.mjs --site cell-3 --from D:\halberd\data\outbox
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { keyHeaders } from './outbox.mjs';

const { values: a } = parseArgs({ options: { site: { type: 'string' }, from: { type: 'string' }, out: { type: 'string' } } });
if (!a.site) { console.error('Pass --site <name>'); process.exit(1); }
const dir = a.out || path.join('monitor/runs', a.site.replace(/[^\w.-]/g, '_'));
fs.mkdirSync(dir, { recursive: true });
const OK = /^(summary|event|status)-[A-Za-z0-9._-]+\.json$/;

if (a.from) {
  let n = 0;
  for (const name of fs.readdirSync(a.from).filter(x => OK.test(x))) {
    if (!fs.existsSync(path.join(dir, name))) { fs.copyFileSync(path.join(a.from, name), path.join(dir, name)); n++; }
  }
  console.log(`${n} new files copied to ${dir}`);
} else {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, ''), key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY'); process.exit(1); }
  const get = async q => {
    const r = await fetch(`${url}/rest/v1/${q}`, { headers: keyHeaders(key, { 'User-Agent': 'halberd-monitor' }) });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${await r.text()}`);
    return r.json();
  };
  const [site] = await get(`monitor_sites?name=eq.${encodeURIComponent(a.site)}&select=id,settings`);
  if (!site) { console.error(`No site called ${a.site}`); process.exit(1); }
  // The register and the names people gave their robots, for weekly.mjs. A site whose database has no register yet has no such table.
  const links = await get(`monitor_machine_links?site_id=eq.${site.id}&select=machine_id,source,name,from:from_at,to:to_at,wrong&order=id&limit=1000`)
    .catch(e => { if (/PGRST205|HTTP 404/.test(e.message)) return null; throw e; });
  const machines = links ? await get(`monitor_machines?site_id=eq.${site.id}&select=id,name,alias&order=n&limit=1000`) : [];
  if (links?.length === 1000 || machines.length === 1000) throw new Error('more than one page of the register: read it in pages before trusting a report');
  const sec = v => v == null ? null : Math.floor(Date.parse(v) / 1000);
  fs.writeFileSync(path.join(dir, 'register.json'), JSON.stringify({ robots: site.settings?.robots || {},
    machines: machines.map(m => ({ ...m, links: links.filter(l => l.machine_id === m.id).map(l => ({ ...l, from: sec(l.from), to: sec(l.to) })) })) }, null, 1));
  const cursorFile = path.join(dir, '.pulled');
  let last = fs.existsSync(cursorFile) ? +fs.readFileSync(cursorFile, 'utf8') : 0, n = 0;
  for (;;) {
    const rows = await get(`monitor_uploads?site_id=eq.${site.id}&id=gt.${last}&select=id,name,body&order=id&limit=200`);
    for (const r of rows) if (OK.test(r.name)) { fs.writeFileSync(path.join(dir, r.name), JSON.stringify(r.body)); n++; }
    if (!rows.length) break;
    last = rows.at(-1).id;
    fs.writeFileSync(cursorFile, String(last));
  }
  console.log(`${n} new files in ${dir}`);
}
