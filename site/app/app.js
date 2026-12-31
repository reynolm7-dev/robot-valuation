// The online view: every feature, for the signed-in user's sites or for the demo factory. Pages are hash routes:
//   #/overview  #/jobs  #/apps  #/shifts  #/robots  #/robot/<serial>  #/line  #/weeks  #/parts  #/reports  #/report/<id>  #/settings  #/connect  #/account
// The analysis is the monitor's own code (monitor/*.mjs, copied to engine/ by the build), run in the browser.
import { initSim, simActions, resetSim } from './sim.js';
// Pages few people open load when first visited, to keep the start small (docs/platform/24 §7).
// Once its code is here a page draws without waiting, so nothing can be opened between drawAgain's look at the page and the draw.
// If the person has gone to another page before its code is here, it is not drawn over that one (tools/checks/late.cjs).
export const still = async job => { const h = location.hash, got = await job; if (location.hash !== h) throw new Moved(); return got; };
const lazyPage = (load, name) => { let m; return (...a) => m ? m[name](...a) : still(load()).then(x => (m = x)[name](...a)); };
const systemPage = lazyPage(() => import('./system-page.js'), 'systemPage');
const findingsPage = lazyPage(() => import('./findings-page.js'), 'findingsPage'), findingPage = lazyPage(() => import('./findings-page.js'), 'findingPage');
const factoryWorkspacePage = lazyPage(() => import('./factory-workspace.js'), 'factoryWorkspacePage');
import { workState, markWaiting, inboxRead, soFar, finishTask, takeOn, stepHtml, runStep, PAST } from './work-page.js';
import { closeTask, openFor } from './engine/work.js';
import { countsText, settle as settleItem, standingOf, checkingOf, findItem, currentWork } from './engine/inbox.js';
import { nextStep } from './engine/nextstep.js';
import { issueKey, findingHref, areaOf } from './engine/steps.js';
const workPage = lazyPage(() => import('./tasks-page.js'), 'workPage');
const connectionsPage = lazyPage(() => import('./connections-page.js'), 'connectionsPage');
import { modulesFor, moduleOf } from './modules.js';
import './tip.js';
import { mark } from './marks.js';
import { kpi, kpis, kspark } from './kpi.js';
export { mark };
import { session, signIn, signUp, resetPassword, takeSessionFromUrl, setPassword, esc, when } from './api.js';
import { DEMOS, demoData, listSites, loadSite, saveSettings, saveList, saving } from './data.js';
import { analyseRobot, byRobot, weeklyReport } from './engine/analyse.js';
import { siteSettings, shiftAt, spanName, localHour, workedShift } from './engine/shifts.js';
import { trialLines } from './trial.js';
import { stopStory } from './engine/stops.js';
import { countedAt } from './engine/say.js';
import { checkFix, fixLabel } from './engine/fixes.js';
import { KINDS as FACT_KINDS, makeFact, closeProblem, reopenProblem } from './engine/factnotes.js';
import { lineOf, bottleneck } from './engine/line.js';
import { parseCsv, traceParts, qualityLink } from './engine/parts.js';
import { downtime, weekStats, weekOnWeek, goals, lostHours, serviceDue, hasService } from './engine/insights.js';
import { byMachine, analyseMachine } from './engine/machines.js';
import { wins, jobProgress, partsBetween, partsRead, cycleStarts, trialScore } from './engine/business.js';
import { orderBook, pace } from './engine/schedule.js';
import { rateFactor } from './engine/sim.js';
import { eventLog } from './engine/timeline.js';
import { HEADLINE, tally, fleetTally, addTallies, headline, change, signedOff } from './engine/scorecard.js';
import { TEMPLATES, describeRule, fireRules, newRuleId } from './engine/automations.js';
import { machineLevel, machineNote, machineHref } from './machines-ui.js';
import { commandPages, agentKit, siteInbox, ifHere } from './command.js';
import { loadArt } from './art.js';
import { findIn } from './agent.js';

export const $ = id => document.getElementById(id);
export const here = location.origin + location.pathname;
export const isDemo = new URLSearchParams(location.search).has('demo');
// Which demo site: ?demo=1 is the machine shop, ?demo=packing and ?demo=welding the others.
const demoParam = new URLSearchParams(location.search).get('demo'), demoFactory = demoParam === '1' || !demoParam ? 'shop' : demoParam;
export const LEVEL = { act: 'Act now', watch: 'Watch', ok: 'OK' };
export const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
export const eur = v => v == null ? '' : `${v < 0 ? '−' : ''}€${Math.abs(Math.round(v)).toLocaleString('en-IE')}`;
export const weeks = w => w < 1 ? 'under a week' : `about ${Math.round(w)} week${Math.round(w) === 1 ? '' : 's'}`;
export const worst = f => f?.some(x => x.level === 'act') ? 'act' : f?.some(x => x.level === 'watch') ? 'watch' : 'ok';

export const state = { sites: [], data: null, site: null, robots: [], analyses: new Map(), shell: null, quality: new Map(), machines: [] };

// Success shows as a toast that fades; an error stays in the box at the top until the next page.
let toastTimer;
export function say(text, bad = false) {
  const m = $('msg');
  if (!text || !bad) { m.hidden = true; m.textContent = ''; m.classList.remove('bad'); }
  if (!text) return;
  if (bad) { m.hidden = false; m.textContent = text; m.classList.add('bad'); m.scrollIntoView?.({ block: 'nearest' }); return; }
  let t = $('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4500);
}
// Asks before something that can't be undone, naming the thing and what happens. Resolves true for the named action.
export function ask(text, ok, { danger = true } = {}) {
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'askdlg';
    d.innerHTML = `<p>${esc(text)}</p><div class="askrow"><button type="button" class="secondary" value="no">Cancel</button><button type="button" class="${danger ? 'danger' : ''}" value="yes">${esc(ok)}</button></div>`;
    document.body.append(d);
    const end = v => { d.close(); d.remove(); done(v); };
    d.querySelectorAll('button').forEach(b => b.onclick = () => end(b.value === 'yes'));
    d.addEventListener('cancel', e => { e.preventDefault(); end(false); });
    d.showModal(); d.querySelector('button.secondary').focus();
  });
}
// A record's header: a link back, the title with its status beside it, and its actions top right.
// Top-level pages may open with a one-sentence lead: what is happening and what needs attention, from the page's own figures.
export const pageHead = ({ back, title, titleHtml = '', lead = '', sub = '', status = '', actions = '' }) => `<div class="phead${back ? '' : ' ptop'}">${back ? `<p class="pback"><a href="${back[0]}">${esc(back[1])}</a></p>` : ''}
<div class="phrow"><div class="phtitle"><h1>${titleHtml || esc(title)}</h1>${status}</div>${actions ? `<div class="phacts">${actions}</div>` : ''}</div>${lead ? `<p class="plead">${lead}</p>` : ''}${sub ? `<p class="muted phsub">${sub}</p>` : ''}</div>`;
// Small counts as words for lead sentences ("Two need action now"); larger ones stay as figures.
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const words = (n, cap = false) => { const w = n >= 0 && n < WORDS.length && Number.isInteger(n) ? WORDS[n] : num(n); return cap ? w[0].toUpperCase() + w.slice(1) : w; };
export const busy = async (btn, fn) => { if (btn) btn.disabled = true; try { await fn(); } catch (e) { say(e.message, true); } finally { if (btn) btn.disabled = false; } };
export const show = v => ['signInView', 'setPasswordView', 'appView'].forEach(x => { $(x).hidden = x !== v; });
// keep: a selector whose element should stay where it is on screen (switching a robot's sections keeps the section
// tabs under the pointer instead of jumping back to the top).
export const page = (html, tab, cls = '', keep = null) => {
  const anchor = keep && document.querySelector(keep), y = anchor ? anchor.getBoundingClientRect().top : null;
  $('page').innerHTML = html;
  // The construction lines draw once per session; after that they are simply there.
  $('page').className = cls;
  document.body.classList.toggle('wideapp', cls === 'wide');
  // Older pages sit under the section of the command centre they belong to.
  const rail = { plan: 'map', line: 'map', home: 'overview', robots: 'fleet', jobs: 'production', parts: 'production', money: 'financials', notes: 'maintenance', apps: 'settings', worklog: 'fleet', scorecard: 'intelligence', explore: 'intelligence', periods: 'intelligence', analytics: 'intelligence', why: 'safety' }[tab] || tab;
  const group = groupOf(rail);
  document.querySelectorAll('#tabs a[data-tab]').forEach(a => a.toggleAttribute('aria-current', a.dataset.tab === group?.key));
  document.querySelectorAll('#tabs a[data-page]').forEach(a => a.toggleAttribute('aria-current', a.dataset.page === rail));
  document.querySelectorAll('#tabs .railgrp').forEach(g => { const here = g.dataset.group === group?.key;   // a section this opened closes when you leave it; one you opened stays
    if (here && !g.classList.contains('open')) { railOpen(g, true); g.dataset.auto = '1'; } else if (!here && g.dataset.auto) { railOpen(g, false); delete g.dataset.auto; } });
  crumbs(rail, group);
  sectionTabs(rail, group);
  const after = y != null && document.querySelector(keep);
  if (after) scrollBy(0, after.getBoundingClientRect().top - y); else scrollTo(0, 0);
  // A new address moves focus to the page title, so keyboard and screen reader users start at the top of the new page.
  const h1 = !after && focusNext && $('page').querySelector('h1');
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
};
// Where you are: the site, the section of the rail, then the record when the page is one record of it.
let focusNext = false;
addEventListener('hashchange', () => { focusNext = true; });
// Once the user acts on the new page, later redraws of it leave focus alone.
['pointerdown', 'keydown'].forEach(t => addEventListener(t, () => { focusNext = false; }, true));
// The rail has five entries. Each holds one or more pages, shown as tabs under the breadcrumb.
const RAIL_GROUPS = [
  { key: 'agent', label: 'George', pages: [['agent', 'George'], ['intelligence', 'Intelligence']] },
  { key: 'tasks', label: 'Tasks', pages: [['tasks', 'Tasks']] },
  { key: 'factory', label: 'Factory', pages: [['overview', 'Overview'], ['map', 'Map'], ['fleet', 'Fleet'], ['production', 'Production']] },
  { key: 'records', label: 'Records', pages: [['findings', 'Findings'], ['maintenance', 'Maintenance'], ['safety', 'Safety'], ['financials', 'Financials'], ['reports', 'Reports']] },
  { key: 'setup', label: 'Settings', pages: [['connections', 'Connections'], ['rules', 'Routines'], ['settings', 'Settings']] },
];
// George's page opens on a new conversation; the shift brief and past threads are in its own list.
const pageHref = k => k === 'agent' ? '#/agent/new' : `#/${k}`;
// The newer pages (modules.js) this site can use join their section once its data is in.
function addModules(data) {
  for (const m of modulesFor(data)) { const g = RAIL_GROUPS.find(x => x.key === m.group); if (!g.pages.some(([k]) => k === m.key)) g.pages.push([m.key, m.label]); }
  document.querySelectorAll('#tabs .railgrp').forEach(railPages);
}
const groupOf = rail => RAIL_GROUPS.find(g => g.pages.some(([k]) => k === rail));
function sectionTabs(rail, group) {
  if (!state.data || !group || group.pages.length < 2) return;
  const html = `<nav class="sectabs" aria-label="${esc(group.label)}">${group.pages.map(([k, t]) => `<a href="${pageHref(k)}"${k === rail ? ' aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</nav>`;
  const bc = $('page').querySelector(':scope > nav[aria-label="Breadcrumb"]');
  if (bc) bc.insertAdjacentHTML('afterend', html); else $('page').insertAdjacentHTML('afterbegin', html);
  // On a phone the row is wider than the screen: bring the page you are on into view.
  const row = $('page').querySelector('.sectabs'), on = row.querySelector('[aria-current]');
  if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
}
function crumbs(rail, group) {
  if (!state.data || !rail) return;
  const own = group?.pages.find(([k]) => k === rail);
  const section = group && (group.pages.length > 1 ? group.label : own[1]);
  const title = $('page').querySelector('h1')?.textContent.trim();
  const items = [[state.data.name || 'Your site', '#/overview']];
  if (section && rail !== 'overview') items.push([section, `#/${group.pages[0][0]}`]);
  const greet = rail === 'agent' && !location.hash.startsWith('#/investigation');
  if (title && title !== section && !greet && !(rail === 'overview' && title === 'Overview')) items.push([title, null]);
  else if (items.length > 1) items[items.length - 1][1] = null; else items.push(['Overview', null]);
  const html = `<nav aria-label="Breadcrumb"><ol class="crumbs">${items.map(([t, h]) => `<li>${h ? `<a href="${h}">${esc(t)}</a>` : `<span aria-current="page">${esc(t)}</span>`}</li>`).join('')}</ol></nav>`;
  $('page').insertAdjacentHTML('afterbegin', html);
}
// While a page works something out: a frame-shaped placeholder, named for screen readers.
export const loadingHtml = (what = 'Working it out') => `<div class="skel" role="status" aria-label="${what}"><i class="w40"></i><i class="h"></i><i></i><i class="w60"></i><span class="sr">${what}…</span></div>`;
export const yieldPaint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)));
// ---- The site's data and analysis ---------------------------------------------------------------------------------
export function useData(data) {
  state.data = data; addModules(data);
  const jb = $('jumpBtn'); if (jb) { jb.hidden = false; jb.onclick = openJump; }
  try { state.site = siteSettings(data.settings); } catch (e) { state.site = siteSettings({}); say(`Your site settings have a problem, so defaults are used: ${e.message}`, true); }
  state.robots = byRobot(data.hours, data.events);
  const order = data.settings.line || [];
  state.robots.sort((a, b) => ((order.indexOf(a.serial) + 1) || 99) - ((order.indexOf(b.serial) + 1) || 99) || a.serial.localeCompare(b.serial));
  state.analyses.clear(); state.shell = null; state.history = null;
  state.machines = byMachine(data.machines || []).map(m => ({ m, a: undefined }));
  if (data.demo && !data.settings.reasons) data.settings.reasons = demoReasonsFor(state.robots, state.site);
  // 'This week so far': one report per robot over the same 7 days the app shows, made in the browser from the same data,
  // so the report and the robot's status never describe different weeks. Finished weekly reports follow it.
  data.reports = [...state.robots.map(r => {
    const last = r.hours.at(-1), date = (last?.periodTo || last?.periodFrom || '').slice(0, 10);
    return { id: `now|${r.serial}`, serial: r.serial, soFar: true, week_ending: date, title: `${nameOf(r)}, this week so far`,
      html: () => { try { return weeklyReport({ hours: r.hours, events: r.events, site: state.site }, { title: 'This week so far' }); }
        catch (e) { return `<!doctype html><meta charset="utf-8"><p style="font:15px/1.5 Barlow,Arial,sans-serif;padding:16px">No report yet: ${esc(e.message)}. It starts once the robot has data after its first 3 days.</p>`; } } };
  }).filter(x => x.week_ending), ...data.reports.filter(x => !x.soFar)];
}
// The demo factory comes with reasons already given for most hours older than a day and a half, the way a site looks
// after a week of use; the newest hours are left for the visitor to try.
function demoReasonsFor(robots, site) {
  const out = {};
  for (const r of robots) {
    const end = Math.max(0, ...r.hours.map(h => Date.parse(h.periodFrom) / 1000)), mine = {};
    for (const h of lostHours({ hours: r.hours, events: r.events, start: end - 8 * 86400, end: end - 36 * 3600, minMinutes: 10 })) {
      const hr = localHour(h.from, site.timezone).hour, n = Math.floor(h.from / 3600) % 5;
      mine[h.from] = hr === 12 ? 0 : hr < 6 || hr >= 22 ? 5 : [1, 2, 3, 1, null][n];
      if (mine[h.from] == null) delete mine[h.from];
    }
    out[r.serial] = mine;
  }
  return out;
}
export const nameOf = r => state.data.settings.robots?.[r.serial]?.name || r.robot?.name || [r.robot?.model, r.serial].filter(Boolean).join(' ');
export function analysis(r) {
  if (!state.analyses.has(r.serial)) { const a = analyseRobot({ hours: r.hours, events: r.events, site: state.site }); if (a) Object.defineProperty(a, 'robot', { value: r }); state.analyses.set(r.serial, a); }
  return state.analyses.get(r.serial);
}
// The machines beside the robots, each worked out once.
export const machineRows = () => state.machines.map(x => { if (x.a === undefined) x.a = analyseMachine(x.m); return { m: x.m, a: x.a }; });
// Downtime by cause, OEE, week on week and the journal's goals for one robot, worked out once per analysis.
export function insightsOf(r) {
  const a = analysis(r);
  if (!a?.now) return null;
  if (!a.insights) {
    const causes = state.data.settings.causes || {};
    a.insights = { down: downtime({ hours: r.hours, events: r.events, start: a.start, end: a.end, causes, reasons: state.data.settings.reasons?.[r.serial] }),
      oee: robotOee(r, a),
      wow: weekOnWeek(weekStats(r.hours, { end: a.end, partsPerCycle: state.site.partsPerCycle })),
      goals: goals(a, { hours: r.hours, events: r.events, causes }) };
  }
  return a.insights;
}
// OEE for one robot over the scorecard's last 7 days, from the scorecard's own arithmetic (engine/scorecard.js), so
// the robot page, the command centre and the scorecard show the same number. Quality from linked inspection results.
function robotOee(r, a) {
  const end = dataEnd(), from = end - 7 * 86400, q = qualityFor(r, a);
  const x = tally([r], { from, to: end, cfg: state.site, partsPerCycle: ppc() });
  if (!x.robotsWithData) return null;
  const h = headline(x, { quality: q?.parts ? { good: q.parts - q.fails, scrap: q.fails } : null });
  return { availability: h.uptime, uptime: h.uptime, utilisation: h.utilisation, speed: h.performance, faster: false, quality: h.quality, inspected: q?.parts ?? 0,
    idealFrom: state.site.target ? 'target' : 'normal', cycles: x.cycles, plannedHours: x.plannedHours, runningHours: x.runningHours,
    oee: h.quality != null ? h.oee : null, withoutQuality: h.uptime != null && h.performance != null ? h.uptime * h.performance : null, tally: x };
}
// Inspection results for this robot's week: from the Parts page once traced, and in the demo from its own files.
function qualityFor(r, a) {
  const d = state.data;
  let src = state.quality.get(r.serial);
  if (!src && d.demo && d.partsCsv && d.qualityCsv && r.serial === '20225300417') {
    src = { recs: traceParts(parseCsv(d.partsCsv), r.hours), rows: parseCsv(d.qualityCsv) };
    state.quality.set(r.serial, src);
  }
  if (!src?.rows) return null;
  const q = qualityLink(src.recs.filter(x => x.start >= a.start && x.start < a.end), src.rows);
  return q.parts ? q : null;
}

