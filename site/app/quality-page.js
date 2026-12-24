// Quality (#/quality): what needs a person first, then the record by order. One order at #/quality/order/<id>, reading in
// results at #/quality/read, measured sizes at #/quality/sizes[/<check>], #/quality/certificates and #/quality/trace.
// The rules are engine/quality.js; this file draws them and saves what people say. A hold stops nothing by itself.
import { state, page, pageHead, say, ask, busy, words, num, nameOf, myName, dataEnd, jobRows } from './app.js';
import { esc } from './api.js';
import { pl } from './command.js';
import { mark } from './marks.js';
import { hbars } from './charts.js';
import { loadRecords, recordsOf, saveRecord, removeRecord, newId } from './records.js';
import { demoRecords } from './engine/quality-demo.js';
import { readResults, inspectionsFrom, record, passText, certState, newHold, clearHold, drift, driftText, seriesOf, readSizes, fileKey, traceBatches, attention, aboutName, sizeChart, sizeText, certificateFrom, measureRecords, missingFrom, madeSince, mendAll, AHEAD } from './engine/quality.js';

const KINDS = ['inspection', 'hold', 'certificate', 'inspection-plan', 'measure'], BIG = 5 * 1024 * 1024, MOST = 5000;
const $ = id => document.getElementById(id), nowS = () => Math.floor(Date.now() / 1000), tz = () => state.site.timezone;
const of = kind => recordsOf(state.data, kind), jobs = () => state.data.settings.jobs || [], enc = encodeURIComponent;
const day = at => new Date(at * 1000).toLocaleDateString('en-IE', { timeZone: tz(), day: 'numeric', month: 'short' });
const isoDate = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: tz() });
// A plan names its part as the order does: by the part's id where it has one, so it is shown by the order's name.
const partName = part => jobs().find(j => (j.part || j.name) === part)?.name || part;
const orderHref = id => `#/quality/order/${enc(id)}`, who = by => by === 'You' ? 'you' : by || 'someone';
const rows = () => new Map(jobRows().map(x => [x.job.id, x]));
const made = x => x?.p && x.p.status !== 'bad' ? x.p.made : null;
const items = () => attention({ plans: of('inspection-plan'), measures: of('measure'), certificates: of('certificate'), holds: of('hold'), jobs: jobs(), today: today() });
const status = (shape, cls, text) => `<span class="status ${cls}">${mark(shape)}${esc(text)}</span>`;
const reasonText = list => list.map(r => `${r.why} ${num(r.n)}`).join(', ');

// ---- The frame every view shares -------------------------------------------------------------------------------------------
const TABS = [['', 'Orders'], ['sizes', 'Sizes'], ['certificates', 'Certificates'], ['trace', 'Batch trace']];
function frame({ view = '', lead, body, title = 'Quality', back, sub = '', actions = '' }) {
  page(`${pageHead({ title, back, lead: esc(lead), sub, actions, status: state.data.demo ? '<span class="prov simulated">Simulated</span>' : '' })}
${back ? '' : `<nav class="subnav" aria-label="Quality views">${TABS.map(([k, w]) => `<a href="#/quality${k && `/${k}`}"${k === view ? ' aria-current="page" aria-selected="true"' : ''}>${w}</a>`).join('')}</nav>`}
<div class="ql">${body}</div>`, 'quality', 'wide');
}
// Saves, says so, draws the page again and puts focus where the person was.
let draw = () => {};
async function saved(kind, rec, note, subject, focus, toast = 'Saved.') {
  await saveRecord(state.data, kind, rec, { note, subject, by: myName() });
  again(focus, toast);
}
function again(focus, toast) {
  const at = location.hash, y = scrollY; draw(); if (location.hash !== at) return;
  scrollTo(0, y); const el = focus && document.querySelector(focus); if (el) { if (!el.matches('a, button, input, select, textarea, summary')) el.tabIndex = -1; el.focus(); }
  if (toast) say(toast);
}
// Saves the records of a file that are not kept yet. Their ids follow from the file, so pressing again after a failure saves
// what is missing and never a second copy. On a real site the list is read again first: a save whose answer was lost is there.
async function keepMissing(kind, records, note, subject) {
  const d = state.data;
  if (!d.demo) { const fresh = { ...d, records: {} }; await loadRecords(fresh, [kind]); d.records[kind] = fresh.records[kind]; }
  const left = missingFrom(records, of(kind)); let done = 0;
  try { for (const x of left) { await saveRecord(d, kind, x, { note: note(x, done), subject: subject?.(x), by: myName() }); done++; } }
  catch (e) { throw new Error(`Saved ${num(done)} of ${num(left.length)}. ${e.message} Press again and only what is missing is saved.`); }
  return left.length;
}
// A form's own place for what went wrong, so it is said beside the button that was pressed.
const onSubmit = (form, fn) => { if (form) form.onsubmit = e => { e.preventDefault(); const err = form.querySelector('.fderr'); if (err) err.textContent = '';
  busy(e.submitter, async () => { try { await fn(new FormData(form), form); } catch (x) { if (!err) throw x; err.textContent = x.message; } }); }; };
const errLine = '<p class="fderr" role="alert"></p>';

