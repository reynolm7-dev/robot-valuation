// Dashboards (#/dashboards): your own dashboard and measures, the reports to print or pass on, and what each program and
// line made. #/dashboards/<view>: reports, pilot, normal, weekly, note, measures, compare. The working-out is in
// engine/reports.js and engine/measures.js (monitor/); this file only draws it. Dashboards and measures are kept as
// records, so on a real site they appear once its database can hold them; the reports need nothing kept.
import { page, pageHead, state, say, words, nameOf, analysis, dataEnd, ppc, eurPart, busy, ask } from './app.js';
import { esc } from './api.js';
import { siteFindings, stopsSince } from './findings.js';
import { modelOf } from './command.js';
import { loadRecords, recordsOf, saveRecord, removeRecord } from './records.js';
import { factsOf } from './engine/model.js';
import { pilotReport, renderPilot, trialWindow, normalSheet, renderNormal, weeklyNote, productRows } from './engine/reports.js';
import { FIGURES, OPS, whatOf, checkMeasure, measureText, measureHow, tileText, cleanTiles, figuresOf, coversOf } from './engine/measures.js';

const $ = id => document.getElementById(id);
const DAY = 86400;
const view = { edit: false, draft: { name: '', a: 'safetyEvents', op: 'per100', b: 'runtime' }, error: '' };
const canKeep = () => !!(state.data.demo || state.data.keeps);
const pl = (n, one, many = `${one}s`) => `${words(n)} ${n === 1 ? one : many}`;
const cap = s => s[0].toUpperCase() + s.slice(1);
const robots = () => state.robots.map(r => ({ id: r.serial, name: nameOf(r), model: r.robot?.model || '', hours: r.hours, partsPerCycle: ppc() }));
const firstHour = () => { const t = state.robots.flatMap(r => r.hours.length ? [Date.parse(r.hours[0].periodFrom) / 1000] : []); return t.length ? Math.min(...t) : null; };
const day = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: state.site.timezone, day: 'numeric', month: 'long' });
// A real trial's days go on by the clock even when readings stop, so the gap shows; the demo ends where its data does.
const trialNow = () => trialWindow({ first: firstHour(), now: clock(), demo: !!state.data.demo });
// Today on a real site, so a silent robot doesn't stop the clock; the demo ends where its data does.
const clock = () => state.data.demo ? dataEnd() : Math.max(dataEnd(), Date.now() / 1000);
const silentLine = () => clock() - dataEnd() > DAY ? `No readings since ${day(dataEnd())}. Nothing after that is counted.` : '';
const meta = () => ({ site: state.data.name, timezone: state.site.timezone, demo: !!state.data.demo, made: Date.now() / 1000, fonts: new URL('../brand/fonts/', location.href).href });
const simulated = () => state.data.demo ? '<span class="prov simulated">Simulated</span>' : '';
const head = o => pageHead({ status: simulated(), ...o });
const connect = '<p class="empty"><b>No robot is sending data yet.</b> This page is written from its readings. <a href="#/connect">Connect a robot</a></p>';

// What the demo's four factories start with. A real site starts with nothing saved, and the dashboard below.
const START = { name: 'My dashboard', days: 7, asset: '', tiles: ['volume', 'availability', 'oee', 'downtime', 'safetyEvents'] };
function seed() {
  const at = dataEnd() - 3 * DAY, by = 'Plant manager';
  return { 'measure-def': [{ id: 'demo-stops', name: 'Safety events per 100 running hours', a: 'safetyEvents', op: 'per100', b: 'runtime', by, at, rev: 1 },
    { id: 'demo-idle', name: 'Planned hours not running, per 1,000 parts', a: 'downtime', op: 'per1000', b: 'volume', by, at, rev: 1 }],
  dashboard: [{ id: 'main', ...START, tiles: [...START.tiles, 'm:demo-stops'], by, at, rev: 1 }] };
}
const load = () => canKeep() ? loadRecords(state.data, ['dashboard', 'measure-def'], state.data.demo ? seed() : {}) : Promise.resolve();

