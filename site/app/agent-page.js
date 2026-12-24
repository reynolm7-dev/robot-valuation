// George's page (#/agent): where the app opens. Three columns (stacked on a phone):
//   Left: New conversation, the shift brief, links to Routines, Floor notes and Reports, and the open threads.
//   Middle: the prompt at the top (Ask, or Plan a job), then the thread. In the shift brief George writes first: what
//   changed this week, then each job waiting for a decision as a card with its next step and Dismiss (the same as on Tasks).
//   Right: Factory notes (goals, known problems and decisions people write, plus what Settings says), service coming
//   up, routines and the latest reports.
// #/agent/new is a new conversation: one prompt and three ways to start. Asking there starts a thread of its own.
// The answers, and the questions offered next, come from the same desk as George in the corner of the menu
// (george-kit.js): built-in rules on this site's own data, no AI service. George only suggests: approving a job makes a
// task for a person and nothing is sent to a machine.
// With ?agent=off George is treated as unavailable: questions pause and no jobs are suggested.
import { theDesk, answerHtml, threads, saveThreads, addTurn, turnOf, FACE } from './george-kit.js';
import { workView, dismiss, named } from './engine/work.js';
import { jobSuggestions, markWaiting, itemOf, stepHtml } from './work-page.js';
import { siteInbox, whatHtml, pressStep } from './command.js';
import { findItem } from './engine/inbox.js';
import { nextStep } from './engine/nextstep.js';
import { findingHref } from './engine/steps.js';
import { noteSummary } from './engine/brief.js';
import { KINDS, compareGoals, dueForReview } from './engine/factnotes.js';
import { METRIC_DEFS, fmtMetric } from './engine/metrics.js';

import { agentOff } from './agent-flag.js';
import { mark } from './marks.js';
export { agentOff };

const ALONG = 30 * 60e3;                     // in the shift brief, "and Cell 2?" follows a question asked in the last half hour
const JOBS_SHOWN = 3;

const greeting = (h = new Date().getHours()) => h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
const n0 = v => Math.round(v).toLocaleString('en-IE');
const signed = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n0(Math.abs(v))}`;
const nowS = () => Math.floor(Date.now() / 1000);
const shapeOf = kind => kind === 'opportunity' ? 'ok' : kind === 'watch' || kind === 'order' ? 'watch' : 'act';
const TAG = { priority: 'Production', maintenance: 'Maintenance', order: 'Order', opportunity: 'Opportunity', watch: 'Watch' };
const shape = (k, label) => `${mark(k)}<span class="vh">${label}: </span>`;
const AV = `<span class="ax-av" aria-hidden="true">${FACE}</span>`;
const ICON = {
  brief: '<path d="M4 5h16v11H9l-5 4z"/>',
  routines: '<path d="M4 9a7 7 0 0 1 12.5-3.5L19 8"/><path d="M19 3.5V8h-4.5"/><path d="M20 15a7 7 0 0 1-12.5 3.5L5 16"/><path d="M5 20.5V16h4.5"/>',
  notes: '<path d="M5 4h11l3 3v13H5z"/><path d="M9 9h6M9 13h6M9 17h3"/>',
  library: '<path d="M4 4h5v16H4zM10 4h5v16h-5zM16 5l4 1-3 14-4-1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>'
};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

function jobsFor(H, kit) {
  const v = workView({ items: H.state.data.settings?.work || [], suggestions: jobSuggestions(kit, H.state.data.settings?.facts || []) });
  return { jobs: v.approval, open: v.open.length, known: v.known };
}

// ---- Left column -------------------------------------------------------------------------------------------------
function sideHtml(H, ex, all, threadId) {
  const esc = H.esc, cur = id => id === threadId ? ' aria-current="page"' : '';
  const invs = Object.entries(all).filter(([id]) => id !== 'main').sort((a, b) => b[1].at - a[1].at).slice(0, 6);
  const ago = at => { const d = Math.round((Date.now() - at) / 86400000); return d < 1 ? new Date(at).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' }) : d < 7 ? new Date(at).toLocaleDateString('en-IE', { weekday: 'short' }) : new Date(at).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }); };
  return `<nav class="ax-side" aria-label="Conversations with George">
