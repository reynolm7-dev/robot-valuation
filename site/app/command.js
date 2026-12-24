// The command centre: one view of every robot on a site, whatever it is. The arms come from Halberd's own analysis of
// the robots it measures; humanoids and mobile robots come from the fleet (simulated in the mixed demo, see
// monitor/fleet.mjs). Every page here works from the same rows, so a figure on Overview adds up to the rows behind it.
import { fleetRows, lineOutput, taskLog, KINDS } from './engine/fleetview.js';
import { costs, TYPICAL, LABOUR_EUR_PER_HOUR } from './engine/costs.js';
import { insights } from './engine/intel.js';
import { agentOff } from './agent-flag.js';
import { isLate } from './engine/schedule.js';
import { weekWords } from './engine/say.js';
import { applySim, rateFactor } from './engine/sim.js';
import { HEADLINE, tally, fleetTally, addTallies, headline, signedOff } from './engine/scorecard.js';
import { anomalies } from './engine/anomaly.js';
import { whatChanged } from './engine/explain.js';
import { economics, weakest, scenario } from './engine/economics.js';
import { buildModel, factsOf, historyOf, maintenanceSpend, feedHours } from './engine/model.js';
import { METRIC_DEFS, fmtMetric } from './engine/metrics.js';
import { ADDITIVE } from './engine/factnotes.js';
import { KINDS as MKINDS } from './engine/machines.js';
import { lineChart } from './charts.js';
import { floorLayout } from './engine/layout.js';
import { rankIssues } from './engine/issues.js';
import { floorView, anchorOf, selectOn, floorSize, fitFloor, floorAbout } from './floor-view.js';
import { MARKS, doing, mkSvg, shape } from './marks.js';
import { moveLayout, tryPlan } from './engine/planmodel.js';
import { addTask, dismiss, taskOn } from './engine/work.js';
import { inbox, countsText, findItem, itemOn } from './engine/inbox.js';
import { nextStep } from './engine/nextstep.js';
import { findingHref, issueKey } from './engine/steps.js';
import { stepHtml, runStep, where, reasonForm, bindReason } from './work-page.js';
import { mountSim, unmountSim } from './sim-panel.js';

export let H = null;   // helpers from app.js, set once by commandPages()
export const DAY = 86400;
export const esc = s => H.esc(s);
export const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
export const num = v => Math.round(v).toLocaleString('en-IE');
export const hrs = m => `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`;
export const LEVEL = { act: 'Act now', watch: 'Watch', ok: 'OK', learning: 'Learning' };

// Signals: colour carries the state, and an icon and a word always go with it.
export const sigOf = (v, good, fair) => v == null ? 'none' : v >= good ? 'ok' : v >= fair ? 'watch' : 'act';
// ---- Rows ----------------------------------------------------------------------------------------------------------
const MINE = { arm: 'Universal Robots' };
function armRows() {
  const { state } = H, place = state.data.settings.place || {}, ppc = state.site.partsPerCycle || 1, end = H.dataEnd();
  return state.robots.map(r => {
    const a = H.analysis(r), ins = H.insightsOf(r), now = a?.now;
    // Until the robot's normal is learned (the first 3 days) there is no analysed week: count the last 7 days of hours.
    const wEnd = a?.end ?? end, wStart = now ? a.start : wEnd - 7 * DAY;
    const inWeek = r.hours.filter(x => { const t = Date.parse(x.periodFrom) / 1000; return t >= wStart && t < wEnd; });
    const raw = now ? null : inWeek.reduce((o, x) => { const q = x.summary || {}; o.sched += q.poweredMinutes || 0; o.work += (q.productiveShare || 0) * (q.poweredMinutes || 0); o.done += (q.cycles || []).length; o.stops += (q.stops || []).length; return o; }, { sched: 0, work: 0, done: 0, stops: 0 });
    // Scheduled time is the planned (shift) minutes from the unified model, as on the scorecard; work is every running
    // minute, and waiting is planned time not spent running. Before 15 Dec 2026 this used switched-on minutes.
    const mh = (modelOf().hours.get(r.serial) || []).filter(h => h.t >= wStart && h.t < wEnd);
    const sched = mh.reduce((n, h) => n + h.planned, 0), work = mh.reduce((n, h) => n + (h.work || 0), 0), workP = mh.reduce((n, h) => n + (h.planned ? h.work || 0 : 0), 0);
    const last = r.hours.at(-1), lastAt = last ? Date.parse(last.periodTo || last.periodFrom) / 1000 : 0, ls = last?.summary || {};
    const status = end - lastAt > 2 * 3600 ? 'Offline' : (ls.stops || []).some(s => /emergency/i.test(s.kind || '')) ? 'Fault' : (ls.productiveShare || 0) > 0.4 ? 'Working' : 'Idle';
    const o = ins?.oee, s = H.serviceOf(r), level = H.lvlOf(a);
    // While learning there is no OEE yet; uptime and utilisation still come from the canonical tally of its hours.
    const tl = o?.tally ? null : tally([r], { from: wStart, to: wEnd, cfg: state.site, partsPerCycle: ppc }), hl = tl?.plannedHours || tl?.clockHours ? headline(tl) : null;
    return { id: r.serial, name: H.nameOf(r), kind: 'arm', maker: MINE.arm, model: r.robot?.model || 'UR', area: place[r.serial] || 'Line', home: place[r.serial] || 'Line',
      status, task: ls.productiveShare > 0.4 ? (r.programs?.loaded || last?.programs?.loaded || 'Program running') : 'Waiting', battery: null,
      sched, work, idle: Math.max(0, sched - workP), charge: 0, fault: 0, maint: 0,
      availability: o?.availability ?? hl?.uptime ?? null, utilisation: o?.utilisation ?? hl?.utilisation ?? null, speed: o?.speed ?? null, quality: o?.quality ?? null, tally: o?.tally || (hl ? tl : null), planned: (o?.plannedHours || 0) * 60,
      oee: o?.oee ?? o?.withoutQuality ?? null,
      done: raw ? raw.done : (now?.cycles?.length || 0), parts: (raw ? raw.done : (now?.cycles?.length || 0)) * ppc, failed: 0, success: null,
      wh: inWeek.reduce((n, x) => n + (x.summary?.energyWh || 0), 0), estop: raw ? raw.stops : (now?.stops || []).length, learnUntil: a?.baseEnd ?? null, since: a?.first ?? null,
      health: null, level, findings: (a?.findings || []).map(f => ({ ...f })), note: H.noteOf(a),
      service: s ? { hours: Math.round(s.left), days: s.perDay ? Math.max(0, Math.round(s.left / s.perDay)) : null, every: s.everyHours, overdue: s.overdue } : null,
      down: ins?.down || null, href: `#/robots/${encodeURIComponent(r.serial)}`, simulated: false, seen: lastAt };
  });
}
function machineList() {
  return H.machineRows().map(x => { const level = x.a ? H.machineLevel(x.a) : 'learning';
    return { id: `m:${x.m.id}`, name: x.m.machine.name, kind: 'machine', type: x.m.machine.kind, model: x.m.machine.model, level, note: x.a ? H.machineNote(x.a) : 'Learning its normal', ran: x.a?.now?.share?.('running') ?? null, href: H.machineHref(x.m.id), learnUntil: x.a?.baseEnd ?? null, since: x.a?.first ?? null,
      alarms: x.a?.now ? { n: x.a.now.alarms.length, top: x.a.now.byCode[0]?.text || '', topN: x.a.now.byCode[0]?.n || 0 } : null,
      findings: (x.a?.findings || []).map(f => ({ ...f, check: f.check === 'Blocked' ? 'Blocked by the next machine' : f.check })) }; });
}
export function fleetEnd(fleet) { return fleet?.hours?.length ? Math.max(...fleet.hours.map(x => x.from)) + 3600 : null; }
// The few figures the demo's control panel compares before and after an action: robots working, the production plan.
export const lateRow = isLate;
export function simSummary() {
  const all = allRows(), robots = all.rows, end = H.dataEnd() || fleetEnd(all.fleet);
  const lr = H.state.robots.length ? lineRate(end) : { rate: null, factor: 1 };
  const plan = lr.rate != null ? orderPlan().S : null;
  return { working: robots.filter(r => r.status === 'Working').length, total: robots.length, act: robots.filter(r => r.level === 'act').length,
    late: plan ? plan.rows.filter(lateRow).length : null, orders: plan ? plan.rows.length : null, factor: lr.factor ?? 1 };
}
// Every row for the last 7 days (the arms' own analysis week), plus the period the fleet's rows cover.
export function allRows() {
  const fleet = H.state.data.fleet, fe = fleetEnd(fleet), span = fe ? { from: fe - 7 * DAY, to: fe } : null;
  const seen = {}, since = {}; for (const x of fleet?.hours || []) { seen[x.id] = Math.max(seen[x.id] || 0, x.from + 3600); since[x.id] = Math.min(since[x.id] ?? x.from, x.from); }
  const fr = fleet ? fleetRows(fleet, span).map(r => ({ ...r, seen: seen[r.id], since: since[r.id] ?? null, ...canonFleet(fleet, r.id, span) })) : [];
  // The demo's simulated controls (engine/sim.js) laid over every row, so a stop shows on every page at once.
  return { rows: applySim([...fr, ...armRows()], H.state.sim), machines: machineList(), fleet, span };
}
// Uptime, utilisation and OEE for a humanoid or mobile robot, from the scorecard's arithmetic (engine/scorecard.js), the
// same as the arms and the scorecard: running over planned hours, running over every hour, and OEE's three parts.
function canonFleet(fleet, id, span) {
  const x = fleetTally([{ hours: fleet.hours.filter(h => h.id === id) }], { from: span.from, to: span.to, cfg: H.state.site }), h = headline(x);
  return { tally: x, planned: x.plannedHours * 60, availability: h.uptime, utilisation: h.utilisation, speed: h.performance, quality: h.quality, oee: h.oee };
}
// Every robot of every kind over [from, to), added up with the same arithmetic. Quality: shift sign-offs for the arms
// (as on the scorecard) and tasks done first time for the rest.
export function groupScore(from, to, kind = 'all') {
  const { state } = H, fleet = state.data.fleet, ppc = state.site.partsPerCycle || 1;
  const xs = [], arms = state.robots.length && (kind === 'all' || kind === 'arm'), frs = fleet ? fleet.robots.filter(R => kind === 'all' || R.kind === kind) : [];
  if (arms) xs.push(tally(state.robots, { from, to, cfg: state.site, partsPerCycle: ppc }));
  const fx = frs.length ? fleetTally(frs.map(R => ({ hours: fleet.hours.filter(h => h.id === R.id) })), { from, to, cfg: state.site }) : null;
  if (fx) xs.push(fx);
  const so = arms ? signedOff(state.data.settings.signoffs, from, to) : null;
  const good = (so?.good || 0) + (fx?.good || 0), scrap = (so?.scrap || 0) + (fx?.scrap || 0);
  const x = addTallies(xs);
  return x.robotsWithData ? headline(x, { quality: good + scrap ? { good, scrap } : null }) : null;
}
export function ownCosts() { return H.state.data.settings.costs || {}; }
// What the factory entered for each robot (Money, Your figures) and for an hour of a person's work: one set, so Money,
// Financials, the Overview and George all give the same answer. The demo factory's are made up, and Money says so.
const DEMO_MONEY_FIGS = [{ price: 58000, since: '2025-03-03', people: 0.5, runEurPerMonth: 150 }, { price: 64000, since: '2025-09-15', people: 0.5, runEurPerMonth: 150 }, { price: 72000, since: '2026-04-06', people: 0.5, runEurPerMonth: 180 }];
export function moneyFigs() {
  const { data, robots } = H.state, s = data.settings, m = s.money, rate = +s.labourEurPerHour || undefined;
  if (m || !data.demo) return { robots: {}, ...m, labourEurPerHour: rate ?? m?.labourEurPerHour };
  return { labourEurPerHour: rate ?? LABOUR_EUR_PER_HOUR, robots: Object.fromEntries(robots.map((r, k) => [r.serial, DEMO_MONEY_FIGS[k % DEMO_MONEY_FIGS.length]])) };
}
export const labourRate = () => +moneyFigs().labourEurPerHour || LABOUR_EUR_PER_HOUR;
export function costsOf(rows) { const s = H.state.data.settings; return costs(rows, { days: 7, own: ownCosts(), figs: moneyFigs().robots, labour: labourRate(), eurPerKwh: +s.priceEurPerKwh || 0.28, hoursPerWeek: +s.hoursPerWeek || 80 }); }
export function ctxOf(all, cost) {
  const s = H.state.data.settings;
  const lines = all.fleet ? lineOutput(all.fleet, s.lines || [], all.span) : [];
  const tasks = all.fleet ? taskLog(all.fleet, all.span) : null;
  const stops = all.rows.filter(r => r.kind === 'arm' && r.down).flatMap(r => r.down.rows.filter(x => x.seconds > 0).map(x => ({ label: `${x.label} (arms)`, seconds: x.seconds, stops: x.stops })));
  const merged = new Map(); for (const x of stops) { const m = merged.get(x.label) || { label: x.label, seconds: 0, stops: 0 }; m.seconds += x.seconds; m.stops += x.stops; merged.set(x.label, m); }
  // since: when the site's first robot was connected. In its first week the answers say "since Monday", not "in the last 7 days".
  const since = firstDay(all);
  return { rows: all.rows, machines: all.machines, lines, tasks, cost, stops: [...merged.values()], since, now: dataEndOf(all), period: weekWords(since, dataEndOf(all), H.state.site.timezone), orders: { rows: orderPlan().S.rows, now: H.dataEnd() }, tz: H.state.site.timezone };
}

