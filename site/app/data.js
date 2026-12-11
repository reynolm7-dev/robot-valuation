// Where the app's data comes from: the signed-in user's sites in Supabase, or the simulated demo factory.
// Both give the same shape, so every page works the same way on either:
//   { id, name, demo, settings (raw site.json), hours, events, reports: [{ id, title, week_ending }], alerts, repairs }
import { rest, rpc } from './api.js';
import { demoSite, FACTORIES } from './engine/demo-site.js';
import { weeklyReport, byRobot } from './engine/analyse.js';
import { siteSettings } from './engine/shifts.js';

const DAY = 86400e3;

// ---- Demo ------------------------------------------------------------------------------------------------------
// Three demo sites: the machine shop (?demo=1), a packing site (?demo=packing) and a welding shop (?demo=welding).
export const DEMOS = Object.entries(FACTORIES).map(([id, f]) => ({ id, label: f.label }));
const made = new Map();
export function demoData(factory = 'shop') {
  if (!FACTORIES[factory]) factory = 'shop';
  if (made.has(factory)) return made.get(factory);
  const d = demoSite({ factory });
  let demo;
  const reports = [];
  const site = siteSettings(d.settings);
  // The last three full weeks (Monday to Sunday, UTC), one report per robot.
  const sunday = new Date(); sunday.setUTCHours(0, 0, 0, 0); sunday.setUTCDate(sunday.getUTCDate() - ((sunday.getUTCDay() + 7) % 7 || 7));
  const robots = byRobot(d.hours, d.events);
  for (let w = 0; w < 3; w++) {
    const end = new Date(sunday.getTime() - w * 7 * DAY).toISOString().slice(0, 10);
    for (const r of robots) {
      const name = d.settings.robots?.[r.serial]?.name || r.serial;
      reports.push({ id: `${end}|${r.serial}`, title: `${name}, weekly health report`, week_ending: end,
        html: () => weeklyReport({ hours: r.hours, events: r.events, site: siteSettings(demo.settings) }, { weekEnding: end }) });
    }
  }
  // Alerts go out for the same checks as on a real site: joint current, joint temperature, safety stops.
  const alerts = d.hours.flatMap(h => (h.findings || []).filter(f => f.level === 'act' && /joint current|temperature|Safety stops/.test(f.check)).map(f => ({ at: h.periodFrom, robot: h.robot.serial, check: f.check })));
  demo = { id: factory === 'shop' ? 'demo' : `demo-${factory}`, factory, name: d.name, demo: true, machines: d.machines, settings: { ...structuredClone(d.settings), causes: demoCauses(), reasons: demoReasons(factory) }, hours: d.hours, events: d.events, reports,
    alerts: dedupeAlerts(alerts, d.settings), repairs: d.repairs, partsCsv: factory === 'shop' ? d.partsCsv : null, qualityCsv: factory === 'shop' ? d.qualityCsv : null };
  made.set(factory, demo);
  return demo;
}
function dedupeAlerts(list, settings) {
  const seen = new Set(), out = [];
  for (const a of list) { const k = `${a.robot}|${a.check}|${a.at.slice(0, 10)}`; if (seen.has(k)) continue; seen.add(k);
    out.push({ subject: `Act now: ${settings.robots?.[a.robot]?.name || a.robot}, ${a.check.toLowerCase()}`, sent_at: a.at }); }
  return out.reverse().slice(0, 10);
}

// ---- Supabase ----------------------------------------------------------------------------------------------------
export const listSites = () => rest('monitor_sites?select=id,name,active,settings&order=name');

async function all(path, page = 1000) {
  const out = [];
  for (let offset = 0; ; offset += page) {
    const rows = await rest(`${path}&limit=${page}&offset=${offset}`);
    out.push(...rows);
    if (rows.length < page || out.length >= 20000) return out;
  }
}

export async function loadSite(site, { days = 42 } = {}) {
  const since = new Date(Date.now() - days * DAY).toISOString();
  const recent = new Date(Date.now() - 14 * DAY).toISOString();
  const [hours, events, reports, alerts] = await Promise.all([
    all(`monitor_uploads?site_id=eq.${site.id}&kind=eq.summary&received_at=gte.${since}&select=body&order=id`),
    rest(`monitor_uploads?site_id=eq.${site.id}&kind=eq.event&received_at=gte.${recent}&select=id,body&order=id.desc&limit=40`),
    rest(`monitor_reports?site_id=eq.${site.id}&select=id,title,week_ending&order=week_ending.desc&limit=30`),
    rest(`monitor_alerts?site_id=eq.${site.id}&select=subject,sent_at&order=sent_at.desc&limit=10`),
  ]);
  return { id: site.id, name: site.name, demo: false, active: site.active, settings: site.settings || {},
    hours: hours.map(r => r.body).filter(b => b?.periodFrom), events: events.map(r => ({ ...r.body, id: r.id })).filter(e => e?.at),
    reports, alerts, repairs: site.settings?.repairs || {}, machines: [] };
}