<a class="ax-new" href="#/agent/new"${cur('new')}>${ico('plus')}New conversation</a>
<ul class="ax-nav">
<li><a href="#/agent"${cur('main')}>${ico('brief')}Shift brief</a></li>
<li><a href="#/rules">${ico('routines')}Routines${ex.ruleCount ? `<em>${ex.ruleCount}</em>` : ''}</a></li>
<li><a href="#/notes">${ico('notes')}Floor notes</a></li>
<li><a href="#/reports">${ico('library')}Reports${ex.reportCount ? `<em>${ex.reportCount}</em>` : ''}</a></li>
</ul>
<h2 class="ax-h4" id="axThreads">Open threads</h2>
${invs.length ? `<ul class="ax-threads" aria-labelledby="axThreads">${invs.map(([id, t]) => `<li><a href="#/investigation/${encodeURIComponent(id)}"${cur(id)}><span>${esc(t.title)}</span><small>${esc(ago(t.at))}</small></a></li>`).join('')}</ul>`
    : '<p class="ax-none">None yet. Start a new conversation, or keep a question from the shift brief as a thread of its own.</p>'}
</nav>`;
}

// ---- Right column ------------------------------------------------------------------------------------------------
function knowHtml(H, kit, ex, { sources = false } = {}) {
  const esc = H.esc;
  const svc = (kit.rows || []).filter(r => r.service && (r.service.overdue || r.service.days != null))
    .sort((a, b) => (a.service.overdue ? -1 : a.service.days) - (b.service.overdue ? -1 : b.service.days)).slice(0, 3);
  const see = sources ? `<section class="ax-box"><h2>What George can see</h2><ul class="ax-sees">${ex.sources.map(([t, s, k]) => `<li>${shape(k, k === 'ok' ? 'Coming in' : 'Not yet')}<span>${esc(t)}</span><small>${esc(s)}</small></li>`).join('')}</ul>