// ---- Orders: what needs a person, then the record --------------------------------------------------------------------------
function leadText(list, checked) {
  if (list.length) { const first = list[0];
    const what = first.id.startsWith('quality:hold:') ? `the hold on ${first.name}` : first.id.startsWith('quality:size:') ? `${first.title.replace(/^./, c => c.toLowerCase())} on ${first.name}` : `the ${first.title.replace(/^./, c => c.toLowerCase())}`;
    return list.length === 1 ? `One thing needs you: ${what}.` : `${words(list.length, true)} things need you. Start with ${what}.`; }
  return checked ? 'Nothing is on hold, no size is heading out and no certificate runs out within a month.' : 'Quality keeps the results of your checks, order by order. Read in a file of results to start.';
}
const STEP = { hold: 'Look at the hold', size: 'Look at the sizes', cert: 'Look at the certificate' };
// The first step is the one solid button in view; the header's is then secondary.
const needsHtml = list => list.length ? `<h2>Needs you</h2><ul class="ql-needs">${list.map((i, k) => `<li>${mark(i.sev === 'crit' ? 'act' : 'watch')}<div><b>${esc(i.name)}: ${esc(i.title.replace(/^./, c => c.toLowerCase()))}</b><span class="small">${esc(i.fact)}</span><span class="small muted">${esc(i.next)}</span></div><a class="btn${k ? ' secondary' : ''}" href="${i.href}">${STEP[i.id.split(':')[1]]}</a></li>`).join('')}</ul>` : '';

function ordersView() {
  const list = items(), inspections = of('inspection'), by = rows(), ids = [...new Set([...jobs().map(j => j.id), ...inspections.map(x => x.order)])];
  const table = ids.map(id => ({ id, x: by.get(id), job: jobs().find(j => j.id === id), r: record(inspections, id) }))
    .sort((a, b) => !!b.r.checked - !!a.r.checked);
  // An order is marked when it is on hold itself, or a batch recorded on it is.
  const open = new Set(of('hold').filter(h => h.open).map(h => h.about));
  const held = t => open.has(`order:${t.id}`) ? 'On hold' : t.r.batches.some(x => open.has(`batch:${x}`)) ? 'Batch on hold' : '';
  const reasons = [...table.flatMap(t => t.r.reasons).reduce((m, r) => m.set(r.why, (m.get(r.why) || 0) + r.n), new Map())].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const waiting = table.filter(t => t.r.rework);
  const row = t => `<tr><td><a class="rowlink" href="${orderHref(t.id)}"><b>${esc(t.job?.name || 'Order no longer on the list')}</b></a><span class="ql-of"><span class="small muted">${esc(t.job?.customer || '')}</span>${held(t) ? status('watch', 'watch', held(t)) : ''}</span></td>
<td>${esc(passText(t.r, made(t.x)))}</td><td class="n">${t.r.checked ? num(t.r.scrap) : '<span class="muted">Not checked</span>'}</td><td class="n">${t.r.rework ? num(t.r.rework) : ''}</td>
<td>${t.r.reasons[0] ? `${esc(t.r.reasons[0].why)} <span class="muted">${num(t.r.reasons[0].n)}</span>` : ''}</td></tr>`;
  frame({ lead: leadText(list, inspections.length), actions: `<a class="btn${list.length ? ' secondary' : ''}" href="${jobs().length ? '#/quality/read">Read in results' : '#/jobs">Add an order first'}</a>`,
    body: `${needsHtml(list)}<h2>Record by order</h2>${table.length ? `<table class="stack-sm"><thead><tr><th scope="col">Order</th><th scope="col">Good of checked, of made</th><th scope="col">Scrap</th><th scope="col">To rework</th><th scope="col">Main reason</th></tr></thead><tbody>${table.map(row).join('')}</tbody></table>`
      : '<p class="muted">No orders yet. Results are kept against an order, so add one on <a href="#/jobs">Orders</a> first.</p>'}
${reasons.length ? `<h2>Why parts failed</h2><p class="small muted">Parts scrapped or sent to rework, across every order above, by the reason given.${waiting.length ? ` Still to rework: ${waiting.map(t => `<a href="${orderHref(t.id)}">${esc(t.job?.name || t.id)} ${num(t.r.rework)}</a>`).join(', ')}.` : ''}</p><div class="ql-bars">${hbars(reasons.map(([label, value]) => ({ label, value })))}</div>` : ''}` });
}

