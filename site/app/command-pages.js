// The command centre's pages other than Overview: Fleet and the asset profile, Tasks, Maintenance, Intelligence, Safety,
// Production, Financials, the map and Definitions. Loaded on first visit; the shared helpers stay in command.js.
import { fleetSummary, taskLog, KINDS, KIND_PLURAL } from './engine/fleetview.js';
import { insights } from './engine/intel.js';
import { LIMITS } from './engine/rules.js';
import { JOINT_WATCH_C, JOINT_ACT_C } from './engine/fleet.js';
import { allocate, taskStats, demoQueue } from './engine/planner.js';
import { describeAction } from './engine/sim.js';
import { HEADLINE, tally, fleetTally, addTallies, headline } from './engine/scorecard.js';
import { METRICS, BASE_DAYS, MIN_DAYS, WATCH_Z, ACT_Z, unusualDays } from './engine/anomaly.js';
import { stopsLevel } from './engine/stops.js';
import { hasService, sortServices, undated } from './engine/insights.js';
import { economics, weakest, scenario, sensitivity, SCENARIOS } from './engine/economics.js';
import { ask } from './engine/ask.js';
import { yrs as sayYrs, countedAt } from './engine/say.js';
import { factsOf, maintenanceSpend } from './engine/model.js';
import { METRIC_DEFS, fmtMetric } from './engine/metrics.js';
import { known } from './engine/measures.js';
import { hbars as barList } from './charts.js';
import { floorLayout, areaKind } from './engine/layout.js';
import { floorView, pictureSvg, selectOn, floorSize, fitFloor, floorAbout } from './floor-view.js';
import { MARKS, doing, mark, mkSvg } from './marks.js';
import { kpi } from './kpi.js';
import { planView } from './plan-view.js';
import { UR_MODELS } from './engine/line.js';
import { stillMap, stillFits, STILL_CREDIT } from './still-map.js';
import { simDo } from './sim-panel.js';
import { humanoidParts, amrParts, fleetSlots, fleetEvents } from './engine/workspace.js';
import { art } from './art.js';

import { shareNote, shownSaving } from './engine/costs.js';
import { findingHref, sayCheck } from './engine/steps.js';
import { tooLate } from './engine/schedule.js';
import { itemOn } from './engine/inbox.js';
import { freshHtml, freshSite, healthKnown, quietNotes } from './fresh.js';
import { H, DAY, esc, pc, num, hrs, LEVEL, sigOf, fleetEnd, allRows, groupScore, ownCosts, costsOf, moneyFigs, labourRate, ctxOf, modelOf, econOpts, econRows, askCtx, ptag, evWords, dShort, kindIcon, simTag, learnNote, word, timeBars, planned, dayStartOf, daily, siteInbox, stepOn, whatHtml, pressStep, safetyIncidents, safeMark, dueOf, orderPlan, lineRate, lateRow, basis, mapView, mapItems, floorIssues, tooNew, robotFig, allWell, nw, nwc, pl } from './command.js';
import { profileHtml, defLink } from './profile.js';

