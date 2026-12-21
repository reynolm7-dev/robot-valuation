// The online view: every feature, for the signed-in user's sites or for the demo factory. Pages are hash routes:
//   #/overview  #/jobs  #/apps  #/shifts  #/robots  #/robot/<serial>  #/line  #/weeks  #/parts  #/reports  #/report/<id>  #/settings  #/connect  #/account
// The analysis is the monitor's own code (monitor/*.mjs, copied to engine/ by the build), run in the browser.
import { initSim, simActions, resetSim } from './sim-panel.js';
// Pages few people open load when first visited, to keep the start small (docs/platform/24 §7).
const lazyPage = (load, name) => async (...a) => (await load())[name](...a);
const systemPage = lazyPage(() => import('./system-page.js'), 'systemPage');
const factoryWorkspacePage = lazyPage(() => import('./factory-workspace.js'), 'factoryWorkspacePage');
import { agentPage, agentOff } from './agent-page.js';
import { workPage, workState, markWaiting } from './work-page.js';
const connectionsPage = lazyPage(() => import('./connections-page.js'), 'connectionsPage');
import './tip.js';
import { session, signIn, signOut, signUp, resetPassword, takeSessionFromUrl, setPassword, rpc, esc, when, SUPABASE_URL, SUPABASE_KEY } from './api.js';
import { DEMOS, demoData, listSites, loadSite, reportHtml, saveSettings, saveCause, saveReason, saveList, saveTodo, logActivity, addComment, deleteComment, shareJob, unshareJob, createSite, setupStatus, hookHost, chatKind, hookPayloads, testHooks, listApiKeys, createApiKey, revokeApiKey } from './data.js';
import { analyseRobot, byRobot, weeklyReport } from './engine/analyse.js';
import { siteSettings, shiftAt, localHour, WEEKDAYS } from './engine/shifts.js';
import { fromWire } from './engine/rules.js';
import { dayOneEmail } from './engine/dayone.js';
import { renderHandover } from './handover.js';
import { renderMonthly } from './monthly.js';
import { renderTrial, trialLines } from './trial.js';
import { alertEmail } from './alert-preview.js';
import { chart } from './engine/render.js';
import { renderProduction } from './engine/shifts.js';
import { renderWear } from './engine/wear.js';
import { renderEnergy } from './engine/energy.js';
import { repeatedLines, repeatedStops, stopStory, sinceFix } from './engine/stops.js';
import { JOINTS, LIMITS } from './engine/rules.js';
import { checkFix, fixLabel } from './engine/fixes.js';
import { noteSignals, signalsLine, searchNotes, ruleSuggestions, suggestedRule } from './engine/notes.js';
import { KINDS as FACT_KINDS, makeFact, closeProblem, reopenProblem } from './engine/factnotes.js';
import { stationProfile, bottleneck, simulate, whatIf, planCell, tryBeforeYouBuy, UR_MODELS } from './engine/line.js';
import { parseCsv, traceParts, partsAtRisk, qualityLink, renderParts } from './engine/parts.js';
import { floorSvg, weekTimeline, machineOf } from './floor.js';
import { downtime, weekStats, weekOnWeek, goals, lostHours, REASONS, programLog, serviceDue, serviceIcs } from './engine/insights.js';
import { paretoHtml, downtimeLead, oeeHtml, wowHtml, journalHtml } from './insights-ui.js';
import { byMachine, analyseMachine, machinePeriod, KINDS as MACHINE_KINDS } from './engine/machines.js';
import { todayOutput, wins, jobProgress, partsBetween, cycleStarts, signoffCheck, trialScore, explore, MEASURES, jobsFromCsv } from './engine/business.js';
import { eventLog, timelineFor, dayKey } from './engine/timeline.js';
import { timelineHtml } from './timeline-ui.js';
import { robotMoney, siteMoney } from './engine/money.js';
import { econTable } from './engine/economics.js';
import { HEADLINE, METRICS, STATES, tally, fleetTally, addTallies, headline, change, signedOff, robotState } from './engine/scorecard.js';
import { TRIGGERS, CHECKS, LEVELS, ACTIONS, TEMPLATES, MAX_RULES, ROBOT_IF, HOUR_IF, ruleProblems, rulesProblems, describeRule, fireRules, newRuleId } from './engine/automations.js';
import { machinesTable, machineSections, machineLevel, machineNote, machineHref } from './machines-ui.js';
import { armParts, armSlots, armEvents, machineParts, machineSlots, machineEvents } from './engine/workspace.js';
import { commandPages, profileHtml, agentKit } from './command.js';
import { art, loadArt } from './art.js';

const $ = id => document.getElementById(id);
const here = location.origin + location.pathname;
const isDemo = new URLSearchParams(location.search).has('demo');
// Which demo site: ?demo=1 is the machine shop, ?demo=packing and ?demo=welding the others.
const demoParam = new URLSearchParams(location.search).get('demo'), demoFactory = demoParam === '1' || !demoParam ? 'shop' : demoParam;
const LEVEL = { act: 'Act now', watch: 'Watch', ok: 'OK' };
const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
const eur = v => v == null ? '' : `${v < 0 ? '−' : ''}€${Math.abs(Math.round(v)).toLocaleString('en-IE')}`;
const weeks = w => w < 1 ? 'under a week' : `about ${Math.round(w)} week${Math.round(w) === 1 ? '' : 's'}`;
const worst = f => f?.some(x => x.level === 'act') ? 'act' : f?.some(x => x.level === 'watch') ? 'watch' : 'ok';

const state = { sites: [], data: null, site: null, robots: [], analyses: new Map(), shell: null, quality: new Map(), machines: [] };