// ---- History, anomalies, changes and economics ---------------------------------------------------------------------
// Each robot's hours in one shape (minutes and units), for anomaly checks and "what changed". Arms report powered and
// productive time and their cycles; humanoids and mobile robots report planned, working, waiting, charging and faults.
// Each robot's hours in one shape from the unified model (engine/model.js): planned by the shifts, as the scorecard
// counts them, so the anomaly checks and "what changed" use the same planned time as uptime and OEE.
function assetHours(all) {
  const byId = new Map(all.rows.map(r => [r.id, r]));
  return feedHours(modelOf(), a => { const r = byId.get(a.id); return r ? { id: r.id, name: r.name, href: r.href, kind: r.kind } : null; });
}
// The unified model for the site in view, built once per load of the data (and again after settings change).
const MODELS = new WeakMap();
export function modelOf() {
  const st = H.state, hit = MODELS.get(st.robots);
  if (hit && hit.settings === st.data.settings && hit.fixes === (st.data.settings.fixes || []).length) return hit.M;
  const M = buildModel({ data: st.data, robots: st.robots, site: st.site });
  MODELS.set(st.robots, { M, settings: st.data.settings, fixes: (st.data.settings.fixes || []).length });
  return M;
}
const dataEndOf = all => fleetEnd(all.fleet) || H.dataEnd();
const firstDay = all => { const t = [...all.rows, ...all.machines].map(r => r.since).filter(v => v != null); return t.length ? Math.min(...t) : null; };
function anomOf(all) { return anomalies(assetHours(all), dayStartOf); }
function changedOf(all) { const end = dataEndOf(all); return whatChanged(assetHours(all), { from: end - 7 * DAY, to: end }, { from: end - 14 * DAY, to: end - 7 * DAY }); }
export function econOpts(all) {
  const s = H.state.data.settings;
  return { days: 7, now: dataEndOf(all), own: ownCosts(), figs: moneyFigs().robots, eurPerKwh: +s.priceEurPerKwh || 0.28, labour: labourRate(), financeRate: (+s.financeRatePct || 0) / 100,
    marginPerPart: +s.marginPerPart || 0, eurPerStoppedHour: +s.eurPerStoppedHour || 0, lines: all.fleet ? lineOutput(all.fleet, s.lines || [], all.span) : [] };
}
// Said where a year's figures would be, while a robot has less than a full week of hours to scale up.
export function tooNew(E) {
  const Y = E.young, last = Math.max(0, ...Y.map(r => r.since)), day = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  return Y.length ? `Yearly figures need a full week of running hours. ${Y.length === 1 ? `${esc(Y[0].name)} was` : `${num(Y.length)} robots were`} connected ${Y.length === 1 ? `on ${day(last)}` : 'this week'}, so ${Y.length === 1 ? 'its' : 'their'} figures start on ${day(last + 7 * DAY)}.` : '';
}
export const econRows = all => all.rows.filter(r => r.kind !== 'machine' && (r.sched || r.work));
// What a factory-notes goal is measured against: the last 7 days of data for its robot, line or the site, as a
// daily average for figures that add up when the goal is "a day". null when the data can't say.
function goalActual(g) { try {
      const M = modelOf(), end = M.site.end; if (!end) return null;
      const scope = g.subject.startsWith('robot:') ? { asset: g.subject.slice(6) } : g.subject.startsWith('line:') ? { line: g.subject.slice(5) } : {};
      if (scope.asset && !M.assets.some(a => a.id === scope.asset)) return null;
      const v = factsOf(M, scope, { from: end - 7 * DAY, to: end })[g.metric];
      return v == null || !Number.isFinite(v) ? null : ADDITIVE.has(g.metric) && g.per === 'day' ? v / 7 : v;
    } catch { return null; } }
export function askCtx(all, ctx) {
  const o = econOpts(all), rows = econRows(all), econ = economics(rows, o);
  return { ...ctx, feeds: assetHours(all), get facts() { return H.state.data.settings?.facts || []; }, noShifts: H.state.site.noShifts, wear: H.state.robots.map(r => { const w = H.analysis(r)?.trend; return { id: r.serial, name: H.nameOf(r), ready: !!w?.ready, steady: w?.steady }; }), goalActual, econ, weak: weakest(econ), changed: changedOf(all), anom: anomOf(all), util10: scenario(rows, 'util', 10, o) };
}
// What kind of line a sentence in an answer is (the labels are engine/ask.js's own). With an address, the label is the way
// to the evidence.
const ATAG = { fact: ['measured', 'Fact'], calculated: ['calculated', 'Calculated'], estimate: ['estimated', 'Estimate'], prediction: ['projected', 'Prediction'], recommendation: ['rec', 'Recommendation'], note: ['note', 'Note'] };
export const atag = (k, href) => href ? `<a class="basis b-${ATAG[k][0]}" href="${esc(href)}" aria-label="${ATAG[k][1]}: see the evidence">${ATAG[k][1]}</a>` : `<span class="basis b-${ATAG[k][0]}">${ATAG[k][1]}</span>`;
export const dShort = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
// ---- Pieces --------------------------------------------------------------------------------------------------------
export const kindIcon = k => `<svg class="kic" viewBox="0 0 24 24" aria-hidden="true">${{
  humanoid: '<circle cx="12" cy="4.5" r="2.2"/><path d="M8.5 9h7l-1 6h-5z"/><path d="M9.5 15l-1 6.5M14.5 15l1 6.5M8.5 9.5l-2.5 5M15.5 9.5l2.5 5"/>',
  amr: '<rect x="3" y="9" width="18" height="8"/><path d="M5 9V6.5h14V9"/><circle cx="7" cy="19" r="1.6"/><circle cx="17" cy="19" r="1.6"/>',
  arm: '<path d="M4 21h10M7 21v-4h4v4M9 17l3-8 7-3M19 6v4"/><rect x="10.5" y="7.5" width="3" height="3"/>',
  machine: '<rect x="3" y="6" width="18" height="13"/><rect x="6" y="9" width="8" height="7"/><path d="M17 9v2M17 13v2"/>' }[k] || ''}</svg>`;
export const simTag = r => r.simulated ? ' <span class="prov simulated simtag">Simulated</span>' : '';
// word: false for a figure that has no good or bad (a count, a cost): it then gets no colour either.
// Said instead of "every robot is at its normal" while a robot's normal is still being learned (its first 3 days).
export function learnNote(rows) {
  const L = rows.filter(r => r.level === 'learning');
  if (!L.length) return '';
  const until = Math.max(0, ...L.map(r => r.learnUntil || 0)), when = until ? ` Findings start ${new Date(until * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'long', day: 'numeric', month: 'long' })}.` : ' Findings start after 3 days of data.';
  return `Halberd is still learning what normal looks like for ${L.length === 1 ? esc(L[0].name) : `${L.length} robots`}, so it can't yet say whether ${L.length === 1 ? 'it is' : 'they are'} at ${L.length === 1 ? 'its' : 'their'} normal.${when}`;
}
// Where each robot's scheduled time went, as one stacked bar a robot: the colour-coded chart of the command centre.
const TIME = [['work', 'Working', 't-work'], ['idle', 'Waiting', 't-idle'], ['charge', 'Charging', 't-charge'], ['maint', 'Upkeep', 't-maint'], ['fault', 'Fault', 't-fault']];
export function timeBars(rows, { max = 99 } = {}) {
  const rs = rows.filter(r => r.sched).slice(0, max);
  if (!rs.length) return '<p class="small muted">No time recorded yet.</p>';
  return `<ul class="tbars">${rs.map(r => `<li><a href="${r.href}">${kindIcon(r.kind)}<span>${esc(r.name)}</span></a><span class="tbar" role="img" aria-label="${esc(r.name)}: ${TIME.filter(([k]) => r[k]).map(([k, w]) => `${w} ${pc(r[k] / r.sched)}`).join(', ')}">${TIME.filter(([k]) => r[k] > 0).map(([k, w, c]) => `<i class="${c}" style="width:${(r[k] / r.sched * 100).toFixed(2)}%" data-tip="${w}: ${hrs(r[k])}"></i>`).join('')}</span><b>${pc(r.work / r.sched)}</b></li>`).join('')}</ul>
<p class="tkey">${TIME.filter(([k]) => rs.some(r => r[k] > 0)).map(([, w, c]) => `<span><i class="${c}"></i>${w}</span>`).join('')}</p>`;
}
export const planned = (title, text) => `<div class="planned"><p><span class="ptag">Planned</span><b>${esc(title)}</b></p><p class="small muted">${esc(text)}</p></div>`;

export const STATUS_SIG = { Working: 'ok', Charging: 'info', Idle: 'watch', Stopped: 'none', Fault: 'act', Offline: 'none' };
// ---- Day by day ----------------------------------------------------------------------------------------------------
// The site's last 14 days, day by day, from the same hourly records the rows come from: scheduled and working minutes,
// tasks and cycles done, tasks failed, robots that worked, and units out of each line against its target. Days with
// nothing scheduled (weekends) are dropped, so a trend line shows working days only.
// Every time zone's offset is a whole number of quarter hours, so local midnight falls on a quarter-hour boundary in UTC
// and every moment in the same UTC quarter hour has the same day start: worked out once per quarter hour and kept.
const DS_CACHE = new Map();
export function dayStartOf(t) { const tz = H.state.site.timezone, q = Math.floor(t / 900) * 900, key = `${tz}|${q}`;
  let v = DS_CACHE.get(key);
  if (v == null) { const loc = new Date(new Date(q * 1000).toLocaleString('en-US', { timeZone: tz })); v = q - (loc.getHours() * 3600 + loc.getMinutes() * 60 + loc.getSeconds()); if (DS_CACHE.size > 50000) DS_CACHE.clear(); DS_CACHE.set(key, v); }
  return v; }