// ---- One order --------------------------------------------------------------------------------------------------------------
function holdForm(about) {
  return `<details class="ql-more"><summary>Put on hold</summary><form data-hold="${esc(about)}"><label>Why is it on hold?<input name="why" maxlength="200" autocomplete="off" placeholder="For example: burrs found on the last tray"></label>${errLine}<div><button type="submit" class="secondary">Put on hold</button></div>
<p class="small muted">A hold is a note for people. It stops no machine and no order by itself.</p></form></details>`;
}
function holdsHtml(list) {
  return list.map(h => h.open ? `<div class="ql-hold"><p>${status('watch', 'watch', 'On hold')} <b>${esc(h.why)}</b><span class="small muted ql-sub">${esc(aboutName(h.about, jobs()))}, put on by ${esc(who(h.heldBy))} on ${esc(day(h.heldAt))}. It stops nothing by itself.</span></p>
<form data-clear="${esc(h.id)}"><label>Why clear it?<input name="why" maxlength="200" autocomplete="off" placeholder="What was checked"></label>${errLine}<div><button type="submit" class="secondary">Clear the hold</button></div></form></div>`
    : `<p class="small muted">Hold cleared by ${esc(who(h.clearedBy))} on ${esc(day(h.clearedAt))}: ${esc(h.why)}. ${esc(h.clearedWhy || '')}</p>`).join('');
}
function wireHolds() {
  for (const f of document.querySelectorAll('[data-hold]')) onSubmit(f, async fd => {
    const about = f.dataset.hold, h = newHold({ about, why: fd.get('why'), by: myName(), at: nowS() });
    await saved('hold', { id: newId(), ...h }, `Put ${aboutName(about, jobs())} on hold: ${h.why}`, about.startsWith('order:') ? `job:${about.slice(6)}` : null, '.ql-hold', 'On hold.');
  });
  for (const f of document.querySelectorAll('[data-clear]')) onSubmit(f, async fd => {
    const h = of('hold').find(x => x.id === f.dataset.clear), c = clearHold(h, { why: fd.get('why'), by: myName(), at: nowS() });
    await saved('hold', c, `Cleared the hold on ${aboutName(h.about, jobs())}: ${c.clearedWhy}`, h.about.startsWith('order:') ? `job:${h.about.slice(6)}` : null, 'h1', 'Hold cleared.');
  });
}