<p class="ax-can">George reads this data only, and cannot move robots or change their settings.</p></section>` : '';
  const facts = notesHtml(H, kit, ex);
  const coming = svc.length ? `<section class="ax-box"><h2>Coming up</h2><ul class="ax-rows">${svc.map(r => `<li><span><a href="${esc(r.href || '#/maintenance')}">${esc(r.name)}</a> service</span><small class="${r.service.overdue ? 'late' : ''}">${r.service.overdue ? 'Overdue' : r.service.says ? `About ${r.service.days} day${r.service.days === 1 ? '' : 's'}` : `About ${r.service.days} working day${r.service.days === 1 ? '' : 's'}`}</small></li>`).join('')}</ul></section>` : '';
  if (sources) return `<aside class="ax-know" aria-label="What George uses">${see}${facts}${coming}</aside>`;
  const rules = `<section class="ax-box"><h2>Routines <a href="#/rules">${ex.ruleCount ? 'All routines' : 'New routine'}</a></h2>${ex.rules.length ? `<ul class="ax-rows">${ex.rules.map(r => `<li><span>${esc(r.name)}<small>${esc(r.about)}</small></span><b class="ax-on${r.on ? ' on' : ''}">${r.on ? 'On' : 'Off'}</b></li>`).join('')}</ul>`
    : '<p class="ax-none">No routines yet. Plan a job above, or start from one on the Routines page.</p>'}</section>`;
  const lib = ex.reports.length ? `<section class="ax-box"><h2>Reports <a href="#/reports">All reports</a></h2><ul class="ax-rows">${ex.reports.map(r => `<li><a href="${r.href}">${esc(r.title)}</a><small>${esc(r.when)}</small></li>`).join('')}</ul></section>` : '';
  return `<aside class="ax-know" aria-label="What George knows">${facts}${coming}${rules}${lib}</aside>`;
}


// ---- Factory notes --------------------------------------------------------------------------------------------------
// Goals, known problems and decisions, written by people on the site and saved with it (engine/factnotes.js), then
// what Settings says. One form adds or edits a note; it opens in place of the Add button.
const GOAL_METRICS = ['oee', 'availability', 'utilisation', 'volume', 'throughput', 'downtime', 'cycleTime', 'failures', 'costPerUnit'];
let factForm = null;                         // null, { id: null } to add, or { id } to edit
const pct = m => METRIC_DEFS[m]?.unit === '%';
const goalName = m => (METRIC_DEFS[m]?.name || m).replace(' (shown as Uptime)', ' (uptime)');
const dayMonth = sec => new Date(sec * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });
const dateLong = d => new Date(`${d}T12:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' });
function subjectsOf(H, kit) {
  const out = [['site', 'The whole site']];
  for (const L of H.state.data.settings?.lines || []) if (L.id) out.push([`line:${L.id}`, L.id]);
  for (const r of kit.rows || []) if (r.id) out.push([`robot:${r.id}`, r.name || r.id]);
  return out;
}
const subjectName = (subs, v) => subs.find(x => x[0] === v)?.[1] || (v === 'site' ? 'The whole site' : v.replace(/^\w+:/, ''));
function noteItem(H, n, subs) {
  const esc = H.esc, about = n.subject === 'site' ? '' : `${esc(subjectName(subs, n.subject))}. `;
  const stop = t => /[.!?]$/.test(t) ? t : `${t}.`;
  const extra = n.kind === 'goal' ? `<span class="ax-fx">Target: ${esc(goalName(n.metric))} ${esc(fmtMetric(n.metric, n.target).replace(/\.0(%| )/, '$1'))} a ${n.per}.</span>`
    : n.kind === 'decision' ? `<span class="ax-fx">Why: ${esc(stop(n.why))}</span>${n.until ? `<span class="ax-fx">${n.until < new Date().toISOString().slice(0, 10) ? 'Was due to be looked at again on' : 'Look again on'} ${esc(dateLong(n.until))}.</span>` : ''}` : '';
  const closed = n.kind === 'problem' && n.status === 'closed';
  const acts = [`<button type="button" class="linkbtn" data-fedit="${esc(n.id)}">Edit</button>`,
    n.kind === 'problem' ? `<button type="button" class="linkbtn" data-f${closed ? 'reopen' : 'close'}="${esc(n.id)}">${closed ? 'Reopen' : 'Close'}</button>` : '',
    `<button type="button" class="linkbtn" data-fdel="${esc(n.id)}">Delete</button>`].join('');
  return `<li><p>${esc(n.text)}</p>${extra}<small>${n.source === 'demo' ? '<span class="simtag">Example note</span> ' : ''}${about}${esc(n.by || 'Someone')}, ${esc(dayMonth(n.at))}${closed ? `. Closed by ${esc(n.closedBy || 'someone')}, ${esc(dayMonth(n.closedAt))}` : ''}</small><span class="ax-facts-acts">${acts}</span></li>`;
}
function formHtml(H, kit, n) {
  const esc = H.esc, subs = subjectsOf(H, kit), kind = n?.kind || 'problem', o = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`;
  const target = n?.kind === 'goal' ? (pct(n.metric) ? +(n.target * 100).toFixed(2) : n.target) : '';
  return `<form class="ax-fform" id="axFform" novalidate>
<fieldset class="ax-fkinds"><legend>Kind of note</legend>${Object.entries(KINDS).map(([k, K]) => `<label><input type="radio" name="kind" value="${k}"${k === kind ? ' checked' : ''}> ${esc(K.label)}</label>`).join('')}</fieldset>
<label>Note<textarea name="text" rows="2" maxlength="300" required>${esc(n?.text || '')}</textarea></label>
<label>About<select name="subject">${subs.map(([v, t]) => o(v, t, n?.subject || 'site')).join('')}</select></label>
<div class="ax-fpart" data-for="goal"${kind === 'goal' ? '' : ' hidden'}>
<label>Figure<select name="metric">${GOAL_METRICS.map(m => o(m, goalName(m), n?.metric || 'oee')).join('')}</select></label>
<div class="ax-frow"><label><span>Target <span class="ax-unit" id="axUnit">${pct(n?.metric || 'oee') ? 'in %' : ''}</span></span><input name="target" type="number" step="any" inputmode="decimal" value="${esc(target)}"></label>
<label>Per<select name="per">${o('day', 'Day', n?.per || 'week')}${o('week', 'Week', n?.per || 'week')}</select></label></div></div>
<div class="ax-fpart" data-for="decision"${kind === 'decision' ? '' : ' hidden'}>
<label>Why it was decided<textarea name="why" rows="2" maxlength="300">${esc(n?.why || '')}</textarea></label>
<label><span>Look again on <span class="ax-unit">optional</span></span><input name="until" type="date" value="${esc(n?.until || '')}"></label></div>
<p class="ax-ferr" id="axFerr" role="alert" hidden></p>
<div class="ax-fbtns"><button type="submit" class="btn small">${n ? 'Save changes' : 'Save note'}</button><button type="button" class="secondary small" id="axFcancel">Cancel</button></div>
</form>`;
}
// The site's goals against the last 7 days, each with the name of the robot or line it is about.
function goalsNow(H, kit) {
  if (!H.facts || !kit.goalActual) return [];
  const subs = subjectsOf(H, kit);
  return compareGoals(H.facts.list(), kit.goalActual).map(c => ({ ...c, about: c.goal.subject === 'site' ? '' : subjectName(subs, c.goal.subject) }));
}
function notesHtml(H, kit, ex) {
  const esc = H.esc, F = H.facts, list = F ? F.list() : [], subs = subjectsOf(H, kit);
  // Decisions whose review date has passed come first, under To review, and leave the Decisions group.
  const due = dueForReview(list, nowS());
  const review = due.length ? `<h3 class="ax-fh">To review</h3><ul class="ax-flist ax-due">${due.map(n => noteItem(H, n, subs)).join('')}</ul>` : '';
  const groups = review + Object.entries(KINDS).map(([k, K]) => {
    const mine = list.filter(n => n.kind === k && !due.includes(n)), open = mine.filter(n => !(k === 'problem' && n.status === 'closed')), shut = mine.filter(n => !open.includes(n));
    if (!mine.length) return '';
    return `<h3 class="ax-fh">${esc(K.plural)}</h3>${open.length ? `<ul class="ax-flist">${open.map(n => noteItem(H, n, subs)).join('')}</ul>` : ''}${shut.length ? `<details class="ax-closed"><summary>${shut.length} closed</summary><ul class="ax-flist">${shut.map(n => noteItem(H, n, subs)).join('')}</ul></details>` : ''}`;
  }).join('');
  const editing = factForm && (factForm.id ? list.find(n => n.id === factForm.id) : true);
  const form = !F ? '' : editing ? formHtml(H, kit, factForm.id ? editing : null) : `<p class="ax-fadd"><button type="button" class="secondary small" id="axFadd">Add a note</button></p>`;
  const empty = !list.length && !editing ? '<p class="ax-none">Write down what this site is aiming for, problems people already know about, and why things were decided. George uses them in answers.</p>' : '';
  const settings = ex.facts.length ? `<h3 class="ax-fh">From Settings <a href="#/settings">Edit</a></h3><dl class="ax-facts">${ex.facts.map(([l, v, src]) => `<div><dt>${esc(l)}</dt><dd>${esc(v)}<small>${esc(src)}</small></dd></div>`).join('')}</dl>`
    : '<p class="ax-none">Add shifts, the service interval and what a part is worth in <a href="#/settings">Settings</a> as well.</p>';
  return `<section class="ax-box ax-notes" id="axNotes"><h2>Factory notes</h2>${empty}${groups}${form}${settings}</section>`;
}
function bindFacts(H, kit, redraw) {
  const F = H.facts; if (!F) return;
  const box = document.getElementById('axNotes'); if (!box) return;
  const again = (focusSel) => { redraw(); document.querySelector(focusSel)?.focus?.(); };
  const add = document.getElementById('axFadd');
  if (add) add.onclick = () => { factForm = { id: null }; again('#axFform textarea[name=text]'); };
  box.querySelectorAll('[data-fedit]').forEach(b => b.onclick = () => { factForm = { id: b.dataset.fedit }; again('#axFform textarea[name=text]'); });
  box.querySelectorAll('[data-fclose]').forEach(b => b.onclick = () => H.busy(b, async () => { await F.close(b.dataset.fclose); H.say('Closed. It stays under Known problems as closed.'); again('#axFadd'); }));
  box.querySelectorAll('[data-freopen]').forEach(b => b.onclick = () => H.busy(b, async () => { await F.reopen(b.dataset.freopen); H.say('Reopened.'); again('#axFadd'); }));
  box.querySelectorAll('[data-fdel]').forEach(b => b.onclick = async () => {
    if (H.confirm && !await H.confirm('Delete this note? It goes for everyone on the site.', 'Delete note')) return;
    await F.remove(b.dataset.fdel); if (factForm?.id === b.dataset.fdel) factForm = null; H.say('Note deleted.'); again('#axFadd');
  });
  const f = document.getElementById('axFform'); if (!f) return;
  const show = () => { const k = f.kind.value; f.querySelectorAll('.ax-fpart').forEach(x => { x.hidden = x.dataset.for !== k; }); };
  f.querySelectorAll('input[name=kind]').forEach(r => r.onchange = show);
  f.metric.onchange = () => { document.getElementById('axUnit').textContent = pct(f.metric.value) ? 'in %' : ''; };
  document.getElementById('axFcancel').onclick = () => { const was = factForm?.id; factForm = null; again(was ? `[data-fedit="${was}"]` : '#axFadd'); };
  f.onsubmit = e => { e.preventDefault();
    const kind = f.kind.value, err = document.getElementById('axFerr');
    const raw = f.target.value.trim(), t = raw === '' ? '' : Number(raw);
    const input = { kind, text: f.text.value, subject: f.subject.value, metric: f.metric.value, target: t === '' ? '' : pct(f.metric.value) ? t / 100 : t, per: f.per.value, why: f.why.value, until: f.until.value };
    H.busy(e.submitter, async () => {
      try { const id = factForm?.id; if (id) await F.edit(id, input); else await F.save(input);
        factForm = null; H.say(id ? 'Note saved.' : `${KINDS[kind].label} added. George will use it in answers.`); again('#axFadd'); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
    });
  };
}

// ---- The prompt ---------------------------------------------------------------------------------------------------
// The questions the page offers, as buttons that say exactly what they ask. asks: the list the buttons point into.
let asks = [];
const askAttr = x => `data-ask="${asks.push(x) - 1}"`;
const offer = H => list => `<ul class="gnext">${list.map(x => `<li><button type="button" class="gq" ${askAttr(x)}>${H.esc(x.q)}</button></li>`).join('')}</ul>`;
function promptHtml(H, D, { big = false, inv = false } = {}) {
  const ph = inv ? 'Ask a follow-up in this thread' : 'Ask about a robot, an order or a cost';
  return `<form class="ax-prompt${big ? ' ax-big' : ''}" id="agForm">
<div class="ax-modes seg" role="radiogroup" aria-label="What to do"><button type="button" class="ax-mode" role="radio" aria-checked="true" data-mode="ask">Ask</button><button type="button" class="ax-mode" role="radio" aria-checked="false" data-mode="plan">Plan a job</button></div>
<div class="ax-box2"><label class="vh" for="agQ">Ask George</label><input id="agQ" type="text" maxlength="240" autocomplete="off" enterkeyhint="send" placeholder="${ph}" data-ask-ph="${ph}"><button class="btn" type="submit" id="agGo">Ask</button></div>
${big ? '<p class="ax-hint">George suggests tasks and routines. Nothing is sent or started until you approve it.</p>' : inv ? '' : `<div class="ax-chips">${D.opening(null).ask.slice(0, 4).map(x => `<button type="button" class="ax-chip" ${askAttr(x)}>${H.esc(x.q)}</button>`).join('')}</div>`}
</form>`;
}

// A suggestion's item of the inbox: the problem it is about, else itself. One the list no longer has stands for itself.
function jobItem(B, s) {
  const found = (s.issue && findItem(B, s.issue)) || findItem(B, s.key) || { ...itemOf(s), source: findingHref(s.issue) ? 'check' : 'george' };
  return { ...found, suggestion: s };
}

// ---- The thread ---------------------------------------------------------------------------------------------------
// Findings that match an open known problem, or that a decision still in force covers: shown with the note, not as jobs to approve.
function knownHtml(H, known) {
  if (!known.length) return '';
  const esc = H.esc;
  return `<div class="ax-known"><p class="ax-kh">${known.some(s => s.decided) ? 'Already known or decided' : 'Already known'}</p><ul>${known.map(s => { const n = s.known || s.decided;
    return `<li><strong>${esc(named(s))}</strong><span>${s.known ? 'In your notes' : 'Decided in your notes'}: "${esc(n.text)}" (${esc(n.by || 'someone')}, ${esc(dayMonth(n.at))}).${s.href ? ` <a href="${esc(s.href)}">See the evidence</a>` : ''}</span></li>`; }).join('')}</ul></div>`;
}
function briefHtml(H, D, kit, jobs, open, known = []) {
  const C = kit.actx.changed, E = kit.actx.econ, esc = H.esc, S = D.ctx.site, early = D.opening(null).text;
  // Nothing is connected: there is nothing to brief on, only what comes first.
  if (!S.robots && !S.machines) return `<div class="ax-msg">${AV}<div><p class="ax-who"><b>George</b>Before the first robot</p>
<p class="ax-say">${greeting()}. ${esc(early)}</p><p class="ax-more"><a href="#/connect">Connect a robot</a></p></div></div>`;
  // Finished parts where a robot counts them; every robot's units added up count one part several times.
  const M = D.ctx.made, counted = M?.before != null, d = counted ? M.week - M.before : C?.byAsset?.length ? C.total.now - C.total.before : null;
  const from = D.ctx.since != null ? D.ctx.since + 14 * 86400 : null;
  const win = d == null ? `<div class="ax-win"><b>${from ? `From ${dayMonth(from)}` : 'Not yet'}</b><span>I can compare a full week with the week before it.</span></div>`
    : `<div class="ax-win${d >= 0 ? '' : ' down'}"><b>${signed(d)}</b><span>${counted ? 'parts' : 'units'} on the week before.${E?.lostMin >= 60 ? ` The robot${S.robots === 1 ? '' : 's'} lost ${n0(E.lostMin / 60)} hours to faults and waiting.` : ''} <a href="#/intelligence">See where it came from</a></span></div>`;
  const shown = jobs.slice(0, JOBS_SHOWN);
  // Each card's next step (engine/nextstep.js), the first solid. One that only leads somewhere keeps a quiet "Make a task"
  // beside it, so the suggestion can still be taken on here. "See the evidence" goes when the step leads to the same page.
  const B = siteInbox(kit); let solid = false;
  const act = j => { const item = jobItem(B, j), step = nextStep(item, { href: item.href }), quiet = solid; solid ||= !!step.do;
    return { what: whatHtml(step, item), html: stepHtml({ ...step, more: step.do === 'open' ? step.more.filter(m => m.do === 'take') : [] }, item.id, { quiet }), same: step.href === j.href }; };
  const card = (j, k) => { const { what, html, same } = act(j); return `<li class="ax-card">${shape(shapeOf(j.kind), TAG[j.kind] || 'Job')}<div><strong>${esc(named(j))}</strong>${j.action ? `<p>${esc(j.action)}</p>` : ''}${j.detail ? `<p class="muted">${esc(j.detail)}</p>` : ''}
${what}<div class="ax-acts" data-job="${k}">${html}<button type="button" class="quiet small ax-no" data-job-no="${k}">Dismiss</button>${j.href && !same ? `<a href="${esc(j.href)}">See the evidence</a>` : ''}</div></div></li>`; };
  const cards = shown.length ? `<ul class="ax-cards">${shown.map(card).join('')}</ul>${jobs.length > shown.length || open ? `<p class="ax-more"><a href="#/tasks">${jobs.length > shown.length ? `${jobs.length - shown.length} more waiting in Tasks` : 'Open Tasks'}</a>${open ? `, ${open} open task${open === 1 ? '' : 's'} with people` : ''}</p>` : ''}`
    : kit.agentOff ? '<p class="ax-more">George is paused, so no jobs are suggested.</p>' : open ? `<p class="ax-more"><a href="#/tasks">Open Tasks</a>, ${open} open task${open === 1 ? '' : 's'} with people</p>` : '';
  return `<div class="ax-msg">${AV}<div><p class="ax-who"><b>George</b>${d == null ? 'So far' : 'This week against last'}</p>
<p class="ax-say">${greeting()}. ${esc(noteSummary({ changed: C, made: M, early: d == null ? early : '', waiting: jobs.map(j => ({ ...j, title: named(j) })), goals: goalsNow(H, kit), reviews: H.facts ? dueForReview(H.facts.list(), nowS()) : [] }))}</p>${win}${cards}${knownHtml(H, known)}
${shown.length ? '<p class="ax-fine">Approving makes a task for a person; nothing is sent to a machine.</p>' : ''}</div></div>`;
}

// last: the newest turn, which also offers what to ask next.
function turnHtml(H, D, t, k, { keep = false, last = false } = {}) {
  const you = `<div class="ax-msg you"><span class="ax-av you" aria-hidden="true">You</span><div><p class="ax-who"><b>You</b>${new Date(t.at || Date.now()).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' })}</p><p class="ax-say">${H.esc(t.text)}</p></div></div>`;
  return `${you}<div class="ax-msg">${AV}<div><p class="ax-who"><b>George</b>From this site's data</p><div class="gans ax-ans" tabindex="-1">${answerHtml(D.answer(t), { asked: t.text, follow: last ? offer(H) : null })}</div>
${keep && t.id ? `<p class="ax-acts"><button type="button" class="quiet small ax-no" data-keep="${k}">Keep as a thread</button></p>` : ''}</div></div>`;
}

// ---- New conversation -----------------------------------------------------------------------------------------------
function newHtml(H, D, jobs) {
  const esc = H.esc, first = jobs[0], o = D.opening(null);
  return `<div class="ax-start" role="region" aria-labelledby="axNewH">
<div class="ax-hello">${FACE}<div><h1 id="axNewH">What do you want to know or get done?</h1>
<p class="ax-lede">I'm George, Halberd's assistant. ${esc(o.text)}</p></div></div>
${promptHtml(H, D, { big: true })}
${first ? `<a class="ax-opt" href="#/tasks"><strong>${shape(shapeOf(first.kind), 'Waiting')}${esc(named(first))}</strong><small>${esc(first.action || 'Waiting for a decision')}</small></a>` : ''}
<div class="ax-asks">${D.starters().map(g => `<div><h2>${esc(g.title)}</h2><ul>${g.asks.map(x => `<li><button type="button" class="ax-q" ${askAttr(x)}>${esc(x.q)}</button></li>`).join('')}</ul></div>`).join('')}</div>
</div>`;
}

export function agentPage(H, kit, threadId = 'main') {
  const all = threads(), off = agentOff(), ex = H.extras(kit), D = theDesk(kit);
  const isNew = threadId === 'new', inv = !isNew && threadId !== 'main';
  const thread = all[threadId];
  if (inv && !thread) { location.replace('#/agent'); return; }
  const turns = thread?.turns || []; asks = [];
  const { jobs, open, known } = jobsFor(H, kit);
  markWaiting(siteInbox(kit).counts);
  const offNote = off ? `<div class="ag-off" role="status">${H.mark('watch')}<div><b>George is paused right now.</b><p class="muted">Questions are paused. Data, asset profiles, history, charts, alerts, tasks and reports all still work.</p></div></div>` : '';
  const sim = H.state.data.demo ? '<span class="simtag">Simulated data</span>' : '';

  let mid;
  if (isNew) mid = off ? `<div class="ax-start">${offNote}</div>` : newHtml(H, D, jobs);
  else {
    const title = inv ? H.esc(thread.title) : 'Shift brief';
    const sub = inv ? `Started ${new Date(thread.at).toLocaleDateString('en-IE', { day: 'numeric', month: 'long' })}. Answers are worked out again from the current data each time you open it.` : 'Your factory\'s main thread. George writes here first; ask, approve or dismiss.';
    const today = new Date().toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' });
    // Oldest first, as in the approved design: the brief, then each question and its answer. After asking, the page
    // scrolls to the new answer.
    const asked = turns.map((t, k) => turnHtml(H, D, t, k, { keep: !inv, last: k === turns.length - 1 })).join('');
    mid = `<div class="ax-thread" role="region" aria-labelledby="axH">
<div class="ax-head"><div><h1 id="axH">${title}</h1><p>${sub}</p></div>${inv ? '<button type="button" class="secondary small" id="agClose">Close thread</button>' : sim}</div>
${offNote}${off ? '' : promptHtml(H, D, { inv })}
<div class="ax-feed" id="agThread" aria-live="polite">${!inv ? `<div class="ax-day">${H.esc(today)}</div>${briefHtml(H, D, kit, jobs, open, known)}` : ''}${asked}</div>
${turns.length && !inv ? '<p class="ax-clear"><button type="button" class="linkbtn" id="agClear">Clear your questions</button></p>' : ''}
</div>`;
  }
  H.page(`<div class="ax">${sideHtml(H, ex, all, threadId)}${mid}${knowHtml(H, kit, ex, { sources: isNew })}</div>`, 'agent', 'wide');
  if (!isNew && !inv) bindJobs(H, kit, jobs, threadId);
  bindFacts(H, kit, () => agentPage(H, kit, threadId));
  if (off) return;

  let mode = 'ask';
  const q = document.getElementById('agQ'), go = document.getElementById('agGo');
  document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
    mode = b.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    q.placeholder = mode === 'plan' ? 'Describe a job, like "tell us when a robot has many stops in a day"' : q.dataset.askPh;
    go.textContent = mode === 'plan' ? 'Plan it' : 'Ask';
    q.focus();
  });
  // known: the question itself when a button or a link asked it, or null for what someone typed.
  const askIt = (text, known = null, pressed = !!known) => {
    text = String(text || '').trim(); if (!text) { q.focus(); return; }
    if (mode === 'plan' && !known) { const name = H.planJob(text); H.say(name ? `Opened the routine "${name}" as a draft. Check it and save it to start.` : 'No routine is close to that yet. Pick a starting point on Routines.'); return; }
    const last = turns.at(-1), m = known || D.read(text, { last: last && (inv || Date.now() - last.at < ALONG) ? last : null });
    if (m.go) { location.hash = m.go.slice(1); return; }
    const turn = turnOf(text, m);
    if (isNew) {
      const nid = `i${Date.now().toString(36)}`, now = threads();
      now[nid] = { title: text.replace(/\?$/, ''), at: Date.now(), turns: [turn] }; saveThreads(now);
      location.hash = `#/investigation/${nid}`; return;
    }
    addTurn(threadId, turn); agentPage(H, kit, threadId);
    const mine = [...document.querySelectorAll('.ax-msg.you')].pop(), touch = matchMedia('(pointer: coarse)').matches;
    // Typing goes on in the field; after a press the answer takes the focus, so Tab goes on to its links.
    (pressed ? mine?.nextElementSibling?.querySelector('.ax-ans') : touch ? null : document.getElementById('agQ'))?.focus({ preventScroll: true });
    mine?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  document.getElementById('agForm').onsubmit = e => { e.preventDefault(); askIt(q.value); };
  document.querySelectorAll('[data-ask]').forEach(b => { b.onclick = () => { const x = asks[+b.dataset.ask]; mode = 'ask'; askIt(x.q, x); }; });
  document.querySelectorAll('[data-keep]').forEach(b => { b.onclick = () => {
    const now = threads(), t = now.main.turns[+b.dataset.keep], id = `i${Date.now().toString(36)}`;
    now[id] = { title: t.text.replace(/\?$/, ''), at: Date.now(), turns: [t] }; saveThreads(now);
    location.hash = `#/investigation/${id}`; }; });
  const clear = document.getElementById('agClear');
  if (clear) clear.onclick = async () => { if (H.confirm && !await H.confirm('Clear your questions? George\'s answers to them go too.', 'Clear questions')) return;
    const now = threads(); delete now.main; saveThreads(now); agentPage(H, kit, threadId); };
  const close = document.getElementById('agClose');
  if (close) close.onclick = () => { const now = threads(); delete now[threadId]; saveThreads(now); H.say('Thread closed.'); location.hash = '#/agent'; };
  // A link from another page asks its question here once: #/agent?q=changed or ?q=asset&id=... by its name, or ?q= with
  // the question as someone typed it. Then the address goes back to #/agent, so a reload doesn't ask it again.
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  if (threadId === 'main' && p.get('q')) {
    const t = { id: p.get('q'), assetId: p.get('id') }, text = D.asks(t);
    history.replaceState(null, '', `${location.pathname}${location.search}#/agent`);
    if (text) askIt(text, t); else askIt(p.get('q'), null, true);
  }
}

