// Pages split out of app.js so they load on first visit, not at start-up. Shared helpers stay in app.js.
import { kpi, kpis, kspark } from './kpi.js';
import { assetSuggestions, itemOf, stepHtml } from './work-page.js';
import { dismiss as dismissWork, named, bringBack } from './engine/work.js';
import './tip.js';
import { downloadFile, csvText } from './download.js';
import { hasGraphicsCard } from './graphics.js';
import { siteFindings } from './findings.js';
import { findingHref, sayCheck } from './engine/steps.js';
import { chainHtml } from './connect-art.js';
import { session, signOut, rpc, esc, when, SUPABASE_URL, SUPABASE_KEY } from './api.js';
import { listSites, reportHtml, saveSettings, saveCause, saveReason, saveList, saved, refreshSite, logActivity, addComment, deleteComment, shareJob, unshareJob, createSite, setupStatus, hookHost, chatKind, hookPayloads, testHooks, listApiKeys, createApiKey, revokeApiKey } from './data.js';
import { analyseRobot } from './engine/analyse.js';
import { siteSettings, shiftAt, shiftSpan, spanName, localHour, WEEKDAYS } from './engine/shifts.js';
import { fromWire } from './engine/rules.js';
import { dayOneEmail } from './engine/dayone.js';
import { renderHandover } from './handover.js';
import { renderMonthly } from './monthly.js';
import { renderTrial } from './trial.js';
import { alertEmail } from './alert-preview.js';
import { chart } from './engine/render.js';
import { renderProduction } from './engine/shifts.js';
import { renderWear } from './engine/wear.js';
import { renderEnergy } from './engine/energy.js';
import { repeatedLines, repeatedStops, stopStory, sinceFix, stopDays } from './engine/stops.js';
import { JOINTS, LIMITS } from './engine/rules.js';
import { noteSignals, signalsLine, searchNotes, ruleSuggestions, suggestedRule } from './engine/notes.js';
import { simulate, asLine, tryChange, tryPlanned, planCell, UR_MODELS } from './engine/line.js';
import { parseCsv, traceParts, partsAtRisk, qualityLink, renderParts } from './engine/parts.js';
import { floorSvg, weekTimeline, machineOf } from './floor.js';
import { downtime, weekStats, REASONS, programLog, serviceIcs, hasService, serviceAsk, countedFrom } from './engine/insights.js';
import { paretoHtml, downtimeLead, oeeHtml, wowHtml, journalHtml } from './insights-ui.js';
import { machinePeriod, KINDS as MACHINE_KINDS } from './engine/machines.js';
import { partsBetween, partsRead, hasReading, cycleStarts, signoffCheck, explore, MEASURES, jobsFromCsv, onFactoryClock } from './engine/business.js';
import { timelineFor, dayKey } from './engine/timeline.js';
import { timelineHtml } from './timeline-ui.js';
import { robotMoney, siteMoney } from './engine/money.js';
import { econTable } from './engine/economics.js';
import { LABOUR_EUR_PER_HOUR } from './engine/costs.js';
import { yrs, sayName, countedAt } from './engine/say.js';
import { HEADLINE, METRICS, STATES, fleetTally, headline, change, signedOff, robotState } from './engine/scorecard.js';
import { TRIGGERS, CHECKS, LEVELS, ACTIONS, TEMPLATES, MAX_RULES, ROBOT_IF, HOUR_IF, ruleProblems, rulesProblems, describeRule, fireRules, newRuleId } from './engine/automations.js';
import { machinesTable, machineSections, machineLevel, machineNote } from './machines-ui.js';
import { armParts, armSlots, armEvents, machineParts, machineSlots, machineEvents } from './engine/workspace.js';
import { agentKit, learnNote, moneyFigs, ownCosts, basis, evWords, siteInbox, stepOn, whatHtml, pressStep, ifHere } from './command.js';
import { profileHtml } from './profile.js';
import { findItem, itemOn, itemFor } from './engine/inbox.js';
import { freshHours, freshHtml, freshSays } from './fresh.js';
import { nextStep } from './engine/nextstep.js';
import { art } from './art.js';
import { doing } from './marks.js';

import { $, unreadNote, settle, here, isDemo, LEVEL, pc, eur, weeks, worst, state, say, ask, pageHead, words, busy, show, page, loadingHtml, yieldPaint, useData, nameOf, analysis, machineRows, insightsOf, mark, lvlOf, LEVEL_OF, noteOf, shellData, renderShell, frameSections, LENSES, serviceOf, dayOf, isoDay, notesOf, subjectName, subjectLink, trialData, tvState, tvStop, whyHours, setDirty, outputRobot, dataEnd, num, ppc, eurPart, fixList, fixCheck, fixStatus, myName, PERIODS, periodSpan, progressBar, tlNow, siteLog, jobRows, lastShift, signoffFor, scoreFor, scoreSpan, pct, scoreVal, deltaLine, scoreDelta, scoreTiles, rulesOf, ruleCtx, ruleFirings, ruleHas, describe, subjectHref, dayStartOf, to, fillPicker } from './app.js';


// Robots pinned to the top of the outliner, kept in this browser for each site.
const pinKey = () => `halberd.pins.${state.data.demo ? 'demo' : state.data.id}`;
const pinned = () => { try { const p = JSON.parse(localStorage.getItem(pinKey())); return Array.isArray(p) ? p : []; } catch { return []; } };
// What each finding is measured against, for the "Why George says so" box.
const whyOf = f => f.check === 'Safety stops'
  ? 'Stops this week against this robot\'s own normal. The same sign before each stop, like a current jump on one joint, raises it to Act now: it points to one cause that keeps happening.'
  : 'Compared with this robot\'s first days, when Halberd learned its normal. Watch means it has drifted from that; Act now means it needs doing this week.';
const ORDER = ['act', 'watch', 'ok', 'learning'];
const figure = (id, k, v, tip) => `<div class="fig"><button type="button" class="figbtn" aria-describedby="${id}" aria-expanded="false"><span class="k">${k}</span><span class="v">${v}</span></button><div class="tip" role="tooltip" id="${id}">${tip}</div></div>`;

// The robot panel that opens beside the plan: status, this week's numbers, each finding with why, and the sections.
// Stops on each date of the last 7 days: small bars with the day under each and the count above. Brass marks the single
// worst day when one stands out (2 or more stops, no tie). They are the same stops as the count and the list beside them
// (stops.mjs), so the bars add up to it; a day with none shows a baseline tick, and a day no readings came for a dash.
function stopsSpark(a) {
  if (!a.end) return '';
  const days = stopDays(a.stops, a.end, dayStartOf, a.robot?.hours).map(x => ({ ...x, d: new Date((x.t + 43200) * 1000) })), tz = state.site.timezone;
  const max = Math.max(1, ...days.map(x => x.n)), W = 196, H = 44, bw = 18, gap = (W - days.length * bw) / (days.length - 1), total = days.reduce((t, x) => t + x.n, 0);
  const label = d => d.toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short' }), peak = max >= 2 && days.filter(x => x.n === max).length === 1;
  const say = x => x.n == null ? 'no readings' : `${x.n} stop${x.n === 1 ? '' : 's'}`;
  const bars = days.map((x, i) => { const h = x.n ? Math.max(3, x.n / max * (H - 14)) : 1.5, xx = i * (bw + gap);
    return `<g><title>${label(x.d)} ${x.d.toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric' })}: ${say(x)}</title>
${x.n == null ? '' : `<rect x="${xx.toFixed(1)}" y="${(H - h).toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" class="${x.n ? (peak && x.n === max ? 'pk' : 'on') : 'zero'}"/>`}
${x.n || x.n == null ? `<text x="${(xx + bw / 2).toFixed(1)}" y="${(H - h - 3).toFixed(1)}" text-anchor="middle">${x.n ?? '–'}</text>` : ''}
<text x="${(xx + bw / 2).toFixed(1)}" y="${H + 12}" text-anchor="middle" class="d">${label(x.d).slice(0, 2)}</text></g>`; }).join('');
  return `<figure class="stopfig"><figcaption>Stops per day, last 7 days: ${total}</figcaption>
<svg viewBox="0 -2 ${W} ${H + 16}" role="img" aria-label="Stops per day over the last 7 days: ${days.map(x => `${label(x.d)} ${x.n ?? 'no readings'}`).join(', ')}">${bars}</svg></figure>`;
}

function panelHtml(r, a) {
  const lvl = lvlOf(a), base = `#/robot/${encodeURIComponent(r.serial)}`, name = esc(nameOf(r));
  const { item, step, html } = stepOn(r.serial, base), next = `<div class="vpnext">${item ? whatHtml(step, item) : ''}${html}</div>`;
  const head = `<div class="vphead"><div><h2>${name}</h2><p class="spec">${esc([r.robot?.model, r.serial && `serial ${r.serial}`].filter(Boolean).join(', '))}</p></div>
${step.href === base ? '' : `<a class="btn secondary" href="${base}">Open full record</a>`}</div>`;
  if (!a?.now) return `${head}<div class="vpbody"><p class="vpstatus">${mark('learning')} Learning its normal</p>${next}<p>Findings start after 3 days of data.</p></div>`;
  const flags = a.findings.filter(f => f.level !== 'ok').sort((x, y) => (x.level === 'act' ? 0 : 1) - (y.level === 'act' ? 0 : 1));
  const w = a.trend.joints.filter(j => j.weeksLeft != null).sort((x, y) => x.weeksLeft - y.weeksLeft)[0];
  const last = a.latest, quiet = last && Date.now() - Date.parse(last.periodTo || last.periodFrom) > 2 * 3600e3 && !state.data.demo;
  const report = state.data.reports.find(x => x.soFar && x.serial === r.serial) || state.data.reports.filter(x => reportRobot(x) === r.serial).sort((x, y) => (x.week_ending < y.week_ending ? 1 : -1))[0];
  return `${head}<div class="vpbody">
<p class="vpstatus lvl ${lvl}">${mark(lvl)} ${LEVEL[lvl]}</p>
${next}
<p class="ccbig" data-tip="${esc(HEADLINE.uptime.how)}"><b>${pc(insightsOf(r)?.oee?.uptime)}</b> uptime: running in planned hours, last 7 days</p>
<dl class="ccstats"><div><dt>Cycles</dt><dd>${a.now.cycles.length.toLocaleString('en-IE')}</dd></div><div><dt>Stops</dt><dd>${a.stops.length}</dd></div>
<div><dt>Wear</dt><dd>${!a.trend.ready ? 'Learning' : w ? `${esc(w.name)}, ${weeks(w.weeksLeft)}` : 'Steady'}</dd></div></dl>
${stopsSpark(a)}
${quiet ? '<p class="small"><b>No data for 2 hours: check the monitor PC is on.</b></p>' : ''}
${(() => { const [p, q] = programsOf(r); return p && q && p.from >= a.start ? `<p class="small">Program changed to ${esc(p.name ?? 'none')} on ${esc(dayOf(p.from))}. <a href="${base}/production">See how each version ran</a></p>` : ''; })()}
${(() => { const n = whyHours(r).filter(h => state.data.settings.reasons?.[r.serial]?.[h.from] == null).length;
  return n >= 3 ? `<p class="small">${n} hours this week lost 10 minutes or more with no reason given. <a href="#/why/${encodeURIComponent(r.serial)}">Give reasons</a></p>` : ''; })()}
${flags.length ? flags.map(f => `<div class="vpfind"><h3 class="lvl ${f.level}">${mark(f.level)} ${esc(sayCheck(f))}</h3><p>${esc(f.detail)}</p>
<details class="why"><summary class="k">Why George says so</summary><p>${whyOf(f)}</p></details>${findingHref(`${r.serial}:${f.check}`) && findingHref(`${r.serial}:${f.check}`) !== step.href ? `<p class="small"><a href="${esc(findingHref(`${r.serial}:${f.check}`))}">Open the finding</a></p>` : ''}</div>`).join('')
  : '<p>Nothing needs attention this week. Every check is within this robot\'s normal.</p>'}
${report ? `<p><a href="#/report/${encodeURIComponent(report.id)}">${report.soFar ? 'Open this week\'s report so far' : `Open the report for the week to ${esc(isoDay(report.week_ending))}`}</a></p>` : ''}</div>`;
}