function orderView(id) {
  const job = jobs().find(j => j.id === id), r = record(of('inspection'), id), x = rows().get(id);
  if (!job && !r.list.length) return frame({ title: 'Order not found', back: ['#/quality', 'Quality'], lead: 'No order with that number is on the list, and nothing was checked against it.', body: '' });
  const name = job?.name || 'Order no longer on the list', mine = `order:${id}`;
  // Its own holds, and those on a batch recorded on it.
  const holds = of('hold').filter(h => h.about === mine || r.batches.some(b => h.about === `batch:${b}`)).sort((a, b) => b.open - a.open), ownOpen = holds.some(h => h.open && h.about === mine);
  // What each file read in said about this order's own parts, once a file.
  const reads = [...new Map(r.list.filter(i => i.matched != null).map(i => [i.key, i])).values()];
  const figure = (w, v, says = '') => `<div><span class="small muted">${w}</span><b>${v}</b>${says ? `<span class="small muted">${says}</span>` : ''}</div>`;
  frame({ title: name, back: ['#/quality', 'Quality'], sub: job ? esc(`${[job.customer, `${num(job.qty)} ordered`].filter(Boolean).join(', ')}.`) : '', lead: `${passText(r, made(x))}.`,
    body: `${holds.some(h => h.open) ? `<h2>Hold</h2>${holdsHtml(holds.filter(h => h.open))}` : ''}
${r.checked ? `<div class="ql-figs">${figure('Good', num(r.good), r.mended ? `${num(r.mended)} after rework` : '')}${figure('Scrap', num(r.scrap))}${figure('To rework', num(r.rework))}${figure('Checked', num(r.checked), made(x) == null ? 'Made count not known' : `of ${num(made(x))} made`)}</div>
${r.reasons.length ? `<p class="small">Reasons: ${esc(reasonText(r.reasons))}.</p>` : ''}` : '<p class="muted">Nothing checked yet. Read in a file of results, or add a check by hand below.</p>'}
${r.rework ? `<details class="ql-more"><summary>Say how the rework came out</summary><form id="qlMend"><div class="ql-two"><label>Came good<input name="good" type="number" min="0" max="${r.rework}" inputmode="numeric"></label><label>Scrapped<input name="scrap" type="number" min="0" max="${r.rework}" inputmode="numeric"></label></div>${errLine}<div><button type="submit" class="secondary">Save the rework</button></div></form></details>` : ''}
${reads.length ? `<h2>Seen in the robot's readings</h2>${reads.map(i => i.links ? `${i.links.map(l => `<p>${esc(l)}</p>`).join('')}<p class="small muted">From ${num(i.matched)} of this order's parts matched to the readings, read in ${esc(day(i.at))}. A likely cause to look at, not proof: check it on the cell before changing anything.</p>`
    : `<p class="small muted">No link is given for the results of ${esc(day(i.at))}: ${esc(i.noLink)}.</p>`).join('')}` : ''}
${r.list.length ? `<h2>Checks</h2><table class="stack-sm"><thead><tr><th scope="col">Checked</th><th scope="col">Good</th><th scope="col">Scrap</th><th scope="col">To rework</th><th scope="col">Material batch</th><th scope="col">Kept by</th><th scope="col"><span class="vh">Remove</span></th></tr></thead><tbody>${r.list.map(i =>
    `<tr><td>${esc(day(i.at))}</td><td class="n">${num(i.good)}</td><td class="n">${num(i.scrap)}</td><td class="n">${num(i.rework || 0)}</td><td>${i.batch ? esc(i.batch) : '<span class="muted">Not recorded</span>'}</td><td>${esc(i.by || 'Someone')}</td><td><button type="button" class="quiet" data-drop="${esc(i.id)}" aria-label="Remove the check of ${esc(day(i.at))}${i.batch ? `, batch ${esc(i.batch)}` : ''}">Remove</button></td></tr>`).join('')}</tbody></table>` : ''}
${job ? `<details class="ql-more"><summary>Add a check by hand</summary><form id="qlAdd"><div class="ql-three"><label>Good<input name="good" type="number" min="0" inputmode="numeric"></label><label>Scrap<input name="scrap" type="number" min="0" inputmode="numeric"></label><label>To rework<input name="rework" type="number" min="0" inputmode="numeric"></label></div>
<div class="ql-two"><label>Reason for any that failed<input name="why" maxlength="80" autocomplete="off"></label><label>Material batch (optional)<input name="batch" maxlength="40" autocomplete="off"></label></div>${errLine}<div><button type="submit" class="secondary">Keep the check</button></div></form></details>
${ownOpen ? '' : holdForm(mine)}` : ''}
${holdsHtml(holds.filter(h => !h.open))}` });
  wireHolds();
  onSubmit($('qlMend'), async fd => {
    // From the records as they are now, each passed on whole with its own version.
    const changed = mendAll(record(of('inspection'), id).list, { good: fd.get('good'), scrap: fd.get('scrap') });
    try { for (const x of changed) await saveRecord(state.data, 'inspection', x, { note: `Recorded rework on ${name}`, subject: `job:${id}`, by: myName() }); }
    catch (e) { again('h1'); say(`Not all of it was saved. ${e.message} The figures show what is still waiting.`, true); return; }
    again('h1', 'Saved.');
  });
  onSubmit($('qlAdd'), async fd => {
    const n = k => Math.max(0, Math.round(+fd.get(k) || 0)), good = n('good'), scrap = n('scrap'), rework = n('rework');
    if (!(good + scrap + rework)) throw new Error('Say how many parts were checked.');
    await saved('inspection', { id: newId(), order: id, part: job.part || job.name, at: nowS(), good, scrap, rework, reasons: scrap + rework ? [{ why: String(fd.get('why')).trim() || 'No reason given', n: scrap + rework }] : [], batch: String(fd.get('batch')).trim() },
      `Checked ${num(good + scrap + rework)} ${pl(good + scrap + rework, 'part', 'parts')} of ${name}`, `job:${id}`, 'h1', 'Check kept.');
  });
  for (const b of document.querySelectorAll('[data-drop]')) b.onclick = async () => {
    if (!await ask('Remove this check? Its counts leave the order\'s record, and it can\'t be undone.', 'Remove the check')) return;
    busy(b, async () => { await removeRecord(state.data, 'inspection', b.dataset.drop, { note: `Removed a check of ${name}`, subject: `job:${id}` }); again('h1', 'Removed.'); });
  };
}

// ---- Reading in results ------------------------------------------------------------------------------------------------------
function readView() {
  const d = state.data, robots = state.robots;
  frame({ title: 'Read in results', back: ['#/quality', 'Quality'], lead: 'A file from your inspection bench or MES, kept order by order. It is read in this browser.',
    body: `${!jobs().length ? '<p>Results are kept against an order. <a href="#/jobs">Add an order first</a>.</p>' : `<form id="qlRead" class="ql-form">
<label>Inspection results (CSV)<input name="quality" type="file" accept=".csv,text/csv"><span class="small muted">Columns <code>part_id, result</code>, result pass, fail or rework. Optional: <code>reason, batch, order</code>.</span></label>
<label>Order, for rows that name none<select name="order">${jobs().map(j => `<option value="${esc(j.id)}">${esc(j.name)}${j.customer ? `, ${esc(j.customer)}` : ''}</option>`).join('')}</select></label>
<label>Material batch, for rows that name none (optional)<input name="batch" maxlength="40" autocomplete="off"></label>
<label>Parts log (optional, to match the readings)<input name="parts" type="file" accept=".csv,text/csv"><span class="small muted">Columns <code>part_id, cell, start, end</code>, as on <a href="#/parts">Parts</a>.</span></label>
${robots.length ? `<label>Robot the parts log is from<select name="robot">${robots.map(r => `<option value="${esc(r.serial)}"${r.serial === jobs()[0]?.robot ? ' selected' : ''}>${esc(nameOf(r))}</option>`).join('')}</select></label>` : ''}
${errLine}<div class="ql-row"><button type="submit">Check the file</button>${d.partsCsv ? '<button type="button" class="secondary" id="qlDemo">Try the demo files</button>' : ''}</div></form><div id="qlPreview"></div>`}` });
  const preview = (qualityText, partsText, fd) => {
    const robot = robots.find(r => r.serial === fd.get('robot')), job = jobs().find(j => j.id === fd.get('order'));
    const read = readResults(qualityText, { partsText, hours: robot?.hours || [], robot: robot ? nameOf(robot) : '' }), key = fileKey(qualityText);
    const out = inspectionsFrom(read, { jobs: jobs(), order: job?.id, batch: String(fd.get('batch') || ''), at: nowS(), key });
    if (!out.records.length) throw new Error(`Nothing to keep. ${out.problems[0] || ''}`);
    const left = missingFrom(out.records, of('inspection')), have = out.records.length - left.length, sum = list => list.reduce((n, x) => n + x.good + x.scrap + x.rework, 0);
    // The same file read with another order or batch chosen is a different record, and would count the parts again.
    const before = of('inspection').find(i => i.key === key && !out.records.some(x => x.id === i.id)), total = sum(left), nameFor = id => jobs().find(j => j.id === id).name;
    const linked = [...new Map(out.records.filter(x => x.matched != null).map(x => [x.order, x])).values()];
    $('qlPreview').innerHTML = `<h2>What will be kept</h2>${before ? `<p class="msg bad">This file was already read in on ${esc(day(before.at))}. Keeping it again counts its parts twice.</p>` : ''}
${have ? `<p class="msg">${left.length ? `${num(have)} of these ${pl(have, 'is', 'are')} already kept. Keeping saves only the rest.` : 'This file is already kept. There is nothing new to save.'}</p>` : ''}
<table class="stack-sm"><thead><tr><th scope="col">Order</th><th scope="col">Material batch</th><th scope="col">Good</th><th scope="col">Scrap</th><th scope="col">To rework</th><th scope="col">Reasons</th></tr></thead><tbody>${out.records.map(x =>
      `<tr><td>${esc(nameFor(x.order))}</td><td>${x.batch ? esc(x.batch) : '<span class="muted">Not recorded</span>'}</td><td class="n">${num(x.good)}</td><td class="n">${num(x.scrap)}</td><td class="n">${num(x.rework)}</td><td>${esc(reasonText(x.reasons))}</td></tr>`).join('')}</tbody></table>
${partsText ? `<p class="small">${num(read.matched)} of ${num(read.rows.length)} parts matched to the robot's readings.</p>${linked.map(x => `<p class="small">${esc(nameFor(x.order))}: ${x.links ? `${esc(x.links.join(' '))} A likely cause to look at, not proof.` : `no link is given, because ${esc(x.noLink)}.`}</p>`).join('')}` : ''}
${out.problems.length ? `<details class="ql-more" open><summary>${num(out.problems.length)} ${pl(out.problems.length, 'thing needs', 'things need')} a look</summary><ul class="small">${out.problems.slice(-20).map(p => `<li>${esc(p)}</li>`).join('')}${out.problems.length > 20 ? `<li>And ${num(out.problems.length - 20)} before these.</li>` : ''}</ul></details>` : ''}
${left.length ? `<p class="fderr" role="alert" id="qlKeepErr"></p><div class="ql-row"><button type="button" id="qlKeep">${have ? `Keep the rest, ${num(total)} results` : `Keep ${num(total)} results`}</button></div>` : ''}`;
    if (!left.length) return;
    // One solid button in view: the keeping is the next step now.
    $('qlRead').querySelector('button[type="submit"]').className = 'secondary';
    $('qlKeep').focus();
    $('qlKeep').onclick = e => busy(e.target, async () => {
      try { await keepMissing('inspection', out.records, x => `Read in ${num(x.good + x.scrap + x.rework)} inspection results`, x => `job:${x.order}`); }
      catch (x) { $('qlKeepErr').textContent = x.message; return; }
      location.hash = out.records.length === 1 ? orderHref(out.records[0].order) : '#/quality';
      say(`Kept ${num(total)} results.`);
    });
  };
  onSubmit($('qlRead'), async fd => {
    const q = fd.get('quality'), p = fd.get('parts'); $('qlPreview').innerHTML = '';
    if (!q?.size) throw new Error('Choose the file of inspection results first.');
    for (const f of [q, p]) if (f?.size > BIG) throw new Error(`${f.name} is over 5 MB. Split it and read the parts in one at a time.`);
    preview(await q.text(), p?.size ? await p.text() : null, fd);
  });
  // A change to anything makes the preview out of date. The robot follows the order chosen.
  if ($('qlRead')) $('qlRead').onchange = e => {
    $('qlPreview').innerHTML = ''; $('qlRead').querySelector('button[type="submit"]').className = '';
    const f = e.currentTarget, robot = e.target.name === 'order' && jobs().find(j => j.id === e.target.value)?.robot;
    if (f.robot && robots.some(r => r.serial === robot)) f.robot.value = robot;
  };
  if ($('qlDemo')) $('qlDemo').onclick = e => busy(e.target, async () => {
    const f = $('qlRead'), running = jobRows().find(x => x.p.started && x.p.status !== 'done');
    if (running) { f.order.value = running.job.id; if (f.robot && running.job.robot) f.robot.value = running.job.robot; }
    preview(d.qualityCsv, d.partsCsv, new FormData(f));
  });
}

// ---- Measured sizes ------------------------------------------------------------------------------------------------------------
const SIZE = { out: ['act', 'act', 'Outside'], heading: ['watch', 'watch', 'Heading out'], steady: ['ok', 'ok', 'Steady'], few: ['none', 'off', 'Too few to say'], none: ['none', 'off', 'Not measured'] };
const limitsText = p => p.low != null && p.high != null ? `${sizeText(p.low)} to ${sizeText(p.high, p.unit)}` : p.high != null ? `Up to ${sizeText(p.high, p.unit)}` : `At least ${sizeText(p.low, p.unit)}`;
// Parts finished for the part's own orders since the last measurement, so "every 25 parts" can be seen to be due.
const since = (plan, last) => last && madeSince(plan.part, last.at, { jobs: jobs(), hoursOf: s => state.robots.find(r => r.serial === s)?.hours, partsPerCycle: state.site.partsPerCycle || 1, cfg: state.site, now: dataEnd() });
function sizesView(pick) {
  const plans = of('inspection-plan'), measures = of('measure');
  const list = plans.map(p => { const s = seriesOf(measures, p.id), d = drift(s.map(r => r.value), p); return { p, s, d, since: since(p, s.at(-1)), part: partName(p.part) }; })
    .sort((a, b) => ['out', 'heading', 'few', 'none', 'steady'].indexOf(a.d.state) - ['out', 'heading', 'few', 'none', 'steady'].indexOf(b.d.state));
  const on = list.find(x => x.p.id === pick) || list[0], warn = list.filter(x => x.d.state === 'out' || x.d.state === 'heading');
  const lead = !list.length ? 'An inspection plan says what to measure, how often and between which limits. Halberd then watches the trend.'
    : warn.length ? `${warn[0].p.name} on ${warn[0].part}: ${driftText(warn[0].d, warn[0].p).replace(/^./, c => c.toLowerCase())}` : 'No measured size is heading outside its limits.';
  const parts = [...new Set(jobs().map(j => j.part || j.name))];
  frame({ view: 'sizes', lead, body: `${list.length ? `<h2>Inspection plan</h2><table class="stack-sm"><thead><tr><th scope="col">Check</th><th scope="col">How often</th><th scope="col">Limits</th><th scope="col">Last measured</th><th scope="col">Trend</th></tr></thead><tbody>${list.map(x =>
    `<tr${x === on ? ' class="ql-on"' : ''}><td><a class="rowlink" href="#/quality/sizes/${enc(x.p.id)}"${x === on ? ' aria-current="true"' : ''}><b>${esc(x.p.name)}</b></a><span class="small muted ql-sub">${esc(x.part)}</span></td><td>Every ${num(x.p.every)} parts${x.since > x.p.every ? `<span class="small ql-sub">Due: ${num(x.since)} made since</span>` : x.since === null ? '<span class="small muted ql-sub">Made since: can\'t be counted</span>' : ''}</td><td>${esc(limitsText(x.p))}</td>
<td>${x.s.length ? `${esc(sizeText(x.s.at(-1).value, x.p.unit))}<span class="small muted ql-sub">${esc(day(x.s.at(-1).at))}</span>` : '<span class="muted">Not yet</span>'}</td><td>${status(...SIZE[x.d.state])}</td></tr>`).join('')}</tbody></table>` : ''}
${on ? `<h2>${esc(on.p.name)}, ${esc(on.part)}</h2><p>${esc(driftText(on.d, on.p))}</p><div id="qlChart"></div>
<p class="small muted">The rule: a straight line through the last 10 measurements. You are warned when it reaches a limit within ${num(on.p.ahead || AHEAD)} parts and moves more than the measurements scatter. It takes them to be ${num(on.p.every)} parts apart, as the plan says.</p>
<form id="qlMeasure" class="ql-inline"><label>New measurement${on.p.unit ? ` (${esc(on.p.unit)})` : ''}<input name="value" type="number" step="any" inputmode="decimal"></label><button type="submit" class="secondary">Keep it</button>${errLine}</form>
<details class="ql-more"><summary>Read measurements from a file</summary><form id="qlSizes"><label>CSV with a column <code>value</code>, and optionally <code>at</code><input name="file" type="file" accept=".csv,text/csv"></label>${errLine}<div><button type="submit" class="secondary">Read the file</button></div></form></details>
<details class="ql-more" id="qlTableBox"><summary>Show as a table</summary><div id="qlTable"></div></details>
<p><button type="button" class="quiet" id="qlDropPlan">Remove this check from the plan</button></p>` : ''}
<details class="ql-more"${list.length ? '' : ' open'}><summary>Add a check to the plan</summary>${parts.length ? `<form id="qlPlan"><div class="ql-two"><label>What to measure<input name="name" maxlength="60" autocomplete="off" placeholder="Bore diameter"></label><label>Part<select name="part">${parts.map(p => `<option value="${esc(p)}">${esc(partName(p))}</option>`).join('')}</select></label></div>
<div class="ql-three"><label>Lower limit<input name="low" type="number" step="any"></label><label>Aim<input name="aim" type="number" step="any"></label><label>Upper limit<input name="high" type="number" step="any"></label></div>
<div class="ql-three"><label>Unit<input name="unit" maxlength="8" autocomplete="off" placeholder="mm"></label><label>Measure every (parts)<input name="every" type="number" min="1" value="25"></label><label>Warn this many parts ahead<input name="ahead" type="number" min="1" value="${AHEAD}"></label></div>${errLine}<div><button type="submit"${list.length ? ' class="secondary"' : ''}>Add to the plan</button></div></form>` : '<p>A check belongs to a part on an order. <a href="#/jobs">Add an order first</a>.</p>'}</details>` });
  onSubmit($('qlPlan'), async fd => {
    const n = k => fd.get(k) === '' ? null : Number(fd.get(k)), name = String(fd.get('name')).trim(), low = n('low'), high = n('high');
    if (!name) throw new Error('Say what is measured.');
    if (low == null && high == null) throw new Error('Give at least one limit.');
    if (low != null && high != null && low >= high) throw new Error('The lower limit has to be under the upper one.');
    const id = newId();
    await saveRecord(state.data, 'inspection-plan', { id, name, part: fd.get('part'), every: Math.max(1, Math.round(n('every') || 25)), ahead: Math.max(1, Math.round(n('ahead') || AHEAD)), aim: n('aim'), low, high, unit: String(fd.get('unit')).trim() }, { note: `Added ${name} to the inspection plan`, by: myName() });
    location.hash = `#/quality/sizes/${enc(id)}`; say('Added to the plan.');
  });
  if (!on) return;
  const chart = () => { const box = $('qlChart'); if (!box) return; const c = sizeChart(on.s, on.p, { width: box.clientWidth || 640, timezone: tz() });
    box.innerHTML = c.svg || '<p class="muted">Not measured yet.</p>'; $('qlTable').innerHTML = c.table || '<p class="muted">Nothing to list.</p>'; };
  chart();
  const order = jobs().find(j => (j.part || j.name) === on.p.part)?.id || null, noteFor = n => `Measured ${on.p.name} on ${on.part}, ${n}`;
  onSubmit($('qlMeasure'), async fd => {
    const v = fd.get('value'); if (v === '' || !Number.isFinite(+v)) throw new Error('Type the measured value.');
    await saved('measure', { id: newId(), plan: on.p.id, order, readings: [{ at: nowS(), value: +v }] }, noteFor(sizeText(+v, on.p.unit)), null, '#qlMeasure input');
  });
  onSubmit($('qlSizes'), async fd => {
    const f = fd.get('file'); if (!f?.size) throw new Error('Choose the file first.');
    if (f.size > BIG) throw new Error('That file is over 5 MB.');
    const text = await f.text(), r = readSizes(text, { at: nowS() }), readings = r.readings.slice(-MOST);
    if (!readings.length) throw new Error(`No measurement could be read. ${r.problems[0] || ''}`);
    const added = await keepMissing('measure', measureRecords(readings, { plan: on.p.id, order, key: fileKey(text) }), (x, k) => k ? null : noteFor(`${num(readings.length)} values`));
    if (!added) throw new Error('That file is already kept, so nothing was added. A column at, with date and time, tells two files with the same values apart.');
    again('h1', `Kept ${num(readings.length)} ${pl(readings.length, 'measurement', 'measurements')}.`);
    const left = [r.readings.length > MOST && `Only the newest ${num(MOST)} of ${num(r.readings.length)} were kept.`, r.problems.length && `${num(r.problems.length)} ${pl(r.problems.length, 'row was', 'rows were')} left out. ${r.problems[0]}`].filter(Boolean);
    if (left.length) say(left.join(' '), true);
  });
  $('qlDropPlan').onclick = async () => {
    if (!await ask(`Remove ${on.p.name} from the plan? Its measurements go with it, and it can't be undone.`, 'Remove the check')) return;
    await removeRecord(state.data, 'inspection-plan', on.p.id, { note: `Removed ${on.p.name} from the inspection plan` });
    for (const m of measures.filter(m => m.plan === on.p.id)) await removeRecord(state.data, 'measure', m.id);
    location.hash = '#/quality/sizes'; if (location.hash === '#/quality/sizes') again('h1', 'Removed.');
  };
}