export function daily(all, n = 14) {
  const end = H.dataEnd() || fleetEnd(all.fleet), s = H.state.data.settings, lines = s.lines || [], ppc = H.state.site.partsPerCycle || 1;
  const days = []; for (let k = n - 1; k >= 0; k--) { const a = dayStartOf(end - 1 - k * DAY); days.push({ a, b: a + DAY, sched: 0, work: 0, done: 0, failed: 0, active: 0, out: 0, target: 0 }); }
  const fh = all.fleet?.hours || [];
  for (const d of days) {
    const ids = new Set();
    for (const h of fh) if (h.from >= d.a && h.from < d.b) { d.sched += h.sched; d.work += h.work; d.done += h.done; d.failed += h.failed; if (h.work > 0) ids.add(h.id); }
    // Arms from the unified model's hours: planned minutes from the shifts and the running minutes inside them.
    for (const R of H.state.robots) for (const h of modelOf().hours.get(R.serial) || []) { if (h.t < d.a || h.t >= d.b) continue;
      d.sched += h.planned; d.work += h.planned ? h.work || 0 : 0; d.done += h.cycN || 0; if (h.work > 0) ids.add(R.serial); }
    d.active = ids.size; d.partial = d.b > end;
    if (lines.length) for (const L of lines) for (const h of fh) if (h.id === L.last && h.from >= d.a && h.from < d.b) { d.out += h.done; d.target += L.target * h.sched / 60; }
  }
  // A site without line targets: parts from the last arm on the line against its normal day, the average of the
  // working days before these 14.
  let unit = 'units', targetName = 'Target';
  if (!lines.length) {
    const lr = H.state.robots.at(-1);
    if (lr) {
      const parts = (a, b) => lr.hours.filter(h => { const t = Date.parse(h.periodFrom) / 1000; return t >= a && t < b; }).reduce((n, h) => n + (h.summary?.cycles?.length || 0), 0) * ppc;
      for (const d of days) d.out = parts(d.a, d.b);
      const before = []; for (let a = dayStartOf(days[0].a - 1); before.length < 40 && a > days[0].a - 60 * DAY; a = dayStartOf(a - 1)) { const v = parts(a, a + DAY); if (v) before.push(v); }
      const normal = before.length ? before.reduce((x, y) => x + y, 0) / before.length : null;
      const on = (a, b) => lr.hours.some(h => { const t = Date.parse(h.periodFrom) / 1000; return t >= a && t < b && (h.summary?.poweredMinutes || 0) > 0; });
      for (const d of days) d.target = normal && on(d.a, d.b) ? normal : 0;
      unit = 'parts'; targetName = 'Normal day';
    }
  }
  return { days: days.filter(d => d.sched > 0 && (lines.length || d.target > 0 || d.out > 0)), all: days, unit, targetName, lineName: lines.length ? lines.map(L => L.id).join(' and ') : (H.state.robots.at(-1) ? H.nameOf(H.state.robots.at(-1)) : '') };
}
const half = (D, k) => { const cut = D.all[7].a; return D.days.filter(d => k ? d.a >= cut : d.a < cut); };