// ---- Robots: the factory floor -------------------------------------------------------------------------------------
async function robotsPage(serial) {
  const d = state.data;
  if (!state.robots.length) { renderShell(); return page(`<h1>${esc(d.name)}</h1>
<div class="empty"><p><b>No data from this site yet.</b> The first hourly summary arrives within an hour of the monitor starting on the factory PC.</p>
<p><a class="btn" href="#/connect">Connect a robot</a> <a class="btn secondary" href="?demo=1#/overview">Open the demo factory</a></p></div>`, 'robots'); }
  // A link to one robot opens its record. On this page itself, choosing a cell opens it in the panel beside the plan.
  if (!$('vpanel') && state.robots.some(r => r.serial === serial)) return location.replace(`#/robot/${encodeURIComponent(serial)}`);
  // Already on the plan: only the panel and the outliner change, so the drawing and the 3D view stay as they are.
  const pick = rows => rows.find(x => x.r.serial === serial) || [...rows].sort((x, y) => ORDER.indexOf(lvlOf(x.a)) - ORDER.indexOf(lvlOf(y.a)))[0];
  if (serial && $('vpanel') && state.shell) {
    const x = pick(state.shell.rows); $('vpanel').innerHTML = panelHtml(x.r, x.a); $('vpanel').setAttribute('aria-label', nameOf(x.r)); bindVpanel(x.r, x.a);
    focus3d(x.r);
    renderShell(x.r.serial); return;
  }
  page(`<h1>${esc(d.name)}</h1><p class="muted">Working out this week for ${state.robots.length} robot${state.robots.length === 1 ? '' : 's'}…</p>`, 'robots');
  await settle();
  const s = d.settings, href = r => `#/robots/${encodeURIComponent(r.serial)}`;
  const { rows, line, bn } = shellData(), sel = pick(rows);
  const plan = planHtml(rows, { bn, line, href, lenses: false });
  const stops = rows.flatMap(({ r, a }) => (a?.stops || []).map(st => ({ ...st, r }))).sort((x, y) => y.at - x.at);
  page(`<div class="fhead"><h1>${esc(d.name)}</h1>
<p class="lead">How each robot and machine did this week, against its own normal.${rows.length > 1 ? ' Select a cell on the plan to open it here.' : ''}</p>
</div>
<div class="fgrid2">
<section class="vpanel" id="vpanel" aria-label="${esc(nameOf(sel.r))}">${panelHtml(sel.r, sel.a)}</section>
<section class="fcentre" aria-labelledby="floorTitle">
  <div class="fpanel fp-floor"><div class="fpbar"><h2 id="floorTitle">${floorName(rows, line)}</h2>
    ${d.demo && d.factory === 'shop' ? `<div class="seg" role="group" aria-label="View"><button type="button" data-view="live">Live 3D</button><button type="button" data-view="plan">Plan</button></div>` : `<span class="muted small">${line?.one ? 'Parts flow left to right. ' : ''}${rows.length < 2 ? 'Select it to open its page.' : 'Select a cell to open it.'}</span>`}</div>
    <div id="floorPlan">${plan.html}</div>
    ${d.demo && d.factory === 'shop' ? `<div id="floorLive" hidden><div class="f3dwrap"><iframe id="f3d" title="The demo factory as a live 3D simulation" data-src="factory.html?assemble=0&amp;ui=0"></iframe></div>
    <p class="small muted f3dnote">A live simulation of this line from each robot's cycle time and stops this week. Drag to look around. <a href="factory.html" target="_blank" rel="noopener">Open the full simulation</a> to add a robot cell or change a cycle time and watch the bottleneck move.</p></div>` : ''}
    ${bn ? `<p class="small fpnote"><b>${esc(bn.station)}</b> ${bn.one ? `holds the line up. Bringing it level would make about ${Math.round(bn.extraPartsPerWeek).toLocaleString('en-IE')} more parts a week${bn.eurPerWeek != null ? `, about <b>${eur(bn.eurPerWeek)}</b>` : ''}. <a href="#/line">See the line</a>` : `has the least spare time: it runs ${pc(bn.busyShare)} of the time it is on. <a href="#/line">See the cells</a>`}</p>` : ''}</div>
  <div class="fpair">
  <div class="fpanel"><h2>Latest stops</h2>${stops.length ? `<ul class="attn">${stops.slice(0, 4).map(st => `<li><b>${esc(nameOf(st.r))}</b><span>${esc(st.kind)}, ${esc(when(st.at * 1000))}${causeOf(st) ? `. Cause: ${esc(causeOf(st).text)}` : ''}</span>${replayLink(st)}</li>`).join('')}</ul>` : '<p class="small muted">No stops this week.</p>'}</div>
  <div class="fpanel"><h2>Alerts emailed</h2>${d.alerts.length ? `<ul class="attn">${d.alerts.slice(0, 4).map(al => `<li><span>${esc(al.subject)}</span><span class="muted small">${esc(when(al.sent_at))}</span></li>`).join('')}</ul>` : '<p class="small muted">None yet. An email goes out when a check reaches Act now.</p>'}</div>
  </div>
</section></div>`, 'robots', 'wide');
  plan.wire(); bindVpanel(sel.r, sel.a);
  if (d.demo && d.factory === 'shop') floorView();
  renderShell(sel.r.serial);
}
// The robot panel's next step, then the panel drawn again on the one after.
function bindVpanel(r, a) {
  document.querySelectorAll('#vpanel button[data-next]').forEach(b => b.onclick = async () => {
    if (!await pressStep(itemOn(siteInbox(), r.serial), b, () => { $('vpanel').innerHTML = panelHtml(r, a); bindVpanel(r, a); })) return;
    const to = document.querySelector('#vpanel .nstep:is(a, button)') || document.querySelector('#vpanel h2');
    if (to.tagName === 'H2') to.tabIndex = -1;
    to.focus({ preventScroll: true }); });
}
// What the robots are together: one line, or cells beside each other.
const floorName = (rows, line) => rows.length < 2 ? 'The cell' : line?.one ? 'The line' : 'The cells';
// What the line made in the last 7 days: the cycles of its last robot.
const madeBy = line => line.profiles.at(-1).week * line.partsPerCycle;
function planHtml(rows, { bn, line, href, lenses = true }) {
  const L = (lenses && LENSES.find(x => x[0] === state.lens)) || LENSES[0], [, , get, say, scale = [0, 0], phrase] = L;
  const vals = get ? rows.map(x => { const v = get(x); return v == null || !Number.isFinite(v) ? null : v; }) : [];
  const known = vals.filter(v => v != null), lo = Math.min(...known), hi = Math.max(...known);
  const s0 = Math.min(scale[0], lo), s1 = Math.max(scale[1], hi);
  const bin = v => v == null ? null : s1 === s0 ? 2 : Math.round((v - s0) / (s1 - s0) * 4);
  const names = rows.map(({ r }) => ({ name: nameOf(r), kind: 'arm' }));
  const cells = rows.map(({ r, a }, i) => ({ name: nameOf(r), say: sayName(names[i], names), href: href(r), level: lvlOf(a), kind: machineOf(nameOf(r)), bottleneck: bn?.station === nameOf(r) && (bn.one ? 'holds the line up' : 'has the least spare time'),
    note: get ? (vals[i] == null ? 'No figure yet' : say(vals[i], { r, a })) : a?.now ? (lvlOf(a) === 'ok' ? noteOf(a) : `${LEVEL[lvlOf(a)]}: ${noteOf(a)}`) : noteOf(a),
    lens: get ? bin(vals[i]) : undefined }));
  const drawn = cells.length <= 5 ? art.lineFigure(cells, { title: floorName(rows, line), made: line?.one ? `${madeBy(line).toLocaleString('en-IE')} parts in the last 7 days` : '' }) : null;
  const fig = drawn ? drawn.html : floorSvg(cells, { motion: !matchMedia('(prefers-reduced-motion: reduce)').matches });
  const ext = (v, i) => say(v, rows[i]);
  const key = get && known.length ? `<p class="lenskey small"><span class="lsw" aria-hidden="true">${[0, 1, 2, 3, 4].map(b => `<i class="ln-${b}"></i>`).join('')}</span>
Plates coloured by ${phrase}: darker is more. ${(() => { const tl = ext(lo, vals.indexOf(lo)), th = ext(hi, vals.indexOf(hi)); return tl === th ? `Every robot: ${esc(tl)}.` : `From ${esc(tl)} to ${esc(th)}.`; })()}</p>` : '';
  const bar = `<div class="seg" role="group" aria-label="Colour the plan by">${LENSES.map(([k, t]) => `<button type="button" data-lens="${k}" aria-pressed="${k === L[0]}">${t}</button>`).join('')}</div>`;
  return { html: `${lenses ? bar : ''}<div class="lensed lens-${L[0]}">${fig}</div>${key}`,
    wire: () => { const root = document.getElementById('floorPlan'); if (!root) return;
      if (drawn) drawn.mount(root);
      root.querySelectorAll('[data-lens]').forEach(btn => btn.onclick = () => { state.lens = btn.dataset.lens; const p = planHtml(rows, { bn, line, href, lenses }); root.innerHTML = p.html; p.wire(); root.querySelector(`[data-lens="${state.lens}"]`)?.focus(); }); } };
}
// The demo factory's line: a live 3D simulation (Factory skill, site/app/factory.html) or the plan drawing. It opens in 3D
// only where a graphics card draws it.
function floorView() {
  const card = hasGraphicsCard(); let v = null; try { v = localStorage.getItem('halberd-floorview'); } catch (e) {}
  if (!card) document.querySelector('.f3dnote').insertAdjacentText('afterbegin', 'This browser has no graphics card to use, so the 3D view is slow here. ');
  if (v !== 'live' && v !== 'plan') v = matchMedia('(min-width: 900px) and (prefers-reduced-motion: no-preference)').matches && card ? 'live' : 'plan';
  const set = view => {
    $('floorLive').hidden = view !== 'live'; $('floorPlan').hidden = view === 'live';
    document.querySelectorAll('.seg [data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view === 'live' && !$('f3d').src) { $('f3d').onload = frameLine; $('f3d').src = $('f3d').dataset.src; }
  };
  document.querySelectorAll('.seg [data-view]').forEach(b => { b.onclick = () => { set(b.dataset.view); try { localStorage.setItem('halberd-floorview', b.dataset.view); } catch (e) {} }; });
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
  return `<p class="fixline">${mark(held ? 'ok' : 'act')}<span><b>${held ? 'The fix is holding so far' : 'The fix hasn\'t held yet'}:</b> ${esc(what)}, after the ${esc(when(noted.at * 1000))} stop with the cause "${esc(causeOf(noted).text)}".</span></p>`;
}

// Every stop on record for a robot as a CSV, for a maintenance log or a spreadsheet. Times in the factory's time zone.
function downloadStops(r) {
  const tz = state.site.timezone, fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const rows = r.events.map(e => ({ ...stopStory(e), id: e.id ?? null })).sort((a, b) => a.at - b.at)
    .map(s => [fmt.format(new Date(s.at * 1000)), s.kind, s.seconds == null ? '' : Math.round(s.seconds), s.summary, causeOf(s)?.text || '']);
  downloadFile(`stops-${r.serial}-${new Date().toISOString().slice(0, 10)}.csv`, csvText([[`time (${tz})`, 'what', 'back producing after (s)', 'just before it', 'cause found'], ...rows]), 'text/csv;charset=utf-8');
  say(`Downloaded ${rows.length} stop${rows.length === 1 ? '' : 's'} for ${nameOf(r)}.`);
}
function serviceHtml(r) {
  const sv = serviceOf(r);
  if (!sv) return `<h2>Next service</h2><p class="muted">Set how many hours switched on, months or cycles go between services in <a href="#/settings">Settings</a>, from your integrator's or Universal Robots' maintenance plan. Halberd then says when the next one is due.</p>`;
  const h = v => Math.round(v).toLocaleString('en-IE');
  const cal = `<p class="row"><button type="button" class="secondary" id="svcIcs"${sv.dueAt ? '' : ' disabled'}>Add to calendar</button> <a href="#/settings">${serviceAsk(sv)}</a></p>`;
  if (sv.says) return `<h2>Next service</h2><p class="ccbig"><b>${sv.overdue ? 'Due now' : sv.dueAt ? esc(dayOf(sv.dueAt)) : sv.unknown ? 'No due date' : 'Not running lately'}</b> ${esc(sv.says)}</p>
${sv.note ? `<p>${esc(sv.note)}.</p>` : ''}${countedFrom(sv) ? `<p>Counted from the last service on ${esc(dayOf(sv.since))}.</p>` : ''}${cal}`;
  return `<h2>Next service</h2>
<p class="ccbig"><b>${sv.overdue ? 'Due now' : sv.dueAt ? esc(dayOf(sv.dueAt)) : 'Not running lately'}</b> ${sv.overdue ? `${h(-sv.left)} hours past the ${h(sv.everyHours)}-hour interval` : `${h(sv.left)} hours switched on left of ${h(sv.everyHours)}`}</p>
<p>${h(sv.used)} hours switched on since ${sv.fromService ? `the last service on ${esc(dayOf(sv.since))}` : `the monitor's first data on ${esc(dayOf(sv.since))} (no service date set)`}. Over the last 14 days it was on ${sv.perDay.toFixed(1)} hours a day${sv.dueAt && !sv.overdue ? ', so the date moves if the line runs more or less' : ''}.</p>
${sv.note ? `<p>${esc(sv.note)}.</p>` : ''}${cal}`;
}
function downloadService(robots) {
  const items = robots.map(r => ({ r, sv: serviceOf(r) })).filter(x => x.sv?.dueAt).map(({ r, sv }) => ({ id: r.serial, dueAt: sv.dueAt,
    title: `Service due: ${nameOf(r)}`, description: sv.says ? `Service for ${nameOf(r)} (serial ${r.serial}), from Halberd. ${sv.says}.` : `${Math.round(sv.everyHours)}-hour service for ${nameOf(r)} (serial ${r.serial}), from Halberd. ${Math.round(sv.used)} hours switched on since ${sv.fromService ? 'the last service' : 'monitoring began'}. Check Halberd for the latest date.` }));
  if (!items.length) { say('No service dates yet. Set the service interval in Settings first.', true); return; }
  downloadFile(`halberd-service-${new Date().toISOString().slice(0, 10)}.ics`, serviceIcs(items), 'text/calendar;charset=utf-8');
  say(`Downloaded ${items.length} service date${items.length === 1 ? '' : 's'}. Open the file to add ${items.length === 1 ? 'it' : 'them'} to your calendar.`);
}
// Every hour of every robot as one CSV, for Excel or a BI tool.
function downloadHours() {
  const tz = state.site.timezone, fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const rows = state.robots.flatMap(r => r.hours.map(h => { const s = h.summary || {}, c = s.cycles || [];
    return [nameOf(r), r.serial, fmt.format(new Date(h.periodFrom)), s.poweredMinutes ?? '', s.productiveShare ?? '', c.length, c.length ? (c.reduce((t, x) => t + x[1], 0) / c.length).toFixed(2) : '',
      (s.stops || []).length, s.energyWh ?? '', h.programs?.loaded ?? '']; }));
  downloadFile(`halberd-hours-${new Date().toISOString().slice(0, 10)}.csv`,
    csvText([['robot', 'serial', `hour start (${tz})`, 'minutes switched on', 'share producing', 'cycles', 'mean cycle (s)', 'stops', 'energy (Wh)', 'program'], ...rows]), 'text/csv;charset=utf-8');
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
  const lvl = a?.now ? worst(a.findings) : 'learning', heard = __WORKSPACES__ ? freshHours(r.hours) : null;
  // Readings that stopped can't call a robot fine. A problem already found still stands.
  const unsure = __WORKSPACES__ && heard.old && lvl !== 'act' && lvl !== 'watch';
  const N = art.headStep(r.serial, base);
  const head = `${pageHead({ back: ['#/fleet', 'Fleet'], title: nameOf(r), lead: N.lead, sub: __WORKSPACES__ ? `${spec}. ${freshHtml(heard, { top: true })}` : spec, actions: `${N.html}${acts}`,
    status: __WORKSPACES__ && unsure ? '<span class="badge muted">Not known</span>' : a?.now ? `<span class="badge lvl ${lvl}">${mark(lvl)} ${LEVEL[lvl]}</span>` : '<span class="badge lvl learning">Learning</span>' })}${N.what}`;
  const site = state.site, j = a?.charts?.joint ?? 0;
  const rep = a?.now ? repeatedLines(a.stops) : [];
  const reports = state.data.reports.filter(x => reportRobot(x) === r.serial);
  const bc = a?.base?.meanCurrent?.[j], nc = a?.now?.meanCurrent?.[j];
  const gauge = a?.now && bc > 0 && nc > 0 ? art.comparator({ joint: JOINTS[j], base: bc, now: nc, limits: LIMITS.currentRise }) : null;
  const learning = '<p>Still learning this robot\'s normal. Findings, shifts, wear and energy appear once it has 3 days of data.</p>';
  const body = {
    health: () => `${gauge ? `<h2>${esc(JOINTS[j])} joint against its normal</h2>${gauge.html}` : ''}<h2>Findings this week</h2>
<div class="tablewrap"><table><tr><th>Check</th><th>Status</th><th>Detail</th></tr>
${a.findings.map(f => `<tr><td>${(f.level === 'act' || f.level === 'watch') && findingHref(`${r.serial}:${f.check}`) ? `<a href="${esc(findingHref(`${r.serial}:${f.check}`))}">${esc(sayCheck(f))}</a>` : esc(f.check)}</td><td class="lvl ${f.level}">${mark(f.level)} ${LEVEL[f.level]}</td><td>${esc(f.detail)}</td></tr>`).join('')}</table></div>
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
    production: () => `<h2>OEE this week</h2>${oeeHtml([{ name: nameOf(r), o: insightsOf(r)?.oee }])}${unreadNote(insightsOf(r)?.oee?.tally)}${renderProduction(a.production, site)}${programsHtml(r)}`,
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
    timeline: () => `<h2>Timeline</h2><p class="muted small">What happened to this robot, newest first: stops and the causes found, service, alerts, changes and comments.</p><div id="tlBox"></div><div id="apRec"></div>`,
    records: () => `<h2>Weekly reports</h2>
${reports.length ? `<ul>${reports.slice(0, 6).map(x => `<li><a href="#/report/${encodeURIComponent(x.id)}">${x.soFar ? 'This week so far' : `Week to ${esc(isoDay(x.week_ending))}`}</a></li>`).join('')}</ul>` : '<p class="muted">The first weekly report arrives after a full week.</p>'}`,
  };  const W = wsParts(r), live = !!a?.now; let sg = null;
  const m = { id: r.serial, kind: 'arm', name: nameOf(r), base, old: __WORKSPACES__ && heard.old, sim: !!state.data.demo, tz: site.timezone, dayStartOf: art.dayStartIn(site.timezone),
    parts: W.parts, slots: W.slots, events: W.events, workWord: 'Producing', makerNote: makerNote(r.robot?.model),
    drawNote: 'A drawing of a six-joint arm of this kind, not a picture of this one.',
    lead: N.lead ? '' : !live ? 'Still learning this robot\'s normal.' : lvl === 'ok' ? __WORKSPACES__ && unsure ? `No problem was found up to the last reading. ${esc(freshSays(nameOf(r), heard))}` : 'Nothing needs attention this week.' : `${a.findings.filter(f => f.level === lvl).map(f => esc(sayCheck(f))).slice(0, 2).join('. ')}.`,
    suggestHtml: () => (sg = suggestBlock(r.serial, 'robot', N.solid)).html,
    machineHtml: () => live ? `<h2 class="ws-h2">How it is this week</h2>${body.health()}` : learning,
    dayHtml: () => live ? `<h2 class="ws-h2">This week by shift</h2>${body.production()}<h2 class="ws-h2">Over the weeks</h2>${body.profile()}` : '',
    record: {
      maintenance: ['Maintenance', () => live ? body.wear() : learning],
      faults: ['Faults and stops', () => live ? body.energy().replace(/^[\s\S]*?(<h2>Stops this week<\/h2>)/, '$1') : learning],
      costs: ['Energy and costs', () => live ? (renderEnergy(a.power, site.raw.priceEurPerKwh) || '<p class="muted">This robot\'s monitor doesn\'t record voltage and current yet.</p>') : learning],
      config: ['Configuration', () => `<dl class="ws-dl"><dt>Model</dt><dd>${esc(r.robot?.model || 'n/a')}</dd><dt>Serial</dt><dd>${esc(r.serial)}</dd><dt>Software</dt><dd>${esc(r.robot?.software || 'n/a')}</dd><dt>Payload</dt><dd>${r.hours.at(-1)?.summary?.payloadKg != null ? `${r.hours.at(-1).summary.payloadKg} kg` : 'n/a'}</dd></dl>${programsHtml(r)}<div id="flLinks"></div>`],
      ...((state.data.demo || state.data.keeps) && { logbook: ['Tooling and life', () => '<div id="peRobot"><p class="muted">Loading the records.</p></div>'] }),   // its records need supabase/records.sql
      notes: ['Notes', body.notes], timeline: ['Timeline', body.timeline], reports: ['Reports', body.records] },
    after: (view, k) => {
      if (k === 'machine' || view === 'machine') { if (gauge) gauge.mount(document.querySelector('#wsBody')); bindCompare(); if (sg) bindSuggest(r.serial, sg, () => robotPage(serial, sub)); }
      if (k === 'timeline') { drawTimeline($('tlBox'), `robot:${r.serial}`); recordHistory($('apRec'), { robot: r.serial }, true); }
      if (k === 'logbook') import('./people-page.js').then(m => m.machineBlock($('peRobot'), r.serial));
      if ($('flLinks')) import('./flow-page.js').then(m => m.stationLinks($('flLinks'), r.serial));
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
    art.bindWorkspace(m, sub, draw); art.bindHead(r.serial, () => robotPage(serial, sub)); };
  draw();
}

// Program log: each run of a loaded program with its numbers, newest first, and the latest change against the run before.
const programsOf = r => (r._programs ??= programLog(r.hours));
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
  return `<h2>Where the time went this week</h2>${downtimeLead(lostS, rows, 'The robots')}${paretoHtml(rows, { lostS, showRobot: true })}
<p><a class="btn secondary" href="#/why">Give reasons at the cell</a> ${todo ? `<span class="small muted">${todo === 1 ? 'One hour this week lost 10 minutes or more and has' : `${todo} hours this week lost 10 minutes or more and have`} no reason yet.</span>` : ''}</p>
<h2>OEE this week</h2>${oeeHtml(list.map(({ r, ins }) => ({ name: nameOf(r), o: ins.oee })))}${unreadNote({ unreadHours: list.reduce((n, { ins }) => n + (ins.oee?.tally?.unreadHours || 0), 0) })}
${state.robots.length > 1 ? '<p><a class="btn secondary" href="#/explore">See the robots side by side</a></p>' : ''}
${state.machines.length ? `<h2>${shellData().line?.one ? 'Machines on the line' : 'The machines'}</h2><p>Blocked means the machine after it wasn't taking parts; waiting for parts means the one before it didn't keep up. Together they show where flow stops between machines.</p>${machinesTable(machineRows(), mark)}` : ''}`;
}
function machineRoute(id, sub) {
  const x = machineRows().find(y => y.m.id === id);
  if (!x) return page('<p>That machine isn\'t on this site. <a href="#/fleet">Back to the fleet</a></p>', 'robots');
  const { m: M, a } = x, base = `#/machine/${encodeURIComponent(id)}`, sec = machineSections(M, a, mark), site = state.site;
  const W = (M._ws?.n === M.hours.length ? M._ws : (M._ws = { n: M.hours.length, parts: machineParts(M, M.hours), slots: machineSlots(M.hours), events: machineEvents(M.hours) }));
  let sg = null;
  const l = machineLevel(a), kind = MACHINE_KINDS[M.machine.kind]?.label || M.machine.kind;
  const N = art.headStep(`m:${id}`, base);
  const head = `${pageHead({ back: ['#/fleet', 'Fleet'], title: M.machine.name, lead: N.lead, sub: `${esc([kind, M.machine.model].filter(Boolean).join(', '))}${__WORKSPACES__ ? `. ${freshHtml(freshHours(M.hours), { top: true })}` : ''}`, actions: N.html,
    status: __WORKSPACES__ && l !== 'act' && l !== 'watch' && freshHours(M.hours).old ? '<span class="badge muted">Not known</span>' : `<span class="badge lvl ${l}">${mark(l)} ${LEVEL[l] || 'Learning'}</span>` })}${N.what}`;
  const m = { id: `m:${id}`, kind: 'machine', machine: M.machine, name: M.machine.name, base, old: __WORKSPACES__ && freshHours(M.hours).old, sim: !!state.data.demo, tz: site.timezone, dayStartOf: art.dayStartIn(site.timezone),
    parts: W.parts, slots: W.slots, events: W.events, workWord: 'Running',
    drawNote: `A drawing of a ${/^[A-Z]{2}/.test(kind) ? kind : kind.toLowerCase()} of this kind, not a picture of this one.`,
    lead: N.lead ? '' : !a?.now ? 'Still learning this machine\'s normal.' : l === 'ok' ? `Running normally: ${esc(machineNote(a))}.` : `Needs a look: ${esc(machineNote(a))}.`,
    suggestHtml: () => (sg = suggestBlock(`m:${id}`, 'machine', N.solid)).html,
    machineHtml: () => `<h2 class="ws-h2">How it is this week</h2>${sec.findings.replace('<h2>Findings this week</h2>', '')}${sec.signals}`,
    dayHtml: () => `${sec.time ? `<h2 class="ws-h2">This week</h2>${sec.time.replace('<h2>Where its time went</h2>', '')}` : ''}<h2 class="ws-h2">Over the weeks</h2>${profileHtml(`m:${id}`)}`,
    record: {
      faults: ['Alarms', () => sec.alarms || '<p class="muted">No alarms recorded yet.</p>'],
      config: ['Configuration', () => `<dl class="ws-dl"><dt>Kind</dt><dd>${esc(kind)}</dd><dt>Model</dt><dd>${esc(M.machine.model || 'n/a')}</dd><dt>Reads</dt><dd>State, cycles, alarms and its signals, once an hour</dd></dl><div id="flLinks"></div>`],
      notes: ['Notes', () => `<section class="mnotes">${notesBlock(`machine:${id}`)}</section>`],
      history: ['History', () => '<div id="apRec"></div>'] },
    after: (view, k) => { if (k === 'history') recordHistory($('apRec'), { robot: `m:${id}` }, true); if (k === 'notes') bindNotes(() => machineRoute(id, 'notes')); if ($('flLinks')) import('./flow-page.js').then(m => m.stationLinks($('flLinks'), id)); if (view === 'machine' && sg) bindSuggest(`m:${id}`, sg, () => machineRoute(id, sub)); } };
  const draw = () => { page(`${head}${art.workspaceHtml(m, sub).replace('<nav class="ws-views"', `<nav class="ws-views" data-id="${esc(m.id)}"`)}`, 'robots', 'wide', document.querySelector(`.ws-views[data-id="${CSS.escape(m.id)}"]`) ? '.ws-views' : null);
    art.bindWorkspace(m, sub, draw); art.bindHead(m.id, () => machineRoute(id, sub)); };
  draw();
}
// What George suggests for one robot or machine, on its record's Machine view. Each suggestion and open task has its next
// step (engine/nextstep.js), the first one solid unless the page's head has a solid one (loud); Dismiss asks why and keeps the answer. Nothing is sent to the machine.
let lastDismissed = null;
const nowS = () => Math.floor(Date.now() / 1000);
// What a suggestion or a task says, without the robot's name: the page already names it. x: { title, says? }.
const sgTitle = (x, name) => { const t = x.says || x.title, s = (name && t.endsWith(`, ${name}`) ? t.slice(0, -name.length - 2) : name && t.startsWith(`${name}: `) ? t.slice(name.length + 2) : t).trim() || t; return s[0].toUpperCase() + s.slice(1); };
// How many findings this robot or machine has had, and the way to them.
function findingsLine(id, noun) {
  const mine = siteFindings().list.filter(f => f.subject === id), open = mine.filter(f => f.open).length, shut = mine.length - open;
  return mine.length ? `<p class="small">Findings on this ${noun}: ${[open && `${open} open`, shut && `${shut} closed`].filter(Boolean).join(', ')}. <a href="#/findings?q=${encodeURIComponent(mine[0].name)}">See ${mine.length === 1 ? 'it' : 'them all'}</a></p>` : '';
}
function suggestBlock(id, noun = 'robot', loud = false) {
  const kit = agentKit(), items = state.data.settings.work || [], v = assetSuggestions(kit, items, id);
  const name = [...kit.all.rows, ...kit.all.machines].find(r => r.id === id)?.name || '';
  // Each one's item of the inbox. One the list no longer has (done this week, or a task with no problem behind it) stands for itself.
  const B = siteInbox(kit), at = x => x && findItem(B, x);
  const forSug = s => ({ ...(at(s.issue) || at(s.key) || { ...itemOf(s), source: findingHref(s.issue) ? 'check' : 'george' }), suggestion: s });
  const acts = [...v.pending.map(forSug), ...v.open.map(t => itemFor(B, t))];
  let solid = loud;
  const act = (item, k) => { const step = nextStep(item, { href: item.href }), quiet = solid; solid ||= !!step.do;
    return { step, html: `${item.suggestion?.action ? '' : whatHtml(step, item)}<div class="sg-acts" data-act="${k}">${stepHtml(step, item.id, { quiet, more: false })}` }; };
  const undo = lastDismissed && lastDismissed.id === id ? `<p class="sg-undo small" role="status">Dismissed: ${esc(sgTitle(lastDismissed.s, name))}. <button type="button" class="linkbtn sg-undob">Undo</button></p>` : '';
  const sug = (s, k) => { const { step, html } = act(acts[k], k), found = findingHref(s.issue); return `<li class="sg-item lv-${s.level || 'watch'}" data-sg="${k}"><p class="sg-t"><b>${esc(sgTitle(s, name))}</b>${s.level ? ` <span class="lvl ${s.level}">${mark(s.level)} ${LEVEL[s.level]}</span>` : ''}</p>
${s.action ? `<p class="small">${esc(s.action)}</p>` : ''}${s.detail ? `<p class="small muted">${esc(s.detail)}</p>` : ''}
${html}<button type="button" class="quiet sg-no" data-sgno="${k}">Dismiss</button>${found && step.href !== found ? `<a class="sg-find small" href="${esc(found)}">Open the finding</a>` : ''}</div></li>`; };
  const task = (t, k) => `<li class="sg-item sg-open"><p class="sg-t"><b>${esc(sgTitle(t, name))}</b> <span class="small muted">Being looked into</span></p>
<p class="small muted">Task opened by ${esc(t.by || 'someone')}, ${esc(when(t.at * 1000))}. ${t.owner ? `Owner: ${esc(t.owner)}.` : 'No owner yet.'} <a href="#/tasks">Open Tasks</a></p>${act(acts[v.pending.length + k], v.pending.length + k).html}</div></li>`;
  const none = kit.agentOff ? 'George is paused, so nothing is suggested here.' : v.open.length || v.pending.length ? '' : 'Nothing to suggest. Every check on it is at its normal or already decided.';
  // Drawn before the return, so the first of them in the list is the one that is solid.
  const list = [...v.pending.map(sug), ...v.open.map(task)].join('');
  return { v, items: acts, html: `<section class="sg" aria-labelledby="sgH"><h2 class="ws-h2" id="sgH" tabindex="-1">What George suggests</h2>
<p class="small muted">Approving makes a task for a person, listed on Tasks. Nothing is sent to the ${noun}.</p>${undo}
${list ? `<ul class="sg-list">${list}</ul>` : ''}${none ? `<p class="muted">${none}</p>` : ''}${findingsLine(id, noun)}</section>` };
}
function bindSuggest(id, { v }, redraw) {
  const box = document.querySelector('.sg'); if (!box) return;
  const again = ifHere(redraw), save = (change, note) => saveList(state.data, 'work', change, note);
  box.querySelectorAll('.sg-acts button[data-next]').forEach(b => b.onclick = async () => {
    // The row's item as this press finds it. Two tasks on one problem share its id, so the row is found by its place.
    if (!await pressStep(suggestBlock(id).items[+b.closest('.sg-acts').dataset.act], b, () => { lastDismissed = null; return redraw(); })) return;
    (document.querySelector('.sg .nstep:is(a, button)') || document.querySelector('.sg h2'))?.focus({ preventScroll: true }); });
  box.querySelectorAll('[data-sgno]').forEach(b => b.onclick = () => { const k = b.dataset.sgno, s = v.pending[+k], li = b.closest('.sg-item');
    li.querySelector('.sg-acts').outerHTML = `<form class="sg-form"><fieldset><legend class="small">Why dismiss it?</legend>${['Already handled', 'Not a problem here', 'Not now'].map((w, j) => `<label class="sg-r"><input type="radio" name="sgR${k}" value="${w}"${j ? '' : ' checked'}> ${w}</label>`).join('')}
<label class="sg-r"><input type="radio" name="sgR${k}" value=""> Something else</label><input class="sg-other" maxlength="160" aria-label="Your reason" placeholder="Your reason"></fieldset><div class="sg-acts"><button type="submit" class="secondary sg-no">Dismiss</button><button type="button" class="quiet sg-cancel">Cancel</button></div></form>`;
    const f = li.querySelector('.sg-form'); f.querySelector('input[type=radio]').focus();
    f.querySelector('.sg-cancel').onclick = () => redraw();
    f.onsubmit = e => { e.preventDefault(); const pick = f.querySelector('input[type=radio]:checked')?.value, reason = (pick || f.querySelector('.sg-other').value || 'Something else').trim();
      busy(f.querySelector('[type=submit]'), async () => { try { await save(l => dismissWork(l, s, { by: myName(), now: nowS(), reason }), `Dismissed a suggestion: ${named(s)} (${reason})`.slice(0, 120)); } catch (er) { say(er.message, true); return; }
        lastDismissed = { id, s }; again(); document.querySelector('.sg-undob')?.focus(); }); }; });
  const u = box.querySelector('.sg-undob');
  if (u) u.onclick = () => { const s = lastDismissed.s; busy(u, async () => { await save(l => bringBack(l, s.key), `Brought back the suggestion ${named(s)}`.slice(0, 120)); lastDismissed = null; say('Brought back.'); again(); }); };
}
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
  const totals = of => rows.length > 1 ? `<tr class="tot"><td>All robots</td>${weeks.map(w => `<td>${of(w)}</td>`).join('')}</tr>` : '';
  return `<h2 id="weeks" class="sect">Week by week</h2>
<p>This week's goals, then parts, stops and each robot's status over the last ${weeks.length} weeks. Each week ends on the same weekday as the latest data.</p>
${weeksGoals()}
<h2>Parts made</h2>
${rows.length > 1 ? `<p>Counted from each robot's cycles, so a part that passes through two robots counts at each. The line's own output is on the Line page.</p>` : ''}
<div class="charts">${chart(rows.length > 1 ? 'Parts through all the robots each week' : 'Parts each week', 'parts', pts('parts'), null, { fromZero: true, span: 'One point a week' })}</div>
<div class="tablewrap"><table class="hist">${head}${robotRows('parts', v => Math.round(v).toLocaleString('en-IE'))}
${totals(w => w.parts.toLocaleString('en-IE'))}</table></div>
<h2>Safety stops</h2>
<div class="charts">${chart('Protective, safeguard and emergency stops each week', 'stops', pts('stops'), null, { fromZero: true, span: 'One point a week' })}</div>
<div class="tablewrap"><table class="hist">${head}${robotRows('stops', v => String(v))}
${totals(w => w.stops)}</table></div>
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
// The trial is the first four weeks; the scorecard is the owner's page until a week after it, then the monthly summary.
const inTrial = () => { const t = trialData(); return !!t && t.days < 35; };
function trialPage() {
  const score = trialData(siteFindings().trial.findings);
  if (!score) return page('<p><a href="#/reports">Back to reports</a></p><h1>Trial scorecard</h1><p>No data yet. The scorecard starts with the first hourly summary.</p>', 'reports');
  page(`<p><a href="#/reports">Back to reports</a></p><h1>Trial scorecard</h1>
