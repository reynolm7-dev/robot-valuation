// A signed-in customer's site against a pretend backend, for looking at the app as a trial customer sees it: one robot, no
// machines, no orders and nothing typed into Settings. No demo factory looks like that. Nothing leaves this computer: every
// call to the database is answered here. The readings come from the demo's own simulator.
//   const { STAGES, signIn } = require('./trial-backend.cjs');
//   await signIn(context, await STAGES.trial());
const URL_ = 'https://uwouctuodptedoccymea.supabase.co';
const HOUR = 3600e3, DAY = 24 * HOUR, LEARN = 3 * DAY;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS', 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer' };

let made = null;
const shop = async () => made ||= (await import('../../monitor/demo-site.mjs')).demoSite({ factory: 'shop' });
// One robot of the demo shop, for its last `hours`, under a plain name and with the settings given. Each hour's findings are
// judged again against this robot's own first 3 days here, and uploaded in the monitor's own shape (agent.mjs): the
// baseline it was judged against, and only what was flagged.
async function one(serial, hours, settings = {}) {
  const d = await shop(), end = Math.max(...d.hours.map(h => Date.parse(h.periodFrom))) + HOUR, from = end - hours * HOUR, at = h => Date.parse(h.periodFrom);
  const { findings, fromWire, mergeSummaries, MIN_CYCLES } = await import('../../monitor/rules.mjs'), mine = d.hours.filter(h => h.robot.serial === serial && at(h) >= from), full = hours * HOUR > LEARN;
  const base = full && mergeSummaries(mine.filter(h => at(h) < from + LEARN).map(h => fromWire(h.summary)));
  const iso = ms => new Date(ms).toISOString(), upload = h => {
    const ready = full && at(h) >= from + LEARN, s = fromWire(h.summary);
    return { ...h, baseline: ready ? { from: iso(from), to: iso(from + LEARN) } : 'building', findings: findings(ready && s.cycles.length >= MIN_CYCLES ? base : null, s).filter(f => f.level !== 'ok') };
  };
  return { name: 'Trial site', settings, hours: mine.map(upload),
    events: d.events.filter(e => e.robot?.serial === serial && e.at * 1000 >= Math.max(from, end - 14 * DAY)).slice(-40) };   // an event's time is in seconds
}
const CELL2 = '20235300102', CELL3 = '20225300417';
const STAGES = {
  empty: async () => ({ name: 'Trial site', settings: {}, hours: [], events: [] }),        // the account and the site, no robot yet
  dayone: () => one(CELL2, 30),                                                            // connected yesterday
  trial: () => one(CELL3, 21 * 24),                                                        // three weeks in, nothing set
  settled: () => one(CELL3, 21 * 24, { timezone: 'Europe/Dublin', robots: { [CELL3]: { name: 'Cell 3: deburr and pack' } }, eurPerPart: 3.5, marginPerPart: 3.5,
    shifts: [{ name: 'Early', from: '06:00', to: '14:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }, { name: 'Late', from: '14:00', to: '22:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] }),
};

// Two robots, thirty days in, each with a finding someone answered about its repeated stops, older than the 14 days of stops
// the app loads: Cell 3's was repaired, Cell 2's was confirmed and the robot has hardly run since, so nobody repaired it.
STAGES.answered = async () => {
  const S = (await STAGES.settled()).settings, a = await one(CELL3, 30 * 24, S), b = await one(CELL2, 30 * 24), { findingId } = await import('../../monitor/ledger.mjs');
  // Counted in hours the robots worked, 16 a weekday, so a weekend never moves it: a stop on each of three days, then what came of it.
  const from = h => Date.parse(h.periodFrom) / 1000, working = a.hours.filter(h => h.summary.cycles.length > 20).map(from), t = n => working[n];
  const stops = (site, list) => list.map(n => { const h = site.hours.find(x => from(x) === t(n)), at = t(n) + 600; h.summary = { ...h.summary, stops: [...(h.summary.stops || []), { at, kind: 'Protective stop' }] }; return at; });
  const answer = (serial, name, at, joint, said) => { const last = at.at(-1); return { id: findingId(serial, 'Safety stops', at[0]), robot: serial, check: 'Safety stops', from: at[0], answer: 'right', cause: '', by: 'Shift lead', at: said,
    snap: { name, found: last, last, worst: 'act', state: 'confirmed', fact: '3 stops with the same sign', sure: 'likely', evidence: '3 stops with the same sign', cause: { kind: 'Protective stop', sign: 'current', joint }, parts: 4, seconds: 120 } }; };
  b.hours = b.hours.filter(h => from(h) < t(150));
  const three = answer(CELL3, 'Cell 3', stops(a, [100, 116, 132]), 'Base', t(136)), two = answer(CELL2, 'Cell 2', stops(b, [106, 122, 138]), 'Wrist 1', t(142));
  return { name: 'Trial site', hours: [...a.hours, ...b.hours].sort((x, y) => Date.parse(x.periodFrom) - Date.parse(y.periodFrom)), events: a.events,
    settings: { ...S, robots: { ...S.robots, [CELL2]: { name: 'Cell 2' } }, findings: [two, three], fixes: [{ id: 'fix-1', key: `r:${CELL3}`, serial: CELL3, checks: ['Safety stops'], l: 'act', what: 'Tightened or adjusted', note: 'The cable at the base was loose', by: 'Maintenance', at: t(144) }] } };
};

// CDD-4: a busy site with gaps in it. Nobody's readings came for one whole weekday, and Cell 2 sent nothing in its last four days, while
// Cell 3 kept working. The lost day is whole inside the last 7 days on any day this runs: over a weekend it moves on to Monday, as the
// Friday before is partly or wholly outside them. What is missing is not known, so no page may show it as 0. Not a stage of its own: trial-site.cjs asks for it by name.
const gappy = async () => {
  const S = (await STAGES.settled()).settings, a = await one(CELL3, 21 * 24, S), b = await one(CELL2, 21 * 24), at = h => Date.parse(h.periodFrom), end = Math.max(...a.hours.map(at)) + HOUR;
  let day = end - 6 * DAY; while ([0, 6].includes(new Date(day).getUTCDay())) day += DAY;   // forward: the Friday before can be outside the last 7 days
  const lost = new Date(day).toISOString().slice(0, 10), there = h => new Date(at(h)).toISOString().slice(0, 10) !== lost;   // Dublin in winter is UTC
  return { name: 'Trial site', lost, hours: [...a.hours.filter(there), ...b.hours.filter(h => there(h) && at(h) < end - 4 * DAY)].sort((x, y) => at(x) - at(y)),
    events: [...a.events, ...b.events.filter(e => e.at * 1000 < end - 4 * DAY)].sort((x, y) => x.at - y.at).filter(e => new Date(e.at * 1000).toISOString().slice(0, 10) !== lost), settings: { ...S, robots: { ...S.robots, [CELL2]: { name: 'Cell 2' } } } };
};

// team: { role, limit } signs in as that role, an owner if nothing is said (team: false is a database before roles), on a site whose answers, tasks and repairs have rows of their own (supabase/work.sql): the
// pretend database keeps them with the app's own rules (acts.mjs), which supabase/tests/work-same.mjs holds to the real one's. What it
// holds comes back as `db`: { lists, sent, press(acts, by, role) }, press being somebody else's. row.settings shows
// the lists as well, for a check to read; the app is never sent them there, and a save that holds them is refused.
const LISTS = ['work', 'findings', 'fixes'];
async function teamDb(settings, { role, limit = null }) {
  const { play } = await import('../../monitor/acts.mjs'), db = { role, limit, seen: 1, revs: {}, prev: {}, sent: [], lists: Object.fromEntries(LISTS.map(l => [l, structuredClone(settings[l] || [])])) };
  for (const l of LISTS) { delete settings[l]; for (const x of db.lists[l]) db.revs[`${l} ${x.id}`] = 1; }
  db.state = () => ({ role: db.role, limit: db.limit, seen: db.seen, revs: db.revs, ...db.lists });
  db.press = (acts, me, as = 'owner', most = null) => {
    const late = acts.find(a => a.rev != null && a.rev !== db.revs[`${a.in} ${a.id}`]); if (late) throw new Error('changed by Bo');
    let next = play(db.lists, acts.filter(a => a.do !== 'back'), { me, role: as, limit: most, now: Math.floor(Date.now() / 1000) });
    for (const a of acts.filter(x => x.do === 'back')) next = { ...next, [a.in]: next[a.in].map(x => x.id === a.id ? db.prev[`${a.in} ${a.id}`] : x) };
    for (const l of LISTS) for (const x of next[l]) { const k = `${l} ${x.id}`, was = db.lists[l].find(y => y.id === x.id); if (JSON.stringify(was) !== JSON.stringify(x)) { db.prev[k] = was; db.revs[k] = (db.revs[k] || 0) + 1; } }
    db.lists = next; db.seen++; };
  return db;
}
// who: the others on the site, and out: true is someone signed in who is not on it yet. Who is on it is row.team (monitor/team-demo.mjs).
async function signIn(context, site, { team = { role: 'owner' }, who = [], out = false } = {}) {
  const id = '11111111-2222-4333-8444-555555555555', row = { id, name: site.name, active: true, settings: structuredClone(site.settings) }, activity = [];
  if (team) row.db = await teamDb(row.settings, team);
  if (team) { const { pretendTeam } = await import('../../monitor/team-demo.mjs'); row.team = pretendTeam({ site: site.name, me: 'u1', members: [...out ? [] : [{ user_id: 'u1', name: 'customer', role: team.role, approve_limit: team.limit ?? null, added_at: Math.floor(Date.now() / 1000) - 864e3 }], ...who] }); }
  row.files = Array.from({ length: 250 }, (_, i) => ({ id: i * 2 + 1, kind: 'summary', name: `f${i}`, body: { n: i } })); row.holds = { records: 12, quotes: 1, drawings: 0, activity: 3, alerts: 2 };
  const on = () => row.team?.members.find(m => m.user_id === 'u1'), db = row.db, seeLists = () => { if (db) for (const l of LISTS) Object.defineProperty(row.settings, l, { get: () => db.lists[l], enumerable: false, configurable: true }); }; seeLists();
  await context.addInitScript(() => {
    localStorage.setItem('assay-session', JSON.stringify({ access: 'test', refresh: 'test', expires: Date.now() + 36e5, email: 'customer@example.com' }));
    localStorage.setItem('halberd-tour', 'done');
  });
  await context.route(`${URL_}/**`, async route => {
    const q = route.request(), url = new URL(q.url()), path = url.pathname.replace('/rest/v1/', ''), p = url.searchParams;
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (path === 'monitor_sites') return json(row.team && !on() ? [] : [{ id, name: row.name, active: true, settings: row.settings }]);
    if (db && path === 'rpc/monitor_list_work') return json(db.state());
    if (db && path === 'rpc/monitor_do_work') { const b = q.postDataJSON(); db.sent.push(b);
      try { if (b.p_acts.some(a => a.do === 'add') && b.p_seen !== db.seen) throw new Error('changed by Bo'); db.press(b.p_acts, 'customer', db.role, db.limit); return json(db.state()); } catch (e) { return json({ message: e.message }, /^changed by/.test(e.message) ? 500 : 403); } }
    if (db && /^rpc\/monitor_(list_members|set_role|remove_member|(create|list|cancel|redeem)_invites?)$/.test(path)) try { const a = row.team.ask(path.slice(4), q.postDataJSON() || {}), me = on(); if (me) { db.role = me.role; db.limit = me.approve_limit; } return a == null ? route.fulfill({ status: 204, headers: cors }) : json(path.endsWith('redeem_invite') ? { ...a, site: id } : a); } catch (e) { return json({ message: e.message }, 400); }
    // An owner's copy, and deleting the site: the refusals are team.sql's. row.files is what its robots sent, row.holds what it counts; real-db.cjs asks the real ones.
    const own = path.match(/^rpc\/monitor_(export_site|export_uploads|delete_preview|delete_site)$/)?.[1];
    if (own && row.team) { const a = q.postDataJSON(), me = on(), no = (message, status) => json({ message }, status), counts = () => ({ people: row.team.members.length, uploads: row.files.length, ...row.holds });
      if (!me) return no('no such site', 400); if (me.role !== 'owner') return no('only an owner can do that', 403);
      if (own === 'export_site') { row.holds.activity++; return json({ exported_at: new Date().toISOString(), site: { id, name: row.name }, records: [{ id: 'r1' }], uploads: row.files.length }); }
      if (own === 'export_uploads') return json(row.files.filter(f => f.id > a.p_after).slice(0, a.p_limit)); if (own === 'delete_preview') return json(counts());
      if (a.p_confirm !== row.name) return no("type the site's name exactly to delete it", 400); if (JSON.stringify(a.p_seen) !== JSON.stringify(counts())) return no('the site has changed since you were shown what it holds: look again before deleting it', 400);
      row.team.members.splice(0); row.deleted = true; return json(null); }
    if (path === 'monitor_uploads') {
      const kind = p.get('kind'), at = +(p.get('offset') || 0), n = +(p.get('limit') || 1000);
      if (kind === 'eq.summary') return json(site.hours.slice(at, at + n).map((body, i) => ({ id: at + i + 1, body, received_at: body.periodTo })));
      if (kind === 'eq.event') return json(site.events.map((body, i) => ({ id: i + 1, body })).reverse().slice(at, at + n));
      return json([]);
    }
    if (path === 'monitor_refused') return json(site.refused || []);
    if (path === 'rpc/monitor_save_settings') { const s = q.postDataJSON().p_settings; if (db && LISTS.some(l => l in s)) return json({ message: 'Not saved. Halberd has been updated since you opened this page. Reload it, then make your change again.' }, 400); row.settings = s; seeLists(); return json(null); }
    if (path === 'rpc/monitor_log_activity') { activity.unshift({ at: Math.floor(Date.now() / 1000), who: 'customer@example.com', what: q.postDataJSON().p_what, subject: q.postDataJSON().p_subject }); return json(null); }
    if (path === 'rpc/monitor_site_activity') return json(activity);
    if (path === 'rpc/monitor_email_ready') return json(true);
    if (path === 'rpc/monitor_list_machines') return json([]);   // a register nobody has started
    if (path === 'rpc/monitor_list_plan') return json({ plans: [], reservations: [] });   // nothing released yet; records, quotes and drawings are empty lists, below
    if (!db && ROLES.has(path.replace('rpc/', ''))) return q.method() === 'OPTIONS' ? json(null) : route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST202', message: `Could not find the function public.${path.replace('rpc/', '')} in the schema cache` }) });
    return json([]);   // reports, alerts, workspaces and keys: none yet
  });
  return row;
}
// Without a team given, the site has no roles yet: it is told there is no such function.
const fs = require('fs'), SQL = `${__dirname}/../../supabase/`;
const named = f => [...fs.readFileSync(SQL + f, 'utf8').matchAll(/function public\.(\w+)/g)].map(m => m[1]);
const ROLES = new Set(['work.sql', 'team.sql'].flatMap(named));
// Two arms of the shop on their own have work that George suggests, for "Done" and "Dismiss": the second is switched off for
// every night shift, and its reader says so. (Nights with no readings would be left out, and suggest nothing.)
const withNights = (hours, [all, days]) => { const own = hours.filter(h => h.robot.serial === days), has = new Set(own.map(h => h.periodFrom)), one = own[0];
  return [...hours, ...hours.filter(h => h.robot.serial === all && !has.has(h.periodFrom)).map(h => ({ ...one, periodFrom: h.periodFrom, periodTo: h.periodTo, summary: { ...one.summary, from: Date.parse(h.periodFrom) / 1000, to: Date.parse(h.periodTo) / 1000, poweredMinutes: 0, productiveShare: 0, maxTemperature: [], cycles: [], grips: [], stops: [], energyWh: 0, idleWh: 0 } }))].sort((x, y) => Date.parse(x.periodFrom) - Date.parse(y.periodFrom)); };
async function pair() { const { demoSite } = await import('../../monitor/demo-site.mjs'), s = demoSite({ factory: 'shop' }), two = ['20235300101', '20235300102']; return { name: 'Trial site', settings: { eurPerPart: 3.5, shifts: s.settings?.shifts, timezone: 'Europe/Dublin' }, hours: withNights(s.hours.filter(h => two.includes(h.robot.serial)), two), events: s.events.filter(e => two.includes(e.robot?.serial)).slice(-40) }; }
module.exports = { STAGES, pair, gappy, signIn, one, shop };