// ---- Overview: the floor ------------------------------------------------------------------------------------------
// The factory itself is the home (design direction, doc 25; plan, doc 26 F2): a horizon bar with the site, the shift,
// the lenses and Ask or jump; one line of key figures, each opening its full view; the floor, with a mark over each
// robot that needs someone; Needs you in the margin; and the day's events along the bottom.
// sel: the robot or machine selected on the floor (its card shows); panel: its full panel docked on the right.
const ovView = { sel: null, plan: false, panel: false, moves: {}, tried: null, planCrit: null };
// Planning needs room to drag and a pointer; phones keep the live floor.
const planRoom = () => matchMedia('(min-width: 900px)').matches;
const LENSES = [['overview', 'Overview'], ['fleet', 'Fleet'], ['production', 'Production'], ['maintenance', 'Maintenance'], ['safety', 'Safety'], ['financials', 'Financials']];
// The horizon bar, shared with the lenses as they move onto the floor (F4).
// lens: on the floor, the lens shown; the lenses are then buttons that change the floor in place. Elsewhere they link to
// each lens's full view.
function horizon(cur, { title, where, plan = null, lens = null }) {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const lensNav = lens != null ? `<div class="hz-lens" role="group" aria-label="Lenses on the floor">${LENSES.map(([k, w]) => `<button type="button" class="hz-lb" data-lens="${k}" aria-pressed="${k === lens}">${w}</button>`).join('')}</div>`
    : `<nav class="hz-lens" aria-label="Lenses">${LENSES.map(([k, w]) => `<a href="#/${k}"${k === cur ? ' aria-current="page"' : ''}>${w}</a>`).join('')}</nav>`;
  return `<header class="hz"><div class="hz-id"><h1>${esc(title)}</h1><p class="small muted">${where}</p></div>
${lensNav}
<div class="hz-act">${plan != null ? `<button type="button" class="secondary hzplan" id="hzPlan" aria-pressed="${plan}">Plan</button>` : ''}<button type="button" class="secondary hzask" id="hzAsk">Ask or jump <kbd>${isMac ? '⌘K' : 'Ctrl+K'}</kbd></button></div></header>`;
}
// The shift running at t in the site's time, from Settings.
function shiftAt(t) {
  const sh = H.state.site.shifts || [], tz = H.state.site.timezone;
  const h = +new Date(t * 1000).toLocaleString('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' });
  const x = sh.find(s => s.from <= s.to ? h >= s.from && h < s.to : h >= s.from || h < s.to);
  return x && !H.state.site.noShifts ? x.name : null;
}
// The day's events as a strip: a mark at each time, the shape by its tone, the part after the last reading dashed.
const TL_SHAPE = { act: 'crit', watch: 'warn', good: 'good', note: 'note' };
// Laid out in shares of its width, so words and marks keep one size at every width.
function dayStrip(entries, end, tz) {
  const from = end - DAY, list = entries.filter(e => e.at > from && e.at <= end && e.kind !== 'comment').slice(0, 40);
  const X = t => `${(1 + (t - from) / DAY * 98).toFixed(2)}%`;
  const hrs = []; for (let k = 0; k <= 24; k += 6) { const t = from + k * 3600, x = X(t); hrs.push(`<line class="tsk" x1="${x}" x2="${x}" y1="26" y2="34"/><text class="tsl" x="${k ? k === 24 ? '100%' : x : 0}" y="52" text-anchor="${k ? k === 24 ? 'end' : 'middle' : 'start'}">${esc(new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' }))}</text>`); }
  const mk = e => { const x = X(e.at), sh = TL_SHAPE[e.tone] || 'note', say = `${new Date(e.at * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' })}: ${e.title}${e.where ? `, ${e.where}` : ''}`;
    const id = e.subject?.startsWith('robot:') ? e.subject.slice(6) : '';
    const g = MARKS[sh] ? MARKS[sh](0, 30, 7) : sh === 'good' ? '<circle class="tsg" cx="0" cy="30" r="4.5"/>' : '<line class="tsn" x1="0" x2="0" y1="23" y2="37"/>';
    return `<g class="tsmark" tabindex="0" role="button" data-tl="${esc(id)}" data-href="${esc(id ? `#/robot/${encodeURIComponent(id)}/timeline` : '#/timeline')}" aria-label="${esc(say)}"><title>${esc(say)}</title><svg x="${x}">${g}<rect class="fv-hit" x="-9" y="16" width="18" height="28"/></svg></g>`; };
  return `<section class="tstrip" aria-label="The last 24 hours"><div class="tshead"><h2>The last 24 hours</h2><a class="small" href="#/timeline">Open the timeline</a></div>
${list.length ? '' : '<p class="small muted">Quiet: nothing was logged.</p>'}
<svg role="group" aria-label="${list.length} event${list.length === 1 ? '' : 's'} in the last 24 hours"><line class="tsline" x1="1%" x2="99%" y1="30" y2="30"/>${hrs.join('')}${list.map(mk).join('')}</svg></section>`;
}
// ---- Lenses: what the floor shows (doc 26 F4) ---------------------------------------------------------------------
// Each lens is the same floor with its own marks, a figure under each area's name, what it leaves in the background,
// and its own margin ending in a link to its full view. Every figure comes from the same calculations the full views use.
const sevRank = { crit: 0, warn: 1, attn: 2 };
function lensOf(k, { all, layout, issues, orders, lines, end, byId, mkSvg }) {
  const areaOf = Object.fromEntries(layout.items.map(i => [i.id, i.area])), areaIds = layout.areas.map(a => a.id);
  const pickBtn = (id, title, fact, sev) => `<li><button type="button" class="nyi" data-pick="${esc(id)}">${sev ? mkSvg(sev) : '<span></span>'}<span><b>${esc(byId.get(id)?.name || id)}</b>${title ? `<span>${esc(title)}</span>` : ''}${fact ? `<span class="small muted">${esc(fact)}</span>` : ''}</span></button></li>`;
  const full = (href, w) => `<p class="lensfull"><a class="btn secondary lensgo" href="${href}">Open ${w} in full</a></p>`;
  const byArea = fn => { const out = {}; for (const id of Object.keys(areaOf)) { const a = areaOf[id]; if (a) (out[a] ||= []).push(id); } return Object.fromEntries(areaIds.map(a => [a, fn(out[a] || [], a)]).filter(([, v]) => v)); };
  const pl = (n, w, ws = `${w}s`) => `${num(n)} ${n === 1 ? w : ws}`;
  if (k === 'fleet') {
    const rs = all.rows, ORDER = ['Fault', 'Stopped', 'Offline', 'Idle', 'Charging', 'Working'];
    const notes = byArea(ids => { const r = ids.map(i => byId.get(i)).filter(x => x && x.kind !== 'machine'); if (!r.length) return null; const w = r.filter(x => x.status === 'Working').length;
      return { text: `${num(w)} of ${num(r.length)} working`, tone: r.some(x => x.status === 'Fault') ? 'act' : '' }; });
    const groups = ORDER.map(st => [st, rs.filter(r => (r.status || 'Offline') === st)]).filter(([, l]) => l.length);
    return { word: 'fleet', issues: issues.filter(i => byId.get(i.subject)?.kind !== 'machine'), notes, dim: all.machines.map(m => m.id), key: 'Each area shows how many of its robots are working. Machines are faded.',
      margin: () => `<h2>Fleet</h2><p class="small">${num(rs.filter(r => r.status === 'Working').length)} of ${pl(rs.length, 'robot')} working at the last reading.</p>
${groups.map(([st, l]) => `<h3 class="nyh">${esc(st)}, ${num(l.length)}</h3><ul class="nylist">${l.slice(0, 8).map(r => pickBtn(r.id, r.task === st ? '' : r.task || '', r.area === st ? '' : r.area || '', issues.find(i => i.subject === r.id)?.sev)).join('')}</ul>${l.length > 8 ? `<p class="small muted">And ${num(l.length - 8)} more on Fleet.</p>` : ''}`).join('')}
${full('#/fleet', 'Fleet')}` };
  }
  if (k === 'production') {
    const byLine = Object.fromEntries(lines.map(Ln => [Ln.id, Ln])), tone = sh => sh == null ? '' : sh < 0.85 ? 'act' : sh < 0.95 ? 'watch' : 'ok';
    const notes = byArea((ids, a) => { const Ln = byLine[a]; return Ln && Ln.target ? { text: `${pc(Ln.share)} of target`, tone: tone(Ln.share) } : null; });
    const inLine = id => !!byLine[areaOf[id]];
    const late = orders;
    return { word: 'production', issues: lines.length ? issues.filter(i => inLine(i.subject) || i.consequence?.kind === 'line') : issues, notes, dim: lines.length ? Object.keys(areaOf).filter(id => !inLine(id)) : [],
      key: lines.length ? 'Each line shows its output against target over the last 7 days. Robots off the lines are faded.' : 'Set up your lines in Settings to see output against target on each area.',
      margin: () => `<h2>Production</h2>${lines.length ? `<ul class="lnlist">${lines.map(Ln => `<li><span><b>${esc(Ln.id)}</b><span class="small muted">${num(Ln.done)} of ${num(Ln.target)} units, 7 days</span></span><span class="lnbar" aria-hidden="true"><i class="${tone(Ln.share) || 'ok'}" style="width:${Math.min(100, (Ln.share || 0) * 100).toFixed(1)}%"></i></span><b class="lnpc">${pc(Ln.share)}</b></li>`).join('')}</ul>` : '<p class="small muted">No lines with a target yet. <a href="#/settings">Add your lines</a> to compare output with plan.</p>'}
${late.length ? `<h3 class="nyh">Orders that finish late</h3><ul class="nylist">${late.map(o => `<li><a class="nyi" href="${o.href}">${mkSvg(o.sev)}<span><b>${esc(o.name)}</b><span class="small muted">${esc(o.fact)}</span></span></a></li>`).join('')}</ul>` : '<p class="small">Every open order finishes on time on the current plan.</p>'}
${full('#/production', 'Production')}` };
  }
  if (k === 'maintenance') {
    const reqs = (H.state.sim?.requests || []).filter(q => q.open);
    const marks = [];
    for (const r of all.rows) { const sv = r.service; if (sv && (sv.overdue || (sv.days != null && sv.days <= 14))) marks.push({ id: `${r.id}:service`, subject: r.id, name: r.name, sev: sv.overdue ? 'warn' : 'attn', title: sv.overdue ? 'Service overdue' : 'Service due', fact: sv.overdue ? `${Math.round(sv.hours)} h past the service interval` : `Due in about ${sv.days} day${sv.days === 1 ? '' : 's'} (${Math.round(sv.hours)} running hours)`, explain: null, basis: 'The service interval in Settings and its running hours.', consequence: null }); }
    for (const i of issues.filter(i => i.sev === 'attn')) if (!marks.some(m => m.subject === i.subject)) marks.push(i);
    for (const q of reqs) if (!marks.some(m => m.subject === q.asset)) marks.push({ id: `${q.asset}:request`, subject: q.asset, name: q.asset, sev: 'warn', title: 'Maintenance requested', fact: q.note || 'Requested in the demo', explain: null, basis: 'A request made in this demo (simulated).', consequence: null });
    marks.sort((a, b) => sevRank[a.sev] - sevRank[b.sev]);
    const on = new Set(marks.map(m => m.subject));
    const notes = byArea(ids => { const n = ids.filter(i => on.has(i)).length; return n ? { text: `${pl(n, 'service', 'services')} due`, tone: 'watch' } : null; });
    return { word: 'maintenance', issues: marks, notes, dim: Object.keys(areaOf).filter(id => !on.has(id)), key: 'Rings and marks show service due in the next 14 days, overdue service and open requests. The rest is faded.',
      margin: () => `<h2>Maintenance</h2>${marks.length ? `<ul class="nylist">${marks.map(m => pickBtn(m.subject, m.title, m.fact, m.sev)).join('')}</ul>` : '<p class="small">No service due in the next 14 days and no open requests.</p>'}
${full('#/maintenance', 'Maintenance')}` };
  }
  if (k === 'safety') {
    const inc = safetyIncidents(all).filter(e => e.at > end - DAY && e.at <= end), by = {};
    for (const e of inc) { const o = (by[e.id] ||= { id: e.id, estop: 0, guard: 0, zone: 0, last: e.at }); o[e.type] = (o[e.type] || 0) + 1; }
    const marks = Object.values(by).map(o => { const n = o.estop + o.guard + o.zone;
      return { id: `${o.id}:safety`, subject: o.id, name: byId.get(o.id)?.name || o.id, sev: o.estop || o.guard >= 3 ? 'crit' : 'warn', title: o.estop ? 'Emergency stop' : o.guard ? `${pl(o.guard, 'protective stop')}` : 'Person in the safety field',
        fact: `${pl(n, 'safety event')} in the last 24 hours${o.zone && (o.estop || o.guard) ? `, ${num(o.zone)} with a person in the field` : ''}`, explain: o.estop ? 'Find out who pressed it and why before the next shift.' : o.guard ? 'Repeated stops usually mean a fixture, a path or a person too close: see what came before each.' : 'Check the walkway and the floor markings.', basis: 'The robot\'s own safety log.', consequence: null }; })
      .sort((a, b) => sevRank[a.sev] - sevRank[b.sev]);
    const on = new Set(marks.map(m => m.subject)), arms = new Set(all.rows.filter(r => r.kind === 'arm').map(r => r.id));
    const notes = byArea(ids => { const n = ids.reduce((t, i) => t + (by[i] ? by[i].estop + by[i].guard + by[i].zone : 0), 0); if (n) return { text: pl(n, 'safety event'), tone: ids.some(i => by[i]?.estop) ? 'act' : 'watch' };
      return ids.some(i => arms.has(i)) ? { text: 'No stops', tone: 'ok' } : null; });
    const wk = safetyIncidents(all).filter(e => e.at > end - 7 * DAY && e.at <= end).length;
    return { word: 'safety', issues: marks, notes, zones: true, dim: Object.keys(areaOf).filter(id => !on.has(id) && !arms.has(id)), key: 'Hatched: each arm\'s restricted zone while it runs (about its reach). Marks and figures are for the last 24 hours.',
      margin: () => `<h2>Safety</h2>${marks.length ? `<ul class="nylist">${marks.map(m => pickBtn(m.subject, m.title, m.fact, m.sev)).join('')}</ul>` : '<p class="small">No emergency stops, protective stops or zone entries in the last 24 hours.</p>'}
<p class="small muted">${pl(wk, 'safety event')} in the last 7 days.</p>${full('#/safety', 'Safety')}` };
  }
  if (k === 'financials') {
    const E = economics(econRows(all), econOpts(all)), c = costsOf(all.rows), priced = E.lost.some(x => x.lostEur != null);
    const agg = {}; for (const x of E.lost) { const a = areaOf[x.row.id]; if (!a) continue; const o = (agg[a] ||= { eur: 0, min: 0, priced: false }); o.min += x.lostMin || 0; if (x.lostEur != null) { o.eur += x.lostEur; o.priced = true; } }
    const notes = byArea((ids, a) => { const o = agg[a]; if (!o || !o.min) return null; return o.priced && o.eur > 0 ? { text: `${H.eur(o.eur)} lost`, tone: 'act' } : { text: `${(o.min / 60).toFixed(1)} h lost`, tone: '' }; });
    const marks = E.lost.filter(x => x.lostEur > 0).map(x => ({ id: `${x.row.id}:lost`, subject: x.row.id, name: x.row.name, sev: 'warn', title: `${H.eur(x.lostEur)} of output lost`, fact: `${(x.lostMin / 60).toFixed(1)} h lost to faults and waiting in 7 days`, explain: x.lostNote, basis: 'Lost minutes times its units per running minute, priced at your margin per part.', consequence: null }));
    const rank = Object.entries(agg).filter(([, o]) => o.min).sort((p, q) => (q[1].eur - p[1].eur) || (q[1].min - p[1].min));
    return { word: 'financials', issues: marks, notes, dim: [], key: priced ? 'Each area shows the output it lost in the last 7 days, priced where its line missed its target.' : 'Each area shows the hours its robots lost to faults and waiting in 7 days. Add a margin per part in Settings to price them.',
      margin: () => `<h2>Financials</h2><p class="small">The robots did ${H.eur(c.labourEur)} of labour for ${H.eur(c.cost)} in the last 7 days: ${H.eur(c.labourEur - c.cost)} net ${basis('estimated')}.</p>
<h3 class="nyh">Lost output by area</h3>${rank.length ? `<ul class="lnlist two">${rank.map(([a, o]) => `<li><span><b>${esc(a)}</b><span class="small muted">${(o.min / 60).toFixed(1)} h lost to faults and waiting</span></span><b class="lnpc">${o.priced ? H.eur(o.eur) : '<span class="muted">Not priced</span>'}</b></li>`).join('')}</ul>` : '<p class="small">No lost time recorded in the last 7 days.</p>'}
${full('#/financials', 'Financials')}` };
  }
  return { issues, notes: {}, dim: [] };
}
function overviewPage() {
  const { state } = H;
  if (!state.robots.length && !state.data.fleet) return H.home();
  const all = allRows(), robots = all.rows, cost = costsOf(robots), ctx = ctxOf(all, cost);
  const end = H.dataEnd() || fleetEnd(all.fleet), D = daily(all), wk = half(D, true), tz = state.site.timezone;
  const G = groupScore(end - 7 * DAY, end) || {};
  const tot = (ds, k) => ds.reduce((n, d) => n + d[k], 0);
  // The key figures: plain type in one line, each a link to its full view.
  const working = robots.filter(r => r.status === 'Working').length;
  const lines = ctx.lines;
  const out = lines.length ? (() => { const d = lines.reduce((n, L) => n + (L.done || 0), 0), t = lines.reduce((n, L) => n + (L.target || 0), 0); return t ? d / t : null; })() : (tot(wk, 'target') ? tot(wk, 'out') / tot(wk, 'target') : null);
  // The Tasks store's view, worked out once for the figure, Needs you and the suggestions.
  const kit = agentKit(), box = siteInbox(kit), tasks = { open: box.view.open.length }; H.markWaiting(box.counts);
  const fig = (href, v, k, how, sig = '') => `<a class="kf${sig ? ` ${sig}` : ''}" href="${href}" data-tip="${esc(how)}"><b>${v}</b><span>${k}</span></a>`;
  const figs = [
    robotFig(fig, robots),
    out != null ? fig('#/production', pc(out), lines.length ? 'output against target, 7 days' : 'parts against a normal week', lines.length ? 'Units from the last robot on each line against its target, over the last 7 days.' : robots.length > 1 ? 'Parts from the last robot on the line against its normal days.' : 'Its parts against its normal days.', sigOf(out, 0.95, 0.85) === 'act' ? 'act' : '') : '',
    G.uptime != null ? fig('#/intelligence', pc(G.uptime), 'uptime, 7 days', HEADLINE.uptime.how) : '',
    G.utilisation != null ? fig('#/intelligence', pc(G.utilisation), 'utilisation, 7 days', HEADLINE.utilisation.how) : '',
    tasks ? fig('#/tasks', num(tasks.open), `open task${tasks.open === 1 ? '' : 's'}`, 'Tasks on the Tasks page that are not done yet.') : '',
  ].filter(Boolean).join('');
  // The floor's own marks: each robot's worst problem.
  const issues = floorIssues(all), names = Object.fromEntries([...robots, ...all.machines].map(r => [r.id, r.name]));
  const SEV = { crit: 'Act now', warn: 'Watch', attn: 'Service due' };
  const { layout } = mapItems(all);
  const every = [...robots, ...all.machines], byId = new Map(every.map(r => [r.id, r]));
  const lp = new URLSearchParams(location.hash.split('?')[1] || '').get('lens');
  if (lp != null || !ovView.lens) ovView.lens = LENSES.some(([k]) => k === lp) ? lp : 'overview';
  const L = lensOf(ovView.lens, { all, layout, issues, orders: box.orders, lines, end, byId, mkSvg });
  // Plan: the floor as a lapis drawing with the proposal's moves drawn on it. Marks leave the drawing; the live inset keeps them.
  if (ovView.plan && !planRoom()) ovView.plan = false;
  const planOn = ovView.plan;
  for (const id of Object.keys(ovView.moves)) if (!layout.items.some(i => i.id === id) || !layout.areas.some(a => a.id === ovView.moves[id])) delete ovView.moves[id];
  const PL = planOn ? moveLayout(layout, ovView.moves) : null;
  const drawFloor = size => floorView(planOn ? PL.layout : layout, { ...size, issues: planOn ? [] : L.issues, sel: ovView.sel, mode: planOn ? 'plan' : 'live', names, label: planOn ? 'Floor plan' : `Factory floor${L.word ? `, ${L.word}` : ''}`, notes: planOn ? {} : L.notes, zones: !planOn && L.zones, dim: planOn ? [] : L.dim, from: PL?.from || {} });
  const size = floorSize(document.getElementById('ovFloor')), floorSvg = drawFloor(size);
  if (ovView.sel && !byId.has(ovView.sel)) { ovView.sel = null; ovView.panel = false; }
  const qsel = new URLSearchParams(location.hash.split('?')[1] || '').get('sel'); if (qsel && byId.has(qsel) && ovView.qsel !== qsel) { ovView.sel = qsel; ovView.panel = false; } ovView.qsel = qsel;
  const issueOf = id => L.issues.find(i => i.subject === id) || null;
  const now = () => Math.floor(Date.now() / 1000);
  const work = () => { try { return H.work?.() || []; } catch { return []; } };
  // Needs you: the site's inbox (engine/inbox.js), the same items and counts as Today and Tasks. A robot's worst problem picks
  // the robot on the floor; anything else opens its own page.
  const needHtml = () => { const B = siteInbox(kit); H.markWaiting(B.counts);
    const top = new Set(issues.map(i => issueKey(i.id)));
    const row = i => { const body = `${mkSvg(i.sev)}<span><b>${esc(i.name || i.title)}</b>${i.name ? `<span>${esc(i.title)}</span>` : ''}<span class="small muted">${esc(i.checking || i.task ? (i.fact || '').replace(/\.$/, '') : i.fact || '')}${i.checking ? '. Halberd is checking the repair' : i.task ? `. ${i.owner ? `With ${esc(i.owner)}` : 'Task open, no owner yet'}` : ''}</span></span><span class="vh">, ${SEV[i.sev]}</span>`;
      return i.source === 'fixed' ? `<li class="nyfixed"><span><b>${esc(i.title)}</b><span class="small muted">${esc(i.fact)}</span></span><button type="button" class="secondary nyclose" data-closetask="${esc(i.task.id)}">Close task</button></li>`
        : i.check && top.has(i.id) ? `<li><button type="button" class="nyi" data-pick="${esc(i.subject)}">${body}</button></li>` : `<li><a class="nyi" href="${esc(i.href || '#/tasks')}">${body}</a></li>`; };
    // The first six are shown, the most urgent first; the rest with one press.
    const main = [...B.action, ...B.review], few = ovView.more || main.length <= 7 ? main : main.slice(0, 6), rest = main.length - few.length;
    const part = (w, list) => list.length ? `<h3 class="nyh">${w}</h3><ul class="nylist">${list.map(row).join('')}</ul>` : '';
    const list = part('To act on', few.filter(i => B.action.includes(i))) + part('To review', few.filter(i => B.review.includes(i))) + (rest ? `<p class="nymore"><button type="button" class="linkbtn" id="ovMore">Show ${num(rest)} more</button></p>` : '');
    const sg = B.approval.slice(0, 3);
    const sh = sg.length ? `<h3 class="nyh">To approve</h3><ul class="nylist nysugg">${sg.map((x, k) => `<li class="nys" data-sk="${k}"><p class="nyst"><b>${esc(x.next || x.title)}</b>${x.next ? `<span class="small muted">${esc(x.title)}</span>` : ''}</p>
<div class="nyswhy" id="nysWhy${k}" hidden><p class="small">${esc(x.fact || 'From the findings on this robot.')}</p></div>
<div class="nysact"><button type="button" class="secondary nysok" data-sok="${k}">Approve</button><button type="button" class="quiet nysedit" data-sedit="${k}">Change</button><button type="button" class="quiet nysno" data-sno="${k}">Dismiss</button><button type="button" class="linkbtn nyswhyb" aria-expanded="false" aria-controls="nysWhy${k}" data-swhy="${k}">Why</button></div></li>`).join('')}</ul>
<p class="small muted nysnote">George suggests; approving makes a task for a person. Nothing is sent to a machine.</p>` : '';
    ovView.sugg = sg;
    const calm = main.length ? '' : learnNote(robots) ? `<p class="small">${learnNote(robots)}</p>` : B.hand.length ? '' : `<p class="small">${allWell(all, lines.length, orderPlan().S.rows.length)}</p>`;
    return `<h2>Needs you</h2>${B.counts.total ? `<p class="small nycount" data-inbox="${countsText(B.counts)}">${countsText(B.counts)}</p>` : ''}${calm}${list}${sh}${part('In hand', B.hand)}`; };
  // The plan's margin: the robot picked, the moves so far, Try and Make task. Try's result is simulated and drawn dashed.
  const crit = issues.filter(i => i.sev === 'crit');
  const planHtml = () => { const mv = Object.entries(ovView.moves), r = byId.get(ovView.sel), it = r && PL.layout.items.find(i => i.id === r.id);
    const T = ovView.tried;
    const tryHtml = T ? `<div class="pltried"><p class="pltl"><span class="prov simulated">Simulated</span> What the moves would do to each area, against the robots it has now</p>
${T.changes.length ? `<ul>${T.changes.map(c => `<li><b>${esc(c.area)}</b> ${pc(c.from)} to ${pc(c.to)} of what it needs${c.to < c.from ? ', short' : ''}</li>`).join('')}</ul>` : '<p>No area would change: the robots moved can do the same work where they go.</p>'}</div>` : '';
    return `<h2>Plan</h2><p class="small">Drag a robot to another area, or pick one and choose its area here. Try works out what the moves would do; Make task sends the plan to a person to review.</p>
${r && it && r.kind !== 'machine' ? `<div class="plpick"><p><b>${esc(r.name)}</b> <span class="small muted">in ${esc(it.area)}</span></p><label class="plto">Move to <select id="plTo">${layout.areas.map(a => `<option value="${esc(a.id)}"${a.id === it.area ? ' selected' : ''}>${esc(a.id)}</option>`).join('')}</select></label></div>`
      : r ? `<p class="small muted">${esc(r.name)} is a machine and stays where it is. Pick a robot to move it.</p>` : '<p class="small muted">Select a robot on the drawing to move it.</p>'}
<h3 class="nyh">This plan</h3>${mv.length ? `<ul class="plmoves">${mv.map(([id, to]) => `<li><span><b>${esc(names[id] || id)}</b> from ${esc(PL.from[id]?.area || '')} to ${esc(to)}</span><button type="button" class="linkbtn plundo" data-unmove="${esc(id)}">Take back</button></li>`).join('')}</ul>` : '<p class="small muted">No changes yet.</p>'}
<div class="plact"><button type="button" class="secondary pltry" id="plTry"${mv.length ? '' : ' disabled'}>Try</button><button type="button" class="plmk" id="plTask"${mv.length ? '' : ' disabled'}>Make task</button>${mv.length ? '<button type="button" class="quiet plclear" id="plClear">Clear</button>' : ''}</div>
${tryHtml}<p class="small muted plnote">A plan is a proposal for people to review. Nothing is sent to a robot.</p>`; };
  const insetHtml = () => { if (!planOn) return ''; const seen = ovView.planCrit || new Set();
    return `<div class="plinset" role="status" aria-live="polite"><p class="plil"><b>Live</b> ${crit.length ? `${mkSvg('crit')}${num(crit.length)} to act on now` : 'nothing to act on now'}</p>
${crit.slice(0, 3).map(i => `<p class="small plii">${!seen.has(i.id) ? '<b class="plnew">New</b> ' : ''}${esc(names[i.subject] || i.name)}: ${esc(i.says)}</p>`).join('')}<button type="button" class="secondary plback" id="plBack">Back to live</button></div>`; };
  const marginHtml = () => planOn ? planHtml() : L.margin ? L.margin() : needHtml();
  // The card beside the selected robot on the floor: the reading, George's explanation with its basis, the main action and Why.
  const kindWord = r => r.kind === 'machine' ? 'Machine' : KINDS[r.kind] || 'Robot';
  // What the card and the panel say about one robot or machine, and its next step: the floor's mark with the inbox's item for
  // it, or the worst the inbox lists for it. A mark that only a lens draws (money lost, a request) is not in the inbox, and
  // keeps its own task.
  const onFloor = r => { const B = siteInbox(kit), mark = issueOf(r.id), item = mark ? findItem(B, mark.id) : itemOn(B, r.id);
    const lately = () => work().some(w => w.state === 'done' && w.issue && issueKey(w.issue).toLowerCase() === issueKey(mark.id).toLowerCase() && now() - w.closedAt < 7 * 86400);
    if (item || !mark || lately()) return { B, i: mark || item, item, step: nextStep(item, { href: r.href }) };
    const step = taskOn(work())(mark.id) ? { do: 'open', text: 'Open Tasks', href: '#/tasks', more: [] } : { do: 'take', text: mark.sev === 'attn' ? 'Book the service' : 'Make a task', more: [] };
    return { B, i: mark, item: { id: mark.id, sev: mark.sev, name: r.name, title: mark.says || mark.title, next: mark.fact, href: r.href }, step }; };
  const factHtml = (i, item) => { const href = item && findingHref(item.id), b = `<b>${esc(i.says || i.title)}</b>`;
    return `<p class="fcfact">${mkSvg(i.sev)}<span>${href ? `<a href="${esc(href)}">${b}</a>` : b}<span class="small">${esc(i.fact)}</span></span></p>`; };
  const cardHtml = () => { const r = byId.get(ovView.sel); if (!r || ovView.panel || planOn) return '';
    const { i, item, step } = onFloor(r), a = anchorOf(floorSvg, r.id) || { x: 0.5, y: 0.5, half: 0 }, left = a.x > 0.55;
    return `<section class="fcard${left ? ' fcl' : ''}" id="ovCard" aria-labelledby="ovCardH" style="left:${((a.x + (left ? -a.half : a.half)) * 100).toFixed(2)}%;top:${(a.y * 100).toFixed(2)}%">
<button type="button" class="fcclose" id="ovCardX" aria-label="Close the card"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
<p class="fckind small muted">${esc(kindWord(r))}${r.area ? `, ${esc(r.area)}` : ''}${simTag(r)}</p><h3 id="ovCardH" aria-level="2">${esc(r.name)}</h3>
${i ? `${factHtml(i, item)}${i.explain ? `<p class="small fcwhy">${esc(i.explain)}${i.basis ? ` <span class="muted">Basis: ${esc(i.basis)}</span>` : ''}</p>` : ''}${whatHtml(step, item)}`
      : `<p class="fcfact"><span><b>${esc(r.status || 'No reading')}</b>${r.task ? `<span class="small">${esc(r.task)}</span>` : ''}</span></p><p class="small muted fcwhy">At its normal: nothing needs you here.</p>`}
<div class="fcact">${stepHtml(step, item?.id || r.id, { more: false })}<button type="button" class="quiet fcmore" id="ovCardWhy" aria-expanded="false" aria-controls="ovMargin">${i ? 'Why' : 'Details'}</button></div></section>`; };
  // The panel, docked on the right: the evidence, the explanation, the actions and, in a demo, the simulated controls.
  const panelHtml = () => { const r = byId.get(ovView.sel); if (!r) return '';
    const { B, i, item, step } = onFloor(r), M = modelOf(), L = i?.consequence?.kind === 'line' ? lines.find(x => x.id === i.consequence.id) : null;
    const f = [...B.action, ...B.review, ...B.hand].filter(x => x.subject === r.id && x.check && x.id !== item?.id).slice(0, 3);
    const note = item?.task ? 'The task stays on Tasks, and shows here as fixed once the readings no longer show this.' : ['answer', 'approve', 'take'].includes(step.do) ? 'A task goes on Tasks for a person to pick up. Nothing is sent to the machine.' : '';
    return `<div class="fphead"><div><p class="small muted">${esc(kindWord(r))}${r.area ? `, ${esc(r.area)}` : ''}${simTag(r)}</p><h2 id="ovPanelH" tabindex="-1">${esc(r.name)}</h2></div>
<button type="button" class="secondary fpback" id="ovPanelX">Back to the floor</button></div>
${i ? `<div class="fpissue">${factHtml(i, item)}
${i.explain ? `<h3>Why George says so</h3><p class="small">${esc(i.explain)}</p>` : ''}${i.basis ? `<p class="small muted">Basis: ${esc(i.basis)}</p>` : ''}
${L ? `<p class="small fpcons">It feeds ${esc(L.id)}: ${num(L.done)} of ${num(L.target)} units in 7 days${L.share != null ? `, ${pc(L.share)} of target` : ''}.</p>` : ''}
${whatHtml(step, item)}<div class="fcact">${step.href === r.href ? '' : stepHtml(step, item?.id || r.id)}</div>${note ? `<p class="small muted">${note}</p>` : ''}</div>` : '<p class="small">At its normal: nothing needs you here.</p>'}
<h3>The last 14 days</h3>${historyChart(M, r.id, end, 14)}
<dl class="pdl"><dt>Now</dt><dd>${r.status ? doing(r.status) : '<span class="muted">n/a</span>'}${r.task ? `<span class="small muted">${esc(r.task)}</span>` : ''}</dd>
${r.battery != null ? `<dt>Battery</dt><dd>${Math.round(r.battery)}%</dd>` : ''}<dt>Utilisation, 7 days</dt><dd>${pc(r.utilisation)}</dd>${r.done != null ? `<dt>${r.kind === 'arm' ? 'Cycles' : 'Tasks'}, 7 days</dt><dd>${num(r.done)}</dd>` : ''}</dl>
${f.length ? `<h3>Also found</h3><ul class="pfind">${f.map(x => `<li>${mkSvg(x.sev)}<span>${x.href ? `<a href="${esc(x.href)}"><b>${esc(x.title)}</b></a>` : `<b>${esc(x.title)}</b>`}<span class="small muted">${esc(x.fact || '')}</span></span></li>`).join('')}</ul>` : ''}
${r.kind !== 'machine' ? '<div id="ovSim" class="fpsim"></div>' : ''}
<p class="prow"><a class="btn secondary" href="${r.href}">Open its record</a></p>`; };
  const shift = shiftAt(end), where = `${esc(state.data.name || 'Your site')}${shift ? `, ${esc(shift)} shift` : ''}, at ${esc(H.when(end * 1000))}`;
  let log = []; try { log = H.siteLog?.() || []; } catch { /* the strip is extra */ }
  H.page(`${horizon('overview', { title: 'Overview', where, plan: ovView.plan, lens: ovView.lens })}
<div class="kfigs" role="group" aria-label="Key figures">${figs}</div>
<div class="floorhome${ovView.panel && ovView.sel ? ' paneled' : ''}" id="ovHome"><div class="floorcol"><div class="floorbox${ovView.fadeIn ? ' lensin' : ''}${ovView.planIn ? ' planin' : ''}${planOn ? ' planning' : ''}" id="ovFloor">${floorSvg}${cardHtml()}${insetHtml()}</div>
${!planOn && L.key ? `<p class="small floornote">${L.key}</p>` : ''}${planOn ? `<p class="small muted floornote">The floor as a drawing, with the width of each area in the front row${layout.own ? '' : ', as Halberd drew it from your equipment list: draw your own floor plan on <a href="#/map">Map</a> for its real sizes'}. Drag a robot to another area to propose a move.</p>` : floorAbout(layout)}
${dayStrip(log, end, tz)}</div>
<div class="nymargin" id="ovMargin" role="region" aria-label="Needs you and details" aria-live="polite">${ovView.panel && ovView.sel ? panelHtml() : marginHtml()}</div></div>`, 'overview', 'wide', '#ovFloor');
  const fsvg = fitFloor(document.getElementById('ovFloor'), drawFloor, size);
  // Redraw the selection, the card and the margin in place (the floor itself does not change).
  const items = () => [...document.querySelectorAll('#ovFloor .fv-item')];
  const paint = (focus = null) => {
    selectOn(document.querySelector('#ovFloor svg.fv'), ovView.sel);
    document.getElementById('ovCard')?.remove();
    const c = cardHtml(); if (c) document.getElementById('ovFloor').insertAdjacentHTML('beforeend', c);
    const paneled = !!(ovView.panel && ovView.sel);
    document.getElementById('ovHome').classList.toggle('paneled', paneled);
    if (!paneled) unmountSim();
    document.getElementById('ovMargin').innerHTML = paneled ? panelHtml() : marginHtml();
    bind();
    if (focus) document.querySelector(focus)?.focus({ preventScroll: !focus.startsWith('#ovPanel') });
  };
  const pick = (id, focus) => { const was = ovView.sel; ovView.sel = id && ovView.sel !== id ? id : null; ovView.panel = false;
    paint(focus ?? (ovView.sel ? '#ovCard .nstep:is(a, button), #ovCard .fcmore' : was ? `#ovFloor .fv-item[data-id="${CSS.escape(was)}"]` : null)); };
  const openPanel = () => { if (!ovView.sel) return; ovView.panel = true; paint('#ovPanelH'); };
  const closePanel = () => { ovView.panel = false; paint('#ovCardWhy'); };
  const save = async (list, note) => { await H.saveWork(list, note); };
  // "Not a problem" takes a mark off the floor, and a button that was behind may have: then the whole page is drawn again.
  const redrawn = got => ['wrong', 'settled'].includes(got?.did) ? overviewPage() : ovView.paint();
  // The card's or the panel's button (work-page.js runStep), then the same place drawn again, on its next button.
  const doStep = async button => { const r = byId.get(ovView.sel), item = r && onFloor(r).item;
    if (!await pressStep(item, button, redrawn)) return;
    (document.querySelector(`${ovView.panel ? '#ovMargin' : '#ovCard'} .nstep:is(a, button)`) || document.querySelector(ovView.panel ? '#ovPanelH' : '#ovCardWhy'))?.focus({ preventScroll: true }); };
  // Planning: moves change the proposal and redraw the floor; Try simulates; Make task hands the plan to people.
  const setMove = (id, to) => { const orig = layout.items.find(i => i.id === id)?.area; if (!to || to === orig) delete ovView.moves[id]; else ovView.moves[id] = to;
    ovView.tried = null; ovView.sel = id; overviewPage(); document.querySelector(`#ovFloor .fv-item[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); };
  const setPlan = on => { ovView.plan = on; ovView.tried = null; if (on) { ovView.planCrit = new Set(crit.map(i => i.id)); ovView.panel = false; }
    ovView.planIn = !matchMedia('(prefers-reduced-motion: reduce)').matches; overviewPage(); ovView.planIn = false;
    document.getElementById(on ? 'ovMargin' : 'hzPlan')?.querySelector?.('h2')?.setAttribute('tabindex', '-1');
    (on ? document.querySelector('#ovMargin h2') : document.getElementById('hzPlan'))?.focus({ preventScroll: true }); };
  const bindPlan = () => {
    const to = document.getElementById('plTo'); if (to) to.onchange = () => setMove(ovView.sel, to.value);
    document.querySelectorAll('[data-unmove]').forEach(b => b.onclick = () => setMove(b.dataset.unmove, null));
    const cl = document.getElementById('plClear'); if (cl) cl.onclick = () => { ovView.moves = {}; ovView.tried = null; overviewPage(); document.getElementById('plTry')?.focus(); };
    const tr = document.getElementById('plTry'); if (tr) tr.onclick = () => {
      const its = layout.items.filter(i => i.kind !== 'machine').map(i => { const st = byId.get(i.id)?.status || i.asset?.status || '';
        return { id: i.id, area: i.area, rate: st === 'Offline' || st === 'Stopped' ? 0 : 1, charging: st === 'Charging' }; });
      ovView.tried = tryPlan(its, ovView.moves); paint('.pltried'); document.querySelector('.pltried')?.setAttribute('tabindex', '-1'); document.querySelector('.pltried')?.focus(); };
    const mk = document.getElementById('plTask'); if (mk) mk.onclick = async () => { const mv = Object.entries(ovView.moves); if (!mv.length) return;
      const title = `Plan: ${mv.map(([id, a]) => `move ${names[id] || id} to ${a}`).join('; ')}`.slice(0, 160);
      let list; try { list = addTask(work(), { title, href: '#/overview' }, { by: H.myName?.() || 'You', now: now() }); } catch (e) { H.say(e.message, true); return; }
      const tid = list[0].id, keep = { ...ovView.moves };
      try { await save(list, `Made a task from a plan: ${title}`); } catch (e) { H.say(e.message, true); return; }
      ovView.moves = {}; ovView.tried = null; overviewPage();
      undoBar(`Task made: ${title}`, async () => { await save(work().filter(x => x.id !== tid), `Took back the task ${title}`); ovView.moves = keep; overviewPage(); }, () => ovView.paint()); };
    const bk = document.getElementById('plBack'); if (bk) bk.onclick = () => setPlan(false);
  };
  const bind = () => {
    bindPlan();
    document.querySelectorAll('#ovMargin [data-pick]').forEach(b => b.onclick = () => pick(b.dataset.pick));
    const more = document.getElementById('ovMore'); if (more) more.onclick = () => { const n = document.querySelectorAll('#ovMargin .nyi').length; ovView.more = true; paint(); document.querySelectorAll('#ovMargin .nyi')[n]?.focus({ preventScroll: true }); };
    document.querySelectorAll('#ovHome button[data-next]').forEach(b => b.onclick = () => doStep(b));
    const x = document.getElementById('ovCardX'); if (x) x.onclick = () => pick(null);
    const w = document.getElementById('ovCardWhy'); if (w) w.onclick = openPanel;
    const px = document.getElementById('ovPanelX'); if (px) px.onclick = closePanel;
    if (document.getElementById('ovSim')) mountSim('ovSim', ovView.sel);
    document.querySelectorAll('[data-closetask]').forEach(b => b.onclick = () => pressStep(findItem(siteInbox(kit), `fixed:${b.dataset.closetask}`), b, redrawn, { what: 'close' }));
    // Suggestions: Why opens the evidence; Approve makes the task; Change edits it first; Dismiss asks why.
    const sg = ovView.sugg || [], li = k => document.querySelector(`.nys[data-sk="${k}"]`);
    document.querySelectorAll('[data-swhy]').forEach(b => b.onclick = () => { const on = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', on); document.getElementById(`nysWhy${b.dataset.swhy}`).hidden = !on; });
    // Change edits what to do; what it is about stays the task's title.
    const accept = (x, b, action = null) => pressStep(findItem(siteInbox(kit), x.id), b, redrawn, { what: 'approve', action });
    document.querySelectorAll('[data-sok]').forEach(b => b.onclick = () => accept(sg[+b.dataset.sok], b));
    document.querySelectorAll('[data-sedit]').forEach(b => b.onclick = () => { const k = +b.dataset.sedit, s = sg[k], el = li(k);
      el.querySelector('.nysact').outerHTML = `<form class="nysform"><label for="nysT${k}" class="small">What to do</label><input id="nysT${k}" maxlength="300" value="${esc(s.next || s.title)}"><div class="nysact"><button type="submit" class="secondary nysok">Approve as changed</button><button type="button" class="quiet nyscancel">Cancel</button></div></form>`;
      const fm = el.querySelector('form'), inp = fm.querySelector('input'); inp.focus(); inp.select();
      fm.onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (!v) { inp.setAttribute('aria-invalid', 'true'); return; } accept(s, fm.querySelector('.nysok'), v); };
      fm.querySelector('.nyscancel').onclick = () => paint(`[data-sedit="${k}"]`); });
    document.querySelectorAll('[data-sno]').forEach(b => b.onclick = () => { const k = +b.dataset.sno, x = sg[k], el = li(k);
      el.querySelector('.nysact').outerHTML = reasonForm(k);
      const again = ifHere(() => { paint('#ovMargin h2'); undoBar(`Dismissed: ${x.title}`, () => save(work().filter(i => i.key !== x.suggestion.key), `Brought back the suggestion ${x.title}`), () => ovView.paint()); });
      bindReason(el, async reason => { try { await save(dismiss(work(), x.suggestion, { by: H.myName(), now: now(), reason }), `Dismissed George's suggestion: ${x.title} (${reason})`.slice(0, 120)); } catch (er) { H.say(er.message, true); return; }
        again(); }, () => paint(`[data-sno="${k}"]`)); });
    // Keep the card inside the floor's box.
    const c = document.getElementById('ovCard'), box = document.getElementById('ovFloor');
    if (c && getComputedStyle(c).position === 'absolute') { const cr = c.getBoundingClientRect(), br = box.getBoundingClientRect();
      if (cr.top < br.top + 8) c.style.top = `${(parseFloat(c.style.top) + (br.top + 8 - cr.top) / br.height * 100).toFixed(2)}%`;
      else if (cr.bottom > br.bottom - 8) c.style.top = `${(parseFloat(c.style.top) - (cr.bottom - br.bottom + 8) / br.height * 100).toFixed(2)}%`; }
  };
  // The floor: select with a click, Enter or Space; arrow keys move to the nearest robot or machine that way.
  const near = (from, key) => { const R = e => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, o = R(from);
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key]; let best = null, bs = Infinity;
    for (const e of items()) { if (e === from) continue; const p = R(e), dx = p.x - o.x, dy = p.y - o.y, along = dx * dir[0] + dy * dir[1]; if (along <= 4) continue;
      const score = along + 2.5 * Math.abs(dx * dir[1] - dy * dir[0]); if (score < bs) { bs = score; best = e; } }
    return best; };
  // In plan mode a robot can be dragged to another area: it follows the pointer, the area under it lights, and letting
  // go there adds the move to the plan. A short press without moving still selects it.
  if (planOn && fsvg) items().forEach(g => { if (byId.get(g.dataset.id)?.kind === 'machine') return;
    g.addEventListener('pointerdown', e => { if (e.button) return; const id = g.dataset.id, sx = e.clientX, sy = e.clientY, k = 1 / (fsvg.getScreenCTM()?.a || 1); let moving = false, over = null;
      const mv = ev => { const dx = ev.clientX - sx, dy = ev.clientY - sy; if (!moving && Math.hypot(dx, dy) < 6) return;
        if (!moving) { moving = true; g.classList.add('dragging'); try { g.setPointerCapture(e.pointerId); } catch { /* fine without */ } }
        for (const e of [g, g.nextElementSibling]) e.setAttribute('transform', `translate(${(dx * k).toFixed(1)} ${(dy * k).toFixed(1)})`);
        const el = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest?.('.fv-area')).find(Boolean) || null;
        if (el !== over) { over?.classList.remove('drop'); over = el; over?.classList.add('drop'); } };
      const up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
        if (!moving) return; ovView.dragged = true; setTimeout(() => { ovView.dragged = false; }, 0);
        const to = over?.dataset.area; over?.classList.remove('drop'); for (const e of [g, g.nextElementSibling]) e.removeAttribute('transform'); g.classList.remove('dragging');
        if (to) setMove(id, to); };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up); }); });
  // Pressing and holding on empty floor opens planning, as the Plan button does.
  if (!planOn && fsvg && planRoom()) fsvg.addEventListener('pointerdown', e => { if (e.button || e.target.closest('.fv-item')) return; const sx = e.clientX, sy = e.clientY;
    const t = setTimeout(() => { off(); setPlan(true); }, 650);
    const cancel = ev => { if (ev.type !== 'pointermove' || Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) off(); };
    const off = () => { clearTimeout(t); fsvg.removeEventListener('pointermove', cancel); fsvg.removeEventListener('pointerup', cancel); fsvg.removeEventListener('pointerleave', cancel); };
    fsvg.addEventListener('pointermove', cancel); fsvg.addEventListener('pointerup', cancel); fsvg.addEventListener('pointerleave', cancel); });
  items().forEach(g => { g.onclick = () => { if (ovView.dragged) return; pick(g.dataset.id); }; g.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(g.dataset.id); }
    else if (e.key.startsWith('Arrow')) { const n = near(g, e.key); if (n) { e.preventDefault(); n.focus(); } } }; });
  document.querySelectorAll('.tsmark').forEach(m => { const go = () => { const id = m.dataset.tl; if (id && document.querySelector(`#ovFloor .fv-item[data-id="${CSS.escape(id)}"]`)) { ovView.sel = null; pick(id); } else location.hash = m.dataset.href.slice(1); };
    m.onclick = go; m.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; });
  bind();
  document.getElementById('hzAsk').onclick = () => H.openJump?.();
  document.getElementById('hzPlan').onclick = () => setPlan(!ovView.plan);
  // A lens changes what the floor shows, in place: drawn at once and faded in over 120 ms (about 240 ms in all on the
  // mixed demo), the selection kept.
  document.querySelectorAll('[data-lens]').forEach(b => b.onclick = () => { const k = b.dataset.lens; if (k === ovView.lens) return;
    history.replaceState(null, '', `#/overview${k === 'overview' ? '' : `?lens=${k}`}`); ovView.lens = k; ovView.panel = false;
    const swap = () => { ovView.fadeIn = !matchMedia('(prefers-reduced-motion: reduce)').matches; overviewPage(); ovView.fadeIn = false; document.querySelector(`[data-lens="${k}"]`)?.focus({ preventScroll: true }); };
    b.setAttribute('aria-pressed', 'true'); document.querySelectorAll('[data-lens]').forEach(x => x !== b && x.setAttribute('aria-pressed', 'false'));
    requestAnimationFrame(swap); });
  if (ovView.fadeIn) document.getElementById('ovMargin').classList.add('lensin');
  Object.assign(ovView, { paint, pick, closePanel, setPlan });
  // Escape steps back: from the panel to the card, from the card to the floor (focus returns to the robot).
  if (!ovView.esc) { ovView.esc = true; addEventListener('keydown', e => { if (e.key !== 'Escape' || !location.hash.startsWith('#/overview') || document.querySelector('dialog[open]')) return;
    if (ovView.panel && ovView.sel) { e.preventDefault(); ovView.closePanel(); } else if (ovView.sel) { e.preventDefault(); ovView.pick(null); } else if (ovView.plan) { e.preventDefault(); ovView.setPlan(false); } }); }
}