<p class="lead">What Halberd found since it started, what your team explained, and the last week against the first. Print it, or save it as a PDF for whoever decides on keeping Halberd.</p>
<p><a href="#/dashboards/pilot">Open the pilot report</a>: what the four weeks found, did and proved, with the factory's answers, on one or two pages.</p>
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
${e.facts.noPlan ? `<dt>Hours read</dt><dd>${num(e.facts.clockHours)}</dd>` : `<dt>Planned hours</dt><dd>${e.facts.plannedHours}</dd>`}<dt>Hours producing</dt><dd>${(Math.round(e.facts.producingHours * 10) / 10).toLocaleString('en-IE')}</dd>
<dt>Cycles</dt><dd>${e.facts.cycles.toLocaleString('en-IE')}</dd><dt>Safety stops</dt><dd>${e.facts.stops}</dd><dt>Program stops</dt><dd>${e.facts.programStops}</dd></dl>
<h3 class="minih">The surprising number</h3><p>${esc(e.surprise)}</p>
<p class="small muted cardfoot">${e.window.kind === 'hours' ? 'There is no full shift yet, so this covers the hours so far. Wait for the first full shift if you can.' : e.window.kind === 'day' ? 'No shifts are set, so this covers the first full day. <a href="#/settings/setShifts">Set your shifts</a> to write it about a shift.' : 'The first full shift after Halberd started reading the robot.'} The sentence is picked by rules: a gap between staffed and unattended shifts first, then stops bunched in two hours, frequent program stops, a stretch standing still, a cycle far from target, and otherwise ${e.facts.noPlan ? 'the time it was producing' : 'uptime'}.</p></div></div>` : '<p>No data from this robot yet.</p>'}`, 'reports');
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
    try { await refreshSite(state.data); useData(state.data); if (location.hash.startsWith('#/tv')) tvRender(); } catch { /* keep the last board; try again next time */ }
  }, 5 * 60e3);
}

