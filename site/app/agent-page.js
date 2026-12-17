// The Agent page: where Halberd opens. Three columns (stacked on a phone):
//   Left: New conversation, the shift brief, links to Routines, Floor notes and Reports, and the open threads.
//   Middle: the prompt at the top (Ask, or Plan a job), then the thread. In the shift brief Halberd writes first: what
//   changed this week, then each job waiting for a decision as a card with Approve and Dismiss (the same as on Tasks).
//   Right: what Halberd knows about the site (from Settings), service coming up, routines and the latest reports.
// #/agent/new is a new conversation: one prompt and three ways to start. Asking there starts a thread of its own.
// Answers are worked out from this site's own data with built-in rules, no AI service. Halberd only suggests:
// approving a job makes a task for a person and nothing is sent to a machine.
// With ?agent=off the agent is treated as unavailable: questions pause and Halberd stops suggesting jobs.
import { navigationIntent } from './agent.js';
import { workView, approve, dismiss } from './engine/work.js';
import { jobSuggestions, markWaiting } from './work-page.js';
import { noteSummary } from './engine/brief.js';

export const agentOff = () => new URLSearchParams(location.search).get('agent') === 'off';

const CHIPS = [['today', "What's happening today?"], ['output', 'Why is output down?'], ['maintenance', 'What maintenance comes first?'], ['downtime', 'How much did downtime cost?']];
const JOBS_SHOWN = 3;

// Threads are kept in this browser, per site: { main: { turns }, <id>: { title, at, turns } }. A turn keeps what was
// typed and which question it matched, never the answer: answers are worked out again from the current data.
const key = site => `hb-threads:${site}`;
const load = site => { try { return JSON.parse(localStorage.getItem(key(site))) || {}; } catch { return {}; } };
const save = (site, t) => { try { localStorage.setItem(key(site), JSON.stringify(t)); } catch {} };

const greeting = (h = new Date().getHours()) => h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
const n0 = v => Math.round(v).toLocaleString('en-IE');
const signed = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n0(Math.abs(v))}`;
const nowS = () => Math.floor(Date.now() / 1000);
const shapeOf = kind => kind === 'opportunity' ? 'ok' : kind === 'watch' ? 'watch' : 'act';
const TAG = { priority: 'Production', maintenance: 'Maintenance', opportunity: 'Opportunity', watch: 'Watch' };
const shape = (k, label) => `<span class="ax-shape ${k}" role="img" aria-label="${label}"></span>`;
const AV = '<span class="ax-av" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v18"/><path d="M12 5c3 0 6 1 7 3-1 2-4 3-7 3"/><path d="M12 5c-2 0-4 1-5 2.5C8 9 10 10 12 10"/></svg></span>';
const ICON = {
  brief: '<path d="M4 5h16v11H9l-5 4z"/>',
  routines: '<path d="M4 9a7 7 0 0 1 12.5-3.5L19 8"/><path d="M19 3.5V8h-4.5"/><path d="M20 15a7 7 0 0 1-12.5 3.5L5 16"/><path d="M5 20.5V16h4.5"/>',
  notes: '<path d="M5 4h11l3 3v13H5z"/><path d="M9 9h6M9 13h6M9 17h3"/>',
  library: '<path d="M4 4h5v16H4zM10 4h5v16h-5zM16 5l4 1-3 14-4-1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>'
};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

function jobsFor(H, kit) {
  const v = workView({ items: H.state.data.settings?.work || [], suggestions: jobSuggestions(kit) });
  return { jobs: v.approval, open: v.open.length };
}

// ---- Left column -------------------------------------------------------------------------------------------------
function sideHtml(H, ex, all, threadId) {
  const esc = H.esc, cur = id => id === threadId ? ' aria-current="page"' : '';
  const invs = Object.entries(all).filter(([id]) => id !== 'main').sort((a, b) => b[1].at - a[1].at).slice(0, 6);
  const ago = at => { const d = Math.round((Date.now() - at) / 86400000); return d < 1 ? new Date(at).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' }) : d < 7 ? new Date(at).toLocaleDateString('en-IE', { weekday: 'short' }) : new Date(at).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }); };
  return `<nav class="ax-side" aria-label="Halberd">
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
  const see = sources ? `<section class="ax-box"><h2>What Halberd can see</h2><ul class="ax-sees">${ex.sources.map(([t, s, k]) => `<li>${shape(k, k === 'ok' ? 'Coming in' : 'Not yet')}<span>${esc(t)}</span><small>${esc(s)}</small></li>`).join('')}</ul>
<p class="ax-can">It reads this data only. It cannot move robots or change their settings.</p></section>` : '';
  const facts = `<section class="ax-box"><h2>Factory notes <a href="#/settings">Edit</a></h2>${ex.facts.length ? `<dl class="ax-facts">${ex.facts.map(([l, v, src]) => `<div><dt>${esc(l)}</dt><dd>${esc(v)}<small>${esc(src)}</small></dd></div>`).join('')}</dl>`
    : '<p class="ax-none">Add shifts, the service interval and what a part is worth in Settings, and Halberd uses them in every answer.</p>'}</section>`;
  const coming = svc.length ? `<section class="ax-box"><h2>Coming up</h2><ul class="ax-rows">${svc.map(r => `<li><span><a href="${esc(r.href || '#/maintenance')}">${esc(r.name)}</a> service</span><small class="${r.service.overdue ? 'late' : ''}">${r.service.overdue ? 'Overdue' : `About ${r.service.days} working day${r.service.days === 1 ? '' : 's'}`}</small></li>`).join('')}</ul></section>` : '';
  if (sources) return `<aside class="ax-know" aria-label="What Halberd uses">${see}${facts}${coming}</aside>`;
  const rules = `<section class="ax-box"><h2>Routines <a href="#/rules">${ex.ruleCount ? 'All routines' : 'New routine'}</a></h2>${ex.rules.length ? `<ul class="ax-rows">${ex.rules.map(r => `<li><span>${esc(r.name)}<small>${esc(r.about)}</small></span><b class="ax-on${r.on ? ' on' : ''}">${r.on ? 'On' : 'Off'}</b></li>`).join('')}</ul>`
    : '<p class="ax-none">No routines yet. Plan a job above, or start from one on the Routines page.</p>'}</section>`;
  const lib = ex.reports.length ? `<section class="ax-box"><h2>Reports <a href="#/reports">All</a></h2><ul class="ax-rows">${ex.reports.map(r => `<li><a href="${r.href}">${esc(r.title)}</a><small>${esc(r.when)}</small></li>`).join('')}</ul></section>` : '';
  return `<aside class="ax-know" aria-label="What Halberd knows">${facts}${coming}${rules}${lib}</aside>`;
}