// Every stop and zone entry, from the unified model's safety events (engine/model.js): the same records the asset
// profile, the scorecard's safety count and MTBF use.
export function safetyIncidents(all) {
  const M = modelOf(), byId = new Map(all.rows.map(r => [r.id, r])), feed = new Map(M.assets.map(a => [a.id, a.feed]));
  return M.events.filter(e => e.type === 'safety' && e.cat !== 'program').map(e => { const r = byId.get(e.asset); if (!r) return null;
    return { at: e.t, id: e.asset, name: r.name, href: r.href, kind: r.kind, type: e.cat, what: e.cat === 'zone' ? 'Zone entry: a person inside the safety field' : e.kind, sim: r.simulated, hour: feed.get(e.asset) === 'fleet' }; })
    .filter(Boolean).sort((x, y) => y.at - x.at);
}
export const safeMark = (type, x, y, s = 5) => type === 'estop' ? `<path class="sm-estop" d="${shape('act', x, y, s + 1)}"/>`
  : type === 'guard' ? `<path class="sm-guard" d="M${x} ${y - s - 1}L${x + s + 1} ${y + s}H${x - s - 1}z"/>` : `<circle class="sm-zone" cx="${x}" cy="${y}" r="${s}"/>`;
// ---- Production ----------------------------------------------------------------------------------------------------
// An order's due date in seconds, from its progress or the date typed on Jobs; none when it has no date.
export const dueOf = j => { const v = j.p.due ?? (j.job.due ? Date.parse(`${j.job.due}T23:59:59Z`) / 1000 : null); return Number.isFinite(v) ? v : null; };
// The one plan of the open orders (orderPlan in app.js): { jobs, open, uncounted, S }.
export const orderPlan = () => H.orderPlan();
// Finished parts per planned hour at the last robot on the line, the last 7 days.
export function lineRate(end) {
  const { state } = H, out = state.robots.at(-1); if (!out) return { out: null, x: null, rate: null };
  const x = tally([out], { from: end - 7 * DAY, to: end, cfg: state.site, partsPerCycle: state.site.partsPerCycle || 1 });
  // The demo's simulated stops and speeds change the rate the plan uses: the line goes at its slowest arm.
  const f = rateFactor(state.robots.map(r => r.serial), state.sim);
  return { out, x, rate: x?.plannedHours ? x.parts / x.plannedHours * f : null, factor: f };
}
// ---- Financials ----------------------------------------------------------------------------------------------------
// What kind of figure a number is: measured by the robot, calculated from measured figures, estimated from typical
// prices, or projected forward. Always a word, never colour alone.
const BASIS = { measured: 'Measured', calculated: 'Calculated', estimated: 'Estimated', projected: 'Projected' };
export const basis = k => `<span class="basis b-${k}">${BASIS[k]}</span>`;
// ---- Map -----------------------------------------------------------------------------------------------------------
// The floor in blue isometric: each area a raised plate, each robot and machine a block where it is now, the mobile
// robots' routes on the floor. Colour by health or by what each one is doing; every block opens its record.
export const mapView = { by: 'health', view: 'floor', sel: null, edit: false, draft: null };
// Where each robot and machine stands: in its area, spread on a small grid (engine/layout.js). Shared by the plan,
// the floor and the area table.
export function mapItems(all) {
  const s = mapView.edit && mapView.draft ? mapView.draft : H.state.data.settings;
  const L = floorLayout({ areas: s.areas || [], place: s.place || {}, assets: [...all.rows, ...all.machines] });
  const items = L.items.map(it => ({ r: it.asset, at: it.area, x: it.x, y: it.y }));
  return { areas: L.areas, A: Object.fromEntries(L.areas.map(a => [a.id, a])), items, layout: L };
}
// What needs someone, ranked: the same list marks the floor and fills the panel.
// every: each problem on its own, not only each robot's worst.
export function floorIssues(all, every = false) {
  const service = (all.fleet?.robots || []).filter(R => R.serviceLeft != null).map(R => ({ id: R.id, name: R.id, area: R.area, hoursLeft: R.serviceLeft }));
  return rankIssues([...all.rows, ...all.machines], { service, lines: H.state.data.settings.lines || [], skip: H.closedProblems(), every });
}
// The site's inbox (engine/inbox.js): the one list behind Needs you, Today, Tasks and the count in the menu. With it come the
// Tasks view it was made from and the orders that will be late.
export function siteInbox(kit = agentKit()) {
  const { all } = kit, view = H.workView(kit), more = H.inboxMore(), { S: plan } = H.orderPlan(), end = H.dataEnd() || fleetEnd(all.fleet), day = t => dShort(t);
  const orders = plan.rows.filter(lateRow).map(r => ({ id: r.id, name: r.name, sev: r.due - end < 7 * DAY ? 'crit' : 'warn', href: `#/job/${encodeURIComponent(r.id)}`,
    fact: r.end ? `Finishes ${day(r.end)}, due ${day(r.due)}` : `${plan.pace.rate > 0 ? 'Does not fit the plan' : 'Nothing is being made'}, due ${day(r.due)}` }));
  const lines = kit.lines.filter(L => L.share != null && L.share < 0.95).map(L => ({ id: L.id, sev: L.share < 0.85 ? 'crit' : 'warn', href: '#/production', fact: `${num(L.done)} of ${num(L.target)} units in 7 days` }));
  return { ...inbox({ issues: floorIssues(all, true), orders, lines, services: view.followups.filter(f => f.subject), suggestions: view.approval, work: H.work(), ...more, skip: H.closedProblems(), now: Math.floor(Date.now() / 1000) }), view, orders };
}
// ---- The next step, as every page places it ------------------------------------------------------------------------
// The one main step for a robot or machine, as its panels and record draw it. href: its full record.
export function stepOn(id, href) {
  const item = itemOn(siteInbox(), id), step = nextStep(item, { href });
  return { item, step, html: stepHtml(step, item?.id || id, { more: false }) };
}
// What a press would approve, said beside the button, as no question opens for it: George's words where it suggested the job, as
// those are what the task gets.
export const whatHtml = (step, item) => { const what = step.do === 'approve' && (item.suggestion?.action || item.next); return what ? `<p class="small fcwhat">What to do: ${esc(what)}</p>` : ''; };
// A page's own redraw after a save: it draws unless someone has gone to another page meanwhile, where only the menu's count
// changes. Call it before the save, on the page itself.
export const ifHere = draw => { const at = where(); return (...a) => where() === at ? draw(...a) : H.markWaiting(siteInbox().counts); };
// Undo for what a page just did to Tasks: a bar at the foot of the screen, for ten seconds. redraw: the page, once it is taken back.
let undoT = 0;
function undoBar(text, undo, redraw) {
  document.getElementById('undoBar')?.remove(); clearTimeout(undoT);
  const b = document.createElement('div'); b.id = 'undoBar'; b.className = 'undobar'; b.setAttribute('role', 'status');
  b.innerHTML = `<span>${esc(text)}</span><button type="button" class="undobtn">Undo</button>`; document.body.append(b);
  b.querySelector('button').onclick = async () => { b.remove(); const again = ifHere(redraw);
    try { await undo(); H.markWaiting(siteInbox().counts); await again(); } catch (e) { H.say(e.message, true); } };
  undoT = setTimeout(() => b.remove(), 10000); addEventListener('hashchange', () => b.remove(), { once: true });
}
// A press on a step's button, from any page (work-page.js runStep): say why it failed, or draw the page again, then offer
// Undo for a new task and say the rest. item: as it stands at the press, or null when it is gone. redraw: told what was done.
// more: what, when the button itself does not say, and what else runStep takes. Resolves what was done, or null.
// null too when the page was left while it asked or saved: what was done is said, and the page now open is not drawn over.
export async function pressStep(item, button, redraw, { what = button.dataset.next, ...more } = {}) {
  const at = where();
  document.getElementById('undoBar')?.remove();   // an earlier Undo would take back only half of what comes next
  let got; try { got = await runStep(H.state.data, item, what, { by: H.myName(), button, ...more }); } catch (e) { H.say(e.message, true); return null; }
  if (!got) return null;
  H.markWaiting(siteInbox().counts);
  // A redraw that waits to load can be overtaken too, and gives up with an error that is nothing to report.
  if (where() === at) try { await redraw(got); } catch (e) { if (where() === at) H.say(e.message, true); }
  if (where() !== at) { if (got.text) H.say(got.text); return null; }
  if (got.did === 'task') undoBar(got.text, got.undo, redraw); else if (got.text) H.say(got.text);
  return got;
}
// Pages the app routes to. helpers: everything from app.js this module draws with.
// ---- Asset profile and metric definitions (unified model) ------------------------------------------------------
export const defLink = k => `<a class="mdef" href="#/definitions#m-${k}" data-tip="${esc(METRIC_DEFS[k].how)}">${esc(METRIC_DEFS[k].name)}</a>`;
const mrow = (k, v, b) => `<tr><th scope="row">${defLink(k)}</th><td class="n">${esc(fmtMetric(k, v))}</td><td>${basis(b || METRIC_DEFS[k].basis)}</td></tr>`;
// A machine's status word from its own checks (machines.mjs), as on the factory page.
const machineStatus = id => { const x = H.machineRows().find(y => `m:${y.m.id}` === id); return x ? (x.a ? `${LEVEL[H.machineLevel(x.a)]}: ${H.machineNote(x.a)}` : 'Learning its normal') : 'n/a'; };
// Availability and utilisation each day for 28 days, from the same model hours as the figures above. A day with no
// planned time has no availability, so the line breaks there rather than dropping to zero.
function historyChart(M, id, end, days = 28) {
  const tz = H.state.site.timezone, pts = [];
  for (let k = days - 1; k >= 0; k--) { const a = dayStartOf(end - 1 - k * DAY), f = factsOf(M, { asset: id }, { from: a, to: Math.min(a + DAY, end) }), d = new Date(a * 1000);
    pts.push({ label: d.toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'short' }), long: d.toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'short' }), av: f.sums.plannedHours ? f.availability : null, ut: f.sums.clockHours ? f.utilisation : null }); }
  return lineChart({ points: pts, series: [{ key: 'av', label: 'Availability', cls: 'c-a' }, { key: 'ut', label: METRIC_DEFS.utilisation.name, cls: 'c-b' }], fmt: v => `${Math.round(v * 100)}%`, yMin: 0, yMax: 1,
    aria: `Availability and utilisation each day, last ${days} days`, caption: 'Availability is of planned (shift) time; utilisation is of every hour. Hover a day for its figures.' });
}
const EV_LABEL = { maintenance: 'Maintenance', fault: 'Fault', safety: 'Safety', program: 'Program' };
// One asset's identity, performance, maintenance, money and intelligence, all from the unified model and the same
// economics as Financials. Shown on every asset page.
export function profileHtml(id) {
  const M = modelOf(), a = M.assets.find(x => x.id === id);
  if (!a) return '';
  const all = allRows(), end = M.site.end, wk = { from: end - 7 * DAY, to: end }, mo = { from: end - 28 * DAY, to: end };
  const f = factsOf(M, { asset: id }, wk), f28 = factsOf(M, { asset: id }, mo);
  const labour = labourRate(), sp = maintenanceSpend(M, { asset: id }, mo, { labour });
  const ev = historyOf(M, id, { types: ['maintenance', 'fault', 'safety'], ...mo });
  const E = economics(econRows(all), econOpts(all)), x = E.per.find(p => p.row.id === id);
  const an = anomOf(all).list.filter(z => z.asset.id === id), row = all.rows.find(r => r.id === id);
  const line = M.lines.find(L => L.id === a.line), first = M.hours.get(id)?.[0]?.t;
  const dl = [['Asset ID', id], ['Type', a.kind === 'arm' ? 'Robot arm' : a.feed === 'machine' ? (MKINDS[a.machineKind]?.label || 'Machine') : KINDS[a.kind] || a.kind], ['Maker and model', [a.maker, a.model].filter(Boolean).join(' ') || 'n/a'],
    ['Line', `${a.line}${line?.last === id ? ', sets its output' : ''}`], ['Area', a.area || 'n/a'], ['First record', first ? dShort(first) : 'n/a'],
    ['Status', row?.status || (a.feed === 'machine' ? machineStatus(a.id) : 'n/a')], ['Data', a.source === 'simulated' ? 'Simulated demo data' : a.feed === 'machine' ? 'Connected machine' : 'Connected robot']];
  const mtbf = f28.mtbf ?? f28.mtbfAtLeast;
  return `<section class="aprofile" aria-labelledby="apHead"><p class="sechead" id="apHead" role="heading" aria-level="2">Asset profile</p>
<p class="small muted">One record for this asset: every figure below comes from the same hours and events as Overview, Production, Intelligence and Financials. Hover a name for how it is worked out, or open <a href="#/definitions">every definition</a>.</p>
<div class="cards c3"><div><h2>Identity</h2><dl class="apdl">${dl.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>
<div><h2>Performance, 7 days</h2><table class="mini aptable"><tbody>
${mrow('availability', f.availability)}${mrow('utilisation', f.utilisation)}${mrow('oee', f.oee)}${mrow('runtime', f.runtime)}${mrow('downtime', f.downtime)}${mrow('throughput', f.throughput)}${mrow('cycleTime', f.cycleTime)}${mrow('energy', f.energy)}
</tbody></table></div>
<div><h2>Maintenance, 28 days</h2><table class="mini aptable"><tbody>
${mrow('failures', f28.failures)}<tr><th scope="row">${defLink('mtbf')}</th><td class="n">${f28.mtbf == null ? `at least ${esc(fmtMetric('mtbf', mtbf))}` : esc(fmtMetric('mtbf', mtbf))}</td><td>${basis('calculated')}</td></tr>
${mrow('mttr', f28.mttr)}${mrow('maintenanceTime', f28.maintenanceTime)}${mrow('maintenanceCost', sp.priced || sp.partsEur ? sp.total : null)}
</tbody></table><p class="small muted cardfoot">${sp.events} maintenance event${sp.events === 1 ? '' : 's'}${sp.events > sp.priced ? `, ${sp.events - sp.priced} without recorded hours, so not priced` : ''}. Labour at €${labour} an hour.</p></div></div>
<div class="cards c1"><div><h2>Performance history, 28 days</h2>${historyChart(M, id, end)}</div></div>
<div class="cards c2"><div><h2>Money, a year</h2>${x ? `<table class="mini aptable"><tbody>${mrow('capex', x.capital)}${mrow('costPerHour', x.perHour)}${mrow('costPerUnit', x.perUnit)}${mrow('labourSavings', x.labour)}${mrow('roi', x.roi)}<tr><th scope="row">${defLink('payback')}</th><td class="n">${x.payback ? `${x.payback.toFixed(1)} years` : 'not within its life'}</td><td>${basis('projected')}</td></tr></tbody></table>
<p class="small muted cardfoot">The same figures as <a href="#/financials">Financials</a>, from the last 7 days scaled to a year. ${x.typical.price ? 'The price is typical until you enter your own on' : 'The price is the one entered on'} <a href="#/money">Money</a>.</p>` : `<p class="small muted">${tooNew(E) || 'No cost profile for this kind of asset.'}</p>`}</div>
<div><h2>Intelligence</h2>${an.length ? `<ul class="ablocks">${an.map(z => `<li>${atag('calculated')}<span>${esc(z.text)}</span></li>`).join('')}</ul>` : '<p class="small">Nothing unusual in the last 7 days against its own last 14 working days.</p>'}
${(row?.findings || []).length ? `<p class="small">${row.findings.length} finding${row.findings.length > 1 ? 's' : ''} from its health checks: see Health above.</p>` : ''}<p class="small muted cardfoot">${a.feed === 'machine' ? 'This machine\'s own checks are in Findings above. ' : ''}<a href="#/agent?q=asset&id=${encodeURIComponent(id)}">Ask George about this ${a.feed === 'machine' ? 'machine' : 'robot'}</a></p></div></div>
<div class="cards c1"><div><h2>Events, 28 days</h2>${ev.length ? `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>When</th><th>Type</th><th>What</th><th class="n">Length</th><th>Source</th></tr></thead><tbody>
${ev.slice(0, 12).map(e => `<tr><td data-label="When">${esc(dShort(e.t))}</td><td data-label="Type">${esc(EV_LABEL[e.type] || e.type)}</td><td data-label="What">${esc(e.kind)}${e.partsEur ? `<span class="small muted"> Parts €${num(e.partsEur)}</span>` : ''}</td><td class="n" data-label="Length">${e.dur != null ? `${Math.round(e.dur)} min` : 'not recorded'}</td><td data-label="Source">${esc(e.source)}</td></tr>`).join('')}
</tbody></table></div>${ev.length > 12 ? `<p class="small muted">The 12 newest of ${ev.length}.</p>` : ''}` : '<p class="small muted">No faults, safety events or maintenance in the last 28 days.</p>'}</div></div></section>`;
}