// ---- Certificates ----------------------------------------------------------------------------------------------------------------
function certsView() {
  const list = of('certificate').map(c => ({ c, ...certState(c, today()) })).sort((a, b) => a.days - b.days), due = list.filter(x => x.state !== 'ok');
  const lead = !list.length ? 'Keep the certificates your customers ask about here, and be told a month before one runs out.'
    : due.length ? `${words(due.length, true)} ${pl(due.length, 'certificate needs', 'certificates need')} renewing. The first is ${due[0].c.name}.` : `Nothing runs out within a month. The next is ${list[0].c.name}, on ${isoDate(list[0].c.until)}.`;
  const state_ = x => x.state === 'expired' ? status('act', 'act', 'Ran out') : x.state === 'soon' ? status('watch', 'watch', x.days ? `${x.days} ${pl(x.days, 'day', 'days')} left` : 'Runs out today') : status('ok', 'ok', 'In date');
  frame({ view: 'certificates', lead, body: `${list.length ? `<table class="stack-sm"><thead><tr><th scope="col">Certificate</th><th scope="col">What or who it covers</th><th scope="col">Runs out</th><th scope="col">State</th><th scope="col"><span class="vh">Actions</span></th></tr></thead><tbody>${list.map(x =>
    `<tr><td><b>${esc(x.c.name)}</b></td><td>${esc(x.c.covers)}</td><td>${esc(isoDate(x.c.until))}</td><td>${state_(x)}</td><td class="ql-acts"><button type="button" class="quiet" data-renew="${esc(x.c.id)}" aria-label="Change ${esc(x.c.name)}">Change</button><button type="button" class="quiet" data-drop="${esc(x.c.id)}" aria-label="Remove ${esc(x.c.name)}">Remove</button></td></tr>`).join('')}</tbody></table>` : ''}
<details class="ql-more" id="qlCertBox"${list.length ? '' : ' open'}><summary>Add a certificate</summary><form id="qlCert"><input type="hidden" name="id"><div class="ql-three"><label>Name<input name="name" maxlength="80" autocomplete="off"></label><label>What or who it covers<input name="covers" maxlength="80" autocomplete="off"></label><label>Runs out on<input name="until" type="date"></label></div>${errLine}<div><button type="submit"${list.length ? ' class="secondary"' : ''}>Save the certificate</button></div></form></details>
<p class="small muted">Halberd keeps the name and the date and reminds you. It holds no files, and it does not certify anything.</p>` });
  onSubmit($('qlCert'), async fd => {
    const was = of('certificate').find(x => x.id === fd.get('id'));
    const c = certificateFrom({ name: fd.get('name'), covers: fd.get('covers'), until: fd.get('until') }, was || { id: newId() });
    await saved('certificate', c, `Saved the certificate ${c.name}, runs out ${isoDate(c.until)}`, null, 'h1');
  });
  for (const b of document.querySelectorAll('[data-renew]')) b.onclick = () => { const c = of('certificate').find(x => x.id === b.dataset.renew), f = $('qlCert');
    $('qlCertBox').open = true; $('qlCertBox').querySelector('summary').textContent = `Change ${c.name}`;
    for (const k of ['name', 'covers', 'until']) f.elements[k].value = c[k] || ''; f.elements.id.value = c.id; f.elements.until.focus(); };
  for (const b of document.querySelectorAll('[data-drop]')) b.onclick = async () => { const c = of('certificate').find(x => x.id === b.dataset.drop);
    if (!await ask(`Remove ${c.name}? You will no longer be warned about it, and it can't be undone.`, 'Remove the certificate')) return;
    busy(b, async () => { await removeRecord(state.data, 'certificate', c.id, { note: `Removed the certificate ${c.name}` }); again('h1', 'Removed.'); });
  };
}