// Success shows as a toast that fades; an error stays in the box at the top until the next page.
let toastTimer;
function say(text, bad = false) {
  const m = $('msg');
  if (!text || !bad) { m.hidden = true; m.textContent = ''; m.classList.remove('bad'); }
  if (!text) return;
  if (bad) { m.hidden = false; m.textContent = text; m.classList.add('bad'); m.scrollIntoView?.({ block: 'nearest' }); return; }
  let t = $('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4500);
}
// Asks before something that can't be undone, naming the thing and what happens. Resolves true for the named action.
function ask(text, ok, { danger = true } = {}) {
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
const pageHead = ({ back, title, titleHtml = '', lead = '', sub = '', status = '', actions = '' }) => `<div class="phead${back ? '' : ' ptop'}">${back ? `<p class="pback"><a href="${back[0]}">${esc(back[1])}</a></p>` : ''}
<div class="phrow"><div class="phtitle"><h1>${titleHtml || esc(title)}</h1>${status}</div>${actions ? `<div class="phacts">${actions}</div>` : ''}</div>${lead ? `<p class="plead">${lead}</p>` : ''}${sub ? `<p class="muted phsub">${sub}</p>` : ''}</div>`;
// Small counts as words for lead sentences ("Two need action now"); larger ones stay as figures.
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const words = (n, cap = false) => { const w = n >= 0 && n < WORDS.length && Number.isInteger(n) ? WORDS[n] : num(n); return cap ? w[0].toUpperCase() + w.slice(1) : w; };
const busy = async (btn, fn) => { if (btn) btn.disabled = true; try { await fn(); } catch (e) { say(e.message, true); } finally { if (btn) btn.disabled = false; } };
const show = v => ['signInView', 'setPasswordView', 'appView'].forEach(x => { $(x).hidden = x !== v; });
// keep: a selector whose element should stay where it is on screen (switching a robot's sections keeps the section
// tabs under the pointer instead of jumping back to the top).
const page = (html, tab, cls = '', keep = null) => {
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
  document.querySelectorAll('#tabs .railgrp').forEach(g => { if (g.dataset.group === group?.key) railOpen(g, true); });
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
  { key: 'agent', label: 'Agent', pages: [['agent', 'Agent'], ['intelligence', 'Intelligence']] },
  { key: 'tasks', label: 'Tasks', pages: [['tasks', 'Tasks']] },
  { key: 'factory', label: 'Factory', pages: [['overview', 'Overview'], ['map', 'Map'], ['fleet', 'Fleet'], ['production', 'Production']] },
  { key: 'records', label: 'Records', pages: [['maintenance', 'Maintenance'], ['safety', 'Safety'], ['financials', 'Financials'], ['reports', 'Reports']] },
  { key: 'setup', label: 'Settings', pages: [['connections', 'Connections'], ['rules', 'Routines'], ['settings', 'Settings']] },
];
// Agent opens on a new conversation; the shift brief and past threads are in its own list.
const pageHref = k => k === 'agent' ? '#/agent/new' : `#/${k}`;
const groupOf = rail => RAIL_GROUPS.find(g => g.pages.some(([k]) => k === rail));
function sectionTabs(rail, group) {
  if (!state.data || !group || group.pages.length < 2) return;
  const html = `<nav class="sectabs" aria-label="${esc(group.label)}">${group.pages.map(([k, t]) => `<a href="${pageHref(k)}"${k === rail ? ' aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</nav>`;
  const bc = $('page').querySelector(':scope > nav[aria-label="Breadcrumb"]');
  if (bc) bc.insertAdjacentHTML('afterend', html); else $('page').insertAdjacentHTML('afterbegin', html);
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
const loadingHtml = (what = 'Working it out') => `<div class="skel" role="status" aria-label="${what}"><i class="w40"></i><i class="h"></i><i></i><i class="w60"></i><span class="sr">${what}…</span></div>`;
const yieldPaint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)));
// Pages that work something out first give way if the user has moved on in the meantime.
const settle = async () => { const h = location.hash; await yieldPaint(); if (location.hash !== h) throw new Moved(); };
class Moved extends Error {}

// ---- The site's data and analysis ---------------------------------------------------------------------------------
function useData(data) {
  state.data = data;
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
const nameOf = r => state.data.settings.robots?.[r.serial]?.name || [r.robot?.model, r.serial].filter(Boolean).join(' ');
function analysis(r) {
  if (!state.analyses.has(r.serial)) { const a = analyseRobot({ hours: r.hours, events: r.events, site: state.site }); if (a) Object.defineProperty(a, 'robot', { value: r }); state.analyses.set(r.serial, a); }
  return state.analyses.get(r.serial);
}
// The machines beside the robots, each worked out once.
const machineRows = () => state.machines.map(x => { if (x.a === undefined) x.a = analyseMachine(x.m); return { m: x.m, a: x.a }; });
// Downtime by cause, OEE, week on week and the journal's goals for one robot, worked out once per analysis.
function insightsOf(r) {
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
// Robots pinned to the top of the outliner, kept in this browser for each site.
const pinKey = () => `halberd.pins.${state.data.demo ? 'demo' : state.data.id}`;
const pinned = () => { try { const p = JSON.parse(localStorage.getItem(pinKey())); return Array.isArray(p) ? p : []; } catch { return []; } };
function togglePin(serial) {
  const p = pinned(), i = p.indexOf(serial);
  if (i < 0) p.push(serial); else p.splice(i, 1);
  try { localStorage.setItem(pinKey(), JSON.stringify(p)); } catch {}
}
// A pinned robot's trend: the figure that moved most against last week, better or worse.
function trendOf(r) {
  const m = insightsOf(r)?.wow?.moved;
  if (!m) return { cls: 'flat', text: 'Steady against last week' };
  return { cls: m.better ? 'good' : 'bad', text: `${m.better ? 'Better' : 'Worse'}: ${m.label.toLowerCase()} ${m.fmt(m.now)} against ${m.fmt(m.last)}` };
}
const TREND = { good: '<path d="M6 2l4 6H2z"/>', bad: '<path d="M6 10l4-6H2z"/>', flat: '<path d="M2 6h8" stroke-width="2"/>' };

// ---- The shell: the few figures that matter in a ledger along the top, what needs you as chips under it, and an
// outliner of every robot by status down the side. Every figure opens a tooltip that says how it was worked out.
const MARK = { ok: '<rect x="2" y="2" width="16" height="16"/><path d="M6 10l3 3 5-6"/>',
  watch: '<path d="M10 2l8.5 15.5h-17z"/><path d="M10 8v4.5M10 14.5v1.5"/>',
  act: '<path d="M6.5 1.5h7l5 5v7l-5 5h-7l-5-5v-7z"/><path d="M6 10h8"/>',
  learning: '<rect x="2" y="2" width="16" height="16" stroke-dasharray="3 3"/>' };
const mark = l => `<svg class="mark ${l}" viewBox="0 0 20 20" aria-hidden="true">${MARK[l]}</svg>`;
const lvlOf = a => a?.now ? worst(a.findings) : 'learning';
const LEVEL_OF = { ...LEVEL, learning: 'Learning' };
const noteOf = a => { if (!a?.now) return 'Learning its normal'; const f = a.findings.filter(x => x.level !== 'ok');
  return f.length ? f.map(x => x.check.toLowerCase()).slice(0, 2).join(', ') : `${pc(insightsOf(a.robot)?.oee?.uptime)} uptime, 7 days`; };
// What each finding is measured against, for the "Why Halberd says so" box.
const whyOf = f => f.check === 'Safety stops'
  ? 'Stops this week against this robot\'s own normal. The same sign before each stop, like a current jump on one joint, raises it to Act now: it points to one cause that keeps happening.'
  : 'Compared with this robot\'s first days, when Halberd learned its normal. Watch means it has drifted from that; Act now means it needs doing this week.';
function shellData() {
  if (state.shell) return state.shell;
  const s = state.data.settings, rows = state.robots.map(r => ({ r, a: analysis(r) }));
  let sim = null, bn = null;
  if (state.robots.length > 1) {
    const since = Date.now() / 1000 - 14 * 86400;
  const stations = state.robots.map(r => stationProfile(nameOf(r), r.hours, { from: since }));
    sim = simulate(stations, { hours: s.hoursPerWeek || 40 });
    bn = bottleneck(stations, { eurPerPart: s.eurPerPart, partsPerWeek: sim.parts });
  }
  return (state.shell = { rows, sim, bn });
}
const ORDER = ['act', 'watch', 'ok', 'learning'];
function renderShell(sel = null) {
  const L = $('ledger'), O = $('outliner');
  if (!state.data || !state.robots.length) { L.hidden = O.hidden = true; return; }
  // The ledger and outliner are for moving between robots and machines, so they show only on those pages. Everywhere
  // else the page gets the full width, and Home says what needs doing in its own words.
  if (!['robots', 'line', 'plan'].includes((location.hash.split('/')[1] || '').split('?')[0])) { L.hidden = O.hidden = true; return; }
  const { rows, sim, bn } = shellData(), s = state.data.settings, hours = s.hoursPerWeek || 40;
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
  L.innerHTML = `<div class="figs">${figs}</div><div class="needs"><span class="k">To do</span>${needs.join('') || '<span class="muted">Nothing this week.</span>'}</div>`;
  const wb = $('watchMore'); if (wb) wb.onclick = () => { state.watchOpen = !state.watchOpen; renderShell(sel); $('watchMore')?.focus(); };
  L.hidden = false;
  O.hidden = true;   // the command centre keeps the ledger and drops the outliner: Fleet lists every robot
}
addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.fig.open').forEach(f => { f.classList.remove('open'); f.querySelector('.figbtn').setAttribute('aria-expanded', 'false'); }); });

// Every section on a page becomes a framed window: its h2 as the header band, what follows up to the next h2 inside.
// Runs after each render and whenever a page fills in a part later (the line summary, traced parts, a robot tab).
function frameSections(root = $('page')) {
  const parents = new Set([...root.querySelectorAll('h2')].map(h => h.parentElement)
    .filter(p => !p.closest('.win, .fpanel, .vpanel, .panel, .authcard, .outliner, .choices, .tip, .tvtile, .sechead, .ag-note, .ag-side, .ax, .v-sec, .v-side, .tstrip, .nymargin')));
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
new MutationObserver(() => { if (!framing) { framing = true; try { frameSections(); } finally { framing = false; } } })
  .observe(document.getElementById('page'), { childList: true, subtree: true });
let framing = false;
// A figure with its working: hover or focus shows it, a click or tap pins it, Escape closes it.
document.addEventListener('click', e => { const b = e.target.closest('.figbtn'); if (!b) return;
  const on = b.getAttribute('aria-expanded') !== 'true';
  document.querySelectorAll('.figbtn[aria-expanded="true"]').forEach(x => { x.setAttribute('aria-expanded', 'false'); x.parentNode.classList.remove('open'); });
  b.setAttribute('aria-expanded', String(on)); b.parentNode.classList.toggle('open', on); });
const figure = (id, k, v, tip) => `<div class="fig"><button type="button" class="figbtn" aria-describedby="${id}" aria-expanded="false"><span class="k">${k}</span><span class="v">${v}</span></button><div class="tip" role="tooltip" id="${id}">${tip}</div></div>`;

// The robot panel that opens beside the plan: status, this week's numbers, each finding with why, and the sections.
// Stops per day over the 7 days up to this robot's latest data: small bars with the day under each, the busiest day's
// count above each bar. Brass marks the single worst day when one stands out (2 or more stops, no tie). The bars are the
// same stops as the stops list; a day with none shows a baseline tick.
function stopsSpark(a) {
  const last = a.latest, end = Date.parse(last?.periodTo || last?.periodFrom) || Math.max(0, ...a.stops.map(s => s.at * 1000));
  if (!end) return '';
  const day0 = new Date(end); day0.setHours(0, 0, 0, 0); day0.setDate(day0.getDate() - 6);
  const days = [...Array(7)].map((_, i) => { const d = new Date(day0); d.setDate(d.getDate() + i); return { d, n: 0 }; });
  for (const st of a.stops) { const i = Math.floor((st.at * 1000 - day0) / 864e5); if (i >= 0 && i < 7) days[i].n++; }
  const max = Math.max(1, ...days.map(x => x.n)), W = 196, H = 44, bw = 18, gap = (W - 7 * bw) / 6, total = days.reduce((t, x) => t + x.n, 0);
  const label = d => d.toLocaleDateString('en-IE', { weekday: 'short' }), peak = max >= 2 && days.filter(x => x.n === max).length === 1;
  const bars = days.map((x, i) => { const h = x.n ? Math.max(3, x.n / max * (H - 14)) : 1.5, xx = i * (bw + gap);
    return `<g><title>${label(x.d)} ${x.d.getDate()}: ${x.n} stop${x.n === 1 ? '' : 's'}</title>
<rect x="${xx.toFixed(1)}" y="${(H - h).toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" class="${x.n ? (peak && x.n === max ? 'pk' : 'on') : 'zero'}"/>
${x.n ? `<text x="${(xx + bw / 2).toFixed(1)}" y="${(H - h - 3).toFixed(1)}" text-anchor="middle">${x.n}</text>` : ''}
<text x="${(xx + bw / 2).toFixed(1)}" y="${H + 12}" text-anchor="middle" class="d">${label(x.d).slice(0, 2)}</text></g>`; }).join('');
  return `<figure class="spark"><figcaption>Stops per day, last 7 days: ${total}</figcaption>
<svg viewBox="0 -2 ${W} ${H + 16}" role="img" aria-label="Stops per day over the last 7 days: ${days.map(x => `${label(x.d)} ${x.n}`).join(', ')}">${bars}</svg></figure>`;
}

function panelHtml(r, a) {
  const lvl = lvlOf(a), base = `#/robot/${encodeURIComponent(r.serial)}`, name = esc(nameOf(r));
  const head = `<div class="vphead"><div><h2>${name}</h2><p class="spec">${esc([r.robot?.model, r.serial && `serial ${r.serial}`].filter(Boolean).join(', '))}</p></div>
<a class="btn secondary" href="${base}">Open full record</a></div>`;
  if (!a?.now) return `${head}<div class="vpbody"><p class="vpstatus">${mark('learning')} Learning its normal</p><p>Findings start after 3 days of data.</p></div>`;
  const flags = a.findings.filter(f => f.level !== 'ok').sort((x, y) => (x.level === 'act' ? 0 : 1) - (y.level === 'act' ? 0 : 1));
  const w = a.trend.joints.filter(j => j.weeksLeft != null).sort((x, y) => x.weeksLeft - y.weeksLeft)[0];
  const last = a.latest, quiet = last && Date.now() - Date.parse(last.periodTo || last.periodFrom) > 2 * 3600e3 && !state.data.demo;
  const report = state.data.reports.find(x => x.soFar && x.serial === r.serial) || state.data.reports.filter(x => reportRobot(x) === r.serial).sort((x, y) => (x.week_ending < y.week_ending ? 1 : -1))[0];
  return `${head}<div class="vpbody">
<p class="vpstatus lvl ${lvl}">${mark(lvl)} ${LEVEL[lvl]}${flags.length ? `: ${esc(flags.map(f => f.check.toLowerCase()).join(', '))}` : ''}</p>
<p class="ccbig" data-tip="${esc(HEADLINE.uptime.how)}"><b>${pc(insightsOf(r)?.oee?.uptime)}</b> uptime: running in planned hours, last 7 days</p>
<dl class="ccstats"><div><dt>Cycles</dt><dd>${a.now.cycles.length.toLocaleString('en-IE')}</dd></div><div><dt>Stops</dt><dd>${a.stops.length}</dd></div>
<div><dt>Wear</dt><dd>${!a.trend.ready ? 'Learning' : w ? `${esc(w.name)}, ${weeks(w.weeksLeft)}` : 'Steady'}</dd></div></dl>
${stopsSpark(a)}
${quiet ? '<p class="small"><b>No data for 2 hours: check the monitor PC is on.</b></p>' : ''}
${(() => { const [p, q] = programsOf(r); return p && q && p.from >= a.start ? `<p class="small">Program changed to ${esc(p.name ?? 'none')} on ${esc(dayOf(p.from))}. <a href="${base}/production">See how each version ran</a></p>` : ''; })()}
${(() => { const n = whyHours(r).filter(h => state.data.settings.reasons?.[r.serial]?.[h.from] == null).length;
  return n >= 3 ? `<p class="small">${n} hours this week lost time with no reason given. <a href="#/why/${encodeURIComponent(r.serial)}">Give reasons</a></p>` : ''; })()}
${flags.length ? flags.map(f => `<div class="vpfind"><h3 class="lvl ${f.level}">${mark(f.level)} ${esc(f.check)}</h3><p>${esc(f.detail)}</p>
<details class="why"><summary class="k">Why Halberd says so</summary><p>${whyOf(f)}</p></details></div>`).join('')
  : '<p>Nothing needs attention this week. Every check is within this robot\'s normal.</p>'}
${report ? `<p><a href="#/report/${encodeURIComponent(report.id)}">${report.soFar ? 'Open this week\'s report so far' : `Open the report for the week to ${esc(report.week_ending)}`}</a></p>` : ''}</div>`;
}

// ---- Robots: the factory floor -------------------------------------------------------------------------------------
async function robotsPage(serial) {
  const d = state.data;
  if (!state.robots.length) { renderShell(); return page(`<h1>${esc(d.name)}</h1>
<div class="empty"><p><b>No data from this site yet.</b> The first hourly summary arrives within an hour of the monitor starting on the factory PC.</p>
<p><a class="btn" href="#/connect">Connect a robot</a> <a class="btn secondary" href="?demo=1#/overview">Open the demo factory</a></p></div>`, 'robots'); }
  // Already on the plan: only the panel and the outliner change, so the drawing and the 3D view stay as they are.
  const pick = rows => rows.find(x => x.r.serial === serial) || [...rows].sort((x, y) => ORDER.indexOf(lvlOf(x.a)) - ORDER.indexOf(lvlOf(y.a)))[0];
  if (serial && $('vpanel') && state.shell) {
    const x = pick(state.shell.rows); $('vpanel').innerHTML = panelHtml(x.r, x.a); $('vpanel').setAttribute('aria-label', nameOf(x.r));
    focus3d(x.r);
    renderShell(x.r.serial); return;
  }
  page(`<h1>${esc(d.name)}</h1><p class="muted">Working out this week for ${state.robots.length} robot${state.robots.length === 1 ? '' : 's'}…</p>`, 'robots');
  await settle();
  const s = d.settings, href = r => `#/robots/${encodeURIComponent(r.serial)}`;
  const { rows, sim, bn } = shellData(), sel = pick(rows);
  const plan = planHtml(rows, { bn, sim, s, href, lenses: false });
  const stops = rows.flatMap(({ r, a }) => (a?.stops || []).map(st => ({ ...st, r }))).sort((x, y) => y.at - x.at);
  page(`<div class="fhead"><h1>${esc(d.name)}</h1>
<p class="lead">How each robot and machine did this week, against its own normal. Select a cell on the plan to open it here.</p>
</div>
<div class="fgrid2">
<section class="vpanel" id="vpanel" aria-label="${esc(nameOf(sel.r))}">${panelHtml(sel.r, sel.a)}</section>
<section class="fcentre" aria-labelledby="floorTitle">
  <div class="fpanel fp-floor"><div class="fpbar"><h2 id="floorTitle">The line</h2>
    ${d.demo && d.factory === 'shop' ? `<div class="viewtog" role="group" aria-label="View"><button type="button" data-view="live">Live 3D</button><button type="button" data-view="plan">Plan</button></div>` : '<span class="muted small">Parts flow left to right. Select a cell to open it.</span>'}</div>
    <div id="floorPlan">${plan.html}</div>
    ${d.demo && d.factory === 'shop' ? `<div id="floorLive" hidden><div class="f3dwrap"><iframe id="f3d" title="The demo factory as a live 3D simulation" data-src="factory.html?assemble=0&amp;ui=0"></iframe></div>
    <p class="small muted f3dnote">A live simulation of this line from each robot's cycle time and stops this week. Drag to look around. <a href="factory.html" target="_blank" rel="noopener">Open the full simulation</a> to add a robot cell or change a cycle time and watch the bottleneck move.</p></div>` : ''}
    ${bn ? `<p class="small fpnote"><b>${esc(bn.station)}</b> holds the line up. Bringing it level would make about ${Math.round(bn.extraPartsPerWeek)} more parts a week${bn.eurPerWeek != null ? `, about <b>${eur(bn.eurPerWeek)}</b>` : ''}. <a href="#/line">See the line</a></p>` : ''}</div>
  <div class="fpair">
  <div class="fpanel"><h2>Latest stops</h2>${stops.length ? `<ul class="attn">${stops.slice(0, 4).map(st => `<li><b>${esc(nameOf(st.r))}</b><span>${esc(st.kind)}, ${esc(when(st.at * 1000))}${causeOf(st) ? `. Cause: ${esc(causeOf(st).text)}` : ''}</span>${replayLink(st)}</li>`).join('')}</ul>` : '<p class="small muted">No stops this week.</p>'}</div>
  <div class="fpanel"><h2>Alerts emailed</h2>${d.alerts.length ? `<ul class="attn">${d.alerts.slice(0, 4).map(al => `<li><span>${esc(al.subject)}</span><span class="muted small">${esc(when(al.sent_at))}</span></li>`).join('')}</ul>` : '<p class="small muted">None yet. An email goes out when a check reaches Act now.</p>'}</div>
  </div>
</section></div>`, 'robots', 'wide');
  plan.wire();
  if (d.demo && d.factory === 'shop') floorView();
  renderShell(sel.r.serial);
}
// Map modes: the plan coloured by one measure at a time, like a strategy game's map lenses. Darker is more of it.
// Each lens gives a robot's value, how to say it, and the scale its shades run over (widened to fit the values), so
// three robots a hair apart aren't painted lightest and darkest. Robots with no value yet stay uncoloured.
const LENSES = [
  ['status', 'Status'],
  ['producing', 'Time producing', ({ a }) => a?.now?.productiveShare, v => `${Math.round(v * 100)}% producing`, [0.75, 1], 'time producing'],
  ['stops', 'Stops', ({ a }) => a?.now ? a.stops.length : null, v => `${v} stop${v === 1 ? '' : 's'} this week`, [0, 4], 'stops'],
  ['wear', 'Wear', ({ a }) => a?.trend?.ready ? Math.max(0, ...a.trend.joints.map(j => j.riseNow ?? 0)) : null,
    (v, { a }) => { if (v < 0.01) return 'no joint wearing'; const j = a.trend.joints.filter(x => x.riseNow != null).sort((p, q) => q.riseNow - p.riseNow)[0]; return `${j.name} current +${Math.round(v * 100)}% on its normal`; }, [0, 0.3], 'wear'],
  ['energy', 'Energy a part', ({ a }) => a?.power?.perPartWh ?? null, v => `${v.toFixed(1)} Wh a part`, [0, 0], 'energy a part'],
  ['oee', 'OEE', ({ r }) => { const o = insightsOf(r)?.oee; return o ? o.oee ?? o.withoutQuality : null; }, (v, { r }) => `${Math.round(v * 100)}%${insightsOf(r).oee.oee == null ? ' before quality' : ' OEE'}`, [0.5, 1], 'OEE'],
];
state.lens = 'status';
function planHtml(rows, { bn, sim, s, href, lenses = true }) {
  const L = (lenses && LENSES.find(x => x[0] === state.lens)) || LENSES[0], [, , get, say, scale = [0, 0], phrase] = L;
  const vals = get ? rows.map(x => { const v = get(x); return v == null || !Number.isFinite(v) ? null : v; }) : [];
  const known = vals.filter(v => v != null), lo = Math.min(...known), hi = Math.max(...known);
  const s0 = Math.min(scale[0], lo), s1 = Math.max(scale[1], hi);
  const bin = v => v == null ? null : s1 === s0 ? 2 : Math.round((v - s0) / (s1 - s0) * 4);
  const cells = rows.map(({ r, a }, i) => ({ name: nameOf(r), href: href(r), level: lvlOf(a), kind: machineOf(nameOf(r)), bottleneck: bn?.station === nameOf(r),
    note: get ? (vals[i] == null ? 'No figure yet' : say(vals[i], { r, a })) : a?.now ? (lvlOf(a) === 'ok' ? noteOf(a) : `${LEVEL[lvlOf(a)]}: ${noteOf(a)}`) : noteOf(a),
    lens: get ? bin(vals[i]) : undefined }));
  const drawn = cells.length <= 5 ? art.lineFigure(cells, { parts: sim?.parts, hours: s.hoursPerWeek || 40 }) : null;
  const fig = drawn ? drawn.html : floorSvg(cells, { motion: !matchMedia('(prefers-reduced-motion: reduce)').matches });
  const ext = (v, i) => say(v, rows[i]);
  const key = get && known.length ? `<p class="lenskey small"><span class="lsw" aria-hidden="true">${[0, 1, 2, 3, 4].map(b => `<i class="ln-${b}"></i>`).join('')}</span>
Plates coloured by ${phrase}: darker is more. ${(() => { const tl = ext(lo, vals.indexOf(lo)), th = ext(hi, vals.indexOf(hi)); return tl === th ? `Every robot: ${esc(tl)}.` : `From ${esc(tl)} to ${esc(th)}.`; })()}</p>` : '';
  const bar = `<div class="lenses" role="group" aria-label="Colour the plan by">${LENSES.map(([k, t]) => `<button type="button" data-lens="${k}" aria-pressed="${k === L[0]}">${t}</button>`).join('')}</div>`;
  return { html: `${lenses ? bar : ''}<div class="lensed lens-${L[0]}">${fig}</div>${key}`,
    wire: () => { const root = document.getElementById('floorPlan'); if (!root) return;
      if (drawn) drawn.mount(root);
      root.querySelectorAll('[data-lens]').forEach(btn => btn.onclick = () => { state.lens = btn.dataset.lens; const p = planHtml(rows, { bn, sim, s, href, lenses }); root.innerHTML = p.html; p.wire(); root.querySelector(`[data-lens="${state.lens}"]`)?.focus(); }); } };
}
// The demo factory's line: a live 3D simulation (Factory skill, site/app/factory.html) or the plan drawing.
function floorView() {
  let v = null; try { v = localStorage.getItem('halberd-floorview'); } catch (e) {}
  if (v !== 'live' && v !== 'plan') v = matchMedia('(min-width: 900px) and (prefers-reduced-motion: no-preference)').matches ? 'live' : 'plan';
  const set = view => {
    $('floorLive').hidden = view !== 'live'; $('floorPlan').hidden = view === 'live';
    document.querySelectorAll('.viewtog button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view === 'live' && !$('f3d').src) { $('f3d').onload = frameLine; $('f3d').src = $('f3d').dataset.src; }
  };
  document.querySelectorAll('.viewtog button').forEach(b => { b.onclick = () => { set(b.dataset.view); try { localStorage.setItem('halberd-floorview', b.dataset.view); } catch (e) {} }; });
  set(v);
}
// Frame the three cells closer than the simulation's whole-hall opening view. Same origin, so we can reach its window.
function frameLine() {
  let tries = 0;
  const go = () => {
    const f = $('f3d') && $('f3d').contentWindow && $('f3d').contentWindow.factory;
    if (!f || !f.stationCenter) { if (++tries < 40) setTimeout(go, 250); return; }
    try { if ($('f3d').contentWindow.halberdFrameLine) $('f3d').contentWindow.halberdFrameLine(); } catch (e) {}
    markers3d(f);
    // Clicking a cell in the 3D view opens that robot here: watch the simulation's selection and follow it.
    let last = f.sel ?? null;
    clearInterval(state.f3dPoll);
    state.f3dPoll = setInterval(() => {
      if (!$('f3d')) { clearInterval(state.f3dPoll); return; }
      const now = f.sel ?? null;
      if (now === last) return;
      last = now;
      const st = now && f.world.plan.stations.find(x => x.id === now), r = st && state.robots.find(x => nameOf(x) === st.name);
      if (r && location.hash !== `#/robots/${encodeURIComponent(r.serial)}`) location.hash = `#/robots/${encodeURIComponent(r.serial)}`;
    }, 200);
  };
  go();
}
// A chip over each cell whose robot had stops this week or isn't OK: the outliner's status mark and the week's stop count.
// Plain HTML laid over the 3D view and pinned to the cell every frame, so it stays sharp outside the lens's focus band.
function markers3d(f) {
  try {
    const wrap = $('f3d').closest('.f3dwrap'), w = $('f3d').contentWindow, cam = f.world.look.camera;
    if (!wrap || !state.shell || !cam) return;
    wrap.querySelector('.f3dmarks')?.remove();
    const box = document.createElement('div'); box.className = 'f3dmarks'; box.setAttribute('aria-hidden', 'true'); wrap.append(box);
    const pins = [];
    for (const { r, a } of state.shell.rows) {
      const st = f.world.plan.stations.find(x => x.name === nameOf(r)), lvl = lvlOf(a), n = a?.stops?.length || 0;
      if (!st || lvl === 'learning' || (lvl === 'ok' && !n)) continue;
      const el = document.createElement('a'); el.className = `f3dmark lvl ${lvl}`; el.href = `#/robots/${encodeURIComponent(r.serial)}`; el.tabIndex = -1;
      el.innerHTML = `${mark(lvl)}<span>${n ? `${n} stop${n === 1 ? '' : 's'}` : LEVEL[lvl]}</span>`;
      box.append(el); pins.push({ el, p: f.stationCenter(st.id).clone().setY(3.6) });
    }
    const v = new w.THREE.Vector3();
    const place = () => {
      if (!box.isConnected) return;
      const W = box.clientWidth, H = box.clientHeight;
      for (const { el, p } of pins) {
        v.copy(p).project(cam);
        const on = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        el.style.display = on ? '' : 'none';
        if (on) el.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px, ${((1 - v.y) / 2 * H).toFixed(1)}px) translate(-50%, -100%)`;
      }
      w.requestAnimationFrame(place);
    };
    place();
  } catch (e) {}
}
// The other way: picking a robot in the outliner, a chip or the plan glides the 3D camera to its cell and outlines it.
function focus3d(r) {
  try {
    const f = $('f3d') && $('f3d').contentWindow && $('f3d').contentWindow.factory;
    if (!f || !f.world || $('floorLive').hidden) return;
    const st = f.world.plan.stations.find(x => x.name === nameOf(r));
    if (!st) return;
    if (f.sel !== st.id) f.select(st.id);
    f.camTo({ az: 0.62, el: 0.75, dist: 24, target: f.stationCenter(st.id) }, 1.2);
  } catch (e) {}
}
const replayHref = s => `replay.html?${state.data.demo ? `demo=${state.data.factory === 'shop' ? '1' : state.data.factory}&event=${encodeURIComponent(s.id)}` : `stop=${encodeURIComponent(s.id)}`}`;
// The cause someone found for a stop: shown with an Edit button, or a button to note one. Kept in the site settings.
const causeOf = s => (s.id != null && state.data.settings.causes?.[s.id]) || null;
function causeCell(s) {
  if (s.id == null) return '<span class="muted">Not yet</span>';
  const c = causeOf(s);
  return c ? `<span class="cause">${esc(c.text)}</span> <button type="button" class="linkbtn" data-cause="${esc(String(s.id))}">Edit</button>`
    : `<button type="button" class="secondary small" data-cause="${esc(String(s.id))}">Note the cause</button>`;
}
// Whether a fix held: after the latest stop someone noted a cause for, the stops that followed, up to the latest reading.
function fixLine(r) {
  const stories = r.events.map(e => ({ ...stopStory(e), id: e.id ?? null }));
  const noted = stories.filter(causeOf).sort((a, b) => b.at - a.at)[0];
  if (!noted) return '';
  const ends = r.hours.map(h => Date.parse(h.periodTo || h.periodFrom) / 1000).filter(Number.isFinite);
  const days = Math.max(0, ((ends.length ? Math.max(...ends) : Date.now() / 1000) - noted.at) / 86400);
  const span = days < 1 ? `${Math.round(days * 24)} hours` : `${days < 10 ? days.toFixed(1).replace(/\.0$/, '') : Math.round(days)} day${days >= 1 && days < 1.05 ? '' : 's'}`;
  const s = sinceFix(stories, noted), sign = noted.signs?.[0];
  const what = s.after === 0 ? `no stops in the ${span} since` : `${s.after} stop${s.after === 1 ? '' : 's'} in the ${span} since${sign ? `, ${s.same === s.after && s.after > 1 ? 'all' : s.same} of them with the same sign` : ''}`;
  const held = s.after === 0 || (sign && s.same === 0);
  return `<p class="fixline ${held ? 'held' : 'nothold'}"><b>${held ? 'The fix is holding so far' : 'The fix hasn\'t held yet'}:</b> ${esc(what)}, after the ${esc(when(noted.at * 1000))} stop with the cause "${esc(causeOf(noted).text)}".</p>`;
}

// Every stop on record for a robot as a CSV, for a maintenance log or a spreadsheet. Times in the factory's time zone.
function downloadStops(r) {
  const tz = state.site.timezone, fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const cell = v => { const t = String(v ?? ''); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? "'" : '') + t.replace(/"/g, '""')}"` : t; };
  const rows = r.events.map(e => ({ ...stopStory(e), id: e.id ?? null })).sort((a, b) => a.at - b.at)
    .map(s => [fmt.format(new Date(s.at * 1000)), s.kind, s.seconds == null ? '' : Math.round(s.seconds), s.summary, causeOf(s)?.text || ''].map(cell).join(','));
  const csv = [`time (${tz}),what,back producing after (s),just before it,cause found`, ...rows].join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `stops-${r.serial}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  say(`Downloaded ${rows.length} stop${rows.length === 1 ? '' : 's'} for ${nameOf(r)}.`);
}
// Service due: hours switched on since the last service, against the interval in Settings. The last service is the date
// set in Settings, or else the latest repair whose note says "service".
function lastServiceOf(r) {
  const set = state.data.settings.serviceLast?.[r.serial];
  const rep = (state.data.repairs?.[r.serial] || []).filter(x => /service/i.test(x.what)).map(x => x.date).sort().at(-1);
  const d = set || rep;
  return d ? Date.parse(`${d}T00:00:00Z`) / 1000 : null;
}
const serviceOf = r => serviceDue({ hours: r.hours, everyHours: state.data.settings.service?.everyHours, lastService: lastServiceOf(r) });
function serviceHtml(r) {
  const sv = serviceOf(r);
  if (!sv) return `<h2>Next service</h2><p class="muted">Set how many hours switched on go between services in <a href="#/settings">Settings</a>, from your integrator's or Universal Robots' maintenance plan. Halberd then counts the hours and says when the next one is due.</p>`;
  const h = v => Math.round(v).toLocaleString('en-IE');
  return `<h2>Next service</h2>
<p class="ccbig"><b>${sv.overdue ? 'Due now' : sv.dueAt ? esc(dayOf(sv.dueAt)) : 'Not running lately'}</b> ${sv.overdue ? `${h(-sv.left)} hours past the ${h(sv.everyHours)}-hour interval` : `${h(sv.left)} hours switched on left of ${h(sv.everyHours)}`}</p>
<p>${h(sv.used)} hours switched on since ${sv.fromService ? `the last service on ${esc(dayOf(sv.since))}` : `the monitor's first data on ${esc(dayOf(sv.since))} (no service date set)`}. Over the last 14 days it was on ${sv.perDay.toFixed(1)} hours a day${sv.dueAt && !sv.overdue ? ', so the date moves if the line runs more or less' : ''}.</p>
<p class="row"><button type="button" class="secondary" id="svcIcs"${sv.dueAt ? '' : ' disabled'}>Add to calendar</button> <a href="#/settings">Change the interval or the last service date</a></p>`;
}
function downloadFile(name, body, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function downloadService(robots) {
  const items = robots.map(r => ({ r, sv: serviceOf(r) })).filter(x => x.sv?.dueAt).map(({ r, sv }) => ({ id: r.serial, dueAt: sv.dueAt,
    title: `Service due: ${nameOf(r)}`, description: `${Math.round(sv.everyHours)}-hour service for ${nameOf(r)} (serial ${r.serial}), from Halberd. ${Math.round(sv.used)} hours switched on since ${sv.fromService ? 'the last service' : 'monitoring began'}. Check Halberd for the latest date.` }));
  if (!items.length) { say('No service dates yet. Set the service interval in Settings first.', true); return; }
  downloadFile(`halberd-service-${new Date().toISOString().slice(0, 10)}.ics`, serviceIcs(items), 'text/calendar;charset=utf-8');
  say(`Downloaded ${items.length} service date${items.length === 1 ? '' : 's'}. Open the file to add ${items.length === 1 ? 'it' : 'them'} to your calendar.`);
}
// Every hour of every robot as one CSV, for Excel or a BI tool.
function downloadHours() {
  const tz = state.site.timezone, fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const cell = v => { const t = String(v ?? ''); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? "'" : '') + t.replace(/"/g, '""')}"` : t; };
  const rows = state.robots.flatMap(r => r.hours.map(h => { const s = h.summary || {}, c = s.cycles || [];
    return [nameOf(r), r.serial, fmt.format(new Date(h.periodFrom)), s.poweredMinutes ?? '', s.productiveShare ?? '', c.length, c.length ? (c.reduce((t, x) => t + x[1], 0) / c.length).toFixed(2) : '',
      (s.stops || []).length, s.energyWh ?? '', h.programs?.loaded ?? ''].map(cell).join(','); }));
  downloadFile(`halberd-hours-${new Date().toISOString().slice(0, 10)}.csv`,
    [`robot,serial,hour start (${tz}),minutes switched on,share producing,cycles,mean cycle (s),stops,energy (Wh),program`, ...rows].join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
  say(`Downloaded ${rows.length.toLocaleString('en-IE')} hours for ${state.robots.length} robot${state.robots.length === 1 ? '' : 's'}.`);
}
function wireCauses() {
  document.querySelectorAll('.stopstable [data-cause]').forEach(btn => btn.onclick = () => {
    const id = btn.dataset.cause, cell = btn.closest('td'), old = state.data.settings.causes?.[id]?.text || '';
    cell.innerHTML = `<form class="causeform"><input name="cause" maxlength="160" value="${esc(old)}" aria-label="Cause found for this stop" placeholder="Gripper jaw caught on the fixture">
<span class="row"><button>Save</button><button type="button" class="secondary" data-cancel>Cancel</button></span></form>`;
    const f = cell.querySelector('form'); f.cause.focus();
    f.querySelector('[data-cancel]').onclick = () => { cell.innerHTML = causeCell({ id }); wireCauses(); };
    f.onsubmit = e => { e.preventDefault();
      busy(e.submitter, async () => { await saveCause(state.data, id, f.cause.value); state.site = siteSettings(state.data.settings); state.analyses.clear(); state.shell = null; state.history = null; cell.innerHTML = causeCell({ id }); wireCauses();
        const fl = document.querySelector('.fixline'), r0 = state.robots.find(x => x.events.some(ev => String(ev.id) === String(id)));
        if (r0) { const html = fixLine(r0); if (fl) fl.outerHTML = html || ''; else if (html) document.querySelector('.stopstable')?.closest('.tablewrap')?.insertAdjacentHTML('beforebegin', html); }
        say(f.cause.value.trim() ? 'Cause saved. It shows in this robot\'s reports.' : 'Cause removed.'); }); };
  });
}
const replayLink = s => s.id == null ? '' : `<a href="${replayHref(s)}">Watch in 3D</a>`;

// ---- One robot: its workspace (Machine, Day, Record; workspace.js) -------------------------------------------------
// The sections the robot page had before the workspace, and where they went, so old links land in the right place.
const ROBOT_OLD = { health: 'machine', profile: 'day', production: 'day', wear: 'maintenance', energy: 'faults', records: 'reports' };
const wsParts = r => (r._ws?.n === r.hours.length ? r._ws : (r._ws = { n: r.hours.length, parts: armParts(r.hours), slots: armSlots(r.hours), events: armEvents(r.hours) }));
const makerNote = model => /^UR\d/i.test(model || '') ? `${model} is a Universal Robots model. Universal Robots is a trademark of its owner; Halberd is not affiliated with or endorsed by it.` : '';
async function robotPage(serial, sub) {
  const r = state.robots.find(x => x.serial === serial);
  if (!r) return page('<p>That robot isn\'t on this site. <a href="#/fleet">All robots</a></p>', 'robots');
  const base = `#/robot/${encodeURIComponent(r.serial)}`;
  if (ROBOT_OLD[sub]) { history.replaceState(null, '', `${base}/${ROBOT_OLD[sub]}`); sub = ROBOT_OLD[sub]; }
  // Moving between this robot's views: no "working it out" page in between, so the page doesn't jump.
  const same = !!document.querySelector(`.ws-views[data-id="${CSS.escape(serial)}"]`);
  if (!same) page(`${pageHead({ back: ['#/fleet', 'Fleet'], title: nameOf(r) })}${loadingHtml()}`, 'robots');
  await settle();
  const a = analysis(r);
  const spec = esc([r.robot?.model, r.serial && `serial ${r.serial}`, r.robot?.software].filter(Boolean).join(', '));
  const acts = `<a class="btn secondary" href="${base}/timeline">Comment</a>${a?.stops?.length ? `<a class="btn secondary" href="${base}/faults">Note a cause</a>` : ''}`;
  const lvl = a?.now ? worst(a.findings) : 'learning';
  const head = pageHead({ back: ['#/fleet', 'Fleet'], title: nameOf(r), sub: spec, actions: acts,
    status: a?.now ? `<span class="badge lvl ${lvl}">${mark(lvl)} ${LEVEL[lvl]}</span>` : '<span class="badge lvl learning">Learning</span>' });
  const site = state.site, j = a?.charts?.joint ?? 0;
  const rep = a?.now ? repeatedLines(a.stops) : [];
  const reports = state.data.reports.filter(x => reportRobot(x) === r.serial);
  const bc = a?.base?.meanCurrent?.[j], nc = a?.now?.meanCurrent?.[j];
  const gauge = a?.now && bc > 0 && nc > 0 ? art.comparator({ joint: JOINTS[j], base: bc, now: nc, limits: LIMITS.currentRise }) : null;
  const learning = '<p>Still learning this robot\'s normal. Findings, shifts, wear and energy appear once it has 3 days of data.</p>';
  const body = {
    health: () => `${gauge ? `<h2>${esc(JOINTS[j])} joint against its normal</h2>${gauge.html}` : ''}<h2>Findings this week</h2>
<div class="tablewrap"><table><tr><th>Check</th><th>Status</th><th>Detail</th></tr>
${a.findings.map(f => `<tr><td>${esc(f.check)}</td><td class="lvl ${f.level}">${mark(f.level)} ${LEVEL[f.level]}</td><td>${esc(f.detail)}</td></tr>`).join('')}</table></div>
<h2>This week against last</h2>${wowHtml(insightsOf(r)?.wow)}
<h2>Trends</h2>
<div class="charts">${chart('Cycle time, seconds (median each day)', 's', a.charts.cycle, a.baseEnd, { fromZero: true, span: 'One point a day' })}
${chart(`${JOINTS[j]} joint, mean current while moving, amps (median each day)`, 'A', a.charts.current, a.baseEnd, { span: 'One point a day' })}</div>
<h2>Chance of an unplanned stop</h2>
<p><span class="lvl ${a.risk.band === 'high' ? 'act' : a.risk.band === 'medium' ? 'watch' : 'ok'}">${a.risk.band[0].toUpperCase() + a.risk.band.slice(1)}</span>, about ${Math.round(a.risk.p * 100)}% in the next 3 months${a.risk.drivers.length ? `, mostly from ${a.risk.drivers.map(d => ({ wear: 'joint wear', currentRise: 'rising current', stops: 'stops', heat: 'heat', age: 'age' })[d]).join(' and ')}` : ''}.</p>
<p class="muted">A starting estimate from wear, current, stops, heat and age. It becomes a measured figure once Halberd has a year of real outcomes across many robots.</p>
${state.robots.length > 1 ? `<h2>Compare with another robot</h2>
<p>Each robot against its own normal, the median of its first 3 days, so robots doing different jobs can share a chart.</p>
<div class="row inputs"><label>Compare with <select id="cmpWith"><option value="">Choose a robot</option>${state.robots.filter(x => x.serial !== r.serial).map(x => `<option value="${esc(x.serial)}">${esc(nameOf(x))}</option>`).join('')}</select></label></div>
<div id="cmpOut"></div>` : ''}`,
    profile: () => profileHtml(r.serial),
    production: () => `<h2>OEE this week</h2>${oeeHtml([{ name: nameOf(r), o: insightsOf(r)?.oee }])}${renderProduction(a.production, site)}${programsHtml(r)}`,
    wear: () => `${serviceHtml(r)}${renderWear(a.trend, a.spares)}`,
    energy: () => `${renderEnergy(a.power, site.raw.priceEurPerKwh) || '<h2>Energy</h2><p class="muted">This robot\'s monitor doesn\'t record voltage and current yet.</p>'}
<h2>Stops this week</h2>
${fixLine(r)}
${rep.map(t => `<p>${t}</p>`).join('')}
${a.stops.length ? `<div class="tablewrap"><table class="stopstable stack-sm"><tr><th>When</th><th>What</th><th>Back producing after</th><th>Just before it</th><th>Cause found</th><th></th></tr>
${a.stops.map(s => `<tr><td class="num" data-label="When">${esc(when(s.at * 1000))}</td><td data-label="What">${esc(s.kind)}</td><td class="num" data-label="Back producing after">${s.seconds == null ? 'over a minute' : `${Math.round(s.seconds)} s`}</td><td data-label="Just before it">${esc(s.summary)}</td><td class="causecell" data-label="Cause found">${causeCell(s)}</td><td>${replayLink(s)}</td></tr>`).join('')}</table></div>
<p class="row"><a href="#" id="stopsCsv" class="btn secondary">Download every stop as CSV</a></p>
<p class="muted small">Once you find why a stop happened, note it here. It shows in this robot's weekly reports${state.data.demo ? ', and in the demo it stays in this browser' : ' for everyone on this site'}.</p>` : '<p class="muted">None recorded this week.</p>'}
${(() => { const dn = insightsOf(r)?.down; return dn ? `<h2>Where the time went</h2>${downtimeLead(dn.lostS, dn.rows, nameOf(r))}${paretoHtml(dn.rows, { lostS: dn.lostS })}` : ''; })()}`,
    notes: () => notesBlock(`robot:${r.serial}`),
    timeline: () => `<h2>Timeline</h2><p class="muted small">What happened to this robot, newest first: stops and the causes found, service, alerts, changes and comments.</p><div id="tlBox"></div>`,
    records: () => `<h2>Weekly reports</h2>
${reports.length ? `<ul>${reports.slice(0, 6).map(x => `<li><a href="#/report/${encodeURIComponent(x.id)}">${x.soFar ? 'This week so far' : `Week to ${esc(x.week_ending)}`}</a></li>`).join('')}</ul>` : '<p class="muted">The first weekly report arrives after a full week.</p>'}`,
  };  const W = wsParts(r), live = !!a?.now;
  const m = { id: r.serial, kind: 'arm', name: nameOf(r), base, sim: !!state.data.demo, tz: site.timezone, dayStartOf: art.dayStartIn(site.timezone),
    parts: W.parts, slots: W.slots, events: W.events, workWord: 'Producing', makerNote: makerNote(r.robot?.model),
    drawNote: 'A drawing of a six-joint arm of this kind, not a picture of this one.',
    lead: !live ? 'Still learning this robot\'s normal.' : lvl === 'ok' ? 'Nothing needs attention this week.' : `Something changed against its normal: ${esc(a.findings.filter(f => f.level === lvl).map(f => f.check.toLowerCase()).slice(0, 2).join(' and '))}.`,
    machineHtml: () => live ? `<h2 class="ws-h2">How it is this week</h2>${body.health()}` : learning,
    dayHtml: () => live ? `<h2 class="ws-h2">This week by shift</h2>${body.production()}<h2 class="ws-h2">Over the weeks</h2>${body.profile()}` : '',
    record: {
      maintenance: ['Maintenance', () => live ? body.wear() : learning],
      faults: ['Faults and stops', () => live ? body.energy().replace(/^[\s\S]*?(<h2>Stops this week<\/h2>)/, '$1') : learning],
      costs: ['Energy and costs', () => live ? (renderEnergy(a.power, site.raw.priceEurPerKwh) || '<p class="muted">This robot\'s monitor doesn\'t record voltage and current yet.</p>') : learning],
      config: ['Configuration', () => `<dl class="ws-dl"><dt>Model</dt><dd>${esc(r.robot?.model || 'n/a')}</dd><dt>Serial</dt><dd>${esc(r.serial)}</dd><dt>Software</dt><dd>${esc(r.robot?.software || 'n/a')}</dd><dt>Payload</dt><dd>${r.hours.at(-1)?.summary?.payloadKg != null ? `${r.hours.at(-1).summary.payloadKg} kg` : 'n/a'}</dd></dl>${programsHtml(r)}`],
      notes: ['Notes', body.notes], timeline: ['Timeline', body.timeline], reports: ['Reports', body.records] },
    after: (view, k) => {
      if (k === 'machine' || view === 'machine') { if (gauge) gauge.mount(document.querySelector('#wsBody')); bindCompare(); }
      if (k === 'timeline') drawTimeline($('tlBox'), `robot:${r.serial}`);
      if (k === 'notes') bindNotes(() => robotPage(serial, 'notes'));
      if (k === 'maintenance' && $('svcIcs')) $('svcIcs').onclick = () => downloadService([r]);
      if (k === 'faults') { wireCauses(); const csv = $('stopsCsv'); if (csv) csv.onclick = e => { e.preventDefault(); downloadStops(r); }; }
    } };
  function bindCompare() {
    if (!$('cmpWith')) return;
    // Drawn at the width it has, so its labels stay readable on a phone instead of shrinking with the picture.
    const cw = () => Math.min(640, ($('cmpOut').clientWidth || 640) > 900 ? 640 : ($('cmpOut').clientWidth || 640) - 26);
    const show = () => { const o = state.robots.find(x => x.serial === $('cmpWith').value), b = o && analysis(o);
      $('cmpOut').innerHTML = !o ? '' : !b?.now ? `<p class="muted">${esc(nameOf(o))} is still learning its normal, so there's nothing to compare yet.</p>`
        : `<div class="charts">${compareChart('Cycle time against each robot\'s normal', [[nameOf(r), a.charts.cycle, a.baseEnd], [nameOf(o), b.charts.cycle, b.baseEnd]], cw())}
${compareChart('Joint current while moving against each robot\'s normal', [[`${nameOf(r)}, ${JOINTS[a.charts.joint].toLowerCase()}`, a.charts.current, a.baseEnd], [`${nameOf(o)}, ${JOINTS[b.charts.joint].toLowerCase()}`, b.charts.current, b.baseEnd]], cw())}</div>
<p class="muted small">Each joint is the one whose current changed most on that robot. Above the line is higher than that robot's normal.</p>`; };
    $('cmpWith').onchange = show;
  }
  const draw = () => { page(`${head}${art.workspaceHtml(m, sub).replace('<nav class="ws-views"', `<nav class="ws-views" data-id="${esc(r.serial)}"`)}`, 'robots', 'wide', document.querySelector('.ws-views') ? '.ws-views' : null);
    art.bindWorkspace(m, sub, draw); };
  draw();
}

// Program log: each run of a loaded program with its numbers, newest first, and the latest change against the run before.
const programsOf = r => (r._programs ??= programLog(r.hours));
const dayOf = t => new Date(t * 1000).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', ...(new Date(t * 1000).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
function programsHtml(r) {
  const runs = programsOf(r);
  if (!runs.length) return `<h2>Program changes</h2><p class="muted">The monitor records the loaded program from version 0.2.0 on. Update it on the factory PC to see when the program changed and how each version ran.</p>`;
  const [now, before] = runs, num = v => v.toLocaleString('en-IE', { maximumFractionDigits: 1 }), hrs = h => `${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'}`;
  const lead = before ? `<p>Since <b>${esc(now.name ?? 'no program')}</b> was loaded on ${esc(dayOf(now.from))}: ${now.stops} stop${now.stops === 1 ? '' : 's'} in ${hrs(now.hours)}, against ${before.stops} in ${hrs(before.hours)} with ${esc(before.name ?? 'no program')}.${now.meanCycle && before.meanCycle ? ` Cycle time ${num(now.meanCycle)} s against ${num(before.meanCycle)} s.` : ''}</p>
${now.hours >= 8 && before.hours >= 8 && now.stops >= 3 && now.stops / now.hours >= 2 * Math.max(before.stops, 1) / before.hours ? '<p><b>Stops went up after the last program change.</b> Check what changed in the program first.</p>' : ''}`
    : `<p><b>${esc(now.name ?? 'No program')}</b> has been loaded since ${esc(dayOf(now.from))}.</p>`;
  return `<h2>Program changes</h2>${lead}
<div class="tablewrap"><table class="stack-sm"><tr><th>Program</th><th>Loaded</th><th>Hours</th><th>Cycle time</th><th>Producing</th><th>Stops</th></tr>
${runs.slice(0, 8).map(x => `<tr><td data-label="Program">${esc(x.name ?? 'None loaded')}</td><td class="num" data-label="Loaded">${esc(dayOf(x.from))}</td><td class="num" data-label="Hours">${Math.round(x.hours)}</td><td class="num" data-label="Cycle time">${x.meanCycle ? `${num(x.meanCycle)} s` : 'n/a'}</td><td class="num" data-label="Producing">${pc(x.producingShare)}</td><td class="num" data-label="Stops">${x.stops}</td></tr>`).join('')}</table></div>
<p class="muted small">From the program name the robot reports each minute. Halberd never reads or changes the program itself.</p>`;
}

// ---- Robots side by side (on Explore): every robot on the same measures, each against its own normal where it has one --
function compareHtml() {
  if (state.robots.length < 2) return '';
  const mean = c => c?.length ? c.reduce((t, x) => t + x.seconds, 0) / c.length : null;
  const cols = state.robots.map(r => { const a = analysis(r), ins = insightsOf(r), sv = serviceOf(r), [p] = programsOf(r);
    const w = a?.trend?.ready ? a.trend.joints.filter(j => j.riseNow != null).sort((x, y) => y.riseNow - x.riseNow)[0] : null;
    return { r, a, l: lvlOf(a), ins, sv, p, w, ct: mean(a?.now?.cycles), ctBase: mean(a?.base?.cycles) }; });
  const norm = (v, b, f) => v == null ? 'n/a' : `${f(v)}${b != null ? `<span class="small muted">normal ${f(b)}</span>` : ''}`;
  const rows = [
    ['Status', c => `<span class="lvl ${c.l}">${mark(c.l)} ${LEVEL_OF[c.l]}</span>`],
    ['Producing while on', c => norm(c.a?.now?.productiveShare, c.a?.base?.productiveShare, pc)],
    ['OEE', c => { const o = c.ins?.oee; return o ? `${pc(o.oee ?? o.withoutQuality)}${o.oee == null ? '<span class="small muted">before quality</span>' : ''}` : 'n/a'; }],
    ['Cycle time', c => norm(c.ct, c.ctBase, v => `${v.toFixed(1)} s`)],
    ['Stops this week', c => c.a?.now ? String(c.a.stops.length) : 'n/a'],
    ['Energy a part', c => norm(c.a?.power?.perPartWh, c.a?.power?.basePerPartWh, v => `${v.toFixed(1)} Wh`)],
    ['Wear', c => !c.a?.trend?.ready ? 'Learning' : c.w && c.w.riseNow >= 0.01 ? `${esc(c.w.name)} current +${Math.round(c.w.riseNow * 100)}%` : 'No joint wearing'],
    ['Next service', c => !c.sv ? 'Interval not set' : c.sv.overdue ? 'Due now' : c.sv.dueAt ? esc(dayOf(c.sv.dueAt)) : 'n/a'],
    ['Program loaded', c => c.p ? esc(c.p.name ?? 'None') : 'Not recorded'],
  ];
  return `<h2 id="sidebyside">Robots side by side this week</h2>
<p>Each robot on the same measures. Where a robot has a normal, from its first days, it shows under the figure: robots doing different jobs are best compared with their own normal.</p>
<div class="tablewrap"><table class="cmptable"><tr><th scope="col"><span class="sr">Measure</span></th>${cols.map(c => `<th scope="col"><a href="#/robot/${encodeURIComponent(c.r.serial)}">${esc(nameOf(c.r))}</a><span class="small muted">${esc(c.r.robot?.model || '')}</span></th>`).join('')}</tr>
${rows.map(([k, f]) => `<tr><th scope="row">${k}</th>${cols.map(c => `<td>${f(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}

// ---- Line ----------------------------------------------------------------------------------------------------------
// Where the line's switched-on time went this week, and OEE for each robot.
function lineInsights() {
  const list = state.robots.map(r => ({ r, ins: insightsOf(r) })).filter(x => x.ins?.down);
  if (!list.length) return '';
  const rows = list.flatMap(({ r, ins }) => ins.down.rows.map(x => ({ ...x, robot: nameOf(r) })));
  const lostS = list.reduce((n, x) => n + x.ins.down.lostS, 0);
  const todo = list.reduce((n, { r }) => n + whyHours(r).filter(h => state.data.settings.reasons?.[r.serial]?.[h.from] == null).length, 0);
  return `<h2>Where the time went this week</h2>${downtimeLead(lostS, rows)}${paretoHtml(rows, { lostS, showRobot: true })}
<p><a class="btn secondary" href="#/why">Give reasons at the cell</a> ${todo ? `<span class="small muted">${todo} hour${todo === 1 ? '' : 's'} this week still without a reason.</span>` : ''}</p>
<h2>OEE this week</h2>${oeeHtml(list.map(({ r, ins }) => ({ name: nameOf(r), o: ins.oee })))}
${state.robots.length > 1 ? '<p><a class="btn secondary" href="#/explore">See the robots side by side</a></p>' : ''}
${state.machines.length ? `<h2>Machines on the line</h2><p>Blocked means the machine after it wasn't taking parts; waiting for parts means the one before it didn't keep up. Together they show where flow stops between machines.</p>${machinesTable(machineRows(), mark)}` : ''}`;
}
function machineRoute(id, sub) {
  const x = machineRows().find(y => y.m.id === id);
  if (!x) return page('<p>That machine isn\'t on this site. <a href="#/fleet">Back to the fleet</a></p>', 'robots');
  const { m: M, a } = x, base = `#/machine/${encodeURIComponent(id)}`, sec = machineSections(M, a, mark), site = state.site;
  const W = (M._ws?.n === M.hours.length ? M._ws : (M._ws = { n: M.hours.length, parts: machineParts(M, M.hours), slots: machineSlots(M.hours), events: machineEvents(M.hours) }));
  const l = machineLevel(a), kind = MACHINE_KINDS[M.machine.kind]?.label || M.machine.kind;
  const head = pageHead({ back: ['#/fleet', 'Fleet'], title: M.machine.name, sub: esc([kind, M.machine.model].filter(Boolean).join(', ')),
    status: `<span class="badge lvl ${l}">${mark(l)} ${LEVEL[l] || 'Learning'}</span>` });
  const m = { id: `m:${id}`, kind: 'machine', machine: M.machine, name: M.machine.name, base, sim: !!state.data.demo, tz: site.timezone, dayStartOf: art.dayStartIn(site.timezone),
    parts: W.parts, slots: W.slots, events: W.events, workWord: 'Running',
    drawNote: `A drawing of a ${/^[A-Z]{2}/.test(kind) ? kind : kind.toLowerCase()} of this kind, not a picture of this one.`,
    lead: !a?.now ? 'Still learning this machine\'s normal.' : l === 'ok' ? `Running normally: ${esc(machineNote(a))}.` : `Needs a look: ${esc(machineNote(a))}.`,
    machineHtml: () => `<h2 class="ws-h2">How it is this week</h2>${sec.findings.replace('<h2>Findings this week</h2>', '')}${sec.signals}`,
    dayHtml: () => `${sec.time ? `<h2 class="ws-h2">This week</h2>${sec.time.replace('<h2>Where its time went</h2>', '')}` : ''}<h2 class="ws-h2">Over the weeks</h2>${profileHtml(`m:${id}`)}`,
    record: {
      faults: ['Alarms', () => sec.alarms || '<p class="muted">No alarms recorded yet.</p>'],
      config: ['Configuration', () => `<dl class="ws-dl"><dt>Kind</dt><dd>${esc(kind)}</dd><dt>Model</dt><dd>${esc(M.machine.model || 'n/a')}</dd><dt>Reads</dt><dd>State, cycles, alarms and its signals, once an hour</dd></dl>`],
      notes: ['Notes', () => `<section class="mnotes">${notesBlock(`machine:${id}`)}</section>`] },
    after: (view, k) => { if (k === 'notes') bindNotes(() => machineRoute(id, 'notes')); } };
  const draw = () => { page(`${head}${art.workspaceHtml(m, sub).replace('<nav class="ws-views"', `<nav class="ws-views" data-id="${esc(m.id)}"`)}`, 'robots', 'wide', document.querySelector(`.ws-views[data-id="${CSS.escape(m.id)}"]`) ? '.ws-views' : null);
    art.bindWorkspace(m, sub, draw); };
  draw();
}
// ---- Notes from the floor: what people know about a robot or machine, pinned with the signals from that moment.
const notesOf = () => state.data.settings.notes || [];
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
const subjectName = sub => { if (sub?.startsWith('robot:')) { const r = state.robots.find(y => y.serial === sub.slice(6)); return r ? nameOf(r) : sub.slice(6); }
  if (sub?.startsWith('machine:')) return state.machines.find(y => y.m.id === sub.slice(8))?.m.machine.name || sub.slice(8); return ''; };
const subjectLink = sub => sub.startsWith('robot:') ? `#/robot/${encodeURIComponent(sub.slice(6))}/notes` : `#/machine/${encodeURIComponent(sub.slice(8))}`;
// What Halberd measured when the note was pinned, in words.
const noteSig = n => n.machineState ? `${n.machineState.level === 'ok' ? 'Normal' : LEVEL[n.machineState.level]}: ${n.machineState.note}` : signalsLine(n.signals);
const noteItem = (n, { where = false } = {}) => `<li class="note"><p class="notetext">${esc(n.text)}</p>
<p class="small muted">${where ? `<a href="${subjectLink(n.subject)}">${esc(subjectName(n.subject))}</a>, ` : ''}${esc(n.by)}, ${esc(when(n.at * 1000))}${n.by === myName() ? ` <button type="button" class="linkbtn" data-delnote="${esc(n.id)}">Delete</button>` : ''}</p>
<p class="small notesig"><span class="muted">Measured then:</span> ${esc(noteSig(n))}</p></li>`;
// The note form and this subject's notes, newest first. With no subject, the form asks which robot or machine.
function notesBlock(subject) {
  const list = subject ? notesOf().filter(n => n.subject === subject).sort((a, b) => b.at - a.at) : [];
  const opts = !subject && `<label>Robot or machine <select name="subject" required>${state.robots.map(r => `<option value="robot:${esc(r.serial)}">${esc(nameOf(r))}</option>`).join('')}${machineRows().map(x => `<option value="machine:${esc(x.m.id)}">${esc(x.m.machine.name)}</option>`).join('')}</select></label>`;
  return `${subject ? '<h2>Notes from the floor</h2>' : ''}<p class="small muted">What you know about ${subject ? 'it' : 'a robot or machine'} that the data doesn't say: a sound, a smell, what happens after a cold start. Halberd pins what it measured at the time, so the note and the data read together. ${state.data.demo ? 'In the demo, notes stay in this browser.' : 'Everyone on this site sees it.'}</p>
<form id="noteForm" class="noteform"${subject ? ` data-subject="${esc(subject)}"` : ''}>${opts || ''}<label>Note <textarea name="text" rows="2" maxlength="300" required placeholder="For example: squeals before the gripper fails"></textarea></label><p class="row"><button>Pin note</button></p></form>
${subject ? (list.length ? `<ul class="notes">${list.map(n => noteItem(n)).join('')}</ul>` : '<p class="small muted">No notes yet.</p>') + `<p class="small"><a href="#/notes">All notes on the site</a></p>` : ''}`;
}
function bindNotes(redraw) {
  const f = $('noteForm');
  if (f) f.onsubmit = e => { e.preventDefault();
    busy(e.submitter, async () => {
      const subject = f.dataset.subject || f.subject.value, text = f.text.value.trim().replace(/\s+/g, ' ').slice(0, 300);
      if (!text) throw new Error('Write the note first.');
      const at = Math.floor(Date.now() / 1000), when = state.data.demo ? Math.min(at, dataEnd()) : at;
      const n = { id: `${at}-${Math.floor(Math.random() * 1e6)}`, subject, text, by: myName(), at };
      if (subject.startsWith('robot:')) n.signals = noteSignals(state.robots.find(r => r.serial === subject.slice(6))?.hours || [], when);
      else { const x = machineRows().find(y => y.m.id === subject.slice(8)); n.machineState = x?.a ? { level: machineLevel(x.a), note: machineNote(x.a) } : null; }
      await saveList(state.data, 'notes', [n, ...notesOf()], `Pinned a note on ${subjectName(subject)}: ${text}`, subject.startsWith('robot:') ? subject : 'site');
      say('Note pinned, with what Halberd measured at the time.'); redraw();
    }); };
  document.querySelectorAll('[data-delnote]').forEach(b => b.onclick = async () => {
    if (!await ask('Delete this note? It goes for everyone on the site, and can\'t be undone.', 'Delete note')) return;
    busy(b, async () => { await saveList(state.data, 'notes', notesOf().filter(n => n.id !== b.dataset.delnote)); say('Note deleted.'); redraw(); });
  });
  document.querySelectorAll('[data-mkrule]').forEach(b => b.onclick = () => busy(b, async () => {
    if (rulesOf().length >= MAX_RULES) throw new Error(`A site can have ${MAX_RULES} rules. Delete one on the Rules page first.`);
    const g = ruleSuggestions(notesOf(), rulesOf())[+b.dataset.mkrule], rule = suggestedRule(g, newRuleId());
    await saveList(state.data, 'rules', [...rulesOf(), rule], `Made a rule from notes: ${rule.name}`);
    state.firedKey = null; say('Rule made. Check it and change anything you like.'); location.hash = `#/rules/${encodeURIComponent(rule.id)}`;
  }));
}
const notesView = { q: '', subject: '' };
function notesPage() {
  const all = notesOf(), subjects = [...new Set(all.map(n => n.subject))];
  const shown = searchNotes(notesView.subject ? all.filter(n => n.subject === notesView.subject) : all, notesView.q, subjectName);
  const sug = ruleSuggestions(all, rulesOf());
  page(`${pageHead({ title: 'Notes from the floor', sub: 'What people on the site know about each robot and machine, with what Halberd measured when each note was pinned. They show on the robot\'s page and in its weekly report.' })}
${sug.length ? `<div class="notesug">${sug.map((g, k) => `<div class="sugrow"><p><b>${g.notes.length} notes on ${esc(subjectName(`robot:${g.serial}`))} with ${esc(g.check.toLowerCase())} flagged.</b> <span class="small muted">Newest: “${esc(g.notes[0].text)}”</span></p><p class="small">Make it a rule: when ${esc(g.check.toLowerCase())} reaches ${g.level === 'act' ? 'Act now' : 'Watch'} on this robot, add a to-do named after the note, so everyone knows what to look for.</p><button type="button" class="secondary" data-mkrule="${k}">Make it a rule</button></div>`).join('')}</div>` : ''}
<div class="cards c21"><div><h2>All notes</h2>
<form class="listtools" id="noteSearch" role="search"><label class="vh" for="noteQ">Search notes</label><input id="noteQ" type="search" placeholder="Search notes, people or checks" value="${esc(notesView.q)}">
<label class="vh" for="noteSub">Robot or machine</label><select id="noteSub"><option value="">Every robot and machine</option>${subjects.map(x => `<option value="${esc(x)}"${x === notesView.subject ? ' selected' : ''}>${esc(subjectName(x))}</option>`).join('')}</select></form>
${shown.length ? `<ul class="notes">${shown.map(n => noteItem(n, { where: true })).join('')}</ul>` : `<p class="small muted notesempty">${all.length ? 'No notes match. Try fewer words.' : 'No notes yet. Pin the first one here or on a robot\'s Notes tab.'}</p>`}</div>
<div><h2>Pin a note</h2>${notesBlock(null)}</div></div>`, 'robots', 'wide');
  const redraw = () => { notesPage(); };
  $('noteQ').oninput = ev => { notesView.q = ev.target.value; clearTimeout(notesView.t); notesView.t = setTimeout(() => { notesPage(); const q = $('noteQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 200); };
  $('noteSearch').onsubmit = e => e.preventDefault();
  $('noteSub').onchange = ev => { notesView.subject = ev.target.value; notesPage(); $('noteSub').focus(); };
  bindNotes(redraw);
}
// The ledger's figures week by week: parts made, stops and how many robots needed someone, each from the robots' own
// hours. A week that falls in a robot's first days, while it learns its normal, has no status for that robot.
function historyData() {
  if (state.history) return state.history;
  const rows = shellData().rows.filter(x => x.a?.end), WEEKS = 6;
  if (!rows.length) return (state.history = null);
  const end = Math.max(...rows.map(x => x.a.end)), ppc = state.site.partsPerCycle;
  const per = rows.map(x => ({ x, weeks: weekStats(x.r.hours, { end, weeks: WEEKS, partsPerCycle: ppc }) }));
  const weeks = [];
  for (let k = WEEKS - 1; k >= 0; k--) {
    const to = end - k * 7 * 86400, cells = per.map(p => p.weeks.find(w => w.k === k) || null);
    if (!cells.some(Boolean)) continue;
    const day = new Date(to * 1000).toISOString().slice(0, 10);
    const levels = rows.map(x => { try { const a = analyseRobot({ hours: x.r.hours, events: x.r.events, site: state.site }, { weekEnding: day }); return a?.now ? worst(a.findings) : 'learning'; } catch { return 'learning'; } });
    weeks.push({ to, day, cells, parts: cells.reduce((n, c) => n + (c?.parts || 0), 0), stops: cells.reduce((n, c) => n + (c?.stops || 0), 0),
      act: levels.filter(l => l === 'act').length, watch: levels.filter(l => l === 'watch').length, learning: levels.filter(l => l === 'learning').length });
  }
  return (state.history = { rows, weeks });
}
// Week by week, at the foot of Reports: this week's goals, then the figures along the top of the page each week.
function weeksRoute() { reportsPage(); document.getElementById('weeks')?.scrollIntoView(); }
function weeksHtml() {
  const h = historyData();
  if (!h || h.weeks.length < 2) return `<h2 id="weeks" class="sect">Week by week</h2>${weeksGoals()}<p>Two weeks of data are needed before there is a history to draw.</p>`;
  const { rows, weeks } = h, day = t => new Date(t * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });
  const pts = key => weeks.map(w => ({ x: w.to, y: w[key] }));
  const head = `<tr><th>Week to</th>${weeks.map(w => `<th>${esc(day(w.to))}</th>`).join('')}</tr>`;
  const robotRows = (key, fmt) => rows.map((x, i) => `<tr><td>${esc(nameOf(x.r))}</td>${weeks.map(w => `<td>${w.cells[i] ? fmt(w.cells[i][key]) : '<span class="muted">No data</span>'}</td>`).join('')}</tr>`).join('');
  return `<h2 id="weeks" class="sect">Week by week</h2>
<p>This week's goals, then the figures along the top of the page week by week over the last ${weeks.length} weeks. Each week ends on the same weekday as the latest data.</p>
${weeksGoals()}
<h2>Parts made</h2>
<p>Counted from each robot's cycles, so a part that passes through two robots counts at each. The line's own output is on the Line page.</p>
<div class="charts">${chart('Parts through all the robots each week', 'parts', pts('parts'), null, { fromZero: true, span: 'One point a week' })}</div>
<div class="tablewrap"><table class="hist">${head}${robotRows('parts', v => Math.round(v).toLocaleString('en-IE'))}
<tr class="tot"><td>All robots</td>${weeks.map(w => `<td>${w.parts.toLocaleString('en-IE')}</td>`).join('')}</tr></table></div>
<h2>Safety stops</h2>
<div class="charts">${chart('Protective, safeguard and emergency stops each week', 'stops', pts('stops'), null, { fromZero: true, span: 'One point a week' })}</div>
<div class="tablewrap"><table class="hist">${head}${robotRows('stops', v => String(v))}
<tr class="tot"><td>All robots</td>${weeks.map(w => `<td>${w.stops}</td>`).join('')}</tr></table></div>
<h2>Robots that needed someone</h2>
<p>Each robot's status at the end of each week, against its own normal.</p>
<div class="tablewrap"><table class="hist">${head}
<tr><td><span class="lvl act">Act now</span></td>${weeks.map(w => `<td>${w.act}</td>`).join('')}</tr>
<tr><td><span class="lvl watch">Watch</span></td>${weeks.map(w => `<td>${w.watch}</td>`).join('')}</tr>
<tr><td><span class="lvl learning">Learning</span></td>${weeks.map(w => `<td>${w.learning}</td>`).join('')}</tr></table></div>`;
}
// Four weeks for the owner, from the same figures as the rest of the app.
function monthData() {
  const { rows } = shellData(), live = rows.filter(x => x.a?.end), DAY = 86400;
  const end = live.length ? Math.max(...live.map(x => x.a.end)) : Date.now() / 1000, from = end - 28 * DAY;
  const causes = state.data.settings.causes || {}, eurPerPart = state.data.settings.eurPerPart ?? null, ppc = state.site.partsPerCycle || 1;
  const h = historyData();
  const weeks = (h?.weeks || []).filter(w => w.to > from + 1);
  const robots = rows.map(({ r, a }) => {
    const d = a?.end ? downtime({ hours: r.hours, events: r.events, start: from, end, causes, reasons: state.data.settings.reasons?.[r.serial] }) : null;
    const cyc = a?.now?.cycleSeconds || a?.base?.cycleSeconds || null;
    return { name: nameOf(r), level: lvlOf(a), oee: insightsOf(r)?.oee || null, lostS: d?.lostS || 0,
      lostParts: d && cyc ? d.lostS / cyc * ppc : null, findings: a?.findings || [], down: d };
  });
  const byCause = new Map();
  for (const rb of robots) for (const c of rb.down?.rows || []) {
    if (c.kind !== 'stop') continue;
    const g = byCause.get(c.label) ?? { label: c.label, noted: c.noted, stops: 0, seconds: 0 };
    g.stops += c.stops; g.seconds += c.seconds; byCause.set(c.label, g);
  }
  const alarms = state.machines.flatMap(({ m }) => (machinePeriod(m.hours, from, end + 1)?.byCode || []).map(c => ({ machine: m.machine.name, ...c })))
    .sort((a, b) => b.n - a.n).slice(0, 8);
  const fixes = rows.flatMap(({ r }) => {
    const stories = r.events.map(e => ({ ...stopStory(e), id: e.id ?? null })).sort((a, b) => a.at - b.at);
    return stories.filter(st => st.id != null && causes[st.id] && st.at >= from).map(st => ({ name: nameOf(r), at: st.at, cause: causes[st.id], ...sinceFix(stories, st) }));
  });
  const repairs = rows.flatMap(({ r }) => (state.data.repairs?.[r.serial] || []).filter(x => Date.parse(x.date) / 1000 >= from).map(x => ({ name: nameOf(r), ...x })));
  const gl = rows.flatMap(({ r }) => (insightsOf(r)?.goals || []).map(g => ({ name: nameOf(r), title: g.title, met: g.met })));
  return { site: state.data.name, from, to: end, timezone: state.site.timezone, demo: isDemo, eurPerPart, weeks, robots,
    causes: [...byCause.values()].sort((a, b) => b.seconds - a.seconds), alarms, fixes, repairs,
    goals: { met: gl.filter(g => g.met).length, total: gl.length, list: gl } };
}
// Under the greeting on a real site: how far into the four-week trial it is, and where the scorecard is.
function trialNote() {
  if (state.data.demo) return '';
  const t = trialData(); if (!t || t.days >= 28) return '';
  const left = Math.max(1, Math.ceil(28 - t.days));
  return `<p class="trialnote">Free trial: ${left} day${left === 1 ? '' : 's'} left. <a href="#/trial">See what Halberd has found so far</a></p>`;
}
// The trial is the first four weeks; the scorecard is the owner's page until a week after it, then the monthly summary.
const inTrial = () => { const t = trialData(); return !!t && t.days < 35; };
// The trial scorecard, for Home and the printable page.
function trialData() {
  const d = state.data, out = outputRobot();
  const reasonsGiven = state.robots.reduce((n, r) => n + whyHours(r).filter(h => d.settings.reasons?.[r.serial]?.[h.from] != null).length, 0);
  const lostHours = state.robots.reduce((n, r) => n + whyHours(r).length, 0);
  return trialScore({ robots: state.robots.map(r => ({ name: nameOf(r), hours: r.hours, events: r.events })), output: out?.hours || [], causes: d.settings.causes || {},
    reasonsGiven, lostHours, now: dataEnd(), partsPerCycle: ppc(), eurPerPart: eurPart() });
}
function trialPage() {
  const score = trialData();
  if (!score) return page('<p><a href="#/reports">Back to reports</a></p><h1>Trial scorecard</h1><p>No data yet. The scorecard starts with the first hourly summary.</p>', 'reports');
  page(`<p><a href="#/reports">Back to reports</a></p><h1>Trial scorecard</h1>
<p class="lead">What Halberd found since it started, what your team explained, and the last week against the first. Print it, or save it as a PDF for whoever decides on keeping Halberd.</p>
<div class="row inputs"><button id="printTrial">Print or save as PDF</button></div>
<iframe id="trialFrame" class="report" title="Trial scorecard" sandbox="allow-same-origin allow-modals"></iframe>`, 'reports');
  $('trialFrame').srcdoc = renderTrial({ site: state.data.name, timezone: state.site.timezone, demo: !!state.data.demo, eurPerPart: eurPart(), score });
  $('printTrial').onclick = () => $('trialFrame').contentWindow.print();
}
// ---- Day 1 email: the first full shift, written up for the trial contact (offer/trial-emails.md) ----------------------
// Filled from the robot's own hours by monitor/dayone.mjs; what the data can't know stays in [brackets].
const d1View = { serial: null, firstName: '', alertsTo: '', callSlot: '' };
function dayOnePage() {
  if (!state.robots.length) return page('<p><a href="#/reports">Back to reports</a></p><h1>Day 1 email</h1><p>No robot is sending data yet. The email can be written once the first full shift is in. <a href="#/connect">Connect a robot</a></p>', 'reports');
  const r = state.robots.find(x => x.serial === d1View.serial) || state.robots[0]; d1View.serial = r.serial;
  const e = dayOneEmail({ robot: { name: nameOf(r), model: r.robot?.model, serial: r.serial }, hours: r.hours, cfg: state.site, now: dataEnd() || Date.now() / 1000,
    firstName: d1View.firstName.trim(), alertsTo: d1View.alertsTo.trim(), callSlot: d1View.callSlot.trim(), link: `${location.origin}${location.pathname}#/robot/${encodeURIComponent(r.serial)}` });
  page(`<p><a href="#/reports">Back to reports</a></p><h1>Day 1 email</h1>
<p class="lead">Send it the morning after the first full shift. Health checks only start on day 3, so this email has to show the factory something it didn't know.</p>
${state.data.demo ? '<p class="small muted">Demo factory: the numbers below come from generated data.</p>' : ''}
<form id="d1Form" class="formgrid">
<label>Robot <select name="serial">${state.robots.map(x => `<option value="${esc(x.serial)}"${x.serial === r.serial ? ' selected' : ''}>${esc(nameOf(x))}</option>`).join('')}</select></label>
<label>Their first name <input name="firstName" value="${esc(d1View.firstName)}" autocomplete="off"></label>
<label>Who gets alerts <input name="alertsTo" value="${esc(d1View.alertsTo)}" placeholder="you and Seán"></label>
<label>Call slot for week 1 <input name="callSlot" value="${esc(d1View.callSlot)}" placeholder="Tuesday at 10:00"></label>
</form>
${e ? `<div class="cards c21"><div><h2>The email</h2>
<label class="small">Subject <input id="d1Subject" readonly value="${esc(e.subject)}"></label>
<textarea id="d1Text" class="mailtext" rows="26" aria-label="Email text">${esc(e.text)}</textarea>
<div class="row inputs"><button type="button" id="d1Copy">Copy the email</button> <a class="btn secondary" href="mailto:?subject=${encodeURIComponent(e.subject)}&amp;body=${encodeURIComponent(e.text)}">Open in your email</a></div>
<p class="small muted cardfoot">Fill anything still in [brackets] and read every number against the robot's page before you send it.</p></div>
<div><h2>Where the numbers come from</h2><dl class="hkv"><dt>Window</dt><dd>${esc(e.window.label)}</dd>
<dt>Planned hours</dt><dd>${e.facts.plannedHours}</dd><dt>Hours producing</dt><dd>${(Math.round(e.facts.producingHours * 10) / 10).toLocaleString('en-IE')}</dd>
<dt>Cycles</dt><dd>${e.facts.cycles.toLocaleString('en-IE')}</dd><dt>Safety stops</dt><dd>${e.facts.stops}</dd><dt>Program stops</dt><dd>${e.facts.programStops}</dd></dl>
<h3 class="minih">The surprising number</h3><p>${esc(e.surprise)}</p>
<p class="small muted cardfoot">${e.window.kind === 'hours' ? 'There is no full shift yet, so this covers the hours so far. Wait for the first full shift if you can.' : e.window.kind === 'day' ? 'No shifts are set, so this covers the first full day. <a href="#/settings">Set your shifts</a> to write it about a shift.' : 'The first full shift after Halberd started reading the robot.'} The sentence is picked by rules: a gap between staffed and unattended shifts first, then stops bunched in two hours, frequent program stops, a stretch standing still, a cycle far from target, and otherwise uptime.</p></div></div>` : '<p>No data from this robot yet.</p>'}`, 'reports');
  $('d1Form').oninput = $('d1Form').onchange = ev => { const f = new FormData($('d1Form')); const sel = ev.target.name === 'serial';
    Object.assign(d1View, { serial: f.get('serial'), firstName: f.get('firstName'), alertsTo: f.get('alertsTo'), callSlot: f.get('callSlot') });
    if (sel || ev.type === 'change') { const at = ev.target.name; dayOnePage(); const el = document.querySelector(`#d1Form [name="${at}"]`); if (el && !sel) el.focus(); } };
  $('d1Copy') && ($('d1Copy').onclick = () => navigator.clipboard.writeText(`Subject: ${e.subject}\n\n${e.text}`).then(() => say('Email copied.'), () => say('This browser would not copy. Select the text and copy it.', true)));
}
function monthPage() {
  page(`<p><a href="#/reports">Back to reports</a></p><h1>Monthly summary</h1>
<p class="lead">One page for the owner: four weeks of output, how each robot used its time, what the lost time cost, what went wrong and what was put right. Print it, or save it as a PDF to send.</p>
<div class="row inputs"><button id="printMonth">Print or save as PDF</button></div>
<iframe id="monthFrame" class="report" title="Monthly summary" sandbox="allow-same-origin allow-modals"></iframe>`, 'reports');
  $('monthFrame').srcdoc = renderMonthly(monthData());
  $('printMonth').onclick = () => $('monthFrame').contentWindow.print();
}
// This week's goals, one for each check that isn't OK, at the top of the Weeks page.
function weeksGoals() {
  return `<h2>Goals this week</h2>${journalHtml(state.robots.map(r => ({ name: nameOf(r), href: `#/robot/${encodeURIComponent(r.serial)}`, goals: insightsOf(r)?.goals || [] })))}`;
}
// ---- Shop-floor TV: every robot and machine on one screen, large enough to read across the floor ------------------------
// A real site reloads its data every 5 minutes; the clock ticks every 30 seconds. The screen is kept awake
// where the browser allows it.
const tvState = { timer: null, clock: null, lock: null };
function tvStop() { clearInterval(tvState.timer); clearInterval(tvState.clock); tvState.timer = tvState.clock = null;
  tvState.lock?.release?.().catch(() => {}); tvState.lock = null; }
function tvTile(r) {
  const a = analysis(r), l = lvlOf(a), tz = state.site.timezone, last = r.hours.at(-1), s = last?.summary;
  const today = localHour(Date.now() / 1000, tz).date, todays = r.hours.filter(h => localHour(Date.parse(h.periodFrom) / 1000, tz).date === today);
  const cyclesToday = todays.reduce((n, h) => n + (h.summary?.cycles?.length || 0), 0), ppc = state.site.partsPerCycle || 1;
  const stopsToday = todays.reduce((n, h) => n + (h.summary?.stops?.length || 0), 0);
  const ct = s?.cycles?.length ? s.cycles.reduce((t, c) => t + c[1], 0) / s.cycles.length : null, target = state.site.target;
  const age = last ? Date.now() - Date.parse(last.periodTo || last.periodFrom) : Infinity, quiet = age > 2 * 3600e3 && !state.data.demo;
  const flags = a?.now ? a.findings.filter(f => f.level === l && l !== 'ok') : [];
  return `<article class="tvtile ${l}" aria-label="${esc(nameOf(r))}, ${LEVEL_OF[l]}">
<header><h2>${esc(nameOf(r))}</h2><p class="tvlvl lvl ${l}">${mark(l)} ${LEVEL_OF[l]}</p></header>
<dl class="tvnums">
<div><dt>Producing, last hour</dt><dd>${s ? pc(s.productiveShare) : 'n/a'}</dd></div>
<div><dt>Parts today</dt><dd>${(cyclesToday * ppc).toLocaleString('en-IE')}</dd></div>
<div><dt>Cycle time</dt><dd>${ct != null ? `${ct.toFixed(1)} s` : 'n/a'}${ct != null && target ? `<small>target ${target} s</small>` : ''}</dd></div>
<div><dt>Stops today</dt><dd>${stopsToday}</dd></div>
</dl>
<p class="tvnote">${quiet ? '<b>No data for 2 hours: check the monitor PC is on.</b>' : flags.length ? esc(flags.map(f => f.check).join(', ')) : l === 'learning' ? 'Learning its normal' : 'Every check within its normal'}</p>
</article>`;
}
function tvRender() {
  const d = state.data, mrows = machineRows();
  const latest = Math.max(0, ...state.robots.map(r => Date.parse(r.hours.at(-1)?.periodTo || r.hours.at(-1)?.periodFrom) || 0));
  const all = [...state.robots.map(r => lvlOf(analysis(r))), ...mrows.map(x => x.a ? machineLevel(x.a) : 'learning')];
  const counts = ORDER.map(l => [l, all.filter(x => x === l).length]).filter(([, n]) => n);
  const clock = () => new Date().toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit', timeZone: state.site.timezone });
  page(`<div class="tvbar"><h1>${esc(d.name)}</h1><p class="tvcount">${counts.map(([l, n]) => `<span class="lvl ${l}">${mark(l)} ${n} ${LEVEL_OF[l]}</span>`).join('')}</p>
<p class="tvclock"><time id="tvClock">${clock()}</time><span>${latest ? `Data to ${esc(when(latest))}` : 'No data yet'}</span></p></div>
<div class="tvgrid">${state.robots.map(tvTile).join('')}
${mrows.map(x => { const l = x.a ? machineLevel(x.a) : 'learning'; return `<article class="tvtile mach ${l}" aria-label="${esc(x.m.machine.name)}, ${LEVEL_OF[l]}"><header><h2>${esc(x.m.machine.name)}</h2><p class="tvlvl lvl ${l}">${mark(l)} ${LEVEL_OF[l]}</p></header><p class="tvnote">${esc((t => t.charAt(0).toUpperCase() + t.slice(1))(x.a ? machineNote(x.a) : 'Learning its normal'))}</p></article>`; }).join('')}</div>
<p class="tvfoot"><span>${d.demo ? 'Demo factory, generated data.' : 'Updates every 5 minutes.'}</span>
<span><button type="button" class="secondary small" id="tvFull">Full screen</button> <a href="#/overview">Leave the TV board</a></span></p>`, 'tv', 'tv');
  $('tvFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => say('This browser would not go full screen. Press F11.', true));
  clearInterval(tvState.clock); tvState.clock = setInterval(() => { const c = $('tvClock'); if (c) c.textContent = clock(); else tvStop(); }, 30e3);
}
async function tvPage() {
  tvRender();
  if (!tvState.lock && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { tvState.lock = l; }).catch(() => {});
  clearInterval(tvState.timer);
  if (!state.data.demo) tvState.timer = setInterval(async () => {
    if (!location.hash.startsWith('#/tv')) return tvStop();
    try { const site = state.sites.find(x => x.id === state.data.id); if (site) { useData(await loadSite(site)); tvRender(); } } catch { /* keep the last board; try again next time */ }
  }, 5 * 60e3);
}

// ---- Why the program stopped: one tap a lost hour, at the cell ---------------------------------------------------------
// The monitor sees that the program stopped, not why. Each hour that lost 10 minutes or more for other reasons than a
// safety stop gets a row of reasons; one tap saves it and the downtime chart splits the lost time by reason.
state.whyAll = false;
function whyHours(r) {
  const a = analysis(r); if (!a?.end) return [];
  return lostHours({ hours: r.hours, events: r.events, start: a.end - 7 * 86400, end: a.end + 1, minMinutes: 10 });
}
function whyPage(serial) {
  const list = serial ? state.robots.filter(r => r.serial === serial) : state.robots, tz = state.site.timezone;
  const span = f => `${new Date(f * 1000).toLocaleString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' })}, ${new Date(f * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' })} to ${new Date((f + 3600) * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' })}`;
  let open = 0;
  const parts = list.map(r => {
    const given = state.data.settings.reasons?.[r.serial] || {}, all = whyHours(r), todo = all.filter(h => given[h.from] == null);
    open += todo.length;
    const rows = (state.whyAll ? all : todo).slice(0, 30);
    return `<section class="whyrobot"><h2>${esc(nameOf(r))}</h2>
<p class="small muted">${!all.length ? 'No hour this week lost 10 minutes or more.' : todo.length ? `${todo.length} of ${all.length} hours that lost time still need a reason.` : `All ${all.length} hours that lost time have a reason.`}</p>
${rows.length ? `<ul class="whylist">${rows.map(h => { const g = given[h.from];
  return `<li><div class="whyt"><b>${esc(span(h.from))}</b><span>${Math.round(h.lostS / 60)} min not running</span></div>
<div class="whybtns" role="group" aria-label="Why ${esc(nameOf(r))} wasn't running, ${esc(span(h.from))}">${REASONS.map((x, k) =>
  `<button type="button" class="secondary" data-s="${esc(r.serial)}" data-h="${h.from}" data-k="${k}" aria-pressed="${g === k}">${x}</button>`).join('')}</div></li>`; }).join('')}</ul>` : ''}</section>`; }).join('');
  page(`<h1>Why the program stopped</h1>
<p class="lead">The monitor sees when a robot's program stops, not why. Tap a reason for each hour that lost 10 minutes or more. The Line page then shows where the time went.</p>
<p class="small">Keep this page open on a phone or tablet at the cell${state.robots.length > 1 ? `, one robot at a time: ${state.robots.map(r => `<a href="#/why/${encodeURIComponent(r.serial)}">${esc(nameOf(r))}</a>`).join(', ')}` : ''}.${serial ? ' <a href="#/why">All robots</a>.' : ''}</p>
<label class="check"><input type="checkbox" id="whyAll"${state.whyAll ? ' checked' : ''}> Show hours already given a reason</label>
${!open && !state.whyAll ? '<p class="result">Nothing left to give a reason for this week.</p>' : ''}
${parts}`, 'line', '', '.whylist');
  $('whyAll').onchange = e => { state.whyAll = e.target.checked; whyPage(serial); };
  document.querySelectorAll('.whybtns button').forEach(b => b.onclick = () => busy(b, async () => {
    const r = state.robots.find(x => x.serial === b.dataset.s), k = +b.dataset.k, cur = state.data.settings.reasons?.[r.serial]?.[b.dataset.h];
    await saveReason(state.data, r.serial, +b.dataset.h, cur === k ? null : k);
    const a = analysis(r); if (a) a.insights = null;
    say(cur === k ? 'Reason cleared.' : `Saved: ${REASONS[k]}.`);
    whyPage(serial);
  }));
}
// The week by shift for every robot, for the Line page: when each one produced and where it stopped.
function lineTimeline() {
  const { rows } = shellData();
  const t = weekTimeline(rows.filter(x => x.a?.now).map(({ r, a }) => ({ name: nameOf(r), instances: a.production.instances,
    stops: a.stops.map(st => ({ ...st, href: st.id == null ? null : replayHref(st) })) })), state.site);
  return t ? `<h2>The week by shift</h2><p class="small muted">Darker is more time producing. Triangles are stops: select one to watch it in 3D.</p>${t}` : '';
}
function linePage(_, __, mode = 'line') {
  const s = state.data.settings, isPlan = mode === 'plan', tab = isPlan ? 'plan' : 'line';
  if (state.robots.length < 2) return page(`<h1>${isPlan ? 'Plan' : 'Line'}</h1><p>The ${isPlan ? 'planning tools need' : 'line view needs'} two or more robots on this site, in the order parts pass through them. <a href="?demo=1#/${tab}">See it on the demo factory</a>.</p>`, tab);
  const since = Date.now() / 1000 - 14 * 86400;
  const stations = state.robots.map(r => stationProfile(nameOf(r), r.hours, { from: since }));
  const opts = () => ({ hoursPerWeek: +$('lHours').value || 40, eurPerPart: $('lEur').value === '' ? null : +$('lEur').value });
  page(`<h1>${isPlan ? 'Plan' : 'Line'}</h1>
<p class="lead">${isPlan ? 'Try a change before making it, or a new robot before buying it. The same simulation of the line as the Line page, from each robot\'s real cycle times and stops over the last two weeks.' : 'The robots in the order parts pass through them, simulated from their real cycle times and stops over the last two weeks. Change the order in <a href="#/settings">Settings</a>.'}</p>
<div class="row inputs"><label>Hours the line runs a week <input id="lHours" type="number" min="1" max="168" value="${s.hoursPerWeek || 40}"></label>
<label>Value of a part, € <input id="lEur" type="number" min="0" step="0.1" value="${s.eurPerPart ?? ''}"></label></div>
${isPlan ? '' : `<div id="lineToday"></div>
<h2>The line, by measure</h2>
<p>The plan coloured by one measure at a time. Select a cell to open it on the Robots page.</p>
<div id="floorPlan"></div>
${lineTimeline()}
${lineInsights()}`}
${isPlan ? `<h2>What if</h2>
<p>Try a change before making it. The same simulation, run with and without it.</p>
<form id="whatIf" class="row inputs">
  <label>Change <select name="kind" id="wiKind"><option value="parallel">Add a second robot at</option><option value="speed">Speed up</option><option value="hours">Run more hours a week</option><option value="fix">Fix the repeated stops at</option><option value="remove">See the most a change can add at</option></select></label>
  <label id="wiStation">Station <select name="station">${stations.map(x => `<option>${esc(x.name)}</option>`).join('')}</select></label>
  <label id="wiBy" hidden><span id="wiUnit">By, %</span> <input name="value" type="number" step="1" min="1" value="10"></label>
  <button>Try it</button>
</form>
<div id="whatIfOut"></div>
<h2>Plan a new cell</h2>
<p>Try a Universal Robots arm on this line before buying it: reach, payload, cycle time from the maker's data, and what it does to the line's output. Positions are in mm from the robot's base. Add the machine's own time for each part, if the robot waits for one.</p>
<form id="plan" class="planform">
  <div class="row inputs"><label>Robot <select name="model">${Object.keys(UR_MODELS).map(m => `<option${m === 'UR10e' ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
  <label>Payload with gripper, kg <input name="payload" type="number" min="0" step="0.1" value="6"></label>
  <label>Machine time a part, s <input name="machine" type="number" min="0" step="1" value="50"></label>
  <label>It replaces <select name="replace">${stations.map(x => `<option>${esc(x.name)}</option>`).join('')}</select></label></div>
  <label>Points it visits, one a line: name, x, y, z <textarea name="points" rows="4">pick, 650, 200, 100
machine door, 350, -600, 400
place, -400, 550, 80</textarea></label>
  <div><button>Plan it</button></div>
</form>
<div id="planOut"></div>
<p class="muted">Joint speeds and reach are from Universal Robots' data sheets as Halberd last read them: check against the current sheet before ordering. A prediction is only trusted to within 10%.</p>` : ''}`, tab);
  const today = () => {
    const o = opts(), sim = simulate(stations, { hours: o.hoursPerWeek });
    const b = bottleneck(stations, { eurPerPart: o.eurPerPart, partsPerWeek: sim.parts });
    $('lineToday').innerHTML = `<h2>This week, simulated</h2>
<div class="figrow">${figure('tipLineParts', 'Parts in a week', sim.parts.toLocaleString('en-IE'), `<b class="tiph">How this was worked out</b><p>Each robot's real cycle times and stops from the last two weeks, run as one line for ${o.hoursPerWeek} hours. Parts wait between stations when the next one is busy.</p>`)}
${b ? figure('tipLineHeld', 'Held up by', esc(b.station), `<b class="tiph">Why this station</b><dl class="tipkv"><dt>${esc(b.station)} producing</dt><dd>${pc(b.busyShare)}</dd><dt>${esc(b.next)} producing</dt><dd>${pc(b.nextBusyShare)}</dd></dl><p class="muted">The busiest station sets the pace for the rest.</p>`) : ''}
${b ? figure('tipLineMore', 'Bringing it level', `+${Math.round(b.extraPartsPerWeek)} a week`, `<b class="tiph">What leveling it would add</b><p>Parts a week if ${esc(b.station)} kept up with ${esc(b.next)}.</p>${b.eurPerWeek != null ? `<dl class="tipkv"><dt>Worth a week</dt><dd>${eur(b.eurPerWeek)}</dd></dl>` : '<p class="muted">Add the value of a part above to see it in euro.</p>'}`) : ''}</div>
<div class="tablewrap"><table><tr><th>Station</th><th>Median cycle</th><th>Stops a week</th><th>Time in the simulated week</th></tr>
${stations.map((st, k) => { const x = sim.stations[k]; return `<tr><td>${esc(st.name)}${b?.station === st.name ? ` <span class="lvl act">${mark('act')} Bottleneck</span>` : ''}</td><td class="num">${st.cycleSeconds?.toFixed(1) ?? 'n/a'} s</td><td class="num">${(st.stopsPerHour * o.hoursPerWeek).toFixed(1)}</td>
<td><div class="bar" role="img" aria-label="Busy ${pc(x.busy)}, waiting for parts ${pc(x.starved)}, blocked ${pc(x.blocked)}"><span class="busy" style="width:${x.busy * 100}%"></span><span class="starved" style="width:${x.starved * 100}%"></span><span class="blocked" style="width:${x.blocked * 100}%"></span></div>
<span class="small muted">Busy ${pc(x.busy)}, waiting for parts ${pc(x.starved)}, blocked by the next ${pc(x.blocked)}</span></td></tr>`; }).join('')}
</table></div>`;
  };
  if (!isPlan) { $('lHours').oninput = $('lEur').oninput = today;
  today();
  const { rows, sim, bn } = shellData(), p = planHtml(rows, { bn, sim, s, href: r => `#/robots/${encodeURIComponent(r.serial)}` }); $('floorPlan').innerHTML = p.html; p.wire(); return; }
  // The form asks only for what the chosen change needs: a percentage to speed up, hours to add, a station to change.
  const wiShape = () => { const k = $('wiKind').value;
    $('wiBy').hidden = !['speed', 'hours'].includes(k); $('wiStation').hidden = k === 'hours';
    $('wiUnit').textContent = k === 'hours' ? 'More hours a week' : 'Faster by, %'; };
  $('wiKind').onchange = wiShape; wiShape();
  $('whatIf').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target), v = +f.get('value') || 0, st = f.get('station');
    if (f.get('kind') === 'fix') return fixWhatIf(st);
    const change = { parallel: { station: st, parallel: 2 }, speed: { station: st, speed: 1 + v / 100 }, hours: { hoursPerWeek: opts().hoursPerWeek + v }, remove: { remove: st } }[f.get('kind')];
    const w = whatIf(stations, change, opts());
    const words = { parallel: `A second robot at ${st}`, speed: `${st} ${v}% faster`, hours: `${v} more hours a week`, remove: `If ${st} never held the line up` }[f.get('kind')];
    // Simulating the line without a station is the same as that station taking no time and never stopping: a ceiling
    // on what any change there can add, not a line that makes finished parts without it.
    const cap = f.get('kind') === 'remove' ? ' That is the most any change at this station can add; a real one adds less.' : '';
    $('whatIfOut').innerHTML = `<p class="result"><b>${esc(words)}:</b> ${f.get('kind') === 'remove' ? 'up to ' : ''}${w.extraPartsPerWeek >= 0 ? '+' : ''}${w.extraPartsPerWeek.toLocaleString('en-IE')} parts a week (${w.change == null ? 'n/a' : `${w.change >= 0 ? '+' : ''}${Math.round(w.change * 100)}%`})${w.eurPerWeek != null ? `, ${eur(w.eurPerWeek)} a week` : ''}.${cap}</p>`; };
  // Fixing a repeated stop cause gives back only the time those stops actually lost, measured from each stop to the
  // robot producing again (a minute is counted for a stop that took longer to restart). The same simulation runs with it.
  const fixWhatIf = st => {
    const k = stations.findIndex(x => x.name === st), r = state.robots[k], station = stations[k];
    const rs = repeatedStops(r.events.filter(e => e.at >= since).map(stopStory));
    if (!rs) { $('whatIfOut').innerHTML = `<p class="result">${esc(st)} has no stop cause that repeated in the last two weeks, so there is no fix to try here.</p>`; return; }
    const lost = rs.stops.reduce((t, x) => t + (x.seconds ?? 60), 0), long = rs.stops.some(x => x.seconds == null);
    const w = whatIf(stations, { station: st, lessDownS: station.producingHours ? lost / station.producingHours : 0 }, opts());
    const mins = lost < 90 ? `${Math.round(lost)} seconds` : `${Math.round(lost / 60)} minutes`;
    const small = w.change != null && Math.abs(w.change) < 0.005;
    $('whatIfOut').innerHTML = `<p class="result"><b>Fixing ${esc(rs.cause)} at ${esc(st)}:</b> ${w.extraPartsPerWeek >= 0 ? '+' : ''}${w.extraPartsPerWeek.toLocaleString('en-IE')} parts a week (${w.change == null ? 'n/a' : `${w.change >= 0 ? '+' : ''}${(w.change * 100).toFixed(1)}%`})${w.eurPerWeek != null ? `, ${eur(w.eurPerWeek)} a week` : ''}.</p>
<p class="muted">${rs.stops.length} stops with that cause in the last two weeks lost about ${mins} in all${long ? ', counting a minute for each one that took longer to restart' : ''}.${small ? ` They cost the line little time: the reason to fix them is what causes them${/current/.test(rs.cause) ? ', a collision or a jam,' : ''} not output.` : ''}</p>`;
  };
  $('plan').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
    try {
      const points = String(f.get('points')).split('\n').map(l => l.split(',').map(x => x.trim())).filter(p => p[0]).map(([name, x, y, z], i) => {
        if ([x, y].some(v => v === undefined || Number.isNaN(+v))) throw new Error(`Point ${i + 1}: write it as name, x, y, z in mm`); return { name, x: +x, y: +y, z: +z || 0 }; });
      if (points.length < 2) throw new Error('Give at least two points');
      const p = planCell(f.get('model'), points, { payloadKg: +f.get('payload') || 0 });
      const machine = +f.get('machine') || 0, arm = p.cycleSeconds;   // the machine's own time adds to the arm's moves
      p.cycleSeconds += machine; p.range = p.range.map(x => x + machine);
      const t = tryBeforeYouBuy(stations, p, { replace: f.get('replace'), ...opts() });
      $('planOut').innerHTML = `<p class="result"><b>${esc(p.model)}:</b> cycle about ${p.cycleSeconds.toFixed(1)} s (${p.range[0].toFixed(1)} to ${p.range[1].toFixed(1)} s), of which the arm's moves take ${arm.toFixed(1)} s.
${p.payloadOk ? 'Payload is within its limit.' : '<span class="lvl act">Payload is over its limit.</span>'}
${p.unreachable.length ? `<span class="lvl act">Out of comfortable reach (${p.reachMm} mm): ${esc(p.unreachable.join(', '))}.</span>` : `Every point is within reach (${p.reachMm} mm).`}
In place of ${esc(f.get('replace'))}, the line would make ${t.change == null ? 'n/a' : `${t.change >= 0 ? '+' : ''}${Math.round(t.change * 100)}%`} parts${t.eurPerWeek != null ? `, ${eur(t.eurPerWeek)} a week` : ''}.</p>`;
    } catch (err) { $('planOut').innerHTML = `<p class="msg bad">${esc(err.message)}</p>`; } };
}

// ---- Parts and quality -----------------------------------------------------------------------------------------------
let partsResult = null;
function partsPage() {
  const d = state.data, blob = t => URL.createObjectURL(new Blob([t], { type: 'text/csv' }));
  page(`<h1>Parts and quality</h1>
<p class="lead">Which robot made each part and how it was behaving then, and whether rejects go with a robot signal. From the CSV files your MES, PLC or inspection already export.</p>
<div class="tablewrap"><table><tr><th>File</th><th>Columns</th></tr>
<tr><td>Parts log</td><td><code>part_id, cell, start, end</code>, times like 2027-01-12T10:31:05Z</td></tr>
<tr><td>Inspection results (optional)</td><td><code>part_id, result, reason</code>, result pass or fail</td></tr></table></div>
<form id="partsForm" class="panel wide">
  <label>Robot that made the parts <select name="robot">${state.robots.map(r => `<option value="${esc(r.serial)}"${d.demo && r.serial === '20225300417' ? ' selected' : ''}>${esc(nameOf(r))}</option>`).join('')}</select></label>
  <label>Parts log <input name="parts" type="file" accept=".csv,text/csv"></label>
  <label>Inspection results <input name="quality" type="file" accept=".csv,text/csv"></label>
  <div class="row"><button>Trace the parts</button>${d.partsCsv ? `<button type="button" id="useDemo" class="secondary">Use the demo files</button>
` : ''}</div>
  ${d.partsCsv ? `<p class="small">Download the demo files to see their columns: <a href="${blob(d.partsCsv)}" download="demo-parts.csv">parts log</a>, <a href="${blob(d.qualityCsv)}" download="demo-inspection.csv">inspection results</a>.</p>` : ''}
  <p class="muted small">The files are read in your browser. They aren't uploaded.</p>
</form>
<div id="partsOut"></div>`, 'parts');
  const run = (partsText, qualityText, serial) => {
    const r = state.robots.find(x => x.serial === serial);
    const recs = traceParts(parseCsv(partsText), r.hours);
    const q = qualityText ? qualityLink(recs, parseCsv(qualityText)) : null;
    partsResult = { recs, q };
    state.quality.set(serial, { recs, rows: qualityText ? parseCsv(qualityText) : null }); state.analyses.clear(); state.shell = null; state.history = null;
    const risk = partsAtRisk(recs);
    $('partsOut').innerHTML = `<h2>Traced</h2><p><b>${recs.length.toLocaleString('en-IE')} parts</b> matched to ${esc(nameOf(r))}'s cycles.</p>
<h3>Made while a check was at Act now</h3>
${risk.length ? risk.map(x => `<p><span class="lvl act">${esc(x.check)}:</span> ${x.parts.length} parts. These are the ones to check in a recall, not the whole batch.</p>`).join('') : '<p>None. Every part was made with all checks below Act now.</p>'}
${q ? `<h2>Quality</h2><p>${q.fails} rejects out of ${q.parts.toLocaleString('en-IE')} inspected parts (${q.rate == null ? 'n/a' : (q.rate * 100).toFixed(1) + '%'}).</p>
${q.flagged.length ? q.flagged.map(f => `<p class="result"><b>${esc(f.text)}.</b></p>`).join('') : '<p>No robot signal goes with the rejects.</p>'}
<p class="muted">A signal that goes with rejects isn't proof it causes them. Check it on the cell before changing anything.</p>
${q.reasons.length ? `<div class="tablewrap"><table><tr><th>Reject reason</th><th>Parts</th></tr>${q.reasons.map(([x, n]) => `<tr><td>${esc(x)}</td><td class="num">${n}</td></tr>`).join('')}</table></div>` : ''}` : ''}
<h2>Find a part</h2>
<form id="findPart" class="row inputs"><label>Part ID <input name="id" list="partIds" placeholder="${esc(recs[0]?.part || '')}"></label><button>Find</button></form>
<datalist id="partIds">${recs.slice(0, 200).map(x => `<option value="${esc(x.part)}">`).join('')}</datalist>
<div id="partOut"></div>
<p class="row"><button id="fullParts" class="secondary">Show every part</button></p><div id="fullOut"></div>`;
    $('findPart').onsubmit = e => { e.preventDefault(); const id = new FormData(e.target).get('id').trim(), x = recs.find(p => p.part === id);
      $('partOut').innerHTML = !x ? `<p class="msg bad">No part ${esc(id)} in the log.</p>` : `<div class="tablewrap"><table>
<tr><td>Made</td><td>${esc(when(x.start * 1000))}, ${Math.round(x.end - x.start)} s, on ${esc(x.cell)}</td></tr>
<tr><td>Robot</td><td>${esc(x.robot)}: ${x.cycles} cycle${x.cycles === 1 ? '' : 's'}, median ${x.cycleSeconds?.toFixed(1) ?? 'n/a'} s</td></tr>
<tr><td>Hottest joint that hour</td><td>${x.maxTemperature?.toFixed(1) ?? 'n/a'} °C</td></tr>
<tr><td>Joint currents</td><td>${x.current.map((v, k) => `${JOINTS[k]} ${v?.toFixed(2) ?? 'n/a'} A`).join(', ')}</td></tr>
<tr><td>Findings then</td><td>${x.findings.length ? x.findings.map(f => `<span class="lvl ${f.level}">${esc(f.check)} (${LEVEL[f.level]})</span>`).join(', ') : 'None'}</td></tr></table></div>`; };
    $('fullParts').onclick = () => { $('fullOut').innerHTML = '<iframe id="partsFrame" class="report" title="Every part" sandbox="allow-same-origin"></iframe>'; $('partsFrame').srcdoc = renderParts(recs, q); };
  };
  $('partsForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
    busy(e.submitter, async () => { const p = f.get('parts'), q = f.get('quality');
      if (!p?.size) throw new Error('Choose the parts log first.');
      run(await p.text(), q?.size ? await q.text() : null, f.get('robot')); }); };
  if (d.partsCsv) $('useDemo').onclick = e => busy(e.target, async () => { run(d.partsCsv, d.qualityCsv, $('partsForm').robot.value); });
}

// ---- Reports -------------------------------------------------------------------------------------------------------
// Which robot a report is for. A site's reports name their robot in the title ("…, serial 20235300101"); one
// without a serial can only be placed when the site has a single robot.
function reportRobot(x) {
  if (x.serial) return x.serial;
  if (state.data.demo) return x.id.split('|')[1];
  const m = x.title.match(/serial ([A-Za-z0-9-]+)/);
  return m ? m[1] : state.robots.length === 1 ? state.robots[0].serial : null;
}

// A list page: search, filters, newest first by default, pages of 10 (pagination always shows)
const reportsView = { q: '', week: '', robot: '', asc: false, page: 1 };
function reportsPage() {
  const all = state.data.reports, v = reportsView, PER = 10;
  const weeks = [...new Set(all.map(r => r.week_ending))].sort().reverse();
  page(`<h1>Reports</h1>
<p class="lead">One report a robot a week: findings against its normal, production by shift, wear, energy and stops. ${state.data.demo ? 'In the demo they are made in your browser from the simulated data.' : 'Share one with your integrator through a private link that expires.'}</p>
<div class="printset"><a class="printcard" href="#/handover"><b>Shift handover sheet</b><span>One page for the next shift: what needs looking at and the stops.</span></a>
${inTrial() ? '<a class="printcard" href="#/dayone"><b>Day 1 email</b><span>The first full shift written up for your trial contact, with the most surprising number picked out.</span></a>' : ''}
${inTrial() ? '<a class="printcard" href="#/trial"><b>Trial scorecard</b><span>For whoever decides on keeping Halberd: what it found since it started, and the last week against the first.</span></a>'
  : '<a class="printcard" href="#/month"><b>Monthly summary</b><span>One page for the owner: four weeks of output and what the lost time cost.</span></a>'}
<a class="printcard" href="#" id="svcAll"><b>Service dates</b><span>A calendar file with when each robot's next service falls due, by hours switched on.</span></a>
<a class="printcard" href="#/shifts"><b>Shift sign-offs</b><span>The team's count of good parts and scrap for each shift, against the robot's count, as CSV.</span></a>
<a class="printcard" href="#/scorecard"><b>Scorecard</b><span>Output, uptime, OEE, downtime cost and utilisation for the factory and each robot, with how each is worked out.</span></a>
<a class="printcard" href="#/explore"><b>Explore</b><span>Any measure for any robots by hour, day, shift or week, with how it is worked out. Save views and download as CSV.</span></a>
<a class="printcard" href="#" id="hoursCsv"><b>Every hour as CSV</b><span>Each robot's hours: time switched on, producing, cycles, stops, energy and program. For Excel or a BI tool.</span></a></div>
<div class="listbar">
  <label class="search"><span>Search</span><input id="repQ" type="search" placeholder="Robot or report name" value="${esc(v.q)}" aria-keyshortcuts="/"></label>
  ${state.robots.length > 1 ? `<label class="filter"><span>Robot</span><select id="repRobot"><option value="">All robots</option>${state.robots.map(r => `<option value="${esc(r.serial)}"${r.serial === v.robot ? ' selected' : ''}>${esc(nameOf(r))}</option>`).join('')}</select></label>` : ''}
  <label class="filter"><span>Week to</span><select id="repWeek"><option value="">All weeks</option>${weeks.map(w => `<option${w === v.week ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select></label>
</div>
<div id="repChips" class="chips"></div>
<div class="listframe"><div id="repTable"></div><nav class="pager" aria-label="Report pages"><button type="button" id="repPrev" class="secondary">Previous</button><span id="repPage" aria-live="polite"></span><button type="button" id="repNext" class="secondary">Next</button></nav></div>
${weeksHtml()}`, 'reports');
  $('svcAll').onclick = e => { e.preventDefault(); downloadService(state.robots); };
  $('hoursCsv').onclick = e => { e.preventDefault(); downloadHours(); };
  const draw = () => {
    const q = v.q.trim().toLowerCase();
    const robotName = x => { const s = reportRobot(x), rb = s && state.robots.find(r => r.serial === s); return rb ? nameOf(rb) : 'Not known'; };
    const rows = all.filter(r => (!v.week || r.week_ending === v.week) && (!v.robot || reportRobot(r) === v.robot)
      && (!q || r.title.toLowerCase().includes(q) || robotName(r).toLowerCase().includes(q)))
      .sort((a, b) => (a.week_ending < b.week_ending ? -1 : a.week_ending > b.week_ending ? 1 : a.title.localeCompare(b.title)) * (v.asc ? 1 : -1));
    const pages = Math.max(1, Math.ceil(rows.length / PER)); v.page = Math.min(v.page, pages);
    const shown = rows.slice((v.page - 1) * PER, v.page * PER);
    const rb = v.robot && state.robots.find(r => r.serial === v.robot);
    $('repChips').innerHTML = (v.week ? `<button type="button" class="chip" id="repClear">Week to ${esc(v.week)} <span aria-hidden="true">×</span><span class="vh">Remove filter</span></button>` : '')
      + (rb ? `<button type="button" class="chip" id="repClearRobot">${esc(nameOf(rb))} <span aria-hidden="true">×</span><span class="vh">Remove filter</span></button>` : '');
    if ($('repClear')) $('repClear').onclick = () => { v.week = ''; $('repWeek').value = ''; v.page = 1; draw(); };
    if ($('repClearRobot')) $('repClearRobot').onclick = () => { v.robot = ''; $('repRobot').value = ''; v.page = 1; draw(); };
    const sortBtn = `<button type="button" class="sortBtn" id="repSort" aria-label="Week to, sorted ${v.asc ? 'oldest' : 'newest'} first. Change order">Week to <span aria-hidden="true">${v.asc ? '↑' : '↓'}</span></button>`;
    $('repTable').innerHTML = `<div class="tablewrap"><table><thead><tr><th aria-sort="${v.asc ? 'ascending' : 'descending'}">${sortBtn}</th><th>Robot</th></tr></thead><tbody>${
      shown.length ? shown.map(r => `<tr><td class="num">${esc(r.week_ending)}${r.soFar ? ', so far' : ''}</td><td><a class="rowlink" href="#/report/${encodeURIComponent(r.id)}">${esc(robotName(r))}</a></td></tr>`).join('')
      : `<tr><td colspan="2" class="emptyrow">${all.length ? 'No reports match. <button type="button" class="linkBtn" id="repReset">Clear search and filter</button>'
        : 'The first weekly report arrives after the robot\'s first full week. Until then, each robot\'s page shows this week as it happens. <a href="#/robots">See this week</a>'}</td></tr>`}</tbody></table></div>`;
    $('repSort').onclick = () => { v.asc = !v.asc; draw(); $('repSort').focus(); };
    if ($('repReset')) $('repReset').onclick = () => { v.q = ''; v.week = ''; v.robot = ''; v.page = 1; $('repQ').value = ''; $('repWeek').value = ''; if ($('repRobot')) $('repRobot').value = ''; draw(); };
    $('repPage').textContent = `Page ${v.page} of ${pages}, ${rows.length} report${rows.length === 1 ? '' : 's'}`;
    $('repPrev').disabled = v.page <= 1; $('repNext').disabled = v.page >= pages;
  };
  $('repQ').oninput = e => { v.q = e.target.value; v.page = 1; draw(); };
  $('repWeek').onchange = e => { v.week = e.target.value; v.page = 1; draw(); };
  if ($('repRobot')) $('repRobot').onchange = e => { v.robot = e.target.value; v.page = 1; draw(); };
  $('repPrev').onclick = () => { v.page--; draw(); };
  $('repNext').onclick = () => { v.page++; draw(); };
  draw();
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

let reportId = null;
async function reportPage(id) {
  const r = state.data.reports.find(x => String(x.id) === id);
  if (!r) return page('<p>That report isn\'t available. <a href="#/reports">All reports</a></p>', 'reports');
  reportId = r.id;
  page(`<p><a href="#/reports">All reports</a></p><h1>${esc(r.title)}</h1><p class="muted">${r.soFar ? `The 7 days to ${esc(r.week_ending)}, the same week the robot pages show. It changes as data arrives; the full weekly report follows when the week ends.` : `Week to ${esc(r.week_ending)}`}</p>
${state.data.demo || r.soFar ? `<p class="muted">${r.soFar ? 'Sharing works on finished weekly reports: a private link to one report, for the integrator who services the robot.' : 'Sharing works on your own site: a private link to this report only, for the integrator who services the robot.'}</p>` : `<h2>Share with your integrator</h2>
<p>A private link to this report only, so whoever services the robot arrives knowing what's wrong. It stops working after the days you choose.</p>
<div class="row"><label>Link lasts <select id="shareDays"><option value="7">7 days</option><option value="30" selected>30 days</option><option value="90">90 days</option></select></label>
<button id="shareBtn">Make a link</button><button id="unshareBtn" class="secondary">End every link to this report</button></div>
<p id="shareOut" class="share" hidden></p>`}
<p class="row"><button id="printReport" class="secondary">Print or save as PDF</button></p>
<iframe id="reportFrame" class="report" title="Report" sandbox="allow-same-origin allow-modals"></iframe>`, 'reports');
  $('reportFrame').srcdoc = '<p style="font-family:sans-serif;padding:16px">Loading the report…</p>';
  await yieldPaint();
  const html = await reportHtml(state.data, r.id), frame = $('reportFrame');
  if (!frame || reportId !== r.id) return;           // moved to another page while the report was being made
  frame.srcdoc = html;
  $('printReport').onclick = () => $('reportFrame').contentWindow.print();
  if (state.data.demo || r.soFar) return;
  $('shareBtn').onclick = e => busy(e.target, async () => {
    const token = await rpc('monitor_share_report', { p_report: reportId, p_days: +$('shareDays').value });
    const link = new URL('shared.html', here).href + '#t=' + token;
    $('shareOut').hidden = false; $('shareOut').textContent = link;
    try { await navigator.clipboard.writeText(link); say('Link copied. Send it to your integrator; it works without signing in.'); }
    catch { say('Copy the link below and send it to your integrator; it works without signing in.'); }
  });
  $('unshareBtn').onclick = e => busy(e.target, async () => {
    const n = await rpc('monitor_unshare_report', { p_report: reportId });
    $('shareOut').hidden = true;
    say(n ? `Ended ${n} link${n === 1 ? '' : 's'} to this report.` : 'There were no links to this report.');
  });
}

// ---- Settings ------------------------------------------------------------------------------------------------------
// Before hour 1 of a trial (docs/customer-success.md): the four settings without which nothing later can be put in
// context or in euro. Shown on Settings until all four are in.
function setupCheck(s) {
  const items = [
    ['Shift times', s.shifts?.length, 'setShifts', 'Uptime and OEE count only planned hours.'],
    ['Shifts with no one on the floor', s.unattended?.length, 'setShifts', 'Tick the box on any shift that runs unattended, so the day 1 email can compare them.'],
    ['Target cycle time', +s.targetCycleSeconds > 0, 'setOutput', 'Speed and OEE are measured against it.'],
    ['What an hour of stopped line costs', +s.eurPerStoppedHour > 0, 'setOutput', 'Downtime cost and the trial review are put in euro with it.'],
  ];
  if (items.every(x => x[1])) return '';
  return `<div class="setcheck"><h2>Before the trial starts</h2><p class="small muted">Ask the factory for these four before the monitor starts. ${items.filter(x => x[1]).length} of 4 are in.</p>
<ul class="setlist">${items.map(([k, ok, to, why]) => `<li><span class="lvl ${ok ? 'ok' : 'watch'}">${mark(ok ? 'ok' : 'watch')} ${ok ? 'Set' : 'Missing'}</span> <a href="#/settings" data-to="${to}">${esc(k)}</a> <span class="small muted">${esc(why)}</span></li>`).join('')}</ul></div>`;
}
function settingsPage(to) {
  const s = state.data.settings, shifts = [...(s.shifts || []), {}, {}, {}, {}].slice(0, 4), spares = [...(s.spares || []), {}, {}, {}].slice(0, 3);
  const hourOpts = v => (v ? '' : '<option value="" selected>--:--</option>') + Array.from({ length: 25 }, (_, h) => { const t = `${String(h).padStart(2, '0')}:00`; return `<option${t === v ? ' selected' : ''}>${t}</option>`; }).join('');
  const order = state.robots.map(r => r.serial);
  page(`<h1>Settings</h1>
<p class="lead">What the analysis needs to know about your site. ${state.data.demo ? 'In the demo, changes last until you reload the page.' : 'Saved for everyone on this site.'}</p>
${setupCheck(s)}
<div class="setgrid"><nav class="setnav" aria-label="Settings sections"><a href="#/settings" data-to="setShifts">Shifts</a><a href="#/settings" data-to="setOutput">Output and cost</a><a href="#/settings" data-to="setCosts">Robot costs</a><a href="#/settings" data-to="setRobots">Robots and line order</a><a href="#/settings" data-to="setSpares">Spare parts</a><a href="#/settings" data-to="setAlert">Alert email</a><a href="#/settings" data-to="setHooks">Chat and work orders</a><a href="#/settings" data-to="setApi">API keys</a><a href="#/settings" data-to="setActivity">Activity</a><a href="#/connect">Connect a robot</a></nav>
<div class="setmain"><form id="settingsForm">
<h2 id="setShifts">Shifts</h2>
<p class="muted">Times on the hour, in the factory's time. A shift can run past midnight. Leave a row's name empty to drop it. The hours in your shifts, on their working days, are the planned hours that uptime and OEE are measured against; with no shifts, every hour counts.</p>
<div class="tablewrap"><table><tr><th>Name</th><th>From</th><th>To</th><th>Working days</th><th>No one on the floor</th></tr>
${shifts.map((x, k) => `<tr><td><input name="sname${k}" value="${esc(x.name || '')}" aria-label="Shift ${k + 1} name"></td><td><select name="sfrom${k}" aria-label="Shift ${k + 1} from">${hourOpts(x.from)}</select></td>
<td><select name="sto${k}" aria-label="Shift ${k + 1} to">${hourOpts(x.to)}</select></td><td><span class="wdays" role="group" aria-label="Shift ${k + 1} working days">${WEEKDAYS.map(d => `<label><input type="checkbox" name="sday${k}" value="${d}"${!x.days?.length || x.days.includes(d) ? ' checked' : ''}>${d.slice(0, 2)}</label>`).join('')}</span></td><td><input type="checkbox" name="sun${k}"${(s.unattended || []).includes(x.name) ? ' checked' : ''} aria-label="Shift ${k + 1} unattended"></td></tr>`).join('')}
</table></div>
<label>Time zone <input name="timezone" value="${esc(s.timezone || 'Europe/Dublin')}"></label>
<h2 id="setOutput">Output and cost</h2>
<div class="formgrid">
<label>Parts made each cycle <input name="partsPerCycle" type="number" min="0" step="1" value="${s.partsPerCycle ?? ''}"></label>
<label>Target cycle time, seconds <input name="targetCycleSeconds" type="number" min="0" step="0.1" value="${s.targetCycleSeconds ?? ''}"></label>
<label>Electricity, € a kWh <input name="priceEurPerKwh" type="number" min="0" step="0.01" value="${s.priceEurPerKwh ?? ''}"></label>
<label>Value of a part, € <input name="eurPerPart" type="number" min="0" step="0.1" value="${s.eurPerPart ?? ''}"></label>
<label>An hour of stopped line costs, € <input name="eurPerStoppedHour" type="number" min="0" step="10" value="${s.eurPerStoppedHour ?? ''}" aria-describedby="stopNote"></label>
<label>Hours the line runs a week <input name="hoursPerWeek" type="number" min="1" max="168" value="${s.hoursPerWeek ?? ''}"></label>
<label>Service every, hours switched on <input name="serviceEvery" type="number" min="0" step="1" value="${s.service?.everyHours ?? ''}" aria-describedby="svcNote"></label>
</div>
<p id="stopNote" class="small muted">Your own figure for an hour the line stands still: lost output, idle staff, late orders. Downtime cost uses it; without it, Halberd counts the parts not made at the value of a part.</p>
<p id="svcNote" class="small muted">From your integrator's or Universal Robots' maintenance plan. Leave it empty if you don't service by hours.</p>
<h2 id="setCosts">Robot costs</h2>
<p class="muted">What your robots cost, for Financials and Ask Halberd. Empty fields use the typical figure shown. Your accountant or the robot's invoice has these.</p>
<div class="tablewrap"><table class="stack-sm costtable"><tr><th>Kind</th><th>Price, €</th><th>Installation, % of price</th><th>Life, years</th><th>Value at the end, % of price</th><th>Upkeep a year, €</th><th>Software a year, €</th><th>People it does the work of</th></tr>
${Object.entries(econTable()).map(([k, t]) => { const o = s.costs?.[k] || {}, v = (f, scale = 1) => o[f] != null ? +(o[f] * scale).toFixed(2) : '', ph = (f, scale = 1) => +(t[f] * scale).toFixed(2);
  return `<tr><td data-label="Kind">${esc(t.label)}</td>${[['price', 1, 100, 'Price, €'], ['installPct', 100, 1, 'Installation, %'], ['lifeYears', 1, 1, 'Life, years'], ['residualPct', 100, 1, 'Value at the end, %'], ['upkeepPerYear', 1, 50, 'Upkeep a year, €'], ['softwarePerYear', 1, 50, 'Software a year, €'], ['people', 1, 0.1, 'People']].map(([f, sc, st, lb]) => `<td data-label="${lb}"><input name="c_${k}_${f}" type="number" min="0" step="${st}" value="${v(f, sc)}" placeholder="${ph(f, sc)}" aria-label="${esc(t.label)}: ${lb}"></td>`).join('')}</tr>`; }).join('')}</table></div>
<div class="formgrid">
<label>Labour, € an hour with employer's costs <input name="labourEurPerHour" type="number" min="0" step="0.5" value="${s.labourEurPerHour ?? ''}" placeholder="32"></label>
<label>Finance rate, % a year <input name="financeRatePct" type="number" min="0" max="30" step="0.1" value="${s.financeRatePct ?? ''}" placeholder="0"></label>
<label>Margin on a finished part, € <input name="marginPerPart" type="number" min="0" step="0.01" value="${s.marginPerPart ?? ''}" aria-describedby="marginNote"></label>
</div>
<p id="marginNote" class="small muted">What a part adds to profit after materials: lost output is priced at this, and only where a line missed its target. Leave the finance rate empty if the robots were bought outright.</p>
<h2 id="setRobots">Robots and line order</h2>
${state.robots.length ? `<div class="tablewrap"><table class="stack-sm"><tr><th>Serial</th><th>Name</th><th>Place in the line</th><th>Last service</th></tr>
${state.robots.map(r => `<tr><td class="num" data-label="Serial">${esc(r.serial)}</td><td data-label="Name"><input name="rname_${esc(r.serial)}" value="${esc(s.robots?.[r.serial]?.name || '')}" placeholder="Cell 1: lathe tending" aria-label="Name for ${esc(r.serial)}"></td>
<td data-label="Place in the line"><input name="rpos_${esc(r.serial)}" type="number" min="1" max="${order.length}" value="${order.indexOf(r.serial) + 1}" aria-label="Place in the line for ${esc(r.serial)}"></td>
<td data-label="Last service"><input name="rsvc_${esc(r.serial)}" type="date" value="${esc(s.serviceLast?.[r.serial] || '')}" aria-label="Last service for ${esc(r.serial)}"></td></tr>`).join('')}</table></div>` : '<p class="muted">Robots appear here once their monitor sends data.</p>'}
<h2 id="setSpares">Spare parts</h2>
<p class="muted">For the spare parts forecast: what to order for a wearing joint, and how long it takes to arrive. Ask your integrator.</p>
<div class="tablewrap"><table class="sparestable stack-sm"><tr><th>Joint</th><th>Part</th><th>Lead time, weeks</th><th>Price, €</th></tr>
${spares.map((x, k) => `<tr><td data-label="Joint"><select name="pj${k}" aria-label="Spare ${k + 1} joint"><option value="">Choose a joint</option>${JOINTS.map(n => `<option${n === x.joint ? ' selected' : ''}>${n}</option>`).join('')}</select></td>
<td data-label="Part"><input name="pp${k}" value="${esc(x.part || '')}" aria-label="Spare ${k + 1} part"></td><td data-label="Lead time, weeks"><input name="pl${k}" type="number" min="0" value="${x.leadTimeWeeks ?? ''}" aria-label="Spare ${k + 1} lead time"></td>
<td data-label="Price, €"><input name="pe${k}" type="number" min="0" value="${x.priceEur ?? ''}" aria-label="Spare ${k + 1} price"></td></tr>`).join('')}</table></div>
<h2 id="setAlert">Alert email</h2>
<p class="muted">When joint current, joint temperature or safety stops reach Act now in an hour's readings, Halberd emails the address the site was set up with and keeps a copy. At most one email a day for each check on each robot. This is the latest one each robot would have sent.</p>
<p id="emailReady" class="small" hidden></p>
<label>Robot <select id="alertRobot">${state.robots.map(r => `<option value="${esc(r.serial)}">${esc(nameOf(r))}</option>`).join('')}</select></label>
<div id="alertOut"></div>
<h2 id="setHooks">Alerts to chat and work orders</h2>
<p class="muted">The same Act now alerts can post to a Teams, Slack or Google Chat channel, and open a work order in your maintenance system. Your phone then shows them like any other message. Paste the incoming webhook address from the channel's settings. Only https addresses on the internet work. To send only some alerts, or at certain hours, add a <a href="#/rules">rule</a>.</p>
<div class="formgrid hookgrid">
<label>Chat webhook <input name="hookChat" type="url" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(s.hooks?.chat || '')}" placeholder="https://hooks.slack.com/services/…" aria-describedby="hookChatNote"></label>
<label>Work order webhook <input name="hookWo" type="url" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(s.hooks?.workorder || '')}" placeholder="https://your-cmms.example.com/api/requests" aria-describedby="hookWoNote"></label>
</div>
<p id="hookChatNote" class="small muted">Teams: a Workflows "post to a channel when a webhook request is received" address. Slack: an incoming webhook. Google Chat: a space webhook.</p>
<p id="hookWoNote" class="small muted">Halberd posts JSON with a title, a description, priority "high", the robot and the checks. Most maintenance systems, or Zapier and Make, can turn that into a work order.</p>
<p class="row"><button type="button" id="hookTest" class="secondary">Send a test</button></p>
<div id="hookOut" aria-live="polite"></div>
<p class="row savebar"><button>Save settings</button></p>
</form>
<div class="apiset"><h2 id="setApi">API keys</h2>
<p class="muted">For another system to read this site's data, or to write Halberd's own data: settings, reasons for lost hours and causes of stops. A read key suits Power BI or a spreadsheet; a read and write key suits an MES or a maintenance system. No key can send anything to a robot. How to call it: <a href="https://github.com/reynolm7-dev/robot-valuation/blob/main/docs/api.md" target="_blank" rel="noopener">the API guide</a>.</p>
${state.data.demo ? '<p class="muted">In the demo, keys can\'t be made. Sign in to your own site to make one.</p>' : `<form id="apiNew" class="row inputs"><label>Name <input name="name" maxlength="60" required placeholder="Power BI"></label>
<label>Can <select name="scope"><option value="read">Read</option><option value="write">Read and write</option></select></label><button>Make a key</button></form>
<div id="apiOut" aria-live="polite"></div><div id="apiList"><p class="muted small">Loading keys…</p></div>`}</div>
<div class="apiset"><h2 id="setActivity">Activity</h2><p class="small muted">Who changed what on this site, the last 60 changes. Halberd records who and when, and no one can edit an entry.</p>${activityHtml()}</div><p class="small muted">How the app is built: <a href="#/system">the design system</a> with every colour, type style and component.</p></div></div>`, 'settings');
  const alertShow = () => { const r = state.robots.find(x => x.serial === $('alertRobot').value); if (!r) return;
    let mail = null, hour = null;
    for (let i = r.hours.length - 1; i >= 0 && !mail; i--) { mail = alertEmail(r.hours[i], state.data.name); if (mail) hour = r.hours[i]; }
    $('alertOut').innerHTML = mail ? `<div class="mailprev" aria-label="Alert email preview"><p class="small muted">Subject</p><p class="mailsubj">${esc(mail.subject)}</p><pre>${esc(mail.text)}</pre></div>
<p class="muted small">From the readings for the hour starting ${esc(when(Date.parse(hour.periodFrom)))}.${state.data.demo ? ' In the demo, nothing is sent.' : ''}</p>`
      : `<p class="muted">None of ${esc(nameOf(r))}'s hourly readings would have sent an alert yet.${lvlOf(analysis(r)) === 'act' ? ` Its Act now this week comes from the weekly check of repeated stops, which doesn't send an email: alerts go out on one hour's readings.` : ''}</p>`; };
  if ($('alertRobot')) { $('alertRobot').onchange = alertShow; alertShow(); }
  // Until Halberd's own sending domain is verified in Resend, alert emails can't reach customer addresses. Say so.
  if (!state.data.demo && $('emailReady')) rpc('monitor_email_ready').then(ok => { const el = $('emailReady'); if (!el || ok) return;
    el.textContent = 'Alert emails are not on yet: Halberd is still setting up the address they come from. Until then the same alerts show on Home and in To do, and chat alerts, below, reach you directly.'; el.hidden = false; }, () => {});
  const hooksOf = f => { const chat = String(f.get('hookChat') || '').trim(), workorder = String(f.get('hookWo') || '').trim();
    if (chat && !chatKind(chat)) throw new Error(hookHost(chat) ? 'The chat webhook must be a Teams, Slack or Google Chat address.' : 'The chat webhook must start with https:// and name a host on the internet.');
    if (workorder && !hookHost(workorder)) throw new Error('The work order webhook must start with https:// and name a host on the internet.');
    return chat || workorder ? { ...(chat && { chat }), ...(workorder && { workorder }) } : undefined; };
  $('hookTest').onclick = e => { let hooks;
    try { hooks = hooksOf(new FormData($('settingsForm'))); } catch (err) { say(err.message, true); return; }
    if (!hooks) { say('Paste a chat or work order webhook first.', true); return; }
    const subject = `Halberd test: ${state.data.name}`, text = "A test from the Settings page. Act now alerts for this site will arrive here.";
    const p = hookPayloads(hooks.chat, subject, text, { event: 'test', site: state.data.name });
    if (state.data.demo) { $('hookOut').innerHTML = `<p class="muted small">In the demo, nothing is sent. This is what Halberd would post.</p>
${p.chatBody ? `<div class="mailprev"><p class="small muted">To the ${({ slack: 'Slack', teams: 'Teams', gchat: 'Google Chat' })[p.kind]} channel</p><pre>${esc(JSON.stringify(p.chatBody, null, 2))}</pre></div>` : ''}
${hooks.workorder ? `<div class="mailprev"><p class="small muted">To the work order webhook</p><pre>${esc(JSON.stringify(p.workOrder, null, 2))}</pre></div>` : ''}`; return; }
    busy(e.currentTarget, async () => { await saveSettings(state.data, { ...state.data.settings, hooks }); await logActivity(state.data, 'Changed where alerts go');
      const n = await testHooks(state.data); say(n ? `Test sent to ${n === 2 ? 'the chat channel and the work order webhook' : hooks.chat ? 'the chat channel' : 'the work order webhook'}. The addresses are saved.` : 'Nothing was sent. Check the addresses and try again.', !n); });
  };
  document.querySelectorAll('.setnav a[data-to], .setcheck a[data-to]').forEach(a => a.onclick = e => { e.preventDefault(); $(a.dataset.to).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
  if (to && /^set[A-Z]\w+$/.test(to) && $(to)) requestAnimationFrame(() => $(to).scrollIntoView());
  if (!state.data.demo) {
    const when2 = t => t ? when(Date.parse(t)) : 'never';
    const listKeys = async () => { try { const keys = await listApiKeys(state.data);
      $('apiList').innerHTML = keys.length ? `<div class="tablewrap"><table class="stack-sm"><tr><th>Name</th><th>Can</th><th>Starts</th><th>Made</th><th>Last used</th><th></th></tr>
${keys.map(k => `<tr><td data-label="Name">${esc(k.name)}</td><td data-label="Can">${k.scope === 'write' ? 'Read and write' : 'Read'}</td><td class="num" data-label="Starts"><code>${esc(k.prefix)}…</code></td><td data-label="Made">${esc(when2(k.created_at))}</td><td data-label="Last used">${esc(when2(k.last_used_at))}</td>
<td><button type="button" class="secondary small" data-revoke="${k.id}" data-name="${esc(k.name)}">Revoke</button></td></tr>`).join('')}</table></div>` : '<p class="muted">No keys yet.</p>';
      document.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => { if (!await ask(`Revoke the key "${b.dataset.name}"? Anything using it stops working at once.`, 'Revoke key')) return;
        busy(b, async () => { await revokeApiKey(+b.dataset.revoke); say(`Revoked ${b.dataset.name}.`); await listKeys(); }); });
    } catch (e) { $('apiList').innerHTML = `<p class="muted">Keys couldn't be loaded: ${esc(e.message)}</p>`; } };
    listKeys();
    $('apiNew').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
      busy(e.submitter, async () => { const k = await createApiKey(state.data, String(f.get('name')).trim(), f.get('scope'));
        $('apiOut').innerHTML = `<div class="keyonce"><p><b>Copy this key now.</b> It won't be shown again; if it's lost, revoke it and make another.</p>
<p class="row"><code id="newKey">${esc(k.key)}</code> <button type="button" class="secondary small" id="copyKey">Copy</button></p></div>`;
        $('copyKey').onclick = () => navigator.clipboard?.writeText(k.key).then(() => say('Key copied.'), () => say('Copy it by hand: select the key and copy.', true));
        e.target.reset(); await listKeys(); }); };
  }
  $('settingsForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target), n = k => f.get(k) === '' ? undefined : +f.get(k);
    const raw = { ...s, timezone: f.get('timezone').trim() || 'Europe/Dublin', shifts: [], unattended: [], robots: { ...(s.robots || {}) }, spares: [] };
    for (let k = 0; k < 4; k++) { const name = f.get(`sname${k}`).trim(); if (!name) continue;
      if (!f.get(`sfrom${k}`) || !f.get(`sto${k}`)) { say(`Choose when ${name} starts and ends, then save again.`, true); return; }
      const days = f.getAll(`sday${k}`); if (!days.length) { say(`Tick at least one working day for ${name}, then save again.`, true); return; }
      raw.shifts.push({ name, from: f.get(`sfrom${k}`), to: f.get(`sto${k}`), ...(days.length < 7 ? { days } : {}) }); if (f.get(`sun${k}`)) raw.unattended.push(name); }
    for (const key of ['partsPerCycle', 'targetCycleSeconds', 'priceEurPerKwh', 'eurPerPart', 'eurPerStoppedHour', 'hoursPerWeek', 'labourEurPerHour', 'financeRatePct', 'marginPerPart']) { raw[key] = n(key); if (raw[key] === undefined) delete raw[key]; }
    { const costs = {}; for (const k of Object.keys(econTable())) { const o = {}; for (const [fld, sc] of [['price', 1], ['installPct', 100], ['lifeYears', 1], ['residualPct', 100], ['upkeepPerYear', 1], ['softwarePerYear', 1], ['people', 1]]) { const v = n(`c_${k}_${fld}`); if (v !== undefined) o[fld] = v / sc; }
        if (o.lifeYears === 0) { say('A robot\'s life must be at least a year. Change it, then save again.', true); return; }
        if (Object.keys(o).length) costs[k] = o; }
      if (Object.keys(costs).length) raw.costs = costs; else delete raw.costs; }
    for (const r of state.robots) { const nm = f.get(`rname_${r.serial}`).trim(); raw.robots[r.serial] = nm ? { name: nm } : undefined; if (!nm) delete raw.robots[r.serial]; }
    { const every = n('serviceEvery'); if (every > 0) raw.service = { everyHours: every }; else delete raw.service;
      const last = Object.fromEntries(state.robots.map(r => [r.serial, f.get(`rsvc_${r.serial}`)]).filter(([, v]) => /^\d{4}-\d{2}-\d{2}$/.test(v || '')));
      if (Object.keys(last).length) raw.serviceLast = last; else delete raw.serviceLast; }
    raw.line = [...state.robots].sort((a, b) => (+f.get(`rpos_${a.serial}`) || 99) - (+f.get(`rpos_${b.serial}`) || 99)).map(r => r.serial);
    for (let k = 0; k < 3; k++) { const joint = f.get(`pj${k}`); if (joint) raw.spares.push({ joint, part: f.get(`pp${k}`).trim() || `${joint} joint drive`, leadTimeWeeks: n(`pl${k}`), priceEur: n(`pe${k}`) }); }
    try { raw.hooks = hooksOf(f); } catch (err) { say(err.message, true); return; }
    if (!raw.hooks) delete raw.hooks;
    busy(e.submitter || $('saveBarSave'), async () => { await saveSettings(state.data, raw); await logActivity(state.data, 'Saved the settings'); useData(state.data); setDirty(false); say('Settings saved. Every page now uses them.'); });
  };
  const markDirty = () => setDirty(true, () => $('settingsForm').requestSubmit(), () => { setDirty(false); settingsPage(); say('Changes discarded.'); });
  $('settingsForm').addEventListener('input', markDirty); $('settingsForm').addEventListener('change', markDirty);
}
// Unsaved changes: a bar at the top with Discard and Save while a form has changes, and a question before leaving.
function setDirty(on, save, discard) {
  state.dirty = on;
  let bar = $('saveBar');
  if (!on) { if (bar) bar.hidden = true; return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'saveBar'; bar.className = 'dirtybar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Unsaved changes');
    bar.innerHTML = '<span>Unsaved changes</span><span class="sbacts"><button type="button" class="secondary small" id="saveBarDiscard">Discard</button><button type="button" class="small" id="saveBarSave">Save</button></span>';
    document.body.append(bar); }
  $('saveBarSave').onclick = save; $('saveBarDiscard').onclick = discard; bar.hidden = false;
}
addEventListener('beforeunload', e => { if (state.dirty) e.preventDefault(); });

// ---- Connect a robot -------------------------------------------------------------------------------------------------
function connectPage() {
  const signedIn = !!session();
  page(`${state.data ? '<p><a href="#/settings">Back to settings</a></p>' : ''}<h1>Connect a robot</h1>
<p class="lead">A small program on a PC in the factory reads the robot over the network and sends one summary an hour. Nothing is installed on the robot and its program isn't changed.</p>
<h2>What you need</h2>
<ul class="steps"><li>A Universal Robots e-Series or CB3 arm on the factory network.</li><li>A Windows or Linux PC on the same network that stays on (an old office PC is fine).</li><li>Ports 30004 and 29999 open from that PC to the robot. They usually are.</li></ul>
${signedIn ? `<h2>1. Add your site</h2>
<form id="newSite" class="row inputs"><label>Site name <input name="name" maxlength="80" placeholder="Acme Precision, cell 3" required></label><button>Add site</button></form>
<div id="siteOut"></div>` : `<h2>1. Sign in</h2><p>Connecting a robot needs an account. <a href="./">Sign in or create one</a>. Or try everything on the <a href="?demo=1#/overview">demo factory</a> first.</p>`}
<h2>2. On the factory PC</h2>
<ol class="steps"><li>Install Node.js LTS from nodejs.org.</li><li>Copy the <code>monitor</code> folder from Halberd to <code>C:\\halberd\\monitor</code>.</li>
<li>Save the settings file from step 1 as <code>C:\\halberd\\agent.json</code>, with the robot's IP address in <code>host</code>.</li>
<li>Run the setup check: <code>node C:\\halberd\\monitor\\check.mjs --config C:\\halberd\\agent.json</code>. In about ten seconds it tests the robot's two ports, reads one second of live data and sends the result here. Each line that fails says what to change.</li>
<li>Start the monitor: <code>node C:\\halberd\\monitor\\agent.mjs --config C:\\halberd\\agent.json</code>. It says when it has connected.</li>
<li>Within the hour, the robot appears on the Robots tab. Findings start after 3 days, once it has learned the robot's normal.</li></ol>
${signedIn ? `<h2>3. Check it's working</h2>
<p class="muted">This updates by itself while the page is open.</p>
<div id="liveCheck" class="panel"><p class="muted">Pick or add a site to see what Halberd has received from it.</p></div>` : ''}
<p class="muted">Halberd sets this up with you on the first visit. Email the founder if anything doesn't connect.</p>`, 'settings');
  if (!signedIn) return;
  watchSetup();
  $('newSite').onsubmit = e => { e.preventDefault(); const name = new FormData(e.target).get('name');
    busy(e.submitter, async () => {
      const r = await createSite(name);
      const cfg = JSON.stringify({ host: '192.168.0.10', site: name, dir: 'C:\\halberd\\data', ingestUrl: SUPABASE_URL, anonKey: SUPABASE_KEY, siteToken: r.token }, null, 2);
      $('siteOut').innerHTML = `<p class="result"><b>Added.</b> This is the monitor's settings file. The token in it is shown only once: save the file now. Anyone with it can send data to your site, but can't read anything.</p>
<pre class="code" id="cfg">${esc(cfg)}</pre><p class="row"><button id="copyCfg" class="secondary">Copy</button><a class="btn secondary" href="${URL.createObjectURL(new Blob([cfg], { type: 'application/json' }))}" download="agent.json">Download agent.json</a></p>`;
      $('copyCfg').onclick = () => navigator.clipboard.writeText(cfg).then(() => say('Copied.'), () => say('Select the text and copy it.', true));
      state.sites = await listSites(); fillPicker(r.id);
      setupSite = r.id; watchSetup();
    }); };
}

// The live panel on the Connect page: polls every 15 s while that page is showing.
let setupSite = null, setupTimer = null;
function setupLines(st) {
  const ago = iso => when(Date.parse(iso));
  const line = (ok, title, text) => `<li class="${ok ? 'ok' : 'wait'}"><b>${ok ? 'Done' : 'Waiting'}: ${esc(title)}</b>${text ? `<br><span class="muted">${text}</span>` : ''}</li>`;
  const c = st.check;
  const checkLine = !c ? line(false, 'setup check', 'Run check.mjs on the factory PC. Its result appears here a few seconds later.')
    : c.ok ? line(true, 'setup check passed', `${esc(ago(c.at))}${c.robot?.model ? `. ${esc(c.robot.model)}${c.robot.serial ? `, serial ${esc(c.robot.serial)}` : ''}` : ''}`)
    : `<li class="bad"><b>Setup check found a problem</b><br><span class="muted">${esc(ago(c.at))}. ${(c.steps || []).filter(s => !s.ok).map(s => esc(s.text)).join('; ')}. The check prints what to change on the factory PC.</span></li>`;
  return `<ul class="checklist">${checkLine}
${line(!!st.started, 'monitor started', st.started ? `${esc(ago(st.started.at))}, version ${esc(st.started.version || '')}` : 'Start agent.mjs on the factory PC.')}
${line(!!st.first, 'first hourly summary', st.first ? `${esc(ago(st.first.at))}. <a href="#/overview">Open your site</a>` : 'Arrives within the hour after the monitor starts.')}</ul>`;
}
function watchSetup() {
  clearTimeout(setupTimer);
  const box = $('liveCheck'); if (!box) return;
  const id = setupSite || (state.data && !state.data.demo ? state.data.id : null);
  if (!id) return;
  const name = state.sites?.find(s => s.id === id)?.name;
  setupStatus(id).then(st => { if ($('liveCheck') === box) box.innerHTML = `${name ? `<p><b>${esc(name)}</b></p>` : ''}${setupLines(st)}`; },
    () => { if ($('liveCheck') === box) box.innerHTML = '<p class="muted">Cannot reach Halberd just now. Trying again in 15 seconds.</p>'; })
    .finally(() => { if ($('liveCheck') === box) setupTimer = setTimeout(watchSetup, 15000); });
}

// ---- Account -------------------------------------------------------------------------------------------------------
function accountPage() {
  const s = session();
  if (!s) return page('<h1>Account</h1><p>You\'re not signed in. <a href="./">Sign in</a></p>', '');
  page(`<h1>Account</h1><p>Signed in as <b>${esc(s.email || '')}</b>.</p><p class="row"><button id="signOut" class="secondary">Sign out</button></p>
<h2>Delete your account</h2><p class="muted">Removes your sign-in and profile. Your factory's robot data stays with your factory.</p><button id="deleteAccount" class="secondary">Delete my account</button>`, '');
  $('signOut').onclick = () => { signOut(); location.href = './'; };
  $('deleteAccount').onclick = async e => {
    if (!await ask('Delete your Halberd account? This removes your sign-in and profile and cannot be undone. Your factory\'s robot data stays with your factory.', 'Delete my account')) return;
    busy(e.target, async () => { await rpc('delete_my_account'); signOut(); location.href = './'; });
  };
}

// ---- Start: signed in with no sites yet --------------------------------------------------------------------------------
function startPage() {
  page(`<h1>Welcome to Halberd</h1>
<p class="lead">Start planning a factory, or connect equipment at a site that is already operating.</p>
<div class="choices"><div class="panel"><h2 class="plain">Plan a factory</h2><p>Build a persistent factory brief: product, demand, production process and operating assumptions. You can start before buying your first machine.</p><a class="btn" href="#/factories">Open Factory Workspaces</a></div>
<div class="panel"><h2 class="plain">Connect an operating site</h2><p>Connect a Universal Robots arm and begin collecting read-only operational data.</p><a class="btn secondary" href="#/connect">Connect a robot</a></div>
<div class="panel"><h2 class="plain">Explore the demo</h2><p>See the monitoring dashboard using simulated factory data. No real factory is shown.</p><a class="btn secondary" href="?demo=1#/overview">Open the demo factory</a></div></div>`, '');
}

// Two robots on one chart, each as a change against its own normal (the median of its days before baseEnd), so a 62 s
// lathe cell and a 41 s pack cell can share an axis. The robot on the page is solid, the one compared is dashed.
function compareChart(title, series, width = 640) {
  const med = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
  const lines = series.map(([name, pts, baseEnd]) => { const normal = med(pts.filter(p => p.x < baseEnd).map(p => p.y)) ?? med(pts.map(p => p.y));
    return { name, pts: normal ? pts.map(p => ({ x: p.x, y: (p.y / normal - 1) * 100, v: p.y })) : [] }; }).filter(l => l.pts.length > 1);
  if (lines.length < 2) return `<p class="muted">Not enough days to compare ${esc(title.toLowerCase())}.</p>`;
  const W = Math.max(300, Math.min(640, Math.round(width))), H = W < 480 ? 170 : 190, L = 48, R = 10, T = 14, B = 26, all = lines.flatMap(l => l.pts);
  const x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x));
  let y0 = Math.min(0, ...all.map(p => p.y)), y1 = Math.max(0, ...all.map(p => p.y));
  if (y1 - y0 < 10) { const m = (y0 + y1) / 2; y0 = m - 5; y1 = m + 5; }
  const pad = (y1 - y0) * 0.12; y0 -= pad; y1 += pad;
  const X = x => L + (x - x0) / (x1 - x0 || 1) * (W - L - R), Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const pct = v => `${v > 0 ? '+' : ''}${Math.abs(v) < 10 ? (Math.abs(v) < 0.05 ? '0' : v.toFixed(1)) : Math.round(v)}%`, day = x => new Date(x * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });
  const cls = ['cmpA', 'cmpB'];
  return `<figure><figcaption>${esc(title)}</figcaption>
<p class="cmplegend">${lines.map((l, i) => `<span><svg width="26" height="8" aria-hidden="true"><line x1="1" x2="25" y1="4" y2="4" class="${cls[i]}"/></svg>${esc(l.name)}</span>`).join('')}</p>
<svg class="cmpsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}: ${lines.map(l => `${l.name} ends at ${pct(l.pts.at(-1).y)}`).join(', ')}">
${[y0 + pad, 0, y1 - pad].filter((v, i) => i === 1 || Math.abs(v) > (y1 - y0) * 0.12).map(t => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" class="grid${t === 0 ? ' zero' : ''}"/><text x="${L - 6}" y="${Y(t) + 3}" class="tick" text-anchor="end">${t === 0 ? 'normal' : pct(t)}</text>`).join('')}
<text x="${L}" y="${H - 6}" class="tick">${esc(day(x0))} to ${esc(day(x1))}, one point a day</text>
${lines.map((l, i) => `<polyline points="${l.pts.map(p => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')}" class="${cls[i]}"/>
${l.pts.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="9" class="hit"><title>${esc(l.name)}, ${esc(day(p.x))}: ${pct(p.y)} against its normal (${p.v.toFixed(2)})</title></circle>`).join('')}`).join('')}
</svg></figure>`;
}

// ---- Shift handover ---------------------------------------------------------------------------------------------------
// A shift's span ending at `to`: back from the hour before `to` while the hours belong to the same shift and day (at most
// a day). No shift at that hour: the 8 hours before.
function shiftSpan(to, site) {
  const HOUR = 3600, cur = shiftAt(to - HOUR, site);
  if (!cur) return { from: to - 8 * HOUR, to, shift: null };
  let from = to - HOUR;
  while (to - from < 24 * HOUR) { const p = shiftAt(from - HOUR, site); if (!p || p.shift !== cur.shift || p.day !== cur.day) break; from -= HOUR; }
  return { from, to, shift: site.shifts[cur.shift].name };
}
// The shift the latest data falls in ('current', so far) or the one before it ('previous').
function handoverData(which) {
  const { rows, bn } = shellData(), site = state.site;
  const ends = state.robots.flatMap(r => r.hours.map(h => Date.parse(h.periodTo || h.periodFrom) / 1000)).filter(Number.isFinite);
  const latest = ends.length ? Math.max(...ends) : Date.now() / 1000;
  const now = shiftSpan(latest, site), span = which === 'previous' ? shiftSpan(now.from, site) : now;
  const { from, to } = span;
  const inShift = h => { const t = Date.parse(h.periodFrom) / 1000; return t >= from && t < to; };
  return {
    site: state.data.name, shift: span.shift, soFar: which !== 'previous', from, to, timezone: site.timezone, demo: !!state.data.demo,
    attention: rows.filter(({ a }) => a?.now && lvlOf(a) !== 'ok').sort((x, y) => ORDER.indexOf(lvlOf(x.a)) - ORDER.indexOf(lvlOf(y.a)))
      .map(({ r, a }) => ({ name: nameOf(r), level: lvlOf(a), findings: a.findings.filter(f => f.level !== 'ok') })),
    robots: state.robots.map(r => { const ss = r.hours.filter(h => h.summary?.samples && inShift(h)).map(h => fromWire(h.summary));
      return { name: nameOf(r), cycles: ss.reduce((t, x) => t + x.cycles.length, 0), poweredMinutes: ss.reduce((t, x) => t + x.poweredMinutes, 0),
        producingMinutes: ss.reduce((t, x) => t + (x.productiveShare ?? 0) * x.poweredMinutes, 0) }; }),
    stops: state.robots.flatMap(r => r.events.filter(e => e.at >= from && e.at <= to).map(e => { const st = { ...stopStory(e), id: e.id ?? null };
      return { name: nameOf(r), at: st.at, kind: st.kind, summary: st.summary, cause: causeOf(st)?.text || null }; })).sort((a, b) => a.at - b.at),
    bottleneck: bn?.station || null,
  };
}
function handoverPage() {
  const site = state.site, ends = state.robots.flatMap(r => r.hours.map(h => Date.parse(h.periodTo || h.periodFrom) / 1000)).filter(Number.isFinite);
  const latest = ends.length ? Math.max(...ends) : Date.now() / 1000, now = shiftSpan(latest, site), prev = shiftSpan(now.from, site);
  const hm = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: site.timezone, hour: '2-digit', minute: '2-digit' });
  const label = (sp, so) => `${sp.shift ? `${sp.shift}${so ? ', so far' : ''}` : 'The 8 hours before'}, ${hm(sp.from)} to ${hm(sp.to)}`;
  // A handover is usually for the shift that is ending: open on the last full shift unless this one has run 4 hours.
  const which = now.to - now.from >= 4 * 3600 ? 'current' : 'previous';
  page(`<p><a href="#/reports">Back to reports</a></p><h1>Shift handover</h1>
<p class="lead">One page for the next shift: what needs looking at, the stops in the shift with any cause found, and what each robot did. Print it, or save it as a PDF to send.</p>
<div class="row inputs"><label>Shift <select id="handWhich"><option value="previous"${which === 'previous' ? ' selected' : ''}>${esc(label(prev, false))}</option><option value="current"${which === 'current' ? ' selected' : ''}>${esc(label(now, true))}</option></select></label>
<button id="printHand">Print or save as PDF</button></div>
<iframe id="handFrame" class="report" title="Shift handover sheet" sandbox="allow-same-origin allow-modals"></iframe>`, 'reports');
  const show = () => { $('handFrame').srcdoc = renderHandover(handoverData($('handWhich').value)); };
  $('handWhich').onchange = show; show();
  $('printHand').onclick = () => $('handFrame').contentWindow.print();
}