// ---- The shell: the few figures that matter in a ledger along the top, what needs you as chips under it, and an
// outliner of every robot by status down the side. Every figure opens a tooltip that says how it was worked out.
export const lvlOf = a => a?.now ? worst(a.findings) : 'learning';
export const LEVEL_OF = { ...LEVEL, learning: 'Learning' };
export const noteOf = a => { if (!a?.now) return 'Learning its normal'; const f = a.findings.filter(x => x.level !== 'ok');
  return f.length ? f.map(x => x.check.toLowerCase()).slice(0, 2).join(', ') : `${pc(insightsOf(a.robot)?.oee?.uptime)} uptime, 7 days`; };
export function shellData() {
  if (state.shell) return state.shell;
  const s = state.data.settings, rows = state.robots.map(r => ({ r, a: analysis(r) }));
  // The robots as one line or as separate cells (line.mjs), and the one with the least spare time. What a line makes is the count.
  const line = state.robots.length > 1 ? lineOf(state.robots.map(r => ({ name: nameOf(r), hours: r.hours })), { end: dataEnd(), flow: s.flow || null, partsPerCycle: ppc() }) : null;
  const bn = line && bottleneck(line.profiles, { one: line.one, eurPerPart: eurPart(), partsPerWeek: line.profiles.at(-1).week * ppc() });
  return (state.shell = { rows, line, bn });
}
export function renderShell(sel = null) {
  const L = $('ledger'), O = $('outliner');
  if (!state.data || !state.robots.length) { L.hidden = O.hidden = true; return; }
  // The ledger and outliner are for moving between robots and machines, so they show only on those pages. Everywhere
  // else the page gets the full width, and Home says what needs doing in its own words.
  if (!['robots', 'line', 'plan'].includes((location.hash.split('/')[1] || '').split('?')[0])) { L.hidden = O.hidden = true; return; }
  const { rows } = shellData();
  const open = r => `#/robots/${encodeURIComponent(r.serial)}`;
  const by = l => rows.filter(x => lvlOf(x.a) === l);
  const fig = (id, k, v, tip) => `<div class="fig"><button type="button" class="figbtn" aria-describedby="${id}" aria-expanded="false"><span class="k">${k}</span><span class="v">${v}</span></button><div class="tip" role="tooltip" id="${id}">${tip}</div></div>`;
  const kv = list => `<dl class="tipkv">${list.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const stopsOf = x => x.a?.stops?.length || 0, stops = rows.reduce((n, x) => n + stopsOf(x), 0);
  const latest = Math.max(0, ...rows.map(x => x.a?.latest).filter(Boolean).map(h => Date.parse(h.periodTo || h.periodFrom)));
  // Decision figures first: the status of every robot and machine, and how much of the time the robots ran while on,
  // against their normal.
  // The simulated parts figure, which leads to no action on its own, comes after; the journal and history are links.
  const mrows = machineRows();
  const counts = ['act', 'watch', 'ok', 'learning'].map(l => [l, by(l).length + mrows.filter(x => (x.a ? machineLevel(x.a) : 'learning') === l).length]).filter(([, n]) => n);
  const prod = rows.map(x => ({ x, p: insightsOf(x.r)?.wow?.rows.find(m => m.key === 'producing') })).filter(y => y.p);
  const meanOf = v => v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  const prodNow = meanOf(prod.map(y => y.p.now)), prodNorm = meanOf(prod.map(y => y.p.avg).filter(v => v != null));
  const goalsAll = rows.flatMap(x => insightsOf(x.r)?.goals || []);
  const figs = [
    fig('tipStatus', 'Robots and machines', counts.map(([l, n]) => `<span class="lvl ${l}">${n} ${LEVEL_OF[l]}</span>`).join(' '),
      `<b class="tiph">Robots and machines, each against its own normal</b>${kv([...rows.map(x => [esc(nameOf(x.r)), `<span class="lvl ${lvlOf(x.a)}">${LEVEL_OF[lvlOf(x.a)]}</span>`]),
        ...mrows.map(x => { const l = x.a ? machineLevel(x.a) : 'learning'; return [esc(x.m.machine.name), `<span class="lvl ${l}">${LEVEL_OF[l]}</span>`]; })])}<p class="muted">The worst check decides each one's status.</p>`),
    prodNow != null && fig('tipProd', 'Robots running while on', `${pc(prodNow)}${prodNorm != null ? `<span class="norm">normal ${pc(prodNorm)}</span>` : ''}`,
      `<b class="tiph">How this was worked out</b><p>Share of the time each robot was switched on that its program was running this week, averaged over the robots${prodNorm != null ? ', against the average of the weeks before' : ''}.</p>${kv(prod.map(y => [esc(nameOf(y.x.r)), `${pc(y.p.now)}${y.p.avg != null ? `, normal ${pc(y.p.avg)}` : ''}`]))}<p class="muted"><a href="#/weeks">See every week</a></p>`),
    fig('tipStops', 'Stops this week', String(stops),
      `<b class="tiph">Protective, safeguard and emergency stops</b>${kv(rows.map(x => [esc(nameOf(x.r)), String(stopsOf(x))]))}<p class="muted">Open a robot to see what came before each one. <a href="#/weeks">See every week</a></p>`),
    `<nav class="flinks" aria-label="More">${latest ? `<span class="fresh">Data to ${esc(when(latest))}</span>` : ''}<a href="#/weeks">Weeks${goalsAll.length ? `, ${goalsAll.filter(x => x.met).length} of ${goalsAll.length} goals met` : ''}</a><a href="#/tv">TV board</a></nav>`
  ].filter(Boolean).join('');
  const chips = l => [...by(l).map(x => `<a class="achip ${l}" href="${open(x.r)}">${mark(l)}<span class="w">${LEVEL[l]}</span><span>${esc(nameOf(x.r))}, ${esc(noteOf(x.a))}</span></a>`),
    ...mrows.filter(x => machineLevel(x.a) === l).map(x => `<a class="achip ${l}" href="${machineHref(x.m.id)}">${mark(l)}<span class="w">${LEVEL[l]}</span><span>${esc(x.m.machine.name)}, ${esc(machineNote(x.a))}</span></a>`)];
  // Act now always shows in full. Watch items fold into one button once the row would hold more than three chips,
  // so the one or two things to do this week aren't lost among things to keep an eye on.
  const act = chips('act'), watch = chips('watch'), fold = act.length + watch.length > 3 && watch.length > 1;
  const watchBtn = `<button type="button" class="achip watch more" id="watchMore" aria-expanded="${state.watchOpen ? 'true' : 'false'}" aria-controls="watchChips">${mark('watch')}<span class="w">${LEVEL.watch}</span><span>${state.watchOpen ? 'Hide' : 'Show'} ${watch.length} to keep an eye on</span></button>`;
  const needs = fold ? [...act, watchBtn, `<span class="watchset" id="watchChips"${state.watchOpen ? '' : ' hidden'}>${watch.join('')}</span>`] : [...act, ...watch];
  L.innerHTML = `<div class="figs">${figs}</div><div class="needs" role="region" aria-label="To do"><span class="k">To do</span>${needs.join('') || '<span class="muted">Nothing this week.</span>'}</div>`;
  const wb = $('watchMore'); if (wb) wb.onclick = () => { state.watchOpen = !state.watchOpen; renderShell(sel); $('watchMore')?.focus(); };
  L.hidden = false;
  O.hidden = true;   // the command centre keeps the ledger and drops the outliner: Fleet lists every robot
}
addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.fig.open').forEach(f => { f.classList.remove('open'); f.querySelector('.figbtn').setAttribute('aria-expanded', 'false'); }); });

// Every section on a page becomes a framed window: its h2 as the header band, what follows up to the next h2 inside.
// Runs after each render and whenever a page fills in a part later (the line summary, traced parts, a robot tab).
export function frameSections(root = $('page')) {
  const parents = new Set([...root.querySelectorAll('h2')].map(h => h.parentElement)
    .filter(p => !p.closest('.win, .fpanel, .vpanel, .panel, .authcard, .outliner, .choices, .tip, .tvtile, .sechead, .ax, .v-sec, .v-side, .tstrip, .nymargin')));
  for (const p of parents) {
    let win = null;
    for (const el of [...p.children]) {
      if (el.tagName === 'H2') {
        win = document.createElement('section'); win.className = 'win';
        if (el.id) { win.id = el.id; el.removeAttribute('id'); }
        el.before(win); const head = document.createElement('div'); head.className = 'winhead'; head.append(el); win.append(head);
        const body = document.createElement('div'); body.className = 'winbody'; win.append(body); win = body;
      } else if (win && !el.matches('.savebar, script')) win.append(el);
      else win = null;
    }
  }
}
// A table's headings go in a <thead>, and each sits over its column the way the cells do: figures on the right.
function headTables(root = $('page')) {
  for (const t of root.querySelectorAll('table:not([data-head])')) {
    t.dataset.head = '';
    const top = t.rows[0];
    if (!t.tHead && top?.cells.length > 1 && [...top.cells].every(c => c.tagName === 'TH')) t.createTHead().append(top);
    const head = t.tHead?.rows[0], row = head && [...t.tBodies].flatMap(b => [...b.rows]).find(r => r.cells.length === head.cells.length);
    if (row) [...head.cells].forEach((c, k) => c.classList.toggle('n', row.cells[k].matches('.n, .num')));
  }
  // On a phone a stack-sm table reads as a list (app.css), so each cell carries its own heading, whenever rows arrive.
  for (const r of root.querySelectorAll('table.stack-sm > :not(thead) > tr:not([data-l])')) {
    r.dataset.l = '';
    const heads = r.closest('table').tHead?.rows[0].cells; let at = 0;
    for (const c of r.cells) { const h = heads?.[at]; if (at && h && !c.dataset.label && !h.querySelector('.vh')) c.dataset.label = h.textContent.trim(); at += c.colSpan; }
  }
}
// A chart wider than its place scrolls sideways. It then takes focus, so the arrow keys can move it.
function reachCharts(root = $('page')) {
  for (const c of root.querySelectorAll('.tline:not([tabindex])')) if (c.scrollWidth > c.clientWidth + 1 && !c.querySelector('a, button, [tabindex]')) {
    c.tabIndex = 0; c.setAttribute('role', 'group'); c.setAttribute('aria-label', 'Chart, scrolls sideways'); }
}
new MutationObserver(() => { if (!framing) { framing = true; try { frameSections(); headTables(); reachCharts(); } finally { framing = false; } } })
  .observe(document.getElementById('page'), { childList: true, subtree: true });