// ---- Batch trace ---------------------------------------------------------------------------------------------------------------------
let asked = '';
function traceView() {
  const t = traceBatches({ inspections: of('inspection'), jobs: jobs(), holds: of('hold') }), loose = t.untraced.reduce((n, o) => n + o.checked, 0);
  const lead = !t.batches.length ? 'Record the material batch with your checks, and this shows which orders and customers it reached.'
    : `Which orders and customers each batch of material reached, from the checks that recorded it.`;
  const missing = '<span class="muted">Not recorded</span>';
  const batch = b => { const holds = of('hold').filter(h => h.about === `batch:${b.name}`).sort((x, y) => y.open - x.open);
    return `<section class="ql-batch" data-batch="${esc(b.name.toLowerCase())}"><h3>${esc(b.name)}</h3>${holds.some(h => h.open) ? holdsHtml(holds.filter(h => h.open)) : ''}
${b.orders.length ? `<table class="stack-sm"><thead><tr><th scope="col">Order</th><th scope="col">Customer or order number</th><th scope="col">Parts checked</th><th scope="col">Failed</th></tr></thead><tbody>${b.orders.map(o =>
      `<tr><td>${o.name ? `<a class="rowlink" href="${orderHref(o.id)}"><b>${esc(o.name)}</b></a>` : missing}</td><td>${o.customer ? esc(o.customer) : missing}</td><td class="n">${num(o.checked)}</td><td class="n">${num(o.scrap + o.rework)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No check records this batch, so no order can be traced to it.</p>'}
${holds.some(h => h.open) ? '' : holdForm(`batch:${b.name}`)}${holdsHtml(holds.filter(h => !h.open))}</section>`; };
  frame({ view: 'trace', lead, body: `${t.batches.length ? `<label class="search ql-find">Find a batch<input type="search" id="qlQ" value="${esc(asked)}" autocomplete="off"></label>${t.batches.map(batch).join('')}<p class="muted" id="qlNone" hidden>No batch by that name was recorded.</p>` : ''}
${loose ? `<h2>Where the trace stops</h2><p>${num(loose)} checked ${pl(loose, 'part has', 'parts have')} no material batch recorded, on ${esc(t.untraced.map(o => o.name || 'an order no longer listed').join(', '))}. ${pl(loose, 'It', 'They')} could be from any batch.</p>` : ''}
<p class="small muted">Only links that were recorded are shown. A check reaches an order; it does not show the order was delivered.</p>` });
  const find = () => { asked = $('qlQ').value; let n = 0; for (const s of document.querySelectorAll('.ql-batch')) { s.hidden = !s.dataset.batch.includes(asked.trim().toLowerCase()); n += !s.hidden; } $('qlNone').hidden = !!n; };
  if ($('qlQ')) { $('qlQ').oninput = find; find(); }
  wireHolds();
}

export async function modulePage(arg, sub) {
  const data = state.data, at = location.hash;
  const seed = data.demo && !data.records?.inspection ? demoRecords({ factory: data.factory, jobs: jobs(), hours: data.hours, partsCsv: data.partsCsv, qualityCsv: data.qualityCsv, end: dataEnd() }) : {};
  await loadRecords(data, KINDS, seed);
  if (location.hash !== at || state.data !== data) return;   // the person has moved on
  draw = arg === 'order' && sub ? () => orderView(decodeURIComponent(sub)) : arg === 'read' ? readView : arg === 'sizes' ? () => sizesView(sub && decodeURIComponent(sub))
    : arg === 'certificates' ? certsView : arg === 'trace' ? traceView : ordersView;
  draw();
}