const eur2 = v => v == null ? 'n/a' : `€${v.toFixed(2)}`;
// Act now and Watch are counted over assets (robots and machines), the same on every page: Overview, Map, Fleet.
const levelCounts = all => { const every = [...all.rows, ...all.machines]; return { act: every.filter(r => r.level === 'act').length, watch: every.filter(r => r.level === 'watch').length }; };
// A small line of the baseline days with the checked day as a dot at the end.
function baseSpark(a) {
  const v = [...a.base.map(b => b.v), a.observed], lo = Math.min(...v), hi = Math.max(...v), W = 120, Hh = 28, x = k => 2 + k / (v.length - 1) * (W - 6), y = t => 3 + (1 - (t - lo) / Math.max(1e-9, hi - lo)) * (Hh - 6);
  return `<svg class="bspark" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="The ${a.base.length} days before, then the day checked"><line class="g" x1="2" x2="${W - 4}" y1="${y(a.expected).toFixed(1)}" y2="${y(a.expected).toFixed(1)}"/><polyline points="${v.slice(0, -1).map((t, k) => `${x(k).toFixed(1)},${y(t).toFixed(1)}`).join(' ')}"/><circle class="${a.level}" cx="${x(v.length - 1).toFixed(1)}" cy="${y(a.observed).toFixed(1)}" r="3"/></svg>`;
}
function anomTable(A) {
  if (A.learning.length && A.learning.length >= A.checked) return `<p class="result">It is too early to say: a day is compared with at least ${MIN_DAYS} working days before it, and there are fewer than that so far.</p>`;
  if (!A.list.length) return `<p class="result">Nothing unusual in the last 7 days: every robot's figures were within their usual range.${A.learning.length ? ` ${A.learning.length} robot${A.learning.length > 1 ? 's have' : ' has'} too little history to check yet.` : ''}</p>`;
  return `<div class="tablewrap"><table class="ftable stack-sm anomtable"><thead><tr><th>Robot</th><th>When</th><th>Metric</th><th class="n">Observed</th><th class="n">Expected</th><th class="n">Difference</th><th>Before and the day</th><th>Status</th></tr></thead><tbody>${A.list.map(a => { const M = METRICS[a.metric];
    return `<tr><td data-label="Robot"><a href="${a.asset.href}">${kindIcon(a.asset.kind)}${esc(a.asset.name)}</a></td><td data-label="When">${esc(a.days > 1 ? `${dShort(a.from)} to ${dShort(a.until)}` : dShort(a.day))}</td><td data-label="Metric">${esc(M.label)}<span class="small muted">${esc(a.means)}</span></td><td class="n" data-label="Observed">${esc(M.fmt(a.observed))}</td><td class="n" data-label="Expected">${esc(M.fmt(a.expected))}</td><td class="n" data-label="Difference">${esc(M.diff(a.diff))}${a.rel != null && M.unit !== '%' ? `<span class="small muted">${a.rel > 0 ? '+' : '−'}${Math.abs(Math.round(a.rel * 100))}%</span>` : ''}</td><td data-label="Before and the day">${baseSpark(a)}</td><td data-label="Status"><span class="lvl ${a.level}">${mark(a.level)}${LEVEL[a.level]}</span><span class="small muted">${a.z.toFixed(1)} × usual spread</span></td></tr>`; }).join('')}</tbody></table></div>`;
}
function changedHtml(C) {
  if (!C.byAsset.length) return '<p class="result">There are not two weeks of data yet, so there is nothing to compare.</p>';
  const moved = C.byAsset.filter(a => Math.abs(a.diff) >= 1);
  return `<div class="cards c2"><div><h2>What changed against last week</h2><ul class="ablocks">${C.text.map((t, k) => `<li>${ptag(k ? 'calculated' : 'fact')}<span>${esc(t)}</span></li>`).join('')}</ul>
<p class="fsec">By cause</p>${barList(C.byCause.map(c => ({ label: c.label, value: Math.round(c.units) })), { unit: 'units', signed: true })}
<p class="small muted cardfoot">Work done (cycles for arms, tasks for the others) in the last 7 days against the 7 before. Each cause is the minutes it took more or less than last week, times the robot's units per running minute, so the causes add up to the change. "Accounts for" means it moved with the change, not that it caused it.</p></div>
<div><h2>By robot</h2>${moved.length ? barList(moved.slice(0, 12).map(a => ({ label: a.asset.name, value: Math.round(a.diff), href: a.asset.href })), { unit: 'units', signed: true }) : '<p class="small muted">No robot changed by a unit or more.</p>'}
<p class="small muted cardfoot">Largest change first: ${num(C.total.before)} units the week before, ${num(C.total.now)} this week.</p></div></div>`;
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
const STATUSES = ['Working', 'Idle', 'Charging', 'Stopped', 'Fault', 'Offline'];

const arrow = up => `<svg class="darr" viewBox="0 0 10 10" aria-hidden="true"><path d="${up ? 'M5 1.5L9 8H1z' : 'M5 8.5L1 2h8z'}"/></svg>`;
// change: a share (0.03 = 3%) or points (pts: true). Flat changes say so rather than showing an arrow.
function delta(now, before, { pts = false } = {}) {
  if (now == null || before == null || (!pts && !before)) return '<span class="delta muted">No week before to compare</span>';
  const c = pts ? (now - before) * 100 : (now - before) / before * 100, r = Math.round(c);
  if (!r) return '<span class="delta">Same as the week before</span>';
  return `<span class="delta">${arrow(r > 0)}${r > 0 ? '+' : ''}${r}${pts ? ' pts' : '%'} on the week before</span>`;
}

// The production chart: units out each working day against the target, two lines with the days marked.
function prodChart(D) {
  const ds = D.days; if (ds.length < 2 || !ds.some(d => d.out)) return '<p class="small muted">Not enough days recorded yet to draw a trend.</p>';
  const tz = H.state.site.timezone, W = 640, Hh = 220, L = 60, R = 24, T = 14, B = 34, goal = ds.some(d => d.target);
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
  return `<figure class="pchart" id="prodChart"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(D.unit)} each working day${goal ? ` against ${esc(D.targetName.toLowerCase())}` : ''}, the last two weeks">
<g class="pgrid">${grid.join('')}</g>
<g class="pxl">${ds.map((d, i) => i % every === (ds.length - 1) % every ? `<text x="${x(i).toFixed(1)}" y="${Hh - 12}" text-anchor="middle">${esc(lab(d))}</text>` : '').join('')}</g>
${goal ? `<path class="ptgt" d="${path('target')}"/>` : ''}<path class="pact" d="${path('out')}"/>${part ? `${goal ? `<path class="ptgt psofar" d="${tail('target')}"/>` : ''}<path class="pact psofar" d="${tail('out')}"/><text class="psofarl" x="${(x(nFull) - 8).toFixed(1)}" y="${(y(ds[nFull].out) + 18).toFixed(1)}" text-anchor="end">so far</text>` : ''}
${ds.map((d, i) => `<circle class="pdot${d.partial ? ' psofar' : ''}" cx="${x(i).toFixed(1)}" cy="${y(d.out).toFixed(1)}" r="3.5"/>`).join('')}
<line class="phair" id="pHair" x1="0" x2="0" y1="${T}" y2="${Hh - B}" visibility="hidden"/>
${ds.map((d, i) => `<rect class="phit" data-i="${i}" x="${(x(i) - (W - L - R) / (ds.length - 1) / 2).toFixed(1)}" y="${T}" width="${((W - L - R) / (ds.length - 1)).toFixed(1)}" height="${Hh - T - B}"/>`).join('')}
</svg><div class="ptip" id="pTip" hidden></div>
${goal ? `<figcaption class="pkey"><span><i class="k-act"></i>Made</span><span><i class="k-tgt"></i>${esc(D.targetName)}</span></figcaption>` : ''}</figure>
<table class="vh"><caption>${esc(D.unit)} by day</caption><tr><th>Day</th><th>Made</th>${goal ? `<th>${esc(D.targetName)}</th>` : ''}</tr>${ds.map(d => `<tr><td>${esc(lab(d))}${d.partial ? ', so far' : ''}</td><td>${num(d.out)}</td>${goal ? `<td>${num(d.target)}</td>` : ''}</tr>`).join('')}</table>`;
}
function bindProdChart(D) {
  const fig = document.getElementById('prodChart'); if (!fig) return;
  const tip = document.getElementById('pTip'), hair = document.getElementById('pHair'), tz = H.state.site.timezone, ds = D.days;
  const show = el => { const i = +el.dataset.i, d = ds[i], r = el.getBoundingClientRect(), f = fig.getBoundingClientRect(), cx = +el.getAttribute('x') + +el.getAttribute('width') / 2;
    hair.setAttribute('x1', cx); hair.setAttribute('x2', cx); hair.setAttribute('visibility', 'visible');
    const sh = d.target ? d.out / d.target : null;
    tip.innerHTML = `<b>${esc(new Date(d.a * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'short' }))}</b><span>Made <b>${num(d.out)}</b> ${esc(D.unit)}</span>${d.target ? `<span>${esc(D.targetName)} ${num(d.target)}, ${pc(sh)}</span>` : ''}`;
    tip.hidden = false; const left = r.left - f.left + r.width / 2; tip.style.left = `${Math.max(70, Math.min(f.width - 70, left))}px`; };
  fig.querySelectorAll('.phit').forEach(el => { el.addEventListener('mouseenter', () => show(el)); });
  fig.addEventListener('mouseleave', () => { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); });
  fig.addEventListener('click', () => { location.hash = '#/production'; });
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
  const tabs = () => { const n = k => rows.filter(r => !k || r.kind === k).length, b = (k, w) => `<button type="button" data-kind="${k}" aria-pressed="${fleetView.kind === k}">${k ? kindIcon(k) : ''}${esc(w)} <b>${n(k)}</b></button>`;
    return b('', 'All') + ['arm', 'humanoid', 'amr', 'machine'].filter(k => rows.some(r => r.kind === k)).map(k => b(k, k === 'machine' ? 'Machines' : KIND_PLURAL[k])).join(''); };
  const draw = () => {
    document.getElementById('fleetTabs').innerHTML = tabs();
    document.querySelectorAll('#fleetTabs button').forEach(t => { t.onclick = () => { fleetView.kind = t.dataset.kind; draw(); }; });
    const v = fleetView, q = v.q.trim().toLowerCase();
    const list = rows.filter(r => (!v.kind || r.kind === v.kind) && (!v.status || r.status === v.status) && (!q || `${r.name} ${r.maker || ''} ${r.model || ''} ${r.area || ''}`.toLowerCase().includes(q)))
      .sort((a, b) => v.sort === 'util' ? (b.utilisation ?? -1) - (a.utilisation ?? -1) : v.sort === 'name' ? a.name.localeCompare(b.name) : order[a.level] - order[b.level] || a.name.localeCompare(b.name));
    document.getElementById('fleetRows').innerHTML = list.length ? list.map(r => `<tr${__WORKSPACES__ && r.fresh?.old ? ' class="fr-row"' : ''}><td><a href="${r.href}" class="rowlink"${r.kind !== 'machine' ? ` data-asset="${esc(r.id)}"` : ''}>${kindIcon(r.kind)}<b>${esc(r.name)}</b></a>${simTag(r)}</td>
<td>${esc(r.kind === 'machine' ? 'Machine' : KINDS[r.kind])}<span class="small muted">${esc([r.maker, r.model].filter(Boolean).join(' '))}</span></td>
<td>${__WORKSPACES__ && r.word ? '' : r.status ? `${doing(r.status)}<span class="small muted">${esc(r.task || '')}</span>` : r.ran != null ? `<span class="small">Running ${pc(r.ran)} of the time it was on</span>` : `<span class="small muted">${esc(r.note || 'n/a')}</span>`}${__WORKSPACES__ ? `<span class="${r.word ? '' : 'small '}fr-line">${freshHtml(r.fresh)}</span>` : ''}</td>
<td>${esc(r.area || '')}</td><td class="n">${r.battery != null ? `${Math.round(r.battery)}%` : '<span class="muted">n/a</span>'}</td>
<td class="n">${r.utilisation != null ? `<span class="ubar" role="img" aria-label="${pc(r.utilisation)} utilisation"><i style="width:${Math.min(100, r.utilisation * 100).toFixed(0)}%"></i></span>` : ''}${pc(r.utilisation)}</td><td class="n">${r.done != null ? num(r.done) : ''}</td><td>${__WORKSPACES__ && !healthKnown(r) ? '<span class="muted">Not known</span>' : `<span class="lvl ${r.level}">${mark(r.level)}${LEVEL[r.level]}</span>`}${worst(r) ? `<span class="small muted">${esc(worst(r))}</span>` : ''}</td></tr>`).join('')
      : `<tr><td colspan="8" class="empty">No robots match. <button type="button" class="linkbtn" id="fleetReset">Clear the search and filter</button></td></tr>`;
    const rb = document.getElementById('fleetReset'); if (rb) rb.onclick = () => { fleetView.q = ''; fleetView.kind = ''; fleetView.status = ''; document.getElementById('fleetQ').value = ''; document.getElementById('fleetStatus').value = ''; draw(); };
    document.getElementById('fleetCount').textContent = `${list.length} of ${rows.length}`;
  };
  const kinds = [...new Set(rows.map(r => r.kind))];
  const end = H.dataEnd() || fleetEnd(all.fleet), G = groupScore(end - 7 * DAY, end) || {}, robs = all.rows;
  const working = robs.filter(r => r.status === 'Working').length, nAct = rows.filter(r => r.level === 'act').length, nWatch = rows.filter(r => r.level === 'watch').length;
  const nQuiet = __WORKSPACES__ && robs.length ? robs.filter(r => r.fresh?.old).length : 0;
  // One robot is spoken of by name; while its normal is being learned nothing is said about its health but that.
  const only = robs.length === 1 && !all.machines?.length ? robs[0] : null, learning = learnNote(robs);
  const fLead = __WORKSPACES__ && only?.notNow ? `${esc(only.notNow)}${only.level === 'act' ? ' It needs action.' : ''}` : __WORKSPACES__ && robs.length > 1 && robs.every(r => r.fresh?.old) ? `No robot is sending readings, so what they are doing is not known.` : only ? `${esc(only.name)} is ${String(only.status || 'Offline').toLowerCase()}. ${learning || (only.level === 'act' ? 'It needs action now.' : only.level === 'watch' ? 'It is worth watching.' : 'Every check is at its normal.')}` : `${nwc(working)} of ${nw(robs.length)} ${pl(robs.length, 'robot', 'robots')} ${working === 1 ? 'is' : 'are'} working${all.machines?.length ? `, beside ${nw(all.machines.length)} ${pl(all.machines.length, 'machine', 'machines')}` : ''}. ${nAct ? `${nwc(nAct)} ${pl(nAct, 'needs', 'need')} action now` : 'None needs action now'}${nWatch ? ` and ${nw(nWatch)} ${pl(nWatch, 'is', 'are')} worth watching` : ''}.`;
  // On a phone the machines come first: the sentence at the top already says most of the figures, which follow the list there.
  const small = matchMedia('(max-width: 720px)').matches, figs = `<div class="kpis">${kpi({ id: 'flN', k: 'Robots', v: num(robs.length), sub: all.machines.length ? `and ${num(all.machines.length)} machines` : '', how: 'Robot arms, humanoids and mobile robots on this site.' })}
${kpi({ id: 'flW', k: 'Working now', v: __WORKSPACES__ && nQuiet === robs.length ? 'Not known' : num(working), sub: `of ${num(robs.length)} ${pl(robs.length, 'robot', 'robots')}${__WORKSPACES__ && nQuiet && nQuiet < robs.length ? `, ${num(nQuiet)} not known` : ''}`, how: 'Robots running a program or a task at the last reading.' })}
${kpi({ id: 'flU', k: 'Utilisation, 7 days', v: pc(G.utilisation), how: esc(HEADLINE.utilisation.how) })}
${kpi({ id: 'flH', k: 'Needs attention', v: num(nAct + nWatch), sub: nAct ? `<span class="stat act">${mark('act')}${nAct} act now</span>` : nWatch ? `<span class="stat watch">${mark('watch')}${nWatch} to watch</span>` : learning ? `<span class="stat">${mark('learning')}Learning until ${esc(dShort(Math.max(...robs.map(r => r.learnUntil || 0))))}</span>` : __WORKSPACES__ && nQuiet ? '<span class="muted">Found up to the last readings</span>' : `<span class="stat ok">${mark('ok')}${only ? 'At its normal' : 'All at their normal'}</span>`, how: 'Robots and machines with a finding to act on or watch.' })}</div>${H.unreadNote(G)}`;
  H.page(`${H.pageHead({ title: 'Fleet', lead: fLead, sub: `Every robot and machine on the site: what it is doing, where, and how it is.${__WORKSPACES__ ? ` ${freshHtml(freshSite(all), { top: true })}` : ''}`, actions: all.fleet ? '<a class="btn secondary" href="#/worklog">Work log</a>' : '' })}
${small ? '' : figs}
<div class="seg fltabs" id="fleetTabs" role="group" aria-label="Show a kind of equipment"></div>
<div class="listbar"><label class="srch"><span class="vh">Search the fleet</span><input type="search" id="fleetQ" placeholder="Search by name, maker or area" value="${esc(fleetView.q)}"></label>
<details class="flfilter"${small && !fleetView.status ? '' : ' open'}><summary class="btn secondary">Filter and sort</summary><div class="flrow"><label>Status <select id="fleetStatus"><option value="">All</option>${STATUSES.filter(st => rows.some(r => r.status === st)).map(st => `<option${st === fleetView.status ? ' selected' : ''}>${st}</option>`).join('')}</select></label>
<label>Sort <select id="fleetSort">${[['level', 'Needs attention first'], ['util', 'Busiest first'], ['name', 'Name']].map(([k, w]) => `<option value="${k}"${k === fleetView.sort ? ' selected' : ''}>${w}</option>`).join('')}</select></label></div></details><span class="small muted" id="fleetCount"></span></div>
<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>Robot</th><th>Kind</th><th>Status</th><th>Area</th><th class="n">Battery</th><th class="n">Utilisation</th><th class="n">Done, 7 days</th><th>Health</th></tr></thead><tbody id="fleetRows"></tbody></table></div>
${small ? figs : ''}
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
${kpi({ id: 'pStatus', k: 'Now', v: doing(r.status), sub: r.task && r.task !== r.status ? esc(r.task) : '', how: r.area === 'Charging' ? 'At the charging docks.' : `In ${esc(r.area)}.` })}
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
    machineHtml: () => `${figs}<h2 class="ws-h2">How it is</h2><ul class="alerts">${r.findings.map(f => `<li class="${f.level}"><span class="arow">${mark(f.level)}<span>${(f.level === 'watch' || f.level === 'act') && findingHref(`${id}:${f.check}`) ? `<a href="${esc(findingHref(`${id}:${f.check}`))}"><b>${esc(sayCheck(f))}</b></a>` : `<b>${esc(sayCheck(f))}</b>`}<span class="small muted">${esc(f.detail)}</span></span><span class="lvl ${f.level}">${LEVEL[f.level]}</span></span></li>`).join('')}</ul>`,
    dayHtml: () => `<h2 class="ws-h2">Each day</h2><div class="tablewrap"><table class="mini"><thead><tr><th>Day</th><th class="n">Working</th><th class="n">Tasks</th>${r.kind === 'humanoid' ? '<th class="n">Hottest joint</th>' : ''}</tr></thead><tbody>${days.filter(d => d.sched).map(d => `<tr><td>${esc(new Date(d.d * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''))}</td><td class="n">${pc(d.work / d.sched)}</td><td class="n">${num(d.done)}</td>${r.kind === 'humanoid' ? `<td class="n">${Math.round(d.jc)} °C</td>` : ''}</tr>`).join('')}</tbody></table></div>
<h2 class="ws-h2">Over the weeks</h2>${profileHtml(id)}`,
    record: {
      maintenance: ['Maintenance', () => `<p>${esc(svc ? svc.detail : 'No service interval set.')}</p><p class="small muted">Planned upkeep: 30 minutes every Monday at the start of the early shift.</p>`],
      faults: ['Failed tasks', () => `${fails.length ? `<div class="tablewrap"><table class="mini"><thead><tr><th>Why it failed</th><th class="n">Times, 7 days</th></tr></thead><tbody>${fails.map(([w, n]) => `<tr><td>${esc(w)}</td><td class="n">${num(n)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No failed tasks in the last 7 days.</p>'}${taskTable(t.list.filter(x => !x.ok).slice(0, 12), false)}`],
      costs: ['Costs', () => `<dl class="ws-dl"><dt>Cost per task</dt><dd>${eur2(cost?.perTask)} <span class="small muted">estimate</span></dd><dt>To own and run</dt><dd>About ${eur2(cost?.perHour)} an hour</dd></dl>`],
      config: ['Configuration', () => `<dl class="ws-dl"><dt>Kind</dt><dd>${esc(KINDS[r.kind])}</dd><dt>Model</dt><dd>${esc([r.maker, r.model].filter(Boolean).join(' ') || 'n/a')}</dd><dt>Works in</dt><dd>${esc(r.home || r.area || 'n/a')}</dd><dt>Task</dt><dd>${esc(r.task || 'n/a')}</dd></dl>`],
      tasks: ['Tasks', () => `${taskTable(t.list.slice(0, 20), false)}<p class="small"><a href="#/worklog?robot=${encodeURIComponent(id)}">Every task</a></p>`],
      history: ['History', () => '<div id="apRec"></div>'] },
    after: (view, k) => { const box = k === 'history' && document.getElementById('apRec'); if (box) import('./approvals-page.js').then(m => m.historyBlock(box, { robot: id }, { named: true, title: '<h2>History</h2>' })); } };
  r._ws = W;
  const head = () => { const N = art.headStep(id, base);
    return `${H.pageHead({ back: ['#/fleet', 'Fleet'], title: r.name, status: `<span class="lvl ${r.level}">${mark(r.level)}${LEVEL[r.level]}</span>${simTag(r)}`, actions: N.html, lead: N.lead, sub: `${esc(KINDS[r.kind])}${r.maker || r.model ? `, ${esc([r.maker, r.model].filter(Boolean).join(' '))}` : ''}. Works in ${esc(r.home || r.area)}.` })}${N.what}`; };
  const draw = () => { H.page(`${head()}${art.workspaceHtml(m, sub).replace('<nav class="ws-views"', `<nav class="ws-views" data-id="${esc(id)}"`)}`, 'fleet', 'wide', document.querySelector(`.ws-views[data-id="${CSS.escape(id)}"]`) ? '.ws-views' : null);
    art.bindWorkspace(m, sub, draw);
    art.bindHead(id, () => profilePage(id, sub)); };
  draw();
}

// ---- Tasks ---------------------------------------------------------------------------------------------------------
const tm = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: H.state.site.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit' });
function taskTable(list, withRobot = true) {
  if (!list.length) return '<p class="small muted">No tasks in this period.</p>';
  return `<div class="tablewrap"><table class="ftable"><thead><tr><th>When</th>${withRobot ? '<th>Robot</th>' : ''}<th>Task</th><th class="n">Took</th><th>Result</th></tr></thead><tbody>${list.map(t => `<tr><td>${esc(tm(t.at))}</td>${withRobot ? `<td class="nw"><a href="#/fleet/${encodeURIComponent(t.id)}">${esc(t.id)}</a></td>` : ''}<td>${esc(t.task)}</td><td class="n">${Math.round(t.sec)} s</td><td>${t.ok ? `<span class="stat ok">${mark('ok')}Done</span>` : `<span class="stat act">${mark('act')}${esc(t.reason)}</span>`}</td></tr>`).join('')}</tbody></table></div>`;
}
const taskView = { robot: '', result: 'fail', page: 1, q: '', pri: '', sort: 'start', dir: 1 };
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
<div class="cards c1">${planned('Task allocation', 'George suggests which robot takes each task, for mobile robots and humanoids. Support for them is in development; open the mixed-fleet demo to see it.')}</div>`, 'worklog', 'wide');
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
<td>${r.priority === 'High' ? `<span class="ptag2 act">${mark('act')}High</span>` : `<span class="small">${r.priority}</span>`}</td><td>${doing(r.status)}</td>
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
  H.page(`${H.pageHead({ title: 'Work log', sub: `What each robot was asked to do: the queue now, the plan George suggests for it, and every task of the last 7 days. Data to ${esc(tm(P.now))}.` })}
<div class="kpis">${kpi({ id: 'tQueue', k: 'Queued, next hour', v: num(nQ), sub: `${P.rows.filter(r => r.status === 'Queued' && r.priority === 'High').length} high priority`, how: 'Tasks waiting for a robot, each with a suggested robot.' })}
${kpi({ id: 'tRun', k: 'In progress, now', v: num(nR), sub: `of ${P.fr.length} robots`, how: 'Robots working on a task at the last reading.' })}
${kpi({ id: 'tDone', k: 'Done, 7 days', v: num(t.done), how: 'Tasks finished first time.' })}
${kpi({ id: 'tFail', k: 'Failed, 7 days', v: num(t.failed), sig: sigOf(1 - t.failed / Math.max(1, tried), 0.97, 0.9), sub: `${pc(t.failed / Math.max(1, tried))} of tasks`, how: 'Tasks that had to be given again.' })}
${kpi({ id: 'tAvg', k: 'Average task, 7 days', v: t.avgSec != null ? `${Math.round(t.avgSec)} s` : 'n/a', how: 'From start to finish, every kind of task.' })}</div>
<div class="cards c1"><div><h2>Task timeline</h2>${taskTimeline(P)}<p class="small muted cardfoot">The last hour of each robot's tasks as recorded, and the next hour as George suggests it. Select a task to open its robot or its row below.</p></div></div>
<div class="cards c2"><div><h2>Why tasks failed, 7 days</h2>${t.reasons.length ? `<ul class="pareto2">${t.reasons.map(([k, n]) => `<li><span>${esc(k)}</span><span class="pbar"><i class="t-neutral" style="width:${(n / failMax * 100).toFixed(1)}%"></i></span><b>${num(n)}<span class="small muted"> ${pc(n / Math.max(1, t.failed))}</span></b></li>`).join('')}</ul>` : '<p class="small muted">No failed tasks.</p>'}</div>
<div><h2>Failing again and again</h2>${t.repeated.length ? `<ul class="alerts">${t.repeated.slice(0, 6).map(x => `<li class="act"><a href="#/fleet/${encodeURIComponent(x.id)}">${mark('act')}<span><b>${esc(x.id)}: ${esc(x.reason.toLowerCase())}</b><span class="small muted">${num(x.n)} times in 7 days</span></span></a></li>`).join('')}</ul>${t.repeated.length > 6 ? `<p class="small muted cardfoot">And ${t.repeated.length - 6} more. Filter the task log below by robot to see them.</p>` : ''}` : '<p class="small muted">No robot failed the same way three times.</p>'}</div></div>
<div class="cards c1"><div><h2>Queue and suggested plan</h2>
<p class="small muted">George suggests a robot for each task: the one that would finish it first, counting when it is free, travel, a charge if its battery needs one, its own time for the task and how often it gets it right first time. Nothing is sent to a robot; your fleet software does that.${P.behind.length ? ` ${esc(P.behind.join(' and '))} ${P.behind.length > 1 ? 'are' : 'is'} behind target, so deliveries there come first.` : ''}${P.out.length ? ` Left out: ${P.out.map(o => `${esc(o.id)} (${esc(o.why)})`).join(', ')}.` : ''}</p>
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
  const M = modelOf(), end = M.site.end, period = { from: end - 28 * DAY, to: end }, labour = labourRate();
  const rowOf = new Map(all.rows.map(r => [r.id, r]));
  const hrefOf = a => rowOf.get(a.id)?.href || (a.feed === 'machine' ? H.machineHref(a.id.slice(2)) : `#/fleet/${encodeURIComponent(a.id)}`);
  const list = M.assets.map(a => ({ a, f: known(factsOf(M, { asset: a.id }, period), [a.feed]), sp: maintenanceSpend(M, { asset: a.id }, period, { labour }) }))
    .filter(x => x.f.runtime > 0 || x.f.failures || x.sp.events).sort((p, q) => q.f.failures - p.f.failures || q.sp.total - p.sp.total);
  const T = known(factsOf(M, { machines: true }, period), M.assets.map(a => a.feed)), tsp = maintenanceSpend(M, {}, period, { labour });
  const mtbf = f => f.mtbf == null ? (f.mtbfAtLeast ? `at least ${fmtMetric('mtbf', f.mtbfAtLeast)}` : 'n/a') : fmtMetric('mtbf', f.mtbf);
  const cost = sp => sp.priced || sp.partsEur ? fmtMetric('maintenanceCost', sp.total) : sp.events ? 'not priced' : 'None logged';
  const tr = (name, f, sp, cls = '') => `<tr class="${cls}">${name}<td class="n" data-label="Running">${esc(fmtMetric('runtime', f.runtime))}</td><td class="n" data-label="Failures">${num(f.failures)}</td><td class="n" data-label="MTBF">${esc(mtbf(f))}</td><td class="n" data-label="MTTR">${esc(f.mttr == null ? 'n/a' : fmtMetric('mttr', f.mttr))}</td><td class="n" data-label="Fault time">${esc(fmtMetric('faultTime', f.faultTime))}</td><td class="n" data-label="Maintenance">${esc(fmtMetric('maintenanceTime', f.maintenanceTime))}</td><td class="n" data-label="Cost">${esc(cost(sp))}</td></tr>`;
  return `<div class="cards c1"><div><h2>Failures and repairs, 28 days</h2><div class="tablewrap"><table class="ftable stack-sm reltable"><thead><tr><th>Asset</th><th class="n">${defLink('runtime')}</th><th class="n">${defLink('failures')}</th><th class="n">${defLink('mtbf')}</th><th class="n">${defLink('mttr')}</th><th class="n">${defLink('faultTime')}</th><th class="n">${defLink('maintenanceTime')}</th><th class="n">${defLink('maintenanceCost')}</th></tr></thead><tbody>
${list.map(({ a, f, sp }) => tr(`<td data-label="Asset"><a href="${hrefOf(a)}">${kindIcon(a.feed === 'machine' ? 'machine' : a.kind)}${esc(rowOf.get(a.id)?.name || a.name)}</a>${a.source === 'simulated' && a.feed === 'fleet' ? ' <span class="simtag">Simulated</span>' : ''}</td>`, f, sp)).join('')}
</tbody><tfoot>${tr('<th scope="row" data-label="Asset">Site, every asset</th>', T, tsp, 'reltotal')}</tfoot></table></div>
<p class="small muted cardfoot">${basis('calculated')} From each asset's records: a failure is a stop, an emergency stop or an alarm; MTTR uses repairs with a known length (an arm's restart, a fault's or alarm's minutes). Maintenance cost is recorded labour hours at €${labour} an hour plus parts${tsp.events > tsp.priced ? `; ${num(tsp.events - tsp.priced)} events have no recorded hours and are counted but not priced` : ''}. The site row adds up every asset's records.</p></div></div>`;
}
function maintenancePage() {
  if (noData('maintenance', 'Maintenance')) return;
  const all = allRows(), rows = all.rows, sum = fleetSummary([...rows, ...all.machines]), end = H.dataEnd() || fleetEnd(all.fleet);
  const due = sortServices(rows.filter(r => r.service)), dated = due.some(r => r.service.says || r.service.note);
  const health = rows.filter(r => r.findings?.length).map(r => ({ r, worst: r.findings.filter(f => f.level !== 'ok') }));
  const overdue = due.filter(r => r.service.overdue), soon = due.filter(r => !r.service.overdue && r.service.days != null && r.service.days <= 14);
  const acts = sum.alerts.filter(a => a.check !== 'Service'), nAct = acts.filter(a => a.level === 'act').length;
  // Upcoming service as a timeline: the next 30 days, overdue ones pinned left of Now.
  const tl = (() => { if (!due.length) return '<p class="small muted"><a href="#/settings">Add a service interval</a> to see when each robot is due.</p>';
    const W = 640, L = 140, R = 56, rowH = 26, T = 18, span = 30, list = due.slice(0, 12), Hh = T + list.length * rowH + 22, x = d => L + 24 + Math.min(span, Math.max(0, d)) / span * (W - L - R - 24);
    const ticks = [0, 7, 14, 21, 28].map(d => `<line class="g" x1="${x(d)}" x2="${x(d)}" y1="${T - 6}" y2="${Hh - 18}"/><text class="ax" x="${x(d)}" y="${Hh - 4}" text-anchor="middle">${d ? `${d} days` : 'Today'}</text>`).join('');
    const rowsSvg = list.map((r, k) => { const y = T + k * rowH + rowH / 2, d = r.service.overdue ? -1 : r.service.days, cls = r.service.overdue ? 'sv-over' : d != null && d <= 14 ? 'sv-soon' : 'sv-ok';
      const px = d == null ? null : d < 0 ? L + 8 : x(d);
      return `<a href="${r.href}"><text class="rl" x="${L - 8}" y="${y + 4}" text-anchor="end">${esc(r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name)}</text><line class="sv-track" x1="${L + 24}" x2="${W - R}" y1="${y}" y2="${y}"/>${px != null ? `<rect class="${cls}" x="${(px - 6).toFixed(1)}" y="${y - 6}" width="12" height="12" transform="rotate(45 ${px.toFixed(1)} ${y})"><title>${esc(r.service.says ? `${r.name}: ${r.service.says}` : `${r.name}: ${r.service.overdue ? 'overdue' : `due in about ${r.service.days} days`}, ${num(r.service.hours)} h of work left`)}</title></rect><text class="svt" x="${(px + 12).toFixed(1)}" y="${y + 4}">${r.service.overdue ? 'Overdue' : d > span ? `${d} days` : ''}</text>` : `<text class="svt" x="${L + 28}" y="${y + 4}">${r.service.unknown ? 'No date yet' : r.service.says ? 'Not running lately' : `${num(r.service.hours)} h left`}</text>`}</a>`; }).join('');
    return `<div class="tline"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Service due over the next 30 days">${ticks}<line class="tl-nowline" x1="${L + 24}" x2="${L + 24}" y1="${T - 10}" y2="${Hh - 18}"/>${rowsSvg}</svg></div>
<p class="pkey"><span><i class="k-sv sv-over"></i>Overdue</span><span><i class="k-sv sv-soon"></i>Due within 14 days</span><span><i class="k-sv sv-ok"></i>Later</span></p>`; })();
  // Health ranking: lowest first, as horizontal bars out of 100.
  const ranked = rows.map(r => ({ r, h: healthOf(r) })).filter(x => x.h != null).sort((p, q) => p.h - q.h).slice(0, 10);
  const rank = ranked.length ? `<ul class="pareto2 hbars">${ranked.map(({ r, h }) => { const sg = r.level === 'act' || h < 60 ? 'act' : r.level === 'watch' || h < 85 ? 'watch' : 'ok'; return `<li><a href="${r.href}" data-tip="${esc(r.name)}">${kindIcon(r.kind)}${esc(r.name)}</a><span class="pbar"><i class="t-${sg}" style="width:${h}%"></i></span><b><span class="stat ${sg}">${mark(sg)}${h}</span></b></li>`; }).join('')}</ul>` : '<p class="small muted">No robots with enough data yet.</p>';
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
    return `<tr class="${sg === 'ok' ? '' : `ab-${sg}`}"><td><a href="${sn.href}">${kindIcon(sn.kind)}<b>${esc(sn.name)}</b></a>${sn.sim ? ' <span class="simtag">Simulated</span>' : ''}</td><td>${esc(sn.what)}</td><td>${spk(sn)}</td><td class="n">${esc(sn.fmt(sn.now))}</td><td class="n muted">${esc(sn.fmt(sn.act))}</td><td><span class="stat ${sg}">${mark(sg)}${sg === 'watch' && sn.rising ? 'Rising' : { ok: 'Normal', watch: 'Watch', act: 'Abnormal' }[sg]}</span></td></tr>`; }).join('');
  // Work orders George suggests: one for each finding to act on or watch, and one for each service due.
  const wo = [...acts.map(a => ({ pri: a.level, what: sayCheck(a), href: findingHref(`${a.row.id}:${a.check}`), r: a.row, detail: a.detail || '', by: a.level === 'act' ? 'Before the next shift' : 'This week', over: false })),
    ...due.filter(r => r.service.overdue || (r.service.days != null && r.service.days <= 14)).map(r => ({ pri: r.service.overdue ? 'act' : 'watch', what: 'Service', r, detail: r.service.says ? `${r.service.says}.` : `Every ${num(r.service.every)} h. ${r.service.overdue ? 'Past its interval.' : `${num(r.service.hours)} h of work left.`}`, by: r.service.overdue ? 'Overdue' : `In about ${r.service.days} days`, over: r.service.overdue }))]
    .sort((p, q) => (p.pri === 'act' ? 0 : 1) - (q.pri === 'act' ? 0 : 1));
  const PRI = { act: 'Act now', watch: 'Watch' };
  const mA = wo.filter(w => w.pri === 'act').length, mW = wo.length - mA;
  const uu = undated(rows).length;
  const mLead = mA ? `${nwc(mA)} ${pl(mA, 'job', 'jobs')} to do before the next shift${mW ? `, and ${nw(mW)} more this week` : ''}.` : mW ? `Nothing to fix before the next shift; ${nw(mW)} ${pl(mW, 'job', 'jobs')} this week.` : uu ? `Nothing to fix. ${num(uu)} ${pl(uu, 'robot has a service', 'robots have a service')} that cannot be dated.` : 'Nothing to fix and no service due in the next 14 days.';
  H.page(`${H.pageHead({ title: 'Maintenance', lead: mLead, sub: 'What needs fixing, what is wearing, and when each robot is due a service.', actions: '<a class="btn secondary" href="#/notes">Notes from the floor</a>' })}
<div class="kpis">${kpi({ flag: nAct ? 'act' : null, id: 'mAct', k: 'To act on now', v: num(nAct), how: 'Findings on robots and machines, from their own normal. All of them are in the work orders below.' })}
${kpi({ flag: acts.length - nAct ? 'watch' : null, id: 'mWatch', k: 'To watch', v: num(acts.length - nAct), how: 'Findings that are drifting from normal but do not need action before the next shift.' })}
${kpi({ flag: overdue.length ? 'act' : null, id: 'mOver', k: 'Services overdue', v: num(overdue.length), sub: overdue.length ? esc(overdue.map(r => r.name).slice(0, 2).join(', ')) : '', how: 'Past the hours, date or cycles set for their service.' })}
${kpi({ id: 'mSoon', k: 'Services due, 14 days', v: num(soon.length), how: dated ? 'Days are estimated from running hours or cycles, or counted to the service date. A service that cannot be dated is not in this count.' : 'Days estimated from each robot\'s running hours last week.' })}</div>
<div class="cards c75"><div><h2>Upcoming service</h2>${tl}<p class="small muted cardfoot">${dated ? 'Days are estimated from running hours or cycles, or counted to the service date.' : 'Days estimated from each robot\'s running hours last week.'} Select a robot for its record.</p></div>
<div><h2>Health ranking</h2>${rank}<p class="small muted cardfoot">${rows.some(r => r.level === 'learning') ? `${num(rows.filter(r => r.level === 'learning').length)} still learning their normal, not ranked yet. ` : ''}Lowest first. Calculated out of 100: less 30 for each finding to act on, 12 for each to watch${all.fleet ? ', and up to 10 for failed tasks' : ''}.</p></div></div>
${sensors.length ? `<div class="cards c1"><div><h2>Sensor trends</h2><div class="tablewrap"><table class="ftable stable stack-sm"><thead><tr><th>Robot</th><th>Reading</th><th>Trend</th><th class="n">Now</th><th class="n">Limit</th><th>Status</th></tr></thead><tbody>${sensorRows}</tbody></table></div><p class="small muted cardfoot">The reading nearest its limit on each robot. Arms: a joint's current while moving, against its own normal, by week; Rising means it is climbing steadily, a sign of wear, before it crosses a limit. Humanoids: the hottest joint each day, last 14 days. The line across each trend is the limit.</p></div></div>` : ''}
<div class="cards c1"><div><h2>Work orders</h2>${wo.length ? `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>Priority</th><th>Work</th><th>Robot</th><th>Why</th><th>Do by</th></tr></thead><tbody>${wo.map(w => `<tr class="${w.over ? 'ab-act' : ''}"><td class="nw"><span class="stat ${w.pri}">${mark(w.pri)}${PRI[w.pri]}</span></td><td>${w.href ? `<a href="${esc(w.href)}"><b>${esc(w.what)}</b></a>` : `<b>${esc(w.what)}</b>`}</td><td><a class="rowlink" href="${w.r.href}">${kindIcon(w.r.kind)}${esc(w.r.name)}</a>${simTag(w.r)}</td><td class="small">${esc(w.detail)}</td><td>${esc(w.by)}</td></tr>`).join('')}</tbody></table></div><p class="small muted cardfoot">Suggested from Halberd's findings and service intervals. Send one to your maintenance system from the robot's alert, or set a <a href="#/settings">work order webhook</a>.</p>` : (learnNote(rows) ? `<p class="result">No work to suggest yet. ${learnNote(rows)}</p>` : `<p class="result">No work to do: every robot is at its normal${uu ? `. ${num(uu)} ${pl(uu, 'robot has a service', 'robots have a service')} that cannot be dated` : ' and no service is due in the next 14 days'}.</p>`)}</div></div>
${reliabilityHtml(all)}
<div class="cards c1"><div><h2>Every check, every robot</h2>${!health.some(x => x.r.findings.length) ? `<p class="result">${learnNote(rows) || 'The checks start once a robot has sent 3 days of data.'}</p></div></div>` : `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>Robot</th><th>Check</th><th>What Halberd sees</th><th>Status</th></tr></thead><tbody>${health.flatMap(({ r }) => r.findings.map((f, k) => `<tr><td>${k ? '' : `<a href="${r.href}">${esc(r.name)}</a>${simTag(r)}`}</td><td>${(f.level === 'act' || f.level === 'watch') && findingHref(`${r.id}:${f.check}`) ? `<a href="${esc(findingHref(`${r.id}:${f.check}`))}">${esc(f.check)}</a>` : esc(f.check)}</td><td>${esc(f.detail || '')}</td><td><span class="lvl ${f.level}">${mark(f.level)}${LEVEL[f.level]}</span></td></tr>`)).join('')}</tbody></table></div></div></div>`}
<div class="cards c2">${planned('Predicted failure dates', 'Halberd will give a date range for when a worn part is likely to fail, once enough robots have been followed to the failure. Today it flags the drift.')}${planned('Parts ordering', 'Order the part from the alert. Not built yet: today the alert names the part.')}</div>`, 'maintenance', 'wide');
}

// ---- Intelligence --------------------------------------------------------------------------------------------------
// An insight as a card: the problem, what the data shows (each figure with its kind), the impact, and the next step.
const KIND_WORD = { priority: 'Output', maintenance: 'Maintenance', order: 'Order', opportunity: 'Opportunity' };
const SEV_WORD = { crit: 'Act now', warn: 'Watch', attn: 'Worth a look' };
const icard = i => `<article class="icard ${i.kind}${i.sev ? ` sev-${i.sev}` : ''}"><p class="ikind">${i.sev ? `${mkSvg(i.sev)}<span>${KIND_WORD[i.kind]}, ${SEV_WORD[i.sev].toLowerCase()}</span>` : KIND_WORD[i.kind]}</p><h3>${findingHref(i.issue) ? `<a href="${esc(findingHref(i.issue))}">${esc(i.says ? `${i.says}, ${i.name}` : i.title)}</a>` : esc(i.title)}</h3>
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
  // Questions go to George now; an old link such as #/intelligence?q=changed asks it there.
  const oldQ = location.hash.split('?')[1];
  if (oldQ && new URLSearchParams(oldQ).get('q')) { location.replace(`#/agent?${oldQ}`); return; }
  const actN = A.list.filter(a => a.level === 'act').length;
  const oddDays = unusualDays(A.list);
  const iLead = `${list.length ? `${nwc(list.length)} ${pl(list.length, 'finding', 'findings')} worth knowing this week` : 'Nothing stands out this week'}${A.list.length ? `, and ${nw(oddDays)} ${pl(oddDays, 'day', 'days')} when a robot left its usual range` : ''}.`;
  H.page(`${H.pageHead({ title: 'Intelligence', lead: iLead, sub: 'What the data says this week, why, and what to do: findings, anything unusual, what changed and the trends behind it. Worked out from your own figures by fixed rules and stated methods, with no AI service, so every answer can be checked.' })}
<div class="kpis">${['priority', 'maintenance', 'opportunity'].map(k => kpi({ id: `i${k}`, k: KIND_WORD[k], v: num(list.filter(i => i.kind === k || (k === 'priority' && i.kind === 'order')).length), sub: '', how: { priority: 'Lines short of target and orders that will be late.', maintenance: 'Findings to act on about a robot\'s health.', opportunity: 'Robot time free for more work.' }[k] })).join('')}
${kpi({ id: 'iUnusual', k: 'Unusual', v: num(A.list.length), sub: actN ? `${actN} far from usual` : '', how: 'Readings that left a robot\'s usual range, last 7 days. A run of days counts once.' })}
${kpi({ id: 'iPred', k: 'Predictions', v: num(preds.length), sub: basis('estimated'), how: 'Robots with a raised chance of a failure in the next 3 months.' })}</div>
<div class="cards c1"><div><h2>Worth knowing</h2>${list.length ? `<div class="icards">${list.map(icard).join('')}</div>` : (learnNote(all.rows) ? `<p class="result">Nothing to report yet. ${learnNote(all.rows)}</p>` : `<p class="result">${allWell(all, ctx.lines.length, ctx.orders.rows.length, 'Nothing stands out this week')}</p>`)}</div></div>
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
  const stopF = x => rows.find(r => r.id === x.id)?.findings?.find(f => f.check === 'Safety stops');
  // A robot whose stops have a finding is named as its finding is, and leads to it.
  const found = x => x.type === 'guard' && ['act', 'watch'].includes(stopF(x)?.level);
  const lvl = x => x.type === 'estop' ? 'act' : x.type === 'guard' ? stopsLevel(x.n, stopF(x)) : x.n >= 3 ? 'watch' : null;
  const pri = Object.values(by).map(x => ({ ...x, l: lvl(x) })).filter(x => x.l).sort((a, b) => (a.l === 'act' ? 0 : 1) - (b.l === 'act' ? 0 : 1) || b.n - a.n);
  const priText = x => x.type === 'estop' ? 'Find out who pressed it and why before the next shift.'
    : x.type === 'guard' ? stopF(x)?.cause ? stopF(x).detail : 'In 7 days. Repeated stops usually mean a fixture, a path or a person too close; see what came before each.'
    : 'A person came inside the safety field. Check the walkway and the floor markings.';
  const priList = pri.length ? `<ul class="plist">${pri.map(x => `<li class="${x.l}"><a href="${esc(found(x) ? findingHref(`${x.id}:Safety stops`) : x.href)}"><span class="ptag2 ${x.l}">${mark(x.l)}${LEVEL[x.l]}</span><span class="pbody"><b>${esc(x.name)}${x.sim ? ' (simulated)' : ''}: ${found(x) ? `${esc(sayCheck(stopF(x)))}, ` : ''}${esc(x.n === 1 ? SAFE_KIND[x.type].toLowerCase() : `${num(x.n)} ${SAFE_KIND[x.type].toLowerCase()}s`)}</b><span class="small muted">${esc(priText(x))}</span></span><span class="pwhen small muted">Last ${esc(tm(x.last))}</span></a></li>`).join('')}</ul>`
    : '<p>Nothing needs a look this week: no emergency stops, and no robot stopped or had a person in its field more than twice.</p>';

  // Timeline: 14 days, one row per robot with an incident.
  const t0 = end - 14 * DAY, tl = inc.filter(e => e.at >= t0 && e.at < end), ids = [...new Set(tl.map(e => e.id))];
  const LW = 190, W = 1000, RH = 28, TH = 22 + ids.length * RH + 24, X = t => LW + (t - t0) / (end - t0) * (W - LW - 10);
  const days = Array.from({ length: 15 }, (_, i) => t0 + i * DAY);
  const timeline = ids.length ? `<div class="tline"><svg class="stl" viewBox="0 0 ${W} ${TH}" role="group" aria-label="Safety incidents by robot over the last 14 days">
${days.map((d, i) => `<line class="g" x1="${X(d)}" x2="${X(d)}" y1="16" y2="${TH - 22}"/>${i % 2 === 0 && i < 14 ? `<text class="ax" x="${X(d) + 2}" y="${TH - 8}">${esc(new Date(d * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, day: 'numeric', month: 'short' }))}</text>` : ''}`).join('')}
<line class="rl" x1="${X(from)}" x2="${X(from)}" y1="10" y2="${TH - 22}"/><text class="ax" x="${X(from) + 3}" y="11">The last 7 days start here</text>
${ids.map((id, k) => { const y = 22 + k * RH + RH / 2, e0 = tl.find(e => e.id === id);
    return `<text class="sl" x="0" y="${y + 4}">${esc(e0.name.length > 26 ? e0.name.slice(0, 25) + '…' : e0.name)}</text><line class="g" x1="${LW}" x2="${W - 10}" y1="${y}" y2="${y}"/>${tl.filter(e => e.id === id).map(e => `<a href="${e.href}"><title>${esc(`${e.name}: ${e.what}, ${tm(e.at)}`)}</title>${safeMark(e.type, X(e.at + (e.hour ? 1800 : 0)), y)}</a>`).join('')}`; }).join('')}
</svg></div><p class="pkey small"><span><svg viewBox="-7 -7 14 14" aria-hidden="true">${safeMark('estop', 0, 0, 5)}</svg>Emergency stop</span><span><svg viewBox="-7 -7 14 14" aria-hidden="true">${safeMark('guard', 0, 0, 5)}</svg>Protective stop</span>${fleet ? `<span><svg viewBox="-7 -7 14 14" aria-hidden="true">${safeMark('zone', 0, 0, 5)}</svg>Zone entry</span>` : ''}</p>`
    : '<p class="small muted">No stops or zone entries in the last 14 days.</p>';

  // Compliance: only what Halberd can check from its own data and settings.
  const s = H.state.data.settings, rules = (s.rules || []).filter(r => r.on !== false);
  const untold = H.state.robots.reduce((n, r) => n + H.whyHours(r).filter(h => s.reasons?.[r.serial]?.[h.from] == null).length, 0);
  const overdue = rows.filter(r => r.service?.overdue).length, cannot = undated(rows).length;
  const repeat = pri.filter(x => x.type === 'guard' && x.l === 'act').length;
  const checks = [
    { ok: rules.some(r => /safety|stop/i.test(`${r.when?.check || ''} ${r.when?.type || ''}`)), text: 'A rule tells someone about safety stops', how: 'A chat message, work order or to-do when the Safety stops check goes off.', href: '#/rules', go: 'Add a rule' },
    { ok: untold === 0, text: 'Every stop in the last 7 days has a reason', how: untold ? `${num(untold)} stopped ${untold === 1 ? 'hour still has' : 'hours still have'} no reason given.` : 'Each stop has a cause recorded at the cell.', href: '#/why', go: 'Give reasons' },
    { ok: hasService(s.service), text: 'A service interval is set', how: 'Halberd then says when each robot is due, by hours switched on, months or cycles.', href: '#/settings', go: 'Set the interval' },
    { ok: hasService(s.service) && !overdue && !cannot, text: 'No robot is overdue for service', how: !hasService(s.service) ? 'Set the service interval first, then Halberd can check this.' : overdue ? `${num(overdue)} ${overdue === 1 ? 'robot is' : 'robots are'} past the interval.` : cannot ? `${num(cannot)} ${cannot === 1 ? 'robot has' : 'robots have'} a service that cannot be dated from what is held. See maintenance.` : 'Every robot is inside its interval.', href: '#/maintenance', go: 'See maintenance' },
    { ok: !repeat, text: 'No robot is stopping again and again', how: repeat ? 'Repeated protective stops are under Needs a look.' : 'Stops are spread out, not repeating on one robot.', href: '#/why', go: 'See what came before' },
  ];
  const doneN = checks.filter(c => c.ok).length;
  const checklist = `<ul class="clist">${checks.map(c => `<li class="${c.ok ? 'cdone' : 'copen'}"><span class="stat ${c.ok ? 'ok' : 'watch'}">${mark(c.ok ? 'ok' : 'watch')}${c.ok ? 'Done' : 'To do'}</span><div><p>${esc(c.text)}</p><p class="small muted">${esc(c.how)}${c.ok ? '' : ` <a href="${c.href}">${esc(c.go)}</a>`}</p></div></li>`).join('')}</ul>
<p class="small muted cardfoot">${doneN} of ${checks.length} done. These are the checks Halberd can make from its own data. Your risk assessment, guarding and training records stay with you.</p>`;

  const recs = safeView.all ? wk : wk.slice(0, 12);
  const sLead = `${repeat ? `${nwc(repeat)} ${pl(repeat, 'robot is', 'robots are')} stopping again and again this week.` : 'No robot is stopping again and again this week.'} ${doneN === checks.length ? 'Every safety check is done.' : doneN ? `${nwc(doneN)} of ${nw(checks.length)} safety checks ${doneN === 1 ? 'is' : 'are'} done.` : `None of the ${nw(checks.length)} safety checks is done yet.`}`;
  H.page(`${H.pageHead({ title: 'Safety', lead: sLead, sub: 'Every stop, emergency stop and zone entry, what needs a look, and the checks behind it.' })}
<div class="kpis">${kpi({ id: 'sArm', k: 'Safety stops, 7 days', v: num(stopsN), sub: `<span class="delta">${esc(cmp(stopsN, prev.length ? stopsP : null) || 'No week before to compare')}</span>`, how: 'Protective, safeguard and emergency stops, every robot.' })}
${kpi({ id: 'sEs', k: 'Emergency stops, 7 days', v: num(es), flag: es ? 'act' : null, how: 'Pressed or triggered. Every one is worth a conversation.' })}
${fleet ? kpi({ id: 'sZone', k: 'Zone entries, 7 days', v: num(zone), sub: `${num(slow)} slowdowns as well`, how: 'A person came inside a mobile robot or humanoid\'s safety field. Slowdowns are the robot slowing for a person nearby, as it should.' }) : ''}
${kpi({ id: 'sSince', k: 'Since the last emergency stop', v: since == null ? 'None' : `${num(since)} ${since === 1 ? 'day' : 'days'}`, sub: lastE ? esc(lastE.name) : 'in the data Halberd holds', how: 'Counted to the end of the data.' })}</div>
<div class="cards c75"><div><h2>Needs a look</h2>${priList}<p class="small muted cardfoot">Act now: any emergency stop, 5 protective stops on one robot in 7 days, or fewer where the robot jolts before each one. Watch: 3 or more stops or zone entries.</p></div>
<div><h2>Safety checks</h2>${checklist}</div></div>
<div class="cards c1"><div><h2>When it happened, 14 days</h2>${timeline}<p class="small muted cardfoot">The last 14 days; the line marks where the last 7 days, counted in the figures above, begin. Select a mark for the robot's record. Mobile robot and humanoid incidents are placed in the hour they were logged.</p></div></div>
<div class="cards c1"><div><h2>Trend</h2><div class="seg" role="group" aria-label="Measure">${[['stops', 'Safety stops'], ['estop', 'Emergency stops'], ...(fleet ? [['zone', 'Zone entries']] : [])].map(([k, w]) => `<button type="button" data-sm="${k}" aria-pressed="${safeView.m === k}">${w}</button>`).join('')}</div><div id="sTrend"></div></div></div>
<div class="cards c1"><div><h2>Every incident, last 7 days</h2>${wk.length ? `<div class="tablewrap"><table class="ftable"><thead><tr><th>When</th><th>Robot</th><th>What</th></tr></thead><tbody>${recs.map(e => `<tr><td class="nw">${esc(tm(e.at))}${e.hour ? ` to ${esc(new Date((e.at + 3600) * 1000).toLocaleTimeString('en-IE', { timeZone: H.state.site.timezone, hour: '2-digit', minute: '2-digit' }))}` : ''}</td><td><a class="sname" href="${e.href}">${kindIcon(e.kind)}${esc(e.name)}</a>${e.sim ? ' <span class="simtag">Simulated</span>' : ''}</td><td>${e.type === 'estop' ? `<span class="stat act">${mark('act')}${esc(e.what)}</span>` : esc(e.what)}</td></tr>`).join('')}</tbody></table></div>${wk.length > 12 ? `<p><button type="button" class="btn ghost" id="sAll">${safeView.all ? 'Show the latest 12' : `Show all ${num(wk.length)}`}</button></p>` : ''}` : '<p class="small muted">No stops or zone entries in the last 7 days.</p>'}<p class="small muted cardfoot"><a href="#/why">Why the program stopped</a> shows what each arm was doing in the seconds before.</p></div></div>
<div class="cards c1"><div><h2>By robot, last 7 days</h2><div class="tablewrap"><table class="ftable"><thead><tr><th>Robot</th><th class="n">Protective stops</th><th class="n">Emergency stops</th>${fleet ? '<th class="n">Zone entries</th><th class="n">Slowdowns</th>' : ''}</tr></thead><tbody>${rows.map(r => { const mine = wk.filter(e => e.id === r.id), c = t => mine.filter(e => e.type === t).length, e = c('estop');
    return `<tr><td><a href="${r.href}">${kindIcon(r.kind)}${esc(r.name)}</a>${simTag(r)}</td><td class="n">${num(c('guard'))}</td><td class="n">${e ? `<span class="stat act">${mark('act')}${num(e)}</span>` : '0'}</td>${fleet ? `<td class="n">${r.kind === 'arm' ? 'n/a' : num(c('zone'))}</td><td class="n">${r.kind === 'arm' ? 'n/a' : num(r.slow || 0)}</td>` : ''}</tr>`; }).join('')}</tbody></table></div></div></div>`, 'safety', 'wide');

  const trend = () => {
    // Each bar is a day on the site's own calendar, midnight to midnight, as it is named. A day no robot sent a reading for is not known: no bar and no 0.
    const n = 28, starts = [dayStartOf(end - 1)]; while (starts.length < n) starts.unshift(dayStartOf(starts[0] - DAY / 2));
    const d0 = starts[0], came = [...modelOf().hours.values()].flat().filter(h => !h.silent && h.t >= d0), vals = Array.from({ length: n }, (_, i) => { const a = starts[i], b = starts[i + 1] ?? end;
      return { a, v: !came.some(h => h.t >= a && h.t < b) ? null : inc.filter(e => e.at >= a && e.at < b && (safeView.m === 'stops' ? e.type !== 'zone' : e.type === safeView.m)).length }; });
    const max = Math.max(4, ...vals.map(x => x.v)), Wt = 1000, Ht = 190, L = 28, B = 22, bw = (Wt - L - 6) / n;
    const Y = v => 10 + (Ht - B - 10) * (1 - v / max), of = inc.filter(e => e.at < end && (safeView.m === 'stops' ? e.type !== 'zone' : e.type === safeView.m)), w1 = of.filter(e => e.at >= end - 7 * DAY).length, w0 = of.filter(e => e.at >= end - 14 * DAY && e.at < end - 7 * DAY).length;
    document.getElementById('sTrend').innerHTML = `<div class="tline"><svg class="strend" viewBox="0 0 ${Wt} ${Ht}" role="group" aria-label="Incidents a day over the last 28 days">
${[0, Math.round(max / 2), max].map(v => `<line class="g" x1="${L}" x2="${Wt}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`).join('')}
${vals.map((x, i) => `<a href="#/safety"><title>${esc(`${new Date(x.a * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}: ${x.v ?? 'no readings'}`)}</title><rect class="sbar${safeView.m === 'estop' && x.v ? ' hot' : ''}" x="${L + i * bw + 1}" y="${Y(x.v)}" width="${Math.max(1, bw - 2)}" height="${Y(0) - Y(x.v)}"/></a>${i % 7 === 0 ? `<text class="ax" x="${L + i * bw + 1}" y="${Ht - 6}">${esc(new Date(x.a * 1000).toLocaleDateString('en-IE', { timeZone: H.state.site.timezone, day: 'numeric', month: 'short' }))}</text>` : ''}`).join('')}
</svg></div><p class="small muted cardfoot">A day a bar, last 28 days.${vals.some(x => x.v == null) ? ` No readings came on ${num(vals.filter(x => x.v == null).length)} of them, so what happened then is not known.` : ''} ${num(w1)} in the last 7 days against ${num(w0)} the 7 before.</p>`;
  };
  trend();
  document.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { safeView.m = b.dataset.sm; document.querySelectorAll('[data-sm]').forEach(x => x.setAttribute('aria-pressed', x === b)); trend(); });
  const sa = document.getElementById('sAll'); if (sa) sa.onclick = () => { safeView.all = !safeView.all; safetyPage(); };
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
  const { jobs, open, S } = orderPlan(), line = out ? lineRate(end).factor : 1;
  const late = S.rows.filter(lateRow), helped = late.filter(r => !tooLate(r)).length, byId = Object.fromEntries(S.rows.map(r => [r.id, r]));
  const day = t => t == null ? 'n/a' : new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: cfg.timezone, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const dayT = t => t == null ? 'n/a' : new Date(t * 1000).toLocaleString('en-IE', { timeZone: cfg.timezone, weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  // Output by robot: horizontal bars, largest first. Arms in cycles, the rest in tasks.
  const outRows = all.rows.filter(r => r.done > 0).map(r => ({ r, v: r.done, unit: r.kind === 'arm' ? 'cycles' : 'tasks' })).sort((a, b) => b.v - a.v), oMax = Math.max(1, ...outRows.map(o => o.v));
  // The suggested schedule as a bar a order over the coming working days, with its due date marked.
  const gantt = (() => {
    const rs = S.rows.filter(r => r.start != null); if (!rs.length) return S.rows.length ? '<p class="small">Nothing is being made, so there is no pace to plan the open orders with.</p>' : '<p class="small muted">No open orders to plan. Add orders on <a href="#/jobs">Jobs</a>.</p>';
    const a = Math.floor(end / DAY) * DAY, b = Math.min(a + 35 * DAY, Math.max(a + 7 * DAY, ...rs.map(r => Math.max(r.end ?? 0, r.due ?? 0) + DAY / 2))), step = b - a > 16 * DAY ? 7 : 1, W = 920, L = 150, R = 12, T = 22, rowH = 30, Hh = T + rs.length * rowH + 24;
    const xx = v => L + (Math.min(b, Math.max(a, v)) - a) / (b - a) * (W - L - R), days = []; for (let v = a; v <= b; v += step * DAY) days.push(v);
    return `<div class="tline"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Suggested schedule: each open order from its suggested start to its finish, with its due date">
${days.map(v => `<line class="g" x1="${xx(v)}" x2="${xx(v)}" y1="${T - 6}" y2="${Hh - 20}"/><text class="ax" x="${xx(v) + 3}" y="${Hh - 6}">${esc(new Date(v * 1000).toLocaleDateString('en-IE', { timeZone: cfg.timezone, weekday: 'short', day: 'numeric', ...(step > 1 && { month: 'short' }) }).replace(',', ''))}</text>`).join('')}
${rs.map((r, k) => { const y = T + k * rowH; return `<a href="#/job/${encodeURIComponent(r.id)}"><text class="rl" x="${L - 8}" y="${y + rowH / 2 + 4}" text-anchor="end">${esc(r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name)}</text>
<rect class="${lateRow(r) ? 'sc-late' : 'sc-ok'}" x="${xx(r.start).toFixed(1)}" y="${y + 6}" width="${Math.max(2, xx(r.end ?? b) - xx(r.start)).toFixed(1)}" height="${rowH - 12}"><title>${esc(`${r.name}: ${dayT(r.start)} to ${r.end ? dayT(r.end) : 'beyond the plan'}${r.due ? `, due ${day(r.due)}` : ''}${lateRow(r) ? ', late' : ''}`)}</title></rect>
${r.due ? `<line class="sc-due" x1="${xx(r.due)}" x2="${xx(r.due)}" y1="${y + 2}" y2="${y + rowH - 2}"/>` : ''}</a>`; }).join('')}
<line class="tl-nowline" x1="${xx(end)}" x2="${xx(end)}" y1="${T - 10}" y2="${Hh - 20}"/><text class="tl-nowt" x="${xx(end) + 4}" y="${T - 10}">Now</text></svg></div>
<p class="pkey"><span><i class="k-ok"></i>Finishes by its due date</span><span><i class="k-late"></i>Finishes late</span><span><i class="k-due"></i>Due</span></p>`; })();
  const stat = j => { const r = byId[j.job.id]; if (j.p.status === 'done') return `<span class="stat ok">${mark('ok')}${esc(j.p.note)}</span>`;
    if (!r) return `<span class="muted small">${esc(j.p.note || '')}</span>`;
    return lateRow(r) ? `<span class="stat act">${mark('act')}${r.lateH != null ? `Late by ${r.lateH < 24 ? `${Math.max(1, Math.round(r.lateH))} h` : `${(r.lateH / 24).toFixed(1)} days`}` : esc(j.p.note)}</span>` : r.due == null || r.beyond ? `<span class="muted small">${r.beyond ? 'Past the end of the plan' : 'No due date'}</span>` : `<span class="stat ok">${mark('ok')}On time</span>`; };
  const hasGoal = D.days.some(d => d.target);
  const recs = D.days.slice().reverse().map(d => ({ d, g: groupScore(d.a, Math.min(d.b, end)) }));
  const pLead = S.rows.length ? `${nwc(S.rows.length)} open ${pl(S.rows.length, 'order', 'orders')}: ${late.length ? `${nw(late.length)} would finish late on this plan.` : 'every one finishes on time on this plan.'}` : 'No open orders. Add one on Jobs to plan it.';
  H.page(`${H.pageHead({ title: 'Production', lead: pLead, sub: `Finished parts against target, what each robot did, and a suggested schedule for the open orders. Data to ${esc(dayT(end))}.`, actions: '<a class="btn secondary" href="#/jobs">Jobs</a><a class="btn secondary" href="#/parts">Parts and quality</a>' })}
<div class="kpis">${kpi({ id: 'pFin', k: 'Finished parts, 7 days', v: x ? num(x.parts) : 'n/a', sub: x0?.parts ? `${x.parts >= x0.parts ? '+' : '−'}${Math.abs(Math.round((x.parts / x0.parts - 1) * 100))}% on the 7 days before` : '', how: `Counted once, at ${esc(out ? countedAt(H.nameOf(out), H.state.robots.length) : 'the last robot on the line')}.` })}
${kpi({ id: 'pCyc', k: 'Robot cycles, 7 days', v: num(cycles), sub: tasks ? `and ${num(tasks)} tasks` : '', how: 'Every arm\'s cycles. A part passes several robots, so this is more than finished parts.' })}
${kpi({ id: 'pRate', k: 'Line rate, 7 days', v: rate != null ? `${num(rate)} ${num(rate) === '1' ? 'part' : 'parts'}/h` : 'n/a', how: 'Finished parts per planned hour, with breaks and stops already in it. The schedule below uses it.' })}
${kpi({ id: 'pLate', k: 'Open orders', v: num(open.length), sub: late.length ? `<span class="stat act">${mark('act')}${late.length} late on this plan</span>` : open.length ? `<span class="stat ok">${mark('ok')}All on time on this plan</span>` : '', how: 'Orders not yet made, from Jobs.' })}</div>
<div class="cards c75"><div><h2>${hasGoal ? 'Finished parts against target' : 'Finished parts a day'}</h2>${prodChart(D)}<p class="small muted cardfoot">${!hasGoal ? `Parts from ${esc(D.lineName)} each day. Its normal day is drawn here once there are days before these two weeks to compare with.` : D.unit === 'parts' ? `Parts from ${esc(D.lineName)} each working day, against its normal day.` : `Units from the last robot on each line (${esc(D.lineName)}), each working day, against its target.`} Select a day for its figures.</p></div>
<div><h2>Output by robot, 7 days</h2><ul class="pareto2 hbars">${outRows.map(o => `<li><a href="${o.r.href}" data-tip="${esc(o.r.name)}">${kindIcon(o.r.kind)}${esc(o.r.name)}</a><span class="pbar"><i class="t-neutral" style="width:${(o.v / oMax * 100).toFixed(1)}%"></i></span><b>${num(o.v)}<span class="small muted"> ${o.unit}</span></b></li>`).join('')}</ul><p class="small muted cardfoot">Largest first. Arms count cycles, mobile robots and humanoids tasks.</p></div></div>
<div class="cards c1"><div><h2>Suggested schedule</h2>${gantt}
<p class="small muted cardfoot">Open orders laid over your planned shift hours at the line rate, earliest due date first, orders already started first. ${S.rows.some(r => r.from != null && !r.started) ? 'A moved order waits for its new start: orders due by its date keep their hours, and those due later fit round it. ' : ''}${S.rows.filter(r => r.split).map(r => `${esc(r.name)} is split round ${esc(r.split.join(' and '))}: it is made before and after. `).join('')}${line < 1 ? `The demo's controls have the line at ${pc(line)} of its normal pace, and the plan uses that. ` : ''}${late.length && S.extraHours ? `<b>${late.length} order${late.length > 1 ? 's' : ''} would finish late.</b> About ${num(S.extraHours)} more planned hours at this rate would bring ${helped < late.length ? (helped === 1 ? 'one of them' : `${helped} of them`) : late.length > 1 ? 'them' : 'it'} in on time, for example an extra shift before the due date. ` : ''}${late.filter(tooLate).map(r => `${esc(r.name)} can't start before its due date, so no extra hours before it would help. `).join('')}A suggestion: Halberd does not change what the robots run.</p></div></div>
<div class="cards c1"><div><h2>Orders</h2>${jobs.length ? `<div class="tablewrap"><table class="ftable ctable stack-sm"><thead><tr><th>Order</th><th class="n">Quantity</th><th>Made</th><th>Suggested start</th><th>Suggested finish</th><th>Due</th><th>On this plan</th>${H.state.sim ? '<th><span class="vh">Order</span></th>' : ''}</tr></thead><tbody>
${jobs.slice().sort((p, q) => (byId[p.job.id]?.start ?? Infinity) - (byId[q.job.id]?.start ?? Infinity)).map(j => { const r = byId[j.job.id];
  return `<tr><td><a href="#/job/${encodeURIComponent(j.job.id)}"><b>${esc(j.job.name)}</b></a><span class="small muted ctask2">${esc(j.job.customer || '')}</span></td><td class="n">${num(j.p.qty || 0)}</td>
<td><span class="obar ${j.p.status === 'behind' ? 'act' : ''}" role="img" aria-label="${pc(j.p.share)} made"><i style="width:${Math.min(100, (j.p.share || 0) * 100).toFixed(0)}%"></i></span>${num(j.p.made || 0)} <span class="small muted">${pc(j.p.share)}</span></td>
<td>${r ? esc(dayT(r.start)) : '<span class="muted">n/a</span>'}</td><td>${r?.end ? esc(dayT(r.end)) : j.p.status === 'done' ? esc(dayT(j.p.eta)) : '<span class="muted">n/a</span>'}</td><td>${esc(day(dueOf(j)))}</td><td>${stat(j)}</td>${H.state.sim ? `<td>${j.p.status !== 'done' && (H.state.sim.order || [])[0] !== j.job.id ? `<button type="button" class="quiet ofront" data-front="${esc(j.job.id)}">Move to the front</button>` : (H.state.sim.order || [])[0] === j.job.id ? '<span class="small muted">First</span>' : ''}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>${H.state.sim ? '<p class="small muted cardfoot"><span class="prov simulated">Simulated</span> In the demo, Move to the front puts an order first on the suggested plan. It changes the plan here, not what any robot runs.</p>' : ''}` : '<p class="small muted">No orders yet. <a href="#/jobs">Add your orders on Jobs</a> to see a suggested schedule.</p>'}</div></div>
<div class="cards c1"><div><h2>Production records</h2><div class="tablewrap"><table class="ftable ctable"><thead><tr><th>Day</th><th class="n">Finished ${esc(D.unit)}</th>${hasGoal ? `<th class="n">${esc(D.targetName)}</th><th class="n">Against target</th>` : ''}<th class="n">${all.fleet ? 'Cycles and tasks' : 'Robot cycles'}</th><th class="n">Uptime</th></tr></thead><tbody>
${recs.map(({ d, g }) => { const sh = d.target ? d.out / d.target : null, sg = d.partial ? 'none' : sigOf(sh, 0.95, 0.85); return `<tr><td><a href="#/explore">${esc(day(d.a))}</a>${d.partial ? ' <span class="small muted">so far</span>' : ''}</td><td class="n">${num(d.out)}</td>${hasGoal ? `<td class="n">${d.target ? num(d.target) : 'n/a'}</td><td class="n">${sh != null ? (d.partial ? `<span class="muted">${pc(sh)}</span>` : `<span class="stat ${sg}">${mark(sg)}${pc(sh)}</span>`) : 'n/a'}</td>` : ''}<td class="n">${num(d.done)}</td><td class="n">${pc(g?.uptime)}</td></tr>`; }).join('')}</tbody></table></div>
<p class="small muted cardfoot">Working days of the last two weeks, newest first. Today is counted so far, with no status until the day ends. Uptime as on the scorecard: running over planned hours, every robot.</p></div></div>`, 'production', 'wide');
  bindProdChart(D);
  document.querySelectorAll('[data-front]').forEach(b => b.onclick = () => { const id = b.dataset.front, name = jobs.find(j => j.job.id === id)?.job.name || id;
    const note = simDo({ type: 'prioritise', job: id }); H.say(`${name} moved to the front of the plan. ${note}`.trim()); });
}

function financialsPage() {
  if (noData('financials', 'Financials')) return;
  const all = allRows(), c = costsOf(all.rows);
  const kwh = all.rows.reduce((n, r) => n + (r.wh || 0), 0) / 1000, runH = all.rows.reduce((n, r) => n + (r.work || 0), 0) / 60;
  const saved = shownSaving, net = saved(c);
  const goes = [['Owning', c.split.owning, 'estimated'], ['Upkeep', c.split.upkeep, 'estimated'], ['Software', c.split.software, 'estimated'], ['Power', c.split.energy, 'calculated']].filter(x => x[1] > 0);
  const breakdown = goes.map(([w, v, k]) => [w === 'Owning' ? 'Owning: price over its life' : w, v, k]).sort((p, q) => q[1] - p[1]);
  const bMax = Math.max(1, ...breakdown.map(x => x[1]));
  const brk = `<ul class="pareto2 hbars fbars">${breakdown.map(([w, v, k]) => `<li><span>${esc(w)} ${basis(k)}</span><span class="pbar"><i class="t-neutral" style="width:${(v / bMax * 100).toFixed(1)}%"></i></span><b>${H.eur(v)}</b></li>`).join('')}</ul>`;
  // Savings: the labour the robots did against what they cost, by kind, sorted.
  const byKind = Object.values(c.per.reduce((m, x) => { const k = x.row.kind, o = (m[k] ||= { k, cost: 0, saved: 0 }); o.cost += x.cost; o.saved += x.labourEur; return m; }, {})).sort((p, q) => q.saved - p.saved);
  const sMax = Math.max(1, ...byKind.flatMap(o => [o.cost, o.saved]));
  const sav = `<div class="cmpbars">${byKind.map(o => `<div class="cmprow"><p><b>${esc(KIND_PLURAL[o.k] || o.k)}</b></p><p class="cmpl"><span>Labour it did</span><span class="pbar"><i class="t-ok" style="width:${(o.saved / sMax * 100).toFixed(1)}%"></i></span><b>${H.eur(o.saved)}</b></p><p class="cmpl"><span>What it cost</span><span class="pbar"><i class="t-neutral" style="width:${(o.cost / sMax * 100).toFixed(1)}%"></i></span><b>${H.eur(o.cost)}</b></p></div>`).join('')}</div>`;
  // Waterfall: labour saved, less each cost, to the net saving for the week.
  const wf = (() => { const steps = [['Labour saved', c.labourEur, 'up'], ...goes.map(([w, v]) => [w, -v, 'down'])];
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
  const early = tooNew(E), dd = dataDays();
  const fiLead = `${dd < 6.9 ? `In its first ${dd < 1.5 ? `${Math.max(1, Math.round(dd * 24))} hours` : `${Math.round(dd)} days`} the` : 'This week the'} ${pl(all.rows.length, 'robot', 'robots')} ${net >= 0 ? `saved an estimated ${H.eur(net)}: ${H.eur(c.labourEur)} of labour, less ${H.eur(c.cost)} to own and run` : `cost an estimated ${H.eur(-net)} more than ${pl(all.rows.length, 'it', 'they')} saved: ${H.eur(c.cost)} to own and run, against ${H.eur(c.labourEur)} of labour`}.`;
  H.page(`${H.pageHead({ title: 'Financials', lead: fiLead, sub: 'What the robots cost to own and run, what they save, and when they pay for themselves. ' + (__WORKSPACES__ ? 'A figure that is estimated or predicted says so.' : 'Each figure says whether it is measured, calculated, estimated or projected.') + ' What each order made is on <a href="#/profit">Profit</a>.' + (shareNote(c.per) && ` ${shareNote(c.per)}`), actions: '<a class="btn secondary" href="#/money">Enter your prices</a>' })}
<p class="fsec">${evWords('Measured, last 7 days')}</p>
<div class="kpis">${kpi({ id: 'fRun', k: 'Running hours', v: `${num(runH)} h`, sub: basis('measured'), how: 'Hours the robots were working, from their own data.' })}
${kpi({ id: 'fKwh', k: 'Power used', v: `${num(kwh)} kWh`, sub: basis('measured'), how: 'Energy the robots drew.' })}
${kpi({ id: 'fDone', k: 'Tasks and cycles', v: num(c.done), sub: basis('measured'), how: 'Work completed, counted by the robots.' })}</div>
<p class="fsec">Estimated, last 7 days</p>
<div class="kpis">${kpi({ id: 'fCost', k: 'Cost, 7 days', v: H.eur(c.cost), sub: basis('estimated'), how: `Owning, upkeep and software from ${c.per.some(x => x.typical.price) ? 'typical prices' : 'the prices entered on Money'}, and power at your tariff.` })}
${kpi({ id: 'fTask', k: 'Cost per task', v: eur2(c.perTask), sub: basis('estimated'), how: 'Cost over tasks and cycles done.' })}
${kpi({ id: 'fSave', k: 'Labour saved, 7 days', v: H.eur(c.labourEur), sub: `${basis('estimated')} ${num(c.labourH)} h`, how: `Running hours times the share of a person's work each robot does, at €${labourRate()} an hour.` })}
${kpi({ id: 'fNet', k: 'Net saving, 7 days', v: H.eur(net), sub: basis('estimated'), how: 'Labour saved less the cost.' })}</div>
<p class="fsec">${__WORKSPACES__ ? 'Predicted' : 'Projected'}</p>
${E.per.length ? `<div class="kpis">${kpi({ id: 'fYear', k: 'Cash freed a year', v: eurS(E.cash), sub: basis('projected'), how: 'This week\'s labour value less upkeep, software, power and finance, for a year, if the robots keep running as they did. Before depreciation, so it is what pays back the capital.' })}
${kpi({ id: 'fPay', k: 'Payback', v: yrs(E.payback), sub: basis('projected'), how: `${H.eur(E.capital)} invested (price plus installation), paid back by the cash freed a year.` })}</div>` : `<p class="result">${early}</p>`}
<div class="cards c2"><div><h2>Where the cost goes, 7 days</h2>${brk}<p class="small muted cardfoot">Largest first. Owning and upkeep from ${c.per.some(x => x.typical.price) ? 'the typical prices below until you enter your own on <a href="#/money">Money</a>' : 'the figures entered on <a href="#/money">Money</a>'}; power from measured energy at your tariff.</p></div>
<div><h2>Labour saved against cost, 7 days</h2>${sav}<p class="small muted cardfoot">${basis('estimated')} By kind of robot, largest saving first.</p></div></div>
<div class="cards ${E.per.length ? 'c2' : 'c1'}"><div><h2>From labour saved to net saving, 7 days</h2><div class="tline">${wf}</div><p class="small muted cardfoot">${basis('estimated')} Labour saved, less each cost, leaves the net saving.</p></div>
${E.per.length ? `<div><h2>Payback</h2><div class="tline">${pay}</div><p class="small muted cardfoot">${basis('projected')} What was invested, paid back by the cash saved each year at this week's rate. It moves as the robots run more or less.</p></div>` : ''}</div>
<div class="cards c1"><div><h2>By robot</h2><div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>Robot</th><th class="n">Cost, 7 days</th><th class="n">Power</th><th class="n">Per hour</th><th class="n">Per task</th><th class="n">Saved</th></tr></thead><tbody>${c.per.map(x => `<tr><td><a href="${x.row.href}">${kindIcon(x.row.kind)}${esc(x.row.name)}</a>${simTag(x.row)}</td><td class="n">${H.eur(x.cost)}</td><td class="n">${H.eur(x.energy)}</td><td class="n">${eur2(x.perHour)}</td><td class="n">${eur2(x.perTask)}</td><td class="n">${H.eur(saved(x))}</td></tr>`).join('')}</tbody></table></div></div></div>
${econHtml(all, E, EO)}
<div class="cards c1"><div><h2>Typical costs used</h2><div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>Kind</th><th class="n">Price</th><th class="n">Installation</th><th class="n">Life</th><th class="n">Value at the end</th><th class="n">Upkeep a year</th><th class="n">Software a year</th><th class="n">People it does the work of</th></tr></thead><tbody>${Object.entries(ET).map(([k, v]) => `<tr><td data-label="Kind">${esc(KINDS[k])}</td><td class="n" data-label="Price">${H.eur(v.price)}</td><td class="n" data-label="Installation">${pc(v.installPct)}</td><td class="n" data-label="Life">${v.lifeYears} years</td><td class="n" data-label="Value at the end">${pc(v.residualPct)}</td><td class="n" data-label="Upkeep a year">${H.eur(v.upkeepPerYear)}</td><td class="n" data-label="Software a year">${H.eur(v.softwarePerYear)}</td><td class="n" data-label="People">${v.people}</td></tr>`).join('')}</tbody></table></div><p class="small muted cardfoot">Typical figures for a new robot bought outright, not quotes. Labour at €${EO.labour} an hour, finance at ${(EO.financeRate * 100).toFixed(1)}%, ${EO.marginPerPart ? `a margin of ${eur2(EO.marginPerPart)} a part` : 'no margin per part set'}. ${Object.keys(ownCosts()).length || Object.keys(moneyFigs().robots || {}).length ? 'A robot with its own figures on <a href="#/money">Money</a> uses those instead.' : ''} <a href="#/settings" data-to="setCosts">Change them in Settings</a>.</p></div></div>
`, 'financials', 'wide');
  econInit(all, E, EO);
}

// ---- Asset economics and decisions ---------------------------------------------------------------------------------
const yrs = v => v == null ? 'n/a' : sayYrs(v);
const eurS = v => v == null ? 'n/a' : `${v < 0 ? '−' : ''}${H.eur(Math.abs(v))}`;
function econHtml(all, E, EO) {
  if (!E.per.length) return '';
  const W = weakest(E), ins = askCtx(all, ctxOf(all, costsOf(all.rows))), inv = ask('invest', ins), lostA = ask('downtime', ins);
  const exec = [W[0] && E.per.length > 1 ? { k: 'estimate', t: `Weakest return: ${W[0].x.row.name}. ${W[0].text}`, href: W[0].x.row.href } : null,
    inv.enough ? { k: 'calculated', t: `Largest capacity opportunity: ${inv.blocks[0].text}`, href: inv.blocks[0].href } : null,
    { k: E.lostEur != null ? 'estimate' : 'calculated', t: `${lostA.blocks[0].text} ${lostA.blocks[1].text}` }].filter(Boolean);
  const scen = Object.entries(SCENARIOS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  return `<p class="sechead" id="econHead" role="heading" aria-level="2">Asset economics, a year</p>
<p class="small muted">Each robot's last 7 days scaled to a year: what it cost to put in, what it costs a year, the labour its work stands for, and its return. ${basis('estimated')} until you enter your own prices; the year ahead is ${basis('projected')}.${E.young.length ? ` ${tooNew(E)}` : ''}</p>
<div class="cards c1"><div><h2>For managers</h2><ul class="ablocks">${exec.map(x => `<li>${ptag(x.k)}<span>${x.href ? `<a href="${x.href}">${esc(x.t)}</a>` : esc(x.t)}</span></li>`).join('')}</ul></div></div>
<div class="kpis">${kpi({ id: 'eCap', k: 'Capital invested', v: H.eur(E.capital), sub: basis('estimated'), how: 'Price plus installation, every robot.' })}
${kpi({ id: 'eRet', k: 'Annual return', v: eurS(E.ret), sub: basis('projected'), how: 'Labour value less depreciation, finance, upkeep, software and power, for a year.' })}
${kpi({ id: 'eRoi', k: 'ROI a year', v: E.roi != null ? pc(E.roi) : 'n/a', sub: basis('projected'), how: 'Annual return over the capital invested.' })}
${kpi({ id: 'ePay', k: 'Payback', v: yrs(E.payback), sub: basis('projected'), how: 'Capital over the cash freed a year (labour value less running costs and finance). The same figure as at the top of the page.' })}
${kpi({ id: 'eUnit', k: 'Robot cost per unit', v: E.perUnit != null ? `€${E.perUnit.toFixed(3)}` : 'n/a', sub: basis('estimated'), how: 'Annual cost over the cycles and tasks done a year. The robots\' share only.' })}</div>
<div class="cards c2"><div><h2>Weakest returns</h2>${W.length ? `<ul class="weaklist">${W.map(w => `<li><p class="wtop"><a href="${w.x.row.href}">${kindIcon(w.x.kind)}${esc(w.x.row.name)}</a><b class="wret">${eurS(w.x.ret)} a year</b></p><p class="small">${esc(w.text)}</p></li>`).join('')}</ul>` : '<p class="small muted">Ranking needs two robots or more.</p>'}<p class="small muted cardfoot">${basis('estimated')} Lowest annual return first. Each reason is a driver worse than the median for its kind: utilisation, cost per hour, failed tasks or time lost.</p></div>
<div><h2>Annual return by robot</h2>${barList([...E.per].sort((a, b) => b.ret - a.ret).map(x => ({ label: x.row.name, value: Math.round(x.ret), href: x.row.href })), { unit: '€', signed: true })}<p class="small muted cardfoot">${basis('projected')} Labour value less every cost, for a year at this week's pace. Below zero, a robot costs more than the work it does.</p></div></div>
<div class="cards c1"><div><h2>Every robot</h2><div class="tablewrap"><table class="ftable stack-sm econtable"><thead><tr><th>Robot</th><th class="n">Capital</th><th class="n">Cost a year</th><th class="n">Labour value a year</th><th class="n">Annual return</th><th class="n">ROI</th><th class="n">Payback</th><th class="n">Cost per unit</th><th class="n">Cost over its life</th></tr></thead><tbody>${E.per.map(x => `<tr><td data-label="Robot"><a href="${x.row.href}">${kindIcon(x.kind)}${esc(x.row.name)}</a>${simTag(x.row)}${x.bottleneck ? ' <span class="ptag2">Sets the pace</span>' : ''}</td><td class="n" data-label="Capital">${H.eur(x.capital)}</td><td class="n" data-label="Cost a year">${H.eur(x.cost)}</td><td class="n" data-label="Labour value a year">${H.eur(x.labour)}</td><td class="n" data-label="Annual return">${eurS(x.ret)}</td><td class="n" data-label="ROI">${x.roi != null ? pc(x.roi) : 'n/a'}</td><td class="n" data-label="Payback">${yrs(x.payback)}</td><td class="n" data-label="Cost per unit">${x.perUnit != null ? `€${x.perUnit.toFixed(3)}` : 'n/a'}</td><td class="n" data-label="Cost over its life">${H.eur(x.tco)}</td></td></tr>`).join('')}</tbody></table></div>
<p class="small muted cardfoot">Capital: price plus installation. Cost a year: depreciation to its value at the end of its life, finance on the average balance, upkeep, software and power. Cost over its life: capital less the value left, plus running costs and finance for its life.</p></div></div>
<div class="cards c1"><div><h2>Lost output, 7 days</h2>${(() => { const L = E.lost.filter(x => x.lostUnits >= 1); return L.length ? `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>Robot</th><th class="n">Time lost</th><th class="n">Units</th><th class="n">Priced at</th><th>Why</th></tr></thead><tbody>${L.map(x => `<tr><td data-label="Robot"><a href="${x.row.href}">${kindIcon(x.kind)}${esc(x.row.name)}</a></td><td class="n" data-label="Time lost">${hrs(x.lostMin)}</td><td class="n" data-label="Units">${num(x.lostUnits)}</td><td class="n" data-label="Priced at">${x.lostEur != null ? H.eur(x.lostEur) : 'Not priced'}</td><td data-label="Why">${esc(x.lostNote)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">No time lost to faults or waiting.</p>'; })()}<p class="small muted cardfoot">${basis('calculated')} Units: minutes lost to faults and waiting, times the robot's units per running minute. Lost output isn't always lost money: it is priced only where the line missed its target and this robot sets its pace, at your margin per part, or at your own figure per stopped hour.</p></div></div>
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
    out.innerHTML = `<p class="small"><span class="basis b-projected">${evWords('Projected, hypothetical')}</span> ${esc(R.label)}: ${R.invest ? `about ${H.eur(R.invest)} up front` : 'nothing to buy'}. Typical prices unless you entered your own.</p>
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
    // A day no readings came for is not known, which is neither off nor 0.
    return x.plannedHours ? headline(x).uptime : x.unreadHours ? 'unread' : null; });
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
  const began = r => { const h = H.state.robots.find(R => R.serial === r.id)?.hours[0]; return h ? Date.parse(h.periodFrom) / 1000 : 0; };
  const early = u.days.some(([, b]) => rows.some(r => b <= began(r)));
  const cell = (v, k, r) => v === 'unread' ? '<td class="hm none">no readings</td>' : v == null ? `<td class="hm none">${u.days[k][1] <= began(r) ? 'not yet' : 'off'}</td>` : `<td class="hm" style="--v:${v.toFixed(3)}"><span>${Math.round(v * 100)}</span></td>`;
  const ranked = sc.filter(x => x.s?.oee != null).sort((a, b) => b.s.oee - a.s.oee);
  const rbars = ranked.length ? `<ul class="pareto2 hbars">${ranked.map(({ r, s: q }) => { const sg = sigOf(q.oee, 0.6, 0.45); return `<li><a href="${r.href}" data-tip="${esc(r.name)}">${kindIcon(r.kind)}${esc(r.name)}</a><span class="pbar"><i class="t-neutral" style="width:${Math.min(100, q.oee * 100).toFixed(1)}%"></i></span><b><span class="stat ${sg}">${mark(sg)}${pc(q.oee)}</span></b></li>`; }).join('')}</ul>` : '<p class="small muted">No robots with planned hours in this period.</p>';
  const per = `last ${n} days`;
  return `<div class="cards c75"><div><h2>Trend</h2><div class="listbar"><div class="seg" role="group" aria-label="Measure">${[['uptime', 'Uptime'], ['utilisation', 'Utilisation'], ['oee', 'OEE']].map(([m, w]) => `<button type="button" data-am="${m}" aria-pressed="${m === anView.m}">${w}</button>`).join('')}</div></div><div id="anTrend"></div></div>
<div><h2>OEE by robot, ranked</h2>${rbars}<p class="small muted cardfoot">Highest first, ${per}. Select a robot for its record.</p></div></div>
<div class="cards c1"><div><h2>OEE by robot</h2><div class="tablewrap"><table class="ftable otable stack-sm"><thead><tr><th>Robot</th><th class="n">Availability</th><th class="n">Performance</th><th class="n">Quality</th><th class="n">OEE</th></tr></thead><tbody>${sc.map(({ r, s: q }) => `<tr><td><a href="${r.href}">${kindIcon(r.kind)}${esc(r.name)}</a>${simTag(r)}</td>${bar(q?.availability, 0.9, 0.8)}${bar(q?.speed, 0.85, 0.7)}${bar(q?.quality, 0.97, 0.9)}<td class="n">${q?.oee == null ? '<span class="muted">n/a</span>' : `<span class="stat ${sigOf(q.oee, 0.6, 0.45)}">${mark(sigOf(q.oee, 0.6, 0.45))}${pc(q.oee)}</span>`}</td></tr>`).join('')}</tbody></table></div>
<p class="small muted cardfoot">${per[0].toUpperCase() + per.slice(1)}, the same arithmetic as the scorecard for every kind of robot. ${esc(HEADLINE.oee.how)}</p></div></div>
<div class="cards c1"><div><h2>Where the time went</h2>${timeBars(rows)}<p class="small muted cardfoot">Each robot's scheduled time in the last 7 days, whatever the period above. The figure on the right is the share spent working.</p></div></div>
<div class="cards c1"><div><h2>Downtime by cause</h2>${L.length ? `<ul class="pareto2">${L.map(x => `<li><span>${esc(x.label)}</span><span class="pbar"><i class="${x.cls}" style="width:${(x.min / max * 100).toFixed(1)}%"></i></span><b>${hrs(x.min)}<span class="small muted"> ${pc(x.min / tot)}</span></b></li>`).join('')}</ul>` : '<p class="small muted">No time lost.</p>'}<p class="small muted cardfoot">The last 7 days, whatever the period above. Arm causes come from the stops Halberd recorded and the reasons given at the cell. <a href="#/why">Why the program stopped</a></p></div></div>
<div class="cards c1"><div><h2>Uptime by day</h2><div class="tablewrap"><table class="ftable heatmap"><thead><tr><th>Robot</th>${u.days.map(([a]) => `<th class="n">${esc(new Date(a * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric' }))}</th>`).join('')}</tr></thead><tbody>${u.rows.map(({ r, v }) => `<tr><td><a href="${r.href}">${esc(r.name)}</a></td>${v.map((x, k) => cell(x, k, r)).join('')}</tr>`).join('')}</tbody></table></div>
<p class="small muted cardfoot">Running hours as a share of each day's planned hours, in percent, the same uptime as the scorecard. Darker green is busier; off is a day with no planned hours${u.rows.some(x => x.v.includes('unread')) ? '; no readings is a day nothing came for, so its uptime is not known' : ''}${early ? '; not yet is before the robot was connected' : ''}.</p></div></div>`;
}
function analysisFilters(all) {
  const kinds = new Set(all.rows.map(r => r.kind));
  // A choice of kinds only where there is more than one kind.
  return `<div class="listbar anfilters">${kinds.size < 2 ? '' : `<div class="seg" role="group" aria-label="Robots">${KIND_TABS.filter(([k]) => k === 'all' || kinds.has(k)).map(([k, w]) => `<button type="button" data-ak="${k}" aria-pressed="${k === anView.k}">${w}</button>`).join('')}</div>`}<div class="seg" role="group" aria-label="Period">${[7, 14, 28].map(n => `<button type="button" data-ap="${n}" aria-pressed="${n === anView.n}">${n} days</button>`).join('')}</div></div>`;
}
function analysisInit(all, ctx) {
  const tz = H.state.site.timezone, end = H.dataEnd() || fleetEnd(all.fleet);
  const GOOD = { uptime: 0.9, utilisation: null, oee: 0.6 };
  const trend = () => { const n = anView.n, m = anView.m, pts = [];
    for (let k = n - 1; k >= 0; k--) { const b = end - k * DAY, g = groupScore(b - DAY, b, anView.k); pts.push({ t: b - DAY, v: g?.[m] ?? null }); }
    const box = document.getElementById('anTrend'), W = Math.max(320, Math.min(860, box.clientWidth || 720)), Hh = 240, L = 44, R = 24, T = 14, B = 28, vs = pts.map(p => p.v).filter(v => v != null), hi = Math.min(1, Math.max(GOOD[m] ?? 0, ...vs) + 0.08), lo = Math.max(0, Math.min(GOOD[m] ?? 1, ...vs) - 0.08);
    const x = k => L + k / Math.max(1, n - 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo || 1) * (Hh - T - B);
    const grid = [lo, (lo + hi) / 2, hi].map(v => `<line class="g" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${Math.round(v * 100)}%</text>`).join('');
    const segs = []; let cur = []; pts.forEach((p, k) => { if (p.v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(`${x(k).toFixed(1)},${y(p.v).toFixed(1)}`); }); if (cur.length) segs.push(cur);
    const step = Math.ceil(n / 7), lab = pts.map((p, k) => (n - 1 - k) % step ? '' : `<text class="ax" x="${x(k).toFixed(1)}" y="${Hh - 8}" text-anchor="middle">${esc(new Date(p.t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric' }))}</text>`).join('');
    const dots = pts.map((p, k) => p.v == null ? '' : `<a href="#/explore"><circle class="tdot" cx="${x(k).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4"><title>${esc(new Date(p.t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'short' }))}: ${pc(p.v)}</title></circle></a>`).join('');
    const good = GOOD[m] != null ? `<line class="tgood" x1="${L}" x2="${W - R}" y1="${y(GOOD[m]).toFixed(1)}" y2="${y(GOOD[m]).toFixed(1)}"/><text class="tgoodt" x="${W - R}" y="${(y(GOOD[m]) - 5).toFixed(1)}" text-anchor="end">Good from ${pc(GOOD[m])}</text>` : '';
    box.innerHTML = `<div class="tline fits"><svg class="antrend" viewBox="0 0 ${W} ${Hh}" role="group" aria-label="${esc({ uptime: 'Uptime', utilisation: 'Utilisation', oee: 'OEE' }[m])} each day, last ${n} days">${grid}${good}${segs.map(sg => `<polyline points="${sg.join(' ')}"/>`).join('')}${dots}${lab}</svg></div>
<p class="small muted cardfoot">The robots picked above, each day; a gap is a day with no planned hours or no readings. ${esc(HEADLINE[m].how)} Select a day to explore it.</p>`; };
  const paint = () => { document.getElementById('anBody').innerHTML = analysisHtml(all, ctx); trend();
    document.querySelectorAll('[data-am]').forEach(b => b.onclick = () => { anView.m = b.dataset.am; document.querySelectorAll('[data-am]').forEach(x => x.setAttribute('aria-pressed', x === b)); trend(); }); };
  paint();
  for (const [attr, key, cast] of [['data-ak', 'k', String], ['data-ap', 'n', Number]])
    document.querySelectorAll(`[${attr}]`).forEach(b => b.onclick = () => { anView[key] = cast(b.getAttribute(attr)); document.querySelectorAll(`[${attr}]`).forEach(x => x.setAttribute('aria-pressed', x === b)); paint(); });
}
const anView = { m: 'uptime', n: 14, k: 'all' };

// An area's type: set in the floor plan editor, or for older plans read from its name (engine/layout.js).
const AREA_KINDS = [['work', 'Work area'], ['charging', 'Charging'], ['restricted', 'Restricted']];
function siteAreas(all) {
  const s = mapView.edit && mapView.draft ? mapView.draft : H.state.data.settings;
  const L = floorLayout({ areas: s.areas || [], place: s.place || {}, assets: [] });
  if (L.own) return { areas: s.areas, place: s.place || {}, own: true };
  const G = floorLayout({ assets: [...all.rows, ...all.machines] });
  const place = {}; for (const it of G.items) if (it.kind === 'arm' || it.kind === 'machine') place[it.id] = it.area;
  return { areas: G.areas, place };
}
// ---- What the map shows: the painted floor (floor-view.js), the same floor as a plan (plan-view.js), or in the mixed
// demo a painted picture of its plant, one click away.
const allNames = all => Object.fromEntries([...all.rows, ...all.machines].map(r => [r.id, r.name]));
const stillOn = layout => H.state.data.demo && stillFits(layout);
// Product flow: the line's stations in order (settings.line), each to the next where both stand on the plan and belong
// to the same line.
function planFlow(all) {
  const s = H.state.data.settings, at = new Map(mapItems(all).items.filter(it => it.x != null).flatMap(it => [[it.r.id, it.r], [it.r.serial, it.r]]).filter(([k]) => k));
  const seq = (s.line || []).map(id => at.get(id)).filter(Boolean), lineOf = r => s.lineOf?.[r.serial] || s.lineOf?.[r.id];
  return seq.slice(1).map((b, k) => [seq[k], b]).filter(([a, b]) => !lineOf(a) || !lineOf(b) || lineOf(a) === lineOf(b))
    .map(([a, b]) => ({ from: a.id, to: b.id, text: `Product flow: ${a.name} to ${b.name}` }));
}
// Mobile robots on their way to another area, as their own software reports it.
const planRoutes = all => all.rows.filter(r => r.kind === 'amr').flatMap(r => { const R = all.fleet?.robots.find(x => x.id === r.id);
  return R?.to && R.area !== R.to ? [{ id: r.id, to: R.to, bad: r.level === 'act', text: `${r.name}: ${R.task}` }] : []; });
// How far each arm reaches, in metres: its model's reach, and 0.3 m for the gripper and what it holds.
const planReach = all => Object.fromEntries(all.rows.filter(r => r.kind === 'arm').map(r => [r.id, (UR_MODELS[r.model]?.reachMm ?? 1300) / 1000 + 0.3]));
// The colour of a plate on the plan: how the robot or machine is, or what it is doing.
const TONES = { Working: 'work', Charging: 'charge', Idle: 'idle', Fault: 'fault', Stopped: 'off', Offline: 'off' };
const toneOf = r => (mapView.by === 'status' ? TONES[r.status] || 'plain' : r.level === 'learning' ? 'off' : r.level);
function mapPlan(all, size) {
  const rows = [...all.rows, ...all.machines];
  // While the plan is being drawn: the areas, what stands in them and the arms' reach, without how each one is.
  if (mapView.edit) return planView(mapItems(all).layout, { ...size, names: allNames(all), tone: Object.fromEntries(rows.map(r => [r.id, 'plain'])), reach: planReach(all), grid: true });
  return planView(mapItems(all).layout, { ...size, issues: floorIssues(all), sel: mapView.sel, names: allNames(all), tone: Object.fromEntries(rows.map(r => [r.id, toneOf(r)])),
    word: mapView.by === 'status' ? Object.fromEntries(rows.map(r => [r.id, r.status && r.status !== 'Working' ? r.status : ''])) : {},
    flow: planFlow(all), routes: planRoutes(all), reach: planReach(all), off: [...layersOff] });
}
const mapFloor = (all, size) => floorView(mapItems(all).layout, { ...size, issues: floorIssues(all), sel: mapView.sel, names: allNames(all), label: 'Factory floor', ...(__WORKSPACES__ && { notes: quietNotes(all, mapItems(all).layout.items) }) });
// The key: the marks by shape, then what the drawing itself uses: a picture of each kind on the floor, or the plan's
// colours and lines.
const KEY_KINDS = [['arm', 'Robot arm'], ['amr', 'Mobile robot'], ['humanoid', 'Humanoid'], ['machine', 'Machine']];
const KEY_HEALTH = [['ok', 'OK'], ['watch', 'Watch'], ['act', 'Act now'], ['learning', 'Learning']], KEY_DOING = [['Working', 'Working'], ['Charging', 'Charging'], ['Idle', 'Idle'], ['Fault', 'Fault'], ['Offline', 'Offline or stopped']];
function mapKey(all, view) {
  const { layout } = mapItems(all), { items, areas } = layout, issues = floorIssues(all), rows = [...all.rows, ...all.machines], one = (pic, word) => `<span>${pic}${word}</span>`;
  // On the plan coloured by health a plate and its mark say the same thing, so they share an entry.
  const has = sev => issues.some(i => i.sev === sev), byState = mapView.by === 'status', plan = view === 'plan';
  const marks = [['crit', 'Act now'], ['warn', 'Watch'], ['attn', 'Service due']].filter(([sev]) => has(sev) && (!plan || byState || sev === 'attn')).map(([sev, w]) => one(mkSvg(sev), w)).join('');
  if (view === 'painting') return marks && `<p class="mapkey">${marks}</p>`;
  if (!plan) return `<p class="mapkey">${marks}${KEY_KINDS.map(([k, w]) => { const it = items.find(i => i.kind === k); return it ? one(pictureSvg(it.pic, 34), w) : ''; }).join('')}</p>`;
  const plate = (tone, w, sev) => one(`<svg class="pvk pv" viewBox="0 0 ${sev ? 28 : 22} 20" width="${sev ? 28 : 22}" height="20" aria-hidden="true"><g class="pv-${tone}"><rect class="pv-plate" x="1.5" y="5" width="19" height="13" rx="2.5"/></g>${sev ? MARKS[sev](20, 7, 6.5) : ''}</svg>`, w);
  const seen = new Set(rows.map(r => (byState ? r.status : r.level))), off = seen.has('Stopped') || seen.has('Offline');
  const plates = byState ? KEY_DOING.filter(([k]) => seen.has(k) || (k === 'Offline' && off)).map(([k, w]) => plate(TONES[k], w)).join('') + (rows.some(r => !r.status) ? plate('plain', 'Machine') : '')
    : KEY_HEALTH.filter(([k]) => seen.has(k)).map(([k, w]) => plate(k === 'learning' ? 'off' : k, w, { act: 'crit', watch: 'warn' }[k])).join('');
  const strip = (cls, body, w, wide = 34) => one(`<svg class="pvk pv" viewBox="0 -2 ${wide} 20" width="${wide}" height="20" aria-hidden="true"><g class="${cls}">${body}</g></svg>`, w);
  return `<p class="mapkey">${plates}${marks}${planFlow(all).length ? strip('pv-flow', '<path class="pv-band" d="M0 8H34" stroke-width="9"/><path d="M9 4.5l4 3.5-4 3.5M22 4.5l4 3.5-4 3.5"/>', 'Product flow') : ''}${planRoutes(all).length ? strip('pv-route', '<path class="pv-way" d="M1 8H31"/><path d="M27 4l5 4-5 4"/>', 'Mobile robot on its way') : ''}${items.some(it => it.kind === 'arm') ? strip('', '<circle class="pv-reach" cx="9" cy="8" r="8"/><circle class="pv-edge" cx="9" cy="8" r="8"/>', 'Arm’s reach: keep clear while it runs', 18) : ''}${areas.some(a => a.kind === 'charging') ? one('<i class="k-charge"></i>', 'Charging area') : ''}${areas.some(a => a.kind === 'restricted') ? one('<i class="k-reach"></i>', 'Restricted area') : ''}</p>`;
}
// What the drawing is made from, what is true to scale and what is not, and whose models it uses.
function mapNote(all, view) {
  const { layout } = mapItems(all), k = layout.k || 1;
  if (view === 'painting') return `<p class="small muted fvcredit">${STILL_CREDIT}</p>`;
  return floorAbout(layout, view === 'plan' && k > 1.15 ? `The areas are to scale; what stands in them is drawn ${k.toFixed(1)} times its real size so that it can be made out.` : '');
}
// Layers of the plan a person can switch off, remembered in this browser. Hidden with a class on the plan, so a switch
// doesn't redraw it.
const LAYERS = [['robots', 'Robots'], ['machines', 'Machines'], ['areas', 'Areas'], ['flow', 'Product flow'], ['routes', 'Routes'], ['reach', 'Robot reach'], ['labels', 'Names']];
const LKEY = 'halberd.mapLayers';
let layersOff = (() => { try { return new Set(JSON.parse(localStorage.getItem(LKEY) || '[]')); } catch { return new Set(); } })();
const layerOn = k => !layersOff.has(k);
function layerCounts(all) {
  const { items, areas } = mapItems(all), placed = items.filter(it => it.x != null);
  return { robots: placed.filter(it => it.r.kind !== 'machine').length, machines: placed.filter(it => it.r.kind === 'machine').length, areas: areas.length,
    flow: planFlow(all).length, routes: planRoutes(all).length, reach: placed.filter(it => it.r.kind === 'arm').length, labels: null };
}
function layerBar(all) {
  const n = layerCounts(all);
  return `<div class="maplayers" role="group" aria-labelledby="mlLab"><span class="vlab" id="mlLab">Show</span>${LAYERS.filter(([k]) => n[k] !== 0).map(([k, w]) => `<button type="button" class="mlayer" data-layer="${k}" aria-pressed="${layerOn(k)}">${w}${n[k] ? `<span class="mlcount">${n[k]}</span>` : ''}</button>`).join('')}</div>`;
}
// The panel for the selected robot or machine: what it is doing and how it is, with a link to its record.
// Who has stopped sending, for a line that would else call them fine.
const quietOf = all => { const q = [...all.rows, ...all.machines].filter(r => r.fresh?.old); return q.length === 1 ? esc(q[0].notNow) : `${num(q.length)} robots and machines are not sending, so how they are now is not known.`; };
function mapPanel(all, sel = mapView.sel) {
  const r = [...all.rows, ...all.machines].find(x => x.id === sel);
  if (!r) {
    const names = allNames(all), list = floorIssues(all), item = i => `<li><button type="button" class="nyi" data-pick="${esc(i.subject)}">${mkSvg(i.sev)}<span><b>${esc(names[i.subject] || i.name)}</b><span>${esc(i.says)}</span><span class="small muted">${esc(i.fact)}</span></span><span class="vh">, ${{ crit: 'Act now', warn: 'Watch', attn: 'Service due' }[i.sev]}</span></button></li>`;
    const few = mapView.more ? list : list.slice(0, list.length > 7 ? 6 : 7), rest = list.length - few.length;
    return `<h2>Needs you</h2>${list.length ? `<ul class="nylist">${few.map(item).join('')}</ul>${rest ? `<p><button type="button" class="linkbtn" id="mapMore">Show ${num(rest)} more</button></p>` : ''}` : learnNote(all.rows) ? `<p class="small">${learnNote(all.rows)}</p>` : __WORKSPACES__ && [...all.rows, ...all.machines].some(r => !healthKnown(r) || r.fresh?.old) ? `<p>No problem was found up to the last readings. ${quietOf(all)}</p>` : `<p><span class="lvl ok">${mark('ok')}OK</span> Every robot and machine is at its normal.</p>`}
<p class="small muted">Select one here or on the map to see what it is doing and how it is.</p>`;
  }
  const f = (r.findings || []).filter(x => x.level === 'act' || x.level === 'watch'), { item, step, html } = stepOn(r.id, r.href);
  return `<h2 tabindex="-1">${esc(r.name)}</h2><p class="small muted">${esc(r.kind === 'machine' ? 'Machine' : KINDS[r.kind])}${r.maker ? `, ${esc([r.maker, r.model].filter(Boolean).join(' '))}` : ''}${simTag(r)}</p>
${__WORKSPACES__ ? `<p class="small">${freshHtml(r.fresh)}</p>` : ''}<dl class="pdl"><dt>Now</dt><dd>${__WORKSPACES__ && r.word ? doing(r.word) : r.status ? doing(r.status) : '<span class="muted">n/a</span>'}${r.task && !(__WORKSPACES__ && r.word) ? `<span class="small muted">${esc(r.task)}</span>` : ''}</dd>
<dt>Area</dt><dd>${esc(r.area || r.home || 'n/a')}</dd>
${r.battery != null ? `<dt>Battery</dt><dd>${Math.round(r.battery)}%</dd>` : ''}
<dt>Utilisation, 7 days</dt><dd>${pc(r.utilisation)}</dd>
${r.done != null ? `<dt>${r.kind === 'arm' ? 'Cycles' : 'Tasks'}, 7 days</dt><dd>${num(r.done)}</dd>` : ''}
<dt>Health</dt><dd><span class="lvl ${r.level}">${mark(r.level)}${LEVEL[r.level]}</span></dd></dl>
${f.length ? `<ul class="pfind">${f.slice(0, 3).map(x => { const to = findingHref(`${r.id}:${x.check}`), b = `<b>${esc(sayCheck(x))}</b>`; return `<li>${mkSvg(x.level === 'act' ? 'crit' : 'warn')}<span>${to && to !== step.href ? `<a href="${esc(to)}">${b}</a>` : b}<span class="small muted">${esc(x.detail || '')}</span></span></li>`; }).join('')}</ul>` : '<p class="small muted">No findings: at its normal.</p>'}
${item ? whatHtml(step, item) : ''}<div class="prow">${html}${step.href === r.href ? '' : ` <a class="btn secondary" href="${r.href}">Open its record</a>`}${H.state.sim && r.kind !== 'machine' ? ` <button type="button" class="secondary" data-asset="${esc(r.id)}">Controls</button>` : ''} <button type="button" class="secondary" data-pick="">Back to the list</button></div>`;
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
  // Three ways to see it: the painted floor, the plan from above and, for the mixed demo, a painting of its plant.
  const views = [['floor', 'Floor'], ['plan', 'Plan'], ...(stillOn(mapItems(all).layout) ? [['painting', 'Painting']] : [])], asked = qp.get('view');
  if (views.some(([k]) => k === asked)) mapView.view = asked;
  const view = mapView.edit ? 'plan' : views.some(([k]) => k === mapView.view) ? mapView.view : 'floor', plan = view === 'plan', own = siteAreas(all).own;
  const ar = areaRows(all), every = [...all.rows, ...all.machines], { act: nAct, watch: nWatch } = levelCounts(all);
  const ranked = ar.filter(x => x.robots).sort((p, q) => (q.util ?? -1) - (p.util ?? -1)), busy = ranked.find(x => x.util != null);
  const robs = all.rows.length, machs = all.machines.length, working = all.rows.filter(r => r.status === 'Working').length;
  const inAreas = l => { const n = ar.filter(x => x[l].length).length; return `In ${num(n)} ${pl(n, 'area', 'areas')}.`; };
  const fig = (href, v, k, how, sig = '') => `<a class="kf${sig ? ` ${sig}` : ''}" href="${href}" data-tip="${esc(how)}"><b>${v}</b><span>${k}</span></a>`;
  const summary = `<div class="kfigs" role="group" aria-label="Key figures">${robotFig(fig, all.rows)}
${machs ? fig('#/fleet?kind=machine', num(machs), pl(machs, 'machine beside them', 'machines beside them'), 'CNC machines, conveyors, palletisers and welding sets that Halberd reads.') : ''}
${fig('#/maintenance', num(nAct), 'to act on now', `Robots and machines with a finding to act on now. ${nAct ? inAreas('act') : ''}`.trim(), nAct ? 'act' : '')}
${fig('#/maintenance', num(nWatch), 'to watch', `Robots and machines with a finding to watch. ${nWatch ? inAreas('watch') : ''}`.trim())}
${busy && ranked.length > 1 ? fig('#/intelligence', esc(busy.a.id), `busiest area, ${pc(busy.util)} utilisation`, 'The area whose robots ran for the largest share of every hour, day and night, over the last 7 days.') : ''}</div>`;
  const tabs = mapView.edit ? '' : `<div class="vgroup"><span class="vlab" id="vlView">View</span><div class="seg" role="group" aria-labelledby="vlView">${views.map(([k, w]) => `<button type="button" data-view="${k}" aria-pressed="${k === view}">${w}</button>`).join('')}</div></div>
${plan ? `<div class="vgroup"><span class="vlab" id="vlBy">Colour by</span><div class="seg" role="group" aria-labelledby="vlBy">${[['health', 'Health'], ['status', 'What it is doing']].map(([k, w]) => `<button type="button" data-by="${k}" aria-pressed="${k === mapView.by}">${w}</button>`).join('')}</div></div>` : ''}`;
  const bars = ranked.length ? `<ul class="pareto2 hbars">${ranked.map(x => `<li><span>${esc(x.a.id)}</span>${x.util != null ? `<span class="pbar"><i class="t-neutral" style="width:${(x.util * 100).toFixed(1)}%"></i></span><b>${pc(x.util)}</b>` : '<span class="small muted">No hours yet</span><b></b>'}</li>`).join('')}</ul>` : '<p class="small muted">No robots with data in any area yet.</p>';
  const recs = `<div class="tablewrap"><table class="ftable stack-sm mareas"><thead><tr><th>Area</th><th>Type</th><th class="n">Robots</th><th class="n">Machines</th><th class="n">Utilisation, 7 days</th><th>Needs attention</th></tr></thead><tbody>${ar.map(x => `<tr><td data-label="Area">${esc(x.a.id)}</td><td data-label="Type">${esc(Object.fromEntries(AREA_KINDS)[areaKind(x.a)])}</td><td class="n" data-label="Robots">${x.robots}</td><td class="n" data-label="Machines">${x.machines}</td><td class="n" data-label="Utilisation, 7 days">${x.robots ? pc(x.util) : '<span class="muted">n/a</span>'}</td><td data-label="Needs attention">${[...x.act, ...x.watch].map(r => `<a href="${r.href}" class="lvl ${r.level}">${mark(r.level)}${esc(r.name)}</a>`).join(' ') || '<span class="muted">None</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  const mpLead = mapView.edit ? '' : `${nwc(robs)} ${pl(robs, 'robot', 'robots')}${machs ? ` and ${nw(machs)} ${pl(machs, 'machine', 'machines')}` : ''} in ${nw(ar.length)} ${pl(ar.length, 'area', 'areas')}.`;
  // The drawing in the box: made for the width the box had, then fitted to the one it has (fitFloor).
  const still = view === 'painting', size = floorSize(document.getElementById('mapPlan')), draw = z => (plan ? mapPlan(all, z) : mapFloor(all, z));
  H.page(`${H.pageHead({ title: 'Map', lead: mpLead, sub: mapView.edit ? 'Draw your floor: the areas, and where each arm and machine stands. The plan updates as you type.' : __WORKSPACES__ ? freshHtml(freshSite(all), { top: true }) : '', actions: tabs })}
${mapView.edit ? '' : summary}
<div class="planwrap${mapView.edit ? ' editing' : ''}"><div class="mapcol">${plan && !mapView.edit ? layerBar(all) : ''}<div class="mapwrap" id="mapPlan">${still ? stillMap(mapItems(all).layout, { issues: floorIssues(all), sel: mapView.sel, names: allNames(all), label: 'Factory floor' }) : draw(size)}</div>
${mapView.edit ? '' : mapKey(all, view)}${mapNote(all, view)}</div><div class="mpanel${mapView.edit ? '' : ' nymargin'}" id="mapPanel" role="region" aria-label="${mapView.edit ? 'Edit the floor plan' : 'Needs you and details'}" aria-live="polite">${mapView.edit ? mapEditor(all) : mapPanel(all)}</div></div>

${mapView.edit ? '' : `<div class="cards c21"><div><h2>Areas by utilisation</h2>${bars}<p class="small muted cardfoot">Robots only, busiest first: ${esc(HEADLINE.utilisation.how.charAt(0).toLowerCase() + HEADLINE.utilisation.how.slice(1))}</p></div>
<div><h2>The floor plan</h2><p>${own ? `Your plan: ${num(siteAreas(all).areas.length)} areas.` : 'Halberd drew this plan from your equipment list: a cell for each arm, in line order, and each machine in the cell whose name it shares.'}</p><p class="small muted">Mobile robots and humanoids stand in the area their own software reports. Arms and machines stand where you put them.</p><p class="cardfoot"><button type="button" class="secondary" id="mapEdit2">Edit the floor plan</button></p></div></div>
<div class="cards c1"><div><h2>Every area</h2>${recs}</div></div>
${all.rows.filter(r => r.kind === 'arm').length > 1 ? '<p class="small muted"><a href="#/line">Compare the arm cells side by side</a></p>' : ''}`}`, 'map', 'wide');
  document.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { mapView.by = b.dataset.by; mapPage(); });
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { mapView.view = b.dataset.view; mapPage(); });
  document.querySelectorAll('[data-layer]').forEach(b => b.onclick = () => { const k = b.dataset.layer, on = !layerOn(k);
    if (on) layersOff.delete(k); else layersOff.add(k);
    try { localStorage.setItem(LKEY, JSON.stringify([...layersOff])); } catch { /* the choice lasts this visit */ }
    b.setAttribute('aria-pressed', on); document.querySelector('.planmap')?.classList.toggle(`off-${k}`, !on); });
  for (const id of ['mapEdit2']) { const b = document.getElementById(id); if (b) b.onclick = () => { mapView.edit = true; mapView.draft = draftFrom(all); mapView.sel = null; mapPage(); }; }
  if (!still) fitFloor(document.getElementById('mapPlan'), draw, size);
  if (mapView.edit) return editorInit(all);
  bindPicks(all);
}
// Selecting on the plan or in the panel's list: one selection, shown in both.
function bindPicks(all) {
  const pick = id => { mapView.sel = id && mapView.sel !== id ? id : null;
    selectOn(document.querySelector('#mapPlan svg'), mapView.sel);
    document.getElementById('mapPanel').innerHTML = mapPanel(all); bindPanel(); };
  const bindPanel = () => { document.querySelectorAll('#mapPanel [data-pick]').forEach(b => b.onclick = () => { pick(b.dataset.pick); document.querySelector(b.dataset.pick ? '#mapPanel h2' : '#mapPanel button')?.focus?.(); });
    document.querySelectorAll('#mapPanel button[data-next]').forEach(b => b.onclick = async () => { const id = mapView.sel;
      // Not a problem takes a mark off the floor, so the whole page is drawn again.
      if (!await pressStep(itemOn(siteInbox(), id), b, got => { if (got?.did === 'wrong') return mapPage(); document.getElementById('mapPanel').innerHTML = mapPanel(all); bindPanel(); })) return;
      (document.querySelector('#mapPanel .nstep:is(a, button)') || document.querySelector('#mapPanel h2'))?.focus(); });
    const more = document.getElementById('mapMore'); if (more) more.onclick = () => { const n = document.querySelectorAll('#mapPanel .nyi').length; mapView.more = true; document.getElementById('mapPanel').innerHTML = mapPanel(all); bindPanel(); document.querySelectorAll('#mapPanel .nyi')[n]?.focus(); }; };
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
  return `<h3 aria-level="2">Edit the floor plan</h3>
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
  const redraw = () => { const box = document.getElementById('mapPlan'), size = { ...floorSize(box), wide: box.querySelector('svg')?.getBoundingClientRect().width || floorSize(box).wide }; box.innerHTML = mapPlan(all, size); fitFloor(box, z => mapPlan(all, z), size); };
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

// Every metric Halberd shows: what it measures, its unit, how it is worked out, where the data comes from and its basis.
function definitionsPage() {
  const groups = ['Operational', 'Financial'], LV = { asset: 'Asset', line: 'Line', site: 'Site' };
  H.page(`${H.pageHead({ title: 'Metric definitions', sub: 'One definition for each figure, used on every page. Utilisation, availability and OEE measure different things: each says how.' })}
${groups.map(g => `<div class="cards c1"><div><h2>${g}</h2><div class="tablewrap"><table class="ftable stack-sm deftable"><thead><tr><th>Metric</th><th>What it measures</th><th>How it is worked out</th><th>Unit</th><th>Data</th><th>Levels</th><th>Basis</th></tr></thead><tbody>
${Object.entries(METRIC_DEFS).filter(([, d]) => d.group === g).map(([k, d]) => `<tr id="m-${k}"><th scope="row" data-label="Metric">${esc(d.name)}</th><td data-label="What it measures">${esc(d.what)}${d.not ? `<span class="small muted"> ${esc(d.not)}</span>` : ''}</td><td data-label="How">${esc(d.how)}</td><td data-label="Unit">${esc(d.unit)}</td><td data-label="Data">${esc(d.source)}</td><td data-label="Levels">${d.levels.map(l => LV[l]).join(', ')}</td><td data-label="Basis">${basis(d.basis)}</td></tr>`).join('')}
</tbody></table></div></div></div>`).join('')}
<p class="small muted">${__WORKSPACES__ ? 'Observed: read from the robot or machine, or entered by a person. Calculated: arithmetic on observed records.' : 'Measured: read from the robot or machine. Calculated: arithmetic on measured records.'} Estimated: uses an assumption, such as a typical price. ${evWords('Projected:')} scaled forward in time. A line's figure is its assets' records added up, and its output is counted at its last asset.</p>
<p class="small muted"><span class="basis b-note">Note</span> In George's answers, a line tagged Note quotes the site's factory notes (a goal, a known problem or a decision) with who wrote it and when. It is what a person wrote, not a figure Halberd measured. Goals are compared with the last 7 days of data; for a figure that adds up, such as output or downtime, a goal "a day" is compared with the daily average.</p>`, 'intelligence');
  const t = location.hash.split('#')[2]; if (t) document.getElementById(t)?.scrollIntoView();
}


export { fleetPage, profilePage, tasksPage, maintenancePage, intelligencePage, safetyPage, productionPage, financialsPage, mapPage, definitionsPage };