// ---- Home: what the site made today and what it is worth, what to do next with what it pays, what went well ---------
// Output is counted at the last robot on the line, whose cycles are finished parts. Every € figure is that count times
// the site's own value of a part (Settings, Output and cost); without one the € figures are left out.
const outputRobot = () => state.robots.at(-1);
const dataEnd = () => Math.max(0, ...state.robots.flatMap(r => r.hours.map(h => Date.parse(h.periodTo || h.periodFrom) / 1000)).filter(Number.isFinite));
const num = v => Math.round(v).toLocaleString('en-IE');
const ppc = () => state.site.partsPerCycle || 1;
const eurPart = () => +state.data.settings.eurPerPart > 0 ? +state.data.settings.eurPerPart : null;
const eurStop = () => +state.data.settings.eurPerStoppedHour > 0 ? +state.data.settings.eurPerStoppedHour : null;
function hourBars(byHour, tz) {
  const W = 720, H = 150, top = 12, base = H - 20, bw = W / 24, max = Math.max(1, ...byHour.map(b => Math.max(b.parts || 0, b.last || 0)));
  const y = v => base - (v / max) * (base - top);
  const bars = byHour.map((b, k) => { const x = k * bw;
    return `<g><title>${String(k).padStart(2, '0')}:00, ${b.parts == null ? 'still to come' : `${num(b.parts)} parts`}, last week ${num(b.last)}</title>
<rect class="hlast" x="${x + 2}" y="${y(b.last)}" width="${bw - 4}" height="${base - y(b.last)}"/>
${b.parts ? `<rect class="hnow" x="${x + 4}" y="${y(b.parts)}" width="${bw - 8}" height="${base - y(b.parts)}" rx="0"/>` : ''}
<rect x="${x}" y="0" width="${bw}" height="${H}" fill="transparent"/></g>`; }).join('');
  const ticks = [0, 6, 12, 18].map(h => `<text x="${h * bw + 2}" y="${H - 4}">${String(h).padStart(2, '0')}:00</text>`).join('');
  return `<div class="hlegend"><span><i class="kn"></i>Today</span><span><i class="kl"></i>Same day last week</span></div>
<svg class="hbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Parts made each hour today against the same day last week"><line x1="0" x2="${W}" y1="${base}" y2="${base}"/>${bars}${ticks}</svg>`;
}
function setupSteps() {
  const s = state.data.settings;
  return [
    { done: state.robots.length > 0, text: 'Connect a robot', href: '#/connect', go: 'Connect a robot', why: 'Add your site, run the ten-second setup check on the factory PC, then start the monitor. It sends one summary an hour, read-only.' },
    { done: !!s.shifts?.length, text: 'Set your shifts', href: '#/settings', go: 'Set shifts', why: 'Output, the handover sheet and the best-shift win all follow your shift times.' },
    { done: state.robots.length > 0 && state.robots.every(r => s.robots?.[r.serial]?.name), text: 'Name each robot', href: '#/settings', go: 'Name robots', why: 'Names like "Cell 3: deburr and pack" show everywhere instead of serial numbers.' },
    { done: +s.eurPerPart > 0, text: 'Say what a part is worth', href: '#/settings', go: 'Add part value', why: 'Turns parts into euro on this page, in the trial scorecard and in every report.' },
    { done: !!(s.hooks?.chat || s.hooks?.workorder) || !!state.data.demo, text: 'Send alerts to your team chat', href: '#/settings/setHooks', go: 'Add chat alerts', why: 'Act now alerts post to Teams, Slack or Google Chat, so they reach a phone straight away.' },
    { done: +s.service?.everyHours > 0, text: 'Add the service interval', href: '#/settings', go: 'Add interval', why: 'Halberd then says when each robot\'s service falls due, by hours switched on, and adds it to your calendar.' },
  ];
}
function todoItems() {
  const items = [], { rows } = shellData(), ep = eurPart();
  const weekParts = r => insightsOf(r)?.wow?.rows.find(m => m.key === 'parts')?.now;
  for (const l of ['act', 'watch']) for (const x of rows.filter(y => lvlOf(y.a) === l)) {
    const p = weekParts(x.r), f = x.a.findings.filter(y => y.level === l);
    items.push({ l, title: `${l === 'act' ? 'Look at' : 'Keep an eye on'} ${nameOf(x.r)}: ${f.map(y => y.check.toLowerCase()).slice(0, 2).join(', ')}`,
      pay: p && ep ? `${eur(p * ep)} of parts a week runs through this cell` : p ? `${num(p)} parts a week run through this cell` : '',
      href: `#/robots/${encodeURIComponent(x.r.serial)}`, go: 'Open', key: `r:${x.r.serial}`, subject: `robot:${x.r.serial}`, serial: x.r.serial, checks: f.map(y => y.check) });
  }
  for (const x of machineRows().filter(y => y.a && machineLevel(y.a) === 'act'))
    items.push({ l: 'act', title: `Look at ${x.m.machine.name}: ${machineNote(x.a)}`, pay: '', href: machineHref(x.m.id), go: 'Open', key: `m:${x.m.id}`, subject: 'site' });
  const why = state.robots.reduce((n, r) => n + whyHours(r).filter(h => state.data.settings.reasons?.[r.serial]?.[h.from] == null).length, 0);
  if (why) items.push({ l: 'task', title: `Give a reason for ${why} hour${why === 1 ? '' : 's'} that lost time`, pay: 'Shows where the time went on the Line page', href: '#/why', go: 'Give reasons' });
  const end = dataEnd(), sv = state.robots.map(r => ({ r, s: serviceOf(r) })).filter(x => x.s?.dueAt && x.s.dueAt - end < 14 * 86400);
  for (const x of sv) items.push({ l: x.s.overdue ? 'act' : 'task', title: `${x.s.overdue ? 'Service overdue' : 'Book the service'} for ${nameOf(x.r)}`, pay: x.s.overdue ? `${num(-x.s.left)} hours past the interval` : `Due about ${dayOf(x.s.dueAt)}`, href: `#/robot/${encodeURIComponent(x.r.serial)}/wear`, go: 'See service', key: `svc:${x.r.serial}`, subject: `robot:${x.r.serial}` });
  for (const j of jobRows().filter(j => j.p.status === 'behind'))
    items.push({ l: 'act', title: `${j.job.name} for ${j.job.customer || 'a customer'} is behind`, pay: `${num(j.p.left)} parts to go${j.p.need ? `, ${num(j.p.need)} a day needed against ${num(j.p.rate || 0)}` : ''}${ep ? `, an order worth ${eur(j.job.qty * ep)}` : ''}`, href: `#/job/${encodeURIComponent(j.job.id)}`, go: 'Open job', key: `job:${j.job.id}`, subject: `job:${j.job.id}` });
  const so = lastShift();
  if (so && !signoffFor(so)) items.push({ l: 'task', title: `Sign off the ${so.shift || 'last'} shift`, pay: `Halberd counted ${num(so.counted)} parts`, href: '#/shifts', go: 'Sign off' });
  // To-dos from the site's rules, from the last week: one per rule, subject and day.
  for (const x of ruleFirings().filter(f => ruleHas(f.rule, 'todo'))) {
    const who = x.rule.then.find(a => a.type === 'todo').who;
    items.push({ l: x.rule.when.type === 'check' && x.rule.when.level === 'act' ? 'act' : 'task', title: x.title, pay: `From the rule ${x.rule.name}${who ? `, for ${who}` : ''}${x.detail ? `. ${x.detail}` : ''}`,
      href: subjectHref(x.subject), go: 'Open', key: `rule:${x.key}`, subject: x.subject });
  }
  const rank = { act: 0, task: 1, watch: 2 };
  // What people have done with each one: taken on (stays, with who), or done (hidden for 7 days, or until it gets worse).
  // A robot to-do marked done with a fix stays hidden while the fix is being checked, and comes back if it didn't hold.
  const marks = state.data.settings.todo || {}, now = Math.floor(Date.now() / 1000), worse = (l, was) => l === 'act' && was !== 'act';
  return items.map(x => { const mark = x.key ? marks[x.key] : null, fix = mark?.state === 'done' ? fixFor(x.key, mark) : null, c = fix && fixCheck(fix);
    return { ...x, mark, fix, still: c?.status === 'still', ...(c?.status === 'still' && { pay: `Still high after the fix on ${dayOf(fix.at)}. ${x.pay}`.trim() }) }; })
    .filter(x => x.still || !(x.mark?.state === 'done' && !worse(x.l, x.mark.l) && (now - x.mark.at < 7 * 86400 || (x.fix && fixCheck(x.fix).status === 'checking'))))
    .sort((a, b) => rank[a.l] - rank[b.l]);
}
// Verified fixed: what was done for each robot to-do, and Halberd's check of the same signal in the hours after.
const fixList = () => (state.data.settings.fixes || []).filter(f => state.robots.some(r => r.serial === f.serial));
const fixFor = (key, mark) => fixList().filter(f => f.key === key && f.at >= mark.at - 60).sort((a, b) => b.at - a.at)[0] || null;
const fixChecks = new WeakMap();
function fixCheck(f) {
  if (!fixChecks.has(f)) { const r = state.robots.find(y => y.serial === f.serial); fixChecks.set(f, checkFix(r?.hours || [], f, { partsPerCycle: ppc() })); }
  return fixChecks.get(f);
}
const FIX_WHAT = ['Adjusted or reset', 'Replaced a part', 'Cleaned', 'Changed the program', 'Something else'];
// Asks what was done before a robot to-do is marked done. Resolves { what, note }, or null if cancelled.
function askFix(x) {
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'askdlg fixdlg';
    d.innerHTML = `<form method="dialog"><h2>What did you do?</h2><p class="small muted">${esc(x.title)}. Halberd then checks ${esc(x.checks.map(c => c.toLowerCase()).join(' and '))} over the next day of running and says if the fix held.</p>
<fieldset><legend class="small">What was done</legend>${FIX_WHAT.map((w, k) => `<label class="fixopt"><input type="radio" name="what" value="${esc(w)}"${k === 0 ? ' checked' : ''}> ${esc(w)}</label>`).join('')}</fieldset>
<label>Note (optional) <input name="note" maxlength="120" placeholder="For example: air regulator replaced"></label>
<div class="askrow"><button type="button" class="secondary" value="no">Cancel</button><button type="submit" value="yes">Mark done</button></div></form>`;
    document.body.append(d);
    const f = d.querySelector('form'), end = v => { d.close(); d.remove(); done(v); };
    d.querySelector('button.secondary').onclick = () => end(null);
    f.onsubmit = e => { e.preventDefault(); end({ what: f.what.value, note: f.note.value.trim().slice(0, 120) }); };
    d.addEventListener('cancel', e => { e.preventDefault(); end(null); });
    d.showModal(); f.querySelector('input[name=what]').focus();
  });
}
const fixStatus = c => `<span class="fixst ${c.status}">${esc(fixLabel(c))}</span>`;
const fixGain = (c, ep) => c.status === 'checking' || c.gain == null ? '' : c.gain > 0 ? `${num(c.gain)} more parts${ep ? ` (${eur(c.gain * ep)})` : ''} in the ${c.ran} running hours after, against the ${c.ran} before` : `No extra parts in the ${c.ran} running hours after`;
// The latest fixes on Home, under the to-dos.
function fixesMini(n = 2) {
  const list = fixList().sort((a, b) => b.at - a.at).slice(0, n), ep = eurPart();
  if (!list.length) return '';
  return `<div class="fixmini cardfoot"><h3 class="minih">Fixes</h3><ul>${list.map(f => { const r = state.robots.find(y => y.serial === f.serial), c = fixCheck(f), g = fixGain(c, ep);
    return `<li><span><b>${esc(nameOf(r))}</b>: ${esc(f.checks.map(x => x.toLowerCase()).join(', '))}. ${esc(f.what)}, ${esc(dayOf(f.at))}.</span>${fixStatus(c)}${g ? `<span class="small muted">${esc(g)}</span>` : ''}</li>`; }).join('')}</ul><p class="small"><a href="#/money">All fixes on the Money page</a></p></div>`;
}
// Who is doing this, for "Taken by": the name part of the signed-in email, or You in the demo.
const myName = () => state.data.demo ? 'You' : (session()?.email || '').split('@')[0].slice(0, 40) || 'Someone';
async function markTodo(x, st) {
  const by = myName(), at = Math.floor(Date.now() / 1000);
  const fix = st === 'done' && x.checks?.length ? await askFix(x) : null;
  if (st === 'done' && x.checks?.length && !fix) return false;
  await saveTodo(state.data, x.key, st ? { state: st, by, at, l: x.l } : null);
  if (fix) await saveList(state.data, 'fixes', [{ id: `${x.serial}-${at}`, key: x.key, serial: x.serial, checks: x.checks, l: x.l, what: fix.what, note: fix.note, by, at }, ...(state.data.settings.fixes || [])]);
  await logActivity(state.data, `${st === 'taken' ? 'Took on' : st === 'done' ? 'Done' : 'Put back'}: ${x.title}${fix ? `. ${fix.what}${fix.note ? `: ${fix.note}` : ''}` : ''}`, x.subject || null);
  say(st === 'taken' ? 'Taken. Everyone on the site sees it is yours.' : fix ? 'Marked done. Halberd checks the fix over the next day of running.' : st === 'done' ? 'Marked done. It comes back if it gets worse.' : 'Put back on the list.');
  return true;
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
  const todo = todoItems(), jobs = jobRows().filter(j => j.p.status !== 'done').slice(0, 3);
  const next = state.robots.map(r => ({ r, s: serviceOf(r) })).filter(x => x.s?.dueAt).sort((a, b) => a.s.dueAt - b.s.dueAt)[0];
  const hr = +new Date(end * 1000).toLocaleString('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' });
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const setup = setupSteps(), left = setup.filter(x => !x.done).length;
  page(`<div class="hhead"><h1>${esc(hello)}</h1><p class="lead">${esc(d.name)}, data to ${esc(when(end * 1000))}.</p>${trialNote()}</div>
<div class="hscore"><p class="small muted">Each of the last 7 days, and the week against the 7 days before. <a href="#/scorecard">Scorecard</a></p>${scoreTiles(7, { spark: true })}</div>
${left && !setupHidden() ? `<div class="cards"><div class="sguide">${setupHtml(setup, { hide: true })}</div></div>` : ''}
<div id="hout">${outputSection()}</div>
<div class="sechead"><h2 class="plainh">Work</h2></div>
<div class="cards c21"><div><h2>To do</h2>${todo.length ? `<ul class="todo">${todo.slice(0, 3).map((x, k) => `<li class="${x.l}${x.mark?.state === 'taken' ? ' taken' : ''}"><a href="${x.href}"><span class="tdmark">${x.l === 'task' ? '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="14" height="14"/></svg>' : mark(x.l)}</span><span class="tdtext"><b>${esc(x.title)}</b>${x.pay ? `<span class="small muted">${esc(x.pay)}</span>` : ''}${x.mark?.state === 'taken' ? `<span class="small tdby">Taken by ${esc(x.mark.by)}, ${esc(when(x.mark.at * 1000))}</span>` : ''}</span><span class="tdgo">${esc(x.go)}</span></a>${x.key ? `<span class="tdacts">${x.mark?.state === 'taken' ? `<button type="button" class="linkbtn" data-todo="${k}" data-st="">Put back</button>` : `<button type="button" class="linkbtn" data-todo="${k}" data-st="taken">Take it</button>`}<button type="button" class="linkbtn" data-todo="${k}" data-st="done">Done</button></span>` : ''}</li>`).join('')}</ul>${todo.length > 3 ? `<p class="small muted">${todo.length - 3} more on the <a href="#/robots">Robots</a> page.</p>` : ''}` : '<p class="result">Nothing to do. Every robot is at its normal, and every job is on time.</p>'}${fixesMini()}</div>
<div><h2>Jobs</h2>${jobs.length ? `<ul class="jobmini">${jobs.map(j => `<li><a href="#/job/${encodeURIComponent(j.job.id)}"><span><b>${esc(j.job.name)}</b> <span class="muted small">${esc(j.job.customer || '')}</span></span><span class="jst ${j.p.status}">${esc(j.p.note)}</span></a>${progressBar(j.p)}<span class="small muted">${num(j.p.made)} of ${num(j.p.qty)}${j.p.eta ? `, done about ${esc(dayOf(j.p.eta))}` : ''}${j.p.due ? `, due ${esc(dayOf(j.p.due))}` : ''}</span></li>`).join('')}</ul>` : '<p class="small muted">No open jobs. Add a customer order and Halberd tracks it from the robot\'s own count.</p>'}
<p class="cardfoot"><a class="btn secondary" href="#/jobs">${jobs.length ? 'All jobs' : 'Add a job'}</a></p></div></div>
<div class="sechead"><h2 class="plainh">This week</h2></div>
<div class="cards c3"><div><h2>Wins this week</h2>${w.length ? `<ul class="wins">${w.map(x => `<li><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg><span><b>${esc(x.title)}</b><span class="small muted">${esc(x.detail)}</span></span></li>`).join('')}</ul>` : '<p class="small muted">Wins show here as the weeks build up: a best shift, more parts than last week, days without a safety stop.</p>'}</div>
<div><h2>Next service</h2>${next ? `<p><b>${esc(nameOf(next.r))}</b>, ${next.s.overdue ? 'overdue' : `about ${esc(dayOf(next.s.dueAt))}`}</p><p class="small muted">${num(next.s.used)} of ${num(next.s.everyHours)} hours switched on since the last one.</p>` : '<p class="small muted"><a href="#/settings">Add your service interval</a> and the next due date shows here.</p>'}</div>
${trial ? `<div><h2>Since Halberd started</h2><p class="small muted">Week ${trial.week}, from ${esc(dayOf(trial.start))}.</p><ul class="hlist">${trialLines(trial).map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="small cardfoot"><a href="#/trial">Trial scorecard</a></p></div>` : `<div><h2>Tools</h2><ul class="hlinks"><li><a href="#/shifts">Sign off a shift</a></li><li><a href="#/handover">Shift handover sheet</a></li><li><a href="#/why">Why the program stopped</a></li><li><a href="#/explore">Explore your data</a></li><li><a href="#/notes">Notes from the floor</a></li><li><a href="#/tv">Shop-floor TV board</a></li><li><a href="#/apps">All apps and connections</a></li></ul></div>`}</div>
<div class="cards ${trial ? 'c2' : 'c1'}"><div><h2>What happened</h2>${happenedHtml(5)}<p class="small cardfoot"><a href="#/timeline">See the timeline</a></p></div>
${trial ? `<div><h2>Tools</h2><ul class="hlinks"><li><a href="#/shifts">Sign off a shift</a></li><li><a href="#/handover">Shift handover sheet</a></li><li><a href="#/why">Why the program stopped</a></li><li><a href="#/explore">Explore your data</a></li><li><a href="#/notes">Notes from the floor</a></li><li><a href="#/tv">Shop-floor TV board</a></li><li><a href="#/apps">All apps and connections</a></li></ul></div>` : ''}</div>`, 'home', 'wide');
  document.querySelectorAll('[data-todo]').forEach(b => b.onclick = () => busy(b, async () => { if (await markTodo(todo[+b.dataset.todo], b.dataset.st || null)) homePage(); }));
  bindRail();
  if ($('hideSetup')) $('hideSetup').onclick = () => { try { localStorage.setItem(setupKey(), '1'); } catch {} homePage(); say('Setup guide hidden. Settings still has every step.'); };
  renderShell();
}
// The output panel on Home: one period at a time (picked at its top), with the total against the period before, the
// parts over time, the breakdown into good and scrap, the split by shift and the robots that ran longest.
const homeView = { period: 'today' };
const PERIODS = { today: 'Today', yesterday: 'Yesterday', 7: 'Last 7 days', 30: 'Last 30 days' };
function periodSpan(p) {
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
  const parts = partsBetween(out.hours, sp.from, sp.to, n), first = Math.min(...out.hours.map(h => Date.parse(h.periodFrom) / 1000));
  const prev = first <= sp.prev[0] + 3600 ? partsBetween(out.hours, sp.prev[0], sp.prev[1], n) : null;
  const delta = prev ? `<span class="delta ${parts >= prev ? 'up' : 'down'}">${parts >= prev ? '+' : '−'}${Math.abs(Math.round((parts / prev - 1) * 100))}%</span> against ${esc(sp.vs)} (${num(prev)} parts)` : `Nothing to set it against yet: no data for ${esc(sp.vs)}.`;
  const hm = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const dd = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' });
  const bs = sp.step === 'hour'
    ? Array.from({ length: 24 }, (_, k) => { const a = sp.from + k * 3600, v = a < sp.to ? partsBetween(out.hours, a, Math.min(sp.to, a + 3600), n) : null;
        return { parts: v, tip: `${hm(a)}, ${v == null ? 'still to come' : `${num(v)} parts`}`, tick: k % 6 === 0 ? hm(a) : '' }; })
    : Array.from({ length: sp.days }, (_, k) => { const a = dayStartOf(sp.from + k * 86400 + 43200), b = Math.min(sp.to, dayStartOf(a + 86400 + 43200)), v = partsBetween(out.hours, a, b, n);
        return { parts: v, tip: `${dd(a)}, ${num(v)} parts`, tick: k === 0 || k === sp.days - 1 || (sp.days > 7 && k === sp.days >> 1) ? new Date(a * 1000).toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'short' }) : '' }; });
  const q = signedOff(state.data.settings.signoffs, sp.from, sp.to);
  // Parts by shift, from each cycle's start hour; cycles outside every shift go under "Outside shifts".
  const by = new Map();
  if (site.shifts.length) for (const s of cycleStarts(out.hours, sp.from, sp.to)) { const at = shiftAt(Math.floor(s / 3600) * 3600, site), k = at ? site.shifts[at.shift].name : 'Outside shifts'; by.set(k, (by.get(k) || 0) + n); }
  const shifts = [...by].sort((a, b) => b[1] - a[1]), hrs = (sp.to - sp.from) / 3600;
  const run = state.robots.map(r => ({ r, h: r.hours.filter(h => { const a = Date.parse(h.periodFrom) / 1000; return a >= sp.from && a < sp.to; })
    .reduce((t, h) => t + (h.summary?.productiveShare || 0) * (h.summary?.poweredMinutes || 0) / 60, 0) })).sort((a, b) => b.h - a.h).slice(0, 3);
  return `<div class="sechead"><h2 class="plainh">Output</h2><label class="rpick">Period <select id="homePeriod">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}"${k === String(p) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
<div class="cards c211"><div><h2>Parts made</h2><div class="rtot"><span class="hbig">${num(parts)}</span><span class="hunit">parts</span>${ep ? `<span class="rval">${eur(parts * ep)}</span>` : ''}</div>
<p class="small">${delta}</p>
${bs.some(b => b.parts) ? railBars(bs, `Parts made each ${sp.step}, ${PERIODS[p].toLowerCase()}`, { W: 600, H: 170 }) : '<p class="small muted">No parts counted in this period.</p>'}
<p class="small muted cardfoot">Counted at ${esc(nameOf(out))}, the last robot on the line${n > 1 ? `, ${n} parts a cycle` : ''}.${ep ? ` Valued at €${ep.toFixed(2)} a part.` : ' <a href="#/settings">Say what a part is worth</a> to see euro.'}</p></div>
<div><h2>Breakdown</h2><dl class="hkv"><dt>Counted by Halberd</dt><dd>${num(parts)}</dd>
<dt>Scrap at sign-off</dt><dd>${q ? `−${num(q.scrap)}` : '<a href="#/shifts">None yet</a>'}</dd>
<dt class="rtotal">Good parts</dt><dd class="rtotal">${num(parts - (q?.scrap || 0))}</dd></dl>
<p class="small muted cardfoot">${q ? `Scrap from ${q.shifts} shift sign-off${q.shifts === 1 ? '' : 's'} in this period.` : 'No shift signed off in this period, so no scrap is taken off.'}</p></div>
<div><h2>Where it ran</h2><h3 class="minih">By shift</h3>${!site.shifts.length ? '<p class="small muted"><a href="#/settings">Set your shifts</a> to split output by shift.</p>' : shifts.length ? `<ul class="rlist">${shifts.map(([k, v]) => `<li><span>${esc(k)}</span><b>${num(v)} <span class="small muted">${Math.round(v / parts * 100)}%</span></b></li>`).join('')}</ul>` : '<p class="small muted">No parts counted in this period.</p>'}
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
const progressBar = p => `<div class="meter ${p.status}" role="progressbar" aria-valuemin="0" aria-valuemax="${p.qty}" aria-valuenow="${p.made}" aria-label="Parts made"><span style="width:${Math.min(100, p.share * 100)}%"></span></div>`;

// ---- The event log and timelines --------------------------------------------------------------------------------
// One list of what happened on the site (engine/timeline.js), from the records Halberd already keeps plus comments.
const tlView = { kind: 'all', shown: 40 };
const tlNow = () => Math.max(dataEnd(), Math.floor(Date.now() / 1000));
function siteLog() {
  const robots = state.robots.map(r => ({ serial: r.serial, name: nameOf(r),
    stops: r._stopList ||= r.events.map(e => ({ id: e.id ?? null, at: e.at, kind: e.kind, seconds: stopStory(e).seconds })) }));
  const d = state.data;
  return eventLog({ robots, causes: d.settings.causes || {}, jobs: jobRows(), signoffs: d.settings.signoffs || [], repairs: d.repairs || {},
    alerts: d.alerts || [], activity: d.activity || [], now: tlNow(), tz: state.site.timezone })
    .concat(ruleFirings().filter(f => ruleHas(f.rule, 'note')).map(f => ({ at: f.at, kind: 'rule', subject: f.subject, where: f.subject === 'site' ? '' : f.title.split(':')[0],
      title: f.title, detail: `From the rule ${f.rule.name}${f.detail ? `. ${f.detail}` : ''}`, who: null, tone: 'note', id: `rule-${f.key}` })))
    .sort((a, b) => b.at - a.at);
}
// Draws one record's timeline into box: subject 'robot:<serial>', 'job:<id>' or 'site' (every entry, with filters).
function drawTimeline(box, subject, { where = subject === 'site' } = {}) {
  if (!box) return;
  const tz = state.site.timezone, redraw = () => drawTimeline(box, subject, { where });
  box.innerHTML = timelineHtml(timelineFor(siteLog(), subject), { subject, tz, where, kind: where ? tlView.kind : 'all', shown: tlView.shown,
    demo: !!state.data.demo, today: dayKey(tlNow(), tz) });
  box.querySelector('#tlPost').onsubmit = e => { e.preventDefault();
    busy(e.submitter, async () => { await addComment(state.data, subject, box.querySelector('#tlText').value); say('Comment posted.'); redraw(); }); };
  box.querySelectorAll('[data-tldel]').forEach(b => b.onclick = async () => {
    if (!await ask('Delete this comment? It goes from the timeline for everyone, and can\'t be undone.', 'Delete comment')) return;
    busy(b, async () => { await deleteComment(state.data, +b.dataset.tldel); say('Comment deleted.'); redraw(); }); });
  box.querySelectorAll('[data-tlkind]').forEach(b => b.onclick = () => { tlView.kind = b.dataset.tlkind; tlView.shown = 40; redraw(); });
  const more = box.querySelector('#tlMore'); if (more) more.onclick = () => { tlView.shown += 40; redraw(); };
}
function timelinePage() {
  tlView.shown = 40;
  page(`<h1>Timeline</h1>
