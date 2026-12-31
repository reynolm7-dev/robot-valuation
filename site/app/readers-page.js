// Readers (#/readers): the small programs in the factory that read the machines and send what they read. What arrived
// comes first (engine/readers.js), then what a person would be told with their own limits (engine/limits.js, a dry run on
// past readings: nothing is sent), what the OPC UA, MQTT and MTConnect readers sent, and who is on the site.
// Connections (#/connections) is where a machine is connected; this page says what came of it.
import { page, pageHead, state, say, busy, num, words, nameOf } from './app.js';
import { mark } from './marks.js';
import { esc, rest, rpc } from './api.js';
import { loadRecords, recordsOf, saveRecord, removeRecord, newId } from './records.js';
import { KINDS, tz, now, robots, arrived } from './needs-readers.js';
import { sayDay, exampleGap, readerLog, health, stopCodes, latestReadings, connectorsSeen, demoFiles, refusals, refusedHours, exampleRefused } from './engine/readers.js';
import { freshHours, freshHtml } from './fresh.js';
import { OWN_CHECKS, ROUTINE_SAYS, UPLOAD_S, limitProblems, dryRun, actNowMoments, answersFrom, escalationProblems, escalate, routineProblems, routineRuns } from './engine/limits.js';

const DAY = 86400, $ = id => document.getElementById(id);
const TABS = [['', 'Readings'], ['alerts', 'Alerts'], ['machines', 'Machines'], ['register', 'Register'], ['team', 'Team']];
const view = { days: 7, gap: false, refused: false, draft: null, esc: null, routine: null, site: null };
const fmt = (t, opts) => new Date(t * 1000).toLocaleString('en-IE', { timeZone: tz(), ...opts }).replace(/,/g, '');
const when = t => fmt(t, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const clock = t => fmt(t, { hour: '2-digit', minute: '2-digit' });
const span = (a, b) => `${when(a)} to ${fmt(a, { day: 'numeric' }) === fmt(b, { day: 'numeric' }) ? clock(b) : when(b)}`;
const pl = (n, one, many = `${one}s`) => n === 1 ? one : many;
const hrs = n => `${num(n)} ${pl(n, 'hour')}`;
// A real site loads this many days of hours, and of stops (data.js).
const LOADED = 42, STOP_DAYS = 14;
const table = (head, rows, cls = '') => `<div class="tablewrap"><table class="ftable stack-sm ${cls}"><thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const row = cells => `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
// app.js frames each h2 and what follows it (frameSections), moving the id to the frame.
const sec = (id, title, body) => `<div class="rd-sec"><h2 id="${id}">${title}</h2>${body}</div>`;

// ---- What is kept ---------------------------------------------------------------------------------------------------
const canKeep = () => !!(state.data.demo || state.data.keeps);
// Whether the last save from this page worked: the one thing the page can see about saving.
const SAVE = () => `halberd.readers.save.${state.data.demo ? state.data.factory : state.data.id}`;
const lastSave = () => { try { return JSON.parse(localStorage.getItem(SAVE())); } catch { return null; } };
async function keep(work, said) {
  const note = v => { try { localStorage.setItem(SAVE(), JSON.stringify({ at: Math.floor(Date.now() / 1000), ...v })); } catch { /* private window */ } };
  try { await work(); note({ ok: true }); say(said); return true; }
  catch (e) { note({ ok: false, why: String(e.message).slice(0, 160) }); say(`Not saved: ${e.message}`, true); return false; }
}

// ---- What the gateway's readers sent --------------------------------------------------------------------------------
const sent = new Map();
async function gatewayFiles() {
  const data = state.data;
  if (data.demo) return { files: demoFiles(data.machines || []), status: [] };
  if (!sent.has(data.id)) {
    const get = (kind, n) => rest(`monitor_uploads?site_id=eq.${encodeURIComponent(data.id)}&kind=eq.${kind}&select=body,received_at&order=id.desc&limit=${n}`);
    try {
      const [files, status] = await Promise.all([get('readings', 40), get('status', 30)]);
      sent.set(data.id, { files: files.map(x => x.body).filter(b => b?.readings), status: status.map(x => ({ ...x.body, received: Date.parse(x.received_at) / 1000 })) });
    } catch (e) { return { files: [], status: [], error: e.message }; }
  }
  return sent.get(data.id);
}

// ---- Readings -------------------------------------------------------------------------------------------------------
const aside = () => state.data.aside?.length ? `<p class="banner">${mark('watch')} ${hrs(state.data.aside.length)} of readings ${pl(state.data.aside.length, 'is', 'are')} waiting: Halberd has not been told which machine ${pl(state.data.aside.length, 'it is', 'they are')} from. <a href="#/readers/register">Say which machine</a></p>` : '';
function readingsView({ files, status, error }) {
  const demo = !!state.data.demo, at = now(), list = robots();
  if (view.gap && list.length) list[0] = { ...list[0], hours: exampleGap(list[0].hours, state.site, at) };
  const r = arrived(list, view.days);
  const silent = r.robots.filter(x => x.silent), short = r.robots.filter(x => !x.silent && x.missing + x.empty > 0), t = r.total;
  const gone = short.reduce((n, x) => n + x.missing + x.empty, 0);
  const since = x => x.lastAt == null ? `in the last ${LOADED} days` : `since ${esc(when(x.lastAt))}`;
  const gaps = r.robots.flatMap(x => x.gaps.map(g => ({ ...g, name: x.name, refused: refusedHours(state.data.refused, x.serial, g) }))).sort((a, b) => b.from - a.from);
  const none = demo ? 'No readings yet.' : `No readings in the last ${LOADED} days, which is as far back as Halberd loads.`;
  const lead = !list.length ? none
    : silent.length ? `${silent.length === 1 ? `${esc(silent[0].name)} has sent no readings ${since(silent[0])}` : `${words(silent.length, true)} robots have sent no readings for days`}${short.length ? `, and ${hrs(gone)} are missing from ${short.length === 1 ? esc(short[0].name) : 'others'}` : ''}.`
    : !t.expected ? `No planned hour has passed in the last ${view.days} days.`
      : !short.length && r.robots.some(x => x.since) ? (list.length === 1 ? `Every planned hour since the first reading, ${esc(when(r.robots[0].since))}, arrived from your robot.` : `Every planned hour of the last ${view.days} days arrived from all ${words(list.length)} robots, each counted from its first reading.`)
      : !short.length ? `Every planned hour of the last ${view.days} days arrived from ${list.length === 1 ? 'your robot' : `all ${words(list.length)} robots`}.`
        : `${short.length === 1 ? `${esc(short[0].name)} is` : `${words(short.length, true)} robots are`} missing readings: ${hrs(t.missing + t.empty)} of ${num(t.expected)} planned in the last ${view.days} days.`;
  if (!list.length && state.data.aside?.length) return { lead: 'Readings arrived, but Halberd has not been told which machine they are from.', body: aside() };
  if (!list.length) return { lead, body: `<div class="empty"><b>Nothing has arrived.</b> A reader is the small program on a factory PC that reads a robot and sends one summary an hour. <a href="#/connect">Connect a robot</a>.</div>` };

  const usual = !state.site.raw?.shifts?.length;
  const receipts = table(['Robot', 'Received', 'Without readings', 'Last reading'], r.robots.map(x => row([
    `<b>${esc(x.name)}</b>`,
    x.share == null ? `<span class="muted">${x.lastAt == null ? 'No readings' : 'No planned hours'}</span>` : `<span class="status ${x.arrived === x.expected ? 'ok' : 'watch'}">${mark(x.arrived === x.expected ? 'ok' : 'watch')}${Math.floor(x.share * 100)}%</span><span class="small muted">${num(x.arrived)} of ${num(x.expected)} planned hours</span>`,
    x.share == null ? '<span class="muted">Not known</span>' : x.missing + x.empty ? hrs(x.missing + x.empty) : 'None',
    `${__WORKSPACES__ ? freshHtml(x.fresh || freshHours(list.find(r => r.serial === x.serial)?.hours || [])) : x.lastAt ? esc(when(x.lastAt)) : `<span class="muted">None in ${demo ? 'these files' : `${LOADED} days`}</span>`}${x.emptyAt ? `<span class="small muted">Files since hold no readings, the newest up to ${esc(when(x.emptyAt))}</span>` : ''}`])), 'rd-receipts');

  const gapList = gaps.length ? `<ul class="rd-list">${gaps.slice(0, 12).map(g => `<li><b>${esc(g.name)}</b><span>${esc(span(g.from, g.to))}</span><span class="small muted">${hrs(g.hours)} of planned time. ${g.kind === 'empty' ? 'The reader sent its file, with no readings from the robot in it.' : !g.refused ? 'No file arrived.' : `${g.refused === g.hours ? pl(g.hours, 'Its file', 'Their files') : `Files for ${num(g.refused)} of them`} arrived, but Halberd could not use ${g.refused === 1 ? 'it' : 'them'}.`}</span></li>`).join('')}</ul>${gaps.length > 12 ? `<p class="small muted">The newest 12 of ${gaps.length} gaps.</p>` : ''}`
    : '<p class="muted">No gaps.</p>';

  // null: the list could not be loaded, which is not the same as none.
  const refused = view.refused ? exampleRefused(at) : demo ? [] : state.data.refused, bad = refusals(refused);
  const badHtml = `<p class="small muted">Halberd checks that each file is complete and in a format it knows. One it cannot use is left out of every figure and kept with the reason for up to 90 days.</p>
${view.refused ? '<p class="banner info" role="status">Example only. In the demo no file was refused.</p>' : ''}
${refused == null ? '<p class="muted">Not known: the list could not be loaded.</p>' : !bad.length ? `<p class="muted">None${demo ? '' : ' in the last 90 days'}.</p>`
    : table(['File', 'What was wrong', 'What to do', 'Files', 'Newest'], bad.map(x => row([`<b>${esc(x.what)}</b>`, esc(x.says), esc(x.next), num(x.files), esc(when(x.to))])), 'rd-refused')}
${demo ? `<p><button type="button" class="linkbtn" id="rdBad" aria-pressed="${view.refused}">${view.refused ? 'Take the example away' : 'Show what a refused file looks like'}</button></p>` : ''}`;

  const h = health(list), save = lastSave();
  const own = `<dl class="rd-facts">
<dt>${demo ? 'Newest simulated reading' : 'Last upload received up to'}</dt><dd>${h.lastUpload ? esc(when(h.lastUpload)) : 'None'}</dd>
<dt>Last save from this page</dt><dd>${save ? save.ok ? `Worked, ${esc(when(save.at))}` : `<span class="status act">${mark('act')}Failed</span> ${esc(when(save.at))}: ${esc(save.why)}` : 'Nothing saved yet'}</dd>
<dt>Reader version</dt><dd>${h.versions.length ? esc(h.versions.join(', ')) : demo ? 'None: no reader runs in a demo' : 'Not reported'}</dd></dl>`;

  const log = readerLog({ robots: list, from: r.to - view.days * DAY, to: r.to });
  const nil = '<span class="muted">Not reported</span>', stopsOf = x => x.stops == null ? '<span class="muted">Not known</span>' : num(x.stops);
  const oldest = Math.min(...list.flatMap(x => x.hours).map(h => Date.parse(h.periodFrom) / 1000).filter(at => at >= r.to - view.days * DAY));
  const seen = connectorsSeen(files);
  const starts = status.filter(s => s.agent || s.check).slice(0, 8);
  const logHtml = `<p class="small muted">One reader for each robot, named by the robot it reads. What each said about itself in the last ${view.days} days.</p>
${table(['Reader of', 'Version', 'Files sent', 'Connected again', 'Minutes without the robot', 'Stops recorded'], log.map(x => row([`<b>${esc(x.name)}</b>`,
    x.version ? esc(x.versions.join(', ')) : '<span class="muted">Not reported</span>', x.files ? num(x.files) : '<span class="muted">None</span>', x.reconnects == null ? nil : num(x.reconnects), x.offlineMinutes == null ? nil : num(x.offlineMinutes), stopsOf(x)])), 'rd-log')}
${Number.isFinite(oldest) ? `<p class="small muted">Stops are counted from the hourly files, so no further back than ${esc(when(oldest))}.</p>` : ''}
${seen.length ? `<p class="fsec">Gateway connectors</p>${demo ? '' : '<p class="small muted">Counted in the newest 40 batches.</p>'}${table(['Connector', 'Kind', 'Batches', 'Readings', 'Newest'], seen.map(c => row([`<b>${esc(c.id)}</b>`, esc(KIND[c.kind] || c.kind), num(c.batches), num(c.readings), esc(when(c.last))])), 'rd-conn')}` : ''}
${starts.length ? `<p class="fsec">Starts and checks</p><ul class="rd-list">${starts.map(s => `<li><b>${s.check ? 'Setup check' : s.health ? 'Health report' : 'Reader started'}</b><span>${esc(when(s.received))}</span><span class="small muted">${s.agent?.version ? `Version ${esc(s.agent.version)}` : ''}</span></li>`).join('')}</ul>` : ''}`;

  const stops = stopCodes({ events: state.data.events, files, nameOf: s => { const x = state.robots.find(y => y.serial === s); return x ? nameOf(x) : s || 'Robot'; } });
  const stopHtml = `${stops.length ? table(['When', 'Machine', 'What', 'Controller number'], stops.slice(0, 8).map(s => row([esc(when(s.at)), `<b>${esc(s.name)}</b>`, esc(s.what), s.code ? esc(s.code) : `<span class="muted">${s.machine ? 'No code given' : 'None: the safety mode did not change'}</span>`])), 'rd-stops') : `<p class="muted">No stop recordings in the last ${STOP_DAYS} days.</p>`}
<p class="small muted">A robot reader records the controller's safety mode number (3 is a protective stop, 5 a safeguard stop). It does not read the codes in the robot's own error log. A CNC reader gives the machine's own code.${demo ? '' : ` Halberd loads stop recordings for the last ${STOP_DAYS} days, the newest 40 at most.`}</p>`;

  return { lead, body: `${aside()}${error ? `<p class="banner">${mark('watch')} Gateway readings could not be loaded: ${esc(error)}</p>` : ''}
${view.gap ? `<p class="banner info" role="status">Example only: four hours of ${esc(list[0].name)} are left out to show a gap. In the demo they did arrive.</p>` : ''}
<div class="rd-sec"><h2 id="rdGot">Readings received</h2>
<div class="seg rd-period" role="group" aria-label="Period">${[7, 28].map(d => `<button type="button" data-days="${d}" aria-pressed="${view.days === d}">${d} days</button>`).join('')}</div>
${receipts}
<p class="small muted">Planned hours ${usual ? 'are the hours each robot usually runs, as no shifts are set in Settings' : 'come from the shifts in Settings'}, counted from the robot's first upload that is loaded, up to ${esc(when(r.to))}.${demo ? '' : ` Halberd loads the last ${LOADED} days.`}${state.data.hours.length >= 20000 ? ' This site has more files than Halberd loads at once, so the newest may be left out: treat gaps with care.' : ''} A gap is a missing reading: it does not say whether the robot was running.</p></div>
${sec('rdGaps', 'Gaps', `${gapList}${demo ? `<p><button type="button" class="linkbtn" id="rdGap" aria-pressed="${view.gap}">${view.gap ? 'Take the example away' : 'Show what a gap looks like'}</button></p>` : ''}`)}
${sec('rdRefused', 'Files Halberd could not use', badHtml)}
${sec('rdOwn', 'Halberd\'s own health', own)}
${sec('rdLog', 'Reader log', logHtml)}
${sec('rdStops', 'Stops and their codes', stopHtml)}` };
}
const KIND = { opcua: 'OPC UA', mqtt: 'MQTT', mtconnect: 'MTConnect', ur: 'Universal Robots' };

// ---- Alerts: your own limits, escalation and timed routines, all as a dry run ---------------------------------------
const SPOKE = { yours: 'Your limit only', 'built-in': 'Built-in check only', both: 'Both' };
const unitOf = (c, v) => v === 1 ? c.unit.replace(/^stops/, 'stop') : c.unit;
const cap = s => s[0].toUpperCase() + s.slice(1);
const LVL = { watch: 'Watch', act: 'Act now', ok: 'OK' };
const oneDp = v => v == null ? '' : num1(v);
const num1 = v => (Math.round(v * 10) / 10).toLocaleString('en-IE');
// Said beside a form's buttons: nothing is sent, and where what you keep goes.
const dryNote = () => `<span class="small muted">A dry run: nothing is sent. ${!canKeep() ? 'This site cannot keep it yet.' : state.data.demo ? 'What you keep stays in this browser only.' : 'What you keep is saved with the site.'}</span>`;
const boundsText = (c, watch, act) => [watch != null && `Watch ${c.below ? 'under' : 'from'} ${num1(watch)}`, act != null && `Act now ${c.below ? 'under' : 'from'} ${num1(act)}`].filter(Boolean).join(', ');
const robotName = s => { const x = state.robots.find(y => y.serial === s); return x ? nameOf(x) : s || 'Every robot'; };

function alertsView() {
  const data = state.data, at = now(), list = robots(), kept = recordsOf(data, 'limit');
  const draft = view.draft, limits = draft ? [...kept.filter(l => !(l.check === draft.check && l.robot === draft.robot)), draft] : kept;
  const run = dryRun({ robots: list, limits, now: at, days: 14, tz: tz() });
  const escal = view.esc || recordsOf(data, 'escalation')[0] || null;
  const alerts = actNowMoments({ robots: list, limits, now: at, days: 14, tz: tz() });
  const hoursIn = (a, b) => list.flatMap(x => x.hours).filter(h => h.summary && Date.parse(h.periodFrom) / 1000 >= a && Date.parse(h.periodFrom) / 1000 < b);
  const read = hoursIn(at - 14 * DAY, at), from = read.length ? Math.min(...read.map(h => Date.parse(h.periodFrom) / 1000)) : null;
  const silent = list.filter(x => !x.hours.some(h => h.summary && Date.parse(h.periodFrom) / 1000 >= at - 14 * DAY));
  const routines = [...(view.routine ? [view.routine] : []), ...recordsOf(data, 'routine')];
  const lead = !list.length ? 'Your own limits are tried on past readings, so this page starts once a robot has sent some.'
    : !limits.length ? 'You have no limits of your own. The built-in checks are in force; try a limit to see what it would have told you.'
      : !read.length ? 'No readings in the last 14 days, so there is nothing to try your limits on.'
      : `In the last 14 days your limits would have told you about ${run.counts.yours} ${pl(run.counts.yours, 'thing')} the built-in checks did not.`;

  const keptList = kept.length ? `<ul class="rd-list">${kept.map(l => { const c = OWN_CHECKS[l.check]; return c ? `<li><b>${esc(c.label)}</b><span>${esc(boundsText(c, l.watch, l.act))} ${esc(unitOf(c, l.act ?? l.watch))}. ${esc(robotName(l.robot))}.</span><span class="small muted">Built-in check stays: ${esc(boundsText(c, c.builtin[0], c.builtin[1]))}. <button type="button" class="linkbtn" data-drop="limit" data-id="${esc(l.id)}">Remove</button></span></li>` : ''; }).join('')}</ul>` : '<p class="muted">None yet.</p>';
  const d = draft || {};
  const limitForm = `<form id="rdLimit" class="rd-form" novalidate><label>Check <select name="check">${Object.entries(OWN_CHECKS).map(([k, c]) => `<option value="${k}"${d.check === k ? ' selected' : ''}>${esc(c.label)}, ${esc(c.unit)}</option>`).join('')}</select></label>
<label>Robot <select name="robot"><option value="">Every robot</option>${list.map(r => `<option value="${esc(r.serial)}"${d.robot === r.serial ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
<label>Watch at <input name="watch" inputmode="decimal" autocomplete="off" value="${esc(d.watch ?? '')}"></label><label>Act now at <input name="act" inputmode="decimal" autocomplete="off" value="${esc(d.act ?? '')}"></label>
<div class="rd-acts"><button type="submit" class="secondary" value="try">Try on past readings</button>${canKeep() ? '<button type="submit" value="keep">Keep limit</button>' : ''}${dryNote()}</div></form>`;
  const dry = !read.length ? '<p class="muted">No readings in the last 14 days, so nothing can be said.</p>' : run.rows.length ? table(['When', 'Robot', 'Check', 'Reading', 'Would say', 'Which spoke'], run.rows.slice(0, 10).map(x => row([esc(when(x.at)), `<b>${esc(x.name)}</b>`, esc(x.label), `${oneDp(x.value)} ${esc(unitOf(x, x.value))}`,
    `<span class="status ${x.level}">${mark(x.level)}${LVL[x.level]}</span>`, SPOKE[x.spoke]])), 'rd-dry') : '<p class="muted">Neither your limits nor the built-in check for them would have said anything.</p>';
  const limitsBody = `<p class="small muted">A limit changes when a person is told, never what a machine does. This shows what would have been said.</p>
${keptList}${limitForm}
<p class="fsec">What the last 14 days would have said${draft ? ', with the limit you are trying' : ''}</p>
${limits.length ? `${silent.length && read.length ? `<p class="small">No readings from ${silent.map(x => esc(x.name)).join(', ')}, so nothing is known about ${silent.length === 1 ? 'it' : 'them'}.</p>` : ''}<p class="small muted">${from ? `From readings since ${esc(when(from))}. ` : ''}Once a day for each robot and check. ${run.counts.yours} from your limit only, ${run.counts.both} from both, ${run.counts.builtin} from the built-in check only.</p>${dry}${run.rows.length > 10 ? `<p class="small muted">The newest 10 of ${run.rows.length}.</p>` : ''}` : '<p class="muted">Try or keep a limit to see it.</p>'}`;

  const steps = escal?.steps || [];
  const escForm = `<form id="rdEsc" class="rd-steps" novalidate>${[0, 1, 2].map(i => `<div class="rd-step"><label>${['Told first', 'Then', 'Then'][i]} <input name="who${i}" maxlength="60" autocomplete="off" value="${esc(steps[i]?.who ?? '')}" placeholder="${i ? 'Leave empty to stop here' : 'Name or team'}"></label>${i ? `<label>After minutes <input name="after${i}" inputmode="numeric" autocomplete="off" value="${esc(steps[i]?.after ?? '')}"></label>` : ''}</div>`).join('')}
<div class="rd-acts"><button type="submit" class="secondary" value="try">Try on past alerts</button>${canKeep() ? '<button type="submit" class="secondary" value="keep">Keep these steps</button>' : ''}${dryNote()}</div></form>`;
  const answers = answersFrom({ activity: data.activity || [], work: data.settings.work || [], serials: list.map(r => r.serial) });
  const told = steps.length && !escalationProblems(escal).length ? escalate({ alerts, steps, answers }) : [];
  const escBody = `<p class="small muted">Who would be told when an Act now is not answered. An answer is the first note or task recorded about that robot after that. An alert can go out once its hour has ended and the file is in, counted here as ${UPLOAD_S / 60} minutes after the hour.</p>${escForm}
${!steps.length ? '<p class="muted">Say who is told first to see it on past alerts.</p>' : !read.length ? '<p class="muted">No readings in the last 14 days, so there are no alerts to try this on.</p>' : !alerts.length ? '<p class="muted">Nothing reached Act now in the readings of the last 14 days.</p>'
    : `<p class="small muted">${alerts.length} Act now ${pl(alerts.length, 'alert')} in the last 14 days. The newest ${Math.min(5, told.length)}:</p><ul class="rd-list">${told.slice(0, 5).map(a => `<li><b>${esc(a.check)}, ${esc(a.name)}</b><span>${esc(when(a.from))}. Would tell ${a.told.map((s, i) => `${esc(s.who)}${i ? ` at ${esc(fmt(s.at, { day: 'numeric' }) === fmt(a.from, { day: 'numeric' }) ? clock(s.at) : when(s.at))}` : ''}`).join(', then ')}.</span><span class="small muted">${a.answered ? `Answered ${esc(when(a.answered.at))}. ${esc(a.answered.what)}` : 'Nothing was recorded in answer.'}</span></li>`).join('')}</ul>`}`;

  const rf = view.routine || {};
  const says = (what, t) => {
    if (what === 'readings') return sayDay({ robots: list, cfg: state.site, now: t });
    const unknown = list.filter(x => !x.hours.some(h => h.summary && Date.parse(h.periodFrom) / 1000 >= t - DAY && Date.parse(h.periodFrom) / 1000 < t)).map(x => x.name);
    if (unknown.length === list.length) return 'no readings to check';
    const n = actNowMoments({ robots: list, limits, now: t, days: 1, tz: tz() }).length;
    return `${n ? `${n} Act now ${pl(n, 'alert')}` : 'nothing at Act now'}${unknown.length ? `, nothing known about ${unknown.join(', ')}` : ''}`;
  };
  const routineList = routines.length ? `<ul class="rd-list">${routines.map(r => { const runs = routineRuns({ routine: r, tz: tz(), now: at, days: 7 }); return `<li><b>${esc(r.time)} ${esc(r.days.join(' '))}, to ${esc(r.who)}</b><span>${esc(cap(ROUTINE_SAYS[r.what]))}${r.id ? '' : ' (being tried)'}</span>
<span class="small muted">${runs.length ? `In the last 7 days it would have run ${runs.length} ${pl(runs.length, 'time')}: ${runs.slice(0, 3).map(t => `${esc(fmt(t, { weekday: 'short', day: 'numeric', month: 'short' }))}, ${esc(says(r.what, t))}`).join('. ')}.` : 'It would not have run in the last 7 days.'}${r.id ? ` <button type="button" class="linkbtn" data-drop="routine" data-id="${esc(r.id)}">Remove</button>` : ''}</span></li>`; }).join('')}</ul>` : '<p class="muted">None yet.</p>';
  const routineForm = `<form id="rdRoutine" class="rd-form" novalidate><label>Time <input name="time" type="time" value="${esc(rf.time || '07:30')}"></label>
<label>For <input name="who" maxlength="60" autocomplete="off" value="${esc(rf.who || '')}" placeholder="Name or team"></label>
<label>Says <select name="what">${Object.entries(ROUTINE_SAYS).map(([k, v]) => `<option value="${k}"${rf.what === k ? ' selected' : ''}>${esc(cap(v))}</option>`).join('')}</select></label>
<fieldset class="rd-days"><legend>Days</legend>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w, i) => `<label class="check"><input type="checkbox" name="day" value="${w}"${(rf.days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']).includes(w) ? ' checked' : ''}> ${w}</label>`).join('')}</fieldset>
<div class="rd-acts"><button type="submit" class="secondary" value="try">Try it</button>${canKeep() ? '<button type="submit" class="secondary" value="keep">Keep routine</button>' : ''}${dryNote()}</div></form>`;

  return { lead, body: !list.length ? '<div class="empty"><b>Nothing to try yet.</b> <a href="#/connect">Connect a robot</a>.</div>'
    : `${sec('rdLim', 'Your own limits', limitsBody)}${sec('rdEscH', 'When nobody answers', escBody)}${sec('rdRou', 'Timed routines', `<p class="small muted">A message at a set time. Shown as a dry run: Halberd sends nothing from here. Rules for chat and work orders are on <a href="#/rules">Routines</a>.</p>${routineList}${routineForm}`)}` };
}

// ---- Machines read by the gateway, and the equipment list -----------------------------------------------------------
const SIGNAL = { state: 'State', part_count: 'Part count', spindle_speed: 'Spindle speed', spindleLoad: 'Spindle load', motorCurrent: 'Motor current', wireMotorA: 'Wire motor current', gasFlow: 'Gas flow', layerSeconds: 'Seconds a layer', condition: 'Condition' };
const signalName = s => SIGNAL[s] || SIGNAL[s.split(':')[0]] || s;
const valueOf = r => r.quality === 'bad' || r.value == null ? '<span class="muted">Not available</span>' : `${typeof r.value === 'number' ? num1(r.value) : esc(r.value)}${r.unit && r.unit !== 'count' ? ` ${esc(r.unit)}` : ''}`;
const readingsTable = list => table(['Machine', 'Signal', 'Value', 'Read at', 'Connector'], list.map(r => row([`<b>${esc(r.asset)}</b>`, esc(signalName(r.signal)), valueOf(r), esc(when(r.t)), esc(r.connector)])), 'rd-read');
const connectionsList = data => { try { return JSON.parse(localStorage.getItem(`halberd.equipment.${data.id || 'site'}`))?.rows || []; } catch { return []; } };

function machinesView({ files, error }) {
  const data = state.data, demo = !!data.demo, latest = latestReadings(files);
  const gw = latest.filter(r => r.kind !== 'mtconnect'), cnc = latest.filter(r => r.kind === 'mtconnect');
  const eq = recordsOf(data, 'equipment'), mine = connectionsList(data).filter(r => !eq.some(e => e.name === r.name));
  const n = new Set(latest.map(r => r.asset)).size;
  const lead = error ? 'Readings from other machines could not be loaded, so none can be shown.' : n ? `${demo ? 'Simulated readings' : 'Readings'} from ${words(n)} ${pl(n, 'machine')} beside the robot arms.` : 'No readings from other machines yet.';
  const none = what => `<div class="empty"><b>No ${what} readings.</b> They appear once the gateway on a factory PC is set up to read a machine and send what it reads. <a href="#/connections">See connections</a>.</div>`;
  const eqRows = eq.slice().sort((a, b) => a.name.localeCompare(b.name));
  return { lead, body: `${error ? `<p class="banner">${mark('watch')} Gateway readings could not be loaded: ${esc(error)}</p>` : ''}