let framing = false;
// A figure with its working: hover or focus shows it, a click or tap pins it, Escape closes it.
document.addEventListener('click', e => { const b = e.target.closest('.figbtn'); if (!b) return;
  const on = b.getAttribute('aria-expanded') !== 'true';
  document.querySelectorAll('.figbtn[aria-expanded="true"]').forEach(x => { x.setAttribute('aria-expanded', 'false'); x.parentNode.classList.remove('open'); });
  b.setAttribute('aria-expanded', String(on)); b.parentNode.classList.toggle('open', on); });
// Map modes: the plan coloured by one measure at a time, like a strategy game's map lenses. Darker is more of it.
// Each lens gives a robot's value, how to say it, and the scale its shades run over (widened to fit the values), so
// three robots a hair apart aren't painted lightest and darkest. Robots with no value yet stay uncoloured.
export const LENSES = [
  ['status', 'Status'],
  ['producing', 'Time producing', ({ a }) => a?.now?.productiveShare, v => `${Math.round(v * 100)}% producing`, [0.75, 1], 'time producing'],
  ['stops', 'Stops', ({ a }) => a?.now ? a.stops.length : null, v => `${v} stop${v === 1 ? '' : 's'} this week`, [0, 4], 'stops'],
  ['wear', 'Wear', ({ a }) => a?.trend?.ready ? Math.max(0, ...a.trend.joints.map(j => j.riseNow ?? 0)) : null,
    (v, { a }) => { if (v < 0.01) return 'no joint wearing'; const j = a.trend.joints.filter(x => x.riseNow != null).sort((p, q) => q.riseNow - p.riseNow)[0]; return `${j.name} current +${Math.round(v * 100)}% on its normal`; }, [0, 0.3], 'wear'],
  ['energy', 'Energy a part', ({ a }) => a?.power?.perPartWh ?? null, v => `${v.toFixed(1)} Wh a part`, [0, 0], 'energy a part'],
  ['oee', 'OEE', ({ r }) => { const o = insightsOf(r)?.oee; return o ? o.oee ?? o.withoutQuality : null; }, (v, { r }) => `${Math.round(v * 100)}%${insightsOf(r).oee.oee == null ? ' before quality' : ' OEE'}`, [0.5, 1], 'OEE'],
];
state.lens = 'status';
// Service due: hours switched on since the last service, against the interval in Settings. The last service is the date
// set in Settings, or else the latest repair whose note says "service".
function lastServiceOf(r) {
  const set = state.data.settings.serviceLast?.[r.serial];
  const rep = (state.data.repairs?.[r.serial] || []).filter(x => /service/i.test(x.what)).map(x => x.date).sort().at(-1);
  const d = set || rep;
  return d ? Date.parse(`${d}T00:00:00Z`) / 1000 : null;
}
export const serviceOf = r => serviceDue({ ...state.data.settings.service, hours: r.hours, lastService: lastServiceOf(r), today: state.data.demo ? dataEnd() : Date.now() / 1000 });   // hours, months, cycles
// A date kept as 2026-12-22, as people write it: Tue 22 Dec.
export const isoDay = d => d ? dayOf(Date.parse(`${d}T12:00:00Z`) / 1000) : '';
export const dayOf = t => new Date(t * 1000).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', ...(new Date(t * 1000).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }).replace(',', '');
// ---- Notes from the floor: what people know about a robot or machine, pinned with the signals from that moment.
export const notesOf = () => state.data.settings.notes || [];
// Factory notes: goals, known problems and decisions, newest first, in the site settings (engine/factnotes.js).
// Editing an example note from the demo makes it your own, so it is no longer labelled as an example.
const factsOf = () => state.data.settings.facts || [];
const nowSec = () => Math.floor(Date.now() / 1000);
const factLine = n => `${FACT_KINDS[n.kind].label}: ${n.text}`;
const factSubject = n => n.subject.startsWith('robot:') ? n.subject : 'site';
async function saveFact(input) {
  const n = makeFact(input, { by: myName(), now: nowSec() });
  await saveList(state.data, 'facts', [n, ...factsOf()], `Added a note. ${factLine(n)}`, factSubject(n));
  return n;
}
async function editFact(id, changes) {
  const old = factsOf().find(n => n.id === id); if (!old) throw new Error('That note has been deleted.');
  const n = { ...makeFact({ ...old, ...changes, id }, { by: old.by, now: old.at, source: 'person' }), ...(old.closedAt ? { closedAt: old.closedAt, closedBy: old.closedBy } : {}), editedBy: myName(), editedAt: nowSec() };
  await saveList(state.data, 'facts', factsOf().map(x => x.id === id ? n : x), `Edited a note. ${factLine(n)}`, factSubject(n));
  return n;
}
async function closeFact(id) {
  const list = closeProblem(factsOf(), id, { by: myName(), now: nowSec() }), n = list.find(x => x.id === id);
  await saveList(state.data, 'facts', list, `Closed a known problem: ${n?.text || ''}`, n ? factSubject(n) : 'site');
}
async function reopenFact(id) {
  const list = reopenProblem(factsOf(), id), n = list.find(x => x.id === id);
  await saveList(state.data, 'facts', list, `Reopened a known problem: ${n?.text || ''}`, n ? factSubject(n) : 'site');
}
async function deleteFact(id) {
  const n = factsOf().find(x => x.id === id);
  await saveList(state.data, 'facts', factsOf().filter(x => x.id !== id), n ? `Deleted a note. ${factLine(n)}` : null, n ? factSubject(n) : 'site');
}
export const subjectName = sub => { if (sub?.startsWith('robot:')) { const r = state.robots.find(y => y.serial === sub.slice(6)); return r ? nameOf(r) : sub.slice(6); }
  if (sub?.startsWith('machine:')) return state.machines.find(y => y.m.id === sub.slice(8))?.m.machine.name || sub.slice(8); return ''; };
export const subjectLink = sub => sub.startsWith('robot:') ? `#/robot/${encodeURIComponent(sub.slice(6))}/notes` : `#/machine/${encodeURIComponent(sub.slice(8))}`;
// Under the greeting on a real site: how far into the four-week trial it is, and where the scorecard is.
function trialNote() {
  if (state.data.demo) return '';
  const t = trialData(); if (!t || t.days >= 28) return '';
  const left = Math.max(1, Math.ceil(28 - t.days));
  return `<p class="trialnote">Free trial: ${left} day${left === 1 ? '' : 's'} left. <a href="#/trial">See what Halberd has found so far</a></p>`;
}
// The trial scorecard, for Home and the printable page.
export function trialData(found = null) {
  const d = state.data, out = outputRobot();
  const reasonsGiven = state.robots.reduce((n, r) => n + whyHours(r).filter(h => d.settings.reasons?.[r.serial]?.[h.from] != null).length, 0);
  const lostHours = state.robots.reduce((n, r) => n + whyHours(r).length, 0);
  return trialScore({ robots: state.robots.map(r => ({ name: nameOf(r), hours: r.hours, events: r.events })), output: out?.hours || [], causes: d.settings.causes || {},
    reasonsGiven, lostHours, now: dataEnd(), partsPerCycle: ppc(), eurPerPart: eurPart(), found });
}
// ---- Shop-floor TV: every robot and machine on one screen, large enough to read across the floor ------------------------
// A real site reloads its data every 5 minutes; the clock ticks every 30 seconds. The screen is kept awake
// where the browser allows it.
export const tvState = { timer: null, clock: null, lock: null };
export function tvStop() { clearInterval(tvState.timer); clearInterval(tvState.clock); tvState.timer = tvState.clock = null;
  tvState.lock?.release?.().catch(() => {}); tvState.lock = null; }
// ---- Why the program stopped: one tap a lost hour, at the cell ---------------------------------------------------------
// The monitor sees that the program stopped, not why. Each hour that lost 10 minutes or more for other reasons than a
// safety stop gets a row of reasons; one tap saves it and the downtime chart splits the lost time by reason.
state.whyAll = false;
export function whyHours(r) {
  const a = analysis(r); if (!a?.end) return [];
  return lostHours({ hours: r.hours, events: r.events, start: a.end - 7 * 86400, end: a.end + 1, minMinutes: 10 });
}
// "/" focuses the search on a list page
// ⌘K or Ctrl+K opens the same list from anywhere, as the horizon bar's Ask or jump does.
addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || $('jump')?.open) return;
  e.preventDefault(); openJump();
});
addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  const q = $('repQ'); if (q) { e.preventDefault(); q.focus(); }
});

// Unsaved changes: a bar at the top with Discard and Save while a form has changes, and a question before leaving.
export function setDirty(on, save, discard) {
  state.dirty = on;
  let bar = $('saveBar');
  if (!on) { if (bar) bar.hidden = true; return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'saveBar'; bar.className = 'dirtybar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Unsaved changes');
    bar.innerHTML = '<span>Unsaved changes</span><span class="sbacts"><button type="button" class="secondary small" id="saveBarDiscard">Discard</button><button type="button" class="small" id="saveBarSave">Save</button></span>';
    document.body.append(bar); }
  $('saveBarSave').onclick = save; $('saveBarDiscard').onclick = discard; bar.hidden = false;
}
// The same question while a save is waiting or on its way.
addEventListener('beforeunload', e => { if (state.dirty || saving()) e.preventDefault(); });

// ---- Start: signed in with no sites yet --------------------------------------------------------------------------------
function startPage() {
  page(`<h1>Welcome to Halberd</h1>
<p class="lead">Start planning a factory, or connect equipment at a site that is already operating.</p>
<div class="choices"><div class="panel"><h2 class="plain">Plan a factory</h2><p>Build a persistent factory brief: product, demand, production process and operating assumptions. You can start before buying your first machine.</p><a class="btn" href="#/factories">Open Factory Workspaces</a></div>
<div class="panel"><h2 class="plain">Connect an operating site</h2><p>Connect a Universal Robots arm. A small PC beside it reads the controller, and your first figures arrive within the hour.</p><a class="btn secondary" href="#/connect">Connect a robot</a></div>
<div class="panel"><h2 class="plain">Explore the demo</h2><p>See the monitoring dashboard using simulated factory data. No real factory is shown.</p><a class="btn secondary" href="?demo=1#/overview">Open the demo factory</a></div></div>`, '');
}