const tabs = now => `<nav class="subnav da-tabs" aria-label="Dashboard views">${[canKeep() && ['', 'Dashboard'], ['reports', 'Reports'], canKeep() && ['measures', 'Measures'], ['compare', 'Compare']]
  .filter(Boolean).map(([k, t]) => `<a href="#/dashboards${k ? `/${k}` : ''}"${k === now ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
const draw = (html, keep = null) => page(html, 'dashboards', '', keep);

// The figures for the whole site or one robot, over the last days of data.
function figuresFor(days, asset = '') {
  const M = modelOf(), to = dataEnd(), from = clock() - days * DAY, scope = asset && M.assets.some(a => a.id === asset) ? { asset } : {};
  // No reading in the period is no figure, never 0.
  const heard = state.robots.some(r => (!scope.asset || r.serial === asset) && r.hours.some(h => Date.parse(h.periodFrom) / 1000 >= from && h.summary?.samples));
  return { ...(heard ? figuresOf(M, scope, { from, to }) : { figures: {}, covers: {}, machines: false }), heard, from, to, have: Math.max(0, Math.min(days, Math.ceil((to - Math.max(from, firstHour() ?? to)) / DAY))) };
}
const waitingLine = () => {
  const ids = new Set(state.robots.map(r => r.serial)), n = siteFindings().list.filter(f => ids.has(f.subject) && (f.state === 'new' || f.state === 'still')).length;
  return n ? `${cap(pl(n, 'finding'))} ${n === 1 ? 'waits' : 'wait'} for your answer. <a href="#/findings">Open Findings</a>` : siteFindings().list.length || state.robots.some(r => { const a = analysis(r); return a?.now && !a.learning; }) ? 'No finding waits for your answer.' : 'Halberd is still learning what is normal, so there are no findings yet.';
};

// A measure's value with its unit in words: the number large, the words under it.
const valueHtml = text => { const x = /^([\d,.−-]+) (.{4,})$/.exec(text); return x ? `<b class="da-value">${esc(x[1])}</b><span class="da-unit">${esc(x[2])}</span>` : `<b class="da-value">${esc(text)}</b>`; };

// ---- Your dashboard -----------------------------------------------------------------------------------------------------
function dashboardView(keep) {
  const data = state.data, measures = recordsOf(data, 'measure-def'), board = recordsOf(data, 'dashboard').find(d => d.id === 'main') || { id: 'main', ...START };
  const tiles = cleanTiles(board.tiles, measures), days = board.days === 30 ? 30 : 7;
  if (!state.robots.length) return draw(`${head({ title: 'Dashboards' })}${tabs('')}${connect}`);
  const { figures, covers, machines, have, heard } = figuresFor(days, board.asset), part = (t, m) => { const c = coversOf(t, m, covers); return c && ` ${esc(c)}`; };
  const tile = (t, i) => {
    const m = t.startsWith('m:') && measures.find(x => x.id === t.slice(2)), label = m ? m.name : FIGURES[t].label;
    return `<li class="da-tile"><span class="da-label">${esc(label)}</span>${valueHtml(m ? measureText(m, figures) : tileText(t, figures))}<span class="da-how">${esc(m ? measureHow(m) : whatOf(t))}${t === 'mttr' && !data.demo ? ' On your site, restart times are known for the last 14 days only.' : ''}${part(t, m)}</span>
${view.edit ? `<span class="da-move"><button type="button" class="quiet" data-da-move="${i}" data-da-by="-1"${i ? '' : ' disabled'} aria-label="Move ${esc(label)} earlier">Earlier</button><button type="button" class="quiet" data-da-move="${i}" data-da-by="1"${i < tiles.length - 1 ? '' : ' disabled'} aria-label="Move ${esc(label)} later">Later</button><button type="button" class="quiet" data-da-off="${i}" aria-label="Remove ${esc(label)}">Remove</button></span>` : ''}</li>`;
  };
  const off = [...Object.entries(FIGURES).map(([k, f]) => [k, f.label]), ...measures.map(m => [`m:${m.id}`, m.name])].filter(([k]) => !tiles.includes(k));
  draw(`${head({ title: 'Dashboards', lead: waitingLine() })}${tabs('')}
<div class="da-bar"><div class="seg" role="group" aria-label="Period">${[7, 30].map(n => `<button type="button" data-da-days="${n}" aria-pressed="${n === days}">${n} days</button>`).join('')}</div>
${state.robots.length > 1 ? `<label class="da-pick">For <select id="daAsset"><option value="">The whole site</option>${state.robots.map(r => `<option value="${esc(r.serial)}"${r.serial === board.asset ? ' selected' : ''}>${esc(nameOf(r))}</option>`).join('')}</select></label>` : ''}
<button type="button" class="secondary" id="daEdit" aria-pressed="${view.edit}">${view.edit ? 'Finish changing' : 'Change the dashboard'}</button></div>
<p class="small muted">${heard ? `The last ${pl(have, 'day')} of readings${have < days ? ', which is all there is' : ''}, up to ${esc(day(dataEnd()))}.` : 'No readings in this period, so nothing is known about it.'} ${esc(silentLine())}${machines ? ' The whole site means its robots. Its machines count only in Fault time.' : ''}</p>
${tiles.length ? `<ul class="da-tiles">${tiles.map(tile).join('')}</ul>` : '<p class="empty"><b>Nothing on the dashboard.</b> Press Change the dashboard and add a figure.</p>'}
${view.edit ? `<div class="da-add"><label>Add a figure <select id="daAdd">${off.map(([k, t]) => `<option value="${esc(k)}">${esc(t)}</option>`).join('')}</select></label><button type="button" id="daAddBtn"${off.length && tiles.length < 12 ? '' : ' disabled'}>Add it</button></div>` : ''}`, keep);

  const save = (change, focus) => busy(null, async () => {
    await saveRecord(data, 'dashboard', { ...board, tiles, days, ...change }, { note: 'Changed the dashboard', subject: 'site' });
    dashboardView('.da-tabs'); document.querySelector(focus)?.focus();
  });
  document.querySelectorAll('[data-da-days]').forEach(b => b.onclick = () => save({ days: +b.dataset.daDays }, `[data-da-days="${b.dataset.daDays}"]`));
  if ($('daAsset')) $('daAsset').onchange = e => save({ asset: e.target.value }, '#daAsset');
  $('daEdit').onclick = () => { view.edit = !view.edit; dashboardView('.da-tabs'); $('daEdit').focus(); };
  document.querySelectorAll('[data-da-move]').forEach(b => b.onclick = () => { const i = +b.dataset.daMove, j = i + +b.dataset.daBy, t = [...tiles]; [t[i], t[j]] = [t[j], t[i]]; save({ tiles: t }, `[data-da-move="${j}"]:not([disabled])`); });
  document.querySelectorAll('[data-da-off]').forEach(b => b.onclick = () => save({ tiles: tiles.filter((_, i) => i !== +b.dataset.daOff) }, '#daEdit'));
  if ($('daAddBtn')) $('daAddBtn').onclick = () => save({ tiles: [...tiles, $('daAdd').value] }, '#daAdd');
}

// ---- Your measures ------------------------------------------------------------------------------------------------------
function measuresView(keep) {
  const data = state.data, list = recordsOf(data, 'measure-def'), d = view.draft, { figures: f, covers } = state.robots.length ? figuresFor(30) : { figures: {}, covers: {} }, part = m => { const c = coversOf('', m, covers); return c && ` ${c}`; };
  const options = (now, entries) => entries.map(([k, t]) => `<option value="${k}"${k === now ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const totals = Object.entries(FIGURES).filter(([, x]) => x.total).map(([k, x]) => [k, x.label]);
  draw(`${head({ title: 'Your measures', lead: list.length ? `${cap(pl(list.length, 'measure'))} of your own, over the last 30 days.` : 'Make a figure of your own from two Halberd already has.' })}${tabs('measures')}
${list.length ? `<table class="stack-sm da-table"><thead><tr><th scope="col">Measure</th><th scope="col">Last 30 days</th><th scope="col">How it is worked out</th></tr></thead><tbody>
${list.map(m => `<tr><td><b>${esc(m.name)}</b><br><button type="button" class="linkbtn" data-da-del="${esc(m.id)}" aria-label="Remove ${esc(m.name)}">Remove</button></td><td>${esc(measureText(m, f))}</td><td>${esc(measureHow(m))}${esc(part(m))}</td></tr>`).join('')}</tbody></table>` : ''}
<h2>Make a measure</h2>
<form id="daForm" class="da-form" novalidate>
<label>Name <input name="name" maxlength="60" value="${esc(d.name)}" autocomplete="off"></label>
<label>Figure <select name="a">${options(d.a, totals)}</select></label>
<label>What to do <select name="op">${options(d.op, Object.entries(OPS).map(([k, o]) => [k, o.label]))}</select></label>
<label>Second figure <select name="b">${options(d.b, totals)}</select></label>
<p class="da-preview" id="daPreview" aria-live="polite"></p>
<p class="da-error" role="alert">${esc(view.error)}</p>
<div><button type="submit">Save the measure</button></div>
</form>
<p class="small muted">Only figures that are totals can be put together, and only like with like is taken away or shared: hours with hours, never hours with parts.</p>`, keep);

  const form = $('daForm');
  const preview = () => { Object.assign(view.draft, Object.fromEntries(new FormData(form))); const e = checkMeasure({ ...view.draft, name: view.draft.name || 'x' });
    $('daPreview').textContent = e || `${measureHow(view.draft.name ? view.draft : { ...view.draft, name: 'x' })} Over the last 30 days: ${measureText({ ...view.draft, name: 'x' }, f)}.${part(view.draft)}`; };
  form.oninput = form.onchange = preview; preview();
  form.onsubmit = e => { e.preventDefault(); preview(); view.error = checkMeasure(view.draft) || '';
    if (view.error) { measuresView('.da-tabs'); return document.querySelector(view.draft.name.trim() ? '#daForm [name=a]' : '#daForm [name=name]').focus(); }
    busy(form.querySelector('[type=submit]'), async () => {
      const name = view.draft.name.trim();
      await saveRecord(data, 'measure-def', { ...view.draft, name }, { note: `Made the measure ${name}`, subject: 'site' });
      view.draft.name = ''; say('Saved the measure. Add it to your dashboard there.'); measuresView('.da-tabs'); document.querySelector('#daForm [name=name]').focus();
    }); };
  document.querySelectorAll('[data-da-del]').forEach(b => b.onclick = async () => {
    const m = list.find(x => x.id === b.dataset.daDel);
    if (!await ask(`Remove the measure ${m.name}? It also leaves the dashboard.`, 'Remove measure')) return;
    busy(b, async () => { await removeRecord(data, 'measure-def', m.id, { note: `Removed the measure ${m.name}`, subject: 'site' }); measuresView('.da-tabs'); document.querySelector('#daForm [name=name]').focus(); });
  });
}

// ---- Reports -------------------------------------------------------------------------------------------------------------
function reportsView() {
  const w = trialNow();
  const card = (href, name, says) => `<li><a href="${href}"><b>${name}</b></a><span>${says}</span></li>`;
  const pilot = w.stage === 'none' ? 'Written once a robot is sending data.' : w.stage === 'learning' ? 'Halberd is still learning what is normal, so it has little to say yet.'
    : w.recent ? 'What the last four weeks found, did and proved.' : w.stage === 'running' ? `Day ${w.day} of the trial: what has been found, done and proved so far.` : 'What the four weeks found, did and proved.';
  draw(`${head({ title: 'Reports to print', lead: waitingLine() })}${tabs('reports')}
<ul class="da-reports">
${card('#/dashboards/pilot', 'Pilot report', `${pilot} One or two pages.`)}
${card('#/dashboards/normal', 'What was normal', 'Each robot\'s normal from its first three days, to agree and sign.')}
${card('#/dashboards/weekly', 'Weekly robot reports', 'One for each robot, made from its own readings.')}
${card('#/dashboards/note', 'Weekly note', 'What needs a decision, what improved and what it was worth, as text to copy.')}
</ul>
<p class="small muted">Every other report and export is on <a href="#/reports">Reports</a>.</p>`);
}
const back = ['#/dashboards/reports', 'All reports to print'];
// A printed page shown in a frame as tall as it is, so it reads like the rest of the app and prints by itself.
function sheet(title, lead, html) {
  draw(`${head({ back, title, lead, actions: '<button type="button" id="daPrint">Print or save as PDF</button>' })}
<iframe id="daFrame" class="da-sheet" title="${esc(title)}" sandbox="allow-same-origin allow-modals"></iframe>`);
  // Measured on the report's own body: the document is never shorter than its frame, so a frame measured by it only grows.
  const f = $('daFrame'), fit = () => { const d = f.contentDocument; if (d?.body) f.style.height = `${Math.ceil(d.body.getBoundingClientRect().height) + 2}px`; };
  f.onload = () => { fit(); new f.contentWindow.ResizeObserver(() => { if (f.isConnected) fit(); }).observe(f.contentDocument.body); };
  f.srcdoc = html; $('daPrint').onclick = () => f.contentDocument.fonts.ready.then(() => f.contentWindow.print());
}
function pilotView() {
  const w = trialNow();
  if (w.stage === 'none') return draw(`${head({ back, title: 'Pilot report' })}${connect}`);
  const r = pilotReport({ robots: robots(), findings: siteFindings().list, window: w, now: dataEnd(), eurPerPart: eurPart(), partsPerCycle: ppc(), timezone: state.site.timezone,
    eventsFrom: stopsSince(), normal: Object.fromEntries(state.robots.map(x => [x.serial, analysis(x)?.base?.cycleSeconds || null])) });
  const unsaid = r.found.filter(x => x.state === 'new').length;
  sheet('Pilot report', unsaid ? `${cap(pl(unsaid, 'finding'))} in this report ${unsaid === 1 ? 'has' : 'have'} no answer from you yet. <a href="#/findings">Answer before you print</a>` : 'Read it through, then print it or save it as a PDF.', renderPilot(r, meta()));
}
function normalView() {
  const sheets = state.robots.map(r => normalSheet({ name: nameOf(r), hours: r.hours, analysis: analysis(r), cut: !state.data.demo })), n = sheets.filter(s => s.learned).length;
  if (!sheets.length) return draw(`${head({ back, title: 'What was normal' })}${connect}`);
  sheet('What was normal', n ? 'Print it, go through it with someone who runs the cell, and sign it.' : 'Halberd is still learning. It takes three days of readings.', renderNormal(sheets, meta()));
}
function weeklyView() {
  const LEVEL = { act: 'Act now', watch: 'Watch' };
  const rows = state.robots.map(r => {
    const a = analysis(r), flagged = (a?.findings || []).filter(f => f.level !== 'ok'), top = flagged.find(f => f.level === 'act') || flagged[0];
    const last = Math.max(0, ...r.hours.filter(h => h.summary?.samples).map(h => Date.parse(h.periodTo || h.periodFrom) / 1000));
    const stands = clock() - last > DAY ? (last ? `No readings since ${day(last)}` : 'No readings yet') : !a?.now || a.learning ? 'Learning its normal' : top ? `${LEVEL[top.level]}: ${flagged.map(f => f.check.toLowerCase()).join(', ')}` : 'Every check at its normal';
    const id = `now|${r.serial}`, report = state.data.reports.find(x => x.id === id);
    return `<tr><td><b>${esc(nameOf(r))}</b></td><td>${esc(stands)}</td><td>${report ? `<a href="#/report/${encodeURIComponent(id)}">Week to ${esc(day(Date.parse(`${report.week_ending}T12:00:00Z`) / 1000))}</a>` : '<span class="muted">No week yet</span>'}</td></tr>`;
  }).join('');
  const older = state.data.reports.filter(x => !x.soFar).slice(0, 8);
  draw(`${head({ back, title: 'Weekly robot reports', lead: 'Each robot\'s report is made from its own readings. Open one to print it.' })}
${rows ? `<table class="stack-sm da-table"><thead><tr><th scope="col">Robot</th><th scope="col">This week</th><th scope="col">Report</th></tr></thead><tbody>${rows}</tbody></table>` : connect}
${older.length ? `<h2>Earlier weeks</h2><ul class="da-older">${older.map(x => `<li><a href="#/report/${encodeURIComponent(x.id)}">${esc(x.title || "Weekly report")}, week to ${esc(day(Date.parse(`${x.week_ending}T12:00:00Z`) / 1000))}</a></li>`).join('')}</ul>` : ''}`);
}
function noteView() {
  if (!state.robots.length) return draw(`${head({ back, title: 'Weekly note' })}${connect}`);
  const n = weeklyNote({ findings: siteFindings().list, robots: robots(), now: clock(), site: state.data.name, timezone: state.site.timezone, demo: !!state.data.demo });
  const part = (title, rows, none) => `<h2>${title}</h2>${rows.length ? `<ul class="da-note">${rows.map(x => `<li>${x.id ? `<a href="#/finding/${encodeURIComponent(x.id)}">${esc(x.text)}</a>` : esc(x.text ?? x)}</li>`).join('')}</ul>` : `<p>${none}</p>`}`;
  draw(`${head({ back, title: 'Weekly note', lead: n.decide.length ? `${cap(pl(n.decide.length, 'thing'))} ${n.decide.length === 1 ? 'needs' : 'need'} a decision this week.` : 'Nothing needs a decision this week.', sub: `The week to ${esc(day(clock() - 1))}.` })}
${n.silent.length ? part('Readings', n.silent, '') : ''}${n.decide.length ? `<h2>Needs a decision</h2><ul class="da-need">${n.decide.map(x => `<li><span>${esc(x.what)}</span><a class="btn secondary" href="#/finding/${encodeURIComponent(x.id)}">${esc(x.step)}</a></li>`).join('')}</ul>` : part('Needs a decision', [], 'Nothing.')}${n.waiting.length ? part('Waiting for a repair', n.waiting, '') : ''}
${part('What improved', n.improved, n.none)}${n.worse.length ? part('What got worse', n.worse, '') : ''}
${part('What it was worth', n.worth, '')}
<h2>As text</h2><p class="small muted">To pass it on, copy it into a message of your own.</p>
<label class="da-text"><span class="sr">The weekly note as text</span><textarea id="daText" rows="16" readonly>${esc(n.text)}</textarea></label>
<div><button type="button" id="daCopy">Copy the note</button></div>`);
  $('daCopy').onclick = () => navigator.clipboard.writeText(n.text).then(() => say('Note copied.'), () => say('This browser would not copy. Select the text and copy it.', true));
}

// ---- Products and lines compared ----------------------------------------------------------------------------------------
function compareView() {
  if (!state.robots.length) return draw(`${head({ title: 'Compare' })}${tabs('compare')}${connect}`);
  const to = dataEnd(), from = clock() - 28 * DAY, rows = productRows(robots(), { from, to, ppc: ppc() }), M = modelOf();
  const lines = M.lines.length > 1 ? M.lines.map(L => ({ id: L.id, f: factsOf(M, { line: L.id }, { from, to }) })).map(L => L.f.sums.runningHours > 0 ? L : { id: L.id, f: {} }) : [];
  const n0 = v => Math.round(v).toLocaleString('en-IE'), pc = v => v == null ? 'Not known' : `${Math.round(v * 100)}%`;
  const names = new Set(rows.map(r => r.product)).size;
  const lead = names ? `${cap(pl(new Set(rows.map(r => r.id)).size, 'robot'))} ran ${pl(names, 'program')} in the last four weeks.` : 'No program names are in the readings yet, so products can\'t be told apart.';
  draw(`${head({ title: 'Compare', lead: esc(lead), sub: esc(silentLine()) })}${tabs('compare')}
${rows.length ? `<h2>Products</h2><p class="small muted">A product here is the program the robot had loaded. Cycle times of different products differ by design, so compare a product with itself on another week, not with its neighbour.</p>
<table class="stack-sm da-table"><thead><tr><th scope="col">Robot</th><th scope="col">Program</th><th scope="col" class="n">Hours loaded</th><th scope="col" class="n">Parts</th><th scope="col" class="n">Cycle time</th><th scope="col" class="n">Running, of time on</th><th scope="col" class="n">Safety stops</th></tr></thead><tbody>
${rows.map(r => `<tr><td>${esc(r.robot)}</td><td><b>${esc(r.product)}</b></td><td class="n">${n0(r.hours)}</td><td class="n">${n0(r.parts)}</td><td class="n">${r.cycle == null ? 'Not known' : `${r.cycle.toFixed(1)} s`}</td><td class="n">${pc(r.producing)}</td><td class="n">${n0(r.stops)}</td></tr>`).join('')}</tbody></table>` : ''}
${lines.length ? `<h2>Lines</h2><p class="small muted">The last four weeks. A line's parts are counted at its last robot.</p>
<table class="stack-sm da-table"><thead><tr><th scope="col">Line</th><th scope="col" class="n">Parts</th><th scope="col" class="n">Uptime</th><th scope="col" class="n">OEE</th><th scope="col" class="n">Safety events</th></tr></thead><tbody>
${lines.map(L => `<tr><td><b>${esc(L.id)}</b></td><td class="n">${L.f.volume == null ? 'Not known' : n0(L.f.volume)}</td><td class="n">${pc(L.f.availability)}</td><td class="n">${pc(L.f.oee)}</td><td class="n">${L.f.safetyEvents == null ? 'Not known' : n0(L.f.safetyEvents)}</td></tr>`).join('')}</tbody></table>`
    : '<h2>Lines</h2><p>This site has one line, so there is nothing to set beside it.</p>'}`);
}

const VIEWS = { reports: reportsView, pilot: pilotView, normal: normalView, weekly: weeklyView, note: noteView, compare: compareView, measures: measuresView, '': dashboardView };
export async function modulePage(arg = '') {
  let k = Object.hasOwn(VIEWS, arg) ? arg : '';
  if (!canKeep() && (k === '' || k === 'measures')) k = 'reports';
  if (k) view.edit = false;
  view.error = '';
  // Only your own dashboard and measures are kept records: a report must not wait for them, or fail with them.
  const here = location.hash; if (k === '' || k === 'measures') await load();
  if (location.hash !== here) return;   // gone to another page meanwhile
  VIEWS[k]();
}