${demo ? '' : '<p class="small muted">From the newest 40 batches the gateway sent, so a machine that sends seldom may not be among them.</p>'}
${sec('rdOpc', 'OPC UA and MQTT', `${demo && gw.length ? '<p class="small muted"><span class="prov simulated">Simulated</span> Made from the demo\'s own machines. No server or broker is connected.</p>' : ''}${gw.length ? readingsTable(gw) : none('OPC UA or MQTT')}`)}
${sec('rdCnc', 'CNC machines, read through MTConnect', `<p class="small">The MTConnect reader only asks the machine's agent for its readings. It has been tested against a simulated machine only, never a real one.</p>
${demo && cnc.length ? '<p class="small muted"><span class="prov simulated">Simulated</span> Made from the demo\'s own CNC machines.</p>' : ''}${cnc.length ? readingsTable(cnc) : none('CNC')}
<details class="rd-more"><summary>How to set it up</summary><p class="small">Add this to the gateway's configuration on the factory PC, with your agent's address:</p>
<pre class="rd-code">{ "kind": "mtconnect", "id": "mill-1", "url": "http://&lt;agent address&gt;:5000", "device": "&lt;device name&gt;" }</pre></details>`)}
${sec('rdEq', 'Equipment list', `<p class="small muted">${demo ? 'Kept in this browser for the demo.' : canKeep() ? 'Kept with the site, so everyone on it sees the same list.' : 'This site cannot keep the list yet. It stays in the browser that read it in.'} Read a spreadsheet in on <a href="#/connections">Connections</a>.</p>
${eqRows.length ? table(['Machine', 'Kind', 'Maker and model', 'Read through', ...(canKeep() ? ['On the list'] : [])], eqRows.map(e => row([`<b>${esc(e.name)}</b>`, esc(e.kind || ''), esc([e.maker, e.model].filter(Boolean).join(' ')), esc(e.protocol || ''),
    ...(canKeep() ? [`<button type="button" class="linkbtn" data-drop="equipment" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.name)}">Remove</button>`] : [])])), 'rd-eq') : '<p class="muted">No machines on the list yet.</p>'}