// ---- Home: what the site made today and what it is worth, what to do next with what it pays, what went well ---------
// Output is counted at the last robot on the line, whose cycles are finished parts. Every € figure is that count times
// the site's own value of a part (Settings, Output and cost); without one the € figures are left out.
export const outputRobot = () => state.robots.at(-1);
let ends = {};   // read once for the robots as loaded: a refresh makes a new list
export const dataEnd = () => (ends.of === state.robots ? ends : ends = { of: state.robots, at: Math.max(0, ...state.robots.flatMap(r => r.hours.map(h => Date.parse(h.periodTo || h.periodFrom) / 1000)).filter(Number.isFinite)) }).at;
export const num = v => v == null ? 'n/a' : Math.round(v).toLocaleString('en-IE');   // nothing known is never 0
export const ppc = () => state.site.partsPerCycle || 1;
export const eurPart = () => +state.data.settings.eurPerPart > 0 ? +state.data.settings.eurPerPart : null;
const eurStop = () => +state.data.settings.eurPerStoppedHour > 0 ? +state.data.settings.eurPerStoppedHour : null;
function setupSteps() {
  const s = state.data.settings;
  return [
    { done: state.robots.length > 0, text: 'Connect a robot', href: '#/connect', go: 'Connect a robot', why: 'Add your site, run the ten-second setup check on the factory PC, then start the monitor. It sends one summary an hour, read-only.' },
    { done: !state.site.noShifts, text: 'Set your shifts', href: '#/settings/setShifts', go: 'Set shifts', why: 'Output, the handover sheet and the best-shift win all follow your shift times. Until then planned time is the hours each robot usually runs.' },
    { done: state.robots.length > 0 && state.robots.every(r => s.robots?.[r.serial]?.name), text: 'Name each robot', href: '#/settings', go: 'Name robots', why: 'Names like "Cell 3: deburr and pack" show everywhere instead of serial numbers.' },
    { done: +s.eurPerPart > 0, text: 'Say what a part is worth', href: '#/settings', go: 'Add part value', why: 'Turns parts into euro on this page, in the trial scorecard and in every report.' },
    { done: !!(s.hooks?.chat || s.hooks?.workorder) || !!state.data.demo, text: 'Send alerts to your team chat', href: '#/settings/setHooks', go: 'Add chat alerts', why: 'Act now alerts post to Teams, Slack or Google Chat, so they reach a phone straight away.' },
    { done: hasService(s.service), text: 'Add the service interval', href: '#/settings', go: 'Add interval', why: 'Halberd then says when each robot\'s service falls due, by hours switched on, months or cycles, and adds it to your calendar.' },
  ];
}
// What the inbox needs that only this file knows: to-dos from the site's rules (one per rule, subject and day, from the last
// week), problems whose repair is being checked, where each problem stands, and what is good to know but asks for nobody.
function inboxMore() {
  const rules = ruleFirings().filter(f => ruleHas(f.rule, 'todo')).map(x => { const w = x.rule.when, who = x.rule.then.find(a => a.type === 'todo').who;
    return { key: x.key, id: w.type === 'check' && w.check && x.subject.startsWith('robot:') ? `${x.subject.slice(6)}:${w.check}` : '', sev: w.type === 'check' && w.level === 'act' ? 'crit' : 'attn', name: '', title: x.title,
      fact: `From the rule ${x.rule.name}${who ? `, for ${who}` : ''}${x.detail ? `. ${x.detail}` : ''}`, href: subjectHref(x.subject) }; });
  const why = state.robots.reduce((n, r) => n + whyHours(r).filter(h => state.data.settings.reasons?.[r.serial]?.[h.from] == null).length, 0), so = lastShift();
  const info = [...(why ? [{ id: 'reasons', title: `Give a reason for ${why} hour${why === 1 ? '' : 's'} that lost time`, fact: state.robots.length > 1 ? 'Shows where the time went on the Line page' : 'Shows where its time went, on its own page', href: '#/why' }] : []),
    ...(so && !signoffFor(so) ? [{ id: 'signoff', title: `Sign off ${spanName(so, state.site)}`, fact: `Halberd counted ${num(so.counted)} parts`, href: '#/shifts' }] : [])];
  const list = recordNow()?.list;
  return { rules, info, records: list || [], standing: standingOf(list || []), checking: checkingOf(list, fixesBeingChecked()), kept: list ? record.stillOpen() : [] };
}
// Repairs still being checked, as an arm's own hours tell it, before the findings record has loaded.
const fixesBeingChecked = () => fixList().filter(f => fixCheck(f).status === 'checking').flatMap(f => f.checks.map(c => `${f.serial}:${c}`));
// Problems someone has closed as no problem, or left as they are, while the readings still show them, and repaired ones only the
// week's average still shows (lag): the floor and the inbox leave them out. The findings record says which, follows repairs, and says where each problem stands. It loads only on a
// site where someone has answered a finding, recorded a repair or finished a task on one.
let record = null, asking = null;
function recordNow() {
  const s = state.data.settings;
  if (!(s.findings || []).some(x => x.answer || x.left) && !s.fixes?.length && !(s.work || []).some(w => w.state !== 'dismissed' && findingHref(w.issue))) return null;
  if (!record) asking ||= arrive(import('./findings.js').then(m => { record = m; return recordNews(m.siteFindings().list); }).catch(() => { asking = null; }));
  return record?.siteFindings() || null;
}
// Whether the record says something the page did not know without it.
function recordNews(list) {
  const known = new Set(fixesBeingChecked().map(issueKey)), stands = standingOf(list), work = state.data.settings.work || [];
  return currentWork(list, work).length < work.length || closedProblems().length || [...stands.values()].some(x => x !== 'new' && x !== 'checking') || list.some(f => f.returned || f.unsure) || [...known].some(k => stands.get(k) !== 'checking') || list.some(f => f.state === 'checking' && !known.has(issueKey(`${f.subject}:${f.check}`)));
}
// What loads after the first draw: the findings record and the newer areas (areas.js). Each says whether it brought news, and the
// page is drawn again once for both; on a page that lists the inbox the second is waited for, for two seconds at most.
let coming = 0, news = false;
async function arrive(job) { coming++; news = await job || news; coming--; settleCount(); if (coming && LISTS.test(location.hash)) setTimeout(drawAgain, 2000); else drawAgain(); }
// Once both are in, the count in the menu is shown; "so far" goes unless what loaded changes the list, which is then drawn again.
function settleCount() {
  if (coming || !state.data || areasIn !== state.data) return;
  countOf = state.data; waitingCount(); if (document.querySelector('#page [data-redraw]')) news = true; if (!news) document.querySelectorAll('[data-sofar]').forEach(x => x.remove());
}
// Whether a field holds something other than what the page was drawn with: words typed, a box ticked, another choice made.
const edited = x => /^(checkbox|radio)$/.test(x.type) ? x.checked !== x.defaultChecked : x.options ? x.selectedIndex !== Math.max(0, [...x.options].findIndex(o => o.defaultSelected)) : x.value !== x.defaultValue;
// Not over an open question or form, a field someone is in or has filled in, unsaved changes or an error just said; the next draw picks it up.
function drawAgain() {
  const at = document.activeElement;
  if (!news) return; news = false;
  if (state.dirty || !$('msg').hidden || document.querySelector('dialog[open], #page form:not([hidden]):is(#wkAdd, #quForm, #quWhyBox, #quAccept, #drForm, #drWhyBox, #swForm, .nysform, .pe-form), #page details[open] > form') || [...$('page').querySelectorAll('input, select, textarea')].some(edited) || ($('page').contains(at) && at.matches('input, select, textarea, [contenteditable]'))) return;
  // The button or heading someone was just handed keeps the focus, and the page its place.
  const by = !at.id && $('page').contains(at) && ['data-item', 'data-pick', 'data-id', 'href'].find(k => at.hasAttribute(k)), y = scrollY, on = location.hash;
  const held = at.id ? `#${CSS.escape(at.id)}` : by && `#page ${at.matches('.nstep') ? '.nstep' : at.localName}[${by}="${CSS.escape(at.getAttribute(by))}"]`, nth = held ? Math.max(0, [...document.querySelectorAll(held)].indexOf(at)) : 0;
  route().then(() => { if (location.hash !== on) return; scrollTo(0, y); if (held) { const now = document.querySelectorAll(held); (now[nth] || now[0])?.focus({ preventScroll: true }); } });   // some pages draw after a load
}
// The newer areas' items, once for the site in view. A page that doesn't list the inbox only has the count in the menu changed.
// Its code and records are as large as a page's, so a page that isn't mainly a list of them has a few seconds to itself first.
let areas = null, areasOf = null, areasIn = null, countOf = null, areasT = 0;   // areasIn: the site whose areas have loaded, or could not be; countOf: whose count is whole
inboxRead.whole = () => !!state.data && countOf === state.data;
const LISTS = /^#\/(overview|today|tasks|approvals)\b/;
function askAreas() { clearTimeout(areasT); if (state.data && areasOf !== state.data) areasT = setTimeout(loadAreas, /^#\/(today|tasks|approvals)\b/.test(location.hash) ? 0 : 4000); }
function loadAreas() {
  const data = state.data; areasOf = data;
  const all = () => { try { return JSON.stringify(siteInbox().counts); } catch { return ''; } };
  arrive(new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 2000 }) : setTimeout(r, 300)).then(() => import('./areas.js')).then(async m => { await m.loadAreas(data);
    if (state.data !== data) return false;
    const was = all(); areas = m; if (was === all()) return false;
    return LISTS.test(location.hash); }).catch(() => { areasOf = null; return false; }).then(changed => { if (state.data === data) areasIn = data; return changed; }));
}
function closedProblems() {
  const key = f => `${f.subject}:${f.check}`, list = recordNow()?.list || [], open = new Set(list.filter(f => f.open).map(key));
  return list.filter(f => (f.lag || (f.state === 'wrong' || f.state === 'left') && f.seen) && !open.has(key(f))).map(key);
}
// Verified fixed: what was done for each problem, and Halberd's check of the same signal in the hours after.
export const fixList = () => (state.data.settings.fixes || []).filter(f => state.robots.some(r => r.serial === f.serial));
const fixChecks = new WeakMap();
export function fixCheck(f) {
  if (!fixChecks.has(f)) { const r = state.robots.find(y => y.serial === f.serial); fixChecks.set(f, checkFix(r?.hours || [], f, { partsPerCycle: ppc(), stories: (r?.events || []).map(stopStory) })); }
  const c = fixChecks.get(f), was = recordNow() && record.cameBack(f); return was ? { ...c, status: was, gain: null } : c;
}
export const fixStatus = c => `<span class="fixst ${c.status}">${mark({ fixed: 'ok', better: 'watch', still: 'act' }[c.status] || 'learning')}${esc(fixLabel(c))}</span>`;
const fixGain = (c, ep) => c.status === 'checking' || c.gain == null ? '' : c.gain > 0 ? `${num(c.gain)} more parts${ep ? ` (${eur(c.gain * ep)})` : ''} in the ${c.ran} running hours after, from a faster pace` : `No extra parts in the ${c.ran} running hours after`;
// The latest fixes on Home, under the to-dos.
function fixesMini(n = 2) {
  const list = fixList().sort((a, b) => b.at - a.at).slice(0, n), ep = eurPart();
  if (!list.length) return '';
  return `<div class="fixmini cardfoot"><h3 class="minih">Fixes</h3><ul>${list.map(f => { const r = state.robots.find(y => y.serial === f.serial), c = fixCheck(f), g = fixGain(c, ep);
    return `<li><span><b>${esc(nameOf(r))}</b>: ${esc(f.checks.map(x => x.toLowerCase()).join(', '))}. ${esc(f.what)}, ${esc(dayOf(f.at))}.</span>${fixStatus(c)}${g ? `<span class="small muted">${esc(g)}</span>` : ''}</li>`; }).join('')}</ul><p class="small"><a href="#/money">All fixes on the Money page</a></p></div>`;
}
// Who is doing this, for "Taken by": the name part of the signed-in email, or You in the demo.
export const myName = () => state.data.demo ? 'You' : (session()?.email || '').split('@')[0].slice(0, 40) || 'Someone';
// Today's list: the first three of the inbox, with what can be done about each beside it.
const TODO = { crit: 'act', warn: 'watch', attn: 'todo', ok: 'ok', idea: 'todo' };
// One of them: its next step (engine/nextstep.js) on a secondary button, then Done. The row itself already opens what it is
// about, so a step that is a link there has no "Open" beside it. A task whose problem has gone has only the one thing to do.
function todoRow(x) {
  const step = nextStep(x), more = step.more.filter(m => m.do === 'take');   // an order or a line can also be made a task here
  return `<li class="${TODO[x.sev]}"><a href="${esc(x.href || '#/tasks')}"><span class="tdmark">${mark(TODO[x.sev])}</span><span class="tdtext"><b>${esc(x.name ? `${x.title}, ${x.name}` : x.title)}</b>${x.fact ? `<span class="small muted">${esc(x.fact)}</span>` : ''}</span>${step.href ? '' : '<span class="btn secondary small tdgo">Open</span>'}</a><span class="tdacts">${stepHtml({ ...step, more }, x.id, { quiet: true })}${x.source === 'fixed' || areaOf(x.id) ? '' : `<button type="button" class="linkbtn" data-todo="${esc(x.id)}" data-st="done">Done</button>`}</span></li>`;
}
function todoHtml(B) {
  const main = [...B.action, ...B.review, ...B.approval], more = main.length - 3;
  return `<h2 id="todoH" tabindex="-1">Needs you</h2>${main.length ? `<p class="small nycount" data-inbox="${countsText(B.counts)}">${countsText(B.counts)}${soFar()}</p><ul class="todo">${main.slice(0, 3).map(todoRow).join('')}</ul>${more > 0 ? `<p class="small muted"><a href="#/tasks">${num(more)} more on Tasks</a></p>` : ''}`
    : `<p class="result">${B.hand.length ? 'Nothing new. Someone has everything that needs doing.' : 'Nothing to do. Every robot is at its normal, and every job is on time.'}</p>`}${B.hand.length ? `<p class="small muted"><a href="#/tasks">${num(B.hand.length)} in hand</a></p>` : ''}${B.info.length ? `<h3 class="minih">When there is time</h3><ul class="tdinfo">${B.info.map(i => `<li><a href="${i.href}">${esc(i.title)}</a><span class="small muted">${esc(i.fact)}</span></li>`).join('')}</ul>` : ''}`;
}
// Done says what was done, where a repair can be checked. True when saved.
async function markTodo(x) {
  const by = myName(), at = Math.floor(Date.now() / 1000), save = (change, note, subject) => saveList(state.data, 'work', change, note.slice(0, 120), subject);
  // Someone may have it already, since the page was drawn: then their task is the one that is done.
  const has = () => openFor(currentWork(recordNow()?.list || [], state.data.settings.work || []), x.suggestion || { issue: x.id }), past = () => { say(PAST.text); return true; };
  if (!has() && !findItem(siteInbox(), x.id)) return past();
  if (x.source === 'fixed') { const got = await finishTask(x.task, () => save(l => l.some(t => t.id === x.task.id && t.state === 'open') ? closeTask(l, x.task.id, { by, now: at }) : null, `Closed the task ${x.title}`)); return got === 'past' ? past() : !!got; }
  if (x.source === 'check') { const cut = x.id.lastIndexOf(':'); return !!await (await import('./repair.js')).askRepair({ title: `${x.title}, ${x.name}`, serial: x.id.slice(0, cut), checks: [x.check], ok: 'Mark done' }); }
  if (x.source === 'george') { const got = has() ? { past: true } : await takeOn(state.data, x, { by, owner: by }), t = got?.past ? has() : got?.task; if (!got || got.wrong) return !!got;
    if (!t) return past(); await save(l => closeTask(l, t.id, { by, now: at }), `Done: ${x.title}`); if (got.past) say(`Closed: ${t.title}`); return true; }
  return await save(l => settleItem(l, x, { by, now: at }), `Done: ${x.title}${x.name ? `, ${x.name}` : ''}`, x.source === 'order' ? `job:${x.id.slice(6)}` : null) || past();
}
// A row's next step (work-page.js runStep), a task made here being in this person's name; then the page drawn again, with the
// focus on the same item's new button if it is still listed, else on the heading.
async function doTodo(button) {
  const id = button.dataset.item;
  // Focus waits for the page's windows to be drawn (frameSections), as moving a button or heading there would drop it.
  const again = ifHere(() => { homePage(); queueMicrotask(() => (document.querySelector(`.todo .nstep[data-item="${CSS.escape(id)}"]`) || document.querySelector('#todoH h2'))?.focus({ preventScroll: true })); });
  let got; try { got = await runStep(state.data, findItem(siteInbox(), id), button.dataset.next, { by: myName(), owner: myName(), button }); } catch (e) { say(e.message, true); return; }   // as it stands now, not as it was when the page was drawn
  if (!got) return;
  if (got.text) say(got.text);
  again();
}
function homePage() {
  const d = state.data;
  if (!state.robots.length) { renderShell(); return page(`<h1>Welcome to Halberd</h1>
<p class="lead">Connect your first robot and this page fills with what your line made today, what it is worth and what to do next.</p>
${setupHtml()}`, 'home'); }
  const end = dataEnd(), out = outputRobot(), ep = eurPart(), tz = state.site.timezone;
  const reasonsGiven = state.robots.reduce((n, r) => n + whyHours(r).filter(h => d.settings.reasons?.[r.serial]?.[h.from] != null).length, 0);
  const lost = state.robots.reduce((n, r) => n + whyHours(r).length, 0);
  const w = wins({ output: out.hours, robots: state.robots.map(r => ({ name: nameOf(r), hours: r.hours })), cfg: state.site, now: end, partsPerCycle: ppc(), eurPerPart: ep, reasonsGiven, lostHours: lost });
  const trial = trialData();
  const B = siteInbox(), todo = [...B.action, ...B.review, ...B.approval], jobs = jobRows().filter(j => j.p.status !== 'done').slice(0, 3);
  const next = state.robots.map(r => ({ r, s: serviceOf(r) })).filter(x => x.s?.dueAt).sort((a, b) => a.s.dueAt - b.s.dueAt)[0] || state.robots.map(r => ({ r, s: serviceOf(r) })).find(x => x.s?.unknown);
  const hr = +new Date(end * 1000).toLocaleString('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' });
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const setup = setupSteps(), left = setup.filter(x => !x.done).length;
  page(`<div class="hhead"><h1>${esc(hello)}</h1><p class="lead">${esc(d.name)}, data to ${esc(when(end * 1000))}.</p>${trialNote()}</div>
<div class="hscore"><p class="small muted">Each of the last 7 days, and the week against the 7 days before. <a href="#/scorecard">Scorecard</a></p>${scoreTiles(7, { spark: true })}</div>
${left && !setupHidden() ? `<div class="cards"><div class="sguide">${setupHtml(setup, { hide: true })}</div></div>` : ''}
<div id="hout">${outputSection()}</div>
<div class="sechead"><h2 class="plainh">Work</h2></div>
<div class="cards c21"><div>${todoHtml(B)}${fixesMini()}</div>
<div><h2>Jobs</h2>${jobs.length ? `<ul class="jobmini">${jobs.map(j => `<li><a href="#/job/${encodeURIComponent(j.job.id)}"><span><b>${esc(j.job.name)}</b> <span class="muted small">${esc(j.job.customer || '')}</span></span><span class="jst ${j.p.status}">${esc(j.p.note)}</span></a>${progressBar(j.p)}<span class="small muted">${num(j.p.made)} of ${num(j.p.qty)}${j.p.eta ? `, done about ${esc(dayOf(j.p.eta))}` : ''}${j.p.due ? `, due ${esc(dayOf(j.p.due))}` : ''}</span></li>`).join('')}</ul>` : '<p class="small muted">No open jobs. Add a customer order and Halberd tracks it from the robot\'s own count.</p>'}
<p class="cardfoot"><a class="btn secondary" href="#/jobs">${jobs.length ? 'All jobs' : 'Add a job'}</a></p></div></div>
<div class="sechead"><h2 class="plainh">This week</h2></div>
<div class="cards c3"><div><h2>Wins this week</h2>${w.length ? `<ul class="wins">${w.map(x => `<li><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg><span><b>${esc(x.title)}</b><span class="small muted">${esc(x.detail)}</span></span></li>`).join('')}</ul>` : '<p class="small muted">Wins show here as the weeks build up: a best shift, more parts than last week, days without a safety stop.</p>'}</div>
<div><h2>Next service</h2>${next ? `<p><b>${esc(nameOf(next.r))}</b>, ${next.s.overdue ? 'overdue' : next.s.unknown ? 'no date yet' : `about ${esc(dayOf(next.s.dueAt))}`}</p><p class="small muted">${next.s.says ? esc(next.s.says) : `${num(next.s.used)} of ${num(next.s.everyHours)} hours switched on since the last one`}.</p>` : '<p class="small muted"><a href="#/settings">Add your service interval</a> and the next due date shows here.</p>'}</div>
${trial ? `<div><h2>Since Halberd started</h2><p class="small muted">Week ${trial.week}, from ${esc(dayOf(trial.start))}.</p><ul class="hlist"><li id="trialFound" hidden></li>${trialLines(trial).map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="small cardfoot"><a href="#/trial">Trial scorecard</a></p></div>` : `<div><h2>Tools</h2><ul class="hlinks"><li><a href="#/shifts">Sign off a shift</a></li><li><a href="#/handover">Shift handover sheet</a></li><li><a href="#/why">Why the program stopped</a></li><li><a href="#/explore">Explore your data</a></li><li><a href="#/notes">Notes from the floor</a></li><li><a href="#/tv">Shop-floor TV board</a></li><li><a href="#/apps">All apps and connections</a></li></ul></div>`}</div>
<div class="cards ${trial ? 'c2' : 'c1'}"><div><h2>What happened</h2>${happenedHtml(5)}<p class="small cardfoot"><a href="#/timeline">See the timeline</a></p></div>
${trial ? `<div><h2>Tools</h2><ul class="hlinks"><li><a href="#/shifts">Sign off a shift</a></li><li><a href="#/handover">Shift handover sheet</a></li><li><a href="#/why">Why the program stopped</a></li><li><a href="#/explore">Explore your data</a></li><li><a href="#/notes">Notes from the floor</a></li><li><a href="#/tv">Shop-floor TV board</a></li><li><a href="#/apps">All apps and connections</a></li></ul></div>` : ''}</div>`, 'home', 'wide');
  markWaiting(B.counts);
  document.querySelectorAll('[data-todo]').forEach(b => b.onclick = () => { const again = ifHere(homePage); busy(b, async () => { if (await markTodo(todo.find(x => x.id === b.dataset.todo))) again(); }); });
  document.querySelectorAll('.todo button[data-next]').forEach(b => b.onclick = () => doTodo(b));
  bindRail();
  // What was found comes from the findings record, which loads after the page is up.
  if (trial) import('./findings.js').then(m => { const li = $('trialFound'); if (li) { li.textContent = trialLines({ ...trial, found: m.siteFindings().trial.findings })[0]; li.hidden = false; } }).catch(() => { /* the other lines still stand */ });
  if ($('hideSetup')) $('hideSetup').onclick = () => { try { localStorage.setItem(setupKey(), '1'); } catch {} homePage(); say('Setup guide hidden. Settings still has every step.'); };
  renderShell();
}
// The output panel on Home: one period at a time (picked at its top), with the total against the period before, the
// parts over time, the breakdown into good and scrap, the split by shift and the robots that ran longest.
const homeView = { period: 'today' };
// These count whole dates, with today so far. "The last 7 days" on the other pages is the 7 x 24 hours to the latest data,
// so the two never share a name.
export const PERIODS = { today: 'Today', yesterday: 'Yesterday', 7: '7 days to today', 30: '30 days to today' };
export function periodSpan(p) {
  const end = dataEnd(), ds = dayStartOf(end), D = 86400, tz = state.site.timezone;
  const wd = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long' });
  if (p === 'today') return { from: ds, to: end, prev: [ds - 7 * D, end - 7 * D], vs: `last ${wd(ds - 7 * D + 43200)} at this time`, step: 'hour' };
  if (p === 'yesterday') return { from: ds - D, to: ds, prev: [ds - 8 * D, ds - 7 * D], vs: `${wd(ds - 8 * D + 43200)} the week before`, step: 'hour' };
  const n = +p, from = dayStartOf(ds - (n - 1) * D + 43200);
  return { from, to: end, prev: [from - n * D, end - n * D], vs: `the ${n} days before`, step: 'day', days: n };
}
function railBars(bs, label, { W = 320, H = 132 } = {}) {
  const L = 40, R = 4, T = 8, B = 20, max = Math.max(1, ...bs.map(b => b.parts || 0));
  const nice = (() => { const e = 10 ** Math.floor(Math.log10(max)), m = max / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; })();
  const bw = (W - L - R) / bs.length, gap = Math.min(2, bw * 0.2), y = v => T + (1 - v / nice) * (H - T - B);
  const grid = [nice, nice / 2, 0].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"${v ? ' class="g"' : ''}/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`).join('');
  const bars = bs.map((b, k) => `<g><title>${esc(b.tip)}</title>${b.parts ? `<rect class="hnow" x="${(L + k * bw + gap).toFixed(1)}" y="${y(b.parts).toFixed(1)}" width="${Math.max(1, bw - 2 * gap).toFixed(1)}" height="${(y(0) - y(b.parts)).toFixed(1)}"/>` : ''}<rect x="${(L + k * bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}" fill="transparent"/></g>`).join('');
  const ticks = bs.map((b, k) => b.tick ? `<text x="${(L + k * bw + bw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${esc(b.tick)}</text>` : '').join('');
  return `<svg class="hbars rbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid}${bars}${ticks}</svg>`;
}
function outputSection() {
  const p = homeView.period, sp = periodSpan(p), out = outputRobot(), ep = eurPart(), n = ppc(), site = state.site, tz = site.timezone;
  const parts = partsRead(out.hours, sp.from, sp.to, n), first = Math.min(...out.hours.map(h => Date.parse(h.periodFrom) / 1000));
  const prev = first <= sp.prev[0] + 3600 ? partsRead(out.hours, sp.prev[0], sp.prev[1], n) : null;
  const delta = parts == null ? 'No readings came in this period.' : prev ? `<span class="delta ${parts >= prev ? 'up' : 'down'}">${parts >= prev ? '+' : '−'}${Math.abs(Math.round((parts / prev - 1) * 100))}%</span> against ${esc(sp.vs)} (${num(prev)} parts)` : `Nothing to set it against yet: no data for ${esc(sp.vs)}.`;
  const hm = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const dd = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const bs = sp.step === 'hour'
    ? Array.from({ length: 24 }, (_, k) => { const a = sp.from + k * 3600, v = a < sp.to ? partsRead(out.hours, a, Math.min(sp.to, a + 3600), n) : null;
        return { parts: v, tip: `${hm(a)}, ${a >= sp.to ? 'still to come' : v == null ? 'no readings' : `${num(v)} parts`}`, tick: k % 6 === 0 ? hm(a) : '' }; })
    : Array.from({ length: sp.days }, (_, k) => { const a = dayStartOf(sp.from + k * 86400 + 43200), b = Math.min(sp.to, dayStartOf(a + 86400 + 43200)), v = partsRead(out.hours, a, b, n);
        return { parts: v, tip: `${dd(a)}, ${v == null ? 'no readings' : `${num(v)} parts`}`, tick: k === 0 || k === sp.days - 1 || (sp.days > 7 && k === sp.days >> 1) ? new Date(a * 1000).toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'short' }) : '' }; });
  const q = signedOff(state.data.settings.signoffs, sp.from, sp.to);
  // Parts by shift, from each cycle's start hour; cycles outside every shift go under "Outside shifts".
  const by = new Map();
  if (!site.noShifts) for (const s of cycleStarts(out.hours, sp.from, sp.to)) { const at = shiftAt(Math.floor(s / 3600) * 3600, site), k = at ? site.shifts[at.shift].name : 'Outside shifts'; by.set(k, (by.get(k) || 0) + n); }
  const shifts = [...by].sort((a, b) => b[1] - a[1]), hrs = (sp.to - sp.from) / 3600;
  const run = state.robots.map(r => ({ r, h: r.hours.filter(h => { const a = Date.parse(h.periodFrom) / 1000; return a >= sp.from && a < sp.to; })
    .reduce((t, h) => t + (h.summary?.productiveShare || 0) * (h.summary?.poweredMinutes || 0) / 60, 0) })).sort((a, b) => b.h - a.h).slice(0, 3);
  return `<div class="sechead"><h2 class="plainh">Output</h2><label class="rpick">Period <select id="homePeriod">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}"${k === String(p) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
<div class="cards c211"><div><h2>Parts made</h2><div class="rtot"><span class="hbig">${num(parts)}</span><span class="hunit">parts</span>${ep && parts != null ? `<span class="rval">${eur(parts * ep)}</span>` : ''}</div>
<p class="small">${delta}</p>
${bs.some(b => b.parts) ? railBars(bs, `Parts made each ${sp.step}, ${PERIODS[p].toLowerCase()}`, { W: 600, H: 170 }) : '<p class="small muted">No parts counted in this period.</p>'}
<p class="small muted cardfoot">Counted at ${esc(countedAt(nameOf(out), state.robots.length))}${n > 1 ? `, ${n} parts a cycle` : ''}.${ep ? ` Valued at €${ep.toFixed(2)} a part.` : ' <a href="#/settings">Say what a part is worth</a> to see euro.'}</p></div>
<div><h2>Breakdown</h2><dl class="hkv"><dt>Counted by Halberd</dt><dd>${num(parts)}</dd>
<dt>Scrap at sign-off</dt><dd>${q ? `−${num(q.scrap)}` : '<a href="#/shifts">None yet</a>'}</dd>
<dt class="rtotal">Good parts</dt><dd class="rtotal">${num(parts == null ? null : parts - (q?.scrap || 0))}</dd></dl>
<p class="small muted cardfoot">${q ? `Scrap from ${q.shifts} shift sign-off${q.shifts === 1 ? '' : 's'} in this period.` : 'No shift signed off in this period, so no scrap is taken off.'}</p></div>
<div><h2>Where it ran</h2><h3 class="minih">By shift</h3>${site.noShifts ? '<p class="small muted"><a href="#/settings/setShifts">Set your shifts</a> to split output by shift.</p>' : shifts.length ? `<ul class="rlist">${shifts.map(([k, v]) => `<li><span>${esc(k)}</span><b>${num(v)} <span class="small muted">${Math.round(v / parts * 100)}%</span></b></li>`).join('')}</ul>` : '<p class="small muted">No parts counted in this period.</p>'}
<h3 class="minih">Longest running</h3><ul class="rlist">${run.map(x => `<li><span><a href="#/robot/${encodeURIComponent(x.r.serial)}">${esc(nameOf(x.r))}</a></span><b>${x.h.toFixed(1)} h${hrs > 0 ? ` <span class="small muted">${Math.round(x.h / hrs * 100)}%</span>` : ''}</b></li>`).join('')}</ul></div></div>`;
}
function bindRail() {
  const sel = $('homePeriod'); if (!sel) return;
  sel.onchange = () => { homeView.period = sel.value; $('hout').innerHTML = outputSection(); frameSections($('hout')); bindRail(); $('homePeriod').focus(); };
}
// The setup guide: one task open at a time, the first one not done, each with what it gives and one button.
const setupKey = () => `halberd-setup-hidden-${state.data?.id}`;
function setupHidden() { try { return localStorage.getItem(setupKey()) === '1'; } catch { return false; } }
function setupHtml(steps = setupSteps(), { hide = false } = {}) {
  const done = steps.filter(x => x.done).length, first = steps.findIndex(x => !x.done);
  const box = ok => `<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="2.5" width="15" height="15"/>${ok ? '<path d="M6 10l3 3 5-6"/>' : ''}</svg>`;
  return `<h2>Set up ${esc(state.data?.name || 'your site')}</h2>
<p class="small sghead"><span class="muted">${done} of ${steps.length} tasks done. Each one makes Halberd more useful.</span>${hide ? '<button type="button" class="linkbtn" id="hideSetup">Hide the guide</button>' : ''}</p>
<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="Setup done"><span style="width:${done / steps.length * 100}%"></span></div>
<div class="setup">${steps.map((x, k) => `<details name="setup" class="${x.done ? 'done' : ''}"${k === first ? ' open' : ''}><summary>${box(x.done)}<span>${esc(x.text)}</span></summary>
<div class="sgbody"><p class="small">${esc(x.why)}</p>${x.done ? '<p class="small muted">Done.</p>' : `<a class="btn" href="${x.href}">${esc(x.go || x.text)}</a>`}</div></details>`).join('')}</div>`;
}
export const progressBar = p => `<div class="meter ${p.status}" role="progressbar" aria-valuemin="0" aria-valuemax="${p.qty}" aria-valuenow="${p.made}" aria-label="Parts made"><span style="width:${Math.min(100, p.share * 100)}%"></span></div>`;