// The first of the key figures: how many robots are working, or what the only robot is doing.
export const robotFig = (fig, robots) => robots.length === 1 ? fig('#/fleet', esc(robots[0].status || 'Offline'), esc(robots[0].name), 'What the robot was doing at the last reading.')
  : fig('#/fleet', `${num(robots.filter(r => r.status === 'Working').length)} of ${num(robots.length)}`, 'robots working', 'Robots doing a task or a cycle at the last reading.');
// Said when nothing is open. It only speaks of what the site has: lines with a target, orders with a date.
export function allWell(all, lines, orders, lead = 'Nothing needs you') {
  const R = all.rows, more = [lines ? 'every line is at target' : '', orders ? 'every order finishes on time' : ''].filter(Boolean);
  const first = `${R.length === 1 ? esc(R[0].name) : all.machines.length ? 'Every robot and machine' : 'Every robot'} is at its normal`;
  return `${lead}. ${[first, ...more].join(', ').replace(/, ([^,]*)$/, ' and $1')}.`;
}
// A lead sentence: counts as words (nw), capitalised (nwc), and a plural chooser.
export const nw = n => H.words(n), nwc = n => H.words(n, true), pl = (n, one, many) => n === 1 ? one : many;
// Every page but Overview lives in command-pages.js, fetched the first time one of them opens.
const lazy = name => async (...a) => (await import('./command-pages.js'))[name](...a);
export function commandPages(helpers) {
  H = helpers;
  return { overview: overviewPage, fleet: lazy('fleetPage'), worklog: lazy('tasksPage'), maintenance: lazy('maintenancePage'), intelligence: lazy('intelligencePage'), safety: lazy('safetyPage'), production: lazy('productionPage'), financials: lazy('financialsPage'), analytics: () => location.replace('#/intelligence'), map: lazy('mapPage'), definitions: lazy('definitionsPage') };
}

// What George (george-kit.js), Tasks and the floor's card work from: the site's figures, worked out once for each draw.
export function agentKit() {
  const all = allRows(), ctx = ctxOf(all, costsOf(all.rows));
  return { all, lines: ctx.lines || [], actx: askCtx(all, ctx), list: insights(ctx), agentOff: agentOff(), closed: H.closedProblems, rows: all.rows.map(r => ({ id: r.id, kind: r.kind, name: r.name, href: r.href, service: r.service })),
    // What a factory-notes goal is measured against: the last 7 days of data for its robot, line or the site, as a
    // daily average for figures that add up when the goal is "a day". null when the data can't say.
    goalActual };
}
export { TYPICAL, KINDS };