${mine.length && canKeep() ? `<p><button type="button" id="rdEqKeep">Keep ${mine.length} ${pl(mine.length, 'machine')} with the site</button></p><p class="small muted">From the list read in on Connections in this browser.</p>` : ''}`)}` };
}

// ---- Team -----------------------------------------------------------------------------------------------------------
// Who can do what is shown only where the database enforces it (supabase/team.sql).
const CAN = [['Owner', 'Everything, including who is on the site, roles, invites, export and deletion'], ['Manager', 'Works the site, says a problem is not one or leaves it, approves repairs (up to a limit if the owner set one), makes API keys'],
  ['Technician', 'Works the site: records, settings and comments. Says whether a finding is real and takes repairs on. Cannot approve them for someone else'], ['Viewer', 'Reads only']];
const NO_ROLES = 'Everyone you add can do everything, so add only people you\'d trust with all of it.';
async function teamView() {
  const data = state.data;
  let members = null, failed = null;
  if (!data.demo) try {
    members = await rpc('monitor_list_members', { p_site: data.id });
    // Whoever is asking is always on the list, so an empty answer is not one.
    if (!members?.length) failed = 'the answer was empty';
  } catch (e) { if (!/could not find the function/i.test(e.message)) failed = e.message; }
  if (failed) return { lead: 'The team list could not be loaded.',
    body: `<p class="banner">${mark('watch')} Who is on this site and what they may do is not known just now: ${esc(failed)}. Reload the page to try again.</p>` };
  if (!members) return { lead: 'Roles aren\'t available yet.',
    body: `${sec('rdTeam', 'Who can do what', `<p>${NO_ROLES}</p><p class="small muted">${data.demo ? 'A demo has one person: you.' : 'Ask Halberd to add or remove someone.'}</p>`)}` };
  const you = members.find(m => m.you);
  const may = m => m.role === 'owner' ? 'Any amount' : m.role === 'manager' ? m.approve_limit == null ? 'No limit' : `€${num(m.approve_limit)}` : 'Cannot approve';
  return { lead: you ? `You are ${you.role === 'owner' ? 'an owner' : `a ${esc(you.role)}`} of this site. ${words(members.length, true)} ${pl(members.length, 'person is', 'people are')} on it.` : `${words(members.length, true)} ${pl(members.length, 'person is', 'people are')} on this site.`,
    body: `${sec('rdTeam', 'Who is on the site', table(['Person', 'Role', 'May approve up to'], members.map(m => row([`<b>${esc(m.name)}</b>${m.you ? ' (you)' : ''}`, esc(cap(m.role)), may(m)])), 'rd-team'))}
${sec('rdRoles', 'What each role can do', `${table(['Role', 'Can'], CAN.map(([r, c]) => row([`<b>${r}</b>`, c])), 'rd-roles')}
<p class="small muted">Every member of the site can read the webhook addresses in Settings, viewers too.</p>
<p class="small muted">Saying a finding is real is not an approval, and nor is a repair task you give yourself, under your own name as its owner. A manager with a limit gives the cost when approving a repair for someone else, on the finding's page or in the question asking whether it is real; without a cost, an owner approves it.</p>`)}` };
}

const subnav = tab => `<nav class="subnav" aria-label="Readers">${TABS.map(([k, l]) => `<a href="#/readers${k ? `/${k}` : ''}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
// ---- The page -------------------------------------------------------------------------------------------------------
export async function modulePage(arg = '', sub, keepAt = null, focus = null) {
  const data = state.data, hash = location.hash, tab = TABS.some(t => t[0] === arg) ? arg : '';
  // Something being tried belongs to the site it was tried on.
  if (view.site !== data) Object.assign(view, { site: data, draft: null, esc: null, routine: null, gap: false });
  if (canKeep()) try { await loadRecords(data, KINDS); } catch (e) { say(e.message, true); }
  const gateway = tab === '' || tab === 'machines' ? await gatewayFiles() : null;
  // The register is a page of its own under this tab (register-page.js).
  if (tab === 'register') { const [m, gateway] = await Promise.all([import('./register-page.js'), gatewayFiles()]); if (location.hash === hash) await m.registerPage(sub, { subnav: subnav(tab), gateway, sec, table, row, when, keep, keepAt, focus }); return; }
  const v = tab === 'alerts' ? alertsView() : tab === 'machines' ? machinesView(gateway) : tab === 'team' ? await teamView() : readingsView(gateway);
  if (location.hash !== hash) return;
  page(`${pageHead({ title: __WORKSPACES__ ? 'Data health' : 'Readers', lead: v.lead, sub: tab === '' || tab === 'machines' ? 'The programs in your factory that read the machines and send what they read.' : '', status: data.demo ? '<span class="prov simulated">Simulated</span>' : '',
    actions: '<a class="btn secondary" href="#/connections">Connections</a>' })}
${subnav(tab)}
<div class="rd">${v.body}</div>`, 'readers', 'wide', keepAt);
  // The frames go on after the render (app.js), which would drop the focus, so it is given after them.
  if (focus) queueMicrotask(() => document.querySelector(focus)?.focus({ preventScroll: true }));

  const redraw = (at, f) => modulePage(tab, sub, at, f);
  document.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { view.days = +b.dataset.days; redraw('#rdGot', `[data-days="${view.days}"]`); });
  if ($('rdBad')) $('rdBad').onclick = () => { view.refused = !view.refused; redraw('#rdRefused', '#rdBad'); };
  if ($('rdGap')) $('rdGap').onclick = () => { view.gap = !view.gap; redraw('#rdGaps', '#rdGap'); };
  document.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => busy(b, async () => {
    const kind = b.dataset.drop, [at, note] = { limit: ['#rdLim', 'Removed a limit'], routine: ['#rdRou', 'Removed a timed routine'], equipment: ['#rdEq', 'Removed a machine from the equipment list'] }[kind];
    if (await keep(() => removeRecord(data, kind, b.dataset.id, { note }), 'Removed.')) await redraw(at, at);
  }));

  // A form is tried (kept on this page only) or kept (saved), by the button pressed.
  const form = (id, at, read, check, tried, saved) => {
    const f = $(id); if (!f) return;
    f.onsubmit = e => {
      e.preventDefault();
      const rec = read(new FormData(f)), problems = check(rec), how = e.submitter?.value || 'try';
      if (problems.length) return say(problems[0], true);
      say('');
      busy(e.submitter, async () => {
        if (how === 'try') tried(rec);
        else { if (!await saved(rec)) return; tried(null); }
        await redraw(at, `#${id} button[value="${how}"]`);
      });
    };
  };
  const nOr = v => { const s = String(v ?? '').trim().replace(',', '.'); return s === '' ? null : Number(s); };
  form('rdLimit', '#rdLim', f => ({ check: f.get('check'), robot: f.get('robot'), watch: nOr(f.get('watch')), act: nOr(f.get('act')) }), limitProblems, r => { view.draft = r; },
    r => { const was = recordsOf(data, 'limit').find(l => l.check === r.check && l.robot === r.robot); return keep(() => saveRecord(data, 'limit', { ...r, id: was?.id || newId(), rev: was?.rev || 0 }, { note: `Kept a limit on ${OWN_CHECKS[r.check].label.toLowerCase()}` }), 'Limit kept. The built-in check stays beside it.'); });
  form('rdEsc', '#rdEscH', f => ({ steps: [0, 1, 2].filter(i => i === 0 || String(f.get(`who${i}`)).trim()).map(i => ({ who: String(f.get(`who${i}`)).trim(), after: i ? nOr(f.get(`after${i}`)) : 0 })) }), escalationProblems, r => { view.esc = r; },
    r => { const was = recordsOf(data, 'escalation')[0]; return keep(() => saveRecord(data, 'escalation', { ...r, id: 'site', rev: was?.rev || 0 }, { note: 'Changed who is told when nobody answers' }), 'Kept. Nothing is sent yet.'); });
  form('rdRoutine', '#rdRou', f => ({ time: f.get('time'), who: String(f.get('who')).trim(), what: f.get('what'), days: f.getAll('day') }), routineProblems, r => { view.routine = r; },
    r => keep(() => saveRecord(data, 'routine', r, { note: 'Kept a timed routine' }), 'Routine kept. Nothing is sent yet.'));
  if ($('rdEqKeep')) $('rdEqKeep').onclick = e => busy(e.currentTarget, async () => {
    const have = new Set(recordsOf(data, 'equipment').map(x => x.name)), add = connectionsList(data).filter(x => !have.has(x.name));
    await keep(async () => { for (const x of add) await saveRecord(data, 'equipment', { name: x.name, kind: x.kind, maker: x.maker, model: x.model, protocol: x.protocol }); }, `Kept ${add.length} ${pl(add.length, 'machine')} with the site.`);
    await redraw('#rdEq', '#rdEq');
  });
}