export async function reportHtml(data, id) {
  const local = data.reports.find(r => r.id === id && r.html);       // demo reports and 'this week so far', made here
  if (local) return local.html();
  const [r] = await rest(`monitor_reports?id=eq.${+id}&select=html`);
  if (!r) throw new Error('That report is no longer available.');
  return r.html;
}

export async function saveSettings(data, raw) {
  siteSettings(raw);                       // throws a clear message on bad shifts or time zone
  if (!data.demo) await rpc('monitor_save_settings', { p_site: data.id, p_settings: raw });
  data.settings = raw;
}

// Causes found for stops, kept in the site settings so the app and the reports show them ({ [stopId]: { text, at } }).
// In the demo they're kept in this browser, so they survive a reload. At most 50 are kept, newest first.
const CAUSES = 'halberd.demo.causes';
function demoCauses() { try { return JSON.parse(localStorage.getItem(CAUSES)) || {}; } catch { return {}; } }
// Why the program wasn't running, one hour at a time ({ [serial]: { [hour start]: reason index } }), in the site
// settings. Hours older than 8 days are dropped so the settings stay small. In the demo they're kept in this browser.
const REASONS_KEY = f => `halberd.demo.reasons.${f}`;
function demoReasons(f) { try { return JSON.parse(localStorage.getItem(REASONS_KEY(f))); } catch { return null; } }
export async function saveReason(data, serial, hourFrom, index) {
  const cut = Math.floor(Date.now() / 1000) - 8 * 86400, all = structuredClone(data.settings.reasons || {}), mine = all[serial] || {};
  if (index == null) delete mine[hourFrom]; else mine[hourFrom] = index;
  all[serial] = Object.fromEntries(Object.entries(mine).filter(([k]) => +k >= cut || data.demo));
  const raw = { ...data.settings, reasons: all };
  if (data.demo) { try { localStorage.setItem(REASONS_KEY(data.factory), JSON.stringify(all)); } catch { /* private window */ } data.settings = raw; return; }
  await saveSettings(data, raw);
}
export async function saveCause(data, id, text) {
  const causes = { ...(data.settings.causes || {}) }, t = String(text || '').trim().slice(0, 160);
  if (t) causes[id] = { text: t, at: Math.floor(Date.now() / 1000) }; else delete causes[id];
  const raw = { ...data.settings, causes: Object.fromEntries(Object.entries(causes).sort((a, b) => b[1].at - a[1].at).slice(0, 50)) };
  if (data.demo) { try { localStorage.setItem(CAUSES, JSON.stringify(raw.causes)); } catch { /* private window: lasts until reload */ } data.settings = raw; return; }
  await saveSettings(data, raw);
}

// Alerts to chat and work orders. Mirrors monitor_hook_host and monitor_chat_kind in supabase/alerts.sql.
export function hookHost(url) {
  const u = String(url || '').trim(), m = /^https:\/\/([A-Za-z0-9.-]+)(:[0-9]+)?(\/|$)/.exec(u);
  if (!m || u.length > 500) return null;
  const h = m[1].toLowerCase();
  return /^(localhost|[0-9.]+|.*\.local|.*\.internal)$/.test(h) ? null : h;
}
export function chatKind(url) {
  const h = hookHost(url);
  if (!h) return null;
  if (h === 'hooks.slack.com') return 'slack';
  if (h === 'chat.googleapis.com') return 'gchat';
  if (/(\.webhook\.office\.com|\.logic\.azure\.com|\.powerplatform\.com)$/.test(h)) return 'teams';
  return null;
}
// What Halberd posts: the chat message and the work order body, the same as the database sends.
export function hookPayloads(chat, subject, text, detail = {}) {
  const kind = chatKind(chat), msg = `${subject.slice(0, 150)}\n${text.slice(0, 2500)}`;
  const chatBody = kind === 'teams' ? { type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', content: {
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4', body: [
      { type: 'TextBlock', text: subject.slice(0, 150), weight: 'Bolder', wrap: true }, { type: 'TextBlock', text: text.slice(0, 2500), wrap: true }] } }] }
    : kind ? { text: msg } : null;
  return { kind, chatBody, workOrder: { source: 'Halberd', event: 'act_now', title: subject.slice(0, 150), description: text.slice(0, 4000), priority: 'high', ...detail } };
}
export const testHooks = data => rpc('monitor_test_hooks', { p_site: data.id });
// API keys for other systems. The key comes back once, when it is made.
export const listApiKeys = data => rpc('monitor_list_api_keys', { p_site: data.id });
export const createApiKey = (data, name, scope) => rpc('monitor_create_api_key', { p_site: data.id, p_name: name, p_scope: scope });
export const revokeApiKey = id => rpc('monitor_revoke_api_key', { p_id: id });

export const createSite = name => rpc('monitor_create_my_site', { p_name: name });