// ---- The prompt ---------------------------------------------------------------------------------------------------
function promptHtml(H, { big = false, inv = false, chips = true } = {}) {
  const ph = inv ? 'Ask a follow-up in this thread' : 'Ask about output, downtime, maintenance or costs';
  return `<form class="ax-prompt${big ? ' ax-big' : ''}" id="agForm">
<div class="ax-modes" role="radiogroup" aria-label="What to do"><button type="button" class="ax-mode" role="radio" aria-checked="true" data-mode="ask">Ask</button><button type="button" class="ax-mode" role="radio" aria-checked="false" data-mode="plan">Plan a job</button></div>
<div class="ax-box2"><label class="vh" for="agQ">Ask Halberd</label><input id="agQ" type="text" maxlength="240" autocomplete="off" placeholder="${ph}" data-ask-ph="${ph}"><button class="btn" type="submit" id="agGo">Ask</button></div>
${big ? '<p class="ax-hint">Halberd suggests tasks and routines. Nothing is sent or started until you approve it.</p>' : ''}
${chips ? `<div class="ax-chips">${CHIPS.map(([id, q]) => `<button type="button" class="ax-chip" data-ask="${id}">${H.esc(q)}</button>`).join('')}</div>` : ''}
</form>`;
}

// ---- The thread ---------------------------------------------------------------------------------------------------
function briefHtml(H, kit, jobs, open) {
  const C = kit.actx.changed, E = kit.actx.econ, esc = H.esc;
  const d = C?.byAsset?.length ? C.total.now - C.total.before : null;
  const win = d == null ? '<div class="ax-win"><b>Not yet</b><span>Two weeks of data are needed to compare output.</span></div>'
    : `<div class="ax-win${d >= 0 ? '' : ' down'}"><b>${signed(d)}</b><span>units on the week before.${E?.lostUnits ? ` ${n0(E.lostUnits)} units were lost to faults and waiting.` : ''} <a href="#/intelligence">See where it came from</a></span></div>`;
  const shown = jobs.slice(0, JOBS_SHOWN);
  const card = (j, k) => `<li class="ax-card">${shape(shapeOf(j.kind), TAG[j.kind] || 'Job')}<div><strong>${esc(j.title)}</strong>${j.action ? `<p>${esc(j.action)}</p>` : ''}
<div class="ax-acts"><button type="button" class="ax-yes" data-job-ok="${k}">Approve</button><button type="button" class="ax-no" data-job-no="${k}">Dismiss</button>${j.href ? `<a href="${esc(j.href)}">See the evidence</a>` : ''}</div></div></li>`;
  const cards = shown.length ? `<ul class="ax-cards">${shown.map(card).join('')}</ul>${jobs.length > shown.length || open ? `<p class="ax-more"><a href="#/tasks">${jobs.length > shown.length ? `${jobs.length - shown.length} more waiting in Tasks` : 'Open Tasks'}</a>${open ? `, ${open} open task${open === 1 ? '' : 's'} with people` : ''}</p>` : ''}`
    : `<p class="ax-more">${kit.agentOff ? 'Halberd is paused, so it is not suggesting jobs.' : 'Nothing needs a decision. Every suggestion has been approved or dismissed.'}</p>`;
  return `<div class="ax-msg">${AV}<div><p class="ax-who"><b>Halberd</b>This week against last</p>
<p class="ax-say">${greeting()}. ${esc(noteSummary({ changed: C, waiting: jobs }))}</p>${win}${cards}
<p class="ax-fine">Approving makes a task for a person; nothing is sent to a machine.</p></div></div>`;
}