// The Line page needs two robots or more: with one, where the time went is on that robot's own page.
const wentWhere = () => !state.robots.length ? 'Halberd' : state.robots.length === 1 ? `<a href="#/robot/${encodeURIComponent(state.robots[0].serial)}/energy">The robot's own page</a>` : 'The Line page';
function whyPage(serial) {
  const list = serial ? state.robots.filter(r => r.serial === serial) : state.robots, tz = state.site.timezone;
  const span = f => `${new Date(f * 1000).toLocaleString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}, ${new Date(f * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' })} to ${new Date((f + 3600) * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' })}`;
  let open = 0;
  const parts = list.map(r => {
    const given = state.data.settings.reasons?.[r.serial] || {}, all = whyHours(r), todo = all.filter(h => given[h.from] == null);
    open += todo.length;
    const rows = (state.whyAll ? all : todo).slice(0, 30);
    return `<section class="whyrobot"><h2>${esc(nameOf(r))}</h2>
<p class="small muted">${!all.length ? 'No hour this week lost 10 minutes or more.' : todo.length ? `${todo.length} of ${all.length} ${all.length === 1 ? 'hour' : 'hours'} that lost time still ${todo.length === 1 ? 'needs' : 'need'} a reason.` : all.length === 1 ? 'The one hour that lost time has a reason.' : `All ${all.length} hours that lost time have a reason.`}</p>
${rows.length ? `<ul class="whylist">${rows.map(h => { const g = given[h.from];
  return `<li><div class="whyt"><b>${esc(span(h.from))}</b><span>${Math.round(h.lostS / 60)} min not running</span></div>
<div class="seg" role="group" aria-label="Why ${esc(nameOf(r))} wasn't running, ${esc(span(h.from))}">${REASONS.map((x, k) =>
  `<button type="button" class="secondary" data-s="${esc(r.serial)}" data-h="${h.from}" data-k="${k}" aria-pressed="${g === k}">${x}</button>`).join('')}</div></li>`; }).join('')}</ul>` : ''}</section>`; }).join('');
  page(`<h1>Why the program stopped</h1>
<p class="lead">The monitor sees when a robot's program stops, not why. Tap a reason for each hour that lost 10 minutes or more. ${wentWhere()} then shows where the time went.</p>
<p class="small">Keep this page open on a phone or tablet at the cell${state.robots.length > 1 ? `, one robot at a time: ${state.robots.map(r => `<a href="#/why/${encodeURIComponent(r.serial)}">${esc(nameOf(r))}</a>`).join(', ')}` : ''}.${serial && state.robots.length > 1 ? ' <a href="#/why">All robots</a>.' : ''}</p>
<label class="check"><input type="checkbox" id="whyAll"${state.whyAll ? ' checked' : ''}> Show hours already given a reason</label>
${!open && !state.whyAll ? '<p class="result">Nothing left to give a reason for this week.</p>' : ''}
${parts}`, 'line', '', '.whylist');
  $('whyAll').onchange = e => { state.whyAll = e.target.checked; whyPage(serial); };
  document.querySelectorAll('.whylist .seg button').forEach(b => b.onclick = () => busy(b, async () => {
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
  const { rows, line, bn } = shellData(), { one, profiles } = line, since = dataEnd() - 14 * 86400, last = profiles.at(-1), n0 = v => Math.round(v).toLocaleString('en-IE');
  const weekH = s.hoursPerWeek || Math.round(last.onHours / line.weeks) || 40, inSet = '<a href="#/settings/setOutput">Settings</a>', did = profiles.map(p => n0(p.week));
  const opts = () => ({ hoursPerWeek: +$('lHours')?.value || weekH, eurPerPart: !$('lEur') || $('lEur').value === '' ? null : +$('lEur').value });
  // Which it is comes from Settings, or else from the counts; either way the page says so.
  const apart = s.flow === 'cells' ? `${inSet} says that these robots work as separate cells, so each is read on its own.`
    : `These robots did different numbers of cycles in the last 7 days (${did.slice(0, -1).join(', ')} and ${did.at(-1)}), so each is read as a cell of its own. If every part passes through all of them, say so in ${inSet}.`;
  page(`<h1>${isPlan ? 'Plan' : 'Line'}</h1>
<p class="lead">${isPlan ? `Try a change before making it, or a new robot before buying it. ${one ? 'What the line makes is counted; what a change adds is simulated from each robot\'s real cycle times and stops over the last two weeks.' : ''}` : one ? `The robots in the order parts pass through them, from their real cycle times and stops over the last two weeks. Change the order in ${inSet}.` : 'What each robot did over the last two weeks, and which has the least spare time.'}</p>
${one ? '' : `<p>${apart}</p>`}
${one || isPlan ? `<div class="row inputs">${one ? `<label>Hours the line runs a week <input id="lHours" type="number" min="1" max="168" value="${weekH}"></label>` : ''}
<label>Value of a part, € <input id="lEur" type="number" min="0" step="0.1" value="${s.eurPerPart ?? ''}"></label></div>` : ''}
${isPlan ? '' : `<div id="lineToday"></div>
<h2>${floorName(rows, line)}, by measure</h2>
<p>The plan coloured by one measure at a time. Select a cell to open it on the Robots page.</p>
<div id="floorPlan"></div>
${lineTimeline()}
${lineInsights()}`}
${isPlan ? `<h2>What if</h2>
<p>${one ? 'Try a change before making it. The same simulation, run with and without it.' : 'Try a change before making it. Each is worked out at its own cell, from what that robot did in the last 7 days.'}</p>
<form id="whatIf" class="row inputs">
  <label>Change <select name="kind" id="wiKind"><option value="parallel">Add a second robot at</option><option value="speed">Speed up</option><option value="hours">Run more hours a week${one ? '' : ' at'}</option><option value="fix">Fix the repeated stops at</option>${one ? '<option value="remove">See the most a change can add at</option>' : ''}</select></label>
  <label id="wiStation">${one ? 'Station' : 'Cell'} <select name="station">${profiles.map(x => `<option${bn?.station === x.name ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
  <label id="wiBy" hidden><span id="wiUnit">By, %</span> <input name="value" type="number" step="1" min="1" value="10"></label>
  <button>Try it</button>
</form>
<div id="whatIfOut"></div>
<h2>Plan a new cell</h2>
<p>Try a Universal Robots arm here before buying it: reach, payload, cycle time from the maker's data, and what it does to the output. Positions are in mm from the robot's base. Add the machine's own time for each part, if the robot waits for one.</p>
<form id="plan" class="planform">
  <div class="row inputs"><label>Robot <select name="model">${Object.keys(UR_MODELS).map(m => `<option${m === 'UR10e' ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
  <label>Payload with gripper, kg <input name="payload" type="number" min="0" step="0.1" value="6"></label>
  <label>Machine time a part, s <input name="machine" type="number" min="0" step="1" value="50"></label>
  <label>It replaces <select name="replace">${profiles.map(x => `<option>${esc(x.name)}</option>`).join('')}</select></label></div>
  <label>Points it visits, one a line: name, x, y, z <textarea name="points" rows="4">pick, 650, 200, 100
machine door, 350, -600, 400
place, -400, 550, 80</textarea></label>
  <div><button>Plan it</button></div>
</form>
<div id="planOut"></div>
<p class="muted">Joint speeds and reach are from Universal Robots' data sheets as Halberd last read them: check against the current sheet before ordering. A prediction is only trusted to within 10%.</p>` : ''}`, tab);
  const heldTip = b => `<b class="tiph">Why this ${one ? 'station' : 'one'}</b><dl class="tipkv">${profiles.map(p => `<dt>${esc(p.name)} running</dt><dd>${pc(p.busyShare)}</dd>`).join('')}</dl><p class="muted">Share of the time each was switched on over the last two weeks. ${one ? 'The busiest sets the pace for the rest.' : 'The busiest has the least room for more work.'}</p>`;
  const stopsWk = p => (p.stopsPerHour * p.producingHours / line.weeks).toFixed(1), mark1 = p => bn?.station === p.name ? ` <span class="lvl watch">${mark('watch')} ${one ? 'Holds the line up' : 'Least spare time'}</span>` : '';
  const today = () => {
    if (!one) { $('lineToday').innerHTML = `<h2>The last 7 days</h2>
<div class="figrow">${bn ? `${figure('tipLineHeld', 'Least spare time', esc(bn.station), heldTip(bn))}${figure('tipLineRuns', 'It runs', `${pc(bn.busyShare)} of its time on`, heldTip(bn))}` : ''}</div>
<div class="tablewrap"><table class="stack-sm"><tr><th>Cell</th><th>Median cycle</th><th>Cycles, 7 days</th><th>Stops a week</th><th>While switched on, last two weeks</th></tr>
${profiles.map(p => `<tr><td>${esc(p.name)}${mark1(p)}</td><td class="num">${p.cycleSeconds?.toFixed(1) ?? 'n/a'} s</td><td class="num">${n0(p.week)}</td><td class="num">${stopsWk(p)}</td>
<td><div class="bar" role="img" aria-label="Running ${pc(p.busyShare)}, standing still ${pc(1 - p.busyShare)}"><span class="busy" style="width:${p.busyShare * 100}%"></span></div>
<span class="small muted">Running ${pc(p.busyShare)}, standing still ${pc(1 - p.busyShare)}</span></td></tr>`).join('')}
</table></div>`; return; }
    const o = opts(), parts = madeBy(line) * o.hoursPerWeek / weekH, extra = bn ? parts * bn.gain : 0, sim = simulate(asLine(profiles, line), { hours: 40 }), all = last.cycles.length * line.partsPerCycle;
    // A robot that takes several parts at a time does fewer cycles than the line makes parts.
    const each = p => { const k = all / p.cycles.length, r = Math.round(k); return k < 1.15 && k > 0.87 ? '' : `<br><span class="small muted">about ${r && Math.abs(k - r) < 0.1 * r ? r : k.toFixed(1)} parts a cycle</span>`; };
    $('lineToday').innerHTML = `<h2>This week</h2>
<div class="figrow">${figure('tipLineParts', 'Parts a week', n0(parts), `<b class="tiph">How this was worked out</b><p>Counted at ${esc(last.name)}, the last robot on the line, over the last 7 days${o.hoursPerWeek === weekH ? '' : `, for ${o.hoursPerWeek} hours instead of ${weekH}`}.</p>`)}
${bn ? figure('tipLineHeld', 'Held up by', esc(bn.station), heldTip(bn)) : ''}
${bn ? figure('tipLineMore', 'Bringing it level', `+${n0(extra)} a week`, `<b class="tiph">What leveling it would add</b><p>Parts a week if ${esc(bn.station)} kept up with ${esc(bn.next)}.</p>${o.eurPerPart != null ? `<dl class="tipkv"><dt>Worth a week</dt><dd>${eur(extra * o.eurPerPart)}</dd></dl>` : '<p class="muted">Add the value of a part above to see it in euro.</p>'}`) : ''}</div>
<div class="tablewrap"><table class="stack-sm"><tr><th>Station</th><th>Median cycle</th><th>Stops a week</th><th>Its time, simulated</th></tr>
${profiles.map((p, k) => { const x = sim.stations[k]; return `<tr><td>${esc(p.name)}${mark1(p)}</td><td class="num">${p.cycleSeconds?.toFixed(1) ?? 'n/a'} s${each(p)}</td><td class="num">${stopsWk(p)}</td>
<td><div class="bar" role="img" aria-label="Busy ${pc(x.busy)}, waiting for parts ${pc(x.starved)}, blocked ${pc(x.blocked)}"><span class="busy" style="width:${x.busy * 100}%"></span><span class="starved" style="width:${x.starved * 100}%"></span><span class="blocked" style="width:${x.blocked * 100}%"></span></div>
<span class="small muted">Busy ${pc(x.busy)}, waiting for parts ${pc(x.starved)}, blocked by the next ${pc(x.blocked)}</span></td></tr>`; }).join('')}
</table></div>`;
  };
  if (!isPlan) { if (one) $('lHours').oninput = $('lEur').oninput = today;
  today();
  const p = planHtml(rows, { bn, line, href: r => `#/robots/${encodeURIComponent(r.serial)}` }); $('floorPlan').innerHTML = p.html; p.wire(); return; }
  // The form asks only for what the chosen change needs: a percentage to speed up, hours to add, a station to change.
  const wiShape = () => { const k = $('wiKind').value;
    $('wiBy').hidden = !['speed', 'hours'].includes(k); $('wiStation').hidden = one && k === 'hours';
    $('wiUnit').textContent = k === 'hours' ? 'More hours a week' : 'Faster by, %'; };
  $('wiKind').onchange = wiShape; wiShape();
  // What a change adds, in the line's parts or in the cycles of the one cell. digits: how fine the share is told.
  const adds = (w, digits = 0) => { const unit = w.unit === 'part' ? 'parts' : 'cycles', plus = v => `${v >= 0 ? '+' : ''}${v}`;
    if (one && w.share < 0.005 && !digits) return `almost nothing, because ${esc(bn.station)} sets the pace.`;
    return `${w.upTo ? 'up to ' : ''}${plus(n0(w.extra))} ${unit} a week${one ? '' : ' at that cell'} (${plus((w.share * 100).toFixed(digits))}%)${w.upTo ? ', if there is work for them' : ''}${w.eurPerWeek != null ? `, ${eur(w.eurPerWeek)} a week` : ''}.${w.next ? ` ${w.next.name === w.at ? 'It would still set' : `After that ${esc(w.next.name)} sets`} the pace.` : ''}`; };
  $('whatIf').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target), v = +f.get('value') || 0, st = f.get('station'), kind = f.get('kind');
    if (kind === 'fix') return fixWhatIf(st);
    const change = { parallel: { station: st, parallel: 2 }, speed: { station: st, speed: 1 + v / 100 }, hours: { ...(one ? {} : { station: st }), moreHours: v }, remove: { remove: st } }[kind], w = tryChange(line, change, opts());
    const words = { parallel: `A second robot at ${st}`, speed: `${st} ${v}% faster`, hours: `${v} more hours a week${one ? '' : ` at ${st}`}`, remove: `If ${st} never held the line up` }[kind];
    // Simulating the line without a station is the same as that station taking no time and never stopping: a ceiling
    // on what any change there can add, not a line that makes finished parts without it.
    $('whatIfOut').innerHTML = `<p class="result"><b>${esc(words)}:</b> ${kind === 'remove' && w.share >= 0.005 ? 'up to ' : ''}${adds(w)}${kind === 'remove' ? ' That is the most any change at this station can add; a real one adds less.' : ''}</p>`; };
  // Fixing a repeated stop cause gives back only the time those stops actually lost, measured from each stop to the
  // robot producing again (a minute is counted for a stop that took longer to restart).
  const fixWhatIf = st => {
    const k = profiles.findIndex(x => x.name === st), r = state.robots[k], station = profiles[k];
    const rs = repeatedStops(r.events.filter(e => e.at >= since).map(stopStory));
    if (!rs) { $('whatIfOut').innerHTML = `<p class="result">${esc(st)} has no stop cause that repeated in the last two weeks, so there is no fix to try here.</p>`; return; }
    const lost = rs.stops.reduce((t, x) => t + (x.seconds ?? 60), 0), long = rs.stops.some(x => x.seconds == null);
    const w = tryChange(line, { station: st, lessDownS: station.producingHours ? lost / station.producingHours : 0 }, opts());
    const mins = lost < 90 ? `${Math.round(lost)} seconds` : `${Math.round(lost / 60)} minutes`;
    $('whatIfOut').innerHTML = `<p class="result"><b>Fixing ${esc(rs.cause)} at ${esc(st)}:</b> ${adds(w, 1)}</p>
<p class="muted">${rs.stops.length} stops with that cause in the last two weeks lost about ${mins} in all${long ? ', counting a minute for each one that took longer to restart' : ''}.${w.share < 0.005 ? ` They cost little time: the reason to fix them is what causes them${/current/.test(rs.cause) ? ', a collision or a jam,' : ''} not output.` : ''}</p>`;
  };
  $('plan').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
    try {
      const points = String(f.get('points')).split('\n').map(l => l.split(',').map(x => x.trim())).filter(p => p[0]).map(([name, x, y, z], i) => {
        if ([x, y].some(v => v === undefined || Number.isNaN(+v))) throw new Error(`Point ${i + 1}: write it as name, x, y, z in mm`); return { name, x: +x, y: +y, z: +z || 0 }; });
      if (points.length < 2) throw new Error('Give at least two points');
      const p = planCell(f.get('model'), points, { payloadKg: +f.get('payload') || 0 });
      const machine = +f.get('machine') || 0, arm = p.cycleSeconds;   // the machine's own time adds to the arm's moves
      p.cycleSeconds += machine; p.range = p.range.map(x => x + machine);
      const t = tryPlanned(line, p, { replace: f.get('replace'), eurPerPart: opts().eurPerPart }), pct = `${t.share >= 0 ? '+' : ''}${Math.round(t.share * 100)}%`;
      $('planOut').innerHTML = `<p class="result"><b>${esc(p.model)}:</b> cycle about ${p.cycleSeconds.toFixed(1)} s (${p.range[0].toFixed(1)} to ${p.range[1].toFixed(1)} s), of which the arm's moves take ${arm.toFixed(1)} s.
${p.payloadOk ? 'Payload is within its limit.' : '<span class="lvl act">Payload is over its limit.</span>'}
${p.unreachable.length ? `<span class="lvl act">Out of comfortable reach (${p.reachMm} mm): ${esc(p.unreachable.join(', '))}.</span>` : `Every point is within reach (${p.reachMm} mm).`}
In place of ${esc(f.get('replace'))}, ${one ? 'the line' : 'that cell'} would ${t.unit === 'part' ? 'make' : 'do'} about ${n0(t.before + t.extra)} ${t.unit}s a week instead of ${n0(t.before)} (${pct})${t.eurPerWeek != null ? `, ${eur(t.eurPerWeek)} a week` : ''}.</p>`;
    } catch (err) { $('planOut').innerHTML = `<p class="msg bad">${esc(err.message)}</p>`; } };
}

// ---- Parts and quality -----------------------------------------------------------------------------------------------
let partsResult = null;
function partsPage() {
  const d = state.data, blob = t => URL.createObjectURL(new Blob([t], { type: 'text/csv' }));
  page(`<figure class="side-art"><img src="../img/drawn/rack-simready.svg" alt="" width="760" height="878" loading="lazy"><figcaption>Drawn from <a href="https://huggingface.co/datasets/nvidia/simready-assets">NVIDIA SimReady Assets</a>, CC BY 4.0, redrawn as line art.</figcaption></figure>
<h1>Parts and quality</h1>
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
${d.demo || d.keeps ? '<p class="small">A trace here isn\'t kept. <a href="#/quality/read">Keep inspection results by order on Quality</a>.</p>' : ''}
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
  const m = x.title.match(/serial (\S+)/);
  return m ? m[1] : state.robots.length === 1 ? state.robots[0].serial : null;
}

// A list page: search, filters, newest first by default, pages of 10 (pagination always shows)
const reportsView = { q: '', week: '', robot: '', asc: false, page: 1 };
function reportsPage() {
  const all = state.data.reports, v = reportsView, PER = 10;
  const weeks = [...new Set(all.map(r => r.week_ending))].sort().reverse();
  page(`<h1>Reports</h1>
<p class="lead">One report a robot a week: findings against its normal, production by shift, wear, energy and stops. ${state.data.demo ? 'In the demo they are made in your browser from the simulated data.' : 'Share one with your integrator through a private link that expires.'}</p>
<div class="printset"><a class="printcard" href="#/dashboards/pilot"><b>Pilot report</b><span>What the trial found, what your team said, what was repaired and whether it held. To print.</span></a>
<a class="printcard" href="#/handover"><b>Shift handover sheet</b><span>One page for the next shift: what needs looking at and the stops.</span></a>
${inTrial() ? '<a class="printcard" href="#/dayone"><b>Day 1 email</b><span>The first full shift written up for your trial contact, with the most surprising number picked out.</span></a>' : ''}
${inTrial() ? '<a class="printcard" href="#/trial"><b>Trial scorecard</b><span>For whoever decides on keeping Halberd: what it found since it started, and the last week against the first.</span></a>'
  : '<a class="printcard" href="#/month"><b>Monthly summary</b><span>One page for the owner: four weeks of output and what the lost time cost.</span></a>'}
<a class="printcard" href="#" id="svcAll"><b>Service dates</b><span>A calendar file with when each robot's next service falls due, by hours switched on, months or cycles.</span></a>
<a class="printcard" href="#/shifts"><b>Shift sign-offs</b><span>The team's count of good parts and scrap for each shift, against the robot's count, as CSV.</span></a>
<a class="printcard" href="#/scorecard"><b>Scorecard</b><span>Output, uptime, OEE, downtime cost and utilisation for the factory and each robot, with how each is worked out.</span></a>
<a class="printcard" href="#/explore"><b>Explore</b><span>Any measure for any robots by hour, day, shift or week, with how it is worked out. Save views and download as CSV.</span></a>
<a class="printcard" href="#" id="hoursCsv"><b>Every hour as CSV</b><span>Each robot's hours: time switched on, producing, cycles, stops, energy and program. For Excel or a BI tool.</span></a></div>
<div class="listbar">
  <label class="search"><span>Search</span><input id="repQ" type="search" placeholder="Robot or report name" value="${esc(v.q)}" aria-keyshortcuts="/"></label>
  ${state.robots.length > 1 ? `<label class="filter"><span>Robot</span><select id="repRobot"><option value="">All robots</option>${state.robots.map(r => `<option value="${esc(r.serial)}"${r.serial === v.robot ? ' selected' : ''}>${esc(nameOf(r))}</option>`).join('')}</select></label>` : ''}
  <label class="filter"><span>Week to</span><select id="repWeek"><option value="">All weeks</option>${weeks.map(w => `<option value="${esc(w)}"${w === v.week ? ' selected' : ''}>${esc(isoDay(w))}</option>`).join('')}</select></label>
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
    $('repChips').innerHTML = (v.week ? `<button type="button" class="chip" id="repClear">Week to ${esc(isoDay(v.week))} <span aria-hidden="true">×</span><span class="vh">Remove filter</span></button>` : '')
      + (rb ? `<button type="button" class="chip" id="repClearRobot">${esc(nameOf(rb))} <span aria-hidden="true">×</span><span class="vh">Remove filter</span></button>` : '');
    if ($('repClear')) $('repClear').onclick = () => { v.week = ''; $('repWeek').value = ''; v.page = 1; draw(); };
    if ($('repClearRobot')) $('repClearRobot').onclick = () => { v.robot = ''; $('repRobot').value = ''; v.page = 1; draw(); };
    const sortBtn = `<button type="button" class="sortBtn" id="repSort" aria-label="Week to, sorted ${v.asc ? 'oldest' : 'newest'} first. Change order">Week to <span aria-hidden="true">${v.asc ? '↑' : '↓'}</span></button>`;
    $('repTable').innerHTML = `<div class="tablewrap"><table><thead><tr><th aria-sort="${v.asc ? 'ascending' : 'descending'}">${sortBtn}</th><th>Robot</th></tr></thead><tbody>${
      shown.length ? shown.map(r => `<tr><td>${esc(isoDay(r.week_ending))}${r.soFar ? ', so far' : ''}</td><td><a class="rowlink" href="#/report/${encodeURIComponent(r.id)}">${esc(robotName(r))}</a></td></tr>`).join('')
      : `<tr><td colspan="2" class="emptyrow">${all.length ? 'No reports match. <button type="button" class="linkbtn" id="repReset">Clear search and filter</button>'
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
let reportId = null;
async function reportPage(id) {
  const r = state.data.reports.find(x => String(x.id) === id);
  if (!r) return page('<p>That report isn\'t available. <a href="#/reports">All reports</a></p>', 'reports');
  reportId = r.id;
  page(`<p><a href="#/reports">All reports</a></p><h1>${esc(r.title)}</h1><p class="muted">${r.soFar ? `The 7 days to ${esc(isoDay(r.week_ending))}, the same week the robot pages show. It changes as data arrives; the full weekly report follows when the week ends.` : `Week to ${esc(isoDay(r.week_ending))}`}</p>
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
  let s = state.data.settings;   // what the form shows; after each save here, what it saved, so another page's change is not taken for its own
  const shifts = [...(s.shifts || []), {}, {}, {}, {}].slice(0, 4), spares = [...(s.spares || []), {}, {}, {}].slice(0, 3);
  const hourOpts = v => (v ? '' : '<option value="" selected>--:--</option>') + Array.from({ length: 25 }, (_, h) => { const t = `${String(h).padStart(2, '0')}:00`; return `<option${t === v ? ' selected' : ''}>${t}</option>`; }).join('');
  const order = state.robots.map(r => r.serial);
  page(`<h1>Settings</h1>
<p class="lead">What the analysis needs to know about your site. ${state.data.demo ? 'In the demo, changes last until you reload the page.' : 'Saved for everyone on this site.'}</p>
${setupCheck(s)}
<p class="small">New here? <a href="#/profit/setup">Fill the money figures on one short form</a>.</p>
<div class="setgrid"><nav class="setnav" aria-label="Settings sections"><a href="#/settings" data-to="setShifts">Shifts</a><a href="#/settings" data-to="setOutput">Output and cost</a><a href="#/settings" data-to="setCosts">Robot costs</a><a href="#/settings" data-to="setRobots">Robots and line order</a><a href="#/settings" data-to="setSpares">Spare parts</a><a href="#/settings" data-to="setAlert">Alert email</a><a href="#/settings" data-to="setHooks">Chat and work orders</a><a href="#/settings" data-to="setApi">API keys</a><a href="#/settings" data-to="setActivity">Activity</a><a href="#/connect">Connect a robot</a></nav>
<div class="setmain"><form id="settingsForm">
<h2 id="setShifts">Shifts</h2>
<p class="muted">Times on the hour, in the factory's time. A shift can run past midnight. Leave a row's name empty to drop it. The hours in your shifts, on their working days, are the planned hours that uptime and OEE are measured against; until you set shifts, they are the hours each robot usually runs.</p>
<div class="tablewrap"><table class="stack-sm"><tr><th>Name</th><th>From</th><th>To</th><th>Working days</th><th>No one on the floor</th></tr>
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
<label>The robots work as <select name="flow" aria-describedby="flowNote">${[['', 'Work it out from their counts'], ['line', 'One line: parts pass through every robot'], ['cells', 'Separate cells']].map(([v, t]) => `<option value="${v}"${(s.flow || '') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
<label>Service every, hours switched on <input name="serviceEvery" type="number" min="0" step="1" value="${s.service?.everyHours ?? ''}" aria-describedby="svcNote"></label>
<label>Service every, months <input name="serviceMonths" type="number" min="0" step="1" value="${s.service?.everyMonths ?? ''}" aria-describedby="svcNote"></label>
<label>Service every, cycles <input name="serviceCycles" type="number" min="0" step="1" value="${s.service?.everyCycles ?? ''}" aria-describedby="svcNote"></label>
</div>
<p id="stopNote" class="small muted fnote"><b>An hour of stopped line:</b> your own figure for lost output, idle staff and late orders. Downtime cost uses it; without it, Halberd counts the parts not made at the value of a part.</p>
<p id="flowNote" class="small muted fnote"><b>The robots work as:</b> on one line the slowest robot sets the pace for the others, so a change is worked out for the whole line. In separate cells it is worked out where it is made.</p>
<p id="svcNote" class="small muted fnote"><b>Service every:</b> from your integrator's or Universal Robots' maintenance plan. Fill in any of hours, months or cycles; the one that falls first counts. Leave them empty if you don't service by them.</p>
<h2 id="setCosts">Robot costs</h2>
<p class="muted">What your robots cost, for Financials and for George's answers. Empty fields use the typical figure shown. Your accountant or the robot's invoice has these.</p>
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
<p class="small muted">Every member of this site can read these addresses.</p>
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
    for (let i = r.hours.length - 1; i >= 0 && !mail; i--) { mail = alertEmail(r.hours[i], state.data.name, nameOf(r)); if (mail) hour = r.hours[i]; }
    $('alertOut').innerHTML = mail ? `<div class="mailprev" aria-label="Alert email preview"><p class="small muted">Subject</p><p class="mailsubj">${esc(mail.subject)}</p><pre>${esc(mail.text)}</pre></div>
<p class="muted small">From the readings for the hour starting ${esc(when(Date.parse(hour.periodFrom)))}.${state.data.demo ? ' In the demo, nothing is sent.' : ''}</p>`
      : `<p class="muted">None of ${esc(nameOf(r))}'s hourly readings would have sent an alert yet.${lvlOf(analysis(r)) === 'act' ? ` Its Act now this week comes from the weekly check of repeated stops, which doesn't send an email: alerts go out on one hour's readings.` : ''}</p>`; };
  if ($('alertRobot')) { $('alertRobot').onchange = alertShow; alertShow(); }
  // Until Halberd's own sending domain is verified in Resend, alert emails can't reach customer addresses. Say so.
  if (!state.data.demo && $('emailReady')) rpc('monitor_email_ready').then(ok => { const el = $('emailReady'); if (!el || ok) return;
    el.textContent = 'Alert emails are not on yet: Halberd is still setting up the address they come from. Until then the same alerts show on the Overview and under Tasks, and chat alerts, below, reach you directly.'; el.hidden = false; }, () => {});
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
    busy(e.currentTarget, async () => { await saveSettings(state.data, { ...state.data.settings, hooks }); s = { ...s, hooks }; await logActivity(state.data, 'Changed where alerts go');
      const n = await testHooks(state.data); say(n ? `Test sent to ${n === 2 ? 'the chat channel and the work order webhook' : hooks.chat ? 'the chat channel' : 'the work order webhook'}. The addresses are saved.` : 'Nothing was sent. Check the addresses and try again.', !n); });
  };
  document.querySelectorAll('.setnav a[data-to], .setcheck a[data-to]').forEach(a => a.onclick = e => { e.preventDefault(); $(a.dataset.to).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
  if (to && /^set[A-Z]\w+$/.test(to) && $(to)) requestAnimationFrame(() => $(to).scrollIntoView());
  if (!state.data.demo) {
    const when2 = t => t ? when(Date.parse(t)) : 'never';
    const listKeys = async () => { try { const keys = await listApiKeys(state.data); if (!$('apiList')) return;   // they left Settings before the keys came
      $('apiList').innerHTML = keys.length ? `<div class="tablewrap"><table class="stack-sm"><tr><th>Name</th><th>Can</th><th>Starts</th><th>Made</th><th>Last used</th><th></th></tr>
${keys.map(k => `<tr><td data-label="Name">${esc(k.name)}</td><td data-label="Can">${k.scope === 'write' ? 'Read and write' : 'Read'}</td><td class="num" data-label="Starts"><code>${esc(k.prefix)}…</code></td><td data-label="Made">${esc(when2(k.created_at))}</td><td data-label="Last used">${esc(when2(k.last_used_at))}</td>
<td><button type="button" class="secondary small" data-revoke="${k.id}" data-name="${esc(k.name)}">Revoke</button></td></tr>`).join('')}</table></div>` : '<p class="muted">No keys yet.</p>';
      document.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => { if (!await ask(`Revoke the key "${b.dataset.name}"? Anything using it stops working at once.`, 'Revoke key')) return;
        busy(b, async () => { await revokeApiKey(+b.dataset.revoke); say(`Revoked ${b.dataset.name}.`); await listKeys(); }); });
    } catch (e) { if ($('apiList')) $('apiList').innerHTML = `<p class="muted">Keys couldn't be loaded: ${esc(e.message)}</p>`; } };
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
    { const every = Object.fromEntries([['everyHours', 'serviceEvery'], ['everyMonths', 'serviceMonths'], ['everyCycles', 'serviceCycles']].map(([k, f]) => [k, n(f)]).filter(([, v]) => v > 0)); if (Object.keys(every).length) raw.service = every; else delete raw.service;
      const last = Object.fromEntries(state.robots.map(r => [r.serial, f.get(`rsvc_${r.serial}`)]).filter(([, v]) => /^\d{4}-\d{2}-\d{2}$/.test(v || '')));
      if (Object.keys(last).length) raw.serviceLast = last; else delete raw.serviceLast; }
    if (f.get('flow')) raw.flow = f.get('flow'); else delete raw.flow;
    raw.line = [...state.robots].sort((a, b) => (+f.get(`rpos_${a.serial}`) || 99) - (+f.get(`rpos_${b.serial}`) || 99)).map(r => r.serial);
    for (let k = 0; k < 3; k++) { const joint = f.get(`pj${k}`); if (joint) raw.spares.push({ joint, part: f.get(`pp${k}`).trim() || `${joint} joint drive`, leadTimeWeeks: n(`pl${k}`), priceEur: n(`pe${k}`) }); }
    try { raw.hooks = hooksOf(f); } catch (err) { say(err.message, true); return; }
    if (!raw.hooks) delete raw.hooks;
    busy(e.submitter || $('saveBarSave'), async () => { await saveSettings(state.data, raw, s); s = raw; await logActivity(state.data, 'Saved the settings'); useData(state.data); setDirty(false); say('Settings saved. Every page now uses them.'); });
  };
  const markDirty = () => setDirty(true, () => $('settingsForm').requestSubmit(), () => { setDirty(false); settingsPage(); say('Changes discarded.'); });
  $('settingsForm').addEventListener('input', markDirty); $('settingsForm').addEventListener('change', markDirty);
}
// ---- Connect a robot -------------------------------------------------------------------------------------------------
function connectPage() {
  const signedIn = !!session();
  page(`${state.data ? '<p><a href="#/settings">Back to settings</a></p>' : ''}<h1>Connect a robot</h1>
<p class="lead">A small program on a PC in the factory reads the robot over the network and sends one summary an hour. Nothing is installed on the robot and its program isn't changed.</p>
${chainHtml('')}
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
  const line = (ok, title, text) => `<li class="${ok ? 'ok' : 'wait'}">${mark(ok ? 'ok' : 'todo')}<span><b>${ok ? 'Done' : 'Waiting'}: ${esc(title)}</b>${text ? `<br><span class="muted">${text}</span>` : ''}</span></li>`;
  const c = st.check;
  const checkLine = !c ? line(false, 'setup check', 'Run check.mjs on the factory PC. Its result appears here a few seconds later.')
    : c.ok ? line(true, 'setup check passed', `${esc(ago(c.at))}${c.robot?.model ? `. ${esc(c.robot.model)}${c.robot.serial ? `, serial ${esc(c.robot.serial)}` : ''}` : ''}`)
    : `<li>${mark('act')}<span><b>Setup check found a problem</b><br><span class="muted">${esc(ago(c.at))}. ${(c.steps || []).filter(s => !s.ok).map(s => esc(s.text)).join('; ')}. The check prints what to change on the factory PC.</span></span></li>`;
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
  $('signOut').onclick = e => busy(e.currentTarget, async () => {   // what is still saving needs the sign-in
    if (!await saved()) return say('A change was not saved, so you are still signed in. Save it again, or press Sign out again to leave without it.', true);
    signOut(); location.href = './'; });
  $('deleteAccount').onclick = async e => {
    if (!await ask('Delete your Halberd account? This removes your sign-in and profile and cannot be undone. Your factory\'s robot data stays with your factory.', 'Delete my account')) return;
    busy(e.target, async () => { await rpc('delete_my_account'); signOut(); location.href = './'; });
  };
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

// The shift the latest data falls in ('now', so far) and the last one that ran before it ('prev').
function handoverSpans(site) {
  const ends = state.robots.flatMap(r => r.hours.map(h => Date.parse(h.periodTo || h.periodFrom) / 1000)).filter(Number.isFinite);
  const latest = ends.length ? Math.max(...ends) : Date.now() / 1000, now = shiftSpan(latest, site);
  return { now, prev: lastShift(now.shift ? now.from : latest) || shiftSpan(now.from, site) };
}
function handoverData(which) {
  const { rows, bn } = shellData(), site = state.site;
  const { now, prev } = handoverSpans(site), span = which === 'previous' ? prev : now, { from, to } = span;
  const inShift = h => { const t = Date.parse(h.periodFrom) / 1000; return t >= from && t < to; };
  return {
    site: state.data.name, shift: site.noShifts ? null : span.shift, day: site.noShifts && span.shift ? spanName(span, site) : null, soFar: which !== 'previous', from, to, timezone: site.timezone, demo: !!state.data.demo, learn: learnNote(agentKit().all.rows),
    attention: rows.filter(({ a }) => a?.now && lvlOf(a) !== 'ok').sort((x, y) => ORDER.indexOf(lvlOf(x.a)) - ORDER.indexOf(lvlOf(y.a)))
      .map(({ r, a }) => ({ name: nameOf(r), level: lvlOf(a), findings: a.findings.filter(f => f.level !== 'ok') })),
    robots: state.robots.map(r => { const ss = r.hours.filter(h => h.summary?.samples && inShift(h)).map(h => fromWire(h.summary));
      return { name: nameOf(r), cycles: ss.reduce((t, x) => t + x.cycles.length, 0), poweredMinutes: ss.reduce((t, x) => t + x.poweredMinutes, 0),
        producingMinutes: ss.reduce((t, x) => t + (x.productiveShare ?? 0) * x.poweredMinutes, 0) }; }),
    stops: state.robots.flatMap(r => r.events.filter(e => e.at >= from && e.at <= to).map(e => { const st = { ...stopStory(e), id: e.id ?? null };
      return { name: nameOf(r), at: st.at, kind: st.kind, summary: st.summary, cause: causeOf(st)?.text || null }; })).sort((a, b) => a.at - b.at),
    bottleneck: bn?.one ? bn.station : null,
  };
}
function handoverPage() {
  const site = state.site, { now, prev } = handoverSpans(site);
  const hm = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: site.timezone, hour: '2-digit', minute: '2-digit' });
  const on = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: site.timezone, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const label = (sp, so) => site.noShifts && sp.shift ? `${on(sp.from)}, ${so ? `so far, to ${hm(sp.to)}` : 'the whole day'}` : `${sp.shift ? `${sp.shift}${so ? ', so far' : ''}` : 'The 8 hours before'}, ${on(sp.from)}, ${hm(sp.from)} to ${hm(sp.to)}`;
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

// ---- The event log and timelines --------------------------------------------------------------------------------
// One list of what happened on the site (engine/timeline.js), from the records Halberd already keeps plus comments.
const tlView = { kind: 'all', shown: 40 };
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
// The one history of a record (approvals-page.js), in its box: found, approved, repaired and checked.
const recordHistory = (box, about, named) => { if (box) import('./approvals-page.js').then(m => m.historyBlock(box, about, { named, title: '<h2>History</h2>' })); };
// One job: its progress, its facts, and its timeline with comments.
// When a job starts, in the factory's own time. A time without a zone is UTC, as in business.mjs.
const startsAt = s => new Date(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s}Z`).toLocaleString('en-IE', { timeZone: state.site.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
function jobPage(id) {
  const row = jobRows().find(x => x.job.id === id);
  if (!row) return page('<p>That job isn\'t on this site any more. <a href="#/jobs">All jobs</a></p>', 'jobs');
  const { job, r, p } = row;
  // Its next step while it is late. This page is what "Open the order" opens, so the step after that one is the main one here.
  const lateItem = () => findItem(siteInbox(), `order:${job.id}`), item = lateItem();
  let step = item && nextStep(item, { href: `#/job/${encodeURIComponent(job.id)}` });
  if (step?.do === 'open') step = { ...step.more[0], more: step.more.slice(1) };
  page(`${pageHead({ back: ['#/jobs', 'All jobs'], title: job.name, sub: esc([job.customer, `${num(p.qty)} parts`].filter(Boolean).join(', ')),
    status: `<span class="badge jst ${p.status}">${esc(p.note)}</span>`,
    actions: `<button type="button" class="secondary" id="jobDel">Remove</button><button type="button"${item ? ' class="secondary"' : ''} id="jobShareBtn">Share with the customer</button>${step ? stepHtml(step, item.id) : ''}` })}
<div id="jobShare" hidden></div>
<div class="recgrid"><div class="recmain">
<div><h2>Progress</h2>${progressBar(p)}
<p class="small">${num(p.made)} of ${num(p.qty)} made.${p.rate ? ` ${esc(nameOf(r))} makes about ${num(p.rate)} a working day, over the last 7 days.` : ''}${p.before ? ` ${num(p.before)} parts of other orders go first.` : ''}${p.status === 'behind' && p.need ? ` To make the due date it would need ${num(p.need)} a working day${p.from > dataEnd() ? ' from its start' : p.before ? ', for all of them together' : ''}.` : ''}</p></div>
<div id="flJob"></div>
<div id="apRec"></div>
<h2>Timeline</h2><div id="tlBox"></div></div>
<aside class="recside hcell" aria-label="Job details"><h2>Details</h2><dl class="hkv">
<dt>Counted at</dt><dd>${r ? `<a href="#/robot/${encodeURIComponent(r.serial)}">${esc(nameOf(r))}</a>` : 'No robot'}</dd>
<dt>Starts</dt><dd>${job.start ? esc(startsAt(job.start)) : 'n/a'}</dd>
<dt>Due</dt><dd>${p.due ? esc(dayOf(p.due)) : 'None'}</dd>
<dt>${p.status === 'done' ? 'Done' : 'Done about'}</dt><dd>${p.eta ? esc(dayOf(p.eta)) : 'n/a'}</dd>
<dt>Parts a cycle</dt><dd>${ppc()}</dd></dl>
</aside></div>`, 'jobs');
  drawTimeline($('tlBox'), `job:${job.id}`);
  recordHistory($('apRec'), { order: job.id }, true);
  import('./flow-page.js').then(m => m.jobFlow($('flJob'), job));
  $('jobShareBtn').onclick = () => shareBox(job);
  document.querySelectorAll('#page .phead button[data-next]').forEach(b => b.onclick = async () => {
    if (!await pressStep(lateItem(), b, () => jobPage(id))) return;
    (document.querySelector('#page .phead .nstep:is(a, button)') || $('jobShareBtn'))?.focus({ preventScroll: true }); });
  $('jobDel').onclick = () => removeJobs([job], () => { location.hash = '#/jobs'; });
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
const JOB_VIEWS = [['open', 'Open', x => x.p.status !== 'done'], ['behind', 'Late', x => x.p.status === 'behind'], ['done', 'Done', x => x.p.status === 'done'], ['all', 'All', () => true]];
function jobsPage() {
  const rows = jobRows().sort((a, b) => JOB_ORDER[a.p.status] - JOB_ORDER[b.p.status] || String(a.job.due || '').localeCompare(String(b.job.due || ''))), ep = eurPart();
  const open = rows.filter(x => x.p.status !== 'done'), behind = rows.filter(x => x.p.status === 'behind').length;
  const value = ep ? open.reduce((n, x) => n + (x.p.qty - x.p.made) * ep, 0) : null;
  const end = dataEnd(), day = t => new Date(t * 1000).toISOString().slice(0, 10);
  const view = state.jobView ||= 'open';
  page(`${pageHead({ title: 'Jobs', actions: '<a class="btn secondary" href="#/orders">Dates to promise</a><a class="btn" href="#jobForm" id="addJobBtn">Add a job</a>' })}
<p class="lead">Customer orders, tracked from the robot's own cycle count. Halberd plans them one after another at the pace of the last 7 days, and says when each will be done and which would be late.</p>
${kpis([kpi({ k: 'Open jobs', v: open.length }), kpi({ k: 'Late at this pace', v: behind, flag: behind ? 'act' : null }), value != null && kpi({ k: 'Still to make', v: eur(value) })])}
<div class="listframe">
<div class="listbar"><div class="seg" role="group" aria-label="Show">${JOB_VIEWS.map(([k, label, f]) => `<button type="button" data-jview="${k}" aria-pressed="${k === view}">${label} <span class="n">${rows.filter(f).length}</span></button>`).join('')}</div>
<label class="listsearch"><span class="vh">Search jobs</span><input type="search" id="jobQ" placeholder="Search jobs and customers" value="${esc(state.jobQ || '')}"></label></div>
<div class="bulkbar" id="jobBulk" hidden><span id="jobBulkN"></span><button type="button" class="secondary small" id="jobBulkDel">Remove</button><button type="button" class="linkbtn" id="jobBulkNone">Clear</button></div>
<table class="jobtable stack-sm"><thead><tr><th scope="col" class="ck"><input type="checkbox" id="jobAll" aria-label="Select every job shown"></th><th scope="col">Job</th><th scope="col">Progress</th><th scope="col" class="n">Parts a working day</th><th scope="col">Done about</th><th scope="col">Due</th><th scope="col">Status</th><th scope="col"><span class="vh">Actions</span></th></tr></thead>
<tbody id="jobRows"></tbody></table></div>
<h2>Add a job</h2>
<form id="jobForm" class="jobform">
<label>Part or job <input name="name" required maxlength="60" placeholder="Valve bodies"></label>
<label>Customer or order <input name="customer" maxlength="60" placeholder="Order 1060"></label>
<label>Quantity <input name="qty" type="number" min="1" max="10000000" required></label>
${state.robots.length > 1 ? `<label>Counted at <select name="robot">${state.robots.map(r => `<option value="${esc(r.serial)}"${r === outputRobot() ? ' selected' : ''}>${esc(nameOf(r))}</option>`).join('')}</select></label>` : ''}
<label>Starts <input name="start" type="datetime-local" required value="${new Date((end || Date.now() / 1000) * 1000).toLocaleString('sv-SE', { timeZone: state.site.timezone }).slice(0, 13).replace(' ', 'T')}:00"></label>
<label>Due <input name="due" type="date" value="${day((end || Date.now() / 1000) + 7 * 86400)}"></label>
<div class="jobbtn"><button type="submit">Add job</button></div></form>
<p class="small muted">Parts are counted from the start time, at ${ppc()} a cycle. Times are UTC. Jobs are kept with your site settings, up to 30.${state.data.demo ? ' In the demo they are kept in this browser.' : ''}</p>
<h2>Import open orders</h2>
<p class="small">A CSV or spreadsheet export from your ERP or order book: a header row with a part or name column and a quantity column, and if you have them customer or order, start and due date. Each order is counted at ${esc(outputRobot() ? nameOf(outputRobot()) : 'the robot that finishes the part')} from its start, or from today.</p>
<div class="row inputs"><label>File <input type="file" id="jobCsv" accept=".csv,.txt,text/csv"></label></div>
<div id="jobCsvOut"></div>
<div id="jobShare" hidden></div>`, 'jobs');
  const draw = () => {
    const q = (state.jobQ || '').trim().toLowerCase(), pick = JOB_VIEWS.find(v => v[0] === state.jobView)[2];
    const shown = rows.filter(pick).filter(x => !q || `${x.job.name} ${x.job.customer || ''}`.toLowerCase().includes(q));
    $('jobRows').innerHTML = shown.length ? shown.map(({ job, r, p }) => `<tr><td class="ck"><input type="checkbox" data-jsel="${esc(job.id)}" aria-label="Select ${esc(job.name)}"></td><td><a class="reclink" href="#/job/${encodeURIComponent(job.id)}"><b>${esc(job.name)}</b></a><span class="small muted">${esc(job.customer || '')}${r && state.robots.length > 1 ? `, ${esc(nameOf(r))}` : ''}</span></td>
<td>${progressBar(p)}<span class="small">${num(p.made)} of ${num(p.qty)}</span></td><td class="n">${p.rate ? num(p.rate) : '<span class="muted">n/a</span>'}</td>
<td>${p.eta ? esc(dayOf(p.eta)) : '<span class="muted">n/a</span>'}</td><td>${p.due ? esc(dayOf(p.due)) : '<span class="muted">None</span>'}</td>
<td><span class="jst ${p.status}">${esc(p.note)}</span>${p.status === 'behind' && p.need ? `<span class="small muted">${num(p.need)} a working day needed${p.from > dataEnd() ? ' from its start' : ''}</span>` : ''}</td>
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
      const add = jobs.map((j, k) => ({ id: `j${Date.now().toString(36)}${k}`, robot: outputRobot()?.serial || '', ...j, start: onFactoryClock(j.start, state.site.timezone) }));
      await saveList(state.data, 'jobs', [...add, ...(state.data.settings.jobs || [])], `Imported ${add.length} job${add.length === 1 ? '' : 's'} from ${f.name.slice(0, 40)}`);
      say(`Added ${add.length} job${add.length === 1 ? '' : 's'}.`); jobsPage(); }); };
  $('jobForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
    busy(e.submitter, async () => {
      const job = { id: `j${Date.now().toString(36)}`, name: String(f.get('name')).trim().slice(0, 60), customer: String(f.get('customer') || '').trim().slice(0, 60),
        qty: Math.round(+f.get('qty')), robot: f.get('robot') || outputRobot()?.serial || '', start: onFactoryClock(String(f.get('start')), state.site.timezone), due: String(f.get('due') || '') };
      const keep = (state.data.settings.jobs || []).filter((j, k, all) => k < 29 || jobRows().find(x => x.job === j)?.p.status !== 'done');
      await saveList(state.data, 'jobs', [job, ...keep], `Added job ${job.name}, ${job.qty} parts`, `job:${job.id}`);
      say(`Added ${job.name}.`); jobsPage();
    }); };

}

function shiftsPage() {
  const sp = lastShift(), site = state.site, tz = site.timezone, list = state.data.settings.signoffs || [], called = sp && spanName(sp, site);
  const hm = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const done = sp && signoffFor(sp);
  page(`<h1>Shift sign-off</h1>
<p class="lead">At the end of each shift, enter the good parts and scrap your team counted. Halberd sets them against the robot's own count, and the sign-offs become the record you can export.</p>
${sp ? `<h2>${site.noShifts && sp.shift ? `${esc(called)}, the whole day` : `${esc(sp.shift || 'Last 8 hours')}, ${esc(dayOf(sp.from))}, ${esc(hm(sp.from))} to ${esc(hm(sp.to))}`}</h2>
${site.noShifts ? '<p class="small muted">No shifts are set, so this is one count for the day. <a href="#/settings/setShifts">Set your shifts</a> to sign off each one.</p>\n' : ''}<p>Halberd counted <b>${num(sp.counted)}</b> parts at ${esc(nameOf(outputRobot()))}.${done ? ` Signed off by ${esc(done.by || 'the team')}: ${num(done.good)} good, ${num(done.scrap)} scrap.` : ''}</p>
<form id="soForm" class="jobform">
<label>Good parts <input name="good" type="number" min="0" max="1000000" required value="${done ? done.good : ''}"></label>
<label>Scrap <input name="scrap" type="number" min="0" max="1000000" value="${done ? done.scrap : 0}"></label>
<label>Signed by <input name="by" maxlength="40" value="${esc(done?.by || '')}" placeholder="Name or initials"></label>
<label class="wide">Note for the next shift <input name="note" maxlength="140" value="${esc(done?.note || '')}" placeholder="Changed the gripper pads on cell 3"></label>
<div class="jobbtn"><button type="submit">${done ? 'Update sign-off' : site.noShifts ? 'Sign off the day' : 'Sign off the shift'}</button></div></form>` : '<p class="muted">No whole shift yet. Sign-offs start with the first shift a robot records from start to end.</p>'}
<h2>Signed-off shifts</h2>
<div class="listframe"><table class="jobtable stack-sm"><thead><tr><th scope="col">Shift</th><th scope="col" class="n">Good</th><th scope="col" class="n">Scrap</th><th scope="col" class="n">Yield</th><th scope="col" class="n">Halberd counted</th><th scope="col" class="n">Gap</th><th scope="col">Signed by</th></tr></thead>
<tbody>${list.length ? list.map(x => { const c = signoffCheck(x, x.counted);
  return `<tr><td><b>${esc(x.shift || 'Shift')}</b><span class="small muted">${esc(dayOf(x.from))}${x.note ? `. ${esc(x.note)}` : ''}</span></td><td class="n">${num(c.good)}</td><td class="n">${num(c.scrap)}</td><td class="n">${c.yield == null ? 'n/a' : `${(c.yield * 100).toFixed(1)}%`}</td><td class="n">${num(x.counted)}</td><td class="n">${c.gap ? `${c.gap > 0 ? '+' : '−'}${num(Math.abs(c.gap))}` : '0'}</td><td>${esc(x.by || '')}</td></tr>`; }).join('') : '<tr><td colspan="7" class="muted">No shifts signed off yet.</td></tr>'}</tbody></table></div>
<p><button type="button" class="secondary" id="soCsv"${list.length ? '' : ' disabled'}>Download as CSV</button></p>
<p class="small muted">A gap means the team's count and the robot's differ: parts made by hand, a double count, or cycles that made no part. Up to 60 sign-offs are kept with your site settings.</p>`, 'reports');
  if ($('soForm')) $('soForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
    busy(e.submitter, async () => {
      const entry = { key: sp.key, shift: sp.shift, from: sp.from, to: sp.to, counted: sp.counted, good: Math.round(+f.get('good') || 0), scrap: Math.round(+f.get('scrap') || 0),
        by: String(f.get('by') || '').trim().slice(0, 40), note: String(f.get('note') || '').trim().slice(0, 140), at: Math.floor(Date.now() / 1000) };
      await saveList(state.data, 'signoffs', [entry, ...list.filter(x => x.key !== sp.key)], `Signed off ${called}${site.noShifts ? '' : ` of ${dayOf(sp.from)}`}: ${entry.good} good, ${entry.scrap} scrap`);
      say(`Signed off ${called}.`); shiftsPage();
    }); };
  $('soCsv').onclick = () => {
    const rows = [['shift', 'from_utc', 'to_utc', 'good', 'scrap', 'halberd_count', 'gap', 'signed_by', 'note'],
      ...list.map(x => [x.shift || '', new Date(x.from * 1000).toISOString(), new Date(x.to * 1000).toISOString(), x.good, x.scrap, x.counted, x.good + x.scrap - x.counted, x.by || '', x.note || ''])];
    downloadFile('halberd-shift-signoffs.csv', csvText(rows), 'text/csv;charset=utf-8');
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
    return { a, b, live: true, label: new Date(a * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''), tick: k === 0 || k === sp.days - 1 || k % Math.ceil(sp.days / 5) === 0, short: dm(a) }; });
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
  const W = 720, H = 230, L = 48, R = 24, T = 12, B = 28, vals = [...cur, ...(cmp || [])].filter(v => v != null), max = Math.max(1, ...vals);
  const nice = (() => { const e = 10 ** Math.floor(Math.log10(max)), m = max / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; })();
  const X = i => L + (bs.length < 2 ? 0 : i / (bs.length - 1)) * (W - L - R), Y = v => T + (1 - v / nice) * (H - T - B);
  const poly = (v, cls) => { const pts = v.map((x, i) => x == null ? null : `${X(i).toFixed(1)},${Y(x).toFixed(1)}`).filter(Boolean); return pts.length > 1 ? `<polyline class="${cls}" points="${pts.join(' ')}"/>` : ''; };
  const grid = [0, 0.5, 1].map(f => `<line x1="${L}" x2="${W - R}" y1="${Y(nice * f)}" y2="${Y(nice * f)}"${f ? ' class="g"' : ''}/><text x="${L - 8}" y="${Y(nice * f) + 4}" text-anchor="end">${num(nice * f)}</text>`).join('');
  const ticks = bs.map((b, i) => b.tick ? `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(b.short || b.label)}</text>` : '').join('');
  const hits = bs.map((b, i) => `<rect x="${(X(i) - (W - L - R) / bs.length / 2).toFixed(1)}" y="0" width="${((W - L - R) / bs.length).toFixed(1)}" height="${H - B}" fill="transparent"><title>${esc(b.label)}: ${cur[i] == null ? (b.live ? 'no readings' : 'still to come') : `${num(cur[i])} parts`}${cmp ? `, ${names[1]} ${cmp[i] == null ? 'no readings' : num(cmp[i])}` : ''}</title></rect>`).join('');
  const last = cur.reduce((k, v, i) => v == null ? k : i, -1);
  return `<p class="anlegend"><span><i class="lc"></i>${esc(names[0])}</span>${cmp ? `<span><i class="lp"></i>${esc(names[1])}</span>` : ''}</p>
<svg class="anline" viewBox="0 0 ${W} ${H}" role="img" aria-label="Parts made each ${bs.length === 24 ? 'hour' : 'day'}, ${esc(names[0])}${cmp ? ` against ${esc(names[1])}` : ''}">${grid}${ticks}${cmp ? poly(cmp, 'lp') : ''}${poly(cur, 'lc')}${last >= 0 ? `<circle class="lc" cx="${X(last).toFixed(1)}" cy="${Y(cur[last]).toFixed(1)}" r="3.5"/>` : ''}${hits}</svg>`;
}
function analyticsPage() {
  if (!state.robots.length) return page(`<h1>Periods</h1><p>Periods start once a robot has sent its first hour.</p>`, 'reports');
  const sp = periodSpan(anView.period), out = outputRobot(), n = ppc(), ep = eurPart(), tz = state.site.timezone, D = 86400;
  const first = Math.min(...state.robots.flatMap(r => r.hours.length ? [Date.parse(r.hours[0].periodFrom) / 1000] : [Infinity]));
  const back = sp.from - sp.prev[0], hasCmp = anView.cmp && first <= sp.prev[0] + 3600;
  const dd = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const name = (a, b) => sp.step === 'hour' ? dd(a) : `${dd(a)} to ${dd(b - 1)}`;
  const names = [name(sp.from, sp.to), name(sp.prev[0], sp.prev[1])];
  const now = scoreSpan(state.robots, sp.from, sp.to, { factory: true }), before = hasCmp ? scoreSpan(state.robots, sp.prev[0], sp.prev[1], { factory: true }) : null;
  const bs = bucketsOf(sp), bp = bucketsOf(sp, back);
  const cur = bs.map(b => b.live ? partsRead(out.hours, b.a, b.b, n) : null), cmp = hasCmp ? bp.map(b => b.a >= first - 3600 ? partsRead(out.hours, b.a, b.b, n) : null) : null;
  const daily = bs.map(b => b.live ? scoreSpan(state.robots, b.a, b.b, { factory: true }) : null);
  const KEYS = ['output', 'uptime', 'oee', 'downtimeCost'];
  const raw = (k, h) => !h ? null : k === 'output' ? h.output : k === 'downtimeCost' ? (h.downtimeCost ?? h.lostHours) : h[k];
  const q = signedOff(state.data.settings.signoffs, sp.from, sp.to), qp = hasCmp ? signedOff(state.data.settings.signoffs, sp.prev[0], sp.prev[1]) : null;
  const good = now.output == null ? null : now.output - (q?.scrap || 0), goodP = before?.output == null ? null : before.output - (qp?.scrap || 0);
  const chg = (a, b, lowGood = false) => { if (a == null || b == null || !b) return '<span class="muted">n/a</span>'; const v = (a / b - 1) * 100;
    if (Math.abs(v) < 0.5) return '<span class="delta flat">level</span>'; return `<span class="delta ${(v > 0) !== lowGood ? 'up' : 'down'}">${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))}%</span>`; };
  const rows = [['Counted by Halberd', num(now.output), chg(now.output, before?.output)],
    ['Scrap at sign-off', q ? `−${num(q.scrap)}` : 'None', q && qp ? chg(q.scrap, qp.scrap, true) : '<span class="muted">n/a</span>'],
    ['Good parts', num(good), chg(good, goodP), true],
    ...(ep ? [['Value of good parts', good == null ? 'n/a' : eur(good * ep), chg(good, goodP)]] : []),
    ['Parts not made in planned downtime', now.lostParts != null ? num(now.lostParts) : 'n/a', chg(now.lostParts, before?.lostParts, true)],
    ...(now.downtimeCost != null ? [['Downtime cost', eur(now.downtimeCost), chg(now.downtimeCost, before?.downtimeCost, true)]] : [])];
  const shifts = state.site.noShifts ? null : shiftSplit(sp.from, sp.to);
  const robots = state.robots.map(r => ({ r, p: partsRead(r.hours, sp.from, sp.to, n), h: hasReading(r.hours, sp.from, sp.to) ? runHours(r, sp.from, sp.to) : null }));
  const hrs = (sp.to - sp.from) / 3600, total = now.output || 1;
  const list = items => items.length ? `<ul class="rlist">${items.map(([a, s, v]) => `<li><span>${a}<span class="small muted">${esc(s)}</span></span><b>${esc(v)}</b></li>`).join('')}</ul>` : '<p class="small muted">Nothing counted in this period.</p>';
  page(`
${pageHead({ title: 'Periods', sub: `${state.data.name}, data to ${when(dataEnd() * 1000)}. Parts are counted at ${countedAt(nameOf(out), state.robots.length)}.`,
    actions: `<div class="anpick"><label>Period <select id="anPeriod">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}"${k === String(anView.period) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
<label>Compare with <select id="anCmp"><option value="1"${anView.cmp ? ' selected' : ''}>${esc(sp.vs[0].toUpperCase() + sp.vs.slice(1))}</option><option value="0"${anView.cmp ? '' : ' selected'}>No comparison</option></select></label></div>` })}
${anView.cmp && !hasCmp ? `<p class="small muted">No data yet for ${esc(sp.vs)}, so nothing is compared.</p>` : ''}
${kpis(KEYS.map(k => { const d = before ? scoreDelta(now, before, k) : ''; return kpi({ k: esc(HEADLINE[k].label), v: esc(scoreVal(k, now)), href: `#/scorecard/${k}`, how: HEADLINE[k].how, spark: kspark(daily.map(h => raw(k, h))), sub: d ? deltaLine(d) : '' }); }))}
${unreadNote(now)}<div class="cards c21 angrid"><div><h2>Parts over time</h2><p class="anbig"><span class="hbig">${num(now.output)}</span><span class="hunit">parts</span>${ep && now.output != null ? `<span class="hunit">${eur(now.output * ep)}</span>` : ''}</p>${anLine(cur, cmp, bs, names)}</div>
<div><h2>Parts breakdown</h2><table class="antable"><thead><tr><th scope="col">Measure</th><th scope="col">This period</th><th scope="col">${hasCmp ? 'Change' : ''}</th></tr></thead><tbody>${rows.map(([k, v, c, tot]) => `<tr${tot ? ' class="tot"' : ''}><th scope="row">${esc(k)}</th><td>${esc(v)}</td><td>${hasCmp ? c : ''}</td></tr>`).join('')}</tbody></table>
<p class="small muted">${q ? `Scrap from ${q.shifts} shift sign-off${q.shifts === 1 ? '' : 's'}.` : '<a href="#/shifts">Sign off shifts</a> to take scrap off the count.'}${ep ? ` Valued at €${ep.toFixed(2)} a part.` : ''}</p></div></div>
<div class="cards c3 an3"><div><h2>Parts by shift</h2>${shifts ? list(shifts.map(([k, v]) => [esc(k), `${Math.round(v / total * 100)}% of the parts`, num(v)])) : '<p class="small muted"><a href="#/settings/setShifts">Set your shifts</a> to split output by shift.</p>'}</div>
<div><h2>Cycles by robot</h2>${list(robots.map(x => [`<a href="#/robot/${encodeURIComponent(x.r.serial)}">${esc(nameOf(x.r))}</a>`, x.r === out ? 'counted as finished parts' : 'cycles times parts a cycle', num(x.p)]))}</div>
<div><h2>Running time by robot</h2>${list([...robots].sort((a, b) => b.h - a.h).map(x => [`<a href="#/robot/${encodeURIComponent(x.r.serial)}">${esc(nameOf(x.r))}</a>`, x.h == null ? 'no readings in this period' : `${Math.round(x.h / hrs * 100)}% of the period`, x.h == null ? 'n/a' : `${x.h.toFixed(1)} h`]))}</div></div>`, 'reports', 'wide');
  $('anPeriod').onchange = e => { anView.period = e.target.value; analyticsPage(); $('anPeriod').focus(); };
  $('anCmp').onchange = e => { anView.cmp = e.target.value === '1'; analyticsPage(); $('anCmp').focus(); };
}

// ---- Money: what each robot saves while it runs, what it costs to run, and when it has paid for itself ----------
// engine/money.js does the sums. Running hours and kWh are measured; the factory enters the rest under Your figures.
const moneyView = { days: 30 };
// Gained from fixes: each fix someone marked done, Halberd's check of it and the parts it measured against before.
function fixesCard() {
  const list = fixList().sort((a, b) => b.at - a.at), ep = eurPart();
  const rows = list.map(f => ({ f, r: state.robots.find(y => y.serial === f.serial), c: fixCheck(f) }));
  const held = rows.filter(x => (x.c.status === 'fixed' || x.c.status === 'better') && x.c.gain > 0), parts = held.reduce((n, x) => n + x.c.gain, 0);
  if (!list.length) return `<div class="cards moneycards"><div><h2 id="fixes">Gained from repairs</h2><p>None recorded yet. When someone marks a robot's task done, they say what they did. Halberd then reads the next 24 to 48 running hours, says whether it held, and counts the parts gained here.</p></div></div>`;
  return `<div class="cards c21 moneycards"><div><h2 id="fixes">Gained from repairs</h2>
<p class="fixtot"><span class="kpiv">${ep ? esc(eur(parts * ep)) : `${num(parts)} parts`}</span><span class="small muted">${ep ? `${num(parts)} more parts, ` : ''}from ${held.length} repair${held.length === 1 ? '' : 's'} that held, measured in the running hours after each one</span></p>
<div class="tablewrap"><table class="antable fixtable stack-sm"><tr><th scope="col">Robot</th><th scope="col">Done</th><th scope="col">What was done</th><th scope="col">Halberd's check</th><th scope="col">Parts gained</th></tr>
${rows.map(({ f, r, c }) => `<tr><th scope="row"><a href="#/robot/${encodeURIComponent(f.serial)}">${esc(nameOf(r))}</a><span class="small muted">${esc(f.checks.join(', '))}</span></th><td data-label="Done">${esc(dayOf(f.at))}<span class="small muted">by ${esc(f.by)}</span></td><td data-label="What was done">${esc(f.what)}${f.note ? `<span class="small muted">${esc(f.note)}</span>` : ''}</td><td data-label="Halberd's check">${fixStatus(c)}${c.checks?.[0]?.detail && c.status !== 'fixed' ? `<span class="small muted">${esc(c.checks[0].detail.split('. ')[0])}</span>` : ''}</td><td data-label="Parts gained">${c.status === 'back' ? '<span class="muted">Did not last</span>' : c.status === 'checking' || c.gain == null ? '<span class="muted">Not yet</span>' : c.gain > 0 ? `<b>${num(c.gain)}</b>${ep ? ` <span class="small muted">${esc(eur(c.gain * ep))}</span>` : ''}` : '<span class="muted">None measured</span>'}</td></tr>`).join('')}
</table></div></div>
<div><h2>How a repair is checked</h2>
<dl class="defs">
<dt>Halberd's check</dt><dd>${evWords('Measured.')} The signal that raised the to-do, such as grip time, over the first 48 running hours after the fix, against the robot's own normal. It needs 24 running hours before it says anything.</dd>
<dt>Fixed, checked</dt><dd>The signal is back to normal. Better, still flagged means it came down but not all the way. Still high puts it back on the list of what needs you.</dd>
<dt>Parts gained</dt><dd>Worked out from measured hours. Halberd compares the parts made in each producing hour after the fix with the producing hours before it, so time lost to something else, such as waiting for material, doesn't count for or against the fix.</dd>
${ep ? `<dt>Worth</dt><dd>${evWords('Worked out.')} Parts gained times what a part is worth (€${ep.toFixed(2)}, from Settings).</dd>` : ''}
</dl></div></div>`;
}
function moneyPage() {
  const drawn = state.data.settings;   // what the form below shows
  if (!state.robots.length) return page(`<h1>Money</h1><p>Money starts once a robot has sent its first hour.</p>`, 'money');
  const figs = moneyFigs(), end = dataEnd(), D = 86400, first = Math.min(...state.robots.flatMap(r => r.hours.length ? [Date.parse(r.hours[0].periodFrom) / 1000] : [Infinity]));
  const from = moneyView.days === 'all' ? first : Math.max(first, end - moneyView.days * D), days = (end - from) / D;
  const site = { labourEurPerHour: figs.labourEurPerHour, eurPerKwh: +state.data.settings.priceEurPerKwh || null }, kind = econTable(ownCosts()).arm;
  const rows = state.robots.map(r => ({ r, x: robotMoney(r.hours, { from, to: end, fig: figs.robots?.[r.serial] || {}, site, kind, partsPerCycle: ppc(), now: end }) }));
  const tot = siteMoney(rows.map(y => y.x)), e = v => v == null ? 'n/a' : eur(v), one = rows.length === 1, them = one ? 'the robot' : 'the robots';
  const mon = t => new Date(t * 1000).toLocaleDateString('en-IE', { month: 'short', year: 'numeric' });
  const paid = x => x.paybackYears == null ? `<span class="muted">${x.net != null && x.net <= 0 ? 'Not at this rate' : 'n/a'}</span>`
    : x.paidShare == null ? esc(yrs(x.paybackYears))
    : `<div class="meter${x.paidShare >= 1 ? ' done' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(x.paidShare * 100)}" aria-label="Share paid back"><span style="width:${x.paidShare * 100}%"></span></div><span class="small">${x.paidShare >= 1 ? `Paid back about ${esc(mon(x.paidBackAt))}` : `${Math.round(x.paidShare * 100)}%, about ${esc(mon(x.paidBackAt))}`}</span>`;
  // What stands in for a figure nobody has entered, named once for the site.
  const guess = [...new Set(rows.flatMap(y => y.x.typical))], andList = L => L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L.at(-1)}`, B = basis(guess.length ? 'estimated' : 'calculated');
  const cell = Math.round(kind.price * (1 + kind.installPct)), run = Math.round((kind.upkeepPerYear + kind.softwarePerYear) / 12);
  const short = moneyView.days === 'all' || first > end - moneyView.days * D, nDays = Math.max(1, Math.round(days)), periodName = short ? `since Halberd started, ${nDays} day${nDays === 1 ? '' : 's'}` : `over the last ${moneyView.days} days`;
  page(`
${pageHead({ title: 'Money', sub: `What each robot saves while it runs, what it costs to run, and when it pays for itself, ${periodName}. You enter your prices here. The whole site is on <a href="#/financials">Financials</a>, and each order on <a href="#/profit">Profit</a>.`,
    actions: `<div class="anpick"><label>Period <select id="moneyDays">${[[30, 'Last 30 days'], [7, 'Last 7 days'], ['all', 'Since Halberd started']].map(([k, l]) => `<option value="${k}"${String(k) === String(moneyView.days) ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>` })}
${state.data.demo && (!state.data.settings.money || state.data.settings.money.madeUp) ? '<p class="small muted">The prices, dates and labour figures here are made up for the demo factory. Change them under Your figures to try your own.</p>' : ''}
${guess.length ? `<p class="small">These are estimates. Typical figures stand in for ${esc(andList(guess))} until you <a href="#moneyFigs" id="toFigs">enter your own</a>.</p>` : ''}
${kpis([kpi({ k: 'Labour saved', v: e(tot.labour), sub: `${B} ${num(tot.runHours)} running hours`, how: "Running hours times the share of a person's work each robot does, at what an hour of that work costs." }),
  kpi({ k: 'Cash freed', v: e(tot.net), sub: B, how: `Labour saved, less energy${tot.energy != null ? ` (${eur(tot.energy)})` : ''} and running costs (${eur(tot.other)}). What you paid for ${them} is counted in the payback.` }),
  kpi({ k: 'Cash freed a year', v: e(tot.perYear), sub: basis('projected'), how: `If ${them} keep${one ? 's' : ''} running as in this period.` }),
  kpi({ k: 'Payback', v: esc(tot.paybackYears == null ? 'n/a' : yrs(tot.paybackYears)), sub: basis('projected'), how: `${eur(tot.price)} for ${one ? 'the cell' : 'all the cells'}, fitting included, paid back by the cash freed a year.` })])}
<div class="cards moneycards"><div><h2>Robot by robot</h2>
<div class="tablewrap"><table class="antable moneytable stack-sm"><tr><th scope="col">Robot</th><th scope="col">Running hours</th><th scope="col">Labour saved</th><th scope="col">Energy</th><th scope="col">Running costs</th><th scope="col">Cash freed</th><th scope="col">Cash freed a year</th><th scope="col">Payback</th></tr>
${rows.map(({ r, x }) => `<tr><th scope="row"><a href="#/robot/${encodeURIComponent(r.serial)}">${esc(nameOf(r))}</a></th><td data-label="Running hours">${num(x.runHours)}</td><td data-label="Labour saved">${e(x.labour)}</td><td data-label="Energy">${e(x.energy)}</td><td data-label="Running costs">${eur(x.other)}</td><td data-label="Cash freed"><b>${e(x.net)}</b></td><td data-label="Cash freed a year">${e(x.perYear)}</td><td class="mpaid" data-label="Payback">${paid(x)}</td></tr>`).join('')}
</table></div></div></div>
${fixesCard()}
<div class="cards c21 moneycards"><div><h2 id="moneyFigs">Your figures</h2>
<p class="small muted">What only you know. Halberd measures the rest. An empty field uses the typical figure shown in it. ${state.data.demo ? 'In the demo, changes last until you reload the page.' : 'Saved for everyone on this site.'}</p>
<form id="moneyForm"><div class="formgrid"><label>An hour of the work a robot does, € <input name="labour" type="number" min="0" step="0.5" value="${figs.labourEurPerHour ?? ''}" placeholder="${LABOUR_EUR_PER_HOUR}" aria-describedby="labourNote"></label></div>
<p id="labourNote" class="small muted">What an hour of a person doing that job costs you: wage, employer's PRSI and pension. Electricity is taken from Settings (${state.data.settings.priceEurPerKwh ? `€${(+state.data.settings.priceEurPerKwh).toFixed(2)} a kWh` : '<a href="#/settings">not set yet</a>'}).</p>
<div class="tablewrap"><table class="stack-sm"><tr><th>Robot</th><th>What the cell cost, €</th><th>Went in</th><th>People's work it does</th><th>Other running costs, € a month</th></tr>
${state.robots.map(r => { const f = figs.robots?.[r.serial] || {}, s = esc(r.serial); return `<tr><td data-label="Robot">${esc(nameOf(r))}</td><td data-label="What the cell cost, €"><input name="price_${s}" type="number" min="0" step="any" value="${f.price ?? ''}" placeholder="${cell}" aria-label="What ${esc(nameOf(r))} cost"></td>
<td data-label="Went in"><input name="since_${s}" type="date" value="${esc(f.since || '')}" aria-label="When ${esc(nameOf(r))} went in"></td>
<td data-label="People's work it does"><input name="people_${s}" type="number" min="0" step="any" value="${f.people ?? ''}" placeholder="${kind.people}" aria-label="People's work ${esc(nameOf(r))} does"></td>
<td data-label="Other running costs, € a month"><input name="run_${s}" type="number" min="0" step="any" value="${f.runEurPerMonth ?? ''}" placeholder="${run}" aria-label="Other running costs for ${esc(nameOf(r))}"></td></tr>`; }).join('')}</table></div>
<p class="row cardfoot"><button>Save figures</button></p></form></div>
<div><h2>How each number is worked out</h2>
<dl class="defs">
<dt>Running hours</dt><dd>${evWords('Measured.')} The hours the robot's program was running, from its own hourly summaries.</dd>
<dt>Labour saved</dt><dd>${evWords('Worked out.')} Running hours times the people's work it does, times what an hour of that work costs.</dd>
<dt>Energy</dt><dd>${evWords('Worked out.')} The kWh the robot measured, times your electricity price.</dd>
<dt>Running costs</dt><dd>Upkeep, software and anything else a month, for the days in the period.</dd>
<dt>Cash freed</dt><dd>${evWords('Worked out.')} Labour saved, less energy and running costs. The price of the cell is not in it. <a href="#/financials">Financials</a> spreads that price over the robot's life and takes it off too.</dd>
<dt>Cash freed a year</dt><dd>${evWords('Projected.')} The cash freed in the period, scaled to 365 days. It assumes the robot keeps running as it did.</dd>
<dt>Payback</dt><dd>${evWords('Projected.')} What the cell cost over the cash freed a year. Once you enter the day it went in, Halberd shows how far along it is, taking it that the robot ran before as it does now.</dd>
</dl></div></div>`, 'money', 'wide');
  if ($('toFigs')) $('toFigs').onclick = ev => { ev.preventDefault(); $('moneyFigs').scrollIntoView({ block: 'start' }); $('moneyForm').elements.labour.focus({ preventScroll: true }); };
  $('moneyDays').onchange = ev => { moneyView.days = ev.target.value === 'all' ? 'all' : +ev.target.value; moneyPage(); $('moneyDays').focus(); };
  $('moneyForm').onsubmit = ev => { ev.preventDefault(); const again = ifHere(moneyPage), f = new FormData(ev.target), n = k => f.get(k) === '' ? undefined : +f.get(k);
    const money = { robots: {} }, { labourEurPerHour: _old, ...rest } = drawn, rate = n('labour');   // one labour rate, the same one Settings shows
    for (const r of state.robots) { const x = { price: n(`price_${r.serial}`), since: f.get(`since_${r.serial}`) || undefined, people: n(`people_${r.serial}`), runEurPerMonth: n(`run_${r.serial}`) };
      for (const k of Object.keys(x)) if (x[k] === undefined || Number.isNaN(x[k])) delete x[k];
      if (Object.keys(x).length) money.robots[r.serial] = x; }
    busy(ev.submitter, async () => { await saveSettings(state.data, { ...rest, ...(rate > 0 && { labourEurPerHour: rate }), money }, drawn); await logActivity(state.data, 'Changed the money figures'); say('Figures saved. Money now uses them.'); again(); }); };
}

// ---- Scorecard: the five headline numbers, for the factory and each robot, with how each is worked out ----------
// One engine (engine/scorecard.js) for Home, the scorecard and its drill-downs, so a number is the same wherever it shows.
const scoreView = { days: 7 };
const mtbfText = h => h.mtbf != null ? `${h.mtbf.toFixed(h.mtbf < 10 ? 1 : 0)} h` : h.mtbfAtLeast ? `no stop in ${Math.round(h.mtbfAtLeast)} h` : 'n/a';
const mttrText = h => h.mttr != null ? `${(h.mttr / 60).toFixed(1)} min` : 'n/a';
function scorecardPage(focus) {
  if (!state.robots.length) return page('<h1>Scorecard</h1><p>The scorecard starts once a robot has sent its first hour.</p>', 'reports');
  const days = scoreView.days, now = scoreFor(state.robots, days, 0, { factory: true }), nowT = state.data.demo ? dataEnd() : Date.now() / 1000;
  const sts = state.robots.map(r => robotState(r, nowT, __WORKSPACES__ ? freshHours(r.hours) : null)), cnt = k => sts.filter(x => x.state === k).length;
  const rows = state.robots.map(r => ({ r, h: scoreFor([r], days) }));
  const bar = (label, v, note) => `<div class="oeebar"><span>${esc(label)}</span><span class="track"><span style="width:${v == null ? 0 : Math.round(v * 100)}%"></span></span><b>${esc(pct(v))}</b><span class="small muted">${esc(note)}</span></div>`;
  const q = signedOff(state.data.settings.signoffs, dataEnd() - days * 86400, dataEnd());
  page(`${pageHead({ title: 'Scorecard', sub: `The five numbers that say how the factory is doing, for the last ${days} days against the ${days} before. Each says how it is worked out. Pick one to see it robot by robot.`,
    actions: `<div class="seg" role="group" aria-label="Period">${[7, 30].map(d => `<button type="button" data-days="${d}" aria-pressed="${d === days}">${d} days</button>`).join('')}</div>` })}
<p class="scnow"><b>Now:</b> ${Object.keys(STATES).filter(k => cnt(k)).map(k => `${cnt(k)} ${esc(STATES[k].toLowerCase())}`).join(', ')}, of ${state.robots.length} robot${state.robots.length === 1 ? '' : 's'}.${sts.some(x => x.data === 'stale') ? ' Some data is more than 2 hours old.' : ''}</p>
${scoreTiles(days)}
${unreadNote(now)}<h2 id="sc-oee">OEE, part by part</h2>
<div class="oee3">${bar('Availability', now.availability, 'running hours over planned hours')}${bar('Performance', now.performance, state.site.target ? `against your ${state.site.target} s target cycle` : "against each robot's quickest quarter of cycles")}${bar('Quality', now.quality, q ? `${num(q.good)} good of ${num(q.good + q.scrap)} signed off over ${q.shifts} shift${q.shifts === 1 ? '' : 's'}` : 'no shift sign-offs in this period')}</div>
<p class="small">OEE ${esc(pct(now.oee))}${now.oeeWithQuality ? '' : ', without quality. <a href="#/shifts">Sign off shifts</a> to add it'}. The three multiply: a robot that is up 90% of the time, at 85% of its ideal speed, with 98% good parts, has an OEE of 75%.</p>
<h2 id="sc-robots">Robot by robot</h2>
<div class="tablewrap"><table class="sctable stack-sm"><thead><tr><th scope="col">Robot</th><th scope="col">Status</th>${Object.entries(HEADLINE).map(([k, m]) => `<th scope="col"${k === focus ? ' class="focus"' : ''}>${esc(m.label)}</th>`).join('')}<th scope="col">MTBF</th><th scope="col">MTTR</th><th scope="col">Energy a part</th></tr></thead><tbody>
${rows.map(({ r, h }) => { const st = robotState(r, nowT, __WORKSPACES__ ? freshHours(r.hours) : null); return `<tr><th scope="row"><a href="#/robot/${encodeURIComponent(r.serial)}">${esc(nameOf(r))}</a></th><td>${doing(st.label)}${st.data === 'stale' ? `<br><span class="small muted">at ${esc(when(st.at * 1000))}</span>` : ''}</td>${Object.keys(HEADLINE).map(k => `<td class="n${k === focus ? ' focus' : ''}">${esc(scoreVal(k, h))}</td>`).join('')}<td class="n">${esc(mtbfText(h))}</td><td class="n">${esc(mttrText(h))}</td><td class="n">${esc(h.energyCostPerPart != null ? `€${h.energyCostPerPart.toFixed(3)}` : h.kwhPerPart != null ? `${(h.kwhPerPart * 1000).toFixed(0)} Wh` : 'n/a')}</td></tr>`; }).join('')}
${(() => { const fl = state.data.fleet; if (!fl) return ''; const end = dataEnd(), from = end - days * 86400;
  return fl.robots.map(R => { const h = headline(fleetTally([{ hours: fl.hours.filter(x => x.id === R.id) }], { from, to: end, cfg: state.site }));
    return `<tr><th scope="row"><a href="#/fleet/${encodeURIComponent(R.id)}">${esc(R.id)}</a> <span class="simtag">Simulated</span></th><td><span class="small muted">${esc(R.kind === 'amr' ? 'Mobile robot' : 'Humanoid')}</span></td>${Object.keys(HEADLINE).map(k => `<td class="n${k === focus ? ' focus' : ''}">${k === 'output' ? `${num(h.output)} tasks` : k === 'downtimeCost' ? `${num(Math.round(h.lostHours))} h` : esc(scoreVal(k, h))}</td>`).join('')}<td class="n">${esc(mtbfText(h))}</td><td class="n">n/a</td><td class="n">${h.kwhPerPart != null ? `${(h.kwhPerPart * 1000).toFixed(0)} Wh a task` : 'n/a'}</td></tr>`; }).join(''); })()}
</tbody></table></div>
<p class="small muted">${state.robots.length > 1 || state.data.fleet ? `Each robot's output is its own cycles${state.data.fleet ? ', and tasks done for a mobile robot or humanoid; uptime, utilisation and OEE count every kind of robot with the same arithmetic' : ''}. The factory's output above is counted at the last robot on the line, so it is not the sum of the rows.` : ''}${eurPart() ? '' : ' <a href="#/settings/setOutput">Say what a part is worth</a> to see downtime in euro.'}</p>
<h2 id="sc-rel">Reliability and energy</h2>
<dl class="hkv screl"><dt>Safety stops</dt><dd>${num(now.safetyStops)}</dd><dt>Time between stops (MTBF)</dt><dd>${esc(mtbfText(now))}</dd><dt>Time to restart (MTTR)</dt><dd>${esc(mttrText(now))}${now.restartsSeen ? ` <span class="small muted">over ${now.restartsSeen} restart${now.restartsSeen === 1 ? '' : 's'} recorded</span>` : ''}</dd>
<dt>Energy</dt><dd>${now.energyKwh != null ? `${num(Math.round(now.energyKwh))} kWh${now.energyCost != null ? `, ${eur(now.energyCost)}` : ''}` : 'n/a'}</dd><dt>Energy cost a part</dt><dd>${now.energyCostPerPart != null ? `€${now.energyCostPerPart.toFixed(3)}` : '<a href="#/settings/setOutput">Add the price of a kWh</a>'}</dd></dl>
<p class="small muted">${state.robots.length > 1 ? 'Across all robots. ' : ''}A safety stop is a protective, safeguard or emergency stop: more of them is not more safety, it usually means jams or reaches into the cell.</p>
<h2 id="sc-lost">Where the planned time went</h2>
<p>${state.robots.length > 1 ? 'At the last robot on the line, ' : ''}${num(Math.round(now.lostHours))} planned ${Math.round(now.lostHours) === 1 ? 'hour was' : 'hours were'} not spent running${now.lostParts != null ? `: about ${num(Math.round(now.lostParts))} parts not made` : ''}${now.downtimeCost != null ? `, worth ${eur(now.downtimeCost)}` : ''}. <a href="#/why">Give the reasons</a> to see where it went.</p>
<h2 id="sc-defs">How each number is worked out</h2>
<p class="small muted">${evWords("Measured: read from the robot. Worked out: from measured data and your settings. Estimate: a value put on something that didn't happen.")}</p>
<div class="tablewrap"><table class="dictable stack-sm"><thead><tr><th scope="col">Number</th><th scope="col">Kind</th><th scope="col">Comes from</th><th scope="col">How</th></tr></thead><tbody>
${METRICS.map(m => `<tr id="m-${m.id}"><th scope="row">${esc(m.label)}${m.unit ? ` <span class="muted small">(${esc(m.unit)})</span>` : ''}</th><td>${esc(m.kind)}</td><td>${esc(m.source)}</td><td>${esc(m.how)}</td></tr>`).join('')}
${Object.values(MEASURES).filter(m => !['Parts made', 'Energy', 'Safety stops'].includes(m.label)).map(m => `<tr><th scope="row">${esc(m.label)} <span class="muted small">(${esc(m.unit)})</span></th><td>Worked out</td><td>Robot hourly summaries</td><td>${esc(m.how)} <a href="#/explore">Explore it</a></td></tr>`).join('')}
</tbody></table></div>`, 'reports', 'scorepage');
  document.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { scoreView.days = +b.dataset.days; scorecardPage(focus); });
  if (focus) document.querySelector('.sctable')?.scrollIntoView({ block: 'center' });
}

function rulesPage(id) {
  if (id) return ruleEditor(id);
  const rules = rulesOf(), s = state.data.settings, month = rules.length ? fireRules(rules, ruleCtx(30)) : [];
  const count = r => month.filter(f => f.rule.id === r.id).length, last = r => month.find(f => f.rule.id === r.id);
  const fired = ruleFirings().slice(0, 12);
  const on = rules.filter(r => r.on !== false).length, wk = ruleFirings().length;
  const rLead = rules.length ? `${words(on, true)} of ${words(rules.length)} ${rules.length === 1 ? 'routine is' : 'routines are'} on, and they went off ${wk === 1 ? 'once' : `${words(wk)} times`} in the last 7 days.` : 'No routines yet. Start from one below.';
  page(`${pageHead({ title: 'Routines', lead: rLead, sub: 'Work Halberd does on its own: when something happens on the floor and it matches what you set, Halberd tells people, with a to-do, a note on the timeline, a chat post, a work order or an email. Routines never send anything to a machine.',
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
<aside class="recside hcell" aria-label="This routine in words"><h2>In words</h2><p id="ruleSays" class="rsays"></p><h2>Dry run</h2><div class="seg" role="group" aria-label="Dry run over"><button type="button" data-days="7">Last 7 days</button><button type="button" data-days="28">Last 28 days</button></div><div id="ruleTry"></div></aside></div>`, 'rules', 'rulespage');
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
    { name: 'Service calendar', what: 'Each robot\'s next service as a calendar file for Outlook, Google or Apple Calendar.', on: hasService(s.service), href: '#/reports', go: 'Download' },
    { name: 'Spreadsheet export', what: 'Every hour of every robot as CSV, for Excel or a BI tool.', on: null, href: '#/reports', go: 'Download' },
    { name: 'Parts and quality', what: 'Match inspection results to the robot cycle that made each part.', on: null, href: '#/parts', go: 'Open' },
    { name: 'Explore', what: 'Any measure for any robots by hour, day, shift or week, with how it is worked out. Save views; download as CSV.', on: null, href: '#/explore', go: 'Open' },
    { name: 'Customer job links', what: 'A private link for a customer to follow one job: parts made, when it will be done, on time or not.', on: null, href: '#/jobs', go: 'Open jobs' },
    { name: 'Order import', what: 'Bring open orders in from your ERP or order book as a CSV, and track each one from the robot\'s count.', on: null, href: '#/jobs', go: 'Import' },
  ];
  page(`<h1>Apps</h1>
<p class="lead">Every tool beside the daily pages. What Halberd reads from, each connection's state and data quality are on <a href="#/connections">Connections</a>.</p>
<div class="apps">${apps.map(x => `<a class="app" href="${x.href}"><span class="apph"><b>${esc(x.name)}</b>${x.on == null ? '' : `<span class="appst ${x.on ? 'on' : ''}">${x.on ? 'Connected' : demo && x.demoOff ? 'Not in the demo' : 'Not used yet'}</span>`}</span><span class="small">${esc(x.what)}</span><span class="btn secondary small appgo">${esc(x.go)}</span></a>`).join('')}</div>`, 'apps');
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
  const said = r => r.read ? fmt(r.value) : 'No readings';
  const max = Math.max(1e-9, ...res.rows.map(r => r.value || 0)), W = 720, H = 200, base = H - 24, bw = W / Math.max(1, res.rows.length);
  const tickEvery = Math.ceil(res.rows.length / 8);
  const bars = res.rows.map((r, k) => `<g><title>${esc(r.label)}: ${esc(said(r))}</title>${r.value ? `<rect x="${k * bw + Math.min(2, bw * 0.15)}" y="${base - r.value / max * (base - 8)}" width="${Math.max(1, bw - 2 * Math.min(2, bw * 0.15))}" height="${r.value / max * (base - 8)}"/>` : ''}<rect x="${k * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/>${k % tickEvery === 0 ? `<text x="${k * bw + 2}" y="${H - 6}">${esc(r.label.replace('Week of ', '').replace(/^\w{3} (?=\d)/, ''))}</text>` : ''}</g>`).join('');
  const views = savedViews(), robotSet = v.robots || robots.map(r => r.serial);
  page(`<h1>Explore</h1>
<p class="lead">Any measure for any robots, by hour, day, shift or week. Every measure says how it is worked out. Download the table for Excel.</p>
${views.length ? `<div class="chips" aria-label="Saved views">${views.map((x, k) => `<button type="button" class="chip" data-view="${k}">${esc(x.name)}</button>`).join('')}</div>` : ''}
<div class="listbar exbar">
<label class="filter"><span>Measure</span><select id="exM">${Object.entries(MEASURES).map(([k, m]) => `<option value="${k}"${k === v.measure ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>
<label class="filter"><span>By</span><select id="exBy">${[['hour', 'Hour'], ['day', 'Day'], ['shift', 'Shift'], ['week', 'Week']].map(([k, l]) => `<option value="${k}"${k === v.by ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
<label class="filter"><span>Period</span><select id="exD">${[[2, 'Today and yesterday'], [7, '7 days to today'], [14, '14 days to today'], [28, '4 weeks to today'], [42, '6 weeks to today']].map(([k, l]) => `<option value="${k}"${k === v.days ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
</div>
${state.robots.length < 2 ? '' : `<fieldset class="exrobots"><legend>Robots</legend>${state.robots.map(r => `<label class="check"><input type="checkbox" value="${esc(r.serial)}"${robotSet.includes(r.serial) ? ' checked' : ''}> ${esc(nameOf(r))}</label>`).join('')}</fieldset>`}
<h2>${esc(res.label)}${robots.length === state.robots.length ? '' : `, ${esc(robots.map(nameOf).join(', '))}`}</h2>
${kpis([res.total != null && kpi({ k: 'In all', v: esc(fmt(res.total)) }), res.mean != null && kpi({ k: `${/^[aeiou]|^hour/.test(v.by) ? 'An' : 'A'} ${esc(v.by)} on average`, v: esc(fmt(res.mean)) })])}
${res.unit === '€' && !eurPart() ? '<p class="result">Output value needs the value of a part. <a href="#/settings">Set it in Settings</a>.</p>' : ''}
<svg class="exbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(res.label)} by ${esc(v.by)}"><line x1="0" x2="${W}" y1="${base}" y2="${base}"/>${bars}</svg>
<p class="small muted"><b>How it is worked out.</b> ${esc(res.how)}${res.gaps && res.mean != null ? ` The average leaves out ${res.gaps === 1 ? `the one ${esc(v.by)}` : `the ${res.gaps} ${esc(v.by)}s`} with no readings.` : ''}${(v.measure === 'parts' || v.measure === 'value') && !v.robots ? ` Counted at ${esc(countedAt(nameOf(outputRobot()), state.robots.length))}${state.robots.length > 1 ? ', unless you choose robots above' : ''}.` : ''}${res.best ? ` Best ${esc(v.by)}: ${esc(res.best.label)}, ${esc(fmt(res.best.value))}.` : ''}</p>
<div class="row inputs"><button type="button" class="secondary" id="exCsv">Download as CSV</button><label>Save this view as <input id="exName" maxlength="40" placeholder="Parts by shift, cell 3"></label><button type="button" class="secondary" id="exSave">Save view</button></div>
<div class="listframe"><table class="jobtable"><thead><tr><th scope="col">${esc({ hour: 'Hour', day: 'Day', shift: 'Shift', week: 'Week' }[v.by])}</th><th scope="col">${esc(res.label)}</th></tr></thead>
<tbody>${[...res.rows].reverse().map(r => `<tr><td>${esc(r.label)}</td><td class="n">${esc(said(r))}</td></tr>`).join('')}</tbody></table></div>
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
    const rows = [[v.by, `${res.label} (${res.unit})`], ...res.rows.map(r => [r.iso, r.value == null ? '' : res.unit === '%' ? (r.value * 100).toFixed(1) : +r.value.toFixed(3)])];
    downloadFile(`halberd-${v.measure}-by-${v.by}.csv`, csvText(rows), 'text/csv;charset=utf-8');
  };
}
// The activity log (changes only, not comments), newest first.
const activityHtml = (n = 60) => { const a = (state.data.activity || []).filter(x => x.kind !== 'comment').slice(0, n);
  return a.length ? `<ul class="activity">${a.map(x => `<li><span>${esc(x.what)}</span><span class="small muted">${esc(x.who)}, ${esc(when(x.at * 1000))}</span></li>`).join('')}</ul>` : '<p class="small muted">Nothing yet. Jobs, sign-offs, settings and customer links show here as people change them.</p>'; };


export { analyticsPage, notesPage, moneyPage, scorecardPage, rulesPage, timelinePage, jobPage, explorePage, jobsPage, appsPage, shiftsPage, tvPage, whyPage, robotsPage, robotPage, linePage, weeksRoute, partsPage, reportsPage, reportPage, settingsPage, connectPage, accountPage, handoverPage, monthPage, trialPage, dayOnePage, machineRoute };