export const tlNow = () => Math.max(dataEnd(), Math.floor(Date.now() / 1000));
export function siteLog() {
  const robots = state.robots.map(r => ({ serial: r.serial, name: nameOf(r),
    stops: r._stopList ||= r.events.map(e => ({ id: e.id ?? null, at: e.at, kind: e.kind, seconds: stopStory(e).seconds })) }));
  const d = state.data;
  return eventLog({ robots, causes: d.settings.causes || {}, jobs: jobRows(), signoffs: d.settings.signoffs || [], repairs: d.repairs || {},
    alerts: d.alerts || [], activity: d.activity || [], now: tlNow(), tz: state.site.timezone })
    .concat(ruleFirings().filter(f => ruleHas(f.rule, 'note')).map(f => ({ at: f.at, kind: 'rule', subject: f.subject, where: f.subject === 'site' ? '' : f.title.split(':')[0],
      title: f.title, detail: `From the rule ${f.rule.name}${f.detail ? `. ${f.detail}` : ''}`, who: null, tone: 'note', id: `rule-${f.key}` })))
    .sort((a, b) => b.at - a.at);
}
// ---- Jobs: customer orders tracked from the robot's own cycle count ----------------------------------------------
// Every order laid over the coming planned hours, each at the robot that counts it (engine/schedule.js). Every page, the to-dos
// and George read this one plan, so they all say the same orders are late. In the demo a simulated stop or speed changes it.
// trial: { jobs, first }, another list planned the same way, for a what-if. It is worked out apart: nothing kept or shown changes.
let plan = { key: [], value: null };
export function orderPlan(trial = null) {
  const opts = { now: dataEnd(), partsPerCycle: ppc(), cfg: state.site }, list = trial?.jobs || state.data.settings.jobs || [], key = [state.robots, list, state.site, state.sim, opts.now, opts.partsPerCycle];
  if (!trial && plan.value && key.every((v, i) => v === plan.key[i])) return plan.value;
  const out = outputRobot(), line = rateFactor(state.robots.map(r => r.serial), state.sim);
  const jobs = list.map(job => { const r = state.robots.find(x => x.serial === job.robot) || out; return { job, r, p: r ? jobProgress(job, r.hours, opts) : { made: 0, qty: +job.qty || 0, share: 0, status: 'waiting', note: 'No robot' } }; });
  const value = orderBook(jobs, { now: opts.now, first: trial?.first || state.sim?.order || [], paceOf: r => { const x = pace(r.hours, opts); return { ...x, rate: x.rate == null ? null : x.rate * line }; } });
  if (!trial) plan = { key, value };
  return value;
}
export const jobRows = () => [...orderPlan().jobs];
// ---- Shift sign-off: the team's own count of good parts and scrap, set against Halberd's, kept as the record -------
// The shift to sign off and hand over: the last one that ran before now. null until a whole shift has been recorded (within
// an hour: a robot is rarely connected on the stroke of a shift).
export function lastShift(now = dataEnd()) {
  const out = outputRobot(); if (!out || !now) return null;
  const since = Math.min(...out.hours.map(h => Date.parse(h.periodFrom) / 1000)) - 3600;
  const sp = workedShift(now, state.site, { since, made: (a, b) => partsBetween(out.hours, a, b, ppc()) });
  return sp && { ...sp, key: `${new Date(sp.from * 1000).toISOString().slice(0, 13)}|${sp.shift || ''}` };
}
export const signoffFor = sp => (state.data.settings.signoffs || []).find(x => x.key === sp.key);
export function scoreFor(robots, days, back = 0, { factory = false } = {}) {
  const end = dataEnd() - back * days * 86400;
  return scoreSpan(robots, end - days * 86400, end, { factory, check: !!back });
}
export function scoreSpan(robots, from, end, { factory = false, check = false } = {}) {
  const x = tally(robots, { from, to: end, cfg: state.site, partsPerCycle: ppc() });
  const kwh = +state.data.settings.priceEurPerKwh || null;
  if (!factory) return headline(x, { eurPerPart: eurPart(), eurPerStoppedHour: eurStop(), eurPerKwh: kwh });
  // Data must cover the whole period, or a comparison with it says more than the data does.
  if (check && from < Math.min(...state.robots.flatMap(r => r.hours.length ? [Date.parse(r.hours[0].periodFrom) / 1000] : [Infinity])) - 3600) return null;
  // Mobile robots and humanoids count towards uptime, utilisation and OEE with the same arithmetic, quality from tasks
  // done first time; output and downtime cost stay at the last arm on the line.
  const fleet = state.data.fleet, fx = fleet ? fleetTally(fleet.robots.map(R => ({ hours: fleet.hours.filter(h => h.id === R.id) })), { from, to: end, cfg: state.site }) : null;
  const so = signedOff(state.data.settings.signoffs, from, end), good = (so?.good || 0) + (fx?.good || 0), scrap = (so?.scrap || 0) + (fx?.scrap || 0);
  const out = outputRobot(), h = headline(fx ? addTallies([x, fx]) : x, { eurPerKwh: kwh, eurPerPart: eurPart(), eurPerStoppedHour: eurStop(), quality: good + scrap ? { good, scrap } : null, outputParts: partsBetween(out.hours, from, end, ppc()) });
  // With no reading from the robot the output is counted at, how many it made is not known, whatever the others did.
  // Downtime for the factory is counted where output is: at the last robot on the line.
  const line = headline(tally([out], { from, to: end, cfg: state.site, partsPerCycle: ppc() }), { eurPerPart: eurPart(), eurPerStoppedHour: eurStop() });
  return { ...h, output: partsRead(out.hours, from, end, ppc()), lostHours: line.lostHours, lostParts: line.lostParts, downtimeCost: line.downtimeCost };
}
// The planned hours a figure strip counts as down because no reading came for them, in words; nothing when every hour came.
export const unreadNote = h => { const n = Math.round(h?.unreadHours || 0); return n ? `<p class="small muted">No readings came for ${num(n)} planned ${n === 1 ? 'hour' : 'hours'} of this period, so what happened then is not known. ${n === 1 ? 'It counts' : 'They count'} as not running here.</p>` : ''; };
export const pct = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
export const scoreVal = (k, h) => k === 'output' ? num(h.output) : k === 'downtimeCost' ? (h.downtimeCost != null ? eur(h.downtimeCost) : h.lostHours != null ? `${num(Math.round(h.lostHours))} h` : 'n/a') : pct(h[k]);
// The change for a figure strip: "+3% on the period before", or "Level with the period before".
export const deltaLine = d => d.includes('flat') ? `${d.replace('>level<', '>Level<')} with the period before` : `${d} on the period before`;
export function scoreDelta(now, before, k) {
  const c = change(now, before, k); if (!c) return '';
  const v = c.points ?? c.share * 100, good = k === 'downtimeCost' ? v < 0 : v > 0;
  if (Math.abs(v) < 0.5) return '<span class="delta flat">level</span>';
  return `<span class="delta ${good ? 'up' : 'down'}">${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))}${c.points != null ? ' pts' : '%'}</span>`;
}
// The five tiles. link: each tile opens its part of the scorecard.
export function scoreTiles(days, { link = true, spark = false } = {}) {
  const now = scoreFor(state.robots, days, 0, { factory: true }), before = scoreFor(state.robots, days, 1, { factory: true });
  // Spark: the same number for each of the last `days` days (24 hours each, oldest first).
  const daily = spark ? Array.from({ length: days }, (_, k) => scoreFor(state.robots, 1, days - 1 - k, { factory: true })) : [];
  const raw = (k, h) => !h ? null : k === 'output' ? h.output : k === 'downtimeCost' ? (h.downtimeCost ?? h.lostHours) : h[k];
  const sub = { output: 'parts made', uptime: 'of planned hours running, all robots', oee: now.oeeWithQuality ? 'availability, speed and quality' : 'without quality: no sign-offs yet', downtimeCost: now.downtimeCost != null ? 'of output not made in planned hours' : 'planned hours not running', utilisation: 'of all hours running' };
  // What each figure means is in its tooltip; only the OEE caveat stays on the tile.
  return kpis(Object.entries(HEADLINE).map(([k, m]) => { const d = scoreDelta(now, before, k), note = k === 'oee' && !now.oeeWithQuality ? esc(sub.oee) : '';
    return kpi({ k: esc(m.label), v: esc(scoreVal(k, now)), href: link ? `#/scorecard/${k}` : null, spark: spark ? kspark(daily.map(h => raw(k, h))) : '',
      sub: [note, d && deltaLine(d)].filter(Boolean).join(', '), how: `${sub[k][0].toUpperCase()}${sub[k].slice(1)}. ${m.how}` }); }));
}
// ---- Rules: when this happens, if this holds, then do this (engine/automations.js) ----------------------------------
// The app works out every rule for to-dos and the timeline; supabase/rules.sql sends a check rule's chat, work order
// and email on each upload. Rules only tell people: none can reach a robot.
export const rulesOf = () => state.data.settings.rules || [];
export function ruleCtx(days) {
  const end = dataEnd();
  return { robots: state.robots.map(r => ({ serial: r.serial, name: nameOf(r), hours: r.hours, stops: r.events })),
    jobs: jobRows(), signoffs: state.data.settings.signoffs || [], tz: state.site.timezone, now: end, from: end - days * 86400,
    service: state.robots.map(r => ({ r, s: serviceOf(r) })).filter(x => x.s?.dueAt).map(x => ({ serial: x.r.serial, name: nameOf(x.r), dueAt: x.s.dueAt, overdue: x.s.overdue })) };
}
// What the site's rules did in the last week (cached per data load and rule list).
export function ruleFirings() {
  const k = JSON.stringify(rulesOf()) + dataEnd() + (state.data.settings.signoffs || []).length + (state.data.settings.jobs || []).length;
  if (state.firedKey !== k) { state.firedKey = k; state.fired = rulesOf().length ? fireRules(rulesOf(), ruleCtx(7)) : []; }
  return state.fired;
}
export const ruleHas = (r, t) => (r.then || []).some(a => a.type === t);
export const describe = r => describeRule(r, { nameOf: s => { const x = state.robots.find(y => y.serial === s); return x ? nameOf(x) : s; } });
export const subjectHref = s => s.startsWith('robot:') ? `#/robot/${encodeURIComponent(s.slice(6))}` : s.startsWith('job:') ? `#/job/${encodeURIComponent(s.slice(4))}` : '#/timeline';