function turnHtml(H, kit, t, k, keep) {
  const you = `<div class="ax-msg you"><span class="ax-av you" aria-hidden="true">You</span><div><p class="ax-who"><b>You</b>${new Date(t.at || Date.now()).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' })}</p><p class="ax-say">${H.esc(t.text)}</p></div></div>`;
  const body = t.id ? kit.answer(t.id, t.assetId) : '<p>Halberd answers questions about output, downtime, maintenance, costs, faults, lines and each asset by name, from this site\'s own data. It does not guess at others. Try one of the questions above.</p>';
  return `${you}<div class="ax-msg">${AV}<div><p class="ax-who"><b>Halberd</b>From this site's data</p><div class="answer ax-ans">${body}</div>
${keep && t.id ? `<p class="ax-acts"><button type="button" class="ax-no" data-keep="${k}">Keep as a thread</button></p>` : ''}</div></div>`;
}

// ---- New conversation -----------------------------------------------------------------------------------------------
function newHtml(H, kit, jobs) {
  const esc = H.esc, first = jobs[0];
  const starts = [
    first ? { ask: null, title: first.title, sub: first.action || 'Waiting for a decision', job: true, k: shapeOf(first.kind) } : { ask: 'today', title: "What's happening today?", sub: 'Output, stops and service in one answer' },
    { ask: 'downtime', title: 'How much did downtime cost?', sub: 'Lost units from faults and waiting' },
    { ask: 'maintenance', title: 'What maintenance comes first?', sub: 'From running hours and service dates' }];
  return `<div class="ax-start" role="region" aria-labelledby="axNewH">
<h1 id="axNewH">What do you want to know or get done?</h1>
<p class="ax-lede">Ask a question about the factory, or describe a job and Halberd finds the closest routine for you to check. Answers use this site's data and say where each number came from.</p>
${promptHtml(H, { big: true, chips: false })}
<div class="ax-opts">${starts.map(s => s.job ? `<a class="ax-opt" href="#/tasks"><strong>${shape(s.k, 'Waiting')}${esc(s.title)}</strong><small>${esc(s.sub)}</small></a>`
    : `<button type="button" class="ax-opt" data-ask="${s.ask}"><strong>${esc(s.title)}</strong><small>${esc(s.sub)}</small></button>`).join('')}</div>
</div>`;
}

