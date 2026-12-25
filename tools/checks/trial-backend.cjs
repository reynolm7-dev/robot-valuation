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

async function signIn(context, site) {
  const id = '11111111-2222-4333-8444-555555555555', row = { id, name: site.name, active: true, settings: structuredClone(site.settings) }, activity = [];
  await context.addInitScript(() => {
    localStorage.setItem('assay-session', JSON.stringify({ access: 'test', refresh: 'test', expires: Date.now() + 36e5, email: 'customer@example.com' }));
    localStorage.setItem('halberd-tour', 'done');
  });
  await context.route(`${URL_}/**`, async route => {
    const q = route.request(), url = new URL(q.url()), path = url.pathname.replace('/rest/v1/', ''), p = url.searchParams;
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (path === 'monitor_sites') return json([row]);
    if (path === 'monitor_uploads') {
      const kind = p.get('kind'), at = +(p.get('offset') || 0), n = +(p.get('limit') || 1000);
      if (kind === 'eq.summary') return json(site.hours.slice(at, at + n).map((body, i) => ({ id: at + i + 1, body, received_at: body.periodTo })));
      if (kind === 'eq.event') return json(site.events.map((body, i) => ({ id: i + 1, body })).reverse().slice(at, at + n));
      return json([]);
    }
    if (path === 'rpc/monitor_save_settings') { row.settings = q.postDataJSON().p_settings; return json(null); }
    if (path === 'rpc/monitor_log_activity') { activity.unshift({ at: Math.floor(Date.now() / 1000), who: 'customer@example.com', what: q.postDataJSON().p_what, subject: q.postDataJSON().p_subject }); return json(null); }
    if (path === 'rpc/monitor_site_activity') return json(activity);
    if (path === 'rpc/monitor_email_ready') return json(true);
    return json([]);   // reports, alerts, workspaces and keys: none yet
  });
  return row;
}
module.exports = { STAGES, signIn };
