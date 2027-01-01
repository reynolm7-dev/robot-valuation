// Where the app's data comes from: the signed-in user's sites in Supabase, or the simulated demo factory.
// Both give the same shape, so every page works the same way on either:
//   { id, name, demo, settings (raw site.json), hours, events, reports: [{ id, title, week_ending }], alerts, repairs }
import { rest, rpc, plain } from './api.js';
import { demoSite, FACTORIES, demoFacts, withExamples } from './engine/demo-site.js';
import { weeklyReport, byRobot } from './engine/analyse.js';
import { siteSettings } from './engine/shifts.js';
import { noteSignals } from './engine/notes.js';
import { turns, onto } from './engine/turns.js';
import { placeReadings } from './engine/register.js';

const DAY = 86400e3;

// ---- Demo ------------------------------------------------------------------------------------------------------
// Three demo sites: the machine shop (?demo=1), a packing site (?demo=packing) and a welding shop (?demo=welding).
export const DEMOS = Object.entries(FACTORIES).map(([id, f]) => ({ id, label: f.label }));
const made = new Map();
// ?demo=1&fresh opens the demo as a first visitor sees it: what was approved, noted or added to that demo in this browser goes.
// The word then leaves the address, so a reload keeps what is done next. Only ever the demo's own keys: nothing of a real site.
export function freshDemo(factory = 'shop') {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('halberd.demo.') && (k.endsWith(`.${factory}`) || factory === 'shop' && k === CAUSES) || k === `hb-threads:demo-${factory}`) localStorage.removeItem(k); } catch { /* no storage: nothing was kept */ }
  const q = new URLSearchParams(location.search); q.delete('fresh'); history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
}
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
  demo = { id: factory === 'shop' ? 'demo' : `demo-${factory}`, factory, name: d.name, demo: true, machines: d.machines, fleet: d.fleet, settings: { ...structuredClone(d.settings), causes: demoCauses(), reasons: demoReasons(factory), jobs: demoKept(factory, 'jobs') || d.settings.jobs || [], signoffs: demoKept(factory, 'signoffs') || [], todo: demoKeptObj(factory, 'todo'), rules: demoKept(factory, 'rules') || DEMO_RULES, fixes: withExamples(demoKept(factory, 'fixes'), d.fixes), notes: demoKept(factory, 'notes') || demoNotes(d), work: withExamples(demoKept(factory, 'work'), d.work), findings: withExamples(demoKept(factory, 'findings'), d.findings), facts: demoKept(factory, 'facts') || demoFacts(factory, Math.max(...d.hours.map(h => Date.parse(h.periodFrom) / 1000)) + 3600) }, activity: demoKept(factory, 'activity') || [], hours: d.hours, events: d.events, reports,
    alerts: dedupeAlerts(alerts, d.settings), repairs: d.repairs, partsCsv: factory === 'shop' ? d.partsCsv : null, qualityCsv: factory === 'shop' ? d.qualityCsv : null };
  made.set(factory, demo);
  // A register someone changed in this browser. One nobody touched links every robot to its own serial number, so nothing would move.
  const kept = demoKept(factory, 'register'); if (kept) placeSite(demo, kept);
  return demo;
}
// Notes people left in the demo machine shop: two on Cell 1's gripper as it slows this week, so the Notes page offers
// a rule, and one on Cell 2. Each is pinned with the signals Halberd measured around then, as a real note would be.
function demoNotes(d) {
  if (d.factory !== 'shop') return [];
  const hoursOf = s => d.hours.filter(h => h.robot.serial === s), end = Math.max(...d.hours.map(h => Date.parse(h.periodFrom) / 1000));
  const at = (s, daysAgo, hour) => { const t = Math.floor((end - daysAgo * 86400) / 86400) * 86400 + hour * 3600 + 1200;
    return hoursOf(s).map(h => Date.parse(h.periodFrom) / 1000).filter(x => x <= t).at(-1) + 1200; };
  return [
    ['20235300101', 1, 10, 'Gripper hisses on the first picks after a stop. Air line fitting by the valve feels loose.', 'Maintenance'],
    ['20235300102', 4, 15, 'Shoulder warm to the touch on the late shift. Smells of grease near the base.', 'Cell lead'],
    ['20235300101', 3, 7, 'Slow to close on the lathe chuck first thing. Sounds like it is hissing.', 'Night shift'],
  ].map(([s, days, hour, text, by], k) => { const t = at(s, days, hour); return { id: `demo-note-${k}`, subject: `robot:${s}`, text, by, at: t, signals: noteSignals(hoursOf(s), t) }; });
}
const KEPT = (f, k) => `halberd.demo.${k}.${f}`;
// Two rules the demo starts with, so the Rules page and the to-dos they add can be seen.
const DEMO_RULES = [
  { id: 'demo0001', name: 'Slow grip to maintenance', on: true, when: { type: 'check', check: 'Grip time', level: 'act' }, if: {}, then: [{ type: 'todo', who: 'Maintenance' }, { type: 'note' }] },
  { id: 'demo0002', name: 'Joint current to a work order', on: true, when: { type: 'check', check: 'Joint current', level: 'watch' }, if: {}, then: [{ type: 'workorder' }, { type: 'note' }] },
  { id: 'demo0003', name: 'Safety stops to chat', on: true, when: { type: 'check', check: 'Safety stops', level: 'watch' }, if: {}, then: [{ type: 'chat' }] },
];
function demoKeptObj(f, k) { try { const v = JSON.parse(localStorage.getItem(KEPT(f, k))); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function demoKept(f, k) { try { const v = JSON.parse(localStorage.getItem(KEPT(f, k))); return Array.isArray(v) ? v : null; } catch { return null; } }
// Customer jobs and shift sign-offs, kept in the site settings with the rest (at most 30 jobs and 60 sign-offs, so the
// settings stay small). In the demo they're kept in this browser.
const LISTS = { jobs: 30, signoffs: 60, rules: 20, fixes: 30, notes: 100, work: 60, facts: 60, findings: 40 };
// Saves go one after another (inTurn). A press that changes a list gives a function: it gets the list as the save before it left it,
// and returns the new one, or null when there is nothing to save after all. Resolves whether anything was saved.
const inTurn = turns();
// Whether a save is waiting or on its way, so leaving would lose it; and a wait until those have ended, which says whether all were saved.
export const saving = inTurn.busy, saved = async () => { const n = inTurn.failed(); await inTurn(() => {}); return inTurn.failed() === n; };
// Half a minute without an answer is no answer: a save or a line in the log is given up, so it holds nothing up.
const limit = () => AbortSignal.timeout(30000);
export const saveList = (data, key, list, note = null, subject = null) => saveLists(data, typeof list === 'function' ? s => { const l = list(s[key] || []); return l && { [key]: l }; } : { [key]: list }, note, subject);
// Several lists saved as one change ({ [key]: list }, or a function of the settings), so a repair and the task it closes can't come apart.
export async function saveLists(data, lists, note = null, subject = null) {
  const saved = await inTurn(async () => {
    if (!__TEAM__ || data.demo) return keepLists(data, typeof lists === 'function' ? lists(data.settings) : lists);
    let rest; const own = await doWork(data, s => { const l = typeof lists === 'function' ? lists(s) : lists; rest = l && without(l); return l && OWN.some(k => l[k]) ? l : null; });
    return (rest && Object.keys(rest).length ? await keepLists(data, rest) : false) || own;
  });
  if (saved) await logActivity(data, note, subject);
  return saved;
}
// Answers, tasks and repairs. With the roles built in (__TEAM__), a real site keeps each in a row of its own (supabase/work.sql): what is
// sent is what the press did (engine/acts.js), never the list, and the database says whether this person may.
const OWN = ['work', 'findings', 'fixes'], without = s => { const { work, findings, fixes, ...rest } = s; return rest; };
const ownLists = data => rpc('monitor_list_work', { p_site: data.id }, limit());
const putOwn = (data, { work, findings, fixes, ...head }) => { data.own = head; data.settings = { ...data.settings, work, findings, fixes }; };
async function doWork(data, change) {
  const [{ actsFrom }, { sayWhoSaved }] = await Promise.all([import('./engine/acts.js'), import('./engine/records.js')]);
  for (let again = false; ; again = true) {
    const was = data.settings, next = change(was), acts = next && actsFrom(was, { ...was, ...next }, data.before);
    if (!next) return false;
    if (!acts.length) return true;
    const p_acts = acts.map(a => ({ ...a, rev: data.own.revs[`${a.in} ${a.id}`] }));
    try { putOwn(data, await rpc('monitor_do_work', { p_site: data.id, p_acts, p_seen: data.own.seen }, limit())); }
    catch (e) {
      if (again || !/^changed by /.test(e.message)) throw sayWhoSaved(plain(e));
      putOwn(data, await ownLists(data).catch(x => { throw plain(x); })); continue;   // someone was first: once more, on what stands now
    }
    // Each row as it was before this press, so that Undo is known as taking it back.
    data.before ||= new Map(); for (const l of OWN) for (const x of was[l] || []) if (data.settings[l].find(y => y.id === x.id && JSON.stringify(y) !== JSON.stringify(x))) data.before.set(x.id, x);
    return true;
  }
}
async function keepLists(data, lists) {
  if (!lists) return false;
  const raw = { ...data.settings };
  for (const [key, list] of Object.entries(lists)) { if (!LISTS[key]) throw new Error(`Unknown list ${key}`); raw[key] = list.slice(0, LISTS[key]); }
  if (data.demo) { for (const key of Object.keys(lists)) try { localStorage.setItem(KEPT(data.factory, key), JSON.stringify(raw[key])); } catch { /* private window */ } data.settings = raw; }
  else await keep(data, raw);
  return true;
}
// The activity log: who changed what, and the comments people leave on a robot, a job or the site, newest first
// (supabase/activity.sql). The server records who and when; no one can edit an entry, and only its author can delete a
// comment. A change is saved even if noting it fails. In the demo it is all kept in this browser.
// subject: 'robot:<serial>', 'job:<id>' or 'site', so the entry shows on that record's timeline.
const ACTIVITY_LIMIT = 300;
function keepDemoActivity(data, list) {
  data.activity = list.slice(0, ACTIVITY_LIMIT);
  try { localStorage.setItem(KEPT(data.factory, 'activity'), JSON.stringify(data.activity)); } catch { /* private window */ }
}
const reloadActivity = async (data, signal) => { data.activity = await rpc('monitor_site_activity', { p_site: data.id, p_limit: ACTIVITY_LIMIT }, signal); };
export async function logActivity(data, what, subject = null) {
  if (!what) return;
  what = String(what).trim().slice(0, 120);
  if (data.demo) return keepDemoActivity(data, [{ at: Math.floor(Date.now() / 1000), who: 'You', what, kind: 'change', subject }, ...(data.activity || [])]);
  try { await rpc('monitor_log_activity', { p_site: data.id, p_what: what, p_subject: subject }, limit()); await reloadActivity(data, limit()); }
  catch { /* the change itself is saved */ }
}
export async function addComment(data, subject, text) {
  const what = String(text || '').trim();
  if (!what) throw new Error('Write a comment first.');
  if (what.length > 500) throw new Error('A comment can be up to 500 characters.');
  if (data.demo) return keepDemoActivity(data, [{ id: Date.now(), at: Math.floor(Date.now() / 1000), who: 'You', what, kind: 'comment', subject, mine: true }, ...(data.activity || [])]);
  await rpc('monitor_add_comment', { p_site: data.id, p_subject: subject, p_text: what });
  await reloadActivity(data);
}
export async function deleteComment(data, id) {
  if (data.demo) return keepDemoActivity(data, (data.activity || []).filter(x => !(x.kind === 'comment' && x.id === id)));
  await rpc('monitor_delete_comment', { p_site: data.id, p_id: id });
  await reloadActivity(data);
}
// A customer's private link to one job (supabase/jobs.sql). Returns the token once.
export const shareJob = (data, jobId, days) => rpc('monitor_share_job', { p_site: data.id, p_job: jobId, p_days: days });
export const unshareJob = (data, jobId) => rpc('monitor_unshare_job', { p_site: data.id, p_job: jobId });

function dedupeAlerts(list, settings) {
  const seen = new Set(), out = [];
  for (const a of list) { const k = `${a.robot}|${a.check}|${a.at.slice(0, 10)}`; if (seen.has(k)) continue; seen.add(k);
    out.push({ subject: `Act now: ${settings.robots?.[a.robot]?.name || a.robot}, ${a.check.toLowerCase()}`, sent_at: a.at }); }
  return out.reverse().slice(0, 10);
}

// Puts what arrived under the machines of the register: a robot keeps its first controller's serial number here whatever it runs on
// now, so its history and its page address stay. What no machine is linked to waits in data.aside. data.raw is all of it as it came.
export function placeSite(data, register) {
  data.raw ||= { hours: data.hours, events: data.events };
  data.register = register;
  return Object.assign(data, placeReadings(register, data.raw));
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
  const [hours, events, reports, alerts, activity, refused, register, own] = await Promise.all([
    all(`monitor_uploads?site_id=eq.${site.id}&kind=eq.summary&received_at=gte.${since}&select=body&order=id`),
    rest(`monitor_uploads?site_id=eq.${site.id}&kind=eq.event&received_at=gte.${recent}&select=id,body&order=id.desc&limit=40`),
    rest(`monitor_reports?site_id=eq.${site.id}&select=id,title,week_ending&order=week_ending.desc&limit=30`),
    rest(`monitor_alerts?site_id=eq.${site.id}&select=subject,sent_at&order=sent_at.desc&limit=10`),
    rpc('monitor_site_activity', { p_site: site.id, p_limit: ACTIVITY_LIMIT }).catch(() => []),
    rest(`monitor_refused?site_id=eq.${site.id}&select=kind,name,why,times,received_at&order=received_at.desc&limit=500`).catch(() => null),   // null: not known
    // Not caught: without the register, readings would show under the wrong machine or none, so the site doesn't open until it is read.
    __REGISTER__ ? rpc('monitor_list_machines', { p_site: site.id }) : null,   // null: this site can't keep one yet
    __TEAM__ ? ownLists(site) : null,   // not caught: without them every problem would read as one nobody has looked at
  ]);
  const data = placeSite({ id: site.id, name: site.name, demo: false, active: site.active, settings: site.settings || {},
    hours: hours.map(r => r.body).filter(b => b?.periodFrom), events: events.map(r => ({ ...r.body, id: r.id })).filter(e => e?.at),
    keeps: __KEEPS__,   // set by tools/build-site.mjs: whether the live database has supabase/records.sql
    reports, alerts, activity, refused, repairs: site.settings?.repairs || {}, machines: [] }, register);
  if (__TEAM__) putOwn(data, own);
  return data;
}

// The same site again as it is now, into the same data. Its settings are read in turn with the saves, so none is undone.
export async function refreshSite(data) {
  const { settings: _, ...next } = await loadSite(data);
  await inTurn(async () => {
    const [[{ settings }], own] = await Promise.all([rest(`monitor_sites?select=settings&id=eq.${data.id}`, { signal: limit() }), __TEAM__ ? ownLists(data) : null]);
    Object.assign(data, next, { settings: settings || {}, repairs: settings?.repairs || {} });
    if (__TEAM__) putOwn(data, own);
  }, false);
}

// What the Connect page shows while someone sets up: the latest setup check, when the monitor last started, and the first
// hourly summary. Reads the status files the monitor and monitor/check.mjs upload.
export async function setupStatus(siteId) {
  const [status, first] = await Promise.all([
    rest(`monitor_uploads?site_id=eq.${siteId}&kind=eq.status&select=name,body,received_at&order=id.desc&limit=20`),
    rest(`monitor_uploads?site_id=eq.${siteId}&kind=eq.summary&select=body,received_at&order=id&limit=1`),
  ]);
  const check = status.find(r => r.body?.check), start = status.find(r => /-start\.json$/.test(r.name || ''));
  return { check: check && { at: check.received_at, ...check.body.check }, started: start && { at: start.received_at, version: start.body?.agent?.version },
    first: first[0] && { at: first[0].received_at, robot: first[0].body?.robot } };
}

export async function reportHtml(data, id) {
  const local = data.reports.find(r => r.id === id && r.html);       // demo reports and 'this week so far', made here
  if (local) return local.html();
  const [r] = await rest(`monitor_reports?id=eq.${+id}&select=html`);
  if (!r) throw new Error('That report is no longer available.');
  return r.html;
}

// raw: worked out from was, the settings as they stand at the call. A form gives the settings it was drawn from. What other saves
// have changed since is kept (onto).
export function saveSettings(data, raw, was = data.settings) { return inTurn(() => keep(data, onto(raw, was, data.settings))); }
async function keep(data, raw) {
  siteSettings(raw);                       // throws a clear message on bad shifts or time zone
  if (!data.demo) await rpc('monitor_save_settings', { p_site: data.id, p_settings: __TEAM__ ? without(raw) : raw }, limit()).catch(e => { throw plain(e); });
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
export const saveReason = (data, serial, hourFrom, index) => inTurn(async () => {
  const cut = Math.floor(Date.now() / 1000) - 8 * 86400, all = structuredClone(data.settings.reasons || {}), mine = all[serial] || {};
  if (index == null) delete mine[hourFrom]; else mine[hourFrom] = index;
  all[serial] = Object.fromEntries(Object.entries(mine).filter(([k]) => +k >= cut || data.demo));
  const raw = { ...data.settings, reasons: all };
  if (data.demo) { try { localStorage.setItem(REASONS_KEY(data.factory), JSON.stringify(all)); } catch { /* private window */ } data.settings = raw; return; }
  await keep(data, raw);
});
export const saveCause = (data, id, text) => inTurn(async () => {
  const causes = { ...(data.settings.causes || {}) }, t = String(text || '').trim().slice(0, 160);
  if (t) causes[id] = { text: t, at: Math.floor(Date.now() / 1000) }; else delete causes[id];
  const raw = { ...data.settings, causes: Object.fromEntries(Object.entries(causes).sort((a, b) => b[1].at - a[1].at).slice(0, 50)) };
  if (data.demo) { try { localStorage.setItem(CAUSES, JSON.stringify(raw.causes)); } catch { /* private window: lasts until reload */ } data.settings = raw; return; }
  await keep(data, raw);
});

// Alerts to chat and work orders. Mirrors monitor_hook_host and monitor_chat_kind in supabase/alerts.sql.
export function hookHost(url) {
  const u = String(url || '').trim(), m = /^https:\/\/([A-Za-z0-9.-]+)(:443)?([/?#]|$)/.exec(u);
  if (!m || u.length > 500) return null;
  const h = m[1].toLowerCase();
  if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h)) return null;
  if (/(^|\.)(localhost|local|internal|localdomain|lan|home|corp|intranet|arpa|test|invalid|onion)$/.test(h)) return null;
  if (/(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|traefik\.me|vcap\.me)$/.test(h)) return null;
  return h;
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