<p class="lead">Everything that happened on this site, newest first: stops and the causes found, jobs started and done, shifts signed off, service, alerts, changes and comments.</p>
<div id="tlBox"></div>`, 'home');
  drawTimeline($('tlBox'), 'site');
}
// One job: its progress, its facts, and its timeline with comments.
function jobPage(id) {
  const row = jobRows().find(x => x.job.id === id);
  if (!row) return page('<p>That job isn\'t on this site any more. <a href="#/jobs">All jobs</a></p>', 'jobs');
  const { job, r, p } = row;
  page(`${pageHead({ back: ['#/jobs', 'All jobs'], title: job.name, sub: esc([job.customer, `${num(p.qty)} parts`].filter(Boolean).join(', ')),
    status: `<span class="badge jst ${p.status}">${esc(p.note)}</span>`,
    actions: `<button type="button" class="secondary" id="jobDel">Remove</button><button type="button" id="jobShareBtn">Share with the customer</button>` })}
<div id="jobShare" hidden></div>
<div class="recgrid"><div class="recmain">
<div><h2>Progress</h2>${progressBar(p)}
<p class="small">${num(p.made)} of ${num(p.qty)} made${p.rate ? `, ${num(p.rate)} a day over the last 3 days` : ''}.${p.status === 'behind' && p.need ? ` ${num(p.need)} a day needed to make the due date.` : ''}</p></div>
<h2>Timeline</h2><div id="tlBox"></div></div>
<aside class="recside hcell" aria-label="Job details"><h2>Details</h2><dl class="hkv">
<dt>Counted at</dt><dd>${r ? `<a href="#/robot/${encodeURIComponent(r.serial)}">${esc(nameOf(r))}</a>` : 'No robot'}</dd>
<dt>Starts</dt><dd>${esc(String(job.start || '').replace('T', ' '))} UTC</dd>
<dt>Due</dt><dd>${p.due ? esc(dayOf(p.due)) : 'None'}</dd>
<dt>${p.status === 'done' ? 'Done' : 'Done about'}</dt><dd>${p.eta ? esc(dayOf(p.eta)) : 'n/a'}</dd>
<dt>Parts a cycle</dt><dd>${ppc()}</dd></dl>
</aside></div>`, 'jobs');
  drawTimeline($('tlBox'), `job:${job.id}`);
  $('jobShareBtn').onclick = () => shareBox(job);
  $('jobDel').onclick = () => removeJobs([job], () => { location.hash = '#/jobs'; });
}

// ---- Jobs: customer orders tracked from the robot's own cycle count ----------------------------------------------
function jobRows() {
  const end = dataEnd(), out = outputRobot();
  return (state.data.settings.jobs || []).map(job => {
    const r = state.robots.find(x => x.serial === job.robot) || out;
    return { job, r, p: r ? jobProgress(job, r.hours, { now: end, partsPerCycle: ppc() }) : { made: 0, qty: +job.qty || 0, share: 0, status: 'waiting', note: 'No robot' } };
  });
}
const JOB_ORDER = { behind: 0, ontime: 1, waiting: 2, bad: 3, done: 4 };
// Removing jobs, from the list or a job's own page: asks first, notes it on each job's timeline.
async function removeJobs(list, after) {
  if (!list.length) return;
  const one = list.length === 1;
  if (!await ask(one ? `Remove ${list[0].name}? Any customer link to it stops working, and it can't be undone.` : `Remove ${list.length} jobs? Any customer links to them stop working, and it can't be undone.`, one ? 'Remove job' : `Remove ${list.length} jobs`)) return;
  const gone = new Set(list.map(j => j.id));
  await saveList(state.data, 'jobs', (state.data.settings.jobs || []).filter(x => !gone.has(x.id)), one ? `Removed job ${list[0].name}` : `Removed ${list.length} jobs: ${list.map(j => j.name).join(', ')}`.slice(0, 120), one ? `job:${list[0].id}` : null);
  say(one ? `Removed ${list[0].name}.` : `Removed ${list.length} jobs.`); after();
}
// The customer link panel for one job, opened from the list or the job's page.
function shareBox(j) {
  const box = $('jobShare'); box.hidden = false;
  box.innerHTML = `<h2>Share ${esc(j.name)} with the customer</h2>${state.data.demo ? '<p>On your own site this makes a private link to this one job: the customer sees how many parts are made, when it should be done and whether it is on time, updated every hour. They never see your robots or any other job. Links expire, and you can end them at any time.</p><p class="small muted">Not in the demo: links need a signed-in site.</p>'
    : `<p>A private link to this one job. The customer sees the job, how many parts are made, when it should be done and whether it is on time, updated every hour. Never your robots or other jobs.</p>
<div class="row inputs"><label>Link lasts <select id="jsDays"><option value="7">7 days</option><option value="30" selected>30 days</option><option value="90">90 days</option></select></label>
<button type="button" id="jsMake">Make the link</button><button type="button" class="secondary" id="jsEnd">End every link to this job</button></div><div id="jsOut"></div>`}`;
  box.scrollIntoView({ block: 'nearest' });
  if (state.data.demo) return;
  $('jsMake').onclick = () => busy($('jsMake'), async () => {
    const token = await shareJob(state.data, j.id, +$('jsDays').value), url = new URL(`shared.html#j=${token}`, location.href).href;
    $('jsOut').innerHTML = `<p class="keyonce"><b>Copy this link now.</b> It is shown once.<br><input readonly value="${esc(url)}" aria-label="Link for the customer" onclick="this.select()"></p>`;
    await logActivity(state.data, `Shared ${j.name} with the customer for ${$('jsDays').value} days`, `job:${j.id}`); });
  $('jsEnd').onclick = () => busy($('jsEnd'), async () => {
    const n = await unshareJob(state.data, j.id); say(n ? `Ended ${n} link${n === 1 ? '' : 's'} to ${j.name}.` : `${j.name} had no links.`);
    if (n) await logActivity(state.data, `Ended the customer links to ${j.name}`, `job:${j.id}`); });
}
// The views a jobs list can show, as tabs.
const JOB_VIEWS = [['open', 'Open', x => x.p.status !== 'done'], ['behind', 'Behind', x => x.p.status === 'behind'], ['done', 'Done', x => x.p.status === 'done'], ['all', 'All', () => true]];
function jobsPage() {
  const rows = jobRows().sort((a, b) => JOB_ORDER[a.p.status] - JOB_ORDER[b.p.status] || String(a.job.due || '').localeCompare(String(b.job.due || ''))), ep = eurPart();
  const open = rows.filter(x => x.p.status !== 'done'), behind = rows.filter(x => x.p.status === 'behind').length;
  const value = ep ? open.reduce((n, x) => n + (x.p.qty - x.p.made) * ep, 0) : null;
  const end = dataEnd(), day = t => new Date(t * 1000).toISOString().slice(0, 10);
  const view = state.jobView ||= 'open';
  page(`${pageHead({ title: 'Jobs', actions: '<a class="btn" href="#jobForm" id="addJobBtn">Add a job</a>' })}
<p class="lead">Customer orders, tracked from the robot's own cycle count. Halberd says when each will be done at the rate of the last 3 days, and which are behind.</p>
<div class="jsum" style="margin-bottom:16px"><div><span class="hbig">${open.length}</span><span class="hunit">open</span></div><div><span class="hbig">${behind}</span><span class="hunit">behind</span></div>${value != null ? `<div><span class="hbig">${eur(value)}</span><span class="hunit">still to make</span></div>` : ''}</div>
<div class="listframe">
<div class="listbar"><div class="viewtabs" role="group" aria-label="Show">${JOB_VIEWS.map(([k, label, f]) => `<button type="button" class="vtab" data-jview="${k}" aria-pressed="${k === view}">${label} <span class="n">${rows.filter(f).length}</span></button>`).join('')}</div>
<label class="listsearch"><span class="vh">Search jobs</span><input type="search" id="jobQ" placeholder="Search jobs and customers" value="${esc(state.jobQ || '')}"></label></div>
<div class="bulkbar" id="jobBulk" hidden><span id="jobBulkN"></span><button type="button" class="secondary small" id="jobBulkDel">Remove</button><button type="button" class="linkbtn" id="jobBulkNone">Clear</button></div>
<table class="jobtable"><thead><tr><th scope="col" class="ck"><input type="checkbox" id="jobAll" aria-label="Select every job shown"></th><th scope="col">Job</th><th scope="col">Progress</th><th scope="col">Rate</th><th scope="col">Done about</th><th scope="col">Due</th><th scope="col">Status</th><th scope="col"><span class="vh">Actions</span></th></tr></thead>
<tbody id="jobRows"></tbody></table></div>
<h2>Add a job</h2>
<form id="jobForm" class="jobform">
<label>Part or job <input name="name" required maxlength="60" placeholder="Valve bodies"></label>
<label>Customer or order <input name="customer" maxlength="60" placeholder="Order 1060"></label>
<label>Quantity <input name="qty" type="number" min="1" max="10000000" required></label>
${state.robots.length > 1 ? `<label>Counted at <select name="robot">${state.robots.map(r => `<option value="${esc(r.serial)}"${r === outputRobot() ? ' selected' : ''}>${esc(nameOf(r))}</option>`).join('')}</select></label>` : ''}
<label>Starts <input name="start" type="datetime-local" required value="${new Date((end || Date.now() / 1000) * 1000).toISOString().slice(0, 13)}:00"></label>
<label>Due <input name="due" type="date" value="${day((end || Date.now() / 1000) + 7 * 86400)}"></label>
<div class="jobbtn"><button type="submit">Add job</button></div></form>
<p class="small muted">Parts are counted from the start time, at ${ppc()} a cycle. Times are UTC. Jobs are kept with your site settings, up to 30.${state.data.demo ? ' In the demo they are kept in this browser.' : ''}</p>
<h2>Import open orders</h2>
<p class="small">A CSV or spreadsheet export from your ERP or order book: a header row with a part or name column and a quantity column, and if you have them customer or order, start and due date. Each order is counted at ${esc(outputRobot() ? nameOf(outputRobot()) : 'the last robot on the line')} from its start, or from today.</p>
<div class="row inputs"><label>File <input type="file" id="jobCsv" accept=".csv,.txt,text/csv"></label></div>
<div id="jobCsvOut"></div>
<div id="jobShare" hidden></div>`, 'jobs');
  const draw = () => {
    const q = (state.jobQ || '').trim().toLowerCase(), pick = JOB_VIEWS.find(v => v[0] === state.jobView)[2];
    const shown = rows.filter(pick).filter(x => !q || `${x.job.name} ${x.job.customer || ''}`.toLowerCase().includes(q));
    $('jobRows').innerHTML = shown.length ? shown.map(({ job, r, p }) => `<tr><td class="ck"><input type="checkbox" data-jsel="${esc(job.id)}" aria-label="Select ${esc(job.name)}"></td><td><a class="reclink" href="#/job/${encodeURIComponent(job.id)}"><b>${esc(job.name)}</b></a><span class="small muted">${esc(job.customer || '')}${r && state.robots.length > 1 ? `, ${esc(nameOf(r))}` : ''}</span></td>
<td>${progressBar(p)}<span class="small">${num(p.made)} of ${num(p.qty)}</span></td><td>${p.rate ? `${num(p.rate)} a day` : '<span class="muted">n/a</span>'}</td>
<td>${p.eta ? esc(dayOf(p.eta)) : '<span class="muted">n/a</span>'}</td><td>${p.due ? esc(dayOf(p.due)) : '<span class="muted">None</span>'}</td>
<td><span class="jst ${p.status}">${esc(p.note)}</span>${p.status === 'behind' && p.need ? `<span class="small muted">${num(p.need)} a day needed</span>` : ''}</td>
<td class="jobacts"><button type="button" class="secondary small" data-share="${esc(job.id)}" aria-label="Share ${esc(job.name)} with the customer">Share</button></td></tr>`).join('')
      : `<tr><td colspan="8" class="muted">${rows.length ? (q ? `No jobs match "${esc(q)}".` : 'No jobs in this view.') : 'No jobs yet. Add your first customer order below.'}</td></tr>`;
    const sel = () => [...document.querySelectorAll('[data-jsel]:checked')].map(c => rows.find(x => x.job.id === c.dataset.jsel).job);
    const bulk = () => { const n = sel().length; $('jobBulk').hidden = !n; $('jobBulkN').textContent = `${n} selected`; $('jobAll').checked = n > 0 && n === shown.length; $('jobAll').indeterminate = n > 0 && n < shown.length; };
    document.querySelectorAll('[data-jsel]').forEach(c => c.onchange = bulk);
    $('jobAll').onchange = () => { document.querySelectorAll('[data-jsel]').forEach(c => { c.checked = $('jobAll').checked; }); bulk(); };
    $('jobBulkNone').onclick = () => { document.querySelectorAll('[data-jsel]').forEach(c => { c.checked = false; }); bulk(); };
    $('jobBulkDel').onclick = () => busy($('jobBulkDel'), () => removeJobs(sel(), jobsPage));
    document.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareBox((state.data.settings.jobs || []).find(x => x.id === b.dataset.share)));
    bulk();
  };
  document.querySelectorAll('[data-jview]').forEach(b => b.onclick = () => { state.jobView = b.dataset.jview; document.querySelectorAll('[data-jview]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); });
  $('jobQ').oninput = () => { state.jobQ = $('jobQ').value; draw(); };
  $('addJobBtn').onclick = e => { e.preventDefault(); $('jobForm').scrollIntoView({ block: 'start' }); $('jobForm').querySelector('input').focus(); };
  draw();
  $('jobCsv').onchange = async e => { const f = e.target.files[0]; if (!f) return;
    const { jobs, problems } = jobsFromCsv(await f.text(), { now: dataEnd() });
    $('jobCsvOut').innerHTML = `${jobs.length ? `<p>${jobs.length} order${jobs.length === 1 ? '' : 's'} read: ${jobs.slice(0, 5).map(j => `${esc(j.name)} (${num(j.qty)})`).join(', ')}${jobs.length > 5 ? ' and more' : ''}.</p>` : ''}
${problems.length ? `<ul class="small">${problems.slice(0, 8).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${jobs.length ? `<button type="button" id="jobCsvAdd">Add ${jobs.length} job${jobs.length === 1 ? '' : 's'}</button>` : ''}`;
    if ($('jobCsvAdd')) $('jobCsvAdd').onclick = () => busy($('jobCsvAdd'), async () => {
      const add = jobs.map((j, k) => ({ id: `j${Date.now().toString(36)}${k}`, robot: outputRobot()?.serial || '', ...j }));
      await saveList(state.data, 'jobs', [...add, ...(state.data.settings.jobs || [])], `Imported ${add.length} job${add.length === 1 ? '' : 's'} from ${f.name.slice(0, 40)}`);
      say(`Added ${add.length} job${add.length === 1 ? '' : 's'}.`); jobsPage(); }); };
  $('jobForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
    busy(e.submitter, async () => {
      const job = { id: `j${Date.now().toString(36)}`, name: String(f.get('name')).trim().slice(0, 60), customer: String(f.get('customer') || '').trim().slice(0, 60),
        qty: Math.round(+f.get('qty')), robot: f.get('robot') || outputRobot()?.serial || '', start: String(f.get('start')), due: String(f.get('due') || '') };
      const keep = (state.data.settings.jobs || []).filter((j, k, all) => k < 29 || jobRows().find(x => x.job === j)?.p.status !== 'done');
      await saveList(state.data, 'jobs', [job, ...keep], `Added job ${job.name}, ${job.qty} parts`, `job:${job.id}`);
      say(`Added ${job.name}.`); jobsPage();
    }); };

}

// ---- Shift sign-off: the team's own count of good parts and scrap, set against Halberd's, kept as the record -------
function lastShift() {
  const end = dataEnd(), out = outputRobot(); if (!out || !end) return null;
  const cur = shiftSpan(end, state.site), sp = shiftSpan(cur.from, state.site);
  return { ...sp, key: `${new Date(sp.from * 1000).toISOString().slice(0, 13)}|${sp.shift || ''}`, counted: partsBetween(out.hours, sp.from, sp.to, ppc()) };
}
const signoffFor = sp => (state.data.settings.signoffs || []).find(x => x.key === sp.key);
function shiftsPage() {
  const sp = lastShift(), tz = state.site.timezone, list = state.data.settings.signoffs || [];
  const hm = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const done = sp && signoffFor(sp);
  page(`<h1>Shift sign-off</h1>
<p class="lead">At the end of each shift, enter the good parts and scrap your team counted. Halberd sets them against the robot's own count, and the sign-offs become the record you can export.</p>
${sp ? `<h2>${esc(sp.shift || 'Last 8 hours')}, ${esc(dayOf(sp.from))}, ${esc(hm(sp.from))} to ${esc(hm(sp.to))}</h2>
<p>Halberd counted <b>${num(sp.counted)}</b> parts at ${esc(nameOf(outputRobot()))}.${done ? ` Signed off by ${esc(done.by || 'the team')}: ${num(done.good)} good, ${num(done.scrap)} scrap.` : ''}</p>
<form id="soForm" class="jobform">
<label>Good parts <input name="good" type="number" min="0" max="1000000" required value="${done ? done.good : ''}"></label>
<label>Scrap <input name="scrap" type="number" min="0" max="1000000" value="${done ? done.scrap : 0}"></label>
<label>Signed by <input name="by" maxlength="40" value="${esc(done?.by || '')}" placeholder="Name or initials"></label>
<label class="wide">Note for the next shift <input name="note" maxlength="140" value="${esc(done?.note || '')}" placeholder="Changed the gripper pads on cell 3"></label>
<div class="jobbtn"><button type="submit">${done ? 'Update sign-off' : 'Sign off the shift'}</button></div></form>` : '<p class="muted">No data yet. Sign-offs start once a robot sends its first hour.</p>'}
<h2>Signed-off shifts</h2>
<div class="listframe"><table class="jobtable"><thead><tr><th scope="col">Shift</th><th scope="col">Good</th><th scope="col">Scrap</th><th scope="col">Yield</th><th scope="col">Halberd counted</th><th scope="col">Gap</th><th scope="col">Signed by</th></tr></thead>
<tbody>${list.length ? list.map(x => { const c = signoffCheck(x, x.counted);
  return `<tr><td><b>${esc(x.shift || 'Shift')}</b><span class="small muted">${esc(dayOf(x.from))}${x.note ? `. ${esc(x.note)}` : ''}</span></td><td>${num(c.good)}</td><td>${num(c.scrap)}</td><td>${c.yield == null ? 'n/a' : `${(c.yield * 100).toFixed(1)}%`}</td><td>${num(x.counted)}</td><td>${c.gap ? `${c.gap > 0 ? '+' : '−'}${num(Math.abs(c.gap))}` : '0'}</td><td>${esc(x.by || '')}</td></tr>`; }).join('') : '<tr><td colspan="7" class="muted">No shifts signed off yet.</td></tr>'}</tbody></table></div>
<p><button type="button" class="secondary" id="soCsv"${list.length ? '' : ' disabled'}>Download as CSV</button></p>
<p class="small muted">A gap means the team's count and the robot's differ: parts made by hand, a double count, or cycles that made no part. Up to 60 sign-offs are kept with your site settings.</p>`, 'reports');
  if ($('soForm')) $('soForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
    busy(e.submitter, async () => {
      const entry = { key: sp.key, shift: sp.shift, from: sp.from, to: sp.to, counted: sp.counted, good: Math.round(+f.get('good') || 0), scrap: Math.round(+f.get('scrap') || 0),
        by: String(f.get('by') || '').trim().slice(0, 40), note: String(f.get('note') || '').trim().slice(0, 140), at: Math.floor(Date.now() / 1000) };
      await saveList(state.data, 'signoffs', [entry, ...list.filter(x => x.key !== sp.key)], `Signed off the ${sp.shift || ''} shift of ${dayOf(sp.from)}: ${entry.good} good, ${entry.scrap} scrap`.replace('  ', ' '));
      say(`Signed off the ${sp.shift || ''} shift.`.replace('  ', ' ')); shiftsPage();
    }); };
  $('soCsv').onclick = () => {
    const q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const rows = [['shift', 'from_utc', 'to_utc', 'good', 'scrap', 'halberd_count', 'gap', 'signed_by', 'note'],
      ...list.map(x => [x.shift || '', new Date(x.from * 1000).toISOString(), new Date(x.to * 1000).toISOString(), x.good, x.scrap, x.counted, x.good + x.scrap - x.counted, x.by || '', x.note || ''])];
    downloadFile('halberd-shift-signoffs.csv', rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n', 'text/csv');
  };
}

// ---- Analytics: one period, against one comparison, in a fixed set of views ------------------------------------
// Overview here; the scorecard, explore, the reports and the shop-floor board sit beside it as tabs.
const anView = { period: '7', cmp: true };
// The hour or day buckets of a span, and the same buckets moved back by `back` seconds (whole days kept on local midnights).
function bucketsOf(sp, back = 0) {
  const tz = state.site.timezone, D = 86400;
  const hm = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const dm = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'short' });
  if (sp.step === 'hour') return Array.from({ length: 24 }, (_, k) => { const a = sp.from + k * 3600 - back;
    return { a, b: Math.min(sp.to - back, a + 3600), live: a + back < sp.to, label: hm(a), tick: k % 4 === 0 }; });
  return Array.from({ length: sp.days }, (_, k) => { const a = dayStartOf(sp.from + k * D - back + 43200), b = Math.min(sp.to - back, dayStartOf(a + D + 43200));
    return { a, b, live: true, label: new Date(a * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }), tick: k === 0 || k === sp.days - 1 || k % Math.ceil(sp.days / 5) === 0, short: dm(a) }; });
}
// Parts by shift at the output robot, from each cycle's start hour.
function shiftSplit(from, to) {
  const site = state.site, n = ppc(), by = new Map();
  for (const s of cycleStarts(outputRobot().hours, from, to)) { const at = shiftAt(Math.floor(s / 3600) * 3600, site), k = at ? site.shifts[at.shift].name : 'Outside shifts'; by.set(k, (by.get(k) || 0) + n); }
  return [...by].sort((a, b) => b[1] - a[1]);
}
// Hours each robot's program ran in [from, to), from the hourly summaries.
const runHours = (r, from, to) => r.hours.filter(h => { const a = Date.parse(h.periodFrom) / 1000; return a >= from && a < to; })
  .reduce((t, h) => t + (h.summary?.productiveShare || 0) * (h.summary?.poweredMinutes || 0) / 60, 0);
function anLine(cur, cmp, bs, names) {
  const W = 720, H = 230, L = 48, R = 12, T = 12, B = 28, vals = [...cur, ...(cmp || [])].filter(v => v != null), max = Math.max(1, ...vals);
  const nice = (() => { const e = 10 ** Math.floor(Math.log10(max)), m = max / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; })();
  const X = i => L + (bs.length < 2 ? 0 : i / (bs.length - 1)) * (W - L - R), Y = v => T + (1 - v / nice) * (H - T - B);
  const poly = (v, cls) => { const pts = v.map((x, i) => x == null ? null : `${X(i).toFixed(1)},${Y(x).toFixed(1)}`).filter(Boolean); return pts.length > 1 ? `<polyline class="${cls}" points="${pts.join(' ')}"/>` : ''; };
  const grid = [0, 0.5, 1].map(f => `<line x1="${L}" x2="${W - R}" y1="${Y(nice * f)}" y2="${Y(nice * f)}"${f ? ' class="g"' : ''}/><text x="${L - 8}" y="${Y(nice * f) + 4}" text-anchor="end">${num(nice * f)}</text>`).join('');
  const ticks = bs.map((b, i) => b.tick ? `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(b.short || b.label)}</text>` : '').join('');
  const hits = bs.map((b, i) => `<rect x="${(X(i) - (W - L - R) / bs.length / 2).toFixed(1)}" y="0" width="${((W - L - R) / bs.length).toFixed(1)}" height="${H - B}" fill="transparent"><title>${esc(b.label)}: ${cur[i] == null ? 'still to come' : `${num(cur[i])} parts`}${cmp ? `, ${names[1]} ${cmp[i] == null ? 'no data' : num(cmp[i])}` : ''}</title></rect>`).join('');
  const last = cur.reduce((k, v, i) => v == null ? k : i, -1);
  return `<p class="anlegend"><span><i class="lc"></i>${esc(names[0])}</span>${cmp ? `<span><i class="lp"></i>${esc(names[1])}</span>` : ''}</p>
<svg class="anline" viewBox="0 0 ${W} ${H}" role="img" aria-label="Parts made each ${bs.length === 24 ? 'hour' : 'day'}, ${esc(names[0])}${cmp ? ` against ${esc(names[1])}` : ''}">${grid}${ticks}${cmp ? poly(cmp, 'lp') : ''}${poly(cur, 'lc')}${last >= 0 ? `<circle class="lc" cx="${X(last).toFixed(1)}" cy="${Y(cur[last]).toFixed(1)}" r="3.5"/>` : ''}${hits}</svg>`;
}
function analyticsPage() {
  if (!state.robots.length) return page(`<h1>Periods</h1><p>Periods start once a robot has sent its first hour.</p>`, 'reports');
  const sp = periodSpan(anView.period), out = outputRobot(), n = ppc(), ep = eurPart(), tz = state.site.timezone, D = 86400;
  const first = Math.min(...state.robots.flatMap(r => r.hours.length ? [Date.parse(r.hours[0].periodFrom) / 1000] : [Infinity]));
  const back = sp.from - sp.prev[0], hasCmp = anView.cmp && first <= sp.prev[0] + 3600;
  const dd = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' });
  const name = (a, b) => sp.step === 'hour' ? dd(a) : `${dd(a)} to ${dd(b - 1)}`;
  const names = [name(sp.from, sp.to), name(sp.prev[0], sp.prev[1])];
  const now = scoreSpan(state.robots, sp.from, sp.to, { factory: true }), before = hasCmp ? scoreSpan(state.robots, sp.prev[0], sp.prev[1], { factory: true }) : null;
  const bs = bucketsOf(sp), bp = bucketsOf(sp, back);
  const cur = bs.map(b => b.live ? partsBetween(out.hours, b.a, b.b, n) : null), cmp = hasCmp ? bp.map(b => b.a >= first - 3600 ? partsBetween(out.hours, b.a, b.b, n) : null) : null;
  const daily = bs.map(b => b.live ? scoreSpan(state.robots, b.a, b.b, { factory: true }) : null);
  const KEYS = ['output', 'uptime', 'oee', 'downtimeCost'];
  const raw = (k, h) => !h ? null : k === 'output' ? h.output : k === 'downtimeCost' ? (h.downtimeCost ?? h.lostHours) : h[k];
  const spark = k => { const v = daily.map(h => raw(k, h)), ok = v.filter(x => x != null); if (ok.length < 2) return '';
    const lo = Math.min(...ok), hi = Math.max(...ok), W = 120, H = 26, X = i => 1 + i / (v.length - 1) * (W - 4), Y = x => H - 3 - (hi > lo ? (x - lo) / (hi - lo) : 0.5) * (H - 6);
    return `<svg class="kspark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${v.map((x, i) => x == null ? null : `${X(i).toFixed(1)},${Y(x).toFixed(1)}`).filter(Boolean).join(' ')}"/></svg>`; };
  const q = signedOff(state.data.settings.signoffs, sp.from, sp.to), qp = hasCmp ? signedOff(state.data.settings.signoffs, sp.prev[0], sp.prev[1]) : null;
  const good = now.output - (q?.scrap || 0), goodP = before ? before.output - (qp?.scrap || 0) : null;
  const chg = (a, b, lowGood = false) => { if (a == null || b == null || !b) return '<span class="muted">n/a</span>'; const v = (a / b - 1) * 100;
    if (Math.abs(v) < 0.5) return '<span class="delta flat">level</span>'; return `<span class="delta ${(v > 0) !== lowGood ? 'up' : 'down'}">${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))}%</span>`; };
  const rows = [['Counted by Halberd', num(now.output), chg(now.output, before?.output)],
    ['Scrap at sign-off', q ? `−${num(q.scrap)}` : 'None', q && qp ? chg(q.scrap, qp.scrap, true) : '<span class="muted">n/a</span>'],
    ['Good parts', num(good), chg(good, goodP), true],
    ...(ep ? [['Value of good parts', eur(good * ep), chg(good, goodP)]] : []),
    ['Parts not made in planned downtime', now.lostParts != null ? num(now.lostParts) : 'n/a', chg(now.lostParts, before?.lostParts, true)],
    ...(now.downtimeCost != null ? [['Downtime cost', eur(now.downtimeCost), chg(now.downtimeCost, before?.downtimeCost, true)]] : [])];
  const shifts = state.site.shifts.length ? shiftSplit(sp.from, sp.to) : null;
  const robots = state.robots.map(r => ({ r, p: partsBetween(r.hours, sp.from, sp.to, n), h: runHours(r, sp.from, sp.to) }));
  const hrs = (sp.to - sp.from) / 3600, total = now.output || 1;
  const list = items => items.length ? `<ul class="rlist">${items.map(([a, s, v]) => `<li><span>${a}<span class="small muted">${esc(s)}</span></span><b>${esc(v)}</b></li>`).join('')}</ul>` : '<p class="small muted">Nothing counted in this period.</p>';
  page(`
${pageHead({ title: 'Periods', sub: `${state.data.name}, data to ${when(dataEnd() * 1000)}. Parts are counted at ${nameOf(out)}, the last robot on the line.`,
    actions: `<div class="anpick"><label>Period <select id="anPeriod">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}"${k === String(anView.period) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
<label>Compare with <select id="anCmp"><option value="1"${anView.cmp ? ' selected' : ''}>${esc(sp.vs[0].toUpperCase() + sp.vs.slice(1))}</option><option value="0"${anView.cmp ? '' : ' selected'}>No comparison</option></select></label></div>` })}
${anView.cmp && !hasCmp ? `<p class="small muted">No data yet for ${esc(sp.vs)}, so nothing is compared.</p>` : ''}
<div class="kpis k4">${KEYS.map(k => { const d = before ? scoreDelta(now, before, k) : ''; return `<a href="#/scorecard/${k}" class="kpi kc ksc" data-tip="${esc(HEADLINE[k].how)}"><span class="kv">${esc(scoreVal(k, now))}</span><span class="kk">${esc(HEADLINE[k].label)}</span>${spark(k)}${d ? `<span class="ks">${deltaLine(d)}</span>` : ''}</a>`; }).join('')}</div>
<div class="cards c21 angrid"><div><h2>Parts over time</h2><p class="anbig"><span class="hbig">${num(now.output)}</span><span class="hunit">parts</span>${ep ? `<span class="hunit">${eur(now.output * ep)}</span>` : ''}</p>${anLine(cur, cmp, bs, names)}</div>
<div><h2>Parts breakdown</h2><table class="antable"><thead><tr><th scope="col">Measure</th><th scope="col">${esc(PERIODS[anView.period])}</th><th scope="col">${hasCmp ? 'Change' : ''}</th></tr></thead><tbody>${rows.map(([k, v, c, tot]) => `<tr${tot ? ' class="tot"' : ''}><th scope="row">${esc(k)}</th><td>${esc(v)}</td><td>${hasCmp ? c : ''}</td></tr>`).join('')}</tbody></table>
<p class="small muted">${q ? `Scrap from ${q.shifts} shift sign-off${q.shifts === 1 ? '' : 's'}.` : '<a href="#/shifts">Sign off shifts</a> to take scrap off the count.'}${ep ? ` Valued at €${ep.toFixed(2)} a part.` : ''}</p></div></div>
<div class="cards c3 an3"><div><h2>Parts by shift</h2>${shifts ? list(shifts.map(([k, v]) => [esc(k), `${Math.round(v / total * 100)}% of the parts`, num(v)])) : '<p class="small muted"><a href="#/settings">Set your shifts</a> to split output by shift.</p>'}</div>
<div><h2>Cycles by robot</h2>${list(robots.map(x => [`<a href="#/robot/${encodeURIComponent(x.r.serial)}">${esc(nameOf(x.r))}</a>`, x.r === out ? 'counted as finished parts' : 'cycles times parts a cycle', num(x.p)]))}</div>
<div><h2>Running time by robot</h2>${list([...robots].sort((a, b) => b.h - a.h).map(x => [`<a href="#/robot/${encodeURIComponent(x.r.serial)}">${esc(nameOf(x.r))}</a>`, `${Math.round(x.h / hrs * 100)}% of the period`, `${x.h.toFixed(1)} h`]))}</div></div>`, 'reports', 'wide');
  $('anPeriod').onchange = e => { anView.period = e.target.value; analyticsPage(); $('anPeriod').focus(); };
  $('anCmp').onchange = e => { anView.cmp = e.target.value === '1'; analyticsPage(); $('anCmp').focus(); };
}

// ---- Money: what each robot saves while it runs, what it costs to run, and when it has paid for itself ----------
// engine/money.js does the sums. Running hours and kWh are measured; the factory enters the rest under Your figures.
const moneyView = { days: 30 };
// The demo factory's figures are made up for the demo and say so on the page.
const DEMO_MONEY_FIGS = [{ price: 58000, since: '2025-03-03', people: 0.5, runEurPerMonth: 150 }, { price: 64000, since: '2025-09-15', people: 0.5, runEurPerMonth: 150 }, { price: 72000, since: '2026-04-06', people: 0.5, runEurPerMonth: 180 }];
function moneyFigs() {
  const m = state.data.settings.money;
  if (m || !state.data.demo) return m || { robots: {} };
  return { labourEurPerHour: 32, robots: Object.fromEntries(state.robots.map((r, k) => [r.serial, DEMO_MONEY_FIGS[k % DEMO_MONEY_FIGS.length]])) };
}
// Gained from fixes: each fix someone marked done, Halberd's check of it and the parts it measured against before.
function fixesCard() {
  const list = fixList().sort((a, b) => b.at - a.at), ep = eurPart();
  const rows = list.map(f => ({ f, r: state.robots.find(y => y.serial === f.serial), c: fixCheck(f) }));
  const held = rows.filter(x => (x.c.status === 'fixed' || x.c.status === 'better') && x.c.gain > 0), parts = held.reduce((n, x) => n + x.c.gain, 0);
  return `<div class="cards c21 moneycards"><div><h2 id="fixes">Gained from fixes</h2>
${list.length ? `<p class="fixtot"><span class="kpiv">${ep ? esc(eur(parts * ep)) : `${num(parts)} parts`}</span><span class="small muted">${ep ? `${num(parts)} more parts, ` : ''}from ${held.length} fix${held.length === 1 ? '' : 'es'} that held, measured in the running hours after each one</span></p>
<div class="tablewrap"><table class="antable fixtable stack-sm"><tr><th scope="col">Robot</th><th scope="col">Done</th><th scope="col">What was done</th><th scope="col">Halberd's check</th><th scope="col">Parts gained</th></tr>
${rows.map(({ f, r, c }) => `<tr><th scope="row"><a href="#/robot/${encodeURIComponent(f.serial)}">${esc(nameOf(r))}</a><span class="small muted">${esc(f.checks.join(', '))}</span></th><td data-label="Done">${esc(dayOf(f.at))}<span class="small muted">by ${esc(f.by)}</span></td><td data-label="What was done">${esc(f.what)}${f.note ? `<span class="small muted">${esc(f.note)}</span>` : ''}</td><td data-label="Halberd's check">${fixStatus(c)}${c.checks?.[0]?.detail && c.status !== 'fixed' ? `<span class="small muted">${esc(c.checks[0].detail.split('. ')[0])}</span>` : ''}</td><td data-label="Parts gained">${c.status === 'checking' || c.gain == null ? '<span class="muted">Not yet</span>' : c.gain > 0 ? `<b>${num(c.gain)}</b>${ep ? ` <span class="small muted">${esc(eur(c.gain * ep))}</span>` : ''}` : '<span class="muted">None measured</span>'}</td></tr>`).join('')}
</table></div>` : '<p class="small muted">No fixes yet. When you mark a robot\'s to-do done on Home, say what you did, and Halberd checks the fix here.</p>'}</div>
<div><h2>How a fix is checked</h2>
<dl class="defs">
<dt>Halberd's check</dt><dd>Measured. The signal that raised the to-do, such as grip time, over the first 48 running hours after the fix, against the robot's own normal. It needs 24 running hours before it says anything.</dd>
<dt>Fixed, checked</dt><dd>The signal is back to normal. Better, still flagged means it came down but not all the way. Still high puts the to-do back on Home.</dd>
<dt>Parts gained</dt><dd>Measured. Parts made in those running hours after the fix, less the parts made in the same number of running hours just before it. Other changes in that time count too, so read it as a guide.</dd>
${ep ? `<dt>Worth</dt><dd>Worked out. Parts gained times what a part is worth (€${ep.toFixed(2)}, from Settings).</dd>` : ''}
</dl></div></div>`;
}
// A figure in the Money strip, in the same shape as kpi() in command.js: number, label, (i) for how it is worked out.
const moneyFig = (k, v, sub, how) => `<div class="kpi kc plain"><p class="kv">${v}</p><p class="kk">${esc(k)}</p>${how ? `<button type="button" class="qtip kq" data-tip="${esc(how)}" aria-label="How ${esc(k)} is worked out">i</button>` : ''}${sub ? `<p class="ks">${sub}</p>` : ''}</div>`;
const basisTag = b => `<span class="basis b-${b}">${b[0].toUpperCase()}${b.slice(1)}</span>`;
function moneyPage() {
  if (!state.robots.length) return page(`<h1>Money</h1><p>Money starts once a robot has sent its first hour.</p>`, 'reports');
  const figs = moneyFigs(), end = dataEnd(), D = 86400, first = Math.min(...state.robots.flatMap(r => r.hours.length ? [Date.parse(r.hours[0].periodFrom) / 1000] : [Infinity]));
  const from = moneyView.days === 'all' ? first : Math.max(first, end - moneyView.days * D), days = (end - from) / D;
  const site = { labourEurPerHour: figs.labourEurPerHour, eurPerKwh: +state.data.settings.priceEurPerKwh || null };
  const rows = state.robots.map(r => ({ r, x: robotMoney(r.hours, { from, to: end, fig: figs.robots?.[r.serial] || {}, site, partsPerCycle: ppc(), now: end }) }));
  const tot = siteMoney(rows.map(y => y.x)), e = v => v == null ? 'n/a' : eur(v);
  const yrs = v => v == null ? 'n/a' : v < 1 ? `${Math.max(1, Math.round(v * 12))} months` : `${v.toFixed(1)} years`;
  const mon = t => new Date(t * 1000).toLocaleDateString('en-IE', { month: 'short', year: 'numeric' });
  const paid = x => x.paybackYears == null ? `<span class="muted">${x.net != null && x.net <= 0 ? 'Not at this rate' : 'n/a'}</span>`
    : `<div class="meter${x.paidShare >= 1 ? ' done' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(x.paidShare * 100)}" aria-label="Share paid back"><span style="width:${x.paidShare * 100}%"></span></div><span class="small">${x.paidShare >= 1 ? `Paid back about ${esc(mon(x.paidBackAt))}` : `${Math.round(x.paidShare * 100)}%, about ${esc(mon(x.paidBackAt))}`}</span>`;
  const missing = [...new Set(rows.flatMap(y => y.x.missing))];
  const periodName = moneyView.days === 'all' ? `since Halberd started, ${Math.round(days)} days` : `the last ${moneyView.days} days`;
  page(`
${pageHead({ title: 'Money', sub: `What each robot saves while it runs, what it costs to run, and when it pays for itself, over ${periodName}.`,
    actions: `<div class="anpick"><label>Period <select id="moneyDays">${[[30, 'Last 30 days'], [7, 'Last 7 days'], ['all', 'Since Halberd started']].map(([k, l]) => `<option value="${k}"${String(k) === String(moneyView.days) ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>` })}
${state.data.demo && !state.data.settings.money ? '<p class="small muted">The prices, dates and labour figures here are made up for the demo factory. Change them under Your figures to try your own.</p>' : ''}
${missing.length ? `<p class="small">Add ${esc(missing.join(', '))} under <a href="#moneyFigs">Your figures</a> to see every number.</p>` : ''}
<div class="kpis k4">
${moneyFig('Labour saved', e(tot.labour), tot.runHours != null ? `${num(tot.runHours)} running hours` : '', 'Running hours times the people each robot stands in for, at your labour rate.')}
${moneyFig('Net saving', e(tot.net), '', `After energy${tot.energy != null ? ` (${eur(tot.energy)})` : ''} and running costs.`)}
${moneyFig('A year at this rate', e(tot.perYear), basisTag('estimated'), 'Estimate, if the robots keep running as they did.')}
${moneyFig('Pays back in', esc(yrs(tot.paybackYears)), tot.price ? `${eur(tot.price)} for all the robots` : 'Add what the robots cost', '')}</div>
<div class="cards moneycards"><div><h2>Robot by robot</h2>
<div class="tablewrap"><table class="antable moneytable stack-sm"><tr><th scope="col">Robot</th><th scope="col">Running hours</th><th scope="col">Labour saved</th><th scope="col">Energy</th><th scope="col">Running costs</th><th scope="col">Net saving</th><th scope="col">A year at this rate</th><th scope="col">Paid back</th></tr>
${rows.map(({ r, x }) => `<tr><th scope="row"><a href="#/robot/${encodeURIComponent(r.serial)}">${esc(nameOf(r))}</a></th><td data-label="Running hours">${num(x.runHours)}</td><td data-label="Labour saved">${e(x.labour)}</td><td data-label="Energy">${e(x.energy)}</td><td data-label="Running costs">${eur(x.other)}</td><td data-label="Net saving"><b>${e(x.net)}</b></td><td data-label="A year at this rate">${e(x.perYear)}</td><td class="mpaid" data-label="Paid back">${paid(x)}</td></tr>`).join('')}
</table></div></div></div>
${fixesCard()}
<div class="cards c21 moneycards"><div><h2 id="moneyFigs">Your figures</h2>
<p class="small muted">What only you know. Halberd measures the rest. ${state.data.demo ? 'In the demo, changes last until you reload the page.' : 'Saved for everyone on this site.'}</p>
<form id="moneyForm"><div class="formgrid"><label>An hour of the work a robot does, € <input name="labour" type="number" min="0" step="0.5" value="${figs.labourEurPerHour ?? ''}" aria-describedby="labourNote"></label></div>
<p id="labourNote" class="small muted">What an hour of a person doing that job costs you: wage, employer's PRSI and pension. Electricity is taken from Settings (${state.data.settings.priceEurPerKwh ? `€${(+state.data.settings.priceEurPerKwh).toFixed(2)} a kWh` : '<a href="#/settings">not set yet</a>'}).</p>
<div class="tablewrap"><table class="stack-sm"><tr><th>Robot</th><th>What the cell cost, €</th><th>Went in</th><th>People's work it does</th><th>Other running costs, € a month</th></tr>
${state.robots.map(r => { const f = figs.robots?.[r.serial] || {}, s = esc(r.serial); return `<tr><td data-label="Robot">${esc(nameOf(r))}</td><td data-label="What the cell cost, €"><input name="price_${s}" type="number" min="0" step="100" value="${f.price ?? ''}" aria-label="What ${esc(nameOf(r))} cost"></td>
<td data-label="Went in"><input name="since_${s}" type="date" value="${esc(f.since || '')}" aria-label="When ${esc(nameOf(r))} went in"></td>
<td data-label="People's work it does"><input name="people_${s}" type="number" min="0" step="0.5" value="${f.people ?? ''}" aria-label="People's work ${esc(nameOf(r))} does"></td>
<td data-label="Other running costs, € a month"><input name="run_${s}" type="number" min="0" step="10" value="${f.runEurPerMonth ?? ''}" aria-label="Other running costs for ${esc(nameOf(r))}"></td></tr>`; }).join('')}</table></div>
<p class="row cardfoot"><button>Save figures</button></p></form></div>
<div><h2>How each number is worked out</h2>
<dl class="defs">
<dt>Running hours</dt><dd>Measured. The hours the robot's program was running, from its own hourly summaries.</dd>
<dt>Labour saved</dt><dd>Worked out. Running hours times the people's work it does, times what an hour of that work costs.</dd>
<dt>Energy</dt><dd>Worked out. The kWh the robot measured, times your electricity price.</dd>
<dt>Running costs</dt><dd>Entered. Your other running costs a month, for the days in the period.</dd>
<dt>Net saving</dt><dd>Worked out. Labour saved, less energy and running costs.</dd>
<dt>A year at this rate</dt><dd>Estimate. The net saving for the period, scaled to 365 days. It assumes the robot keeps running as it did.</dd>
<dt>Paid back</dt><dd>Estimate. What the cell cost over a year at this rate, counted from the day it went in. Before Halberd was connected, it assumes the robot ran as it does now.</dd>
</dl></div></div>`, 'reports', 'wide');
  $('moneyDays').onchange = ev => { moneyView.days = ev.target.value === 'all' ? 'all' : +ev.target.value; moneyPage(); $('moneyDays').focus(); };
  $('moneyForm').onsubmit = ev => { ev.preventDefault(); const f = new FormData(ev.target), n = k => f.get(k) === '' ? undefined : +f.get(k);
    const money = { labourEurPerHour: n('labour'), robots: {} };
    for (const r of state.robots) { const x = { price: n(`price_${r.serial}`), since: f.get(`since_${r.serial}`) || undefined, people: n(`people_${r.serial}`), runEurPerMonth: n(`run_${r.serial}`) };
      for (const k of Object.keys(x)) if (x[k] === undefined || Number.isNaN(x[k])) delete x[k];
      if (Object.keys(x).length) money.robots[r.serial] = x; }
    if (money.labourEurPerHour === undefined) delete money.labourEurPerHour;
    busy(ev.submitter, async () => { await saveSettings(state.data, { ...state.data.settings, money }); await logActivity(state.data, 'Changed the money figures'); say('Figures saved. Money now uses them.'); moneyPage(); }); };
}

// ---- Scorecard: the five headline numbers, for the factory and each robot, with how each is worked out ----------
// One engine (engine/scorecard.js) for Home, the scorecard and its drill-downs, so a number is the same wherever it shows.
const scoreView = { days: 7 };
function scoreFor(robots, days, back = 0, { factory = false } = {}) {
  const end = dataEnd() - back * days * 86400;
  return scoreSpan(robots, end - days * 86400, end, { factory, check: !!back });
}
function scoreSpan(robots, from, end, { factory = false, check = false } = {}) {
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
  // Downtime for the factory is counted where output is: at the last robot on the line.
  const line = headline(tally([out], { from, to: end, cfg: state.site, partsPerCycle: ppc() }), { eurPerPart: eurPart(), eurPerStoppedHour: eurStop() });
  return { ...h, lostHours: line.lostHours, lostParts: line.lostParts, downtimeCost: line.downtimeCost };
}
const pct = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
const mtbfText = h => h.mtbf != null ? `${h.mtbf.toFixed(h.mtbf < 10 ? 1 : 0)} h` : h.mtbfAtLeast ? `no stop in ${Math.round(h.mtbfAtLeast)} h` : 'n/a';
const mttrText = h => h.mttr != null ? `${(h.mttr / 60).toFixed(1)} min` : 'n/a';
const scoreVal = (k, h) => k === 'output' ? num(h.output) : k === 'downtimeCost' ? (h.downtimeCost != null ? eur(h.downtimeCost) : h.lostHours != null ? `${num(Math.round(h.lostHours))} h` : 'n/a') : pct(h[k]);
// The change for a figure strip: "+3% on the period before", or "Level with the period before".
const deltaLine = d => d.includes('flat') ? `${d.replace('>level<', '>Level<')} with the period before` : `${d} on the period before`;
function scoreDelta(now, before, k) {
  const c = change(now, before, k); if (!c) return '';
  const v = c.points ?? c.share * 100, good = k === 'downtimeCost' ? v < 0 : v > 0;
  if (Math.abs(v) < 0.5) return '<span class="delta flat">level</span>';
  return `<span class="delta ${good ? 'up' : 'down'}">${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))}${c.points != null ? ' pts' : '%'}</span>`;
}
// The five tiles. link: each tile opens its part of the scorecard.
function scoreTiles(days, { link = true, spark = false } = {}) {
  const now = scoreFor(state.robots, days, 0, { factory: true }), before = scoreFor(state.robots, days, 1, { factory: true });
  // Spark: the same number for each of the last `days` days (24 hours each, oldest first).
  const daily = spark ? Array.from({ length: days }, (_, k) => scoreFor(state.robots, 1, days - 1 - k, { factory: true })) : [];
  const raw = (k, h) => !h ? null : k === 'output' ? h.output : k === 'downtimeCost' ? (h.downtimeCost ?? h.lostHours) : h[k];
  const line = k => { const v = daily.map(h => raw(k, h)), ok = v.filter(x => x != null); if (ok.length < 2) return '';
    const lo = Math.min(...ok), hi = Math.max(...ok), W = 96, H = 26, X = i => 1 + i / (v.length - 1) * (W - 4), Y = x => H - 3 - (hi > lo ? (x - lo) / (hi - lo) : 0.5) * (H - 6);
    const pts = v.map((x, i) => x == null ? null : [X(i), Y(x)]).filter(Boolean);
    return `<svg class="kspark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts.map(q => q.map(z => z.toFixed(1)).join(',')).join(' ')}"/><circle cx="${pts.at(-1)[0].toFixed(1)}" cy="${pts.at(-1)[1].toFixed(1)}" r="2.5"/></svg>`; };
  const sub = { output: 'parts made', uptime: 'of planned hours running, all robots', oee: now.oeeWithQuality ? 'availability, speed and quality' : 'without quality: no sign-offs yet', downtimeCost: now.downtimeCost != null ? 'of output not made in planned hours' : 'planned hours not running', utilisation: 'of all hours running' };
  // Number and label on one line, the trend line beside them, the change on a second line. What each figure means is in
  // the tile's tooltip (the whole tile is the link); only the OEE caveat stays on the tile.
  return `<div class="kpis">${Object.entries(HEADLINE).map(([k, m]) => { const d = scoreDelta(now, before, k), note = k === 'oee' && !now.oeeWithQuality ? esc(sub.oee) : '';
    return `<${link ? `a href="#/scorecard/${k}"` : 'div'} class="kpi kc ksc" data-tip="${esc(`${sub[k][0].toUpperCase()}${sub[k].slice(1)}. ${m.how}`)}"><span class="kv">${esc(scoreVal(k, now))}</span><span class="kk">${esc(m.label)}</span>${spark ? line(k) : ''}${d || note ? `<span class="ks">${[note, d && deltaLine(d)].filter(Boolean).join(', ')}</span>` : ''}</${link ? 'a' : 'div'}>`; }).join('')}</div>`;
}
function scorecardPage(focus) {
  if (!state.robots.length) return page('<h1>Scorecard</h1><p>The scorecard starts once a robot has sent its first hour.</p>', 'reports');
  const days = scoreView.days, now = scoreFor(state.robots, days, 0, { factory: true }), nowT = state.data.demo ? dataEnd() : Date.now() / 1000;
  const sts = state.robots.map(r => robotState(r, nowT)), cnt = k => sts.filter(x => x.state === k).length;
  const rows = state.robots.map(r => ({ r, h: scoreFor([r], days) }));
  const bar = (label, v, note) => `<div class="oeebar"><span>${esc(label)}</span><span class="track"><span style="width:${v == null ? 0 : Math.round(v * 100)}%"></span></span><b>${esc(pct(v))}</b><span class="small muted">${esc(note)}</span></div>`;
  const q = signedOff(state.data.settings.signoffs, dataEnd() - days * 86400, dataEnd());
  page(`${pageHead({ title: 'Scorecard', sub: `The five numbers that say how the factory is doing, for the last ${days} days against the ${days} before. Each says how it is worked out. Pick one to see it robot by robot.`,
    actions: `<div class="viewtabs" role="group" aria-label="Period">${[7, 30].map(d => `<button type="button" class="vtab" data-days="${d}" aria-pressed="${d === days}">${d} days</button>`).join('')}</div>` })}
<p class="scnow"><b>Now:</b> ${Object.keys(STATES).filter(k => cnt(k)).map(k => `${cnt(k)} ${esc(STATES[k].toLowerCase())}`).join(', ')}, of ${state.robots.length} robot${state.robots.length === 1 ? '' : 's'}.${sts.some(x => x.data === 'stale') ? ' Some data is more than 2 hours old.' : ''}</p>
${scoreTiles(days)}
<h2 id="sc-oee">OEE, part by part</h2>
<div class="oee3">${bar('Availability', now.availability, 'running hours over planned hours')}${bar('Performance', now.performance, state.site.target ? `against your ${state.site.target} s target cycle` : "against each robot's quickest quarter of cycles")}${bar('Quality', now.quality, q ? `${num(q.good)} good of ${num(q.good + q.scrap)} signed off over ${q.shifts} shift${q.shifts === 1 ? '' : 's'}` : 'no shift sign-offs in this period')}</div>
<p class="small">OEE ${esc(pct(now.oee))}${now.oeeWithQuality ? '' : ', without quality. <a href="#/shifts">Sign off shifts</a> to add it'}. The three multiply: a robot that is up 90% of the time, at 85% of its ideal speed, with 98% good parts, has an OEE of 75%.</p>
<h2 id="sc-robots">Robot by robot</h2>
<div class="tablewrap"><table class="sctable"><thead><tr><th scope="col">Robot</th><th scope="col">Status</th>${Object.entries(HEADLINE).map(([k, m]) => `<th scope="col"${k === focus ? ' class="focus"' : ''}>${esc(m.label)}</th>`).join('')}<th scope="col">MTBF</th><th scope="col">MTTR</th><th scope="col">Energy a part</th></tr></thead><tbody>
${rows.map(({ r, h }) => { const st = robotState(r, nowT); return `<tr><th scope="row"><a href="#/robot/${encodeURIComponent(r.serial)}">${esc(nameOf(r))}</a></th><td><span class="st st-${st.state}">${esc(st.label)}</span>${st.data === 'stale' ? `<br><span class="small muted">at ${esc(when(st.at * 1000))}</span>` : ''}</td>${Object.keys(HEADLINE).map(k => `<td${k === focus ? ' class="focus"' : ''}>${esc(scoreVal(k, h))}</td>`).join('')}<td>${esc(mtbfText(h))}</td><td>${esc(mttrText(h))}</td><td>${esc(h.energyCostPerPart != null ? `€${h.energyCostPerPart.toFixed(3)}` : h.kwhPerPart != null ? `${(h.kwhPerPart * 1000).toFixed(0)} Wh` : 'n/a')}</td></tr>`; }).join('')}
${(() => { const fl = state.data.fleet; if (!fl) return ''; const end = dataEnd(), from = end - days * 86400;
  return fl.robots.map(R => { const h = headline(fleetTally([{ hours: fl.hours.filter(x => x.id === R.id) }], { from, to: end, cfg: state.site }));
    return `<tr><th scope="row"><a href="#/fleet/${encodeURIComponent(R.id)}">${esc(R.id)}</a> <span class="simtag">Simulated</span></th><td><span class="small muted">${esc(R.kind === 'amr' ? 'Mobile robot' : 'Humanoid')}</span></td>${Object.keys(HEADLINE).map(k => `<td${k === focus ? ' class="focus"' : ''}>${k === 'output' ? `${num(h.output)} tasks` : k === 'downtimeCost' ? `${num(Math.round(h.lostHours))} h` : esc(scoreVal(k, h))}</td>`).join('')}<td>${esc(mtbfText(h))}</td><td>n/a</td><td>${h.kwhPerPart != null ? `${(h.kwhPerPart * 1000).toFixed(0)} Wh a task` : 'n/a'}</td></tr>`; }).join(''); })()}
</tbody></table></div>
<p class="small muted">Each robot's output is its own cycles${state.data.fleet ? ', and tasks done for a mobile robot or humanoid; uptime, utilisation and OEE count every kind of robot with the same arithmetic' : ''}. The factory's output above is counted at the last robot on the line, so it is not the sum of the rows.${eurPart() ? '' : ' <a href="#/settings/setOutput">Say what a part is worth</a> to see downtime in euro.'}</p>
<h2 id="sc-rel">Reliability and energy</h2>
<dl class="hkv screl"><dt>Safety stops</dt><dd>${num(now.safetyStops)}</dd><dt>Time between stops (MTBF)</dt><dd>${esc(mtbfText(now))}</dd><dt>Time to restart (MTTR)</dt><dd>${esc(mttrText(now))}${now.restartsSeen ? ` <span class="small muted">over ${now.restartsSeen} restart${now.restartsSeen === 1 ? '' : 's'} recorded</span>` : ''}</dd>
<dt>Energy</dt><dd>${now.energyKwh != null ? `${num(Math.round(now.energyKwh))} kWh${now.energyCost != null ? `, ${eur(now.energyCost)}` : ''}` : 'n/a'}</dd><dt>Energy cost a part</dt><dd>${now.energyCostPerPart != null ? `€${now.energyCostPerPart.toFixed(3)}` : '<a href="#/settings/setOutput">Add the price of a kWh</a>'}</dd></dl>
<p class="small muted">Across all robots. A safety stop is a protective, safeguard or emergency stop: more of them is not more safety, it usually means jams or reaches into the cell.</p>
<h2 id="sc-lost">Where the planned time went</h2>
<p>At the last robot on the line, ${num(Math.round(now.lostHours))} planned hours were not spent running${now.lostParts != null ? `: about ${num(Math.round(now.lostParts))} parts not made` : ''}${now.downtimeCost != null ? `, worth ${eur(now.downtimeCost)}` : ''}. <a href="#/why">Give the reasons</a> and the Line page shows where it went.</p>
<h2 id="sc-defs">How each number is worked out</h2>
<p class="small muted">Measured: read from the robot. Worked out: from measured data and your settings. Estimate: a value put on something that didn't happen.</p>
<div class="tablewrap"><table class="dictable"><thead><tr><th scope="col">Number</th><th scope="col">Kind</th><th scope="col">Comes from</th><th scope="col">How</th></tr></thead><tbody>
${METRICS.map(m => `<tr id="m-${m.id}"><th scope="row">${esc(m.label)}${m.unit ? ` <span class="muted small">(${esc(m.unit)})</span>` : ''}</th><td>${esc(m.kind)}</td><td>${esc(m.source)}</td><td>${esc(m.how)}</td></tr>`).join('')}
${Object.values(MEASURES).filter(m => !['Parts made', 'Energy', 'Safety stops'].includes(m.label)).map(m => `<tr><th scope="row">${esc(m.label)} <span class="muted small">(${esc(m.unit)})</span></th><td>Worked out</td><td>Robot hourly summaries</td><td>${esc(m.how)} <a href="#/explore">Explore it</a></td></tr>`).join('')}
</tbody></table></div>`, 'reports', 'scorepage');
  document.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { scoreView.days = +b.dataset.days; scorecardPage(focus); });
  if (focus) document.querySelector('.sctable')?.scrollIntoView({ block: 'center' });
}

// ---- Rules: when this happens, if this holds, then do this (engine/automations.js) ----------------------------------
// The app works out every rule for to-dos and the timeline; supabase/rules.sql sends a check rule's chat, work order
// and email on each upload. Rules only tell people: none can reach a robot.
const rulesOf = () => state.data.settings.rules || [];
function ruleCtx(days) {
  const end = dataEnd();
  return { robots: state.robots.map(r => ({ serial: r.serial, name: nameOf(r), hours: r.hours, stops: r.events })),
    jobs: jobRows(), signoffs: state.data.settings.signoffs || [], tz: state.site.timezone, now: end, from: end - days * 86400,
    service: state.robots.map(r => ({ r, s: serviceOf(r) })).filter(x => x.s?.dueAt).map(x => ({ serial: x.r.serial, name: nameOf(x.r), dueAt: x.s.dueAt, overdue: x.s.overdue })) };
}
// What the site's rules did in the last week (cached per data load and rule list).
function ruleFirings() {
  const k = JSON.stringify(rulesOf()) + dataEnd() + (state.data.settings.signoffs || []).length + (state.data.settings.jobs || []).length;
  if (state.firedKey !== k) { state.firedKey = k; state.fired = rulesOf().length ? fireRules(rulesOf(), ruleCtx(7)) : []; }
  return state.fired;
}
const ruleHas = (r, t) => (r.then || []).some(a => a.type === t);
const describe = r => describeRule(r, { nameOf: s => { const x = state.robots.find(y => y.serial === s); return x ? nameOf(x) : s; } });
const subjectHref = s => s.startsWith('robot:') ? `#/robot/${encodeURIComponent(s.slice(6))}` : s.startsWith('job:') ? `#/job/${encodeURIComponent(s.slice(4))}` : '#/timeline';

function rulesPage(id) {
  if (id) return ruleEditor(id);
  const rules = rulesOf(), s = state.data.settings, month = rules.length ? fireRules(rules, ruleCtx(30)) : [];
  const count = r => month.filter(f => f.rule.id === r.id).length, last = r => month.find(f => f.rule.id === r.id);
  const fired = ruleFirings().slice(0, 12);
  const on = rules.filter(r => r.on !== false).length, wk = ruleFirings().length;
  const rLead = rules.length ? `${words(on, true)} of ${words(rules.length)} ${rules.length === 1 ? 'routine is' : 'routines are'} on, and they went off ${wk === 1 ? 'once' : `${words(wk)} times`} in the last 7 days.` : 'No routines yet. Start from one below.';
  page(`${pageHead({ title: 'Routines', lead: rLead, sub: 'Work Halberd does on its own: when something happens on the line and it matches what you set, Halberd tells people, with a to-do, a note on the timeline, a chat post, a work order or an email. Routines never send anything to a machine.',
    actions: `<a class="btn" href="#/rules/new" id="newRule">New routine</a>` })}
<div class="tablewrap"><table class="ruletable"><caption class="vh">Routines on this site</caption>
<thead><tr><th scope="col">On</th><th scope="col">Routine</th><th scope="col">Last 30 days</th></tr></thead><tbody>
<tr class="builtin"><td><span class="badge on">Always</span></td><td><b>Act now alerts</b><p class="small muted">When joint current, joint temperature or safety stops reach Act now, email the site's contact${s.hooks?.chat ? ', post to team chat' : ''}${s.hooks?.workorder ? ' and open a work order' : ''}. Built in: at most once a day for each check on each robot.</p></td><td class="small muted">In <a href="#/settings/setAlert">Settings</a></td></tr>
${rules.map(r => `<tr${r.on === false ? ' class="off"' : ''}><td><label class="switch"><input type="checkbox" data-ron="${esc(r.id)}"${r.on === false ? '' : ' checked'}><span class="vh">${esc(r.name)} on</span></label></td>
<td><a href="#/rules/${encodeURIComponent(r.id)}"><b>${esc(r.name)}</b></a><p class="small">${esc(describe(r))}</p></td>
<td class="small">${count(r) ? `${num(count(r))} time${count(r) === 1 ? '' : 's'}<br><span class="muted">last ${esc(when(last(r).at * 1000))}</span>` : '<span class="muted">Not yet</span>'}</td></tr>`).join('')}
</tbody></table></div>
${rules.length ? '' : '<p class="muted">No routines of your own yet. Start from one below, or make a new one.</p>'}
<h2>Start from</h2>
<div class="tmpls">${TEMPLATES.map((t, k) => `<button type="button" class="tmpl" data-tmpl="${k}"><b>${esc(t.name)}</b><span class="small">${esc(describeRule(t))}</span></button>`).join('')}</div>
<h2>Sessions this week</h2><p class="small muted">Each time a routine went off in the last 7 days. These are worked out again from the recorded hours, so they are a replay of what the routines would have done${isDemo ? ' over the demo\'s generated data' : ''}; chat, work orders and email went out only from the server, as each hour arrived.</p>
${fired.length ? `<ul class="attn">${fired.map(f => `<li><span><a href="${subjectHref(f.subject)}">${esc(f.title)}</a> <span class="muted small">by ${esc(f.rule.name)}</span></span><span class="muted small">${esc(when(f.at * 1000))}</span></li>`).join('')}</ul>` : '<p class="small muted">Nothing yet. Each routine shows here when it goes off.</p>'}`, 'rules', 'rulespage');
  frameSections();
  document.querySelectorAll('[data-ron]').forEach(el => el.onchange = () => busy(el, async () => {
    const list = rulesOf().map(r => r.id === el.dataset.ron ? { ...r, on: el.checked } : r), r = list.find(x => x.id === el.dataset.ron);
    await saveList(state.data, 'rules', list, `${el.checked ? 'Turned on' : 'Turned off'} the rule ${r.name}`);
    say(`${r.name} is ${el.checked ? 'on' : 'off'}.`); rulesPage();
  }));
  document.querySelectorAll('[data-tmpl]').forEach(el => el.onclick = () => { state.ruleDraft = structuredClone({ id: newRuleId(), on: true, ...TEMPLATES[+el.dataset.tmpl] }); location.hash = '#/rules/new'; });
}

function ruleEditor(id) {
  const old = rulesOf().find(r => r.id === id);
  if (id !== 'new' && !old) return page('<p>That rule isn\'t on this site any more. <a href="#/rules">All routines</a></p>', 'rules');
  if (id === 'new' && rulesOf().length >= MAX_RULES) return page(`<p>A site can have ${MAX_RULES} rules. Remove one first. <a href="#/rules">All routines</a></p>`, 'rules');
  const d = state.ruleDraft?.id && (id === 'new' ? !rulesOf().some(r => r.id === state.ruleDraft.id) : state.ruleDraft.id === id) ? state.ruleDraft
    : structuredClone(old || { id: newRuleId(), name: '', on: true, when: { type: 'check', check: 'Safety stops', level: 'act' }, if: {}, then: [{ type: 'todo' }] });
  state.ruleDraft = d;
  const s = state.data.settings, w = d.when, c = d.if || {}, opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const hookNote = { chat: s.hooks?.chat ? '' : 'No team chat set up yet', workorder: s.hooks?.workorder ? '' : 'No work order address set up yet' };
  page(`${pageHead({ back: ['#/rules', 'All routines'], title: old ? old.name : 'New routine', sub: 'Three parts: what starts it, what must hold, and what Halberd does.' })}
<div class="recgrid"><div class="recmain"><form id="ruleForm" class="ruleform" novalidate>
<label>Name <input name="name" maxlength="60" required value="${esc(d.name)}" placeholder="For example: Night stops to chat"></label>
<fieldset class="rstep"><legend>When</legend>
<label>This happens <select name="type">${Object.entries(TRIGGERS).map(([k, t]) => opt(k, t.label, w.type)).join('')}</select></label>
${w.type === 'check' ? `<div class="rrow"><label>Check <select name="check">${CHECKS.map(x => opt(x, x, w.check)).join('')}</select></label><label>Level <select name="level">${Object.entries(LEVELS).map(([k, l]) => opt(k, l, w.level)).join('')}</select></label></div>` : ''}
${w.type === 'stops' ? `<label>Stops in one day, at least <input name="count" type="number" min="1" max="500" step="1" value="${esc(w.count ?? 10)}"></label>` : ''}
${w.type === 'service' ? `<label>Days before the service is due <input name="days" type="number" min="0" max="90" step="1" value="${esc(w.days ?? 7)}"></label><p class="small muted">0 means only once it is overdue.</p>` : ''}
${w.type === 'shift' ? `<label>Signed-off count differs from Halberd's by more than (%) <input name="pct" type="number" min="1" max="100" step="1" value="${esc(w.pct ?? 5)}"></label>` : ''}
</fieldset>
<fieldset class="rstep"><legend>If</legend>
${ROBOT_IF.includes(w.type) && state.robots.length ? `<p class="small">Only on these robots. Leave all clear for every robot.</p><div class="rchecks">${state.robots.map(r => `<label class="chk"><input type="checkbox" name="robot" value="${esc(r.serial)}"${c.robots?.includes(r.serial) ? ' checked' : ''}> ${esc(nameOf(r))}</label>`).join('')}</div>` : ''}
${HOUR_IF.includes(w.type) ? `<label class="chk"><input type="checkbox" name="window"${c.from != null ? ' checked' : ''}> Only between certain hours (${esc(state.site.timezone)})</label>
${c.from != null ? `<div class="rrow"><label>From <select name="from">${hours.map(h => opt(String(h), `${String(h).padStart(2, '0')}:00`, String(c.from))).join('')}</select></label><label>To <select name="to">${hours.map(h => opt(String(h), `${String(h).padStart(2, '0')}:00`, String(c.to))).join('')}</select></label></div>` : ''}` : ''}
${!ROBOT_IF.includes(w.type) && !HOUR_IF.includes(w.type) ? '<p class="small muted">Nothing to narrow for this one: it applies to every job.</p>' : ''}
</fieldset>
<fieldset class="rstep"><legend>Then</legend>
${Object.entries(ACTIONS).map(([k, a]) => { const has = ruleHas(d, k), blocked = a.server && w.type !== 'check';
    return `<div class="ract"><label class="chk"><input type="checkbox" name="act" value="${k}"${has && !blocked ? ' checked' : ''}${blocked ? ' disabled' : ''}> ${esc(a.label)}</label>
${blocked ? '<span class="small muted">Only for checks: these go out from the server as each hour arrives.</span>' : hookNote[k] ? `<span class="small muted">${esc(hookNote[k])}. <a href="#/settings/setHooks">Set it up</a></span>` : ''}
${k === 'todo' && has ? `<label class="rwho">For (optional) <input name="who" maxlength="40" value="${esc(d.then.find(x => x.type === 'todo')?.who || '')}" placeholder="Anyone"></label>` : ''}</div>`; }).join('')}
<p class="small muted">Rules tell people: a to-do, a note on the timeline, a chat post, a work order or an email.</p>
</fieldset>
<div id="ruleErr" class="msg bad" role="alert" hidden></div>
<div class="formacts"><button type="submit">${old ? 'Save routine' : 'Add routine'}</button><a class="btn secondary" href="#/rules">Cancel</a>${old ? '<button type="button" class="danger secondary" id="ruleDel">Remove routine</button>' : ''}</div>
</form></div>
<aside class="recside hcell" aria-label="This routine in words"><h2>In words</h2><p id="ruleSays" class="rsays"></p><h2>Dry run</h2><div class="seg" role="group" aria-label="Dry run over"><button type="button" class="secondary small" data-days="7">Last 7 days</button><button type="button" class="secondary small" data-days="28">Last 28 days</button></div><div id="ruleTry"></div></aside></div>`, 'rules', 'rulespage');
  const f = $('ruleForm');
  const read = () => {
    const type = f.type.value, wh = { type };
    if (type === 'check') { wh.check = f.check?.value || 'Safety stops'; wh.level = f.level?.value || 'act'; }
    if (type === 'stops') wh.count = f.count ? Math.round(+f.count.value) : 10;
    if (type === 'service') wh.days = f.days ? Math.round(+f.days.value) : 7;
    if (type === 'shift') wh.pct = f.pct ? +f.pct.value : 5;
    const cond = {};
    const robots = [...f.querySelectorAll('[name=robot]:checked')].map(x => x.value);
    if (robots.length && ROBOT_IF.includes(type)) cond.robots = robots;
    if (f.window?.checked && HOUR_IF.includes(type)) { cond.from = f.from ? +f.from.value : 22; cond.to = f.to ? +f.to.value : 6; }
    const then = [...f.querySelectorAll('[name=act]:checked')].map(x => x.value === 'todo' && f.who?.value.trim() ? { type: 'todo', who: f.who.value.trim() } : { type: x.value });
    return { id: d.id, name: f.name.value.trim(), on: d.on !== false, when: wh, if: cond, then };
  };
  const preview = () => {
    const r = read(), probs = ruleProblems({ ...r, name: r.name || 'x' });
    $('ruleSays').textContent = describe(r);
    if (probs.length) { $('ruleTry').innerHTML = `<p class="small muted">${esc(probs[0])}.</p>`; return; }
    const days = state.ruleDays || 28, hits = fireRules([{ ...r, name: r.name || 'x', on: true }], ruleCtx(days));
    document.querySelectorAll('[data-days]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.days === days)));
    $('ruleTry').innerHTML = `<p><b>${num(hits.length)}</b> time${hits.length === 1 ? '' : 's'}${hits.length ? ` in the last ${days} days, most recently:` : `. Nothing in the last ${days} days matched.`}</p><p class="small muted">A replay of this routine over the recorded hours${isDemo ? ' (the demo\'s generated data)' : ''}. Nothing is sent.</p>
${hits.length ? `<ul class="attn">${hits.slice(0, 6).map(h => `<li><span>${esc(h.title)}</span><span class="muted small">${esc(when(h.at * 1000))}</span></li>`).join('')}</ul>` : ''}
${hits.length && r.then.some(a => ACTIONS[a.type].server) ? '<p class="small muted">Chat, work orders and email go out only from when the rule is saved, never for the past.</p>' : ''}`;
  };
  // Picking a different trigger or the hour window redraws the form, keeping what has been typed.
  f.addEventListener('change', e => { if (['type', 'window', 'act'].includes(e.target.name)) { state.ruleDraft = { ...read(), name: f.name.value }; ruleEditor(id); return; } preview(); });
  f.addEventListener('input', preview);
  preview();
  document.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { state.ruleDays = +b.dataset.days; preview(); });
  f.onsubmit = e => { e.preventDefault();
    const r = read(), probs = ruleProblems(r);
    if (probs.length) { $('ruleErr').textContent = probs.join('. ') + '.'; $('ruleErr').hidden = false; return; }
    busy(e.submitter, async () => {
      const list = old ? rulesOf().map(x => x.id === r.id ? r : x) : [...rulesOf(), r];
      const all = rulesProblems(list);
      if (all.length) { $('ruleErr').textContent = all[0]; $('ruleErr').hidden = false; return; }
      await saveList(state.data, 'rules', list, `${old ? 'Changed' : 'Added'} the rule ${r.name}`);
      state.ruleDraft = null; say(old ? `Saved ${r.name}.` : `Added ${r.name}. It runs from now on.`); location.hash = '#/rules';
    });
  };
  if ($('ruleDel')) $('ruleDel').onclick = async () => {
    if (!await ask(`Remove the rule ${old.name}? It stops at once.`, 'Remove rule', { danger: true })) return;
    await saveList(state.data, 'rules', rulesOf().filter(x => x.id !== old.id), `Removed the rule ${old.name}`);
    state.ruleDraft = null; say(`Removed ${old.name}.`); location.hash = '#/rules';
  };
}

// ---- Apps: every connection and tool in one place, each with whether it is set up -----------------------------------
function appsPage() {
  const s = state.data.settings, demo = state.data.demo;
  const apps = [
    { demoOff: true, name: 'Team chat alerts', what: 'Act now alerts to Microsoft Teams, Slack or Google Chat, beside the email.', on: !!s.hooks?.chat, href: '#/settings/setHooks', go: 'Set up' },
    { demoOff: true, name: 'Work orders', what: 'A work order in your maintenance system for each alert, by webhook.', on: !!s.hooks?.workorder, href: '#/settings/setHooks', go: 'Set up' },
    { name: 'Routines', what: 'When something happens, if it matches what you set, add a to-do, note it, post to chat, open a work order or email.', on: (s.rules || []).some(r => r.on !== false), href: '#/rules', go: 'Open' },
    { name: 'API keys', what: 'Read hours and stops into your own systems, and write reasons, causes and jobs back.', on: null, href: '#/settings/setApi', go: 'Manage keys' },
    { name: 'Shop-floor TV board', what: 'A full-screen board for a TV on the floor: every robot, its status and today\'s parts.', on: null, href: '#/tv', go: 'Open' },
    { name: 'Shift sign-off', what: 'Good parts and scrap counted by the team, set against the robot\'s count.', on: (s.signoffs || []).length > 0, href: '#/shifts', go: 'Open' },
    { name: 'Service calendar', what: 'Each robot\'s next service as a calendar file for Outlook, Google or Apple Calendar.', on: +s.service?.everyHours > 0, href: '#/reports', go: 'Download' },
    { name: 'Spreadsheet export', what: 'Every hour of every robot as CSV, for Excel or a BI tool.', on: null, href: '#/reports', go: 'Download' },
    { name: 'Parts and quality', what: 'Match inspection results to the robot cycle that made each part.', on: null, href: '#/parts', go: 'Open' },
    { name: 'Explore', what: 'Any measure for any robots by hour, day, shift or week, with how it is worked out. Save views; download as CSV.', on: null, href: '#/explore', go: 'Open' },
    { name: 'Customer job links', what: 'A private link for a customer to follow one job: parts made, when it will be done, on time or not.', on: null, href: '#/jobs', go: 'Open jobs' },
    { name: 'Order import', what: 'Bring open orders in from your ERP or order book as a CSV, and track each one from the robot\'s count.', on: null, href: '#/jobs', go: 'Import' },
  ];
  page(`<h1>Apps</h1>
<p class="lead">Every tool beside the daily pages. What Halberd reads from, each connection's state and data quality are on <a href="#/connections">Connections</a>.</p>
<div class="apps">${apps.map(x => `<a class="app" href="${x.href}"><span class="apph"><b>${esc(x.name)}</b>${x.on == null ? '' : `<span class="appst ${x.on ? 'on' : ''}">${x.on ? 'Connected' : demo && x.demoOff ? 'Not in the demo' : 'Not used yet'}</span>`}</span><span class="small">${esc(x.what)}</span><span class="appgo">${esc(x.go)}</span></a>`).join('')}</div>`, 'apps');
  renderShell();
}

// ---- Explore: any measure, for any robots, grouped by hour, day, shift or week, with its definition beside it --------
// Views are saved in this browser, for each site.
const exploreView = { measure: 'parts', by: 'day', days: 14, robots: null };
const viewsKey = () => `halberd.views.${state.data.demo ? 'demo' : state.data.id}`;
const savedViews = () => { try { const v = JSON.parse(localStorage.getItem(viewsKey())); return Array.isArray(v) ? v : []; } catch { return []; } };
function explorePage() {
  const v = exploreView, end = dataEnd();
  if (!state.robots.length) return page('<h1>Explore</h1><p>Explore starts once a robot has sent its first hour.</p>', 'reports');
  const robots = v.robots ? state.robots.filter(r => v.robots.includes(r.serial)) : (v.measure === 'parts' || v.measure === 'value' ? [outputRobot()] : state.robots);
  const res = explore(robots.map(r => ({ hours: r.hours })), { measure: v.measure, by: v.by, from: dayStartOf(end) - (v.days - 1) * 86400, to: end, cfg: state.site, partsPerCycle: ppc(), eurPerPart: eurPart() });
  const fmt = x => x == null ? 'n/a' : res.unit === '%' ? `${(x * 100).toFixed(0)}%` : res.unit === '€' ? eur(x) : res.unit === 's' ? `${x.toFixed(1)} s` : res.unit === 'kWh' ? `${x.toFixed(1)} kWh` : res.unit === 'h' ? `${x.toFixed(1)} h` : num(x);
  const max = Math.max(1e-9, ...res.rows.map(r => r.value || 0)), W = 720, H = 200, base = H - 24, bw = W / Math.max(1, res.rows.length);
  const tickEvery = Math.ceil(res.rows.length / 8);
  const bars = res.rows.map((r, k) => `<g><title>${esc(r.label)}: ${esc(fmt(r.value))}</title>${r.value ? `<rect x="${k * bw + Math.min(2, bw * 0.15)}" y="${base - r.value / max * (base - 8)}" width="${Math.max(1, bw - 2 * Math.min(2, bw * 0.15))}" height="${r.value / max * (base - 8)}"/>` : ''}<rect x="${k * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/>${k % tickEvery === 0 ? `<text x="${k * bw + 2}" y="${H - 6}">${esc(r.label.replace(/^\d{4}-/, '').replace('Week of ', ''))}</text>` : ''}</g>`).join('');
  const views = savedViews(), robotSet = v.robots || robots.map(r => r.serial);
  page(`<h1>Explore</h1>
<p class="lead">Any measure for any robots, by hour, day, shift or week. Every measure says how it is worked out. Download the table for Excel.</p>
${views.length ? `<div class="chips" aria-label="Saved views">${views.map((x, k) => `<button type="button" class="chip" data-view="${k}">${esc(x.name)}</button>`).join('')}</div>` : ''}
<div class="listbar exbar">
<label class="filter"><span>Measure</span><select id="exM">${Object.entries(MEASURES).map(([k, m]) => `<option value="${k}"${k === v.measure ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>
<label class="filter"><span>By</span><select id="exBy">${[['hour', 'Hour'], ['day', 'Day'], ['shift', 'Shift'], ['week', 'Week']].map(([k, l]) => `<option value="${k}"${k === v.by ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
<label class="filter"><span>Period</span><select id="exD">${[[2, 'Last 2 days'], [7, 'Last 7 days'], [14, 'Last 14 days'], [28, 'Last 4 weeks'], [42, 'Last 6 weeks']].map(([k, l]) => `<option value="${k}"${k === v.days ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
</div>
<fieldset class="exrobots"><legend>Robots</legend>${state.robots.map(r => `<label class="check"><input type="checkbox" value="${esc(r.serial)}"${robotSet.includes(r.serial) ? ' checked' : ''}> ${esc(nameOf(r))}</label>`).join('')}</fieldset>
<h2>${esc(res.label)}${robots.length === state.robots.length ? '' : `, ${esc(robots.map(nameOf).join(', '))}`}</h2>
<div class="hfig">${res.total != null ? `<div><span class="hbig">${esc(fmt(res.total))}</span><span class="hunit">in all</span></div>` : ''}${res.mean != null ? `<div><span class="hbig">${esc(fmt(res.mean))}</span><span class="hunit">a ${esc(v.by)} on average</span></div>` : ''}</div>
${res.unit === '€' && !eurPart() ? '<p class="result">Output value needs the value of a part. <a href="#/settings">Set it in Settings</a>.</p>' : ''}
<svg class="exbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(res.label)} by ${esc(v.by)}"><line x1="0" x2="${W}" y1="${base}" y2="${base}"/>${bars}</svg>
<p class="small muted"><b>How it is worked out.</b> ${esc(res.how)}${(v.measure === 'parts' || v.measure === 'value') && !v.robots ? ` Counted at ${esc(nameOf(outputRobot()))}, the last robot on the line, unless you choose robots above.` : ''}${res.best ? ` Best ${esc(v.by)}: ${esc(res.best.label)}, ${esc(fmt(res.best.value))}.` : ''}</p>
<div class="row inputs"><button type="button" class="secondary" id="exCsv">Download as CSV</button><label>Save this view as <input id="exName" maxlength="40" placeholder="Parts by shift, cell 3"></label><button type="button" class="secondary" id="exSave">Save view</button></div>
<div class="listframe"><table class="jobtable"><thead><tr><th scope="col">${esc({ hour: 'Hour', day: 'Day', shift: 'Shift', week: 'Week' }[v.by])}</th><th scope="col">${esc(res.label)}</th></tr></thead>
<tbody>${[...res.rows].reverse().map(r => `<tr><td>${esc(r.label)}</td><td>${esc(fmt(r.value))}</td></tr>`).join('')}</tbody></table></div>
${compareHtml()}`, 'reports');
  const redo = () => explorePage();
  $('exM').onchange = e => { v.measure = e.target.value; redo(); };
  $('exBy').onchange = e => { v.by = e.target.value; if (v.by === 'hour' && v.days > 7) v.days = 2; redo(); };
  $('exD').onchange = e => { v.days = +e.target.value; redo(); };
  document.querySelectorAll('.exrobots input').forEach(c => c.onchange = () => {
    const on = [...document.querySelectorAll('.exrobots input:checked')].map(x => x.value); v.robots = on.length ? on : null; redo(); });
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { Object.assign(v, savedViews()[+b.dataset.view].v); redo(); });
  $('exSave').onclick = () => { const name = $('exName').value.trim() || `${res.label} by ${v.by}`;
    try { localStorage.setItem(viewsKey(), JSON.stringify([{ name, v: { ...v } }, ...savedViews().filter(x => x.name !== name)].slice(0, 12))); } catch {}
    say(`Saved the view ${name} in this browser.`); redo(); };
  $('exCsv').onclick = () => {
    const q = x => /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x);
    const rows = [[v.by, `${res.label} (${res.unit})`], ...res.rows.map(r => [r.label, r.value == null ? '' : res.unit === '%' ? (r.value * 100).toFixed(1) : +r.value.toFixed(3)])];
    downloadFile(`halberd-${v.measure}-by-${v.by}.csv`, rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n', 'text/csv');
  };
}
const dayStartOf = t => { const top = Math.floor(t / 3600) * 3600; return top - localHour(top, state.site.timezone).hour * 3600; };

// The latest few timeline entries for Home, each linked to its record.
const happenedHtml = n => { const log = siteLog().slice(0, n), tz = state.site.timezone;
  const href = e => e.subject.startsWith('job:') ? `#/job/${encodeURIComponent(e.subject.slice(4))}` : e.subject.startsWith('robot:') ? `#/robot/${encodeURIComponent(e.subject.slice(6))}/timeline` : '#/timeline';
  return log.length ? `<ul class="activity happened">${log.map(e => `<li class="${e.tone}"><a href="${href(e)}">${esc(e.kind === 'comment' ? `${e.who}: “${e.title}”` : e.title)}</a><span class="small muted">${esc([e.where, when(e.at * 1000)].filter(Boolean).join(', '))}</span></li>`).join('')}</ul>`
    : '<p class="small muted">Stops, causes found, jobs, sign-offs and comments show here as they happen.</p>'; };
// The activity log (changes only, not comments), newest first.
const activityHtml = (n = 60) => { const a = (state.data.activity || []).filter(x => x.kind !== 'comment').slice(0, n);
  return a.length ? `<ul class="activity">${a.map(x => `<li><span>${esc(x.what)}</span><span class="small muted">${esc(x.who)}, ${esc(when(x.at * 1000))}</span></li>`).join('')}</ul>` : '<p class="small muted">Nothing yet. Jobs, sign-offs, settings and customer links show here as people change them.</p>'; };

// ---- Jump to: press / anywhere to find a robot or a page by name, arrows to choose, Enter to go ----------------------
function jumpItems() {
  const pages = [['Design system: colours, type and components', '#/system'], ['Overview: the command centre', '#/overview'], ['Fleet: every robot and machine', '#/fleet'], ['Tasks: work for people, and what Halberd suggests', '#/tasks'], ['Work log: what each robot was asked to do', '#/worklog'], ['Production', '#/production'], ['Map', '#/map'], ['Maintenance', '#/maintenance'], ['Intelligence: findings, predictions, trends, OEE, analytics and Ask Halberd', '#/intelligence'], ['Safety', '#/safety'], ['Financials: running costs and payback', '#/financials'], ['Today: output, to do and jobs', '#/today'], ['Jobs: customer orders', '#/jobs'], ['Timeline: everything that happened, with comments', '#/timeline'], ['Scorecard: output, uptime, OEE, downtime cost, utilisation', '#/scorecard'], ['Connections: what Halberd reads from, data quality and the equipment list', '#/connections'], ['Apps: rules, keys, exports and tools', '#/apps'], ['Routines: when this happens, then do that', '#/rules'], ['Notes from the floor: what people know about each robot', '#/notes'], ['Shift sign-off', '#/shifts'], ['Explore: any measure by day, shift or week, robots side by side', '#/explore'], ['Robots', '#/robots'], ['Line', '#/line'], ['Parts', '#/parts'], ['Periods: any period against the one before', '#/periods'], ['Money: labour saved, running costs and payback', '#/money'], ['Reports', '#/reports'], ['Settings', '#/settings'], ['Connect a robot', '#/connect'], ['Shift handover', '#/handover'], ['Week by week and goals', '#/weeks'], ['Why the program stopped', '#/why'], ['Shop-floor TV board', '#/tv'], ['Monthly summary', '#/month'], ['Trial scorecard', '#/trial'], ['Day 1 email for a trial', '#/dayone'], ['Factory workspaces: plan a factory before it is built', '#/factories']];
  return [...state.robots.map(r => ({ label: nameOf(r), hint: [r.robot?.model, r.serial].filter(Boolean).join(', '), href: `#/robot/${encodeURIComponent(r.serial)}`, key: `${nameOf(r)} ${r.serial} ${r.robot?.model || ''}` })),
    // Humanoids and mobile robots from the fleet feed, and the areas of the floor plan.
    ...(state.data.fleet?.robots || []).map(R => ({ label: R.id, hint: [{ humanoid: 'Humanoid', amr: 'Mobile robot' }[R.kind] || R.kind, [R.maker, R.model].filter(Boolean).join(' '), R.area].filter(Boolean).join(', '), href: `#/fleet/${encodeURIComponent(R.id)}`, key: `${R.id} ${R.kind} ${R.maker || ''} ${R.model || ''} ${R.area || ''} ${R.kind === 'amr' ? 'mobile robot' : ''}` })),
    ...[...new Set((state.data.fleet?.robots || []).map(R => R.area).filter(Boolean))].map(A => ({ label: A, hint: 'Area on the map', href: '#/map', key: `${A} area` })),
    ...state.machines.map(({ m }) => ({ label: m.machine.name, hint: m.machine.model || m.machine.kind, href: machineHref(m.id), key: `${m.machine.name} ${m.machine.kind}` })),
    ...(state.data.settings.jobs || []).map(j => ({ label: j.name, hint: ['Job', j.customer].filter(Boolean).join(', '), href: `#/job/${encodeURIComponent(j.id)}`, key: `${j.name} ${j.customer || ''} job order` })),
    ...state.data.reports.filter(x => x.id && !x.soFar).slice(0, 30).map(x => ({ label: x.title || `Week to ${x.week_ending}`, hint: 'Report', href: `#/report/${encodeURIComponent(x.id)}`, key: `${x.title || ''} ${x.week_ending || ''} report` })),
    ...notesOf().slice(0, 60).map(n => ({ label: n.text.length > 70 ? `${n.text.slice(0, 70)}…` : n.text, hint: `Note on ${subjectName(n.subject)} by ${n.by}`, href: subjectLink(n.subject), key: `${n.text} ${n.by} ${subjectName(n.subject)} note` })),
    ...(state.data.activity || []).filter(x => x.kind === 'comment').slice(0, 50).map(x => ({ label: x.what.length > 70 ? `${x.what.slice(0, 70)}…` : x.what, hint: `Comment by ${x.who}`,
      href: x.subject?.startsWith('job:') ? `#/job/${encodeURIComponent(x.subject.slice(4))}` : x.subject?.startsWith('robot:') ? `#/robot/${encodeURIComponent(x.subject.slice(6))}/timeline` : '#/timeline', key: `${x.what} ${x.who} comment` })),
    ...pages.map(([label, href]) => ({ label, hint: 'Page', href, key: label })),
    // Actions: the things people most often come to do.
    ...[['Make a task', '#/tasks', 'add new task todo'], ['Start a new conversation with Halberd', '#/agent/new', 'agent chat ask new'], ['Show the floor plan', '#/map?view=plan', 'plan drawing widths'], ['Read the last 24 hours', '#/timeline', 'events timeline log today'], ['Report a problem or add a note', '#/notes', 'note problem known decision']]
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
      list = jumpItems().filter(x => !q || q.split(/\s+/).every(w => x.key.toLowerCase().includes(w))).slice(0, 8);
      // Anything typed can also go to Halberd as a question, which opens a conversation beside the evidence.
      const raw = $('jumpQ').value.trim(); if (raw.length > 2) list.push({ label: `Ask Halberd: ${raw.length > 60 ? `${raw.slice(0, 60)}…` : raw}`, hint: 'Question', href: `#/agent?q=${encodeURIComponent(raw.slice(0, 300))}` });
      sel = Math.min(sel, Math.max(0, list.length - 1));
      $('jumpList').innerHTML = list.length ? list.map((x, i) => `<li role="option" id="jumpO${i}" aria-selected="${i === sel}"><a href="${x.href}">${esc(x.label)}</a><span class="muted small">${esc(x.hint)}</span></li>`).join('') : '<li class="muted">Nothing by that name.</li>';
      $('jumpQ').setAttribute('aria-activedescendant', list.length ? `jumpO${sel}` : ''); };
    const go = x => { dlg.close(); if (x) location.hash = x.href.slice(1); };
    $('jumpQ').oninput = () => { sel = 0; draw(); };
    $('jumpQ').onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % Math.max(1, list.length); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); go(list[sel]); } };
    $('jumpList').onclick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); go({ href: a.getAttribute('href') }); } };
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.draw = draw;
  }
  $('jumpQ').value = ''; dlg.draw(); dlg.showModal(); $('jumpQ').focus();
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
const CMD = commandPages({ state, page, pageHead, words, simLog: () => simActions(), simReset: () => resetSim(), esc, when, nameOf, analysis, insightsOf, lvlOf, noteOf, mark, machineRows, machineLevel, machineNote, machineHref, serviceOf, dataEnd, eur, jobRows, whyHours, home: homePage, busy, say, saveSettings, openJump, siteLog: () => siteLog(), tlNow: () => tlNow(),
  taskCounts: () => { const kit = agentKit(); const v = workState({ state, kit, rows: kit.rows, siteKey: AG.siteKey() }); return { open: v.open.length, approval: v.approval.length }; },
  // The Tasks store, for the floor's card and panel (F3): the same list Tasks shows, saved the same way.
  workView: () => { const kit = agentKit(); return workState({ state, kit, rows: kit.rows, siteKey: AG.siteKey() }); },
  work: () => state.data.settings.work || [], saveWork: (list, note) => saveList(state.data, 'work', list, note), myName });
// Old addresses keep working: each opens the section it now belongs to.
const to = h => () => { location.replace(h); };
// The count beside Tasks in the sidebar: suggestions waiting for approval.
const waitingCount = kit => { try { markWaiting(workState({ state, kit, rows: kit.rows, siteKey: AG.siteKey() }).approval.length); } catch { /* the count is a hint only */ } };
const hh = h => `${String(h % 24).padStart(2, '0')}:00`;
// What the Agent page's side columns show, all from this site's own settings and data.
function agentExtras(kit) {
  const s = state.data.settings || {}, sh = state.site.shifts || [], facts = [];
  if (sh.length && !(sh.length === 1 && sh[0].name === 'All day')) facts.push(['Shifts', sh.map(x => `${x.name} ${hh(x.from)} to ${hh(x.to)}`).join(', '), 'From Settings']);
  const pace = kit.actx.econ?.per?.find(x => x.bottleneck);
  if (pace) facts.push(['Sets the pace', pace.row.name, 'Worked out from cycle times']);
  if (s.service?.everyHours) facts.push(['Service', `Every ${num(s.service.everyHours)} hours switched on`, 'From Settings']);
  if (eurPart()) facts.push(['Part value', `€${eurPart()}`, 'You set this in Settings']);
  const machines = state.machines?.length || 0, end = dataEnd();
  const sources = [[`Robot hourly summaries, ${state.robots.length} robot${state.robots.length === 1 ? '' : 's'}`, end ? `Latest ${when(end * 1000)}` : 'No data yet', state.robots.length ? 'ok' : 'watch']];
  if (machines) sources.push([`Machine summaries, ${machines} machine${machines === 1 ? '' : 's'}`, 'Hourly', 'ok']);
  sources.push(['Safety stops and faults', 'From the robot logs', 'ok']);
  sources.push(['Shift sign-offs', (s.signoffs || []).length ? `${num(s.signoffs.length)} kept` : 'None yet', (s.signoffs || []).length ? 'ok' : 'watch']);
  return { facts, sources,
    rules: rulesOf().slice(0, 4).map(r => ({ name: r.name, on: r.on !== false, about: describe(r) })), ruleCount: rulesOf().length,
    reports: [...state.data.reports].sort((a, b) => (a.week_ending < b.week_ending ? 1 : -1)).slice(0, 3).map(r => ({ href: `#/report/${encodeURIComponent(r.id)}`, title: r.title || `Week to ${r.week_ending}`, when: r.soFar ? 'So far' : r.week_ending })),
    reportCount: state.data.reports.length };
}
// "Plan a job" on the Agent page: Halberd can't turn free text into a routine yet, so it picks the closest routine to
// start from by the words in it and opens the routine editor with that draft. Nothing is saved until you save it.
function planJob(text) {
  const words = String(text || '').toLowerCase().match(/[a-z]+/g) || [];
  const score = t => { const hay = `${t.name} ${describeRule(t)}`.toLowerCase(); return words.filter(w => w.length > 3 && hay.includes(w)).length; };
  const best = TEMPLATES.map(t => [score(t), t]).sort((a, b) => b[0] - a[0])[0];
  if (best && best[0] > 0) { state.ruleDraft = structuredClone({ id: newRuleId(), on: true, ...best[1] }); location.hash = '#/rules/new'; return best[1].name; }
  location.hash = '#/rules'; return null;
}
const AG = { page, pageHead, words, esc, mark, state, say, saveList, myName, busy, extras: agentExtras, planJob, confirm: ask, facts: { list: factsOf, save: saveFact, edit: editFact, close: closeFact, reopen: reopenFact, remove: deleteFact }, siteKey: () => isDemo ? `demo-${demoFactory}` : String(state.data?.id || state.data?.name || 'site') };
// Routes that draw the 3D workspace, the line figure or a gauge (art.js).
const ART_ROUTES = new Set(['robots', 'robot', 'line', 'plan', 'machine', 'compare']);
const ROUTES = { tasks: () => { const kit = agentKit(); workPage({ state, page, pageHead, words, say, saveList, myName, kit, rows: kit.rows, siteKey: AG.siteKey, busy }); }, agent: a => { const kit = agentKit(); agentPage(AG, kit, a === 'new' ? 'new' : 'main'); waitingCount(kit); }, investigation: id => { const kit = agentKit(); agentPage(AG, kit, id); waitingCount(kit); }, periods: analyticsPage, ...CMD, today: homePage, notes: notesPage, money: moneyPage, scorecard: scorecardPage, rules: rulesPage, timeline: timelinePage, job: jobPage, explore: explorePage, home: to('#/overview'), jobs: jobsPage, apps: appsPage, shifts: shiftsPage, compare: () => { location.replace('#/explore'); }, tv: tvPage, why: whyPage, robots: robotsPage, robot: robotPage, line: linePage, plan: () => { location.replace('#/line'); }, weeks: weeksRoute, parts: partsPage, reports: reportsPage, report: reportPage, settings: settingsPage, connect: connectPage, connections: () => connectionsPage({ state, page, pageHead, words, say, ask }), account: accountPage, factories: id => factoryWorkspacePage({ root: $('page'), workspaceId: id, demo: !!state.data?.demo, page, pageHead }), handover: handoverPage, journal: weeksRoute, history: weeksRoute, month: monthPage, trial: trialPage, dayone: dayOnePage, machine: machineRoute, system: () => systemPage({ page, pageHead, mark }) };
// Light and dark: the same switch as the website, remembered on this device (theme.js applies it before paint).
function bindTheme() {
  const btn = $('themeBtn'), root = document.documentElement;
  // In the Venetian preview light is the default and only an explicit "vault" is dark.
  const isLight = () => root.dataset.look === 'venetian' ? root.dataset.theme !== 'vault' : root.dataset.theme === 'porcelain';
  const label = () => { const light = isLight(); btn.textContent = light ? 'Dark' : 'Light'; btn.setAttribute('aria-label', light ? 'Switch to the dark theme' : 'Switch to the light theme'); };
  btn.onclick = () => { root.dataset.theme = isLight() ? 'vault' : 'porcelain'; try { localStorage.setItem('assay-theme', root.dataset.theme); } catch (x) {} label(); };
  label();
}
bindTheme();

// The sidebar: on wide screens each of the five sections lists its pages under it and opens and closes; the menu folds
// to the icon rail and remembers that on this device. On narrow screens it stays the icon rail and the phone bar.
function railOpen(g, open) {
  g.classList.toggle('open', open);
  g.querySelector('.railx')?.setAttribute('aria-expanded', String(open));
}
function buildRail() {
  const nav = $('tabs'); if (!nav || nav.dataset.built) return; nav.dataset.built = '1';
  for (const a of [...nav.querySelectorAll(':scope > a[data-tab]')]) {
    const g = RAIL_GROUPS.find(x => x.key === a.dataset.tab); if (!g) continue;
    const wrap = document.createElement('div'); wrap.className = 'railgrp'; wrap.dataset.group = g.key;
    a.before(wrap); wrap.append(a);
    if (g.pages.length > 1) wrap.insertAdjacentHTML('beforeend', `<button type="button" class="railx" aria-expanded="false" aria-controls="rs-${g.key}" aria-label="${esc(g.label)}: show its pages"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 6l3 3 3-3"/></svg></button><ul class="railsub" id="rs-${g.key}">${g.pages.map(([k, t]) => `<li><a href="${pageHref(k)}" data-page="${k}">${esc(t)}</a></li>`).join('')}</ul>`);
  }
  nav.insertAdjacentHTML('beforeend', `<button type="button" class="railfold" id="railFold"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 4L6 8l4 4"/></svg><span></span></button>`);
  nav.addEventListener('click', e => { const x = e.target.closest('.railx'); if (x) { const g = x.closest('.railgrp'); railOpen(g, !g.classList.contains('open')); } });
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
  root.classList.toggle('onfloor', floor);
  root.classList.toggle('navwide', pref === 'wide' || (pref !== 'narrow' && !floor));
  railLabel();
}
buildRail();

async function route() {
  // Leaving a form with unsaved changes asks first; staying puts the address back without redrawing the page.
  if (state.holdRoute) { state.holdRoute = false; return; }
  if (state.dirty && !location.hash.startsWith('#/settings')) {
    if (!await ask('Leave without saving? Your changes to the settings will be lost.', 'Leave without saving')) { state.holdRoute = true; location.replace(state.lastHash || '#/settings'); return; }
    setDirty(false);
  }
  state.lastHash = location.hash;
  say('');
  const [, rawName = 'agent', rawArg, sub] = location.hash.split('/');
  const name = rawName.split('?')[0] || 'agent', arg = rawArg?.split('?')[0];
  document.body.classList.toggle('tvmode', name === 'tv'); if (name !== 'tv') tvStop();
  navFor(ROUTES[name] ? name : 'overview');
  if (!state.data && !['connect', 'account', 'factories', 'factory'].includes(name)) return startPage();
  try { if (ART_ROUTES.has(name) || (name === 'fleet' && arg)) await loadArt();
    await (ROUTES[name] || CMD.overview)(arg && decodeURIComponent(arg), sub);
    lensRow(name, arg);
    // The old ledger and outliner belong to the Robots and Line pages only; every other page (the robot and machine
    // workspaces included) has its own heading, so they are hidden there rather than left over from the last page.
    if (['line', 'plan'].includes(name)) renderShell(); else if (name !== 'robots') $('ledger').hidden = $('outliner').hidden = true;
  } catch (e) { if (e instanceof Moved) return; console.error(e); say(e.message, true); }
}

// The five lenses' full views (doc 26 F4): a row of the lenses at the top, the current one marked, and a way back to the
// same lens on the floor. Their figures are open type, not tiles (tempera.css, body.lensview).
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
function fillPicker(selected) {
  const pick = $('sitePick');
  const opts = state.sites.map(s => `<option value="${s.id}"${s.id === selected ? ' selected' : ''}>${esc(s.name)}</option>`).join('') + `<option value="demo"${isDemo ? ' selected' : ''}>Demo factory</option>`;
  pick.innerHTML = opts;
  $('sitePickWrap').hidden = !state.sites.length;
  pick.onchange = () => { if (pick.value === 'demo') { location.href = `?demo=1${keepPage()}`; return; }
    try { localStorage.setItem('assay-site', pick.value); } catch {}
    location.href = `./${keepPage()}`; if (!isDemo) location.reload(); };
}

// The context panel and, in a demo, its simulated controls (sim-panel.js). Started once the data is in.
let simStarted = false;
function startSim(demo) { if (simStarted) return; simStarted = true; initSim({ state, demo, key: AG.siteKey(), rerender: route, nameOf }); }
async function start() {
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
