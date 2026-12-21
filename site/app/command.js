// The command centre: one view of every robot on a site, whatever it is. The arms come from Halberd's own analysis of
// the robots it measures; humanoids and mobile robots come from the fleet (simulated in the mixed demo, see
// monitor/fleet.mjs). Every page here works from the same rows, so a figure on Overview adds up to the rows behind it.
import { fleetRows, fleetSummary, lineOutput, taskLog, KINDS, KIND_PLURAL } from './engine/fleetview.js';
import { costs, TYPICAL, LABOUR_EUR_PER_HOUR } from './engine/costs.js';
import { insights } from './engine/intel.js';
import { agentOff } from './agent-page.js';
import { fromWire, LIMITS } from './engine/rules.js';
import { JOINT_WATCH_C, JOINT_ACT_C } from './engine/fleet.js';
import { allocate, taskStats, demoQueue } from './engine/planner.js';
import { schedule } from './engine/schedule.js';
import { applySim, rateFactor, describeAction } from './engine/sim.js';
import { HEADLINE, tally, fleetTally, addTallies, headline, signedOff } from './engine/scorecard.js';
import { anomalies, METRICS, BASE_DAYS, MIN_DAYS, WATCH_Z, ACT_Z } from './engine/anomaly.js';
import { whatChanged } from './engine/explain.js';
import { economics, weakest, scenario, sensitivity, SCENARIOS, econTable } from './engine/economics.js';
import { ask, matchAsk, ASK, KIND_LABEL as ASK_KIND } from './engine/ask.js';
import { buildModel, factsOf, historyOf, maintenanceSpend, feedHours } from './engine/model.js';
import { METRIC_DEFS, fmtMetric } from './engine/metrics.js';
import { ADDITIVE } from './engine/factnotes.js';
import { KINDS as MKINDS } from './engine/machines.js';
import { spark, hbars as barList, lineChart } from './charts.js';
import { floorLayout, areaKind } from './engine/layout.js';
import { rankIssues } from './engine/issues.js';
import { floorView, anchorOf } from './floor-view.js';
import { moveLayout, tryPlan } from './engine/planmodel.js';
import { addTask, approve, dismiss, closeTask, tasksByIssue, fixedTasks } from './engine/work.js';
import { mountSim, unmountSim, simDo } from './sim-panel.js';
import { humanoidParts, amrParts, fleetSlots, fleetEvents } from './engine/workspace.js';
import { workspaceHtml, bindWorkspace } from './workspace.js';

let H = null;   // helpers from app.js, set once by commandPages()
const DAY = 86400;
const esc = s => H.esc(s);
const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
const num = v => Math.round(v).toLocaleString('en-IE');
const eur2 = v => v == null ? 'n/a' : `€${v.toFixed(2)}`;
const hrs = m => `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`;
const LEVEL = { act: 'Act now', watch: 'Watch', ok: 'OK', learning: 'Learning' };