export const dayStartOf = t => { const top = Math.floor(t / 3600) * 3600; return top - localHour(top, state.site.timezone).hour * 3600; };

// The latest few timeline entries for Home, each linked to its record.
const happenedHtml = n => { const log = siteLog().slice(0, n), tz = state.site.timezone;
  const href = e => e.subject.startsWith('job:') ? `#/job/${encodeURIComponent(e.subject.slice(4))}` : e.subject.startsWith('robot:') ? `#/robot/${encodeURIComponent(e.subject.slice(6))}/timeline` : '#/timeline';
  return log.length ? `<ul class="activity happened">${log.map(e => `<li class="${e.tone}"><a href="${href(e)}">${esc(e.kind === 'comment' ? `${e.who}: “${e.title}”` : e.title)}</a><span class="small muted">${esc([e.where, when(e.at * 1000)].filter(Boolean).join(', '))}</span></li>`).join('')}</ul>`
    : '<p class="small muted">Stops, causes found, jobs, sign-offs and comments show here as they happen.</p>'; };
// ---- Jump to: press / anywhere to find a robot or a page by name, arrows to choose, Enter to go ----------------------
function jumpItems() {
  const pages = [['Design system: colours, type and components', '#/system'], ['Overview: the command centre', '#/overview'], ['Fleet: every robot and machine', '#/fleet'], ['Tasks: work for people, and what George suggests', '#/tasks'], ['Work log: what each robot was asked to do', '#/worklog'], ['Production', '#/production'], ['Map', '#/map'], ['Findings: every problem found, and what came of it', '#/findings'], ['Maintenance', '#/maintenance'], ['Intelligence: what changed, predictions, trends, OEE and analytics', '#/intelligence'], ['Safety', '#/safety'], ['Financials: running costs and payback', '#/financials'], ['Today: output, to do and jobs', '#/today'], ['Jobs: customer orders', '#/jobs'], ['Timeline: everything that happened, with comments', '#/timeline'], ['Scorecard: output, uptime, OEE, downtime cost, utilisation', '#/scorecard'], ['Connections: what Halberd reads from, data quality and the equipment list', '#/connections'], ['Apps: rules, keys, exports and tools', '#/apps'], ['Routines: when this happens, then do that', '#/rules'], ['Notes from the floor: what people know about each robot', '#/notes'], ['Shift sign-off', '#/shifts'], ['Explore: any measure by day, shift or week, robots side by side', '#/explore'], ['Robots', '#/robots'], ['Line', '#/line'], ['Parts', '#/parts'], ['Periods: any period against the one before', '#/periods'], ['Money: labour saved, running costs and payback', '#/money'], ['Reports', '#/reports'], ['Settings', '#/settings'], ['Connect a robot', '#/connect'], ['Shift handover', '#/handover'], ['Week by week and goals', '#/weeks'], ['Why the program stopped', '#/why'], ['Shop-floor TV board', '#/tv'], ['Monthly summary', '#/month'], ['Trial scorecard', '#/trial'], ['Day 1 email for a trial', '#/dayone'], ['Factory plans: plan a factory before it is built', '#/factories']];
  return [...state.robots.map(r => ({ label: nameOf(r), hint: [r.robot?.model, r.serial].filter(Boolean).join(', '), href: `#/robot/${encodeURIComponent(r.serial)}`, key: `${nameOf(r)} ${r.serial} ${r.robot?.model || ''}` })),
    // Humanoids and mobile robots from the fleet feed, and the areas of the floor plan.
    ...(state.data.fleet?.robots || []).map(R => ({ label: R.id, hint: [{ humanoid: 'Humanoid', amr: 'Mobile robot' }[R.kind] || R.kind, [R.maker, R.model].filter(Boolean).join(' '), R.area].filter(Boolean).join(', '), href: `#/fleet/${encodeURIComponent(R.id)}`, key: `${R.id} ${R.kind} ${R.maker || ''} ${R.model || ''} ${R.area || ''} ${R.kind === 'amr' ? 'mobile robot' : ''}` })),
    ...[...new Set((state.data.fleet?.robots || []).map(R => R.area).filter(Boolean))].map(A => ({ label: A, hint: 'Area on the map', href: '#/map', key: `${A} area` })),
    ...state.machines.map(({ m }) => ({ label: m.machine.name, hint: m.machine.model || m.machine.kind, href: machineHref(m.id), key: `${m.machine.name} ${m.machine.kind}` })),
    ...(state.data.settings.jobs || []).map(j => ({ label: j.name, hint: ['Job', j.customer].filter(Boolean).join(', '), href: `#/job/${encodeURIComponent(j.id)}`, key: `${j.name} ${j.customer || ''} job order` })),
    ...state.data.reports.filter(x => x.id && !x.soFar).slice(0, 30).map(x => ({ label: x.title || `Week to ${isoDay(x.week_ending)}`, hint: 'Report', href: `#/report/${encodeURIComponent(x.id)}`, key: `${x.title || ''} ${x.week_ending || ''} report` })),
    ...notesOf().slice(0, 60).map(n => ({ label: n.text.length > 70 ? `${n.text.slice(0, 70)}…` : n.text, hint: `Note on ${subjectName(n.subject)} by ${n.by}`, href: subjectLink(n.subject), key: `${n.text} ${n.by} ${subjectName(n.subject)} note` })),
    ...(state.data.activity || []).filter(x => x.kind === 'comment').slice(0, 50).map(x => ({ label: x.what.length > 70 ? `${x.what.slice(0, 70)}…` : x.what, hint: `Comment by ${x.who}`,
      href: x.subject?.startsWith('job:') ? `#/job/${encodeURIComponent(x.subject.slice(4))}` : x.subject?.startsWith('robot:') ? `#/robot/${encodeURIComponent(x.subject.slice(6))}/timeline` : '#/timeline', key: `${x.what} ${x.who} comment` })),
    ...(state.jumpFound || []).map(f => ({ label: f.title, hint: `Finding on ${f.name}`, href: `#/finding/${encodeURIComponent(f.id)}`, key: `${f.title} ${f.name} ${f.check} finding problem` })),
    ...pages.map(([label, href]) => ({ label, hint: 'Page', href, key: label })),
    // Actions: the things people most often come to do.
    ...[['Make a task', '#/tasks', 'add new task todo'], ['Start a new conversation with George', '#/agent/new', 'agent assistant chat ask new'], ['Show the floor plan', '#/map?view=plan', 'plan drawing widths'], ['Read the last 24 hours', '#/timeline', 'events timeline log today'], ['Report a problem or add a note', '#/notes', 'note problem known decision']]
      .map(([label, href, k]) => ({ label, hint: 'Action', href, key: `${label} ${k}` }))];
}
// The skip link moves focus to the page without touching the address (the hash is the router's).
document.addEventListener('click', e => { const k = e.target.closest('.skip'); if (!k) return; e.preventDefault(); const h = $('page').querySelector('h1') || $('main'); h.tabIndex = -1; h.focus(); });
function openJump() {
  if (!state.data) return;
  let dlg = $('jump');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'jump'; dlg.className = 'jumpdlg';
    dlg.innerHTML = `<form method="dialog" class="jumpform"><label for="jumpQ" class="sr">Find a robot, area, page or action, or ask a question</label>
<input id="jumpQ" role="combobox" aria-expanded="true" aria-controls="jumpList" aria-autocomplete="list" autocomplete="off" placeholder="Robot, area, page, action or a question">
<ul id="jumpList" role="listbox" aria-label="Matches"></ul><p class="muted small">Arrows to choose, Enter to go, Esc to close.</p></form>`;
    document.body.append(dlg);
    let sel = 0, list = [];
    const draw = () => { const q = $('jumpQ').value.trim().toLowerCase();
      list = findIn(q, jumpItems()).slice(0, 8);
      // Anything typed can also go to George as a question, answered in the corner of the page you are on.
      const raw = $('jumpQ').value.trim(); if (raw.length > 2) list.push({ label: `Ask George: ${raw.length > 60 ? `${raw.slice(0, 60)}…` : raw}`, hint: 'Question', href: `#/agent?q=${encodeURIComponent(raw.slice(0, 240))}`, ask: raw.slice(0, 240) });
      sel = Math.min(sel, Math.max(0, list.length - 1));
      $('jumpList').innerHTML = list.length ? list.map((x, i) => `<li role="presentation"><a role="option" id="jumpO${i}" aria-selected="${i === sel}" tabindex="-1" href="${x.href}"><span>${esc(x.label)}</span><span class="muted small">${esc(x.hint)}</span></a></li>`).join('') : '<li class="muted">Nothing by that name.</li>';
      $('jumpQ').setAttribute('aria-activedescendant', list.length ? `jumpO${sel}` : ''); };
    const go = x => { dlg.close(); if (x?.ask) askGeorge($('jumpBtn'), { text: x.ask }); else if (x) location.hash = x.href.slice(1); };
    $('jumpQ').oninput = () => { sel = 0; draw(); };
    $('jumpQ').onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % Math.max(1, list.length); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); go(list[sel]); } };
    $('jumpList').onclick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); go(list[+a.id.slice(5)]); } };
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.draw = draw;
  }
  $('jumpQ').value = ''; dlg.draw(); dlg.showModal(); $('jumpQ').focus();
  // The findings are worked out by code that loads when first needed; they join the list a moment later.
  import('./findings.js').then(m => { state.jumpFound = m.siteFindings().list.filter(f => f.open); dlg.draw(); }).catch(() => { /* the rest of the list still works */ });
}
// ⌘K or Ctrl+K opens the same list from anywhere, as the horizon bar's Ask or jump does.
addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || $('jump')?.open) return;
  e.preventDefault(); openJump();
});
addEventListener('keydown', e => {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, select, textarea, [contenteditable]') || $('jump')?.open) return;
  e.preventDefault(); openJump();
});