// A card's step and Dismiss in the brief do what they do on Tasks: the decision is saved with the site (in this browser for
// the demo), with a line in the activity log. Approving here leaves the owner and due date to be set on Tasks.
function bindJobs(H, kit, jobs, threadId) {
  if (!H.saveList) return;
  const items = () => H.state.data.settings?.work || [];
  const save = (list, note) => H.saveList(H.state.data, 'work', list, note);
  const after = msg => { H.say(msg); agentPage(H, kit, threadId); document.querySelector('.ax-cards button, .ax-more')?.focus?.(); };
  document.querySelectorAll('.ax-cards button[data-next]').forEach(b => b.onclick = async () => { const s = jobs[+b.closest('.ax-acts').dataset.job];
    if (!await pressStep(jobItem(siteInbox(), s), b, () => agentPage(H, kit, threadId))) return;
    document.querySelector('.ax-cards .nstep:is(a, button), .ax-more a')?.focus({ preventScroll: true }); });
  document.querySelectorAll('[data-job-no]').forEach(b => b.onclick = () => { const s = jobs[+b.dataset.jobNo];
    H.busy(b, async () => { await save(dismiss(items(), s, { by: H.myName(), now: nowS() }), `Dismissed George's suggestion: ${named(s)}`.slice(0, 120)); after('Dismissed. George will not suggest it again while it stays the same.'); }); });
}