export function agentPage(H, kit, threadId = 'main') {
  const site = H.siteKey(), all = load(site), off = agentOff(), ex = H.extras(kit);
  const isNew = threadId === 'new', inv = !isNew && threadId !== 'main';
  const thread = all[threadId];
  if (inv && !thread) { location.replace('#/agent'); return; }
  const turns = thread?.turns || [];
  const { jobs, open } = jobsFor(H, kit);
  markWaiting(jobs.length);
  const offNote = off ? `<div class="ag-off" role="status">${H.mark('watch')}<div><b>The agent is unavailable right now.</b><p class="muted">Questions are paused. Data, asset profiles, history, charts, alerts, tasks and reports all still work.</p></div></div>` : '';
  const sim = H.state.data.demo ? '<span class="ax-sim">Simulated data</span>' : '';

  let mid;
  if (isNew) mid = off ? `<div class="ax-start">${offNote}</div>` : newHtml(H, kit, jobs);
  else {
    const title = inv ? H.esc(thread.title) : 'Shift brief';
    const sub = inv ? `Started ${new Date(thread.at).toLocaleDateString('en-IE', { day: 'numeric', month: 'long' })}. Answers are worked out again from the current data each time you open it.` : 'Your factory\'s main thread. Halberd writes here first; ask, approve or dismiss.';
    const today = new Date().toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' });
    // Oldest first, as in the approved design: the brief, then each question and its answer. After asking, the page
    // scrolls to the new answer.
    const asked = turns.map((t, k) => turnHtml(H, kit, t, k, !inv)).join('');
    mid = `<div class="ax-thread" role="region" aria-labelledby="axH">
<div class="ax-head"><div><h1 id="axH">${title}</h1><p>${sub}</p></div>${inv ? '<button type="button" class="secondary small" id="agClose">Close thread</button>' : sim}</div>
${offNote}${off ? '' : promptHtml(H, { inv })}
<div class="ax-feed" id="agThread" aria-live="polite">${!inv ? `<div class="ax-day">${H.esc(today)}</div>${briefHtml(H, kit, jobs, open)}` : ''}${asked}</div>
${turns.length && !inv ? '<p class="ax-clear"><button type="button" class="linkbtn" id="agClear">Clear your questions</button></p>' : ''}
</div>`;
  }
  H.page(`${kit.sim}<div class="ax">${sideHtml(H, ex, all, threadId)}${mid}${knowHtml(H, kit, ex, { sources: isNew })}</div>`, 'agent', 'wide');
  if (!isNew && !inv) bindJobs(H, kit, jobs, threadId);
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
  const askIt = (text, id, assetId) => {
    text = String(text || '').trim(); if (!text) { q.focus(); return; }
    if (mode === 'plan' && !id) { const name = H.planJob(text); H.say(name ? `Opened the routine "${name}" as a draft. Check it and save it to start.` : 'No routine is close to that yet. Pick a starting point on Routines.'); return; }
    const dest = navigationIntent(text); if (dest) { location.hash = `#/${dest}`; return; }
    const m = id ? { id, assetId: assetId || null } : kit.match(text);
    const turn = { text, id: m?.id || null, assetId: m?.assetId || null, at: Date.now() };
    const now = load(site);
    if (isNew) {
      const nid = `i${Date.now().toString(36)}`;
      now[nid] = { title: text.replace(/\?$/, ''), at: Date.now(), turns: [turn] }; save(site, now);
      location.hash = `#/investigation/${nid}`; return;
    }
    const t = now[threadId] || { turns: [] }; t.turns.push(turn); now[threadId] = t; save(site, now);
    agentPage(H, kit, threadId);
    [...document.querySelectorAll('.ax-msg.you')].pop()?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  document.getElementById('agForm').onsubmit = e => { e.preventDefault(); askIt(q.value); };
  document.querySelectorAll('[data-ask]').forEach(b => { b.onclick = () => { mode = 'ask'; askIt(b.querySelector('strong')?.textContent || b.textContent, b.dataset.ask); }; });
  document.querySelectorAll('[data-keep]').forEach(b => { b.onclick = () => {
    const now = load(site), t = now.main.turns[+b.dataset.keep], id = `i${Date.now().toString(36)}`;
    now[id] = { title: t.text.replace(/\?$/, ''), at: Date.now(), turns: [t] }; save(site, now);
    location.hash = `#/investigation/${id}`; }; });
  const clear = document.getElementById('agClear');
  if (clear) clear.onclick = () => { const now = load(site); delete now.main; save(site, now); agentPage(H, kit, threadId); };
  const close = document.getElementById('agClose');
  if (close) close.onclick = () => { const now = load(site); delete now[threadId]; save(site, now); H.say('Thread closed.'); location.hash = '#/agent'; };
  // A link from another page (#/agent?q=changed, #/agent?q=asset&id=…) asks its question here once, then the
  // address goes back to #/agent so a reload doesn't ask it again.
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  if (threadId === 'main' && p.get('q')) {
    const text = kit.question(p.get('q'), p.get('id'));
    history.replaceState(null, '', `${location.pathname}${location.search}#/agent`);
    if (text) askIt(text, p.get('q'), p.get('id'));
  }
}

// Approve and Dismiss in the brief do what they do on Tasks: the decision is saved with the site (in this browser for
// the demo), with a line in the activity log. Approving here leaves the owner and due date to be set on Tasks.
function bindJobs(H, kit, jobs, threadId) {
  if (!H.saveList) return;
  const items = () => H.state.data.settings?.work || [];
  const save = (list, note) => H.saveList(H.state.data, 'work', list, note);
  const after = msg => { H.say(msg); agentPage(H, kit, threadId); document.querySelector('.ax-cards button, .ax-more')?.focus?.(); };
  document.querySelectorAll('[data-job-ok]').forEach(b => b.onclick = () => { const s = jobs[+b.dataset.jobOk];
    H.busy(b, async () => { await save(approve(items(), s, { by: H.myName(), now: nowS() }), `Approved Halberd's suggestion: ${s.title}`.slice(0, 120)); after('Approved. It is an open task now; set its owner and due date in Tasks.'); }); });
  document.querySelectorAll('[data-job-no]').forEach(b => b.onclick = () => { const s = jobs[+b.dataset.jobNo];
    H.busy(b, async () => { await save(dismiss(items(), s, { by: H.myName(), now: nowS() }), `Dismissed Halberd's suggestion: ${s.title}`.slice(0, 120)); after('Dismissed. Halberd will not suggest it again while it stays the same.'); }); });
}