// ---- Router and start-up ---------------------------------------------------------------------------------------------
const CMD = commandPages({ still, state, page, pageHead, words, simLog: () => simActions(), simReset: () => resetSim(), esc, when, nameOf, analysis, insightsOf, lvlOf, noteOf, mark, machineRows, machineLevel, machineNote, machineHref, serviceOf, dataEnd, eur, orderPlan, whyHours, home: homePage, busy, say, saveSettings, openJump, siteLog: () => siteLog(), tlNow: () => tlNow(),
  // The Tasks store and the rest of what the inbox is made from (command.js siteInbox), saved the way Tasks saves it.
  workView: kit => workState({ state, kit, rows: kit.rows, siteKey: AG.siteKey() }), inboxMore, closedProblems,
  markWaiting, areas: input => areas?.areaItems(input) || {}, work: () => state.data.settings.work || [], saveWork: (change, note) => saveList(state.data, 'work', change, note), myName });
// Old addresses keep working: each opens the section it now belongs to.
export const to = h => () => { location.replace(h); };
// The count beside Tasks in the menu: everything in the inbox that needs someone.
const waitingCount = kit => { try { markWaiting(siteInbox(kit).counts); } catch { /* the count is a hint only */ } };
const hh = h => `${String(h % 24).padStart(2, '0')}:00`;
// What the side columns of George's page show, all from this site's own settings and data.
function agentExtras(kit) {
  const s = state.data.settings || {}, sh = state.site.shifts || [], facts = [];
  if (!state.site.noShifts) facts.push(['Shifts', sh.map(x => `${x.name} ${hh(x.from)} to ${hh(x.to)}`).join(', '), 'From Settings']);
  const pace = kit.actx.econ?.per?.find(x => x.bottleneck);
  if (pace) facts.push(['Sets the pace', pace.row.name, 'Worked out from cycle times']);
  if (hasService(s.service)) facts.push(['Service', `Every ${[s.service.everyHours && `${num(s.service.everyHours)} hours switched on`, s.service.everyMonths && `${s.service.everyMonths} months`, s.service.everyCycles && `${num(s.service.everyCycles)} cycles`].filter(Boolean).join(' or ')}`, 'From Settings']);
  if (eurPart()) facts.push(['Part value', `€${eurPart().toFixed(2)}`, 'You set this in Settings']);
  const machines = state.machines?.length || 0, end = dataEnd();
  const sources = [[`Robot hourly summaries, ${state.robots.length} robot${state.robots.length === 1 ? '' : 's'}`, end ? `Latest ${when(end * 1000)}` : 'No data yet', state.robots.length ? 'ok' : 'watch']];
  if (machines) sources.push([`Machine summaries, ${machines} machine${machines === 1 ? '' : 's'}`, 'Hourly', 'ok']);
  sources.push(['Safety stops and faults', state.robots.length ? 'From the robot logs' : 'No data yet', state.robots.length ? 'ok' : 'watch']);
  sources.push(['Shift sign-offs', (s.signoffs || []).length ? `${num(s.signoffs.length)} kept` : 'None yet', (s.signoffs || []).length ? 'ok' : 'watch']);
  return { facts, sources,
    rules: rulesOf().slice(0, 4).map(r => ({ name: r.name, on: r.on !== false, about: describe(r) })), ruleCount: rulesOf().length,
    reports: [...state.data.reports].sort((a, b) => (a.week_ending < b.week_ending ? 1 : -1)).slice(0, 3).map(r => ({ href: `#/report/${encodeURIComponent(r.id)}`, title: r.title || `Week to ${isoDay(r.week_ending)}`, when: r.soFar ? 'So far' : isoDay(r.week_ending) })),
    reportCount: state.data.reports.length };
}
// "Plan a job" on George's page: free text can't be turned into a routine yet, so this picks the closest routine to
// start from by the words in it and opens the routine editor with that draft. Nothing is saved until you save it.
function planJob(text) {
  const words = String(text || '').toLowerCase().match(/[a-z]+/g) || [];
  const score = t => { const hay = `${t.name} ${describeRule(t)}`.toLowerCase(); return words.filter(w => w.length > 3 && hay.includes(w)).length; };
  const best = TEMPLATES.map(t => [score(t), t]).sort((a, b) => b[0] - a[0])[0];
  if (best && best[0] > 0) { state.ruleDraft = structuredClone({ id: newRuleId(), on: true, ...best[1] }); location.hash = '#/rules/new'; return best[1].name; }
  location.hash = '#/rules'; return null;
}
// What this browser keeps for a site is kept under this name.
export const siteKey = () => isDemo ? `demo-${demoFactory}` : String(state.data?.id || state.data?.name || 'site');
const AG = { page, pageHead, words, esc, mark, state, say, saveList, myName, busy, extras: agentExtras, planJob, confirm: ask, facts: { list: factsOf, save: saveFact, edit: editFact, close: closeFact, reopen: reopenFact, remove: deleteFact }, siteKey };
// Routes that draw the 3D workspace, the line figure or a gauge (art.js).
const ART_ROUTES = new Set(['robots', 'robot', 'line', 'plan', 'machine', 'compare']);
// Pages that work something out first give way if the user has moved on in the meantime.
export const settle = () => still(yieldPaint());
export class Moved extends Error {}
// Most pages live in app-pages.js, fetched the first time one of them opens.
const AP = name => async (...a) => (await still(import('./app-pages.js')))[name](...a);
async function georgePage(a) { const { agentPage } = await still(import('./agent-page.js')); const kit = agentKit(); agentPage(AG, kit, a === 'new' ? 'new' : 'main'); waitingCount(kit); }
const ROUTES = { findings: () => findingsPage(), finding: id => findingPage(id), tasks: () => { const kit = agentKit(); return workPage({ state, page, pageHead, words, say, saveList, myName, kit, rows: kit.rows, box: siteInbox, busy }); }, agent: georgePage, george: georgePage, investigation: async id => { const { agentPage } = await import('./agent-page.js'); const kit = agentKit(); agentPage(AG, kit, id); waitingCount(kit); }, periods: AP('analyticsPage'), ...CMD, today: homePage, notes: AP('notesPage'), money: AP('moneyPage'), scorecard: AP('scorecardPage'), rules: AP('rulesPage'), timeline: AP('timelinePage'), job: AP('jobPage'), explore: AP('explorePage'), home: to('#/overview'), jobs: AP('jobsPage'), apps: AP('appsPage'), shifts: AP('shiftsPage'), compare: () => { location.replace('#/explore'); }, tv: AP('tvPage'), why: AP('whyPage'), robots: AP('robotsPage'), robot: AP('robotPage'), line: AP('linePage'), plan: () => { location.replace('#/line'); }, weeks: AP('weeksRoute'), parts: AP('partsPage'), reports: AP('reportsPage'), report: AP('reportPage'), settings: AP('settingsPage'), connect: AP('connectPage'), connections: () => connectionsPage({ state, page, pageHead, words, say, ask }), account: AP('accountPage'), factories: id => factoryWorkspacePage({ root: $('page'), workspaceId: id, demo: !!state.data?.demo, page, pageHead }), handover: AP('handoverPage'), journal: AP('weeksRoute'), history: AP('weeksRoute'), month: AP('monthPage'), trial: AP('trialPage'), dayone: AP('dayOnePage'), machine: AP('machineRoute'), system: () => systemPage({ page, pageHead, mark }) };
// Light and dark: the same switch as the website, remembered on this device (theme.js applies it before paint).
function bindTheme() {
  const btn = $('themeBtn'), root = document.documentElement;
  // Light is the default (brand kit R1); only an explicit "vault" is dark.
  const isLight = () => root.dataset.theme !== 'vault';
  const label = () => { const light = isLight(); btn.textContent = light ? 'Dark' : 'Light'; btn.setAttribute('aria-label', light ? 'Switch to the dark theme' : 'Switch to the light theme'); };
  btn.onclick = () => { root.dataset.theme = isLight() ? 'vault' : 'porcelain'; try { localStorage.setItem('assay-theme', root.dataset.theme); } catch (x) {} label(); };
  label();
}
bindTheme();