// Signals: colour carries the state, and an icon and a word always go with it.
export const SIG = { ok: 'ok', watch: 'watch', act: 'act' };
const sigOf = (v, good, fair) => v == null ? 'none' : v >= good ? 'ok' : v >= fair ? 'watch' : 'act';
// Act now and Watch are counted over assets (robots and machines), the same on every page: Overview, Map, Fleet.
const levelCounts = all => { const every = [...all.rows, ...all.machines]; return { act: every.filter(r => r.level === 'act').length, watch: every.filter(r => r.level === 'watch').length }; };
const SIG_WORD = { ok: 'Good', watch: 'Fair', act: 'Low', none: 'No data' };
// Status shapes, the same everywhere (and in H.mark): square OK, triangle Watch, octagon Act now, open circle inactive.
const SIG_SHAPE = { ok: '<rect x="3" y="3" width="10" height="10"/>', watch: '<path d="M8 2l6.5 11.5h-13z"/>', act: '<path d="M5 1h6l4 4v6l-4 4H5l-4-4V5z"/><path class="in" d="M4.5 8h7"/>', info: '<path d="M8 1.5l6.5 6.5L8 14.5 1.5 8z"/>', none: '<circle cx="8" cy="8" r="5"/>' };
export const sigIcon = s => `<svg class="sig ${s}" viewBox="0 0 16 16" aria-hidden="true">${SIG_SHAPE[s] || SIG_SHAPE.none}</svg>`;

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
      wh: inWeek.reduce((n, x) => n + (x.summary?.energyWh || 0), 0), estop: raw ? raw.stops : (now?.stops || []).length, learnUntil: a?.baseEnd ?? null,
      health: null, level, findings: (a?.findings || []).map(f => ({ ...f })), note: H.noteOf(a),
      service: s ? { hours: Math.round(s.left), days: s.perDay ? Math.max(0, Math.round(s.left / s.perDay)) : null, every: s.everyHours, overdue: s.overdue } : null,
      down: ins?.down || null, href: `#/robots/${encodeURIComponent(r.serial)}`, simulated: false, seen: lastAt };
  });
}
function machineList() {
  return H.machineRows().map(x => { const level = x.a ? H.machineLevel(x.a) : 'learning';
    return { id: `m:${x.m.id}`, name: x.m.machine.name, kind: 'machine', level, note: x.a ? H.machineNote(x.a) : 'Learning its normal', href: H.machineHref(x.m.id), findings: [] }; });
}
function fleetEnd(fleet) { return fleet?.hours?.length ? Math.max(...fleet.hours.map(x => x.from)) + 3600 : null; }
// The few figures the demo's control panel compares before and after an action: robots working, the production plan.
// An order is late when the plan says so, or when the line is stopped (rate 0, lateness unknown) with parts still to make.
const lateRow = r => r.late || (r.late == null && r.left > 0);
export function simSummary() {
  const all = allRows(), robots = all.rows, end = H.dataEnd() || fleetEnd(all.fleet);
  const lr = H.state.robots.length ? lineRate(end) : { rate: null, factor: 1 };
  const plan = lr.rate != null ? orderPlan(end, lr.rate, H.state.site).S : null;
  return { working: robots.filter(r => r.status === 'Working').length, total: robots.length, act: robots.filter(r => r.level === 'act').length,
    late: plan ? plan.rows.filter(lateRow).length : null, orders: plan ? plan.rows.length : null, factor: lr.factor ?? 1 };
}
// Every row for the last 7 days (the arms' own analysis week), plus the period the fleet's rows cover.
export function allRows() {
  const fleet = H.state.data.fleet, fe = fleetEnd(fleet), span = fe ? { from: fe - 7 * DAY, to: fe } : null;
  const seen = {}; for (const x of fleet?.hours || []) seen[x.id] = Math.max(seen[x.id] || 0, x.from + 3600);
  const fr = fleet ? fleetRows(fleet, span).map(r => ({ ...r, seen: seen[r.id], ...canonFleet(fleet, r.id, span) })) : [];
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
function groupScore(from, to, kind = 'all') {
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
// Shares weighted by planned minutes, so a robot planned all week counts more than one planned an hour.
const weighted = (rows, k) => { const t = rows.reduce((n, r) => n + (r[k] != null && r.planned ? r.planned : 0), 0); return t ? rows.reduce((n, r) => n + (r[k] != null && r.planned ? r[k] * r.planned : 0), 0) / t : null; };
function ownCosts() { return H.state.data.settings.costs || {}; }
function costsOf(rows) { const s = H.state.data.settings; return costs(rows, { days: 7, own: ownCosts(), eurPerKwh: +s.priceEurPerKwh || 0.28, hoursPerWeek: +s.hoursPerWeek || 80 }); }
function ctxOf(all, cost) {
  const s = H.state.data.settings;
  const lines = all.fleet ? lineOutput(all.fleet, s.lines || [], all.span) : [];
  const tasks = all.fleet ? taskLog(all.fleet, all.span) : null;
  const stops = all.rows.filter(r => r.kind === 'arm' && r.down).flatMap(r => r.down.rows.filter(x => x.seconds > 0).map(x => ({ label: `${x.label} (arms)`, seconds: x.seconds, stops: x.stops })));
  const merged = new Map(); for (const x of stops) { const m = merged.get(x.label) || { label: x.label, seconds: 0, stops: 0 }; m.seconds += x.seconds; m.stops += x.stops; merged.set(x.label, m); }
  return { rows: all.rows, lines, tasks, cost, stops: [...merged.values()], period: 'in the last 7 days' };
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
function modelOf() {
  const st = H.state, hit = MODELS.get(st.robots);
  if (hit && hit.settings === st.data.settings && hit.fixes === (st.data.settings.fixes || []).length) return hit.M;
  const M = buildModel({ data: st.data, robots: st.robots, site: st.site });
  MODELS.set(st.robots, { M, settings: st.data.settings, fixes: (st.data.settings.fixes || []).length });
  return M;
}
const dataEndOf = all => fleetEnd(all.fleet) || H.dataEnd();
function anomOf(all) { return anomalies(assetHours(all), dayStartOf); }
function changedOf(all) { const end = dataEndOf(all); return whatChanged(assetHours(all), { from: end - 7 * DAY, to: end }, { from: end - 14 * DAY, to: end - 7 * DAY }); }
function econOpts(all) {
  const s = H.state.data.settings;
  return { days: 7, own: ownCosts(), eurPerKwh: +s.priceEurPerKwh || 0.28, labour: +s.labourEurPerHour || LABOUR_EUR_PER_HOUR, financeRate: (+s.financeRatePct || 0) / 100,
    marginPerPart: +s.marginPerPart || 0, eurPerStoppedHour: +s.eurPerStoppedHour || 0, lines: all.fleet ? lineOutput(all.fleet, s.lines || [], all.span) : [] };
}
const econRows = all => all.rows.filter(r => r.kind !== 'machine' && (r.sched || r.work));
// What a factory-notes goal is measured against: the last 7 days of data for its robot, line or the site, as a
// daily average for figures that add up when the goal is "a day". null when the data can't say.
function goalActual(g) { try {
      const M = modelOf(), end = M.site.end; if (!end) return null;
      const scope = g.subject.startsWith('robot:') ? { asset: g.subject.slice(6) } : g.subject.startsWith('line:') ? { line: g.subject.slice(5) } : {};
      if (scope.asset && !M.assets.some(a => a.id === scope.asset)) return null;
      const v = factsOf(M, scope, { from: end - 7 * DAY, to: end })[g.metric];
      return v == null || !Number.isFinite(v) ? null : ADDITIVE.has(g.metric) && g.per === 'day' ? v / 7 : v;
    } catch { return null; } }
function askCtx(all, ctx) {
  const o = econOpts(all), rows = econRows(all), econ = economics(rows, o);
  return { ...ctx, get facts() { return H.state.data.settings?.facts || []; }, goalActual, econ, weak: weakest(econ), changed: changedOf(all), anom: anomOf(all), util10: scenario(rows, 'util', 10, o) };
}
const ATAG = { fact: 'measured', calculated: 'calculated', estimate: 'estimated', prediction: 'projected', recommendation: 'rec', note: 'note' };
const atag = k => `<span class="basis b-${ATAG[k]}">${ASK_KIND[k]}</span>`;
function answerHtml(a) {
  return `<h3>${esc(a.q)}</h3><p class="small muted">${esc(a.period[0].toUpperCase() + a.period.slice(1))}.${a.enough ? '' : ' <b>Not enough data for a full answer.</b>'}</p>
<ul class="ablocks">${a.blocks.map(b => `<li${b.kind === 'note' ? ' class="anote"' : ''}>${atag(b.kind)}<span>${b.href ? `<a href="${b.href}">${esc(b.text)}</a>` : esc(b.text)}${b.kind === 'note' ? ` <small>${esc(b.by)}, ${esc(new Date(b.at * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }))}</small>` : ''}</span></li>`).join('')}</ul>
${a.chart?.rows?.length ? `<div class="achart">${barList(a.chart.rows, a.chart)}</div>` : ''}${a.next?.length ? `<p class="small">${a.next.map(n => `<a href="${n.href}">${esc(n.text)}</a>`).join(' or ')}</p>` : ''}`;
}
// A small line of the baseline days with the checked day as a dot at the end.
function baseSpark(a) {
  const v = [...a.base.map(b => b.v), a.observed], lo = Math.min(...v), hi = Math.max(...v), W = 120, Hh = 28, x = k => 2 + k / (v.length - 1) * (W - 6), y = t => 3 + (1 - (t - lo) / Math.max(1e-9, hi - lo)) * (Hh - 6);
  return `<svg class="bspark" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="The ${a.base.length} days before, then the day checked"><line class="g" x1="2" x2="${W - 4}" y1="${y(a.expected).toFixed(1)}" y2="${y(a.expected).toFixed(1)}"/><polyline points="${v.slice(0, -1).map((t, k) => `${x(k).toFixed(1)},${y(t).toFixed(1)}`).join(' ')}"/><circle class="${a.level}" cx="${x(v.length - 1).toFixed(1)}" cy="${y(a.observed).toFixed(1)}" r="3"/></svg>`;
}
const dShort = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
function anomTable(A) {
  if (!A.list.length) return `<p class="result">Nothing unusual in the last 7 days: every robot's figures were within their usual range.${A.learning.length ? ` ${A.learning.length} robot${A.learning.length > 1 ? 's have' : ' has'} too little history to check yet.` : ''}</p>`;
  return `<div class="tablewrap"><table class="ftable stack-sm anomtable"><thead><tr><th>Robot</th><th>When</th><th>Metric</th><th class="n">Observed</th><th class="n">Expected</th><th class="n">Difference</th><th>Before and the day</th><th>Status</th></tr></thead><tbody>${A.list.map(a => { const M = METRICS[a.metric];
    return `<tr><td data-label="Robot"><a href="${a.asset.href}">${kindIcon(a.asset.kind)}${esc(a.asset.name)}</a></td><td data-label="When">${esc(a.days > 1 ? `${dShort(a.from)} to ${dShort(a.until)}` : dShort(a.day))}</td><td data-label="Metric">${esc(M.label)}<span class="small muted">${esc(a.means)}</span></td><td class="n" data-label="Observed">${esc(M.fmt(a.observed))}</td><td class="n" data-label="Expected">${esc(M.fmt(a.expected))}</td><td class="n" data-label="Difference">${esc(M.diff(a.diff))}${a.rel != null && M.unit !== '%' ? `<span class="small muted">${a.rel > 0 ? '+' : '−'}${Math.abs(Math.round(a.rel * 100))}%</span>` : ''}</td><td data-label="Before and the day">${baseSpark(a)}</td><td data-label="Status"><span class="lvl ${a.level}">${H.mark(a.level)}${LEVEL[a.level]}</span><span class="small muted">${a.z.toFixed(1)} × usual spread</span></td></tr>`; }).join('')}</tbody></table></div>`;
}
function changedHtml(C) {
  if (!C.byAsset.length) return '<p class="result">There are not two weeks of data yet, so there is nothing to compare.</p>';
  const moved = C.byAsset.filter(a => Math.abs(a.diff) >= 1);
  return `<div class="cards c2"><div><h2>What changed against last week</h2><ul class="ablocks">${C.text.map((t, k) => `<li>${atag(k ? 'calculated' : 'fact')}<span>${esc(t)}</span></li>`).join('')}</ul>
<p class="fsec">By cause</p>${barList(C.byCause.map(c => ({ label: c.label, value: Math.round(c.units) })), { unit: 'units', signed: true })}
<p class="small muted cardfoot">Work done (cycles for arms, tasks for the others) in the last 7 days against the 7 before. Each cause is the minutes it took more or less than last week, times the robot's units per running minute, so the causes add up to the change. "Accounts for" means it moved with the change, not that it caused it.</p></div>
<div><h2>By robot</h2>${moved.length ? barList(moved.slice(0, 12).map(a => ({ label: a.asset.name, value: Math.round(a.diff), href: a.asset.href })), { unit: 'units', signed: true }) : '<p class="small muted">No robot changed by a unit or more.</p>'}
<p class="small muted cardfoot">Largest change first: ${num(C.total.before)} units the week before, ${num(C.total.now)} this week.</p></div></div>`;
}

// ---- Pieces --------------------------------------------------------------------------------------------------------
const kindIcon = k => `<svg class="kic" viewBox="0 0 24 24" aria-hidden="true">${{
  humanoid: '<circle cx="12" cy="4.5" r="2.2"/><path d="M8.5 9h7l-1 6h-5z"/><path d="M9.5 15l-1 6.5M14.5 15l1 6.5M8.5 9.5l-2.5 5M15.5 9.5l2.5 5"/>',
  amr: '<rect x="3" y="9" width="18" height="8"/><path d="M5 9V6.5h14V9"/><circle cx="7" cy="19" r="1.6"/><circle cx="17" cy="19" r="1.6"/>',
  arm: '<path d="M4 21h10M7 21v-4h4v4M9 17l3-8 7-3M19 6v4"/><rect x="10.5" y="7.5" width="3" height="3"/>',
  machine: '<rect x="3" y="6" width="18" height="13"/><rect x="6" y="9" width="8" height="7"/><path d="M17 9v2M17 13v2"/>' }[k] || ''}</svg>`;
const simTag = r => r.simulated ? ' <span class="prov simulated simtag">Simulated</span>' : '';
// word: false for a figure that has no good or bad (a count, a cost): it then gets no colour either.
// Said instead of "every robot is at its normal" while a robot's normal is still being learned (its first 3 days).
function learnNote(rows) {
  const L = rows.filter(r => r.level === 'learning');
  if (!L.length) return '';
  const until = Math.max(0, ...L.map(r => r.learnUntil || 0)), when = until ? ` Findings start ${new Date(until * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'long', day: 'numeric', month: 'long' })}.` : ' Findings start after 3 days of data.';
  return `Halberd is still learning what normal looks like for ${L.length === 1 ? esc(L[0].name) : `${L.length} robots`}, so it can't yet say whether ${L.length === 1 ? 'it is' : 'they are'} at ${L.length === 1 ? 'its' : 'their'} normal.${when}`;
}
// A site with nothing connected yet: one clear empty state instead of a page of zeros that reads as "all fine".
function noData(tab, title) {
  if (H.state.robots.length || H.state.data.fleet) return false;
  H.page(`${H.pageHead({ title, sub: '' })}<div class="cards c1"><div><h2>Nothing to show yet</h2><p>${esc(title)} fills in once your first robot sends its first hour of data. Setup takes about ten minutes on a PC on the same network as the robot.</p><p class="actions"><a class="btn" href="#/connect">Connect a robot</a> <a class="btn secondary" href="?demo=1#/${tab}">See it on the demo factory</a></p></div></div>`, tab, 'wide');
  return true;
}
// Days of data the site has, from its first recorded hour to the latest: projections say when they rest on less than a week.
function dataDays() {
  const f = H.state.data.fleet, ts = [...H.state.robots.flatMap(r => r.hours.map(h => Date.parse(h.periodFrom) / 1000)), ...(f?.hours || []).map(h => h.from)].filter(Number.isFinite);
  if (!ts.length) return 0;
  const end = Math.max(H.dataEnd() || 0, fleetEnd(f) || 0);
  return (end - Math.min(...ts)) / DAY;
}
// A figure in the strip at the top of a page: the number, then its label, on one line. How it is worked out sits in
// the (i) tooltip, not under it. A count of 0 reads as a muted "None". word: show the status word (Good, Watch, Act now)
// on a second line, with its colour on the top edge; edge: a status colour on the top edge without the word.
const tipText = h => String(h || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().replace(/"/g, '&quot;');
export const kpi = ({ id, k, v, sub, sig, how, word = true, edge = null }) => {
  const zero = ['0', 'None'].includes(String(v).trim()), line = `${word ? `${sigIcon(sig)}<span>${SIG_WORD[sig]}</span>` : ''}${sub ? `<span class="kn">${sub}</span>` : ''}`;
  return `<div class="kpi kc ${word ? sig : edge || 'plain'}${zero ? ' zero' : ''}" id="${id}"><p class="kv">${zero ? 'None' : v}</p><p class="kk">${k}</p>${how ? `<button type="button" class="qtip kq" data-tip="${tipText(how)}" aria-label="How ${tipText(k)} is worked out">i</button>` : ''}${line ? `<p class="ks">${line}</p>` : ''}</div>`;
};
// Where each robot's scheduled time went, as one stacked bar a robot: the colour-coded chart of the command centre.
const TIME = [['work', 'Working', 't-work'], ['idle', 'Waiting', 't-idle'], ['charge', 'Charging', 't-charge'], ['maint', 'Upkeep', 't-maint'], ['fault', 'Fault', 't-fault']];
export function timeBars(rows, { max = 99 } = {}) {
  const rs = rows.filter(r => r.sched).slice(0, max);
  if (!rs.length) return '<p class="small muted">No time recorded yet.</p>';
  return `<ul class="tbars">${rs.map(r => `<li><a href="${r.href}">${kindIcon(r.kind)}<span>${esc(r.name)}</span></a><span class="tbar" role="img" aria-label="${esc(r.name)}: ${TIME.filter(([k]) => r[k]).map(([k, w]) => `${w} ${pc(r[k] / r.sched)}`).join(', ')}">${TIME.filter(([k]) => r[k] > 0).map(([k, w, c]) => `<i class="${c}" style="width:${(r[k] / r.sched * 100).toFixed(2)}%" data-tip="${w}: ${hrs(r[k])}"></i>`).join('')}</span><b>${pc(r.work / r.sched)}</b></li>`).join('')}</ul>
<p class="tkey">${TIME.filter(([k]) => rs.some(r => r[k] > 0)).map(([, w, c]) => `<span><i class="${c}"></i>${w}</span>`).join('')}</p>`;
}
const alertList = (alerts, n = 6) => alerts.length ? `<ul class="alerts">${alerts.slice(0, n).map(a => `<li class="${a.level}"><a href="${a.row.href}">${H.mark(a.level)}<span><b>${esc(a.row.name)}: ${esc(a.check)}</b><span class="small muted">${esc(a.detail || '')}</span></span><span class="lvl ${a.level}">${LEVEL[a.level]}</span></a></li>`).join('')}</ul>${alerts.length > n ? `<p class="small muted">${alerts.length - n} more on <a href="#/maintenance">Maintenance</a>.</p>` : ''}` : '<p class="result">Nothing needs doing. Every robot is at its normal.</p>';
const insightList = (list, n = 3) => list.length ? `<ul class="intel">${list.slice(0, n).map(i => `<li class="${i.kind}"><p class="ikind">${{ priority: 'Output', maintenance: 'Maintenance', opportunity: 'Opportunity' }[i.kind]}</p><p><b>${i.href ? `<a href="${i.href}">${esc(i.title)}</a>` : esc(i.title)}</b></p><p class="small">${esc(i.detail)}</p><p class="small iact">${esc(i.action)}</p></li>`).join('')}</ul>` : '<p class="small muted">Nothing stands out this week.</p>';
// The demo's humanoids and mobile robots carry a Simulated tag wherever they are listed; there is no page-wide note.
const simNote = () => '';
const planned = (title, text) => `<div class="planned"><p><span class="ptag">Planned</span><b>${esc(title)}</b></p><p class="small muted">${esc(text)}</p></div>`;

const STATUS_SIG = { Working: 'ok', Charging: 'info', Idle: 'watch', Stopped: 'none', Fault: 'act', Offline: 'none' };
const STATUSES = ['Working', 'Idle', 'Charging', 'Stopped', 'Fault', 'Offline'];
const STATUS_CLS = { Working: 's-work', Idle: 's-idle', Charging: 's-charge', Stopped: 's-off', Fault: 's-fault', Offline: 's-off' };
const ctask = r => r.status === 'Working' ? (r.task || '') : r.status === 'Charging' ? (r.taskName ? `${r.taskName}, after charging` : 'At the dock') : r.status === 'Idle' ? 'Unassigned' : r.status === 'Fault' ? 'Stopped' : 'No data';
const statusTag = st => `<span class="stdot ${STATUS_CLS[st] || 's-off'}">${esc(st)}</span>`;

// ---- Day by day ----------------------------------------------------------------------------------------------------
// The site's last 14 days, day by day, from the same hourly records the rows come from: scheduled and working minutes,
// tasks and cycles done, tasks failed, robots that worked, and units out of each line against its target. Days with
// nothing scheduled (weekends) are dropped, so a trend line shows working days only.
// Every time zone's offset is a whole number of quarter hours, so local midnight falls on a quarter-hour boundary in UTC
// and every moment in the same UTC quarter hour has the same day start: worked out once per quarter hour and kept.
const DS_CACHE = new Map();
function dayStartOf(t) { const tz = H.state.site.timezone, q = Math.floor(t / 900) * 900, key = `${tz}|${q}`;
  let v = DS_CACHE.get(key);
  if (v == null) { const loc = new Date(new Date(q * 1000).toLocaleString('en-US', { timeZone: tz })); v = q - (loc.getHours() * 3600 + loc.getMinutes() * 60 + loc.getSeconds()); if (DS_CACHE.size > 50000) DS_CACHE.clear(); DS_CACHE.set(key, v); }
  return v; }
function daily(all, n = 14) {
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

const arrow = up => `<svg class="darr" viewBox="0 0 10 10" aria-hidden="true"><path d="${up ? 'M5 1.5L9 8H1z' : 'M5 8.5L1 2h8z'}"/></svg>`;
// change: a share (0.03 = 3%) or points (pts: true). Flat changes say so rather than showing an arrow.
function delta(now, before, { pts = false } = {}) {
  if (now == null || before == null || (!pts && !before)) return '<span class="delta muted">No week before to compare</span>';
  const c = pts ? (now - before) * 100 : (now - before) / before * 100, r = Math.round(c);
  if (!r) return '<span class="delta">Same as the week before</span>';
  return `<span class="delta">${arrow(r > 0)}${r > 0 ? '+' : ''}${r}${pts ? ' pts' : '%'} on the week before</span>`;
}
const metric = ({ id, href, k, v, sub, d, sp, how }) => `<a class="metric" id="${id}" href="${href}" data-tip="${esc(how)}"><span class="mk">${k}</span><span class="mv">${v}${sub ? `<small>${sub}</small>` : ''}</span><span class="mfoot">${d}${sp}</span><span class="vh">${esc(how)}</span></a>`;

// The production chart: units out each working day against the target, two lines with the days marked.
function prodChart(D) {
  const ds = D.days; if (ds.length < 2 || !ds.some(d => d.out)) return '<p class="small muted">Not enough days recorded yet to draw a trend.</p>';
  const tz = H.state.site.timezone, W = 640, Hh = 220, L = 60, R = 14, T = 14, B = 34;
  // The axis spans the values, not zero to the top, so a 10% shortfall is visible; the labels say where it starts.
  const vs = ds.flatMap(d => [d.out, d.target]).filter(v => v > 0), hi = Math.max(...vs), lo0 = Math.min(...vs), pad = Math.max((hi - lo0) * 0.25, hi * 0.04);
  const step = (() => { const raw = (hi - lo0 + 2 * pad) / 4, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; })();
  const bot = Math.max(0, Math.floor((lo0 - pad) / step) * step), top = Math.ceil((hi + pad) / step) * step;
  const x = i => L + i / (ds.length - 1) * (W - L - R), y = v => T + (1 - (Math.max(bot, v) - bot) / (top - bot)) * (Hh - T - B);
  // The day still running is drawn as a dashed "so far" step, so a part day never reads as a collapse.
  const part = ds.at(-1).partial, nFull = part ? ds.length - 1 : ds.length;
  const path = k => ds.slice(0, nFull).map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[k]).toFixed(1)}`).join('');
  const tail = k => part ? `M${x(nFull - 1).toFixed(1)} ${y(ds[nFull - 1][k]).toFixed(1)}L${x(nFull).toFixed(1)} ${y(ds[nFull][k]).toFixed(1)}` : '';
  const grid = []; for (let v = bot; v <= top + 1e-9; v += step) grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${L - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${num(v)}</text>`);
  const lab = d => new Date(d.a * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric' });
  const every = ds.length > 8 ? 2 : 1;
  return `<figure class="pchart" id="prodChart"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(D.unit)} each working day against ${esc(D.targetName.toLowerCase())}, the last two weeks">
<g class="pgrid">${grid.join('')}</g>
<g class="pxl">${ds.map((d, i) => i % every === (ds.length - 1) % every ? `<text x="${x(i).toFixed(1)}" y="${Hh - 12}" text-anchor="middle">${esc(lab(d))}</text>` : '').join('')}</g>
<path class="ptgt" d="${path('target')}"/><path class="pact" d="${path('out')}"/>${part ? `<path class="ptgt psofar" d="${tail('target')}"/><path class="pact psofar" d="${tail('out')}"/><text class="psofarl" x="${(x(nFull) - 8).toFixed(1)}" y="${(y(ds[nFull].out) + 18).toFixed(1)}" text-anchor="end">so far</text>` : ''}
${ds.map((d, i) => `<circle class="pdot${d.partial ? ' psofar' : ''}" cx="${x(i).toFixed(1)}" cy="${y(d.out).toFixed(1)}" r="3.5"/>`).join('')}
<line class="phair" id="pHair" x1="0" x2="0" y1="${T}" y2="${Hh - B}" visibility="hidden"/>
${ds.map((d, i) => `<rect class="phit" data-i="${i}" x="${(x(i) - (W - L - R) / (ds.length - 1) / 2).toFixed(1)}" y="${T}" width="${((W - L - R) / (ds.length - 1)).toFixed(1)}" height="${Hh - T - B}"/>`).join('')}
</svg><div class="ptip" id="pTip" hidden></div>
<figcaption class="pkey"><span><i class="k-act"></i>Made</span><span><i class="k-tgt"></i>${esc(D.targetName)}</span></figcaption></figure>
<table class="vh"><caption>${esc(D.unit)} by day</caption><tr><th>Day</th><th>Made</th><th>${esc(D.targetName)}</th></tr>${ds.map(d => `<tr><td>${esc(lab(d))}${d.partial ? ', so far' : ''}</td><td>${num(d.out)}</td><td>${num(d.target)}</td></tr>`).join('')}</table>`;
}
function bindProdChart(D) {
  const fig = document.getElementById('prodChart'); if (!fig) return;
  const tip = document.getElementById('pTip'), hair = document.getElementById('pHair'), tz = H.state.site.timezone, ds = D.days;
  const show = el => { const i = +el.dataset.i, d = ds[i], r = el.getBoundingClientRect(), f = fig.getBoundingClientRect(), cx = +el.getAttribute('x') + +el.getAttribute('width') / 2;
    hair.setAttribute('x1', cx); hair.setAttribute('x2', cx); hair.setAttribute('visibility', 'visible');
    const sh = d.target ? d.out / d.target : null;
    tip.innerHTML = `<b>${esc(new Date(d.a * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'short' }))}</b><span>Made <b>${num(d.out)}</b> ${esc(D.unit)}</span><span>${esc(D.targetName)} ${num(d.target)}${sh != null ? `, ${pc(sh)}` : ''}</span>`;
    tip.hidden = false; const left = r.left - f.left + r.width / 2; tip.style.left = `${Math.max(70, Math.min(f.width - 70, left))}px`; };
  fig.querySelectorAll('.phit').forEach(el => { el.addEventListener('mouseenter', () => show(el)); });
  fig.addEventListener('mouseleave', () => { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); });
  fig.addEventListener('click', () => { location.hash = '#/production'; });
}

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
  return x && !(sh.length === 1 && x.name === 'All day') ? x.name : null;
}
// The day's events as a strip: a mark at each time, the shape by its tone, the part after the last reading dashed.
const TL_SHAPE = { act: 'crit', watch: 'warn', good: 'good', note: 'note' };
function dayStrip(entries, end, tz) {
  const from = end - DAY, list = entries.filter(e => e.at > from && e.at <= end && e.kind !== 'comment').slice(0, 40);
  const W = 1200, x0 = 70, x1 = 1180, X = t => x0 + (t - from) / DAY * (x1 - x0);
  const hrs = []; for (let k = 0; k <= 24; k += 6) { const t = from + k * 3600, x = X(t); hrs.push(`<line class="tsk" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="26" y2="34"/><text class="tsl" x="${x.toFixed(1)}" y="52" text-anchor="middle">${esc(new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' }))}</text>`); }
  const mk = e => { const x = X(e.at), sh = TL_SHAPE[e.tone] || 'note', say = `${new Date(e.at * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' })}: ${e.title}${e.where ? `, ${e.where}` : ''}`;
    const id = e.subject?.startsWith('robot:') ? e.subject.slice(6) : '';
    const g = sh === 'crit' ? `<path class="fv-mk crit" d="M${x.toFixed(1)} 22l7 7-7 7-7-7z"/>` : sh === 'warn' ? `<path class="fv-mk warn" d="M${x.toFixed(1)} 22l7 11.2h-14z"/>` : sh === 'good' ? `<circle class="tsg" cx="${x.toFixed(1)}" cy="30" r="4.5"/>` : `<line class="tsn" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="23" y2="37"/>`;
    return `<g class="tsmark" tabindex="0" role="button" data-tl="${esc(id)}" data-href="${esc(id ? `#/robot/${encodeURIComponent(id)}/timeline` : '#/timeline')}" aria-label="${esc(say)}"><title>${esc(say)}</title>${g}<rect class="fv-hit" x="${(x - 9).toFixed(1)}" y="16" width="18" height="28"/></g>`; };
  return `<section class="tstrip" aria-label="The last 24 hours"><div class="tshead"><h2>The last 24 hours</h2><a class="small" href="#/timeline">Open the timeline</a></div>
<svg viewBox="0 0 ${W} 60" role="group" aria-label="${list.length} event${list.length === 1 ? '' : 's'} in the last 24 hours"><text class="tst" x="0" y="34">${list.length ? '' : 'Quiet'}</text><line class="tsline" x1="${x0}" x2="${x1}" y1="30" y2="30"/>${hrs.join('')}${list.map(mk).join('')}</svg></section>`;
}
// ---- Lenses: what the floor shows (doc 26 F4) ---------------------------------------------------------------------
// Each lens is the same floor with its own marks, a figure under each area's name, what it leaves in the background,
// and its own margin ending in a link to its full view. Every figure comes from the same calculations the full views use.
const sevRank = { crit: 0, warn: 1, attn: 2 };
function lensOf(k, { all, layout, issues, others, lines, end, byId, mkSvg }) {
  const areaOf = Object.fromEntries(layout.items.map(i => [i.id, i.area])), areaIds = layout.areas.map(a => a.id);
  const pickBtn = (id, title, fact, sev) => `<li><button type="button" class="nyi" data-pick="${esc(id)}">${sev ? mkSvg(sev) : '<span></span>'}<span><b>${esc(byId.get(id)?.name || id)}</b>${title ? `<span>${esc(title)}</span>` : ''}${fact ? `<span class="small muted">${esc(fact)}</span>` : ''}</span></button></li>`;
  const full = (href, w) => `<p class="lensfull"><a class="btn secondary lensgo" href="${href}">Open ${w} in full</a></p>`;
  const byArea = fn => { const out = {}; for (const id of Object.keys(areaOf)) { const a = areaOf[id]; if (a) (out[a] ||= []).push(id); } return Object.fromEntries(areaIds.map(a => [a, fn(out[a] || [], a)]).filter(([, v]) => v)); };
  const pl = (n, w, ws = `${w}s`) => `${num(n)} ${n === 1 ? w : ws}`;
  if (k === 'fleet') {
    const rs = all.rows, ORDER = ['Fault', 'Stopped', 'Offline', 'Idle', 'Charging', 'Working'];
    const notes = byArea(ids => { const r = ids.map(i => byId.get(i)).filter(x => x && x.kind !== 'machine'); if (!r.length) return null; const w = r.filter(x => x.status === 'Working').length;
      return { text: `${num(w)} of ${pl(r.length, 'robot')} working`, tone: r.some(x => x.status === 'Fault') ? 'act' : '' }; });
    const groups = ORDER.map(st => [st, rs.filter(r => (r.status || 'Offline') === st)]).filter(([, l]) => l.length);
    return { word: 'fleet', issues: issues.filter(i => byId.get(i.subject)?.kind !== 'machine'), notes, dim: all.machines.map(m => m.id), key: 'Each area shows how many of its robots are working. Machines are faded.',
      margin: () => `<h2>Fleet</h2><p class="small">${num(rs.filter(r => r.status === 'Working').length)} of ${pl(rs.length, 'robot')} working at the last reading.</p>
${groups.map(([st, l]) => `<h3 class="nyh">${esc(st)}, ${num(l.length)}</h3><ul class="nylist">${l.slice(0, 8).map(r => pickBtn(r.id, r.task || '', r.area || '', issues.find(i => i.subject === r.id)?.sev)).join('')}</ul>${l.length > 8 ? `<p class="small muted">And ${num(l.length - 8)} more on Fleet.</p>` : ''}`).join('')}
${full('#/fleet', 'Fleet')}` };
  }
  if (k === 'production') {
    const byLine = Object.fromEntries(lines.map(Ln => [Ln.id, Ln])), tone = sh => sh == null ? '' : sh < 0.85 ? 'act' : sh < 0.95 ? 'watch' : 'ok';
    const notes = byArea((ids, a) => { const Ln = byLine[a]; return Ln && Ln.target ? { text: `${num(Ln.done)} of ${num(Ln.target)} units, ${pc(Ln.share)}`, tone: tone(Ln.share) } : null; });
    const inLine = id => !!byLine[areaOf[id]];
    const late = others.filter(o => o.title.startsWith('Order late'));
    return { word: 'production', issues: lines.length ? issues.filter(i => inLine(i.subject) || i.consequence?.kind === 'line') : issues, notes, dim: lines.length ? Object.keys(areaOf).filter(id => !inLine(id)) : [],
      key: lines.length ? 'Each line shows its output against target over the last 7 days. Robots off the lines are faded.' : 'Set up your lines in Settings to see output against target on each area.',
      margin: () => `<h2>Production</h2>${lines.length ? `<ul class="lnlist">${lines.map(Ln => `<li><span><b>${esc(Ln.id)}</b><span class="small muted">${num(Ln.done)} of ${num(Ln.target)} units, 7 days</span></span><span class="lnbar" aria-hidden="true"><i class="${tone(Ln.share) || 'ok'}" style="width:${Math.min(100, (Ln.share || 0) * 100).toFixed(1)}%"></i></span><b class="lnpc">${pc(Ln.share)}</b></li>`).join('')}</ul>` : '<p class="small muted">No lines with a target yet. <a href="#/settings">Add your lines</a> to compare output with plan.</p>'}
${late.length ? `<h3 class="nyh">Orders that finish late</h3><ul class="nylist">${late.map(o => `<li><a class="nyi" href="${o.href}">${mkSvg(o.sev)}<span><b>${esc(o.title.replace(/^Order late: /, ''))}</b><span class="small muted">${esc(o.fact)}</span></span></a></li>`).join('')}</ul>` : '<p class="small">Every open order finishes on time on the current plan.</p>'}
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
    const notes = byArea(ids => { const n = ids.reduce((t, i) => t + (by[i] ? by[i].estop + by[i].guard + by[i].zone : 0), 0); if (n) return { text: `${pl(n, 'safety event')} in 24 h`, tone: ids.some(i => by[i]?.estop) ? 'act' : 'watch' };
      return ids.some(i => arms.has(i)) ? { text: 'No stops in 24 h', tone: 'ok' } : null; });
    const wk = safetyIncidents(all).filter(e => e.at > end - 7 * DAY && e.at <= end).length;
    return { word: 'safety', issues: marks, notes, zones: true, dim: Object.keys(areaOf).filter(id => !on.has(id) && !arms.has(id)), key: 'Hatched: each arm\'s restricted zone while it runs (about its reach). Marks show the last 24 hours\' safety events.',
      margin: () => `<h2>Safety</h2>${marks.length ? `<ul class="nylist">${marks.map(m => pickBtn(m.subject, m.title, m.fact, m.sev)).join('')}</ul>` : '<p class="small">No emergency stops, protective stops or zone entries in the last 24 hours.</p>'}
<p class="small muted">${pl(wk, 'safety event')} in the last 7 days.</p>${full('#/safety', 'Safety')}` };
  }
  if (k === 'financials') {
    const E = economics(econRows(all), econOpts(all)), c = costsOf(all.rows), priced = E.per.some(x => x.lostEur != null);
    const agg = {}; for (const x of E.per) { const a = areaOf[x.row.id]; if (!a) continue; const o = (agg[a] ||= { eur: 0, min: 0, priced: false }); o.min += x.lostMin || 0; if (x.lostEur != null) { o.eur += x.lostEur; o.priced = true; } }
    const notes = byArea((ids, a) => { const o = agg[a]; if (!o || !o.min) return null; return o.priced && o.eur > 0 ? { text: `${H.eur(o.eur)} lost, 7 days`, tone: 'act' } : { text: `${(o.min / 60).toFixed(1)} h lost, 7 days`, tone: '' }; });
    const marks = E.per.filter(x => x.lostEur > 0).map(x => ({ id: `${x.row.id}:lost`, subject: x.row.id, name: x.row.name, sev: 'warn', title: `${H.eur(x.lostEur)} of output lost`, fact: `${(x.lostMin / 60).toFixed(1)} h lost to faults and waiting in 7 days`, explain: x.lostNote, basis: 'Lost minutes times its units per running minute, priced at your margin per part.', consequence: null }));
    const rank = Object.entries(agg).filter(([, o]) => o.min).sort((p, q) => (q[1].eur - p[1].eur) || (q[1].min - p[1].min));
    return { word: 'financials', issues: marks, notes, dim: [], key: priced ? 'Each area shows the output it lost in the last 7 days, priced where its line missed its target.' : 'Each area shows the hours its robots lost to faults and waiting in 7 days. Add a margin per part in Settings to price them.',
      margin: () => `<h2>Financials</h2><p class="small">The robots did ${H.eur(c.labourEur)} of labour for ${H.eur(c.cost)} in the last 7 days: ${H.eur(c.labourEur - c.cost)} net ${basis('estimated')}.</p>
<h3 class="nyh">Lost output by area</h3>${rank.length ? `<ul class="lnlist">${rank.map(([a, o]) => `<li><span><b>${esc(a)}</b><span class="small muted">${(o.min / 60).toFixed(1)} h lost to faults and waiting</span></span><span></span><b class="lnpc">${o.priced ? H.eur(o.eur) : '<span class="muted">Not priced</span>'}</b></li>`).join('')}</ul>` : '<p class="small">No lost time recorded in the last 7 days.</p>'}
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
  let wv = null; try { wv = H.workView?.() || null; } catch { /* a hint only */ }
  const tasks = wv ? { open: wv.open.length, approval: wv.approval.length } : null;
  const fig = (href, v, k, how, sig = '') => `<a class="kf${sig ? ` ${sig}` : ''}" href="${href}" data-tip="${esc(how)}"><b>${v}</b><span>${k}</span></a>`;
  const figs = [
    fig('#/fleet', `${num(working)} of ${num(robots.length)}`, 'robots working', 'Robots doing a task or a cycle at the last reading.'),
    out != null ? fig('#/production', pc(out), lines.length ? 'output against target, 7 days' : 'parts against a normal week', lines.length ? 'Units from the last robot on each line against its target, over the last 7 days.' : 'Parts from the last robot on the line against its normal days.', sigOf(out, 0.95, 0.85) === 'act' ? 'act' : '') : '',
    G.uptime != null ? fig('#/intelligence', pc(G.uptime), 'uptime, 7 days', HEADLINE.uptime.how) : '',
    G.utilisation != null ? fig('#/intelligence', pc(G.utilisation), 'utilisation, 7 days', HEADLINE.utilisation.how) : '',
    tasks ? fig('#/tasks', num(tasks.open), `open task${tasks.open === 1 ? '' : 's'}${tasks.approval ? `, ${num(tasks.approval)} to approve` : ''}`, 'Tasks on the Tasks page that are not done yet, and suggestions waiting for your approval.') : '',
  ].filter(Boolean).join('');
  // Needs you: the floor's issues first (each selects its robot), then orders late and lines behind (each opens its page).
  const issues = floorIssues(all), names = Object.fromEntries([...robots, ...all.machines].map(r => [r.id, r.name]));
  const others = [];
  const dShort = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' });
  const { S: plan } = orderPlan(end, lineRate(end).rate, state.site);
  for (const r of plan.rows.filter(lateRow)) others.push({ sev: r.due - end < 7 * DAY ? 'crit' : 'warn', href: '#/production', title: `Order late: ${r.name}`, fact: r.end ? `Finishes ${dShort(r.end)}, due ${dShort(r.due)}` : `Does not fit the next three weeks, due ${dShort(r.due)}` });
  for (const L of lines.filter(L => L.share != null && L.share < 0.95)) others.push({ sev: L.share < 0.85 ? 'crit' : 'warn', href: '#/production', title: `Under target: ${L.id}`, fact: `${num(L.done)} of ${num(L.target)} units in 7 days` });
  const SEV = { crit: 'Act now', warn: 'Watch', attn: 'Service due' };
  const { layout } = mapItems(all);
  const every = [...robots, ...all.machines], byId = new Map(every.map(r => [r.id, r]));
  const lp = new URLSearchParams(location.hash.split('?')[1] || '').get('lens');
  if (lp != null || !ovView.lens) ovView.lens = LENSES.some(([k]) => k === lp) ? lp : 'overview';
  const L = lensOf(ovView.lens, { all, layout, issues, others, lines, end, byId, mkSvg });
  // Plan: the floor as a lapis drawing with the proposal's moves drawn on it. Marks leave the drawing; the live inset keeps them.
  if (ovView.plan && !planRoom()) ovView.plan = false;
  const planOn = ovView.plan;
  for (const id of Object.keys(ovView.moves)) if (!layout.items.some(i => i.id === id) || !layout.areas.some(a => a.id === ovView.moves[id])) delete ovView.moves[id];
  const PL = planOn ? moveLayout(layout, ovView.moves) : null;
  const floorSvg = floorView(planOn ? PL.layout : layout, { issues: planOn ? [] : L.issues, sel: ovView.sel, mode: planOn ? 'plan' : 'live', names, label: planOn ? 'Floor plan' : `Factory floor${L.word ? `, ${L.word}` : ''}`, notes: planOn ? {} : L.notes, zones: !planOn && L.zones, dim: planOn ? [] : L.dim, from: PL?.from || {} });
  if (ovView.sel && !byId.has(ovView.sel)) { ovView.sel = null; ovView.panel = false; }
  const qsel = new URLSearchParams(location.hash.split('?')[1] || '').get('sel'); if (qsel && byId.has(qsel) && ovView.qsel !== qsel) { ovView.sel = qsel; ovView.panel = false; } ovView.qsel = qsel;
  const issueOf = id => L.issues.find(i => i.subject === id) || null;
  const now = () => Math.floor(Date.now() / 1000);
  const work = () => { try { return H.work?.() || []; } catch { return []; } };
  const sugg = (wv?.approval || []).slice(0, 3);
  // Needs you: the floor's issues, tasks the readings now show as fixed, Halberd's suggestions, then late orders and lines.
  const needHtml = () => { const items = work(), byIssue = tasksByIssue(items), fixed = fixedTasks(items, issues.map(i => i.id), now());
    const list = issues.length || others.length ? `<ul class="nylist">${issues.map(i => `<li><button type="button" class="nyi" data-pick="${esc(i.subject)}">${mkSvg(i.sev)}<span><b>${esc(names[i.subject] || i.name)}</b><span>${esc(i.title)}</span><span class="small muted">${esc(i.fact)}${byIssue.has(i.id) ? ', task open' : ''}</span></span><span class="vh">, ${SEV[i.sev]}</span></button></li>`).join('')}
${others.map(i => `<li><a class="nyi" href="${i.href}">${mkSvg(i.sev)}<span><b>${esc(i.title)}</b><span class="small muted">${esc(i.fact)}</span></span><span class="vh">, ${SEV[i.sev]}</span></a></li>`).join('')}</ul>`
      : learnNote(robots) ? `<p class="small">${learnNote(robots)}</p>` : '<p class="small">Nothing needs you. Every robot is at its normal, every line is at target and every order finishes on time.</p>';
    const fx = fixed.length ? `<h3 class="nyh">The readings say fixed</h3><ul class="nylist nyfix">${fixed.map(t => `<li><span><b>${esc(t.title)}</b><span class="small muted">The readings no longer show this. Close the task if the work is done.</span></span><button type="button" class="secondary nyclose" data-closetask="${esc(t.id)}">Close task</button></li>`).join('')}</ul>` : '';
    const sg = sugg.filter(x => !items.some(i => i.key === x.key));
    const sh = sg.length ? `<h3 class="nyh">Halberd suggests</h3><ul class="nylist nysugg">${sg.map((x, k) => `<li class="nys" data-sk="${k}"><p class="nyst"><b>${esc(x.title)}</b></p>
<div class="nyswhy" id="nysWhy${k}" hidden><p class="small">${esc(x.action || x.detail || 'From the findings on this robot.')}</p>${x.detail && x.action ? `<p class="small muted">${esc(x.detail)}</p>` : ''}</div>
<div class="nysact"><button type="button" class="secondary nysok" data-sok="${k}">Accept</button><button type="button" class="quiet nysedit" data-sedit="${k}">Change</button><button type="button" class="quiet nysno" data-sno="${k}">Dismiss</button><button type="button" class="linkbtn nyswhyb" aria-expanded="false" aria-controls="nysWhy${k}" data-swhy="${k}">Why</button></div></li>`).join('')}</ul>
<p class="small muted nysnote">Accepting makes a task for a person on Tasks. Nothing is sent to a machine.</p>` : '';
    ovView.sugg = sg;
    return `<h2>Needs you</h2>${list}${fx}${sh}`; };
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
${crit.slice(0, 3).map(i => `<p class="small plii">${!seen.has(i.id) ? '<b class="plnew">New</b> ' : ''}${esc(names[i.subject] || i.name)}: ${esc(i.title)}</p>`).join('')}<button type="button" class="secondary plback" id="plBack">Back to live</button></div>`; };
  const marginHtml = () => planOn ? planHtml() : L.margin ? L.margin() : needHtml();
  // The card beside the selected robot on the floor: the reading, Halberd's explanation with its basis, the main action and Why.
  const kindWord = r => r.kind === 'machine' ? 'Machine' : KINDS[r.kind] || 'Robot';
  const taskFor = i => i ? tasksByIssue(work()).get(i.id) || null : null;
  const mainAct = (r, i, cls) => { const t = taskFor(i);
    return t ? `<a class="${cls}done" href="#/tasks">Task open: ${esc(t.title.length > 48 ? `${t.title.slice(0, 48)}…` : t.title)}</a>`
      : `<button type="button" class="${cls}" data-mk="${esc(r.id)}">${i?.sev === 'attn' ? 'Book the service' : 'Make a task'}</button>`; };
  const cardHtml = () => { const r = byId.get(ovView.sel); if (!r || ovView.panel || planOn) return '';
    const i = issueOf(r.id), a = anchorOf(floorSvg, r.id) || { x: 0.5, y: 0.5 }, left = a.x > 0.62;
    return `<section class="fcard${left ? ' fcl' : ''}" id="ovCard" aria-labelledby="ovCardH" style="left:${(a.x * 100).toFixed(2)}%;top:${(a.y * 100).toFixed(2)}%">
<button type="button" class="fcclose" id="ovCardX" aria-label="Close the card"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
<p class="fckind small muted">${esc(kindWord(r))}${r.area ? `, ${esc(r.area)}` : ''}${simTag(r)}</p><h3 id="ovCardH">${esc(r.name)}</h3>
${i ? `<p class="fcfact">${mkSvg(i.sev)}<span><b>${esc(i.title)}</b><span class="small">${esc(i.fact)}</span></span></p>${i.explain ? `<p class="small fcwhy">${esc(i.explain)}${i.basis ? ` <span class="muted">Basis: ${esc(i.basis)}</span>` : ''}</p>` : ''}`
      : `<p class="fcfact"><span><b>${esc(r.status || 'No reading')}</b>${r.task ? `<span class="small">${esc(r.task)}</span>` : ''}</span></p><p class="small muted fcwhy">At its normal: nothing needs you here.</p>`}
<div class="fcact">${i ? mainAct(r, i, 'fcmain') : ''}<button type="button" class="${i ? 'quiet' : 'secondary'} fcmore" id="ovCardWhy" aria-expanded="false" aria-controls="ovMargin">${i ? 'Why' : 'Details'}</button></div></section>`; };
  // The panel, docked on the right: the evidence, the explanation, the actions and, in a demo, the simulated controls.
  const panelHtml = () => { const r = byId.get(ovView.sel); if (!r) return '';
    const i = issueOf(r.id), t = taskFor(i), M = modelOf(), L = i?.consequence?.kind === 'line' ? lines.find(x => x.id === i.consequence.id) : null;
    const f = (r.findings || []).filter(x => (x.level === 'act' || x.level === 'watch') && x.check !== i?.title).slice(0, 3);
    return `<div class="fphead"><div><p class="small muted">${esc(kindWord(r))}${r.area ? `, ${esc(r.area)}` : ''}${simTag(r)}</p><h2 id="ovPanelH" tabindex="-1">${esc(r.name)}</h2></div>
<button type="button" class="secondary fpback" id="ovPanelX">Back to the floor</button></div>
${i ? `<div class="fpissue"><p class="fcfact">${mkSvg(i.sev)}<span><b>${esc(i.title)}</b><span class="small">${esc(i.fact)}</span></span></p>
${i.explain ? `<h3>Why Halberd says so</h3><p class="small">${esc(i.explain)}</p>` : ''}${i.basis ? `<p class="small muted">Basis: ${esc(i.basis)}</p>` : ''}
${L ? `<p class="small fpcons">It feeds ${esc(L.id)}: ${num(L.done)} of ${num(L.target)} units in 7 days${L.share != null ? `, ${pc(L.share)} of target` : ''}.</p>` : ''}
<div class="fcact">${mainAct(r, i, 'fpmain')}</div>${t ? '<p class="small muted">The task stays on Tasks, and shows here as fixed once the readings no longer show this.</p>' : '<p class="small muted">A task goes on Tasks for a person to pick up. Nothing is sent to the machine.</p>'}</div>` : '<p class="small">At its normal: nothing needs you here.</p>'}
<h3>The last 14 days</h3>${historyChart(M, r.id, end, 14)}
<dl class="pdl"><dt>Now</dt><dd>${r.status ? `<span class="stat ${STATUS_SIG[r.status]}">${sigIcon(STATUS_SIG[r.status])}${esc(r.status)}</span>` : '<span class="muted">n/a</span>'}${r.task ? `<span class="small muted">${esc(r.task)}</span>` : ''}</dd>
${r.battery != null ? `<dt>Battery</dt><dd>${Math.round(r.battery)}%</dd>` : ''}<dt>Utilisation, 7 days</dt><dd>${pc(r.utilisation)}</dd>${r.done != null ? `<dt>${r.kind === 'arm' ? 'Cycles' : 'Tasks'}, 7 days</dt><dd>${num(r.done)}</dd>` : ''}</dl>
${f.length ? `<h3>Also found</h3><ul class="pfind">${f.map(x => `<li class="${x.level}"><b>${esc(x.check)}</b><span class="small muted">${esc(x.detail || '')}</span></li>`).join('')}</ul>` : ''}
${r.kind !== 'machine' ? '<div id="ovSim" class="fpsim"></div>' : ''}
<p class="prow"><a class="btn secondary" href="${r.href}">Open its record</a></p>`; };
  const shift = shiftAt(end), where = `${esc(state.data.name || 'Your site')}${shift ? `, ${esc(shift)} shift` : ''}, at ${esc(H.when(end * 1000))}`;
  let log = []; try { log = H.siteLog?.() || []; } catch { /* the strip is extra */ }
  H.page(`${horizon('overview', { title: 'Overview', where, plan: ovView.plan, lens: ovView.lens })}
<div class="kfigs" role="group" aria-label="Key figures">${figs}</div>
<div class="floorhome${ovView.panel && ovView.sel ? ' paneled' : ''}" id="ovHome"><div class="floorbox${ovView.fadeIn ? ' lensin' : ''}${ovView.planIn ? ' planin' : ''}${planOn ? ' planning' : ''}" id="ovFloor">${floorSvg}${cardHtml()}${insetHtml()}${planOn ? '<p class="small muted floornote">The floor as a drawing, with each area\'s width. Drag a robot to another area to propose a move.</p>' : L.key ? `<p class="small muted floornote">${L.key}</p>` : ''}</div>
<aside class="nymargin" id="ovMargin" aria-live="polite">${ovView.panel && ovView.sel ? panelHtml() : marginHtml()}</aside></div>
${dayStrip(log, end, tz)}`, 'overview', 'wide', '#ovFloor');
  // Redraw the selection, the card and the margin in place (the floor itself does not change).
  const items = () => [...document.querySelectorAll('#ovFloor .fv-item')];
  const paint = (focus = null) => {
    items().forEach(x => { const on = x.dataset.id === ovView.sel; x.classList.toggle('sel', on); x.setAttribute('aria-pressed', on); });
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
    paint(focus ?? (ovView.sel ? '#ovCard .fcmain, #ovCard .fcmore' : was ? `#ovFloor .fv-item[data-id="${CSS.escape(was)}"]` : null)); };
  const openPanel = () => { if (!ovView.sel) return; ovView.panel = true; paint('#ovPanelH'); };
  const closePanel = () => { ovView.panel = false; paint('#ovCardWhy'); };
  // Undo for what the floor just did to Tasks: a bar at the foot of the screen, for ten seconds.
  const undoBar = (text, undo) => { document.getElementById('undoBar')?.remove(); clearTimeout(ovView.undoT);
    const b = document.createElement('div'); b.id = 'undoBar'; b.className = 'undobar'; b.setAttribute('role', 'status');
    b.innerHTML = `<span>${esc(text)}</span><button type="button" class="undobtn">Undo</button>`; document.body.append(b);
    b.querySelector('button').onclick = async () => { b.remove(); try { await undo(); paint(); } catch (e) { H.say(e.message, true); } };
    ovView.undoT = setTimeout(() => b.remove(), 10000); addEventListener('hashchange', () => b.remove(), { once: true }); };
  const save = async (list, note) => { await H.saveWork(list, note); };
  const makeTask = async id => { const r = byId.get(id), i = issueOf(id); if (!r) return;
    const title = `${r.name}: ${i ? `${i.title}. ${i.fact}` : 'check it'}`.slice(0, 160);
    let list; try { list = addTask(work(), { title, href: r.href, issue: i?.id || '' }, { by: H.myName?.() || 'You', now: now() }); } catch (e) { H.say(e.message, true); return; }
    const tid = list[0].id;
    try { await save(list, `Made a task from the floor: ${title}`); } catch (e) { H.say(e.message, true); return; }
    paint(ovView.panel ? '.fpmaindone' : '.fcmaindone');
    undoBar(`Task made: ${title}`, () => save(work().filter(x => x.id !== tid), `Took back the task ${title}`)); };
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
      undoBar(`Task made: ${title}`, async () => { await save(work().filter(x => x.id !== tid), `Took back the task ${title}`); ovView.moves = keep; overviewPage(); }); };
    const bk = document.getElementById('plBack'); if (bk) bk.onclick = () => setPlan(false);
  };
  const bind = () => {
    bindPlan();
    document.querySelectorAll('#ovMargin [data-pick]').forEach(b => b.onclick = () => pick(b.dataset.pick));
    document.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => makeTask(b.dataset.mk));
    const x = document.getElementById('ovCardX'); if (x) x.onclick = () => pick(null);
    const w = document.getElementById('ovCardWhy'); if (w) w.onclick = openPanel;
    const px = document.getElementById('ovPanelX'); if (px) px.onclick = closePanel;
    if (document.getElementById('ovSim')) mountSim('ovSim', ovView.sel);
    document.querySelectorAll('[data-closetask]').forEach(b => b.onclick = async () => { const t = work().find(y => y.id === b.dataset.closetask); if (!t) return;
      try { await save(closeTask(work(), t.id, { by: H.myName?.() || 'You', now: now() }), `Closed the task ${t.title}: the readings no longer show it`); } catch (e) { H.say(e.message, true); return; }
      paint('#ovMargin h2'); H.say(`Closed: ${t.title}`); });
    // Suggestions: Why opens the evidence; Accept makes the task; Change edits it first; Dismiss asks why.
    const sg = ovView.sugg || [], li = k => document.querySelector(`.nys[data-sk="${k}"]`);
    document.querySelectorAll('[data-swhy]').forEach(b => b.onclick = () => { const on = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', on); document.getElementById(`nysWhy${b.dataset.swhy}`).hidden = !on; });
    const accept = async (s, title) => { const t = { ...s, title: title || s.title };
      try { await save(approve(work(), t, { by: H.myName?.() || 'You', now: now() }), `Accepted a suggestion: ${t.title}`); } catch (e) { H.say(e.message, true); return; }
      paint('#ovMargin h2'); undoBar(`Task made: ${t.title}`, () => save(work().filter(i => i.key !== s.key), `Took back the task ${t.title}`)); };
    document.querySelectorAll('[data-sok]').forEach(b => b.onclick = () => accept(sg[+b.dataset.sok]));
    document.querySelectorAll('[data-sedit]').forEach(b => b.onclick = () => { const k = +b.dataset.sedit, s = sg[k], el = li(k);
      el.querySelector('.nysact').outerHTML = `<form class="nysform"><label for="nysT${k}" class="small">The task</label><input id="nysT${k}" maxlength="160" value="${esc(s.title)}"><div class="nysact"><button type="submit" class="secondary nysok">Accept as changed</button><button type="button" class="quiet nyscancel">Cancel</button></div></form>`;
      const fm = el.querySelector('form'), inp = fm.querySelector('input'); inp.focus(); inp.select();
      fm.onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (!v) { inp.setAttribute('aria-invalid', 'true'); return; } accept(s, v); };
      fm.querySelector('.nyscancel').onclick = () => paint(`[data-sedit="${k}"]`); });
    document.querySelectorAll('[data-sno]').forEach(b => b.onclick = () => { const k = +b.dataset.sno, s = sg[k], el = li(k);
      el.querySelector('.nysact').outerHTML = `<form class="nysform"><fieldset><legend class="small">Why dismiss it?</legend>${['Already handled', 'Not a problem here', 'Not now'].map((w, j) => `<label class="nysr"><input type="radio" name="nysR${k}" value="${w}"${j ? '' : ' checked'}> ${w}</label>`).join('')}
<label class="nysr"><input type="radio" name="nysR${k}" value=""> Something else</label><input class="nysother" maxlength="160" aria-label="Your reason" placeholder="Your reason"></fieldset><div class="nysact"><button type="submit" class="secondary nysno">Dismiss</button><button type="button" class="quiet nyscancel">Cancel</button></div></form>`;
      const fm = el.querySelector('form'); fm.querySelector('input').focus();
      fm.onsubmit = async e => { e.preventDefault(); const pickd = fm.querySelector('input[type=radio]:checked')?.value, reason = pickd || fm.querySelector('.nysother').value.trim() || 'No reason given';
        try { await save(dismiss(work(), s, { by: H.myName?.() || 'You', now: now(), reason }), `Dismissed a suggestion: ${s.title} (${reason})`); } catch (er) { H.say(er.message, true); return; }
        paint('#ovMargin h2'); undoBar(`Dismissed: ${s.title}`, () => save(work().filter(i => i.key !== s.key), `Brought back the suggestion ${s.title}`)); };
      fm.querySelector('.nyscancel').onclick = () => paint(`[data-sno="${k}"]`); });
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
  const fsvg = document.querySelector('#ovFloor svg.fv');
  if (planOn && fsvg) items().forEach(g => { if (byId.get(g.dataset.id)?.kind === 'machine') return;
    g.addEventListener('pointerdown', e => { if (e.button) return; const id = g.dataset.id, sx = e.clientX, sy = e.clientY, k = 1 / (fsvg.getScreenCTM()?.a || 1); let moving = false, over = null;
      const mv = ev => { const dx = ev.clientX - sx, dy = ev.clientY - sy; if (!moving && Math.hypot(dx, dy) < 6) return;
        if (!moving) { moving = true; g.classList.add('dragging'); try { g.setPointerCapture(e.pointerId); } catch { /* fine without */ } }
        g.setAttribute('transform', `translate(${(dx * k).toFixed(1)} ${(dy * k).toFixed(1)})`);
        const el = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest?.('.fv-area')).find(Boolean) || null;
        if (el !== over) { over?.classList.remove('drop'); over = el; over?.classList.add('drop'); } };
      const up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
        if (!moving) return; ovView.dragged = true; setTimeout(() => { ovView.dragged = false; }, 0);
        const to = over?.dataset.area; over?.classList.remove('drop'); g.removeAttribute('transform'); g.classList.remove('dragging');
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
  Object.assign(ovView, { pick, closePanel, setPlan });
  // Escape steps back: from the panel to the card, from the card to the floor (focus returns to the robot).
  if (!ovView.esc) { ovView.esc = true; addEventListener('keydown', e => { if (e.key !== 'Escape' || !location.hash.startsWith('#/overview') || document.querySelector('dialog[open]')) return;
    if (ovView.panel && ovView.sel) { e.preventDefault(); ovView.closePanel(); } else if (ovView.sel) { e.preventDefault(); ovView.pick(null); } else if (ovView.plan) { e.preventDefault(); ovView.setPlan(false); } }); }
}

// ---- Fleet ---------------------------------------------------------------------------------------------------------
const fleetView = { kind: '', q: '', sort: 'level', status: '' };
function fleetPage(id, sub) {
  if (noData('fleet', 'Fleet')) return;
  if (id) return profilePage(id, sub);
  const all = allRows(), base = [...all.rows, ...all.machines], { place } = siteAreas(all);
  // Arms and machines have no live status word, so their area comes from the floor plan and the status cell says what they did.
  const rows = base.map(r => r.area ? r : { ...r, area: place[r.id.replace(/^m:/, '')] ?? place[r.id] ?? '' });
  const qp = new URLSearchParams(location.hash.split('?')[1] || ''), qk = qp.get('kind'), qs = qp.get('status'); if (qk != null) fleetView.kind = qk; if (qs != null) fleetView.status = qs;
  const order = { act: 0, watch: 1, ok: 2, learning: 3 };
  // The finding behind a robot's health, the most urgent first, so the table says why and not only how.
  const worst = r => { const f = (r.findings || []).filter(f => f.level === 'act' || f.level === 'watch').sort((a, b) => (a.level === 'act' ? 0 : 1) - (b.level === 'act' ? 0 : 1))[0]; return f ? f.check : ''; };
  const tabs = () => { const n = k => rows.filter(r => !k || r.kind === k).length, b = (k, w) => `<button type="button" class="ktab" data-kind="${k}" aria-pressed="${fleetView.kind === k}">${k ? kindIcon(k) : ''}${esc(w)} <b>${n(k)}</b></button>`;
    const robo = ['arm', 'humanoid', 'amr'].filter(k => rows.some(r => r.kind === k));
    return `${b('', 'All')}<span class="kgroup"><span class="small muted">Robots</span>${robo.map(k => b(k, KIND_PLURAL[k])).join('')}</span>${rows.some(r => r.kind === 'machine') ? `<span class="kgroup"><span class="small muted">Production equipment</span>${b('machine', 'Machines')}</span>` : ''}`; };
  const draw = () => {
    document.getElementById('fleetTabs').innerHTML = tabs();
    document.querySelectorAll('#fleetTabs .ktab').forEach(t => { t.onclick = () => { fleetView.kind = t.dataset.kind; draw(); }; });
    const v = fleetView, q = v.q.trim().toLowerCase();
    const list = rows.filter(r => (!v.kind || r.kind === v.kind) && (!v.status || r.status === v.status) && (!q || `${r.name} ${r.maker || ''} ${r.model || ''} ${r.area || ''}`.toLowerCase().includes(q)))
      .sort((a, b) => v.sort === 'util' ? (b.utilisation ?? -1) - (a.utilisation ?? -1) : v.sort === 'name' ? a.name.localeCompare(b.name) : order[a.level] - order[b.level] || a.name.localeCompare(b.name));
    document.getElementById('fleetRows').innerHTML = list.length ? list.map(r => `<tr><td><a href="${r.href}" class="rowlink"${r.kind !== 'machine' ? ` data-asset="${esc(r.id)}"` : ''}>${kindIcon(r.kind)}<b>${esc(r.name)}</b></a>${simTag(r)}</td>
<td>${esc(r.kind === 'machine' ? 'Machine' : KINDS[r.kind])}<span class="small muted">${esc([r.maker, r.model].filter(Boolean).join(' '))}</span></td>
<td>${r.status ? `<span class="stat ${STATUS_SIG[r.status]}">${sigIcon(STATUS_SIG[r.status])}${esc(r.status)}</span><span class="small muted">${esc(r.task || '')}</span>` : (r.note ? `<span class="small">${esc(r.note)}</span>` : '<span class="muted">n/a</span>')}</td>
<td>${esc(r.area || '')}</td><td class="n">${r.battery != null ? `${Math.round(r.battery)}%` : '<span class="muted">n/a</span>'}</td>
<td class="n">${r.utilisation != null ? `<span class="ubar" role="img" aria-label="${pc(r.utilisation)} utilisation"><i style="width:${Math.min(100, r.utilisation * 100).toFixed(0)}%"></i></span>` : ''}${pc(r.utilisation)}</td><td class="n">${r.done != null ? num(r.done) : ''}</td><td><span class="lvl ${r.level}">${H.mark(r.level)}${LEVEL[r.level]}</span>${worst(r) ? `<span class="small muted">${esc(worst(r))}</span>` : ''}</td></tr>`).join('')
      : `<tr><td colspan="8" class="empty">No robots match. <button type="button" class="linkbtn" id="fleetReset">Clear the search and filter</button></td></tr>`;
    const rb = document.getElementById('fleetReset'); if (rb) rb.onclick = () => { fleetView.q = ''; fleetView.kind = ''; fleetView.status = ''; document.getElementById('fleetQ').value = ''; document.getElementById('fleetStatus').value = ''; draw(); };
    document.getElementById('fleetCount').textContent = `${list.length} of ${rows.length}`;
  };
  const kinds = [...new Set(rows.map(r => r.kind))];
  const end = H.dataEnd() || fleetEnd(all.fleet), G = groupScore(end - 7 * DAY, end) || {}, robs = all.rows;
  const working = robs.filter(r => r.status === 'Working').length, nAct = rows.filter(r => r.level === 'act').length, nWatch = rows.filter(r => r.level === 'watch').length;
  const fLead = `${nwc(working)} of ${nw(robs.length)} ${pl(robs.length, 'robot is', 'robots are')} working${all.machines?.length ? `, beside ${nw(all.machines.length)} ${pl(all.machines.length, 'machine', 'machines')}` : ''}. ${nAct ? `${nwc(nAct)} ${pl(nAct, 'needs', 'need')} action now` : 'None needs action now'}${nWatch ? ` and ${nw(nWatch)} ${pl(nWatch, 'is', 'are')} worth watching` : ''}.`;
  H.page(`${H.pageHead({ title: 'Fleet', lead: fLead, sub: 'Every robot and machine on the site: what it is doing, where, and how it is.', actions: all.fleet ? '<a class="btn secondary" href="#/worklog">Work log</a>' : '' })}
<div class="kpis">${kpi({ word: false, id: 'flN', k: 'Robots', v: num(robs.length), sub: all.machines.length ? `and ${num(all.machines.length)} machines` : '', sig: 'none', how: 'Robot arms, humanoids and mobile robots on this site.' })}
${kpi({ word: false, id: 'flW', k: 'Working now', v: num(working), sub: `of ${num(robs.length)} robots`, sig: 'none', how: 'Robots running a program or a task at the last reading.' })}
${kpi({ word: false, id: 'flU', k: 'Utilisation, 7 days', v: pc(G.utilisation), sub: '', sig: 'none', how: esc(HEADLINE.utilisation.how) })}
${kpi({ word: false, id: 'flH', k: 'Needs attention', v: num(nAct + nWatch), sub: nAct ? `<span class="stat act">${sigIcon('act')}${nAct} act now</span>` : nWatch ? `<span class="stat watch">${sigIcon('watch')}${nWatch} to watch</span>` : `<span class="stat ok">${sigIcon('ok')}All at their normal</span>`, sig: 'none', how: 'Robots and machines with a finding to act on or watch.' })}</div>
<div class="ktabs" id="fleetTabs" role="group" aria-label="Show a kind of equipment"></div>
<div class="listbar"><label class="srch"><span class="vh">Search the fleet</span><input type="search" id="fleetQ" placeholder="Search by name, maker or area" value="${esc(fleetView.q)}"></label>
<label>Status <select id="fleetStatus"><option value="">All</option>${STATUSES.filter(st => rows.some(r => r.status === st)).map(st => `<option${st === fleetView.status ? ' selected' : ''}>${st}</option>`).join('')}</select></label>
<label>Sort <select id="fleetSort">${[['level', 'Needs attention first'], ['util', 'Busiest first'], ['name', 'Name']].map(([k, w]) => `<option value="${k}"${k === fleetView.sort ? ' selected' : ''}>${w}</option>`).join('')}</select></label><span class="small muted" id="fleetCount"></span></div>
<div class="tablewrap"><table class="ftable"><thead><tr><th>Robot</th><th>Kind</th><th>Status</th><th>Area</th><th class="n">Battery</th><th class="n">Utilisation</th><th class="n">Done, 7 days</th><th>Health</th></tr></thead><tbody id="fleetRows"></tbody></table></div>
${H.state.sim ? (() => { const log = (H.simLog?.() || []).slice().reverse();
  return `<section class="v-sec ctllog" aria-labelledby="ctlH"><h2 id="ctlH">Control log <span class="prov simulated">Simulated</span></h2>
<p class="small muted">Select a robot to stop or start it, give it a task, change its speed or ask for maintenance. Each change shows across the demo; nothing is sent to a machine.</p>
${log.length ? `<ol class="ctxlog">${log.slice(0, 12).map(x => `<li><span>${esc(describeAction(x))}</span><span class="small muted">${esc(new Date(x.at * 1000).toLocaleString('en-IE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span></li>`).join('')}</ol><p><button type="button" class="quiet" id="simReset">Reset the demo controls</button></p>` : '<p class="small muted">Nothing changed yet.</p>'}</section>`; })() : ''}`, 'fleet', 'wide');
  const sr = document.getElementById('simReset'); if (sr) sr.onclick = () => H.simReset();
  document.getElementById('fleetQ').oninput = e => { fleetView.q = e.target.value; draw(); };
  document.getElementById('fleetSort').onchange = e => { fleetView.sort = e.target.value; draw(); };
  document.getElementById('fleetStatus').onchange = e => { fleetView.status = e.target.value; draw(); };
  draw();
}
// A mobile robot's or humanoid's workspace (Machine, Day, Record; workspace.js). Arms have their own (app.js).
const FLEET_OLD = { health: 'machine', tasks: 'tasks' };
function profilePage(id, sub) {
  const all = allRows(), r = all.rows.find(x => x.id === id);
  if (!r) return H.page(`${H.pageHead({ back: ['#/fleet', 'Fleet'], title: 'Not found' })}<p>No robot called ${esc(id)} on this site.</p>`, 'fleet');
  if (r.kind === 'arm') { location.replace(r.href); return; }
  const base = `#/fleet/${encodeURIComponent(id)}`;
  if (FLEET_OLD[sub] && FLEET_OLD[sub] !== sub) { history.replaceState(null, '', `${base}/${FLEET_OLD[sub]}`); sub = FLEET_OLD[sub]; }
  const t = taskLog(all.fleet, { ...all.span, id }), mine = all.fleet.hours.filter(x => x.id === id), hs = mine.filter(x => x.from >= all.span.from);
  const days = []; for (let d = all.span.from; d < all.span.to; d += DAY) { const h = hs.filter(x => x.from >= d && x.from < d + DAY); days.push({ d, work: h.reduce((n, x) => n + x.work, 0), sched: h.reduce((n, x) => n + x.sched, 0), done: h.reduce((n, x) => n + x.done, 0), jc: Math.max(0, ...h.map(x => Math.max(...(x.jointC || [0])))) }); }
  const cost = costsOf([r]).per[0];
  const W = r._ws?.n === mine.length ? r._ws : { n: mine.length, parts: r.kind === 'humanoid' ? humanoidParts(mine) : amrParts(mine), slots: fleetSlots(mine), events: fleetEvents(mine, all.fleet.tasks.filter(x => x.id === id)) };
  const fails = Object.entries(hs.reduce((o, x) => { for (const [k2, n] of Object.entries(x.fails || {})) o[k2] = (o[k2] || 0) + n; return o; }, {})).sort((p, q) => q[1] - p[1]);
  const svc = r.findings.find(f => f.check === 'Service');
  const figs = `<div class="kpis">
${kpi({ word: false, id: 'pStatus', k: 'Now', v: esc(r.status), sub: r.task && r.task !== r.status ? esc(r.task) : '', sig: STATUS_SIG[r.status], how: r.area === 'Charging' ? 'At the charging docks.' : `In ${esc(r.area)}.` })}
${kpi({ id: 'pBat', k: 'Battery', v: r.battery != null ? `${Math.round(r.battery)}%` : 'n/a', sig: sigOf(r.battery / 100, 0.4, 0.2), how: 'Charges below 18%, to 95%.' })}
${kpi({ id: 'pUtil', k: 'Uptime, 7 days', v: pc(r.availability), sub: `OEE ${pc(r.oee)}`, sig: sigOf(r.availability, 0.7, 0.55), how: esc(HEADLINE.uptime.how) })}
${kpi({ id: 'pTasks', k: 'Tasks done', v: num(r.done), sub: `${num(r.failed)} failed`, sig: sigOf(r.success, 0.97, 0.9), how: `${pc(r.success)} done first time.` })}
</div>`;
  const lvlWord = { act: 'Needs a look', watch: 'Worth watching', ok: 'Running normally' };
  const top = r.findings.filter(f => f.level === r.level && f.level !== 'ok')[0];
  const m = { id, kind: r.kind, label: id, name: r.name, base, sim: !!H.state.sim || !!H.state.data?.demo, tz: H.state.site.timezone, dayStartOf,
    parts: W.parts, slots: W.slots, events: W.events, workWord: 'Working',
    drawNote: `A drawing of a ${r.kind === 'humanoid' ? 'humanoid' : 'mobile robot'} of this kind, not a picture of this one. Humanoid and mobile robot support is in development; this one is simulated.`,
    lead: `${lvlWord[r.level] || 'Learning its normal'}${top ? `: ${esc(top.detail.replace(/\.$/, ''))}` : ''}.`,
    machineHtml: () => `${figs}<h2 class="ws-h2">How it is</h2><ul class="alerts">${r.findings.map(f => `<li class="${f.level}"><span class="arow">${H.mark(f.level)}<span><b>${esc(f.check)}</b><span class="small muted">${esc(f.detail)}</span></span><span class="lvl ${f.level}">${LEVEL[f.level]}</span></span></li>`).join('')}</ul>`,
    dayHtml: () => `<h2 class="ws-h2">Each day</h2><div class="tablewrap"><table class="mini"><thead><tr><th>Day</th><th class="n">Working</th><th class="n">Tasks</th>${r.kind === 'humanoid' ? '<th class="n">Hottest joint</th>' : ''}</tr></thead><tbody>${days.filter(d => d.sched).map(d => `<tr><td>${esc(new Date(d.d * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'short', day: 'numeric', month: 'short' }))}</td><td class="n">${pc(d.work / d.sched)}</td><td class="n">${num(d.done)}</td>${r.kind === 'humanoid' ? `<td class="n">${Math.round(d.jc)} °C</td>` : ''}</tr>`).join('')}</tbody></table></div>
<h2 class="ws-h2">Over the weeks</h2>${profileHtml(id)}`,
    record: {
      maintenance: ['Maintenance', () => `<p>${esc(svc ? svc.detail : 'No service interval set.')}</p><p class="small muted">Planned upkeep: 30 minutes every Monday at the start of the early shift.</p>`],
      faults: ['Failed tasks', () => `${fails.length ? `<div class="tablewrap"><table class="mini"><thead><tr><th>Why it failed</th><th class="n">Times, 7 days</th></tr></thead><tbody>${fails.map(([w, n]) => `<tr><td>${esc(w)}</td><td class="n">${num(n)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No failed tasks in the last 7 days.</p>'}${taskTable(t.list.filter(x => !x.ok).slice(0, 12), false)}`],
      costs: ['Costs', () => `<dl class="ws-dl"><dt>Cost per task</dt><dd>${eur2(cost?.perTask)} <span class="small muted">estimate</span></dd><dt>To own and run</dt><dd>About ${eur2(cost?.perHour)} an hour</dd></dl>`],
      config: ['Configuration', () => `<dl class="ws-dl"><dt>Kind</dt><dd>${esc(KINDS[r.kind])}</dd><dt>Model</dt><dd>${esc([r.maker, r.model].filter(Boolean).join(' ') || 'n/a')}</dd><dt>Works in</dt><dd>${esc(r.home || r.area || 'n/a')}</dd><dt>Task</dt><dd>${esc(r.task || 'n/a')}</dd></dl>`],
      tasks: ['Tasks', () => `${taskTable(t.list.slice(0, 20), false)}<p class="small"><a href="#/worklog?robot=${encodeURIComponent(id)}">Every task</a></p>`] } };
  r._ws = W;
  const head = H.pageHead({ back: ['#/fleet', 'Fleet'], title: r.name, status: `<span class="lvl ${r.level}">${H.mark(r.level)}${LEVEL[r.level]}</span>${simTag(r)}`, sub: `${esc(KINDS[r.kind])}${r.maker || r.model ? `, ${esc([r.maker, r.model].filter(Boolean).join(' '))}` : ''}. Works in ${esc(r.home || r.area)}.` });
  const draw = () => { H.page(`${head}${workspaceHtml(m, sub).replace('<nav class="ws-views"', `<nav class="ws-views" data-id="${esc(id)}"`)}`, 'fleet', 'wide', document.querySelector(`.ws-views[data-id="${CSS.escape(id)}"]`) ? '.ws-views' : null);
    bindWorkspace(m, sub, draw); };
  draw();
}

// ---- Tasks ---------------------------------------------------------------------------------------------------------
const tm = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: H.state.site.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit' });
function taskTable(list, withRobot = true) {
  if (!list.length) return '<p class="small muted">No tasks in this period.</p>';
  return `<div class="tablewrap"><table class="ftable"><thead><tr><th>When</th>${withRobot ? '<th>Robot</th>' : ''}<th>Task</th><th class="n">Took</th><th>Result</th></tr></thead><tbody>${list.map(t => `<tr><td>${esc(tm(t.at))}</td>${withRobot ? `<td><a href="#/fleet/${encodeURIComponent(t.id)}">${esc(t.id)}</a></td>` : ''}<td>${esc(t.task)}</td><td class="n">${Math.round(t.sec)} s</td><td>${t.ok ? `<span class="stat ok">${sigIcon('ok')}Done</span>` : `<span class="stat act">${sigIcon('act')}${esc(t.reason)}</span>`}</td></tr>`).join('')}</tbody></table></div>`;
}
const taskView = { robot: '', result: 'fail', page: 1, q: '', pri: '', sort: 'start', dir: 1 };
const PRI_SIG = { High: 'act', Normal: 'none', Low: 'none' };
const clock = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: H.state.site.timezone, hour: '2-digit', minute: '2-digit' });
const dur = s => s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`;
// The live queue and the suggested plan for the mixed demo: what each working robot is doing now, and which robot
// Halberd would give each queued task. Simulated queue; nothing is sent to a robot.
function taskPlan(all, ctx) {
  const fleet = all.fleet, now = fleetEnd(fleet), t = taskLog(fleet, all.span), stats = taskStats(t.list);
  const def = Object.fromEntries(fleet.robots.map(R => [R.id, R]));
  const fr = all.rows.filter(r => r.kind === 'humanoid' || r.kind === 'amr');
  // In progress: each working robot's current task, part done. Simulated from its own average time.
  const running = fr.filter(r => r.status === 'Working').map((r, k) => {
    const avg = stats.robots[r.id]?.avg[def[r.id].task] ?? def[r.id].taskSec, done = ((now / 60 + k * 37) % avg) / avg;
    return { id: `T-${4000 + k * 7 + 3}`, type: def[r.id].task, area: def[r.id].to || def[r.id].area, priority: 'Normal', status: 'In progress', robot: r.id, start: now - done * avg, end: now + (1 - done) * avg, progress: done, reasons: ['Running now'] };
  });
  const busy = Object.fromEntries(running.map(x => [x.robot, x.end - now]));
  const behind = ctx.lines.filter(L => L.share != null && L.share < 0.95).map(L => L.id);
  const queue = demoQueue(fleet, { now, behind });
  const alloc = allocate(queue, fr.map(r => ({ id: r.id, kind: r.kind, status: r.status, level: r.level, battery: r.battery, area: r.area === 'Charging' ? def[r.id].area : r.area, runtimeH: def[r.id].runtimeH, busyS: busy[r.id] || 0 })), { stats, now });
  const queued = alloc.plan.map(p => ({ ...p.task, status: 'Queued', robot: p.robot, start: p.start, end: p.end, progress: 0, reasons: p.reasons, others: p.others }));
  return { now, t, stats, rows: [...running, ...queued], left: alloc.left, out: alloc.out, behind, fr };
}
// The execution timeline: the last hour of each robot's tasks as recorded, now, and the next hour as suggested.
function taskTimeline(P) {
  const W = 920, rowH = 26, L = 92, R = 10, T = 24, ids = P.fr.map(r => r.id), Hh = T + ids.length * rowH + 22;
  const a = P.now - 3600, b = P.now + 3600, x = v => L + (Math.max(a, Math.min(b, v)) - a) / (b - a) * (W - L - R);
  const past = P.t.list.filter(k => k.at + k.sec > a && k.at < P.now);
  const ticks = []; for (let v = Math.ceil(a / 900) * 900; v <= b; v += 900) ticks.push(v);
  const seg = (id, s, e, cls, label, href) => { const x0 = x(s), x1 = Math.max(x0 + 1.5, x(e)), y = T + ids.indexOf(id) * rowH + 5;
    return `<a href="${href}"><rect class="${cls}" x="${x0.toFixed(1)}" y="${y}" width="${(x1 - x0).toFixed(1)}" height="${rowH - 10}"><title>${esc(label)}</title></rect></a>`; };
  return `<div class="tline"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Tasks by robot, the last hour as recorded and the next hour as suggested">
${ticks.map(v => `<line class="g" x1="${x(v)}" x2="${x(v)}" y1="${T - 6}" y2="${Hh - 20}"/><text class="ax" x="${x(v)}" y="${Hh - 6}" text-anchor="middle">${clock(v)}</text>`).join('')}
${ids.map((id, k) => `<text class="rl" x="${L - 8}" y="${T + k * rowH + rowH / 2 + 4}" text-anchor="end">${esc(id)}</text>`).join('')}
${past.map(k => seg(k.id, k.at, k.at + k.sec, k.ok ? 'tl-done' : 'tl-fail', `${k.id}: ${k.task}, ${clock(k.at)}, ${dur(k.sec)}, ${k.ok ? 'done' : `failed: ${k.reason}`}`, `#/fleet/${encodeURIComponent(k.id)}`)).join('')}
${P.rows.filter(r => ids.includes(r.robot)).map(r => seg(r.robot, r.start, r.end, r.status === 'Queued' ? 'tl-plan' : 'tl-now', `${r.id}: ${r.type}, ${clock(r.start)} to ${clock(r.end)}, ${r.status === 'Queued' ? 'suggested' : 'in progress'}`, `#/worklog?task=${r.id}`)).join('')}
<line class="tl-nowline" x1="${x(P.now)}" x2="${x(P.now)}" y1="${T - 10}" y2="${Hh - 20}"/><text class="tl-nowt" x="${x(P.now) + 4}" y="${T - 12}">Now</text>
</svg></div>
<p class="pkey"><span><i class="k-done"></i>Done</span><span><i class="k-fail"></i>Failed</span><span><i class="k-now"></i>In progress</span><span><i class="k-plan"></i>Suggested</span></p>`;
}
function tasksPage() {
  if (noData('worklog', 'Work log')) return;
  const all = allRows();
  const sp = new URLSearchParams(location.hash.split('?')[1] || ''); if (sp.get('robot') != null) taskView.robot = sp.get('robot');
  if (!all.fleet) return H.page(`${H.pageHead({ title: 'Work log', sub: 'What each robot was asked to do, and how it went.' })}
<div class="cards c1"><div><h2>Arm cycles</h2><p>Your arms run programs rather than separate tasks. Each cycle is counted on <a href="#/production">Production</a>, and program stops are on <a href="#/why">Why the program stopped</a>.</p></div></div>
<div class="cards c1">${planned('Task allocation', 'Halberd suggests which robot takes each task for mobile robots and humanoids. Support for them is in development; open the mixed-fleet demo to see it.')}</div>`, 'worklog', 'wide');
  const cost = costsOf(all.rows), ctx = ctxOf(all, cost), P = taskPlan(all, ctx), t = P.t, PER = 25;
  const failMax = Math.max(1, ...t.reasons.map(([, n]) => n)), tried = t.done + t.failed;
  const focus = sp.get('task');
  const drawQueue = () => {
    const v = taskView, q = v.q.toLowerCase();
    const rows = P.rows.filter(r => (!v.pri || r.priority === v.pri) && (!q || `${r.id} ${r.type} ${r.robot} ${r.area}`.toLowerCase().includes(q)))
      .sort((x, y) => { const k = v.sort, a = x[k], b = y[k]; return (typeof a === 'number' ? a - b : String(a).localeCompare(String(b))) * v.dir; });
    const th = (k, label, n) => `<th${n ? ' class="n"' : ''} aria-sort="${v.sort === k ? (v.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="sortb" data-k="${k}">${label}${v.sort === k ? (v.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
    document.getElementById('queueBox').innerHTML = rows.length ? `<div class="tablewrap"><table class="ftable ctable qtable"><thead><tr>${th('id', 'Task')}${th('robot', 'Robot')}${th('priority', 'Priority')}${th('status', 'Status')}<th>Progress</th>${th('start', 'Starts', true)}${th('dur', 'Takes', true)}<th>Why this robot</th></tr></thead><tbody>
${rows.map(r => `<tr id="q-${r.id}"${r.id === focus ? ' class="focus"' : ''}><td><b>${esc(r.id)}</b><span class="small muted ctask2">${esc(r.type)}</span></td><td><a href="#/fleet/${encodeURIComponent(r.robot)}">${esc(r.robot)}</a>${r.status === 'Queued' ? '<span class="small muted ctask2">Suggested</span>' : ''}</td>
<td>${r.priority === 'High' ? `<span class="ptag2 act">${sigIcon('act')}High</span>` : `<span class="small">${r.priority}</span>`}</td><td><span class="stdot ${r.status === 'In progress' ? 's-work' : 's-queue'}">${esc(r.status)}</span></td>
<td><span class="obar" role="img" aria-label="${pc(r.progress)} done"><i style="width:${(r.progress * 100).toFixed(0)}%"></i></span>${pc(r.progress)}</td><td class="n">${r.status === 'In progress' ? `Since ${clock(r.start)}` : clock(r.start)}</td><td class="n">${dur(r.end - r.start)}</td>
<td class="small">${esc(r.reasons.join(', '))}${r.others?.length ? `<span class="muted">. Next best: ${r.others.map(o => `${esc(o.robot)} by ${clock(o.end)}`).join(', ')}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">No task matches.</p>';
    document.querySelectorAll('#queueBox .sortb').forEach(b => b.onclick = () => { const k = b.dataset.k; v.dir = v.sort === k ? -v.dir : 1; v.sort = k; drawQueue(); document.querySelector(`#queueBox .sortb[data-k="${k}"]`)?.focus(); });
  };
  P.rows.forEach(r => { r.dur = r.end - r.start; });
  const drawLog = () => {
    const v = taskView, list = t.list.filter(x => (!v.robot || x.id === v.robot) && (!v.result || (v.result === 'ok') === x.ok));
    const pages = Math.max(1, Math.ceil(list.length / PER)); v.page = Math.min(v.page, pages);
    document.getElementById('taskList').innerHTML = taskTable(list.slice((v.page - 1) * PER, v.page * PER)) +
      `<nav class="pager" aria-label="Pages"><button type="button" class="btn secondary" id="tPrev"${v.page <= 1 ? ' disabled' : ''}>Previous page</button><span class="small muted">Page ${v.page} of ${pages}, ${num(list.length)} tasks</span><button type="button" class="btn secondary" id="tNext"${v.page >= pages ? ' disabled' : ''}>Next page</button></nav>`;
    document.getElementById('tPrev').onclick = () => { v.page--; drawLog(); }; document.getElementById('tNext').onclick = () => { v.page++; drawLog(); };
  };
  const ids = [...new Set(t.list.map(x => x.id))].sort(), nQ = P.rows.filter(r => r.status === 'Queued').length, nR = P.rows.length - nQ;
  H.page(`${H.pageHead({ title: 'Work log', sub: `What each robot was asked to do: the queue now, the plan Halberd suggests for it, and every task of the last 7 days. Data to ${esc(tm(P.now))}.` })}
<div class="kpis">${kpi({ word: false, id: 'tQueue', k: 'Queued, next hour', v: num(nQ), sub: `${P.rows.filter(r => r.status === 'Queued' && r.priority === 'High').length} high priority`, sig: 'none', how: 'Tasks waiting for a robot, each with a suggested robot.' })}
${kpi({ word: false, id: 'tRun', k: 'In progress, now', v: num(nR), sub: `of ${P.fr.length} robots`, sig: 'none', how: 'Robots working on a task at the last reading.' })}
${kpi({ word: false, id: 'tDone', k: 'Done, 7 days', v: num(t.done), sig: 'ok', how: 'Tasks finished first time.' })}
${kpi({ id: 'tFail', k: 'Failed, 7 days', v: num(t.failed), sig: sigOf(1 - t.failed / Math.max(1, tried), 0.97, 0.9), sub: `${pc(t.failed / Math.max(1, tried))} of tasks`, how: 'Tasks that had to be given again.' })}
${kpi({ word: false, id: 'tAvg', k: 'Average task, 7 days', v: t.avgSec != null ? `${Math.round(t.avgSec)} s` : 'n/a', sig: 'ok', how: 'From start to finish, every kind of task.' })}</div>
<div class="cards c1"><div><h2>Task timeline</h2>${taskTimeline(P)}<p class="small muted cardfoot">The last hour of each robot's tasks as recorded, and the next hour as Halberd suggests it. Select a task to open its robot or its row below.</p></div></div>
<div class="cards c2"><div><h2>Why tasks failed, 7 days</h2>${t.reasons.length ? `<ul class="pareto2">${t.reasons.map(([k, n]) => `<li><span>${esc(k)}</span><span class="pbar"><i class="t-neutral" style="width:${(n / failMax * 100).toFixed(1)}%"></i></span><b>${num(n)}<span class="small muted"> ${pc(n / Math.max(1, t.failed))}</span></b></li>`).join('')}</ul>` : '<p class="small muted">No failed tasks.</p>'}</div>
<div><h2>Failing again and again</h2>${t.repeated.length ? `<ul class="alerts">${t.repeated.slice(0, 6).map(x => `<li class="act"><a href="#/fleet/${encodeURIComponent(x.id)}">${H.mark('act')}<span><b>${esc(x.id)}: ${esc(x.reason.toLowerCase())}</b><span class="small muted">${num(x.n)} times in 7 days</span></span></a></li>`).join('')}</ul>${t.repeated.length > 6 ? `<p class="small muted cardfoot">And ${t.repeated.length - 6} more. Filter the task log below by robot to see them.</p>` : ''}` : '<p class="small muted">No robot failed the same way three times.</p>'}</div></div>
<div class="cards c1"><div><h2>Queue and suggested plan</h2>
<p class="small muted">Halberd suggests a robot for each task: the one that would finish it first, counting when it is free, travel, a charge if its battery needs one, its own time for the task and how often it gets it right first time. It does not send tasks to robots; your fleet software does that.${P.behind.length ? ` ${esc(P.behind.join(' and '))} ${P.behind.length > 1 ? 'are' : 'is'} behind target, so deliveries there come first.` : ''}${P.out.length ? ` Left out: ${P.out.map(o => `${esc(o.id)} (${esc(o.why)})`).join(', ')}.` : ''}</p>
<div class="listbar"><label>Search <input id="qSearch" type="search" value="${esc(taskView.q)}" placeholder="Task, robot or area"></label><label>Priority <select id="qPri"><option value="">All</option>${['High', 'Normal', 'Low'].map(x => `<option${x === taskView.pri ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
<div id="queueBox"></div>${P.left.length ? `<p class="small muted">Not planned: ${P.left.map(x => `${esc(x.task.id)}, ${esc(x.why.toLowerCase())}`).join('; ')}</p>` : ''}</div></div>
<div class="cards c1"><div><h2>Task log, 7 days</h2>
<div class="listbar"><label>Robot <select id="tRobot"><option value="">All</option>${ids.map(i => `<option${i === taskView.robot ? ' selected' : ''}>${esc(i)}</option>`).join('')}</select></label>
<label>Result <select id="tRes"><option value="">All</option><option value="ok"${taskView.result === 'ok' ? ' selected' : ''}>Done</option><option value="fail"${taskView.result === 'fail' ? ' selected' : ''}>Failed</option></select></label></div>
<div id="taskList"></div></div></div>`, 'worklog', 'wide');
  document.getElementById('tRobot').onchange = e => { taskView.robot = e.target.value; taskView.page = 1; drawLog(); };
  document.getElementById('tRes').onchange = e => { taskView.result = e.target.value; taskView.page = 1; drawLog(); };
  document.getElementById('qSearch').oninput = e => { taskView.q = e.target.value; drawQueue(); };
  document.getElementById('qPri').onchange = e => { taskView.pri = e.target.value; drawQueue(); };
  drawQueue(); drawLog();
  if (focus) document.getElementById(`q-${focus}`)?.scrollIntoView({ block: 'center' });
}

// ---- Maintenance ---------------------------------------------------------------------------------------------------
// A robot's health out of 100, the same rule for every kind: 100, less 30 for each finding to act on and 12 for each to
// watch (mobile robots and humanoids also lose up to 10 for failed tasks, already in their own score).
const healthOf = r => r.level === 'learning' && r.health == null ? null : r.health ?? (r.findings ? Math.max(5, 100 - 30 * r.findings.filter(f => f.level === 'act').length - 12 * r.findings.filter(f => f.level === 'watch').length) : null);
// Failures and repairs for every asset over 28 days, robots and machines alike, from the unified model's events: the
// same failures, MTBF, MTTR and spend as each asset profile, with the site's total under them.
function reliabilityHtml(all) {
  const M = modelOf(), end = M.site.end, period = { from: end - 28 * DAY, to: end }, labour = +H.state.data.settings.labourEurPerHour || LABOUR_EUR_PER_HOUR;
  const rowOf = new Map(all.rows.map(r => [r.id, r]));
  const hrefOf = a => rowOf.get(a.id)?.href || (a.feed === 'machine' ? H.machineHref(a.id.slice(2)) : `#/fleet/${encodeURIComponent(a.id)}`);
  const list = M.assets.map(a => ({ a, f: factsOf(M, { asset: a.id }, period), sp: maintenanceSpend(M, { asset: a.id }, period, { labour }) }))
    .filter(x => x.f.runtime > 0 || x.f.failures || x.sp.events).sort((p, q) => q.f.failures - p.f.failures || q.sp.total - p.sp.total);
  const T = factsOf(M, { machines: true }, period), tsp = maintenanceSpend(M, {}, period, { labour });
  const mtbf = f => f.mtbf == null ? (f.mtbfAtLeast ? `at least ${fmtMetric('mtbf', f.mtbfAtLeast)}` : 'n/a') : fmtMetric('mtbf', f.mtbf);
  const cost = sp => sp.priced || sp.partsEur ? fmtMetric('maintenanceCost', sp.total) : sp.events ? 'not priced' : fmtMetric('maintenanceCost', 0);
  const tr = (name, f, sp, cls = '') => `<tr class="${cls}">${name}<td class="n" data-label="Running">${esc(fmtMetric('runtime', f.runtime))}</td><td class="n" data-label="Failures">${num(f.failures)}</td><td class="n" data-label="MTBF">${esc(mtbf(f))}</td><td class="n" data-label="MTTR">${esc(f.mttr == null ? 'n/a' : fmtMetric('mttr', f.mttr))}</td><td class="n" data-label="Fault time">${esc(fmtMetric('faultTime', f.faultTime))}</td><td class="n" data-label="Maintenance">${esc(fmtMetric('maintenanceTime', f.maintenanceTime))}</td><td class="n" data-label="Cost">${esc(cost(sp))}</td></tr>`;
  return `<div class="cards c1"><div><h2>Failures and repairs, 28 days</h2><div class="tablewrap"><table class="ftable stack-sm reltable"><thead><tr><th>Asset</th><th class="n">${defLink('runtime')}</th><th class="n">${defLink('failures')}</th><th class="n">${defLink('mtbf')}</th><th class="n">${defLink('mttr')}</th><th class="n">${defLink('faultTime')}</th><th class="n">${defLink('maintenanceTime')}</th><th class="n">${defLink('maintenanceCost')}</th></tr></thead><tbody>
${list.map(({ a, f, sp }) => tr(`<td data-label="Asset"><a href="${hrefOf(a)}">${kindIcon(a.feed === 'machine' ? 'machine' : a.kind)}${esc(rowOf.get(a.id)?.name || a.name)}</a>${a.source === 'simulated' && a.feed === 'fleet' ? ' <span class="simtag">Simulated</span>' : ''}</td>`, f, sp)).join('')}
</tbody><tfoot>${tr('<th scope="row" data-label="Asset">Site, every asset</th>', T, tsp, 'reltotal')}</tfoot></table></div>
<p class="small muted cardfoot">${basis('calculated')} From each asset's records: a failure is a stop, an emergency stop or an alarm; MTTR uses repairs with a known length (an arm's restart, a fault's or alarm's minutes). Maintenance cost is recorded labour hours at €${labour} an hour plus parts${tsp.events > tsp.priced ? `; ${num(tsp.events - tsp.priced)} events have no recorded hours and are counted but not priced` : ''}. The site row adds up every asset's records.</p></div></div>`;
}
function maintenancePage() {
  if (noData('maintenance', 'Maintenance')) return;
  const all = allRows(), rows = all.rows, sum = fleetSummary([...rows, ...all.machines]), end = H.dataEnd() || fleetEnd(all.fleet);
  const due = rows.filter(r => r.service).sort((a, b) => (a.service.overdue ? -1 : 0) - (b.service.overdue ? -1 : 0) || a.service.hours - b.service.hours);
  const health = rows.filter(r => r.findings?.length).map(r => ({ r, worst: r.findings.filter(f => f.level !== 'ok') }));
  const overdue = due.filter(r => r.service.overdue), soon = due.filter(r => !r.service.overdue && r.service.days != null && r.service.days <= 14);
  const acts = sum.alerts.filter(a => a.check !== 'Service'), nAct = acts.filter(a => a.level === 'act').length;
  // Upcoming service as a timeline: the next 30 days, overdue ones pinned left of Now.
  const tl = (() => { if (!due.length) return '<p class="small muted"><a href="#/settings">Add a service interval</a> to see when each robot is due.</p>';
    const W = 640, L = 140, R = 56, rowH = 26, T = 18, span = 30, list = due.slice(0, 12), Hh = T + list.length * rowH + 22, x = d => L + 24 + Math.min(span, Math.max(0, d)) / span * (W - L - R - 24);
    const ticks = [0, 7, 14, 21, 28].map(d => `<line class="g" x1="${x(d)}" x2="${x(d)}" y1="${T - 6}" y2="${Hh - 18}"/><text class="ax" x="${x(d)}" y="${Hh - 4}" text-anchor="middle">${d ? `${d} days` : 'Today'}</text>`).join('');
    const rowsSvg = list.map((r, k) => { const y = T + k * rowH + rowH / 2, d = r.service.overdue ? -1 : r.service.days, cls = r.service.overdue ? 'sv-over' : d != null && d <= 14 ? 'sv-soon' : 'sv-ok';
      const px = d == null ? null : d < 0 ? L + 8 : x(d);
      return `<a href="${r.href}"><text class="rl" x="${L - 8}" y="${y + 4}" text-anchor="end">${esc(r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name)}</text><line class="sv-track" x1="${L + 24}" x2="${W - R}" y1="${y}" y2="${y}"/>${px != null ? `<rect class="${cls}" x="${(px - 6).toFixed(1)}" y="${y - 6}" width="12" height="12" transform="rotate(45 ${px.toFixed(1)} ${y})"><title>${esc(`${r.name}: ${r.service.overdue ? 'overdue' : `due in about ${r.service.days} days`}, ${num(r.service.hours)} h of work left`)}</title></rect><text class="svt" x="${(px + 12).toFixed(1)}" y="${y + 4}">${r.service.overdue ? 'Overdue' : d > span ? `${d} days` : ''}</text>` : `<text class="svt" x="${L + 28}" y="${y + 4}">${num(r.service.hours)} h left</text>`}</a>`; }).join('');
    return `<div class="tline"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Service due over the next 30 days">${ticks}<line class="tl-nowline" x1="${L + 24}" x2="${L + 24}" y1="${T - 10}" y2="${Hh - 18}"/>${rowsSvg}</svg></div>
<p class="pkey"><span><i class="k-sv sv-over"></i>Overdue</span><span><i class="k-sv sv-soon"></i>Due within 14 days</span><span><i class="k-sv sv-ok"></i>Later</span></p>`; })();
  // Health ranking: lowest first, as horizontal bars out of 100.
  const ranked = rows.map(r => ({ r, h: healthOf(r) })).filter(x => x.h != null).sort((p, q) => p.h - q.h).slice(0, 10);
  const rank = ranked.length ? `<ul class="pareto2 hbars">${ranked.map(({ r, h }) => { const sg = h < 60 ? 'act' : h < 85 ? 'watch' : 'ok'; return `<li><a href="${r.href}" data-tip="${esc(r.name)}">${kindIcon(r.kind)}${esc(r.name)}</a><span class="pbar"><i class="t-${sg}" style="width:${h}%"></i></span><b><span class="stat ${sg}">${sigIcon(sg)}${h}</span></b></li>`; }).join('')}</ul>` : '<p class="small muted">No robots with enough data yet.</p>';
  // Sensor trends: the reading closest to its limit on each robot, day by day, with the limit drawn in.
  const sensors = [];
  for (const r of H.state.robots) { const a = H.analysis(r), j = (a?.trend?.joints || []).filter(x => x.points?.length > 2).sort((p, q) => (q.riseNow ?? q.points.at(-1).y) - (p.riseNow ?? p.points.at(-1).y))[0]; if (!j) continue;
    const v = j.points.map(pt => pt.y * 100), now = j.riseNow != null ? j.riseNow * 100 : v.at(-1);
    sensors.push({ name: H.nameOf(r), href: `#/robots/${encodeURIComponent(r.serial)}`, kind: 'arm', what: `${j.name} current, against its normal`, v, now, unit: '%', fmt: n => `${n >= 0 ? '+' : ''}${n.toFixed(0)}%`, watch: LIMITS.currentRise[0] * 100, act: LIMITS.currentRise[1] * 100, rising: j.status === 'wearing', sim: false }); }
  if (all.fleet) for (const R of all.fleet.robots.filter(x => x.kind === 'humanoid')) { const hs = all.fleet.hours.filter(x => x.id === R.id && x.jointC && x.from >= end - 14 * DAY);
    const byDay = {}; for (const x of hs) { const d = Math.floor(x.from / DAY); byDay[d] = Math.max(byDay[d] ?? 0, ...x.jointC); }
    const v = Object.keys(byDay).sort().map(d => byDay[d]); if (v.length < 3) continue;
    sensors.push({ name: R.id, href: `#/fleet/${encodeURIComponent(R.id)}`, kind: 'humanoid', what: 'Hottest joint each day', v, now: v.at(-1), unit: '°C', fmt: n => `${n.toFixed(0)} °C`, watch: JOINT_WATCH_C, act: JOINT_ACT_C, sim: true }); }
  sensors.sort((p, q) => q.now / q.act - p.now / p.act);
  const spk = sn => { const W = 160, Hh = 34, lo = Math.min(...sn.v, sn.watch * 0.6), hi = Math.max(...sn.v, sn.act) * 1.05, y = v => (Hh - 3 - (v - lo) / (hi - lo || 1) * (Hh - 6)).toFixed(1), x = k => (2 + k / Math.max(1, sn.v.length - 1) * (W - 4)).toFixed(1);
    return `<svg class="sspark" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(sn.what)}, from ${esc(sn.fmt(sn.v[0]))} to ${esc(sn.fmt(sn.now))}"><line class="slim" x1="0" x2="${W}" y1="${y(sn.act)}" y2="${y(sn.act)}"/><polyline points="${sn.v.map((v, k) => `${x(k)},${y(v)}`).join(' ')}"/></svg>`; };
  const sensorRows = sensors.slice(0, 10).map(sn => { const sg = sn.now >= sn.act ? 'act' : (sn.rising ?? sn.now >= sn.watch) ? 'watch' : 'ok';
    return `<tr class="${sg === 'ok' ? '' : `ab-${sg}`}"><td><a href="${sn.href}">${kindIcon(sn.kind)}<b>${esc(sn.name)}</b></a>${sn.sim ? ' <span class="simtag">Simulated</span>' : ''}</td><td>${esc(sn.what)}</td><td>${spk(sn)}</td><td class="n">${esc(sn.fmt(sn.now))}</td><td class="n muted">${esc(sn.fmt(sn.act))}</td><td><span class="stat ${sg}">${sigIcon(sg)}${sg === 'watch' && sn.rising ? 'Rising' : { ok: 'Normal', watch: 'Watch', act: 'Abnormal' }[sg]}</span></td></tr>`; }).join('');
  // Work orders Halberd suggests: one for each finding to act on or watch, and one for each service due.
  const wo = [...acts.map(a => ({ pri: a.level, what: a.check, r: a.row, detail: a.detail || '', by: a.level === 'act' ? 'Before the next shift' : 'This week', over: false })),
    ...due.filter(r => r.service.overdue || (r.service.days != null && r.service.days <= 14)).map(r => ({ pri: r.service.overdue ? 'act' : 'watch', what: 'Service', r, detail: `Every ${num(r.service.every)} h. ${r.service.overdue ? 'Past its interval.' : `${num(r.service.hours)} h of work left.`}`, by: r.service.overdue ? 'Overdue' : `In about ${r.service.days} days`, over: r.service.overdue }))]
    .sort((p, q) => (p.pri === 'act' ? 0 : 1) - (q.pri === 'act' ? 0 : 1));
  const PRI = { act: 'Act now', watch: 'Watch' };
  const mA = wo.filter(w => w.pri === 'act').length, mW = wo.length - mA;
  const mLead = mA ? `${nwc(mA)} ${pl(mA, 'job', 'jobs')} to do before the next shift${mW ? `, and ${nw(mW)} more this week` : ''}.` : mW ? `Nothing to fix before the next shift; ${nw(mW)} ${pl(mW, 'job', 'jobs')} this week.` : 'Nothing to fix and no service due in the next 14 days.';
  H.page(`${H.pageHead({ title: 'Maintenance', lead: mLead, sub: 'What needs fixing, what is wearing, and when each robot is due a service.', actions: '<a class="btn secondary" href="#/notes">Notes from the floor</a>' })}
<div class="kpis">${kpi({ word: false, edge: nAct ? 'act' : null, id: 'mAct', k: 'To act on now', v: num(nAct), sub: '', sig: 'none', how: 'Findings on robots and machines, from their own normal. All of them are in the work orders below.' })}
${kpi({ word: false, edge: acts.length - nAct ? 'watch' : null, id: 'mWatch', k: 'To watch', v: num(acts.length - nAct), sub: '', sig: 'none', how: 'Findings that are drifting from normal but do not need action before the next shift.' })}
${kpi({ word: false, edge: overdue.length ? 'act' : null, id: 'mOver', k: 'Services overdue', v: num(overdue.length), sub: overdue.length ? esc(overdue.map(r => r.name).slice(0, 2).join(', ')) : '', sig: 'none', how: 'Past the running hours set for their service.' })}
${kpi({ word: false, id: 'mSoon', k: 'Services due, 14 days', v: num(soon.length), sub: '', sig: 'none', how: 'Working days estimated from each robot\'s running hours last week.' })}</div>
<div class="cards c75"><div><h2>Upcoming service</h2>${tl}<p class="small muted cardfoot">Days estimated from each robot's running hours last week. Select a robot for its record.</p></div>
<div><h2>Health ranking</h2>${rank}<p class="small muted cardfoot">${rows.some(r => r.level === 'learning') ? `${num(rows.filter(r => r.level === 'learning').length)} still learning their normal, not ranked yet. ` : ''}Lowest first. Calculated out of 100: less 30 for each finding to act on, 12 for each to watch${all.fleet ? ', and up to 10 for failed tasks' : ''}.</p></div></div>
${sensors.length ? `<div class="cards c1"><div><h2>Sensor trends</h2><div class="tablewrap"><table class="ftable stable"><thead><tr><th>Robot</th><th>Reading</th><th>Trend</th><th class="n">Now</th><th class="n">Limit</th><th>Status</th></tr></thead><tbody>${sensorRows}</tbody></table></div><p class="small muted cardfoot">The reading nearest its limit on each robot. Arms: a joint's current while moving, against its own normal, by week; Rising means it is climbing steadily, a sign of wear, before it crosses a limit. Humanoids: the hottest joint each day, last 14 days. The line across each trend is the limit.</p></div></div>` : ''}
<div class="cards c1"><div><h2>Work orders</h2>${wo.length ? `<div class="tablewrap"><table class="ftable"><thead><tr><th>Priority</th><th>Work</th><th>Robot</th><th>Why</th><th>Do by</th></tr></thead><tbody>${wo.map(w => `<tr class="${w.over ? 'ab-act' : ''}"><td class="nw"><span class="stat ${w.pri}">${sigIcon(w.pri)}${PRI[w.pri]}</span></td><td><b>${esc(w.what)}</b></td><td><a class="rowlink" href="${w.r.href}">${kindIcon(w.r.kind)}${esc(w.r.name)}</a>${simTag(w.r)}</td><td class="small">${esc(w.detail)}</td><td>${esc(w.by)}</td></tr>`).join('')}</tbody></table></div><p class="small muted cardfoot">Suggested from Halberd's findings and service intervals. Send one to your maintenance system from the robot's alert, or set a <a href="#/settings">work order webhook</a>.</p>` : (learnNote(rows) ? `<p class="result">No work to suggest yet. ${learnNote(rows)}</p>` : '<p class="result">No work to do: every robot is at its normal and no service is due in the next 14 days.</p>')}</div></div>
${reliabilityHtml(all)}
<div class="cards c1"><div><h2>Every check, every robot</h2><div class="tablewrap"><table class="ftable"><thead><tr><th>Robot</th><th>Check</th><th>What Halberd sees</th><th>Status</th></tr></thead><tbody>${health.flatMap(({ r }) => r.findings.map((f, k) => `<tr><td>${k ? '' : `<a href="${r.href}">${esc(r.name)}</a>${simTag(r)}`}</td><td>${esc(f.check)}</td><td>${esc(f.detail || '')}</td><td><span class="lvl ${f.level}">${H.mark(f.level)}${LEVEL[f.level]}</span></td></tr>`)).join('')}</tbody></table></div></div></div>
<div class="cards c2">${planned('Predicted failure dates', 'Halberd will give a date range for when a worn part is likely to fail, once enough robots have been followed to the failure. Today it flags the drift.')}${planned('Parts ordering', 'Order the part from the alert. Not built yet: today the alert names the part.')}</div>`, 'maintenance', 'wide');
}

// The floor's three marks (doc 25): attention a gold ring, warning a triangle, critical a diamond, each with an ink edge.
const MK = { crit: '<path class="fv-mk crit" d="M0 -7l7 7-7 7-7-7z"/>', warn: '<path class="fv-mk warn" d="M0 -7l7 11.2h-14z"/>', attn: '<circle class="fv-mk attn" r="5"/>' };
const mkSvg = sev => `<svg class="nymk" viewBox="-10 -10 20 20" width="18" height="18" aria-hidden="true">${MK[sev]}</svg>`;

// ---- Intelligence --------------------------------------------------------------------------------------------------
// An insight as a card: the problem, what the data shows (each figure with its kind), the impact, and the next step.
const KIND_WORD = { priority: 'Output', maintenance: 'Maintenance', opportunity: 'Opportunity' };
const SEV_WORD = { crit: 'Act now', warn: 'Watch', attn: 'Worth a look' };
const icard = i => `<article class="icard ${i.kind}${i.sev ? ` sev-${i.sev}` : ''}"><p class="ikind">${i.sev ? `${mkSvg(i.sev)}<span>${KIND_WORD[i.kind]}, ${SEV_WORD[i.sev].toLowerCase()}</span>` : KIND_WORD[i.kind]}</p><h3>${esc(i.title)}</h3>
<p class="isec">What the data shows</p>${i.evidence?.length ? `<ul class="iev">${i.evidence.map(e => `<li><span>${e.href ? `<a href="${e.href}">${esc(e.label)}</a>` : esc(e.label)}</span><b>${esc(e.value)}</b>${basis(e.basis)}</li>`).join('')}</ul>` : `<p class="small">${esc(i.detail)}</p>`}
${i.impact ? `<p class="isec">Impact</p><p class="small">${esc(i.impact.text)} ${basis(i.impact.basis)}</p>` : ''}
<p class="isec">Next step</p><p class="small iact">${esc(i.action)}</p>${i.at || i.href ? `<p class="small ilinks">${i.at ? `<a class="ifloor" href="#/overview?sel=${encodeURIComponent(i.at)}">See it on the floor</a>` : ''}${i.href ? `<a href="${i.href}">Open the record</a>` : ''}</p>` : ''}</article>`;
const pcard = p => `<article class="icard predict"><p class="ikind">Prediction</p><h3>${esc(p.name)}: ${p.band} chance of a failure</h3>
<p class="isec">Probability and timeframe</p><p class="pbig">About ${Math.round(p.p * 100)}% <span class="small muted">in the next 3 months</span> ${basis('estimated')}</p>
<p class="isec">Evidence</p><p class="small">${p.drivers.length ? `Mostly from ${esc(p.drivers.join(' and '))}.` : 'No single driver stands out.'}</p>
<p class="isec">Next step</p><p class="small iact">${p.band === 'high' ? 'Plan an inspection of the parts named above this month.' : 'Keep an eye on it; check the wear tab when you next service it.'}</p><p class="small"><a href="${p.href}">Open the record</a></p></article>`;
function intelligencePage() {
  if (noData('intelligence', 'Intelligence')) return;
  const all = allRows(), cost = costsOf(all.rows), ctx = ctxOf(all, cost), list = insights(ctx), actx = askCtx(all, ctx), A = actx.anom;
  const DRV = { wear: 'joint wear', currentRise: 'rising current', stops: 'stops', heat: 'heat', age: 'age' };
  const preds = H.state.robots.map(r => ({ r, k: H.analysis(r)?.risk })).filter(x => x.k && x.k.band !== 'low').map(({ r, k }) => ({ name: H.nameOf(r), href: `#/robots/${encodeURIComponent(r.serial)}`, p: k.p, band: k.band, drivers: k.drivers.map(d => DRV[d] || d) })).sort((a, b) => b.p - a.p);
  // Questions are asked on the Agent page now; an old link such as #/intelligence?q=changed asks it there.
  const oldQ = location.hash.split('?')[1];
  if (oldQ && new URLSearchParams(oldQ).get('q')) { location.replace(`#/agent?${oldQ}`); return; }
  const actN = A.list.filter(a => a.level === 'act').length;
  const iLead = `${list.length ? `${nwc(list.length)} ${pl(list.length, 'finding', 'findings')} worth knowing this week` : 'Nothing stands out this week'}${A.list.length ? `, and ${nw(A.list.length)} ${pl(A.list.length, 'day', 'days')} when a robot left its usual range` : ''}.`;
  H.page(`${H.pageHead({ title: 'Intelligence', lead: iLead, sub: 'What the data says this week, why, and what to do: findings, anything unusual, what changed and the trends behind it. Worked out from your own figures by fixed rules and stated methods, with no AI service, so every answer can be checked.' })}
<div class="kpis">${['priority', 'maintenance', 'opportunity'].map(k => kpi({ word: false, id: `i${k}`, k: KIND_WORD[k], v: num(list.filter(i => i.kind === k).length), sub: '', sig: 'none', how: { priority: 'Lines short of target, and what held them up.', maintenance: 'Findings to act on about a robot\'s health.', opportunity: 'Robot time free for more work.' }[k] })).join('')}
${kpi({ word: false, id: 'iUnusual', k: 'Unusual', v: num(A.list.length), sub: actN ? `${actN} far from usual` : '', sig: 'none', how: 'Days when a robot\'s figures left their usual range, last 7 days.' })}
${kpi({ word: false, id: 'iPred', k: 'Predictions', v: num(preds.length), sub: basis('estimated'), sig: 'none', how: 'Robots with a raised chance of a failure in the next 3 months.' })}</div>
<div class="cards c1"><div><h2>Worth knowing</h2>${list.length ? `<div class="icards">${list.map(icard).join('')}</div>` : (learnNote(all.rows) ? `<p class="result">Nothing to report yet. ${learnNote(all.rows)}</p>` : '<p class="result">Nothing stands out this week: every line is at target and every robot at its normal.</p>')}</div></div>
${changedHtml(actx.changed)}
<div class="cards c1"><div><h2>Unusual in the last 7 days</h2>${anomTable(A)}
<p class="small muted cardfoot">${basis('calculated')} How: each robot's day against its previous ${BASE_DAYS} working days (at least ${MIN_DAYS}). Expected is their median; the usual spread is 1.4826 × the median absolute difference from it, never less than a small floor. A day ${WATCH_Z} or more spreads out on the bad side is Watch, ${ACT_Z} or more Act now. Days in a row count once, at their worst. Days with no planned time are left out.</p></div></div>
${preds.length ? `<div class="cards c1"><div><h2>Predictions</h2><div class="icards">${preds.map(pcard).join('')}</div><p class="small muted cardfoot">${basis('estimated')} A starting estimate from wear, current, stops, heat and age. It becomes a measured figure once Halberd has a year of real outcomes across many robots.</p></div></div>` : ''}
<p class="sechead" id="anHead" role="heading" aria-level="2">The numbers behind it</p>
<p class="small muted">Uptime, utilisation and OEE for the robots and period you pick. The same arithmetic as the Overview and the scorecard.</p>
${analysisFilters(all)}<div id="anBody"></div>`, 'intelligence', 'wide');
  analysisInit(all, ctx);
}

// ---- Safety --------------------------------------------------------------------------------------------------------
// Summary, then analysis, then records: what needs a look, when it happened, the trend, the checks Halberd can make,
// and every incident. Colour is kept for emergency stops; everything else is grey with a shape and a word.
const SAFE_KIND = { estop: 'Emergency stop', guard: 'Protective stop', zone: 'Zone entry' };
const safeView = { m: 'stops', all: false };
// Every stop and zone entry, from the unified model's safety events (engine/model.js): the same records the asset
// profile, the scorecard's safety count and MTBF use.
function safetyIncidents(all) {
  const M = modelOf(), byId = new Map(all.rows.map(r => [r.id, r])), feed = new Map(M.assets.map(a => [a.id, a.feed]));
  return M.events.filter(e => e.type === 'safety' && e.cat !== 'program').map(e => { const r = byId.get(e.asset); if (!r) return null;
    return { at: e.t, id: e.asset, name: r.name, href: r.href, kind: r.kind, type: e.cat, what: e.cat === 'zone' ? 'Zone entry: a person inside the safety field' : e.kind, sim: r.simulated, hour: feed.get(e.asset) === 'fleet' }; })
    .filter(Boolean).sort((x, y) => y.at - x.at);
}
const safeMark = (type, x, y, s = 5) => type === 'estop' ? `<rect class="sm-estop" x="${x - s}" y="${y - s}" width="${2 * s}" height="${2 * s}"/>`
  : type === 'guard' ? `<path class="sm-guard" d="M${x} ${y - s - 1}L${x + s + 1} ${y + s}H${x - s - 1}z"/>` : `<circle class="sm-zone" cx="${x}" cy="${y}" r="${s}"/>`;
function safetyPage() {
  if (noData('safety', 'Safety')) return;
  const all = allRows(), rows = all.rows, fleet = all.fleet;
  const end = Math.max(H.dataEnd() || 0, all.span?.to || 0), from = end - 7 * DAY;
  const inc = safetyIncidents(all), wk = inc.filter(e => e.at >= from && e.at < end), prev = inc.filter(e => e.at >= from - 7 * DAY && e.at < from);
  const cnt = (l, t) => l.filter(e => !t || e.type === t).length;
  const stopsN = cnt(wk, 'guard') + cnt(wk, 'estop'), stopsP = cnt(prev, 'guard') + cnt(prev, 'estop');
  const es = cnt(wk, 'estop'), zone = cnt(wk, 'zone');
  const slow = fleet ? fleet.hours.filter(h => h.from >= from && h.from < end).reduce((n, h) => n + (h.slow || 0), 0) : 0;
  const lastE = inc.find(e => e.type === 'estop'), since = lastE ? Math.floor((end - lastE.at) / DAY) : null;
  const cmp = (n, p) => p == null ? '' : n === p ? 'Same as the week before' : `${n > p ? 'Up' : 'Down'} from ${num(p)} the week before`;

  // Priority list: one line per robot and kind of incident, act first.
  const by = {};
  for (const e of wk) { const k = `${e.id}|${e.type}`; (by[k] ||= { ...e, n: 0, last: e.at }).n++; }
  const lvl = x => x.type === 'estop' ? 'act' : x.type === 'guard' ? (x.n >= 5 ? 'act' : x.n >= 3 ? 'watch' : null) : x.n >= 3 ? 'watch' : null;
  const pri = Object.values(by).map(x => ({ ...x, l: lvl(x) })).filter(x => x.l).sort((a, b) => (a.l === 'act' ? 0 : 1) - (b.l === 'act' ? 0 : 1) || b.n - a.n);
  const priText = x => x.type === 'estop' ? 'Find out who pressed it and why before the next shift.'
    : x.type === 'guard' ? 'In 7 days. Repeated stops usually mean a fixture, a path or a person too close; see what came before each.'
    : 'A person came inside the safety field. Check the walkway and the floor markings.';
  const priList = pri.length ? `<ul class="plist">${pri.map(x => `<li class="${x.l}"><a href="${x.href}"><span class="ptag2 ${x.l}">${H.mark(x.l)}${LEVEL[x.l]}</span><span class="pbody"><b>${esc(x.name)}${x.sim ? ' (simulated)' : ''}: ${esc(x.n === 1 ? SAFE_KIND[x.type].toLowerCase() : `${num(x.n)} ${SAFE_KIND[x.type].toLowerCase()}s`)}</b><span class="small muted">${esc(priText(x))}</span></span><span class="pwhen small muted">Last ${esc(tm(x.last))}</span></a></li>`).join('')}</ul>`
    : '<p>Nothing needs a look this week: no emergency stops, and no robot stopped or had a person in its field more than twice.</p>';

  // Timeline: 14 days, one row per robot with an incident.
  const t0 = end - 14 * DAY, tl = inc.filter(e => e.at >= t0 && e.at < end), ids = [...new Set(tl.map(e => e.id))];
  const LW = 190, W = 1000, RH = 28, TH = 22 + ids.length * RH + 24, X = t => LW + (t - t0) / (end - t0) * (W - LW - 10);
  const days = Array.from({ length: 15 }, (_, i) => t0 + i * DAY);
  const timeline = ids.length ? `<div class="tline"><svg class="stl" viewBox="0 0 ${W} ${TH}" role="img" aria-label="Safety incidents by robot over the last 14 days">
${days.map((d, i) => `<line class="g" x1="${X(d)}" x2="${X(d)}" y1="16" y2="${TH - 22}"/>${i % 2 === 0 && i < 14 ? `<text class="ax" x="${X(d) + 2}" y="${TH - 8}">${esc(new Date(d * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, day: 'numeric', month: 'short' }))}</text>` : ''}`).join('')}
<line class="rl" x1="${X(from)}" x2="${X(from)}" y1="10" y2="${TH - 22}"/><text class="ax" x="${X(from) + 3}" y="11">The last 7 days start here</text>
${ids.map((id, k) => { const y = 22 + k * RH + RH / 2, e0 = tl.find(e => e.id === id);
    return `<text class="sl" x="0" y="${y + 4}">${esc(e0.name.length > 26 ? e0.name.slice(0, 25) + '…' : e0.name)}</text><line class="g" x1="${LW}" x2="${W - 10}" y1="${y}" y2="${y}"/>${tl.filter(e => e.id === id).map(e => `<a href="${e.href}"><title>${esc(`${e.name}: ${e.what}, ${tm(e.at)}`)}</title>${safeMark(e.type, X(e.at + (e.hour ? 1800 : 0)), y)}</a>`).join('')}`; }).join('')}
</svg></div><p class="pkey small"><span><svg viewBox="-7 -7 14 14" aria-hidden="true">${safeMark('estop', 0, 0, 5)}</svg>Emergency stop</span><span><svg viewBox="-7 -7 14 14" aria-hidden="true">${safeMark('guard', 0, 0, 5)}</svg>Protective stop</span>${fleet ? `<span><svg viewBox="-7 -7 14 14" aria-hidden="true">${safeMark('zone', 0, 0, 5)}</svg>Zone entry</span>` : ''}</p>`
    : '<p class="small muted">No stops or zone entries in the last 14 days.</p>';

  // Compliance: only what Halberd can check from its own data and settings.
  const s = H.state.data.settings, rules = (s.rules || []).filter(r => r.on !== false);
  const untold = H.state.robots.reduce((n, r) => n + H.whyHours(r).filter(h => s.reasons?.[r.serial]?.[h.from] == null).length, 0);
  const overdue = rows.filter(r => r.service?.overdue).length;
  const repeat = pri.filter(x => x.type === 'guard' && x.l === 'act').length;
  const checks = [
    { ok: rules.some(r => /safety|stop/i.test(`${r.when?.check || ''} ${r.when?.type || ''}`)), text: 'A rule tells someone about safety stops', how: 'A chat message, work order or to-do when the Safety stops check goes off.', href: '#/rules', go: 'Add a rule' },
    { ok: untold === 0, text: 'Every stop in the last 7 days has a reason', how: untold ? `${num(untold)} stopped hours still have no reason given.` : 'Each stop has a cause recorded at the cell.', href: '#/why', go: 'Give reasons' },
    { ok: +s.service?.everyHours > 0, text: 'A service interval is set', how: 'Halberd then says when each robot is due, by hours switched on.', href: '#/settings', go: 'Set the interval' },
    { ok: +s.service?.everyHours > 0 && !overdue, text: 'No robot is overdue for service', how: !(+s.service?.everyHours > 0) ? 'Set the service interval first, then Halberd can check this.' : overdue ? `${num(overdue)} ${overdue === 1 ? 'robot is' : 'robots are'} past the interval.` : 'Every robot is inside its interval.', href: '#/maintenance', go: 'See maintenance' },
    { ok: !repeat, text: 'No robot stopped 5 times or more this week', how: repeat ? 'Repeated protective stops are in the list above.' : 'Stops are spread out, not repeating on one robot.', href: '#/why', go: 'See what came before' },
  ];
  const doneN = checks.filter(c => c.ok).length;
  const checklist = `<ul class="clist">${checks.map(c => `<li class="${c.ok ? 'cdone' : 'copen'}"><span class="stat ${c.ok ? 'ok' : 'watch'}">${sigIcon(c.ok ? 'ok' : 'watch')}${c.ok ? 'Done' : 'To do'}</span><div><p>${esc(c.text)}</p><p class="small muted">${esc(c.how)}${c.ok ? '' : ` <a href="${c.href}">${esc(c.go)}</a>`}</p></div></li>`).join('')}</ul>
<p class="small muted cardfoot">${doneN} of ${checks.length} done. These are the checks Halberd can make from its own data. Your risk assessment, guarding and training records stay with you.</p>`;

  const recs = safeView.all ? wk : wk.slice(0, 12);
  const sLead = `${repeat ? `${nwc(repeat)} ${pl(repeat, 'robot is', 'robots are')} stopping again and again this week.` : 'No robot is stopping again and again this week.'} ${nwc(doneN)} of ${nw(checks.length)} safety checks are done.`;
  H.page(`${H.pageHead({ title: 'Safety', lead: sLead, sub: 'Every stop, emergency stop and zone entry, what needs a look, and the checks behind it.' })}
<div class="kpis">${kpi({ word: false, id: 'sArm', k: 'Safety stops, 7 days', v: num(stopsN), sub: `<span class="delta">${esc(cmp(stopsN, prev.length ? stopsP : null) || 'No week before to compare')}</span>`, sig: 'none', how: 'Protective, safeguard and emergency stops, every robot.' })}
${kpi({ word: false, id: 'sEs', k: 'Emergency stops, 7 days', v: num(es), sig: 'none', edge: es ? 'act' : null, sub: '', how: 'Pressed or triggered. Every one is worth a conversation.' })}
${fleet ? kpi({ word: false, id: 'sZone', k: 'Zone entries, 7 days', v: num(zone), sig: 'none', sub: `${num(slow)} slowdowns as well`, how: 'A person came inside a mobile robot or humanoid\'s safety field. Slowdowns are the robot slowing for a person nearby, as it should.' }) : ''}
${kpi({ word: false, id: 'sSince', k: 'Since the last emergency stop', v: since == null ? 'None' : `${num(since)} ${since === 1 ? 'day' : 'days'}`, sig: 'none', sub: lastE ? esc(lastE.name) : 'in the data Halberd holds', how: 'Counted to the end of the data.' })}</div>
<div class="cards c75"><div><h2>Needs a look</h2>${priList}<p class="small muted cardfoot">Act now: any emergency stop, or 5 protective stops on one robot in 7 days. Watch: 3 or more stops or zone entries.</p></div>
<div><h2>Safety checks</h2>${checklist}</div></div>
<div class="cards c1"><div><h2>When it happened, 14 days</h2>${timeline}<p class="small muted cardfoot">The last 14 days; the line marks where the last 7 days, counted in the figures above, begin. Select a mark for the robot's record. Mobile robot and humanoid incidents are placed in the hour they were logged.</p></div></div>
<div class="cards c1"><div><h2>Trend</h2><div class="viewtabs" role="group" aria-label="Measure">${[['stops', 'Safety stops'], ['estop', 'Emergency stops'], ...(fleet ? [['zone', 'Zone entries']] : [])].map(([k, w]) => `<button type="button" class="vtab" data-sm="${k}" aria-pressed="${safeView.m === k}">${w}</button>`).join('')}</div><div id="sTrend"></div></div></div>
<div class="cards c1"><div><h2>Every incident, last 7 days</h2>${wk.length ? `<div class="tablewrap"><table class="ftable"><thead><tr><th>When</th><th>Robot</th><th>What</th></tr></thead><tbody>${recs.map(e => `<tr><td class="nw">${esc(tm(e.at))}${e.hour ? ` to ${esc(new Date((e.at + 3600) * 1000).toLocaleTimeString('en-IE', { timeZone: H.state.site.timezone, hour: '2-digit', minute: '2-digit' }))}` : ''}</td><td><a class="sname" href="${e.href}">${kindIcon(e.kind)}${esc(e.name)}</a>${e.sim ? ' <span class="simtag">Simulated</span>' : ''}</td><td>${e.type === 'estop' ? `<span class="stat act">${sigIcon('act')}${esc(e.what)}</span>` : esc(e.what)}</td></tr>`).join('')}</tbody></table></div>${wk.length > 12 ? `<p><button type="button" class="btn ghost" id="sAll">${safeView.all ? 'Show the latest 12' : `Show all ${num(wk.length)}`}</button></p>` : ''}` : '<p class="small muted">No stops or zone entries in the last 7 days.</p>'}<p class="small muted cardfoot"><a href="#/why">Why the program stopped</a> shows what each arm was doing in the seconds before.</p></div></div>
<div class="cards c1"><div><h2>By robot, last 7 days</h2><div class="tablewrap"><table class="ftable"><thead><tr><th>Robot</th><th class="n">Protective stops</th><th class="n">Emergency stops</th>${fleet ? '<th class="n">Zone entries</th><th class="n">Slowdowns</th>' : ''}</tr></thead><tbody>${rows.map(r => { const mine = wk.filter(e => e.id === r.id), c = t => mine.filter(e => e.type === t).length, e = c('estop');
    return `<tr><td><a href="${r.href}">${kindIcon(r.kind)}${esc(r.name)}</a>${simTag(r)}</td><td class="n">${num(c('guard'))}</td><td class="n">${e ? `<span class="stat act">${sigIcon('act')}${num(e)}</span>` : '0'}</td>${fleet ? `<td class="n">${r.kind === 'arm' ? 'n/a' : num(c('zone'))}</td><td class="n">${r.kind === 'arm' ? 'n/a' : num(r.slow || 0)}</td>` : ''}</tr>`; }).join('')}</tbody></table></div></div></div>`, 'safety', 'wide');

  const trend = () => {
    const n = 28, d0 = end - n * DAY, vals = Array.from({ length: n }, (_, i) => { const a = d0 + i * DAY, b = a + DAY;
      return { a, v: inc.filter(e => e.at >= a && e.at < b && (safeView.m === 'stops' ? e.type !== 'zone' : e.type === safeView.m)).length }; });
    const max = Math.max(4, ...vals.map(x => x.v)), Wt = 1000, Ht = 190, L = 28, B = 22, bw = (Wt - L - 6) / n;
    const Y = v => 10 + (Ht - B - 10) * (1 - v / max), w1 = vals.slice(-7).reduce((s, x) => s + x.v, 0), w0 = vals.slice(-14, -7).reduce((s, x) => s + x.v, 0);
    document.getElementById('sTrend').innerHTML = `<div class="tline"><svg class="strend" viewBox="0 0 ${Wt} ${Ht}" role="img" aria-label="Incidents a day over the last 28 days">
${[0, Math.round(max / 2), max].map(v => `<line class="g" x1="${L}" x2="${Wt}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`).join('')}
${vals.map((x, i) => `<a href="#/safety"><title>${esc(`${new Date(x.a * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'short', day: 'numeric', month: 'short' })}: ${x.v}`)}</title><rect class="sbar${safeView.m === 'estop' && x.v ? ' hot' : ''}" x="${L + i * bw + 1}" y="${Y(x.v)}" width="${Math.max(1, bw - 2)}" height="${Y(0) - Y(x.v)}"/></a>${i % 7 === 0 ? `<text class="ax" x="${L + i * bw + 1}" y="${Ht - 6}">${esc(new Date(x.a * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, day: 'numeric', month: 'short' }))}</text>` : ''}`).join('')}
</svg></div><p class="small muted cardfoot">A day a bar, last 28 days. ${num(w1)} in the last 7 days against ${num(w0)} the 7 before.</p>`;
  };
  trend();
  document.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { safeView.m = b.dataset.sm; document.querySelectorAll('[data-sm]').forEach(x => x.setAttribute('aria-pressed', x === b)); trend(); });
  const sa = document.getElementById('sAll'); if (sa) sa.onclick = () => { safeView.all = !safeView.all; safetyPage(); };
}

// ---- Production ----------------------------------------------------------------------------------------------------
// An order's due date in seconds, from its progress or the date typed on Jobs; none when it has no date.
const dueOf = j => { const v = j.p.due ?? (j.job.due ? Date.parse(`${j.job.due}T23:59:59Z`) / 1000 : null); return Number.isFinite(v) ? v : null; };
// The open orders laid over the planned hours at the line rate: shared by Production and the Overview, so both say
// the same orders are late.
function orderPlan(end, rate, cfg) {
  const jobs = H.jobRows(), open = jobs.filter(j => j.p.status !== 'done' && j.p.status !== 'bad');
  const S = schedule(open.map(j => ({ id: j.job.id, name: j.job.name, left: Math.max(0, (j.p.qty || 0) - (j.p.made || 0)), due: dueOf(j), started: j.p.made > 0 })), { now: end, rate, cfg, first: H.state.sim?.order || [] });
  return { jobs, open, S };
}
// Finished parts per planned hour at the last robot on the line, the last 7 days.
function lineRate(end) {
  const { state } = H, out = state.robots.at(-1); if (!out) return { out: null, x: null, rate: null };
  const x = tally([out], { from: end - 7 * DAY, to: end, cfg: state.site, partsPerCycle: state.site.partsPerCycle || 1 });
  // The demo's simulated stops and speeds change the rate the plan uses: the line goes at its slowest arm.
  const f = rateFactor(state.robots.map(r => r.serial), state.sim);
  return { out, x, rate: x?.plannedHours ? x.parts / x.plannedHours * f : null, factor: f };
}
function productionPage() {
  if (noData('production', 'Production')) return;
  const all = allRows(), cost = costsOf(all.rows), ctx = ctxOf(all, cost), arms = all.rows.filter(r => r.kind === 'arm');
  const { state } = H, cfg = state.site, ppc = cfg.partsPerCycle || 1, end = H.dataEnd() || fleetEnd(all.fleet), from = end - 7 * DAY;
  const out = state.robots.at(-1), D = daily(all);
  // Finished parts are counted once, at the last robot on the line. Robot cycles are every arm's cycles: a part
  // passes several robots, so cycles are always more than finished parts.
  const x = out ? tally([out], { from, to: end, cfg, partsPerCycle: ppc }) : null, x0 = out ? tally([out], { from: from - 7 * DAY, to: from, cfg, partsPerCycle: ppc }) : null;
  const rate = x?.plannedHours ? x.parts / x.plannedHours : null;
  const cycles = arms.reduce((n, r) => n + (r.done || 0), 0), tasks = all.rows.filter(r => r.kind !== 'arm').reduce((n, r) => n + (r.done || 0), 0);
  const { jobs, open, S } = orderPlan(end, rate, cfg);
  const late = S.rows.filter(r => r.late), byId = Object.fromEntries(S.rows.map(r => [r.id, r]));
  const day = t => t == null ? 'n/a' : new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: cfg.timezone, weekday: 'short', day: 'numeric', month: 'short' });
  const dayT = t => t == null ? 'n/a' : new Date(t * 1000).toLocaleString('en-IE', { timeZone: cfg.timezone, weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  // Output by robot: horizontal bars, largest first. Arms in cycles, the rest in tasks.
  const outRows = all.rows.filter(r => r.done > 0).map(r => ({ r, v: r.done, unit: r.kind === 'arm' ? 'cycles' : 'tasks' })).sort((a, b) => b.v - a.v), oMax = Math.max(1, ...outRows.map(o => o.v));
  // The suggested schedule as a bar a order over the coming working days, with its due date marked.
  const gantt = (() => {
    const rs = S.rows.filter(r => r.start != null); if (!rs.length) return '<p class="small muted">No open orders to plan. Add orders on <a href="#/jobs">Jobs</a>.</p>';
    const a = Math.floor(end / DAY) * DAY, b = Math.max(a + 7 * DAY, ...rs.map(r => Math.max(r.end ?? 0, r.due ?? 0) + DAY / 2)), W = 920, L = 150, R = 12, T = 22, rowH = 30, Hh = T + rs.length * rowH + 24;
    const xx = v => L + (Math.min(b, Math.max(a, v)) - a) / (b - a) * (W - L - R), days = []; for (let v = a; v <= b; v += DAY) days.push(v);
    return `<div class="tline"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Suggested schedule: each open order from its suggested start to its finish, with its due date">
${days.map(v => `<line class="g" x1="${xx(v)}" x2="${xx(v)}" y1="${T - 6}" y2="${Hh - 20}"/><text class="ax" x="${xx(v) + 3}" y="${Hh - 6}">${esc(new Date(v * 1000).toLocaleDateString('en-IE', { timeZone: cfg.timezone, weekday: 'short', day: 'numeric' }))}</text>`).join('')}
${rs.map((r, k) => { const y = T + k * rowH; return `<a href="#/job/${encodeURIComponent(r.id)}"><text class="rl" x="${L - 8}" y="${y + rowH / 2 + 4}" text-anchor="end">${esc(r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name)}</text>
<rect class="${r.late ? 'sc-late' : 'sc-ok'}" x="${xx(r.start).toFixed(1)}" y="${y + 6}" width="${Math.max(2, xx(r.end ?? b) - xx(r.start)).toFixed(1)}" height="${rowH - 12}"><title>${esc(`${r.name}: ${dayT(r.start)} to ${r.end ? dayT(r.end) : 'beyond the plan'}${r.due ? `, due ${day(r.due)}` : ''}${r.late ? ', late' : ''}`)}</title></rect>
${r.due ? `<line class="sc-due" x1="${xx(r.due)}" x2="${xx(r.due)}" y1="${y + 2}" y2="${y + rowH - 2}"/>` : ''}</a>`; }).join('')}
<line class="tl-nowline" x1="${xx(end)}" x2="${xx(end)}" y1="${T - 10}" y2="${Hh - 20}"/><text class="tl-nowt" x="${xx(end) + 4}" y="${T - 10}">Now</text></svg></div>
<p class="pkey"><span><i class="k-ok"></i>Finishes by its due date</span><span><i class="k-late"></i>Finishes late</span><span><i class="k-due"></i>Due</span></p>`; })();
  const stat = j => { const r = byId[j.job.id]; if (j.p.status === 'done') return `<span class="stat ok">${sigIcon('ok')}${esc(j.p.note)}</span>`;
    if (!r) return `<span class="muted small">${esc(j.p.note || '')}</span>`;
    return r.late ? `<span class="stat act">${sigIcon('act')}${r.lateH != null ? `Late by ${r.lateH < 24 ? `${Math.round(r.lateH)} h` : `${(r.lateH / 24).toFixed(1)} days`}` : 'Beyond the plan'}</span>` : `<span class="stat ok">${sigIcon('ok')}On time</span>`; };
  const recs = D.days.slice().reverse().map(d => ({ d, g: groupScore(d.a, Math.min(d.b, end)) }));
  const pLead = S.rows.length ? `${nwc(S.rows.length)} open ${pl(S.rows.length, 'order', 'orders')}: ${late.length ? `${nw(late.length)} would finish late on this plan.` : 'every one finishes on time on this plan.'}` : 'No open orders. Add one on Jobs to plan it.';
  H.page(`${H.pageHead({ title: 'Production', lead: pLead, sub: `Finished parts against target, what each robot did, and a suggested schedule for the open orders. Data to ${esc(dayT(end))}.`, actions: '<a class="btn secondary" href="#/jobs">Jobs</a><a class="btn secondary" href="#/parts">Parts and quality</a>' })}
<div class="kpis">${kpi({ word: false, id: 'pFin', k: 'Finished parts, 7 days', v: x ? num(x.parts) : 'n/a', sub: x0?.parts ? `${x.parts >= x0.parts ? '+' : '−'}${Math.abs(Math.round((x.parts / x0.parts - 1) * 100))}% on the 7 days before` : '', sig: 'none', how: `Counted once, at ${esc(out ? H.nameOf(out) : 'the last robot')}, the last robot on the line.` })}
${kpi({ word: false, id: 'pCyc', k: 'Robot cycles, 7 days', v: num(cycles), sub: tasks ? `and ${num(tasks)} tasks` : '', sig: 'none', how: 'Every arm\'s cycles. A part passes several robots, so this is more than finished parts.' })}
${kpi({ word: false, id: 'pRate', k: 'Line rate, 7 days', v: rate != null ? `${num(rate)} parts/h` : 'n/a', sig: 'none', how: 'Finished parts per planned hour, with breaks and stops already in it. The schedule below uses it.' })}
${kpi({ word: false, id: 'pLate', k: 'Open orders', v: num(open.length), sub: late.length ? `<span class="stat act">${sigIcon('act')}${late.length} late on this plan</span>` : `<span class="stat ok">${sigIcon('ok')}All on time on this plan</span>`, sig: 'none', how: 'Orders not yet made, from Jobs.' })}</div>
<div class="cards c75"><div><h2>Finished parts against target</h2>${prodChart(D)}<p class="small muted cardfoot">${D.unit === 'parts' ? `Parts from ${esc(D.lineName)} each working day, against its normal day.` : `Units from the last robot on each line (${esc(D.lineName)}), each working day, against its target.`} Select a day for its figures.</p></div>
<div><h2>Output by robot, 7 days</h2><ul class="pareto2 hbars">${outRows.map(o => `<li><a href="${o.r.href}" data-tip="${esc(o.r.name)}">${kindIcon(o.r.kind)}${esc(o.r.name)}</a><span class="pbar"><i class="t-neutral" style="width:${(o.v / oMax * 100).toFixed(1)}%"></i></span><b>${num(o.v)}<span class="small muted"> ${o.unit}</span></b></li>`).join('')}</ul><p class="small muted cardfoot">Largest first. Arms count cycles, mobile robots and humanoids tasks.</p></div></div>
<div class="cards c1"><div><h2>Suggested schedule</h2>${gantt}
<p class="small muted cardfoot">Open orders laid over your planned shift hours at the line rate, earliest due date first, orders already started first. ${late.length && S.extraHours ? `<b>${late.length} order${late.length > 1 ? 's' : ''} would finish late.</b> About ${num(S.extraHours)} more planned hours at this rate would bring ${late.length > 1 ? 'them' : 'it'} in on time, for example an extra shift before the due date. ` : ''}A suggestion: Halberd does not change what the robots run.</p></div></div>
<div class="cards c1"><div><h2>Orders</h2>${jobs.length ? `<div class="tablewrap"><table class="ftable ctable"><thead><tr><th>Order</th><th class="n">Quantity</th><th>Made</th><th>Suggested start</th><th>Suggested finish</th><th>Due</th><th>On this plan</th>${H.state.sim ? '<th><span class="vh">Order</span></th>' : ''}</tr></thead><tbody>
${jobs.slice().sort((p, q) => (byId[p.job.id]?.start ?? Infinity) - (byId[q.job.id]?.start ?? Infinity)).map(j => { const r = byId[j.job.id];
  return `<tr><td><a href="#/job/${encodeURIComponent(j.job.id)}"><b>${esc(j.job.name)}</b></a><span class="small muted ctask2">${esc(j.job.customer || '')}</span></td><td class="n">${num(j.p.qty || 0)}</td>
<td><span class="obar ${j.p.status === 'behind' ? 'act' : ''}" role="img" aria-label="${pc(j.p.share)} made"><i style="width:${Math.min(100, (j.p.share || 0) * 100).toFixed(0)}%"></i></span>${num(j.p.made || 0)} <span class="small muted">${pc(j.p.share)}</span></td>
<td>${r ? esc(dayT(r.start)) : '<span class="muted">n/a</span>'}</td><td>${r?.end ? esc(dayT(r.end)) : j.p.status === 'done' ? esc(dayT(j.p.eta)) : '<span class="muted">n/a</span>'}</td><td>${esc(day(dueOf(j)))}</td><td>${stat(j)}</td>${H.state.sim ? `<td>${j.p.status !== 'done' && (H.state.sim.order || [])[0] !== j.job.id ? `<button type="button" class="quiet ofront" data-front="${esc(j.job.id)}">Move to the front</button>` : (H.state.sim.order || [])[0] === j.job.id ? '<span class="small muted">First</span>' : ''}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>${H.state.sim ? '<p class="small muted cardfoot"><span class="prov simulated">Simulated</span> In the demo, Move to the front puts an order first on the suggested plan. It changes the plan here, not what any robot runs.</p>' : ''}` : '<p class="small muted">No orders yet. <a href="#/jobs">Add your orders on Jobs</a> to see a suggested schedule.</p>'}</div></div>
<div class="cards c1"><div><h2>Production records</h2><div class="tablewrap"><table class="ftable ctable"><thead><tr><th>Day</th><th class="n">Finished</th><th class="n">${esc(D.targetName)}</th><th class="n">Against target</th><th class="n">${all.fleet ? 'Cycles and tasks' : 'Robot cycles'}</th><th class="n">Uptime</th></tr></thead><tbody>
${recs.map(({ d, g }) => { const sh = d.target ? d.out / d.target : null, sg = d.partial ? 'none' : sigOf(sh, 0.95, 0.85); return `<tr><td><a href="#/explore">${esc(day(d.a))}</a>${d.partial ? ' <span class="small muted">so far</span>' : ''}</td><td class="n">${num(d.out)} <span class="small muted">${D.unit}</span></td><td class="n">${d.target ? num(d.target) : 'n/a'}</td><td class="n">${sh != null ? (d.partial ? `<span class="muted">${pc(sh)}</span>` : `<span class="stat ${sg}">${sigIcon(sg)}${pc(sh)}</span>`) : 'n/a'}</td><td class="n">${num(d.done)}</td><td class="n">${pc(g?.uptime)}</td></tr>`; }).join('')}</tbody></table></div>
<p class="small muted cardfoot">Working days of the last two weeks, newest first. Today is counted so far, with no status until the day ends. Uptime as on the scorecard: running over planned hours, every robot.</p></div></div>`, 'production', 'wide');
  bindProdChart(D);
  document.querySelectorAll('[data-front]').forEach(b => b.onclick = () => { const id = b.dataset.front, name = jobs.find(j => j.job.id === id)?.job.name || id;
    const note = simDo({ type: 'prioritise', job: id }); H.say(`${name} moved to the front of the plan. ${note}`.trim()); });
}

// ---- Financials ----------------------------------------------------------------------------------------------------
// What kind of figure a number is: measured by the robot, calculated from measured figures, estimated from typical
// prices, or projected forward. Always a word, never colour alone.
const BASIS = { measured: 'Measured', calculated: 'Calculated', estimated: 'Estimated', projected: 'Projected' };
const basis = k => `<span class="basis b-${k}">${BASIS[k]}</span>`;
function financialsPage() {
  if (noData('financials', 'Financials')) return;
  const all = allRows(), c = costsOf(all.rows), T = c.table, hpy = 80 * 50;
  // Cost of the last 7 days split by where it goes, from the same typical prices the costs use.
  const parts = { own: 0, upkeep: 0, software: 0, power: c.energy };
  for (const x of c.per) { const t = T[x.row.kind], h = (x.row.sched || 0) / 60; parts.own += t.price / t.lifeYears / hpy * h; parts.upkeep += t.upkeepPerYear / hpy * h; parts.software += t.softwarePerYear / hpy * h; }
  const kwh = all.rows.reduce((n, r) => n + (r.wh || 0), 0) / 1000, runH = all.rows.reduce((n, r) => n + (r.work || 0), 0) / 60;
  const net = c.labourEur - c.cost;
  const breakdown = [['Owning: price over its life', parts.own, 'estimated'], ['Upkeep', parts.upkeep, 'estimated'], ['Software', parts.software, 'estimated'], ['Power', parts.power, 'calculated']].sort((p, q) => q[1] - p[1]);
  const bMax = Math.max(1, ...breakdown.map(x => x[1]));
  const brk = `<ul class="pareto2 hbars fbars">${breakdown.map(([w, v, k]) => `<li><span>${esc(w)} ${basis(k)}</span><span class="pbar"><i class="t-neutral" style="width:${(v / bMax * 100).toFixed(1)}%"></i></span><b>${H.eur(v)}</b></li>`).join('')}</ul>`;
  // Savings: the labour the robots did against what they cost, by kind, sorted.
  const byKind = Object.values(c.per.reduce((m, x) => { const k = x.row.kind, o = (m[k] ||= { k, cost: 0, saved: 0 }); o.cost += x.cost; o.saved += x.labourEur; return m; }, {})).sort((p, q) => q.saved - p.saved);
  const sMax = Math.max(1, ...byKind.flatMap(o => [o.cost, o.saved]));
  const sav = `<div class="cmpbars">${byKind.map(o => `<div class="cmprow"><p><b>${esc(KIND_PLURAL[o.k] || o.k)}</b></p><p class="cmpl"><span>Labour it did</span><span class="pbar"><i class="t-ok" style="width:${(o.saved / sMax * 100).toFixed(1)}%"></i></span><b>${H.eur(o.saved)}</b></p><p class="cmpl"><span>What it cost</span><span class="pbar"><i class="t-neutral" style="width:${(o.cost / sMax * 100).toFixed(1)}%"></i></span><b>${H.eur(o.cost)}</b></p></div>`).join('')}</div>`;
  // Waterfall: labour saved, less each cost, to the net saving for the week.
  const wf = (() => { const steps = [['Labour saved', c.labourEur, 'up'], ['Owning', -parts.own, 'down'], ['Upkeep', -parts.upkeep, 'down'], ['Software', -parts.software, 'down'], ['Power', -parts.power, 'down']];
    const W = 640, Hh = 240, L = 56, B = 30, T = 16, top = Math.max(c.labourEur, 1), lo = Math.min(0, net), y = v => T + (top - v) / (top - lo) * (Hh - T - B), bw = (W - L - 44) / (steps.length + 1) * 0.62, gap = (W - L - 44) / (steps.length + 1);
    let run = 0; const bars = steps.map(([w, v, d], k) => { const a = run, b2 = run + v; run = b2; const x = L + k * gap + (gap - bw) / 2;
      return `<g><rect class="wf-${d}" x="${x.toFixed(1)}" y="${y(Math.max(a, b2)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(y(a) - y(b2))).toFixed(1)}"><title>${esc(w)}: ${v >= 0 ? '' : '−'}${esc(H.eur(Math.abs(v)))}</title></rect><text class="wfv" x="${(x + bw / 2).toFixed(1)}" y="${(y(Math.max(a, b2)) - 4).toFixed(1)}" text-anchor="middle">${v >= 0 ? '' : '−'}${esc(H.eur(Math.abs(v)))}</text><text class="ax" x="${(x + bw / 2).toFixed(1)}" y="${Hh - 10}" text-anchor="middle">${esc(w)}</text>${k < steps.length ? `<line class="wfc" x1="${(x + bw).toFixed(1)}" x2="${(x + gap).toFixed(1)}" y1="${y(b2).toFixed(1)}" y2="${y(b2).toFixed(1)}"/>` : ''}</g>`; }).join('');
    const xn = L + steps.length * gap + (gap - bw) / 2;
    return `<svg class="wfall" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Labour saved ${esc(H.eur(c.labourEur))}, less owning, upkeep, software and power, leaves ${esc(H.eur(net))} for the week"><line class="g" x1="${L}" x2="${W - 10}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${(y(0) + 4).toFixed(1)}" text-anchor="end">€0</text>${bars}<rect class="${net >= 0 ? 'wf-net' : 'wf-down'}" x="${xn.toFixed(1)}" y="${y(Math.max(0, net)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(y(0) - y(net))).toFixed(1)}"/><text class="wfv b" x="${(xn + bw / 2).toFixed(1)}" y="${(y(Math.max(0, net)) - 4).toFixed(1)}" text-anchor="middle">${esc(H.eur(net))}</text><text class="ax" x="${(xn + bw / 2).toFixed(1)}" y="${Hh - 10}" text-anchor="middle">Net saving</text></svg>`; })();
  // Payback: what has been invested against the cash saved each year at this week's rate, projected forward.
  // One capital figure and one payback for the whole page: the asset economics (price plus installation, against the
  // cash each robot frees a year), so the top tiles, this chart and the asset table agree.
  const EO = econOpts(all), E = economics(econRows(all), EO), ET = E.table;
  const pay = (() => { const yr = E.cash, inv = E.capital; if (!(yr > 0) || !inv) return '<p class="small muted">No payback at this rate: the robots cost more to run than the labour they do.</p>';
    const years = Math.min(10, Math.max(3, Math.ceil((E.payback || 3) * 1.6))), W = 640, Hh = 220, L = 70, B = 28, T = 14, hi = Math.max(yr * years - inv, inv * 0.2), lo = -Math.max(inv, hi * 0.25);
    const x = t => L + t / years * (W - L - 16), y = v => T + (hi - v) / (hi - lo) * (Hh - T - B);
    const pts = Array.from({ length: years * 4 + 1 }, (_, k) => k / 4).map(t => `${x(t).toFixed(1)},${y(-inv + yr * t).toFixed(1)}`).join(' ');
    const ticks = Array.from({ length: years + 1 }, (_, t) => `<text class="ax" x="${x(t).toFixed(1)}" y="${Hh - 8}" text-anchor="middle">${t ? `Year ${t}` : 'Now'}</text>`).join('');
    const pb = E.payback;
    return `<svg class="wfall" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Projected: ${esc(H.eur(inv))} invested is paid back in about ${pb.toFixed(1)} years at ${esc(H.eur(yr))} a year"><line class="g" x1="${L}" x2="${W - 16}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${(y(0) + 4).toFixed(1)}" text-anchor="end">€0</text><text class="ax" x="${L - 6}" y="${(y(-inv) + 4).toFixed(1)}" text-anchor="end">−${esc(H.eur(inv))}</text>${ticks}<polyline class="payl" points="${pts}"/>${pb <= years ? `<line class="payx" x1="${x(pb).toFixed(1)}" x2="${x(pb).toFixed(1)}" y1="${T}" y2="${(Hh - B).toFixed(1)}"/><text class="wfv b" x="${(x(pb) + 6).toFixed(1)}" y="${T + 12}">Paid back, year ${pb.toFixed(1)}</text>` : ''}</svg>`; })();
  const dd = dataDays(), short = dd < 7 ? ` <span class="small muted">from ${dd < 1 ? `${Math.max(1, Math.round(dd * 24))} hours` : `${dd.toFixed(1)} days`} of data so far; it settles after a full week</span>` : '';
  const fiLead = `This week the robots did ${H.eur(c.labourEur)} of labour for ${H.eur(c.cost)} in running costs, an estimated ${net >= 0 ? `${H.eur(net)} saved` : `${H.eur(-net)} more than they saved`}.`;
  H.page(`${H.pageHead({ title: 'Financials', lead: fiLead, sub: 'What the robots cost to own and run, what they save, and when they pay for themselves. Each figure says whether it is measured, calculated, estimated or projected.', actions: '<a class="btn secondary" href="#/money">Labour saved and parts value</a>' })}
<p class="fsec">Measured, last 7 days</p>
<div class="kpis">${kpi({ word: false, id: 'fRun', k: 'Running hours', v: `${num(runH)} h`, sub: basis('measured'), sig: 'none', how: 'Hours the robots were working, from their own data.' })}
${kpi({ word: false, id: 'fKwh', k: 'Power used', v: `${num(kwh)} kWh`, sub: basis('measured'), sig: 'none', how: 'Energy the robots drew.' })}
${kpi({ word: false, id: 'fDone', k: 'Tasks and cycles', v: num(c.done), sub: basis('measured'), sig: 'none', how: 'Work completed, counted by the robots.' })}</div>
<p class="fsec">Estimated, last 7 days</p>
<div class="kpis">${kpi({ word: false, id: 'fCost', k: 'Cost, 7 days', v: H.eur(c.cost), sub: basis('estimated'), sig: 'none', how: 'Owning, upkeep and software from typical prices, and power at your tariff.' })}
${kpi({ word: false, id: 'fTask', k: 'Cost per task', v: eur2(c.perTask), sub: basis('estimated'), sig: 'none', how: 'Cost over tasks and cycles done.' })}
${kpi({ word: false, id: 'fSave', k: 'Labour saved, 7 days', v: H.eur(c.labourEur), sub: `${basis('estimated')} ${num(c.labourH)} h`, sig: 'none', how: `Running hours times the people each kind does the work of, at €${LABOUR_EUR_PER_HOUR} an hour.` })}
${kpi({ word: false, id: 'fNet', k: 'Net saving, 7 days', v: H.eur(net), sub: basis('estimated'), sig: 'none', how: 'Labour saved less the cost.' })}</div>
<p class="fsec">Projected</p>
<div class="kpis">${kpi({ word: false, id: 'fYear', k: 'Cash freed a year', v: E.per.length ? eurS(E.cash) : 'n/a', sub: `${basis('projected')}${short}`, sig: 'none', how: 'This week\'s labour value less upkeep, software, power and finance, for a year, if the robots keep running as they did. Before depreciation, so it is what pays back the capital.' })}
${kpi({ word: false, id: 'fPay', k: 'Payback', v: yrs(E.payback), sub: `${basis('projected')}${short}`, sig: 'none', how: `${H.eur(E.capital)} invested (price plus installation), paid back by the cash freed a year.` })}</div>
<div class="cards c2"><div><h2>Where the cost goes, 7 days</h2>${brk}<p class="small muted cardfoot">Largest first. Owning, upkeep and software from the typical prices below until you add your own; power from measured energy at your tariff.</p></div>
<div><h2>Labour saved against cost, 7 days</h2>${sav}<p class="small muted cardfoot">${basis('estimated')} By kind of robot, largest saving first.</p></div></div>
<div class="cards c2"><div><h2>From labour saved to net saving, 7 days</h2><div class="tline">${wf}</div><p class="small muted cardfoot">${basis('estimated')} Labour saved, less each cost, leaves the net saving.</p></div>
<div><h2>Payback</h2><div class="tline">${pay}</div><p class="small muted cardfoot">${basis('projected')} What was invested, paid back by the cash saved each year at this week's rate. It moves as the robots run more or less.</p></div></div>
<div class="cards c1"><div><h2>By robot</h2><div class="tablewrap"><table class="ftable"><thead><tr><th>Robot</th><th class="n">Cost, 7 days</th><th class="n">Power</th><th class="n">Per hour</th><th class="n">Per task</th><th class="n">Saved</th></tr></thead><tbody>${c.per.map(x => `<tr><td><a href="${x.row.href}">${kindIcon(x.row.kind)}${esc(x.row.name)}</a>${simTag(x.row)}</td><td class="n">${H.eur(x.cost)}</td><td class="n">${H.eur(x.energy)}</td><td class="n">${eur2(x.perHour)}</td><td class="n">${eur2(x.perTask)}</td><td class="n">${H.eur(x.saving)}</td></tr>`).join('')}</tbody></table></div></div></div>
${econHtml(all, E, EO)}
<div class="cards c1"><div><h2>Typical costs used</h2><div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>Kind</th><th class="n">Price</th><th class="n">Installation</th><th class="n">Life</th><th class="n">Value at the end</th><th class="n">Upkeep a year</th><th class="n">Software a year</th><th class="n">People it does the work of</th></tr></thead><tbody>${Object.entries(ET).map(([k, v]) => `<tr><td data-label="Kind">${esc(KINDS[k])}</td><td class="n" data-label="Price">${H.eur(v.price)}</td><td class="n" data-label="Installation">${pc(v.installPct)}</td><td class="n" data-label="Life">${v.lifeYears} years</td><td class="n" data-label="Value at the end">${pc(v.residualPct)}</td><td class="n" data-label="Upkeep a year">${H.eur(v.upkeepPerYear)}</td><td class="n" data-label="Software a year">${H.eur(v.softwarePerYear)}</td><td class="n" data-label="People">${v.people}</td></tr>`).join('')}</tbody></table></div><p class="small muted cardfoot">Typical figures for a new robot bought outright, not quotes. Labour at €${EO.labour} an hour, finance at ${(EO.financeRate * 100).toFixed(1)}%, ${EO.marginPerPart ? `a margin of ${eur2(EO.marginPerPart)} a part` : 'no margin per part set'}. ${Object.keys(ownCosts()).length ? 'Your own figures replace the typical ones where given.' : ''} <a href="#/settings" data-to="setCosts">Change them in Settings</a>.</p></div></div>
`, 'financials', 'wide');
  econInit(all, E, EO);
}

// ---- Asset economics and decisions ---------------------------------------------------------------------------------
const yrs = v => v == null ? 'n/a' : `${v.toFixed(1)} years`;
const eurS = v => v == null ? 'n/a' : `${v < 0 ? '−' : ''}${H.eur(Math.abs(v))}`;
function econHtml(all, E, EO) {
  if (!E.per.length) return '';
  const W = weakest(E), ins = askCtx(all, ctxOf(all, costsOf(all.rows))), inv = ask('invest', ins), lostA = ask('downtime', ins);
  const exec = [W[0] ? { k: 'estimate', t: `Weakest return: ${W[0].x.row.name}. ${W[0].text}`, href: W[0].x.row.href } : null,
    inv.enough ? { k: 'calculated', t: `Largest capacity opportunity: ${inv.blocks[0].text}`, href: inv.blocks[0].href } : null,
    { k: E.lostEur != null ? 'estimate' : 'calculated', t: `${lostA.blocks[0].text} ${lostA.blocks[1].text}` }].filter(Boolean);
  const scen = Object.entries(SCENARIOS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  return `<p class="sechead" id="econHead" role="heading" aria-level="2">Asset economics, a year</p>
<p class="small muted">Each robot's last 7 days scaled to a year: what it cost to put in, what it costs a year, the labour its work stands for, and its return. ${basis('estimated')} until you enter your own prices; the year ahead is ${basis('projected')}.${(() => { const dd = dataDays(); return dd < 7 ? ` <b>Only ${dd < 1 ? `${Math.max(1, Math.round(dd * 24))} hours` : `${dd.toFixed(1)} days`} of data so far, so these figures are low and settle after a full week.</b>` : ''; })()}</p>
<div class="cards c1"><div><h2>For managers</h2><ul class="ablocks">${exec.map(x => `<li>${atag(x.k)}<span>${x.href ? `<a href="${x.href}">${esc(x.t)}</a>` : esc(x.t)}</span></li>`).join('')}</ul></div></div>
<div class="kpis">${kpi({ word: false, id: 'eCap', k: 'Capital invested', v: H.eur(E.capital), sub: basis('estimated'), sig: 'none', how: 'Price plus installation, every robot.' })}
${kpi({ word: false, id: 'eRet', k: 'Annual return', v: eurS(E.ret), sub: basis('projected'), sig: 'none', how: 'Labour value less depreciation, finance, upkeep, software and power, for a year.' })}
${kpi({ word: false, id: 'eRoi', k: 'ROI a year', v: E.roi != null ? pc(E.roi) : 'n/a', sub: basis('projected'), sig: 'none', how: 'Annual return over the capital invested.' })}
${kpi({ word: false, id: 'ePay', k: 'Payback', v: yrs(E.payback), sub: basis('projected'), sig: 'none', how: 'Capital over the cash freed a year (labour value less running costs and finance). The same figure as at the top of the page.' })}
${kpi({ word: false, id: 'eUnit', k: 'Robot cost per unit', v: E.perUnit != null ? `€${E.perUnit.toFixed(3)}` : 'n/a', sub: basis('estimated'), sig: 'none', how: 'Annual cost over the cycles and tasks done a year. The robots\' share only.' })}</div>
<div class="cards c2"><div><h2>Weakest returns</h2>${W.length ? `<ul class="weaklist">${W.map(w => `<li><p class="wtop"><a href="${w.x.row.href}">${kindIcon(w.x.kind)}${esc(w.x.row.name)}</a><b class="wret">${eurS(w.x.ret)} a year</b></p><p class="small">${esc(w.text)}</p></li>`).join('')}</ul>` : '<p class="small muted">Ranking needs two robots or more.</p>'}<p class="small muted cardfoot">${basis('estimated')} Lowest annual return first. Each reason is a driver worse than the median for its kind: utilisation, cost per hour, failed tasks or time lost.</p></div>
<div><h2>Annual return by robot</h2>${barList([...E.per].sort((a, b) => b.ret - a.ret).map(x => ({ label: x.row.name, value: Math.round(x.ret), href: x.row.href })), { unit: '€', signed: true })}<p class="small muted cardfoot">${basis('projected')} Labour value less every cost, for a year at this week's pace. Below zero, a robot costs more than the work it does.</p></div></div>
<div class="cards c1"><div><h2>Every robot</h2><div class="tablewrap"><table class="ftable stack-sm econtable"><thead><tr><th>Robot</th><th class="n">Capital</th><th class="n">Cost a year</th><th class="n">Labour value a year</th><th class="n">Annual return</th><th class="n">ROI</th><th class="n">Payback</th><th class="n">Cost per unit</th><th class="n">Cost over its life</th></tr></thead><tbody>${E.per.map(x => `<tr><td data-label="Robot"><a href="${x.row.href}">${kindIcon(x.kind)}${esc(x.row.name)}</a>${simTag(x.row)}${x.bottleneck ? ' <span class="ptag2">Sets the pace</span>' : ''}</td><td class="n" data-label="Capital">${H.eur(x.capital)}</td><td class="n" data-label="Cost a year">${H.eur(x.cost)}</td><td class="n" data-label="Labour value a year">${H.eur(x.labour)}</td><td class="n" data-label="Annual return">${eurS(x.ret)}</td><td class="n" data-label="ROI">${x.roi != null ? pc(x.roi) : 'n/a'}</td><td class="n" data-label="Payback">${yrs(x.payback)}</td><td class="n" data-label="Cost per unit">${x.perUnit != null ? `€${x.perUnit.toFixed(3)}` : 'n/a'}</td><td class="n" data-label="Cost over its life">${H.eur(x.tco)}</td></td></tr>`).join('')}</tbody></table></div>
<p class="small muted cardfoot">Capital: price plus installation. Cost a year: depreciation to its value at the end of its life, finance on the average balance, upkeep, software and power. Cost over its life: capital less the value left, plus running costs and finance for its life.</p></div></div>
<div class="cards c1"><div><h2>Lost output, 7 days</h2>${(() => { const L = [...E.per].filter(x => x.lostUnits >= 1).sort((a, b) => b.lostUnits - a.lostUnits); return L.length ? `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>Robot</th><th class="n">Time lost</th><th class="n">Units</th><th class="n">Priced at</th><th>Why</th></tr></thead><tbody>${L.map(x => `<tr><td data-label="Robot"><a href="${x.row.href}">${kindIcon(x.kind)}${esc(x.row.name)}</a></td><td class="n" data-label="Time lost">${hrs(x.lostMin)}</td><td class="n" data-label="Units">${num(x.lostUnits)}</td><td class="n" data-label="Priced at">${x.lostEur != null ? H.eur(x.lostEur) : 'Not priced'}</td><td data-label="Why">${esc(x.lostNote)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">No time lost to faults or waiting.</p>'; })()}<p class="small muted cardfoot">${basis('calculated')} Units: minutes lost to faults and waiting, times the robot's units per running minute. Lost output isn't always lost money: it is priced only where the line missed its target and this robot sets its pace, at your margin per part, or at your own figure per stopped hour.</p></div></div>
<div class="cards c1"><div><h2 id="tryHead">Try a decision</h2><form id="scenForm" class="scenform"><label>Decision <select name="type">${scen}</select></label><label id="scenParamL"><span id="scenParamT">By how much (%)</span> <span id="scenParamF"></span></label><button class="btn" type="submit">Work it out</button></form>
<div id="scenOut" aria-live="polite"></div></div></div>`;
}
function econInit(all, E, EO) {
  const f = document.getElementById('scenForm'); if (!f) return;
  const rows = econRows(all), kinds = [...new Set(rows.map(r => r.kind))];
  const field = t => t === 'add' ? `<select name="p">${kinds.map(k => `<option value="${k}">${esc(KINDS[k])}</option>`).join('')}</select>`
    : t === 'replace' ? `<select name="p">${E.per.map(x => `<option value="${esc(x.row.id)}">${esc(x.row.name)}</option>`).join('')}</select>`
    : `<input name="p" type="number" min="1" max="${t === 'hours' ? 80 : 100}" step="1" value="${t === 'hours' ? 8 : 10}">`;
  const setField = () => { const t = f.type.value; document.getElementById('scenParamT').textContent = SCENARIOS[t].param; document.getElementById('scenParamF').innerHTML = field(t); };
  const run = () => {
    const t = f.type.value, p = ['add', 'replace'].includes(t) ? f.p.value : +f.p.value, R = scenario(rows, t, p, EO), out = document.getElementById('scenOut');
    if (!R?.ok) { out.innerHTML = '<p class="result">That decision can\'t be worked out from this site\'s data: there is no robot of that kind to take the typical figures from.</p>'; return; }
    const S = sensitivity(R.after.per.map(x => x.row), EO), b = R.before, a = R.after;
    const line = (k, label, fmt) => `<tr><td>${label}</td><td class="n">${fmt(b[k])}</td><td class="n">${fmt(a[k])}</td><td class="n">${b[k] != null && a[k] != null ? `${a[k] - b[k] > 0 ? '+' : a[k] - b[k] < 0 ? '−' : ''}${fmt(Math.abs(a[k] - b[k]))}` : 'n/a'}</td></tr>`;
    const money = v => v == null ? 'n/a' : H.eur(v), units = v => num(v), y1 = v => v == null ? 'n/a' : v.toFixed(1), p0 = v => v == null ? 'n/a' : pc(v);
    out.innerHTML = `<p class="small"><span class="basis b-projected">Projected, hypothetical</span> ${esc(R.label)}: ${R.invest ? `about ${H.eur(R.invest)} up front` : 'nothing to buy'}. Typical prices unless you entered your own.</p>
<div class="cards c2"><div><div class="tablewrap"><table class="ftable"><thead><tr><th>A year</th><th class="n">Now</th><th class="n">After</th><th class="n">Difference</th></tr></thead><tbody>${line('capital', 'Capital invested', money)}${line('cost', 'Cost a year', money)}${line('units', 'Units a year', units)}${line('ret', 'Annual return', money)}${line('roi', 'ROI', p0)}${line('payback', 'Payback, years', y1)}</tbody></table></div></div>
<div><p class="fsec">If an input is 20% off (ROI after the decision)</p><ul class="dbars sens">${S.rows.map(r => { const lo = (r.lo ?? 0) - (S.base.roi ?? 0), hi = (r.hi ?? 0) - (S.base.roi ?? 0), m = Math.max(1e-9, ...S.rows.flatMap(x => [Math.abs((x.lo ?? 0) - (S.base.roi ?? 0)), Math.abs((x.hi ?? 0) - (S.base.roi ?? 0))]));
      const neg = Math.min(lo, hi), pos = Math.max(lo, hi); return `<li><span>${esc(r.label)}</span><span class="dneg">${neg < 0 ? `<i style="width:${(-neg / m * 100).toFixed(1)}%"></i>` : ''}</span><span class="dpos">${pos > 0 ? `<i style="width:${(pos / m * 100).toFixed(1)}%"></i>` : ''}</span><b>${p0(r.lo)} to ${p0(r.hi)}</b></li>`; }).join('')}</ul>
<p class="small muted">Base ROI ${p0(S.base.roi)}. Each input moved 20% down and up on its own, largest swing first.</p></div></div>`;
  };
  f.type.onchange = setField; f.onsubmit = e => { e.preventDefault(); run(); };
  setField(); run();
}

// ---- Analytics -----------------------------------------------------------------------------------------------------
// OEE part by part for every robot, the time lost by cause, and utilisation day by day: the colour-coded charts.
function utilByDay(all, n = 7, rows = all.rows) {
  const tz = H.state.site.timezone, end = H.dataEnd() || fleetEnd(all.fleet), days = [];
  const dayStart = t => { const d = new Date(t * 1000), loc = new Date(d.toLocaleString('en-US', { timeZone: tz })); return t - (loc.getHours() * 3600 + loc.getMinutes() * 60 + loc.getSeconds()); };
  for (let k = n - 1; k >= 0; k--) { const a = dayStart(end - 1 - k * DAY); days.push([a, a + DAY]); }
  // Uptime each day, from the scorecard's arithmetic: running over planned hours. A day with no planned hours is off.
  const cfg = H.state.site, ppc = cfg.partsPerCycle || 1;
  const of = r => days.map(([a, b]) => {
    const x = r.kind === 'arm' ? tally([H.state.robots.find(R => R.serial === r.id)], { from: a, to: b, cfg, partsPerCycle: ppc })
      : fleetTally([{ hours: all.fleet.hours.filter(h => h.id === r.id) }], { from: a, to: b, cfg });
    return x.plannedHours ? headline(x).uptime : null; });
  return { days, rows: rows.map(r => ({ r, v: of(r) })) };
}
// One robot's uptime, OEE and its parts over [from, to), from the scorecard's arithmetic, as on every other page.
function robotScore(r, all, from, to) {
  const cfg = H.state.site;
  const x = r.kind === 'arm' ? tally([H.state.robots.find(R => R.serial === r.id)], { from, to, cfg, partsPerCycle: cfg.partsPerCycle || 1 })
    : fleetTally([{ hours: all.fleet.hours.filter(h => h.id === r.id) }], { from, to, cfg });
  if (!x.plannedHours) return null;
  const h = headline(x);
  return { availability: h.uptime, speed: h.performance, quality: h.quality, oee: h.oee };
}
// The analysis half of Intelligence: a filter row (kind of robot and period) over the trend, OEE ranked by robot, its
// parts, where the time went, downtime by cause and uptime by day. Rendered into #anBody so a filter keeps the scroll.
const KIND_TABS = [['all', 'All robots'], ['arm', 'Arms'], ['amr', 'Mobile robots'], ['humanoid', 'Humanoids']];
function analysisHtml(all, ctx) {
  const kinds = new Set(all.rows.map(r => r.kind)), k = kinds.has(anView.k) || anView.k === 'all' ? anView.k : (anView.k = 'all');
  const rows = all.rows.filter(r => k === 'all' || r.kind === k), n = anView.n;
  const end = H.dataEnd() || fleetEnd(all.fleet), from = end - n * DAY, tz = H.state.site.timezone;
  const sc = rows.map(r => ({ r, s: robotScore(r, all, from, end) }));
  const bar = (v, good, fair) => { const sg = sigOf(v, good, fair); return v == null ? '<td class="n muted">n/a</td>' : `<td class="n"><span class="obar ${sg}"><i style="width:${Math.min(100, v * 100).toFixed(1)}%"></i></span>${pc(v)}</td>`; };
  const lost = new Map(), add = (label, min, cls) => { if (!(min > 0)) return; const x = lost.get(label) || { label, min: 0, cls }; x.min += min; lost.set(label, x); };
  for (const r of rows.filter(r => r.kind !== 'arm')) { add('Waiting for work (humanoids and mobile robots)', r.idle, 't-idle'); add('Charging', r.charge, 't-charge'); add('Planned upkeep', r.maint, 't-maint'); add('Faults', r.fault, 't-fault'); }
  if (k === 'all' || k === 'arm') for (const x of ctx.stops) add(x.label, x.seconds / 60, /not running/i.test(x.label) ? 't-idle' : 't-fault');
  const L = [...lost.values()].sort((a, b) => b.min - a.min), max = Math.max(1, ...L.map(x => x.min)), tot = L.reduce((t, x) => t + x.min, 0);
  const u = utilByDay(all, n, rows);
  const cell = v => v == null ? '<td class="hm none">off</td>' : `<td class="hm" style="--v:${v.toFixed(3)}"><span>${Math.round(v * 100)}</span></td>`;
  const ranked = sc.filter(x => x.s?.oee != null).sort((a, b) => b.s.oee - a.s.oee);
  const rbars = ranked.length ? `<ul class="pareto2 hbars">${ranked.map(({ r, s: q }) => { const sg = sigOf(q.oee, 0.6, 0.45); return `<li><a href="${r.href}" data-tip="${esc(r.name)}">${kindIcon(r.kind)}${esc(r.name)}</a><span class="pbar"><i class="t-neutral" style="width:${Math.min(100, q.oee * 100).toFixed(1)}%"></i></span><b><span class="stat ${sg}">${sigIcon(sg)}${pc(q.oee)}</span></b></li>`; }).join('')}</ul>` : '<p class="small muted">No robots with planned hours in this period.</p>';
  const per = `last ${n} days`;
  return `<div class="cards c75"><div><h2>Trend</h2><div class="listbar"><div class="viewtabs" role="group" aria-label="Measure">${[['uptime', 'Uptime'], ['utilisation', 'Utilisation'], ['oee', 'OEE']].map(([m, w]) => `<button type="button" class="vtab" data-am="${m}" aria-pressed="${m === anView.m}">${w}</button>`).join('')}</div></div><div id="anTrend"></div></div>
<div><h2>OEE by robot, ranked</h2>${rbars}<p class="small muted cardfoot">Highest first, ${per}. Select a robot for its record.</p></div></div>
<div class="cards c1"><div><h2>OEE by robot</h2><div class="tablewrap"><table class="ftable otable"><thead><tr><th>Robot</th><th class="n">Availability</th><th class="n">Performance</th><th class="n">Quality</th><th class="n">OEE</th></tr></thead><tbody>${sc.map(({ r, s: q }) => `<tr><td><a href="${r.href}">${kindIcon(r.kind)}${esc(r.name)}</a>${simTag(r)}</td>${bar(q?.availability, 0.9, 0.8)}${bar(q?.speed, 0.85, 0.7)}${bar(q?.quality, 0.97, 0.9)}<td class="n">${q?.oee == null ? '<span class="muted">n/a</span>' : `<span class="stat ${sigOf(q.oee, 0.6, 0.45)}">${sigIcon(sigOf(q.oee, 0.6, 0.45))}${pc(q.oee)}</span>`}</td></tr>`).join('')}</tbody></table></div>
<p class="small muted cardfoot">${per[0].toUpperCase() + per.slice(1)}, the same arithmetic as the scorecard for every kind of robot. ${esc(HEADLINE.oee.how)}</p></div></div>
<div class="cards c1"><div><h2>Where the time went</h2>${timeBars(rows)}<p class="small muted cardfoot">Each robot's scheduled time in the last 7 days, whatever the period above. The figure on the right is the share spent working.</p></div></div>
<div class="cards c1"><div><h2>Downtime by cause</h2>${L.length ? `<ul class="pareto2">${L.map(x => `<li><span>${esc(x.label)}</span><span class="pbar"><i class="${x.cls}" style="width:${(x.min / max * 100).toFixed(1)}%"></i></span><b>${hrs(x.min)}<span class="small muted"> ${pc(x.min / tot)}</span></b></li>`).join('')}</ul>` : '<p class="small muted">No time lost.</p>'}<p class="small muted cardfoot">The last 7 days, whatever the period above. Arm causes come from the stops Halberd recorded and the reasons given at the cell. <a href="#/why">Why the program stopped</a></p></div></div>
<div class="cards c1"><div><h2>Uptime by day</h2><div class="tablewrap"><table class="ftable heatmap"><thead><tr><th>Robot</th>${u.days.map(([a]) => `<th class="n">${esc(new Date(a * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric' }))}</th>`).join('')}</tr></thead><tbody>${u.rows.map(({ r, v }) => `<tr><td><a href="${r.href}">${esc(r.name)}</a></td>${v.map(cell).join('')}</tr>`).join('')}</tbody></table></div>
<p class="small muted cardfoot">Running hours as a share of each day's planned hours (your shifts in Settings), in percent, the same uptime as the scorecard. Darker green is busier; off is a day with no shift planned.</p></div></div>`;
}
function analysisFilters(all) {
  const kinds = new Set(all.rows.map(r => r.kind));
  return `<div class="listbar anfilters"><div class="viewtabs" role="group" aria-label="Robots">${KIND_TABS.filter(([k]) => k === 'all' || kinds.has(k)).map(([k, w]) => `<button type="button" class="vtab" data-ak="${k}" aria-pressed="${k === anView.k}">${w}</button>`).join('')}</div><div class="viewtabs" role="group" aria-label="Period">${[7, 14, 28].map(n => `<button type="button" class="vtab" data-ap="${n}" aria-pressed="${n === anView.n}">${n} days</button>`).join('')}</div></div>`;
}
function analysisInit(all, ctx) {
  const tz = H.state.site.timezone, end = H.dataEnd() || fleetEnd(all.fleet);
  const GOOD = { uptime: 0.9, utilisation: null, oee: 0.6 };
  const trend = () => { const n = anView.n, m = anView.m, pts = [];
    for (let k = n - 1; k >= 0; k--) { const b = end - k * DAY, g = groupScore(b - DAY, b, anView.k); pts.push({ t: b - DAY, v: g?.[m] ?? null }); }
    const W = 720, Hh = 240, L = 44, R = 28, T = 14, B = 28, vs = pts.map(p => p.v).filter(v => v != null), hi = Math.min(1, Math.max(GOOD[m] ?? 0, ...vs) + 0.08), lo = Math.max(0, Math.min(GOOD[m] ?? 1, ...vs) - 0.08);
    const x = k => L + k / Math.max(1, n - 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo || 1) * (Hh - T - B);
    const grid = [lo, (lo + hi) / 2, hi].map(v => `<line class="g" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${Math.round(v * 100)}%</text>`).join('');
    const segs = []; let cur = []; pts.forEach((p, k) => { if (p.v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(`${x(k).toFixed(1)},${y(p.v).toFixed(1)}`); }); if (cur.length) segs.push(cur);
    const step = Math.ceil(n / 7), lab = pts.map((p, k) => k % step && k !== n - 1 ? '' : `<text class="ax" x="${x(k).toFixed(1)}" y="${Hh - 8}" text-anchor="middle">${esc(new Date(p.t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric' }))}</text>`).join('');
    const dots = pts.map((p, k) => p.v == null ? '' : `<a href="#/explore"><circle class="tdot" cx="${x(k).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4"><title>${esc(new Date(p.t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'short' }))}: ${pc(p.v)}</title></circle></a>`).join('');
    const good = GOOD[m] != null ? `<line class="tgood" x1="${L}" x2="${W - R}" y1="${y(GOOD[m]).toFixed(1)}" y2="${y(GOOD[m]).toFixed(1)}"/><text class="tgoodt" x="${W - R}" y="${(y(GOOD[m]) - 5).toFixed(1)}" text-anchor="end">Good from ${pc(GOOD[m])}</text>` : '';
    document.getElementById('anTrend').innerHTML = `<div class="tline"><svg class="trend" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc({ uptime: 'Uptime', utilisation: 'Utilisation', oee: 'OEE' }[m])} each day, last ${n} days">${grid}${good}${segs.map(sg => `<polyline points="${sg.join(' ')}"/>`).join('')}${dots}${lab}</svg></div>
<p class="small muted cardfoot">The robots picked above, each day; a gap is a day with no planned hours. ${esc(HEADLINE[m].how)} Select a day to explore it.</p>`; };
  const paint = () => { document.getElementById('anBody').innerHTML = analysisHtml(all, ctx); trend();
    document.querySelectorAll('[data-am]').forEach(b => b.onclick = () => { anView.m = b.dataset.am; document.querySelectorAll('[data-am]').forEach(x => x.setAttribute('aria-pressed', x === b)); trend(); }); };
  paint();
  for (const [attr, key, cast] of [['data-ak', 'k', String], ['data-ap', 'n', Number]])
    document.querySelectorAll(`[${attr}]`).forEach(b => b.onclick = () => { anView[key] = cast(b.getAttribute(attr)); document.querySelectorAll(`[${attr}]`).forEach(x => x.setAttribute('aria-pressed', x === b)); paint(); });
}
const anView = { m: 'uptime', n: 14, k: 'all' };

// ---- Map -----------------------------------------------------------------------------------------------------------
// The floor in blue isometric: each area a raised plate, each robot and machine a block where it is now, the mobile
// robots' routes on the floor. Colour by health or by what each one is doing; every block opens its record.
const mapView = { by: 'health', view: 'floor', sel: null, edit: false, draft: null };
// An area's type: set in the floor plan editor, or for older plans read from its name (engine/layout.js).
const AREA_KINDS = [['work', 'Work area'], ['charging', 'Charging'], ['restricted', 'Restricted']];
const STATUS_FILL = { Working: 'm-ok', Charging: 'm-blue', Idle: 'm-watch', Stopped: 'm-none', Fault: 'm-act', Offline: 'm-none' };
const HEALTH_FILL = { ok: 'm-ok', watch: 'm-watch', act: 'm-act', learning: 'm-none' };
function siteAreas(all) {
  const s = mapView.edit && mapView.draft ? mapView.draft : H.state.data.settings;
  const L = floorLayout({ areas: s.areas || [], place: s.place || {}, assets: [] });
  if (L.own) return { areas: s.areas, place: s.place || {}, own: true };
  const G = floorLayout({ assets: [...all.rows, ...all.machines] });
  const place = {}; for (const it of G.items) if (it.kind === 'arm' || it.kind === 'machine') place[it.id] = it.area;
  return { areas: G.areas, place };
}
// Where each robot and machine stands: in its area, spread on a small grid (engine/layout.js). Shared by the plan,
// the floor and the area table.
function mapItems(all) {
  const s = mapView.edit && mapView.draft ? mapView.draft : H.state.data.settings;
  const L = floorLayout({ areas: s.areas || [], place: s.place || {}, assets: [...all.rows, ...all.machines] });
  const items = L.items.map(it => ({ r: it.asset, at: it.area, x: it.x, y: it.y }));
  return { areas: L.areas, A: Object.fromEntries(L.areas.map(a => [a.id, a])), items, layout: L };
}
// What needs someone, ranked: the same list marks the floor and fills the panel.
function floorIssues(all) {
  const service = (all.fleet?.robots || []).filter(R => R.serviceLeft != null).map(R => ({ id: R.id, name: R.id, area: R.area, hoursLeft: R.serviceLeft }));
  return rankIssues([...all.rows, ...all.machines], { service, lines: H.state.data.settings.lines || [] });
}
// The floor's key: the marks by shape, and what each colour of solid is.
const KEY_SOLID = [['arm', 'Robot arm'], ['amr', 'Mobile robot'], ['humanoid', 'Humanoid'], ['machine', 'Machine']];
function floorKey(all) {
  const kinds = new Set([...all.rows, ...all.machines].map(r => r.kind));
  const mk = (sev, word) => `<span><svg class="fvkey" viewBox="-10 -10 20 20" width="16" height="16" aria-hidden="true">${({ crit: '<path class="fv-mk crit" d="M0 -7l7 7-7 7-7-7z"/>', warn: '<path class="fv-mk warn" d="M0 -7l7 11.2h-14z"/>', attn: '<circle class="fv-mk attn" r="5"/>' })[sev]}</svg>${word}</span>`;
  return `<p class="tkey mkey fkey">${mk('crit', 'Act now')}${mk('warn', 'Watch')}${mk('attn', 'Service due')}${KEY_SOLID.filter(([k]) => kinds.has(k)).map(([k, w]) => `<span><i class="fvs fvs-${k}"></i>${w}</span>`).join('')}</p>`;
}
function mapFloor(all) {
  const { layout } = mapItems(all);
  const names = Object.fromEntries([...all.rows, ...all.machines].map(r => [r.id, r.name]));
  return floorView(layout, { issues: floorIssues(all), sel: mapView.sel, names, label: 'Factory floor' });
}
// The floor as a 2D plan, metres to the right and down: work areas, the charging zone, a restricted zone round each
// arm (its reach), the mobile robots' routes, and every robot and machine as a marked shape. Selecting one opens the
// panel beside the plan.
const PLAN_FILL = { Working: 'p-ok', Charging: 'p-blue', Idle: 'p-watch', Stopped: 'p-none', Fault: 'p-act', Offline: 'p-none' }, PLAN_HEALTH = { ok: 'p-ok', watch: 'p-watch', act: 'p-act', learning: 'p-none' };
function mapPlan(all) {
  const { areas, A, items } = mapItems(all);
  const minX = Math.min(...areas.map(a => a.x)) - 2, minY = Math.min(...areas.map(a => a.y)) - 2, maxX = Math.max(...areas.map(a => a.x + a.w)) + 2, maxY = Math.max(...areas.map(a => a.y + a.h)) + 2;
  const K = Math.min(40, 1000 / (maxX - minX)), X = v => ((v - minX) * K).toFixed(1), Y = v => ((v - minY) * K).toFixed(1), W = (maxX - minX) * K, Hh = (maxY - minY) * K;
  const st = K >= 14 ? 1 : 5; let grid = ''; for (let x = Math.ceil(minX / st) * st; x <= maxX; x += st) grid += `<line class="${x % 5 ? 'g1' : 'g5'}" x1="${X(x)}" x2="${X(x)}" y1="0" y2="${Hh}"/>`; for (let y = Math.ceil(minY / st) * st; y <= maxY; y += st) grid += `<line class="${y % 5 ? 'g1' : 'g5'}" x1="0" x2="${W}" y1="${Y(y)}" y2="${Y(y)}"/>`;
  const zone = a => ({ charging: 'zcharge', restricted: 'zrestrict', work: 'zwork' })[areaKind(a)];
  const zones = areas.map(a => `<g class="pzone ${zone(a)}"><rect x="${X(a.x)}" y="${Y(a.y)}" width="${(a.w * K).toFixed(1)}" height="${(a.h * K).toFixed(1)}"/><text x="${(+X(a.x) + 8).toFixed(1)}" y="${(+Y(a.y) + 18).toFixed(1)}">${esc(a.id)}</text></g>`).join('');
  // A restricted zone round each arm: about its reach, drawn larger than life like the markers.
  const reach = items.filter(it => it.r.kind === 'arm' && it.x != null).map(it => `<circle class="preach" cx="${X(it.x)}" cy="${Y(it.y)}" r="${(2.2 * K).toFixed(1)}"><title>${esc(it.r.name)}: restricted while it runs</title></circle>`).join('');
  const centre = id => A[id] ? [A[id].x + A[id].w / 2, A[id].y + A[id].h / 2] : null;
  const routes = all.rows.filter(r => r.kind === 'amr').map(r => { const R = all.fleet?.robots.find(x => x.id === r.id), a = centre(R?.area), b = centre(R?.to); if (!a || !b || R.area === R.to) return '';
    return `<polyline class="proute${r.level === 'act' ? ' bad' : ''}" marker-end="url(#parrow)" points="${X(a[0])},${Y(a[1])} ${X(b[0])},${Y(a[1])} ${X(b[0])},${Y(b[1])}"><title>${esc(r.name)}: ${esc(R.task)}</title></polyline>`; }).join('');
  const fill = r => mapView.by === 'status' ? PLAN_FILL[r.status] || PLAN_HEALTH[r.level] : PLAN_HEALTH[r.level] || 'p-none';
  const mark = (r, x, y) => { const c = fill(r);
    if (r.kind === 'arm') return `<circle class="pm ${c}" cx="${x}" cy="${y}" r="13"/><line class="pmi" x1="${x}" y1="${y}" x2="${+x + 9}" y2="${+y - 7}"/>`;
    if (r.kind === 'humanoid') return `<rect class="pm ${c}" x="${+x - 10}" y="${+y - 10}" width="20" height="20" transform="rotate(45 ${x} ${y})"/>`;
    if (r.kind === 'amr') return `<rect class="pm ${c}" x="${+x - 15}" y="${+y - 9}" width="30" height="18"/><line class="pmi" x1="${+x + 6}" y1="${+y - 9}" x2="${+x + 6}" y2="${+y + 9}"/>`;
    return `<rect class="pm ${c}" x="${+x - 22}" y="${+y - 15}" width="44" height="30"/><rect class="pmi" x="${+x - 14}" y="${+y - 7}" width="16" height="10"/>`; };
  const assets = items.filter(it => it.x != null).map(({ r, x, y }) => { const px = X(x), py = Y(y), label = r.name.replace(/^[^:]*:\s*/, '');
    const say = `${r.name}, ${r.kind === 'machine' ? 'machine' : KINDS[r.kind]}${r.status ? `, ${r.status}` : ''}, ${LEVEL[r.level]}`;
    return `<g class="passet${mapView.sel === r.id ? ' sel' : ''}" data-id="${esc(r.id)}" tabindex="0" role="button" aria-label="${esc(say)}" aria-pressed="${mapView.sel === r.id}"><title>${esc(say)}</title>${mark(r, px, py)}${r.level === 'act' || r.level === 'watch' ? H.mark(r.level).replace('<svg ', `<svg x="${(+px + 10).toFixed(1)}" y="${(+py - 26).toFixed(1)}" width="16" height="16" `) : ''}<text class="plabel" x="${px}" y="${(+py + 30).toFixed(1)}" text-anchor="middle">${esc(label)}</text>${r.level === 'act' || r.level === 'watch' ? `<text class="pstat ${r.level}" x="${px}" y="${(+py + 44).toFixed(1)}" text-anchor="middle">${LEVEL[r.level]}</text>` : ''}</g>`; }).join('');
  return `<svg class="planmap" viewBox="-1 -1 ${(W + 2).toFixed(0)} ${(Hh + 2).toFixed(0)}" role="group" aria-label="Floor plan: ${items.length} robots and machines in ${areas.length} areas. Select one for its details.">
<defs><marker id="parrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="parrowh"/></marker><pattern id="phatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" class="phatchl"/></pattern></defs>
<rect class="pfloor" x="0" y="0" width="${W.toFixed(0)}" height="${Hh.toFixed(0)}"/><g class="pgrid">${grid}</g>${zones}${reach}${routes}${assets}
<g class="pscale" transform="translate(${(W - 5 * K - 14).toFixed(0)} ${(Hh - 14).toFixed(0)})"><line x1="0" x2="${5 * K}" y1="0" y2="0"/><line x1="0" x2="0" y1="-4" y2="4"/><line x1="${5 * K}" x2="${5 * K}" y1="-4" y2="4"/><text x="${(5 * K / 2).toFixed(0)}" y="-6" text-anchor="middle">5 m</text></g></svg>`;
}
// The panel for the selected robot or machine: what it is doing and how it is, with a link to its record.
function mapPanel(all, sel = mapView.sel) {
  const r = [...all.rows, ...all.machines].find(x => x.id === sel);
  if (!r) {
    const need = [...all.rows, ...all.machines].filter(x => x.level === 'act' || x.level === 'watch').sort((a, b) => (a.level === 'act' ? 0 : 1) - (b.level === 'act' ? 0 : 1));
    return `<h3>Needs attention</h3>${need.length ? `<ul class="pneed">${need.map(x => { const top = (x.findings || []).find(f => f.level === x.level);
      return `<li class="${x.level}"><button type="button" class="pick" data-pick="${esc(x.id)}"><span class="lvl ${x.level}">${H.mark(x.level)}${LEVEL[x.level]}</span><b>${esc(x.name)}</b>${top ? `<span class="small muted">${esc(top.check)}</span>` : ''}</button></li>`; }).join('')}</ul>` : learnNote(all.rows) ? `<p class="small">${learnNote(all.rows)}</p>` : `<p><span class="lvl ok">${H.mark('ok')}OK</span> Every robot and machine is at its normal.</p>`}
<p class="small muted cardfoot">Select one here or on the plan, or tab to it and press Enter, to see what it is doing and how it is.</p>`;
  }
  const f = (r.findings || []).filter(x => x.level === 'act' || x.level === 'watch');
  return `<h3>${kindIcon(r.kind)} ${esc(r.name)}</h3><p class="small muted">${esc(r.kind === 'machine' ? 'Machine' : KINDS[r.kind])}${r.maker ? `, ${esc([r.maker, r.model].filter(Boolean).join(' '))}` : ''}${simTag(r)}</p>
<dl class="pdl"><dt>Now</dt><dd>${r.status ? `<span class="stat ${STATUS_SIG[r.status]}">${sigIcon(STATUS_SIG[r.status])}${esc(r.status)}</span>` : '<span class="muted">n/a</span>'}${r.task ? `<span class="small muted">${esc(r.task)}</span>` : ''}</dd>
<dt>Area</dt><dd>${esc(r.area || r.home || 'n/a')}</dd>
${r.battery != null ? `<dt>Battery</dt><dd>${Math.round(r.battery)}%</dd>` : ''}
<dt>Utilisation, 7 days</dt><dd>${pc(r.utilisation)}</dd>
${r.done != null ? `<dt>${r.kind === 'arm' ? 'Cycles' : 'Tasks'}, 7 days</dt><dd>${num(r.done)}</dd>` : ''}
<dt>Health</dt><dd><span class="lvl ${r.level}">${H.mark(r.level)}${LEVEL[r.level]}</span></dd></dl>
${f.length ? `<ul class="pfind">${f.slice(0, 3).map(x => `<li class="${x.level}"><b>${esc(x.check)}</b><span class="small muted">${esc(x.detail || '')}</span></li>`).join('')}</ul>` : '<p class="small muted">No findings: at its normal.</p>'}
<p class="prow"><a class="btn secondary" href="${r.href}">Open its record</a>${H.state.sim && r.kind !== 'machine' ? ` <button type="button" class="secondary" data-asset="${esc(r.id)}">Controls</button>` : ''} <button type="button" class="secondary" data-pick="">Back to the list</button></p>`;
}
// Each area with what stands in it: robots, machines, their health, and the robots' utilisation over 7 days.
function areaRows(all) {
  const { areas, items } = { ...siteAreas(all), ...mapItems(all) };
  return areas.map(a => { const rs = items.filter(it => it.at === a.id).map(it => it.r), robs = rs.filter(r => r.kind !== 'machine'), t = robs.map(r => r.tally).filter(Boolean);
    return { a, rs, robots: robs.length, machines: rs.length - robs.length, util: t.length ? headline(addTallies(t)).utilisation : null,
      act: rs.filter(r => r.level === 'act'), watch: rs.filter(r => r.level === 'watch') }; });
}
function mapPage() {
  if (noData('map', 'Map')) return;
  const all = allRows();
  const qp = new URLSearchParams(location.hash.split('?')[1] || ''), qs = qp.get('sel'); if (qs) mapView.sel = qs;
  if (['floor', 'plan'].includes(qp.get('view'))) mapView.view = qp.get('view');
  const plan = mapView.view === 'plan' || mapView.edit, own = siteAreas(all).own;
  const key = mapView.by === 'status' ? [['m-ok', 'Working'], ['m-blue', 'Charging'], ['m-watch', 'Idle'], ['m-act', 'Fault'], ['m-none', 'Offline or not reporting']] : [['m-ok', 'OK'], ['m-watch', 'Watch'], ['m-act', 'Act now'], ['m-none', 'Learning']];
  const ar = areaRows(all), every = [...all.rows, ...all.machines], { act: nAct, watch: nWatch } = levelCounts(all);
  const ranked = ar.filter(x => x.robots).sort((p, q) => (q.util ?? -1) - (p.util ?? -1)), busy = ranked.find(x => x.util != null);
  const robs = all.rows.length;
  const summary = `<div class="kpis k4">${kpi({ word: false, id: 'mpN', k: 'On the floor', v: num(robs), sub: `robot${robs === 1 ? '' : 's'}${all.machines.length ? ` and ${num(all.machines.length)} machine${all.machines.length === 1 ? '' : 's'}` : ''}, in ${num(ar.filter(x => x.rs.length).length)} area${ar.filter(x => x.rs.length).length === 1 ? '' : 's'}`, sig: 'none', how: own ? 'Placed on your floor plan.' : 'Placed on a plan Halberd drew: one cell for each arm. Edit the floor plan to match your floor.' })}
${kpi({ word: false, id: 'mpAct', k: 'Act now', v: num(nAct), sub: nAct ? `<span class="stat act">${sigIcon('act')}In ${num(ar.filter(x => x.act.length).length)} area${ar.filter(x => x.act.length).length === 1 ? '' : 's'}</span>` : `<span class="stat ok">${sigIcon('ok')}None</span>`, sig: 'none', how: 'Robots and machines with a finding to act on now.' })}
${kpi({ word: false, id: 'mpWatch', k: 'Watch', v: num(nWatch), sub: nWatch ? `<span class="stat watch">${sigIcon('watch')}In ${num(ar.filter(x => x.watch.length).length)} area${ar.filter(x => x.watch.length).length === 1 ? '' : 's'}</span>` : `<span class="stat ok">${sigIcon('ok')}None</span>`, sig: 'none', how: 'Robots and machines with a finding to watch.' })}
${kpi({ word: false, id: 'mpBusy', k: 'Busiest area', v: busy ? esc(busy.a.id) : 'n/a', sub: busy ? `${pc(busy.util)} utilisation, 7 days` : '', sig: 'none', how: 'The area whose robots ran for the largest share of every hour, day and night.' })}</div>`;
  const tabs = `<div class="vgroup"><span class="vlab" id="vlView">View</span><div class="viewtabs" role="group" aria-labelledby="vlView">${[['floor', 'Floor'], ['plan', 'Plan']].map(([k, w]) => `<button type="button" class="vtab" data-view="${k}" aria-pressed="${k === (mapView.edit ? 'plan' : mapView.view)}"${mapView.edit ? ' disabled' : ''}>${w}</button>`).join('')}</div></div>
${plan ? `<div class="vgroup"><span class="vlab" id="vlBy">Colour by</span><div class="viewtabs" role="group" aria-labelledby="vlBy">${[['health', 'Health'], ['status', 'What it is doing']].map(([k, w]) => `<button type="button" class="vtab" data-by="${k}" aria-pressed="${k === mapView.by}">${w}</button>`).join('')}</div></div>` : ''}
`;
  const bars = ranked.length ? `<ul class="pareto2 hbars">${ranked.map(x => `<li><span>${esc(x.a.id)}</span>${x.util != null ? `<span class="pbar"><i class="t-neutral" style="width:${(x.util * 100).toFixed(1)}%"></i></span><b>${pc(x.util)}</b>` : '<span class="small muted">No hours yet</span><b></b>'}</li>`).join('')}</ul>` : '<p class="small muted">No robots with data in any area yet.</p>';
  const recs = `<div class="tablewrap"><table class="ftable stack-sm mareas"><thead><tr><th>Area</th><th>Type</th><th class="n">Robots</th><th class="n">Machines</th><th class="n">Utilisation, 7 days</th><th>Needs attention</th></tr></thead><tbody>${ar.map(x => `<tr><td data-label="Area">${esc(x.a.id)}</td><td data-label="Type">${esc(Object.fromEntries(AREA_KINDS)[areaKind(x.a)])}</td><td class="n" data-label="Robots">${x.robots}</td><td class="n" data-label="Machines">${x.machines}</td><td class="n" data-label="Utilisation, 7 days">${x.robots ? pc(x.util) : '<span class="muted">n/a</span>'}</td><td data-label="Needs attention">${[...x.act, ...x.watch].map(r => `<a href="${r.href}" class="lvl ${r.level}">${H.mark(r.level)}${esc(r.name)}</a>`).join(' ') || '<span class="muted">None</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  const mpLead = mapView.edit ? '' : `${nwc(robs)} ${pl(robs, 'robot', 'robots')}${all.machines.length ? ` and ${nw(all.machines.length)} ${pl(all.machines.length, 'machine', 'machines')}` : ''} across ${nw(ar.length)} ${pl(ar.length, 'area', 'areas')}.${busy ? ` ${esc(busy.a.id)} is the busiest, at ${pc(busy.util)} utilisation.` : ''}`;
  H.page(`${H.pageHead({ title: 'Map', lead: mpLead, sub: mapView.edit ? 'Draw your floor: the areas, and where each arm and machine stands. The plan updates as you type.' : plan ? 'Where every robot is and how it is, on the floor plan. Select one for its details.' : 'Where every robot is and how it is, on the floor. Select one for its details.', actions: tabs })}
${mapView.edit ? '' : summary}
<div class="planwrap${mapView.edit ? ' editing' : ''}${plan ? '' : ' floorwrap'}"><div class="mapwrap" id="mapPlan">${plan ? mapPlan(all) : mapFloor(all)}</div><aside class="mpanel" id="mapPanel" aria-live="polite">${mapView.edit ? mapEditor(all) : mapPanel(all)}</aside></div>
${plan ? `<p class="tkey mkey">${key.map(([c, w]) => `<span><i class="${c}"></i>${w}</span>`).join('')}${all.fleet ? '<span><i class="m-route"></i>Mobile robot route</span>' : ''}${plan ? `${all.rows.some(r => r.kind === 'arm') ? '<span><i class="k-reach"></i>Restricted: arm reach</span>' : ''}<span><i class="k-work"></i>Work area</span>${siteAreas(all).areas.some(a => areaKind(a) === 'charging') ? '<span><i class="k-charge"></i>Charging</span>' : ''}` : ''}</p>` : floorKey(all)}

${mapView.edit ? '' : `<div class="cards c21"><div><h2>Areas by utilisation</h2>${bars}<p class="small muted cardfoot">Robots only, busiest first: ${esc(HEADLINE.utilisation.how.charAt(0).toLowerCase() + HEADLINE.utilisation.how.slice(1))}</p></div>
<div><h2>The floor plan</h2><p>${own ? `Your plan: ${num(siteAreas(all).areas.length)} areas.` : 'Halberd drew this plan: one cell for each arm, in line order, and the machines beside them.'}</p><p class="small muted">Mobile robots and humanoids stand in the area their own software reports. Arms and machines stand where you put them.</p><p class="cardfoot"><button type="button" class="secondary" id="mapEdit2">Edit the floor plan</button></p></div></div>
<div class="cards c1"><div><h2>Every area</h2>${recs}</div></div>
<p class="small muted"><a href="#/line">Line simulation and 3D plan of the arm cells</a></p>`}`, 'map', 'wide');
  document.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { mapView.by = b.dataset.by; mapPage(); });
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { mapView.view = b.dataset.view; mapPage(); });
  for (const id of ['mapEdit2']) { const b = document.getElementById(id); if (b) b.onclick = () => { mapView.edit = true; mapView.draft = draftFrom(all); mapView.sel = null; mapPage(); }; }
  if (mapView.edit) return editorInit(all);
  bindPicks(all);
}
// Selecting on the plan or in the panel's list: one selection, shown in both.
function bindPicks(all) {
  const pick = id => { mapView.sel = id && mapView.sel !== id ? id : null;
    document.querySelectorAll('.passet').forEach(x => { const on = x.dataset.id === mapView.sel; x.classList.toggle('sel', on); x.setAttribute('aria-pressed', on); });
    document.getElementById('mapPanel').innerHTML = mapPanel(all); bindPanel(); };
  const bindPanel = () => document.querySelectorAll('#mapPanel [data-pick]').forEach(b => b.onclick = () => { pick(b.dataset.pick); document.querySelector(b.dataset.pick ? '#mapPanel h3' : '#mapPanel button')?.focus?.(); });
  document.querySelectorAll('.passet').forEach(g => { g.onclick = () => pick(g.dataset.id); g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(g.dataset.id); } }; });
  bindPanel();
}

// ---- The floor plan editor ------------------------------------------------------------------------------------------
// Areas in metres from the top-left corner of the floor, and the area each arm and machine stands in. Saved to the
// site's settings as areas and place; mobile robots and humanoids keep the area their own software reports.
function draftFrom(all) {
  const { areas, place } = siteAreas(all);
  return { areas: areas.map(a => ({ id: a.id, kind: areaKind(a), x: +a.x, y: +a.y, w: +a.w, h: +a.h })), place: { ...place } };
}
const placeable = all => [...all.rows.filter(r => r.kind === 'arm'), ...all.machines];
function mapEditor(all) {
  const d = mapView.draft, n = v => Number.isFinite(+v) ? +v : '';
  return `<h3>Edit the floor plan</h3>
<form id="planForm" novalidate>
<p class="fsec">Areas, in metres from the top-left corner</p>
<div class="tablewrap"><table class="ptable"><thead><tr><th>Name</th><th>Type</th><th>Left</th><th>Top</th><th>Width</th><th>Depth</th><th><span class="vh">Remove</span></th></tr></thead><tbody>
${d.areas.map((a, k) => `<tr><td><input name="id${k}" value="${esc(a.id)}" aria-label="Area ${k + 1} name" required></td><td><select name="kind${k}" aria-label="Area ${k + 1} type">${AREA_KINDS.map(([v, w]) => `<option value="${v}"${v === a.kind ? ' selected' : ''}>${w}</option>`).join('')}</select></td>
${['x', 'y', 'w', 'h'].map(f => `<td><input name="${f}${k}" type="number" step="0.5" min="${f === 'w' || f === 'h' ? 1 : 0}" value="${n(a[f])}" aria-label="Area ${k + 1} ${({ x: 'left', y: 'top', w: 'width', h: 'depth' })[f]}, metres"></td>`).join('')}
<td><button type="button" class="secondary small" data-rm="${k}" aria-label="Remove ${esc(a.id)}">Remove</button></td></tr>`).join('')}
</tbody></table></div>
<p><button type="button" class="secondary small" id="planAdd">Add an area</button></p>
${placeable(all).length ? `<p class="fsec">Where each arm and machine stands</p><div class="formgrid">${placeable(all).map(r => { const key = r.id.replace(/^m:/, ''), at = d.place[key] ?? d.place[r.id];
  return `<label>${esc(r.name)} <select name="at:${esc(key)}">${d.areas.map(a => `<option${a.id === at ? ' selected' : ''}>${esc(a.id)}</option>`).join('')}</select></label>`; }).join('')}</div>` : ''}
<p class="small muted">Mobile robots and humanoids stand in the area their own software reports, so name those areas the same way.</p>
<p id="planErr" class="small err" role="alert" hidden></p>
<div class="row inputs"><button type="submit">Save the floor plan</button> <button type="button" class="secondary" id="planCancel">Cancel</button>${H.state.data.settings.areas?.length ? ' <button type="button" class="secondary" id="planReset">Go back to Halberd\'s plan</button>' : ''}</div>
${H.state.data.demo ? '<p class="small muted">In the demo, a saved plan lasts until you reload the page.</p>' : ''}
</form>`;
}
// Reads the form into the draft; returns a message if something stops it being saved.
function readDraft(all) {
  const f = new FormData(document.getElementById('planForm')), d = mapView.draft;
  d.areas = d.areas.map((a, k) => ({ id: String(f.get(`id${k}`) ?? a.id).trim(), kind: f.get(`kind${k}`) || a.kind, x: +f.get(`x${k}`), y: +f.get(`y${k}`), w: +f.get(`w${k}`), h: +f.get(`h${k}`) }));
  for (const r of placeable(all)) { const key = r.id.replace(/^m:/, ''), v = f.get(`at:${key}`); if (v != null) d.place[key] = v; }
  const names = d.areas.map(a => a.id);
  if (!d.areas.length) return 'Add at least one area.';
  if (names.some(x => !x)) return 'Give every area a name.';
  if (new Set(names.map(x => x.toLowerCase())).size !== names.length) return 'Two areas have the same name. Give each its own.';
  if (d.areas.some(a => ![a.x, a.y].every(v => Number.isFinite(v) && v >= 0) || ![a.w, a.h].every(v => Number.isFinite(v) && v >= 1))) return 'Positions start at 0 and widths and depths at 1 metre.';
  return null;
}
// Areas that overlap: allowed (a restricted zone can sit inside a work area), but worth saying.
function overlaps(d) {
  const out = [];
  d.areas.forEach((a, i) => d.areas.slice(i + 1).forEach(b => { if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.push(`${a.id} and ${b.id}`); }));
  return out.length ? `${out.join(', ')} overlap. That's fine for a restricted zone inside a work area; otherwise move one.` : null;
}
function editorInit(all) {
  const redraw = () => { document.getElementById('mapPlan').innerHTML = mapPlan(all); };
  const err = m => { const e = document.getElementById('planErr'), w = m || overlaps(mapView.draft); e.hidden = !w; e.textContent = w || ''; e.classList.toggle('warn', !m && !!w); };
  const form = document.getElementById('planForm');
  const rebuild = focus => { document.getElementById('mapPanel').innerHTML = mapEditor(all); redraw(); editorInit(all); if (focus) document.querySelector(focus)?.focus(); };
  form.oninput = form.onchange = e => { const old = mapView.draft.areas.map(a => a.id), m = readDraft(all); err(m); if (m) return;
    // A renamed area keeps what stood in it.
    mapView.draft.areas.forEach((a, k) => { if (old[k] && old[k] !== a.id) for (const [key, v] of Object.entries(mapView.draft.place)) if (v === old[k]) mapView.draft.place[key] = a.id; });
    if (e.type === 'change' && e.target.name?.startsWith('id')) rebuild(`[name="${e.target.name}"]`); else redraw(); };
  document.getElementById('planAdd').onclick = () => { readDraft(all); const d = mapView.draft, bottom = Math.max(0, ...d.areas.map(a => a.y + a.h));
    let k = d.areas.length + 1; while (d.areas.some(a => a.id === `Area ${k}`)) k++;
    d.areas.push({ id: `Area ${k}`, kind: 'work', x: 0, y: bottom + 2, w: 10, h: 8 }); rebuild(`[name="id${d.areas.length - 1}"]`); };
  document.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { readDraft(all); const d = mapView.draft, gone = d.areas.splice(+b.dataset.rm, 1)[0];
    for (const [key, v] of Object.entries(d.place)) if (v === gone.id) d.place[key] = d.areas[0]?.id; rebuild('#planAdd'); });
  document.getElementById('planCancel').onclick = () => { mapView.edit = false; mapView.draft = null; mapPage(); };
  const reset = document.getElementById('planReset');
  if (reset) reset.onclick = () => H.busy(reset, async () => { const raw = { ...H.state.data.settings }; delete raw.areas; delete raw.place;
    await H.saveSettings(H.state.data, raw); mapView.edit = false; mapView.draft = null; mapPage(); H.say('The map is back to the plan Halberd draws.'); });
  form.onsubmit = e => { e.preventDefault(); const m = readDraft(all); err(m); if (m) return;
    const btn = form.querySelector('[type=submit]');
    H.busy(btn, async () => { const d = mapView.draft, ids = new Set(d.areas.map(a => a.id));
      const place = Object.fromEntries(Object.entries(d.place).filter(([, v]) => ids.has(v)));
      await H.saveSettings(H.state.data, { ...H.state.data.settings, areas: d.areas, place });
      mapView.edit = false; mapView.draft = null; mapPage(); H.say('Floor plan saved.'); }); };
}

// Pages the app routes to. helpers: everything from app.js this module draws with.
// ---- Asset profile and metric definitions (unified model) ------------------------------------------------------
const defLink = k => `<a class="mdef" href="#/definitions#m-${k}" data-tip="${esc(METRIC_DEFS[k].how)}">${esc(METRIC_DEFS[k].name)}</a>`;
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
  const labour = +H.state.data.settings.labourEurPerHour || LABOUR_EUR_PER_HOUR, sp = maintenanceSpend(M, { asset: id }, mo, { labour });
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
<p class="small muted cardfoot">The same figures as <a href="#/financials">Financials</a>, from the last 7 days scaled to a year. Prices are typical until you set your own in <a href="#/settings#setCosts">Settings</a>.</p>` : '<p class="small muted">No cost profile for this kind of asset.</p>'}</div>
<div><h2>Intelligence</h2>${an.length ? `<ul class="ablocks">${an.map(z => `<li>${atag('calculated')}<span>${esc(z.text)}</span></li>`).join('')}</ul>` : '<p class="small">Nothing unusual in the last 7 days against its own last 14 working days.</p>'}
${(row?.findings || []).length ? `<p class="small">${row.findings.length} finding${row.findings.length > 1 ? 's' : ''} from its health checks: see Health above.</p>` : ''}${a.feed === 'machine' ? '<p class="small muted cardfoot">This machine\'s own checks are in Findings above. Ask Halberd answers about robots for now.</p>' : `<p class="small muted cardfoot"><a href="#/agent?q=asset&id=${encodeURIComponent(id)}">Ask Halberd about this asset</a></p>`}</div></div>
<div class="cards c1"><div><h2>Events, 28 days</h2>${ev.length ? `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>When</th><th>Type</th><th>What</th><th class="n">Length</th><th>Source</th></tr></thead><tbody>
${ev.slice(0, 12).map(e => `<tr><td data-label="When">${esc(dShort(e.t))}</td><td data-label="Type">${esc(EV_LABEL[e.type] || e.type)}</td><td data-label="What">${esc(e.kind)}${e.partsEur ? `<span class="small muted"> Parts €${num(e.partsEur)}</span>` : ''}</td><td class="n" data-label="Length">${e.dur != null ? `${Math.round(e.dur)} min` : 'not recorded'}</td><td data-label="Source">${esc(e.source)}</td></tr>`).join('')}
</tbody></table></div>${ev.length > 12 ? `<p class="small muted">The 12 newest of ${ev.length}.</p>` : ''}` : '<p class="small muted">No faults, safety events or maintenance in the last 28 days.</p>'}</div></div></section>`;
}

// Every metric Halberd shows: what it measures, its unit, how it is worked out, where the data comes from and its basis.
function definitionsPage() {
  const groups = ['Operational', 'Financial'], LV = { asset: 'Asset', line: 'Line', site: 'Site' };
  H.page(`${H.pageHead({ title: 'Metric definitions', sub: 'One definition for each figure, used on every page. Utilisation, availability and OEE measure different things: each says how.' })}
${groups.map(g => `<div class="cards c1"><div><h2>${g}</h2><div class="tablewrap"><table class="ftable stack-sm deftable"><thead><tr><th>Metric</th><th>What it measures</th><th>How it is worked out</th><th>Unit</th><th>Data</th><th>Levels</th><th>Basis</th></tr></thead><tbody>
${Object.entries(METRIC_DEFS).filter(([, d]) => d.group === g).map(([k, d]) => `<tr id="m-${k}"><th scope="row" data-label="Metric">${esc(d.name)}</th><td data-label="What it measures">${esc(d.what)}${d.not ? `<span class="small muted"> ${esc(d.not)}</span>` : ''}</td><td data-label="How">${esc(d.how)}</td><td data-label="Unit">${esc(d.unit)}</td><td data-label="Data">${esc(d.source)}</td><td data-label="Levels">${d.levels.map(l => LV[l]).join(', ')}</td><td data-label="Basis">${basis(d.basis)}</td></tr>`).join('')}
</tbody></table></div></div></div>`).join('')}
<p class="small muted">Measured: read from the robot or machine. Calculated: arithmetic on measured records. Estimated: uses an assumption, such as a typical price. Projected: scaled forward in time. A line's figure is its assets' records added up, and its output is counted at its last asset.</p>
<p class="small muted"><span class="basis b-note">Note</span> In Halberd's answers, a line tagged Note quotes the site's factory notes (a goal, a known problem or a decision) with who wrote it and when. It is what a person wrote, not a figure Halberd measured. Goals are compared with the last 7 days of data; for a figure that adds up, such as output or downtime, a goal "a day" is compared with the daily average.</p>`, 'intelligence');
  const t = location.hash.split('#')[2]; if (t) document.getElementById(t)?.scrollIntoView();
}

// A lead sentence: counts as words (nw), capitalised (nwc), and a plural chooser.
const nw = n => H.words(n), nwc = n => H.words(n, true), pl = (n, one, many) => n === 1 ? one : many;
export function commandPages(helpers) {
  H = helpers;
  return { overview: overviewPage, fleet: fleetPage, worklog: tasksPage, maintenance: maintenancePage, intelligence: intelligencePage, safety: safetyPage, production: productionPage, financials: financialsPage, analytics: () => location.replace('#/intelligence'), map: mapPage, definitions: definitionsPage };
}

// The global agent surface uses the same deterministic answer engine as Intelligence.
// It never invents an answer: unsupported questions return the supported question families.
export function agentAnswer(question) {
  if (!H?.state?.data) return { supported: false, html: '<p>No factory data is loaded yet.</p>' };
  const all = allRows();
  const ctx = ctxOf(all, costsOf(all.rows));
  const actx = askCtx(all, ctx);
  const match = matchAsk(question, all.rows.filter(r => r.kind !== 'machine'));
  if (!match) return {
    supported: false,
    html: '<div class="agent-unsupported"><p>I cannot answer that reliably from the current data model yet.</p><p>Try asking what changed, why output is down, how much downtime lost, which robot costs the most, which assets have faults, what maintenance comes first, which line is doing worst, or what happens if utilisation improves.</p></div>'
  };
  return { supported: true, html: answerHtml(ask(match.id, actx, match.assetId)) };
}
// The Agent page: the site's figures worked out once per draw, and answers from the same engine as Intelligence.
export function agentKit() {
  const all = allRows(), ctx = ctxOf(all, costsOf(all.rows)), actx = askCtx(all, ctx);
  return { actx, list: insights(ctx), sim: simNote(all), agentOff: agentOff(), rows: all.rows.map(r => ({ id: r.id, kind: r.kind, name: r.name, href: r.href, service: r.service })),
    answer: (id, assetId) => answerHtml(ask(id, actx, assetId)),
    // What a factory-notes goal is measured against: the last 7 days of data for its robot, line or the site, as a
    // daily average for figures that add up when the goal is "a day". null when the data can't say.
    goalActual,
    match: q => matchAsk(q, all.rows.filter(r => r.kind !== 'machine')),
    // The question a link such as #/agent?q=asset&id=… stands for, or null when the site can't answer it.
    question: (id, assetId) => {
      if (id === 'asset') { const r = all.rows.find(x => x.id === assetId && x.kind !== 'machine'); return r ? `How is ${r.name} doing?` : null; }
      return ASK.find(x => x.id === id)?.q || null;
    } };
}
export { TYPICAL, KINDS };