// George: the robot in the niche at the foot of the menu, and the first button of a phone's bar. Pressed on any page, George
// answers beside it (george.js, loaded the first time; the robot starts to turn to you while it does). George's own page
// has an ask box of its own, so a press there goes to that. from: what was pressed. question: { text } as typed, or
// { q, id } from a link such as #/agent?q=changed.
const GEORGE = ['', 'agent', 'george', 'investigation'], pageName = () => (location.hash.split('/')[1] || '').split('?')[0];
export async function askGeorge(from, question = null) {
  if (GEORGE.includes(pageName())) { if (question) location.hash = `#/agent?${new URLSearchParams(question.text ? { q: question.text } : question)}`; else $('agQ')?.focus(); return; }
  const wake = on => document.querySelectorAll('[aria-controls="georgePanel"]').forEach(b => b.setAttribute('aria-expanded', String(on)));
  wake(true);
  try { await (await import('./george.js')).openGeorge({ from, question }); }
  catch (e) { console.error(e); wake(false); say('George could not load. Check your connection, then press George again.', true); }
}
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href^="#/agent?q="]'); if (!a || !state.data || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); askGeorge(a, Object.fromEntries(new URLSearchParams(a.hash.split('?')[1])));
});

// The sidebar: on wide screens each of the five sections lists its pages under it and opens and closes; the menu folds
// to the icon rail and remembers that on this device. On narrow screens it stays the icon rail and the phone bar.
function railOpen(g, open) {
  g.classList.toggle('open', open);
  g.querySelector('.railx')?.setAttribute('aria-expanded', String(open));
}
// The pages listed under a section, drawn again when some are added.
function railPages(wrap) {
  const g = RAIL_GROUPS.find(x => x.key === wrap.dataset.group); if (g.pages.length < 2 || wrap.querySelectorAll('.railsub a').length === g.pages.length) return;
  wrap.querySelectorAll('.railx, .railsub').forEach(e => e.remove());
  wrap.querySelector(':scope > a').insertAdjacentHTML('afterend', `<button type="button" class="railx" aria-expanded="false" aria-controls="rs-${g.key}" aria-label="${esc(g.label)}: show its pages"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 6l3 3 3-3"/></svg></button><ul class="railsub" id="rs-${g.key}">${g.pages.map(([k, t]) => `<li><a href="${pageHref(k)}" data-page="${k}">${esc(t)}</a></li>`).join('')}</ul>`);
}
function buildRail() {
  const nav = $('tabs'); if (!nav || nav.dataset.built) return; nav.dataset.built = '1';
  for (const a of [...nav.querySelectorAll(':scope > a[data-tab]')]) {
    const g = RAIL_GROUPS.find(x => x.key === a.dataset.tab); if (!g) continue;
    const wrap = document.createElement('div'); wrap.className = 'railgrp'; wrap.dataset.group = g.key;
    a.before(wrap); wrap.append(a);
    railPages(wrap);
  }
  nav.insertAdjacentHTML('beforeend', `<button type="button" class="railfold" id="railFold"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 4L6 8l4 4"/></svg><span></span></button><div class="railgeorge"><button type="button" class="gniche" aria-haspopup="dialog" aria-expanded="false" aria-controls="georgePanel"><span class="gpic" aria-hidden="true"><i></i></span>Ask George</button></div>`);
  nav.querySelector('[data-group="agent"]').insertAdjacentHTML('beforeend', '<button type="button" class="railask" aria-haspopup="dialog" aria-expanded="false" aria-controls="georgePanel"><span class="ic"><img src="../img/drawn/george-face.webp" width="112" height="112" alt="" loading="lazy" decoding="async"></span>George</button>');
  nav.addEventListener('click', e => { const g = e.target.closest('[aria-controls="georgePanel"]'), P = $('georgePanel'); if (g) { if (P && !P.hidden) import('./george.js').then(m => m.closeGeorge()); else askGeorge(g); return; }
    const x = e.target.closest('.railx'); if (x) { const g = x.closest('.railgrp'); delete g.dataset.auto; railOpen(g, !g.classList.contains('open')); } });
  const fold = $('railFold'), root = document.documentElement;
  const label = () => { const wide = root.classList.contains('navwide'); fold.querySelector('span').textContent = wide ? 'Fold the menu' : ''; fold.setAttribute('aria-label', wide ? 'Fold the menu to icons' : 'Open the menu'); fold.setAttribute('aria-expanded', String(wide)); };
  // On the floor the menu starts folded so the floor gets the width; opening it there lasts until you leave the floor.
  fold.onclick = () => { root.classList.toggle('navwide'); if (!root.classList.contains('onfloor')) { try { localStorage.setItem('halberd-nav', root.classList.contains('navwide') ? 'wide' : 'narrow'); } catch (x) {} } label(); };
  label(); railLabel = label;
}
let railLabel = () => {};
// The menu's width for this page: folded on the floor (the Overview) unless you always keep it open.
function navFor(name) {
  let pref = ''; try { pref = localStorage.getItem('halberd-nav') || ''; } catch (x) {}
  const root = document.documentElement, floor = name === 'overview';
  root.classList.toggle('onfloor', floor); root.classList.toggle('withgeorge', GEORGE.includes(name));
  root.classList.toggle('navwide', pref === 'wide' || (pref !== 'narrow' && !floor));
  railLabel();
}
buildRail();

// A page of modules.js, if this site can use it.
const modulePage = name => { const m = moduleOf(name); return m && modulesFor(state.data).includes(m) && (async (...a) => (await still(m.load())).modulePage(...a)); };
async function route() {
  // Leaving a form with unsaved changes asks first; staying puts the address back without redrawing the page.
  if (state.holdRoute) { state.holdRoute = false; return; }
  if (state.dirty && !location.hash.startsWith('#/settings')) {
    if (!await ask('Leave without saving? Your changes to the settings will be lost.', 'Leave without saving')) { state.holdRoute = true; location.replace(state.lastHash || '#/settings'); return; }
    setDirty(false);
  }
  state.lastHash = location.hash; news = false;   // this draw has whatever came before it
  say('');
  const [, rawName = 'agent', rawArg, sub] = location.hash.split('/');
  const name = rawName.split('?')[0] || 'agent', arg = rawArg?.split('?')[0];
  document.body.classList.toggle('tvmode', name === 'tv'); if (name !== 'tv') tvStop();
  const added = !ROUTES[name] && modulePage(name);
  navFor(ROUTES[name] || added ? name : 'overview');
  if (!state.data && !['connect', 'account', 'factories', 'factory'].includes(name)) return startPage();
  try { if (ART_ROUTES.has(name) || (name === 'fleet' && arg)) await loadArt();
    await (ROUTES[name] || added || CMD.overview)(arg && decodeURIComponent(arg), sub);
    lensRow(name, arg);
    // The old ledger and outliner belong to the Robots and Line pages only; every other page (the robot and machine
    // workspaces included) has its own heading, so they are hidden there rather than left over from the last page.
    if (['line', 'plan'].includes(name)) renderShell(); else if (name !== 'robots') $('ledger').hidden = $('outliner').hidden = true;
  } catch (e) { if (e instanceof Moved) return; console.error(e); say(e.message, true); }
  askAreas();
}

// The five lenses' full views (doc 26 F4): a row of the lenses at the top, the current one marked, and a way back to the
// same lens on the floor. Their figures are open type, not tiles (app.css, body.lensview).
const LENS_PAGES = [['fleet', 'Fleet'], ['production', 'Production'], ['maintenance', 'Maintenance'], ['safety', 'Safety'], ['financials', 'Financials']];
function lensRow(name, arg) {
  const on = !arg && LENS_PAGES.some(([k]) => k === name) && !!state.data;
  document.body.classList.toggle('lensview', on);
  if (!on || $('page').querySelector('.lensrow')) return;
  const cr = $('page').querySelector(':scope > nav[aria-label="Breadcrumb"]');
  (cr || $('page')).insertAdjacentHTML(cr ? 'afterend' : 'afterbegin', `<nav class="lensrow" aria-label="Lenses"><span class="lensrow-l">${[['overview', 'Overview'], ...LENS_PAGES].map(([k, w]) => `<a href="#/${k}"${k === name ? ' aria-current="page"' : ''}>${w}</a>`).join('')}</span>
<a class="lensrow-floor" href="#/overview?lens=${name}">Show on the floor</a></nav>`);
}

// Switching site or demo keeps the page you are on (its section only: an asset id belongs to the old site).
const keepPage = () => `#/${location.hash.replace(/^#\//, '').split(/[/?]/)[0] || 'overview'}`;
export function fillPicker(selected) {
  const pick = $('sitePick');
  const opts = state.sites.map(s => `<option value="${s.id}"${s.id === selected ? ' selected' : ''}>${esc(s.name)}</option>`).join('') + `<option value="demo"${isDemo ? ' selected' : ''}>Demo factory</option>`;
  pick.innerHTML = opts;
  $('sitePickWrap').hidden = !state.sites.length;
  // The choice goes in the address and is kept by the page it opens (start), so staying here after all changes nothing.
  pick.onchange = () => { location.href = pick.value === 'demo' ? `?demo=1${keepPage()}` : `./?site=${encodeURIComponent(pick.value)}${keepPage()}`; if (state.dirty || saving()) pick.value = selected; };
}

// The context panel and, in a demo, its simulated controls (sim-panel.js). Started once the data is in.
let simStarted = false;
function startSim(demo) { if (simStarted) return; simStarted = true; initSim({ state, demo, key: AG.siteKey(), rerender: route, nameOf }); }
export async function start() {
  const chosen = new URLSearchParams(location.search).get('site');
  if (chosen) { try { localStorage.setItem('assay-site', chosen); } catch {} history.replaceState(null, '', location.pathname + location.hash); }
  const back = takeSessionFromUrl();
  if (back?.type === 'recovery') { show('setPasswordView'); return; }
  const signedIn = !!session();
  $('accountLink').hidden = !signedIn; $('factoriesLink').hidden = !signedIn && !isDemo; $('signInLink').hidden = signedIn || !isDemo;
  if (isDemo) {
    $('demoBar').hidden = false; $('tabs').hidden = false; show('appView');
    $('tourLink').onclick = () => import('./tour.js').then(m => m.startTour());
    $('tourLink').hidden = demoFactory !== 'shop';
    const pick = $('demoPick');
    pick.innerHTML = DEMOS.map(x => `<option value="${x.id}"${x.id === demoFactory ? ' selected' : ''}>${esc(x.label)}</option>`).join('');
    pick.onchange = () => { location.href = `./?demo=${pick.value === 'shop' ? '1' : pick.value}${keepPage()}`; };
    page(`<h1>Demo factory</h1><p class="muted">Making six weeks of data for three robots and the machines around them…</p>${loadingHtml('Making the demo data')}`, 'home');
    await yieldPaint();
    useData(demoData(demoFactory));
    startSim(true);
    if (signedIn) { try { state.sites = await listSites(); } catch {} fillPicker('demo'); }
    addEventListener('hashchange', route); return route();
  }
  if (!signedIn) { show('signInView'); return; }
  show('appView'); $('tabs').hidden = false;
  page(loadingHtml('Loading your sites'), '');
  state.sites = await listSites();
  if (state.sites.length) {
    let id = null; try { id = localStorage.getItem('assay-site'); } catch {}
    const site = state.sites.find(s => s.id === id) || state.sites[0];
    fillPicker(site.id);
    page(`<h1>${esc(site.name)}</h1><p class="muted">Loading six weeks of hourly summaries…</p>`, 'home');
    useData(await loadSite(site));
    startSim(false);
  } else fillPicker(null);
  addEventListener('hashchange', route);
  route();
}

const authPane = up => { $('signInPane').hidden = up; $('signUpPane').hidden = !up; (up ? $('signUpPane') : $('signInPane')).querySelector('h1').focus(); };
$('toSignUp').onclick = () => authPane(true);
$('toSignIn').onclick = () => authPane(false);
$('signInForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
  busy(e.submitter, async () => { await signIn(f.get('email'), f.get('password')); location.hash = '#/overview'; location.reload(); }); };
$('signUpForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
  busy(e.submitter, async () => {
    await signUp(f.get('email'), f.get('password'), { full_name: f.get('full_name'), company: f.get('company'), role: f.get('role') }, here);
    say('Check your email and click the link to confirm your account. Then sign in here and connect your first robot.');
    e.target.reset();
  }); };
$('forgot').onclick = e => { const email = $('signInForm').email.value;
  if (!email) { say('Type your email above first, then press "Forgot your password?" again.', true); return; }
  busy(e.target, async () => { await resetPassword(email, here); say('If that email has an account, a link to set a new password is on its way.'); }); };
$('setPasswordForm').onsubmit = e => { e.preventDefault();
  busy(e.submitter, async () => { await setPassword(new FormData(e.target).get('password')); say('Password saved.'); location.hash = '#/overview'; location.reload(); }); };

start().catch(e => { console.error(e); say(e.message, true); if (!session() && !isDemo) show('signInView'); });

// Edge fades on tables that scroll sideways (app.css: .tablewrap[data-fade]). One listener for every table.
{
  const fade = w => {
    const max = w.scrollWidth - w.clientWidth, v = max > 1 ? [w.scrollLeft > 1 && 'l', w.scrollLeft < max - 1 && 'r'].filter(Boolean).join(' ') : '';
    if ((w.dataset.fade || '') !== v) { if (v) w.dataset.fade = v; else delete w.dataset.fade; }
  };
  const all = () => document.querySelectorAll('.tablewrap').forEach(fade);
  let raf = 0; const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(all); };
  document.addEventListener('scroll', e => { if (e.target instanceof Element && e.target.matches('.tablewrap')) fade(e.target); }, true);
  addEventListener('resize', soon);
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
}
