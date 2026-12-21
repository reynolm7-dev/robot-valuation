// Tasks (#/tasks): work for people, in four groups (doc 15, section 4.3). The working-out is in engine/work.js
// (monitor/work.mjs); this file draws it. Halberd only suggests: approving makes a task for a person, nothing is sent to
// a machine. Stored in the site settings as `work` (in this browser for the demo), with every change in the activity log.
import { matchProblem, matchDecision } from './engine/factnotes.js';
import { suggestionsFrom, suggestionKey, followupsFrom, workView, approve, dismiss, addTask, closeTask, reopenTask, madeBy } from './engine/work.js';
import { esc, when } from './api.js';

// A YYYY-MM-DD date as "14 January 2027".
const longDay = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const nowS = () => Math.floor(Date.now() / 1000);
const dueText = d => { if (!d) return ''; const t = Date.parse(`${d}T23:59:59`), late = t < Date.now();
  return `<span class="${late ? 'wk-late' : ''}">Due ${esc(new Date(`${d}T12:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }))}${late ? ', late' : ''}</span>`; };

// Investigations kept in this browser by the Agent page, with when each was last touched (seconds).
function investigations(siteKey) {
  try {
    const all = JSON.parse(localStorage.getItem(`hb-threads:${siteKey}`)) || {};
    return Object.entries(all).filter(([id, t]) => id !== 'main' && t && !t.closed)
      .map(([id, t]) => ({ id, title: t.title, at: Math.floor(Math.max(t.at || 0, ...(t.turns || []).map(x => x.at || 0)) / 1000) }));
  } catch { return []; }
}

// What Halberd suggests: its insights (lines short, Act now findings, spare time), then the robots' Watch findings to make
// three, so
// Tasks and the Agent page's shift note always show the same jobs. Nothing while the agent is off.
// facts: the site's factory notes. A suggestion on the same robot as an open known problem, with a word in common,
// carries that note as `known` (engine/factnotes.js matchProblem), so it is shown as already known. One that a decision
// still in force covers carries it as `decided` (matchDecision) and is held back the same way until the review date.
export function jobSuggestions(kit, facts = []) {
  if (kit.agentOff) return [];
  const sugg = suggestionsFrom(kit.list);
  const watch = (kit.actx?.rows || []).flatMap(r => (r.findings || []).filter(f => f.level === 'watch')
    .map(f => ({ kind: 'watch', title: `${r.name}: ${String(f.check).toLowerCase()}`, action: f.detail || '', detail: '', href: r.href || null })))
    .map(s => ({ ...s, key: suggestionKey(s) }));
  // Watch findings only top the list up to three, as the old Agent page did, so the list stays a short to-do list.
  const all = [...sugg, ...watch.filter(w => !sugg.some(s => s.key === w.key)).slice(0, Math.max(0, 3 - sugg.length))];
  const problems = facts.filter(f => f.kind === 'problem' && f.status === 'open');
  const decisions = facts.filter(f => f.kind === 'decision');
  if (!problems.length && !decisions.length) return all;
  const byHref = new Map((kit.rows || []).filter(r => r.href && r.id).map(r => [r.href.split('?')[0], r]));
  return all.map(s => { const r = s.href ? byHref.get(String(s.href).split('?')[0]) : null;
    const at = { subject: r ? `robot:${r.id}` : 'site', name: r?.name || '' };
    const known = matchProblem(s, problems, at);
    if (known) return { ...s, known };
    const decided = matchDecision(s, decisions, { ...at, now: nowS() });
    return decided ? { ...s, decided } : s; });
}

// The suggestions, follow-ups and stored tasks for the current site. kit: agentKit() from command.js.
export function workState({ state, kit, rows, siteKey }) {
  const items = state.data.settings.work || [];
  return workView({ items, suggestions: jobSuggestions(kit, state.data.settings.facts || []), followups: followupsFrom({ rows, investigations: investigations(typeof siteKey === 'function' ? siteKey() : siteKey), now: nowS() }) });
}

// How many suggestions wait for approval, for the count beside Tasks in the sidebar.
export function markWaiting(n) {
  const el = document.getElementById('railTasksN');
  if (!el) return;
  el.hidden = !n; el.textContent = n ? String(n) : '';
  el.closest('a')?.setAttribute('aria-label', n ? `Tasks, ${n} waiting for approval` : 'Tasks');
}

export function workPage({ state, page, pageHead, words = n => String(n), say, saveList, myName, kit, rows, siteKey, busy }) {
  const v = workState({ state, kit, rows, siteKey });
  markWaiting(v.approval.length);
  const items = () => state.data.settings.work || [];
  const save = (list, note) => saveList(state.data, 'work', list, note);
  const who = myName();
  const assetOpts = rows.map(r => `<option value="${esc(r.href || '')}">${esc(r.name)}</option>`).join('');

  const sugRow = (s, k) => `<li class="wk-row"><div class="wk-main"><p class="wk-t">${esc(s.title)}</p>
<p class="small">${esc(s.action)}</p><p class="small muted"><span class="wk-tag halberd">Suggested by Halberd</span>${s.href ? ` <a href="${esc(s.href)}">See the evidence</a>` : ''}</p></div>
<div class="wk-acts"><details class="wk-approve"><summary class="btn small">Approve</summary>
<form data-approve="${k}" class="wk-form"><label>Owner <input name="owner" maxlength="80" autocomplete="off" placeholder="Name or team"></label><label>Due <input name="due" type="date"></label><button type="submit" class="small">Make it a task</button></form></details>
<button type="button" class="secondary small" data-dismiss="${k}">Dismiss</button></div></li>`;
  const taskRow = t => `<li class="wk-row"><div class="wk-main"><p class="wk-t">${t.href ? `<a href="${esc(t.href)}">${esc(t.title)}</a>` : esc(t.title)}</p>
${t.action ? `<p class="small">${esc(t.action)}</p>` : ''}<p class="small muted"><span class="wk-tag ${t.source === 'halberd' ? 'halberd' : 'person'}">${esc(madeBy(t))}</span> ${esc(when(t.at * 1000))}. ${t.owner ? `Owner: ${esc(t.owner)}.` : 'No owner yet.'} ${dueText(t.due)}</p></div>
<div class="wk-acts"><button type="button" class="secondary small" data-close="${esc(t.id)}">Mark done</button></div></li>`;
  const knownRow = s => { const n = s.known || s.decided;
    const by = `${esc(n.by || 'someone')}, ${esc(when(n.at * 1000))}`, stop = t => /[.!?]$/.test(t) ? t : `${t}.`;
    const said = s.known ? `Already in the factory notes: "${esc(n.text)}" (${by}).` : `Decided in the factory notes (${by}): "${esc(n.text)}".${n.why ? ` Why: ${esc(stop(n.why))}` : ''}`;
    const back = s.known ? 'Halberd will suggest it again once the problem is closed in the notes.'
      : n.until ? `Halberd will suggest it again after the review date, ${esc(longDay(n.until))}, or if the decision is deleted.` : 'Halberd will suggest it again if the decision is deleted or given a review date that passes.';
    return `<li class="wk-row known"><div class="wk-main"><p class="wk-t">${esc(s.title)}</p>
<p class="small">${said}</p><p class="small muted">${back}${s.href ? ` <a href="${esc(s.href)}">See the evidence</a>` : ''}</p></div></li>`; };
  const followRow = f => `<li class="wk-row"><div class="wk-main"><p class="wk-t">${f.href ? `<a href="${esc(f.href)}">${esc(f.title)}</a>` : esc(f.title)}</p><p class="small muted">${esc(f.detail)} <span class="wk-tag engine">${f.source === 'investigation' ? 'From your investigations' : 'From the service plan'}</span></p></div></li>`;
  const doneRow = t => `<li class="wk-row done"><div class="wk-main"><p class="wk-t">${esc(t.title)}</p><p class="small muted">Done by ${esc(t.closedBy || 'someone')}, ${esc(when(t.closedAt * 1000))}. ${esc(madeBy(t))}.</p></div>
<div class="wk-acts"><button type="button" class="linkbtn" data-reopen="${esc(t.id)}">Reopen</button></div></li>`;
  const group = (id, title, list, row, empty) => `<section class="wk-grp" aria-labelledby="${id}"><h2 id="${id}">${title} <span class="wk-n">${list.length}</span></h2>
<ul class="wk-list">${list.length ? list.map(row).join('') : `<li class="wk-empty muted">${empty}</li>`}</ul></section>`;

  const nA = v.approval.length, nO = v.open.length, pl = (n, a, b) => n === 1 ? a : b;
  const tLead = `${nA ? `${words(nA, true)} ${pl(nA, 'suggestion waits', 'suggestions wait')} for your approval` : 'Nothing waits for your approval'}, and ${words(nO)} ${pl(nO, 'task is', 'tasks are')} open.`;
  page(`${pageHead({ title: 'Tasks', lead: tLead, sub: 'Work for people. Halberd suggests tasks from what it finds; a person approves, owns and closes each one. Nothing here is sent to a machine.',
    actions: '<button type="button" class="btn" id="wkAddBtn" aria-expanded="false" aria-controls="wkAdd">Add a task</button>' })}
<form id="wkAdd" class="wk-add" hidden><label>What needs doing <input name="title" maxlength="160" required autocomplete="off"></label>
<label>Owner <input name="owner" maxlength="80" autocomplete="off" placeholder="Name or team"></label><label>Due <input name="due" type="date"></label>
<label>About <select name="href"><option value="">The whole site</option>${assetOpts}</select></label><div class="row"><button type="submit">Add task</button><button type="button" class="secondary" id="wkCancel">Cancel</button></div></form>
${kit.agentOff ? '<p class="muted small">Halberd is paused (agent off), so it is not suggesting tasks. Tasks people added still show.</p>' : ''}
${group('wkApprove', 'Needs your approval', v.approval, sugRow, 'Nothing waiting. Halberd suggests tasks here when it finds something worth acting on.')}
${v.known.length ? group('wkKnown', 'Already known or decided', v.known, knownRow, '') : ''}
${group('wkOpen', 'Open', v.open, taskRow, 'No open tasks. Approve a suggestion or add a task.')}
${group('wkFollow', 'Follow-ups', v.followups, followRow, 'Nothing coming due: no service within 14 days and no investigation left for a week.')}
${group('wkDone', 'Done', v.done, doneRow, 'Nothing closed yet.')}
<p class="small muted">Who made each task is shown on it: "Suggested by Halberd" for a suggestion someone approved, "Assigned by" for a task a person added. The robot work log, what each robot was asked to do, is under <a href="#/worklog">Fleet, Work log</a>.</p>`, 'tasks', 'wide');

  const addBtn = document.getElementById('wkAddBtn'), form = document.getElementById('wkAdd');
  const toggle = open => { form.hidden = !open; addBtn.setAttribute('aria-expanded', String(open)); if (open) form.title.focus(); };
  addBtn.onclick = () => toggle(form.hidden);
  document.getElementById('wkCancel').onclick = () => { toggle(false); addBtn.focus(); };
  const redraw = () => workPage({ state, page, pageHead, say, saveList, myName, kit, rows, siteKey, busy });
  form.onsubmit = e => { e.preventDefault(); const f = new FormData(form);
    busy(form.querySelector('[type=submit]'), async () => {
      try { await save(addTask(items(), { title: f.get('title'), owner: f.get('owner'), due: f.get('due'), href: f.get('href') || null }, { by: who, now: nowS() }), `Added the task ${String(f.get('title')).trim().slice(0, 80)}`); }
      catch (x) { say(x.message, true); return; }
      say('Task added.'); redraw(); }); };
  document.querySelectorAll('[data-approve]').forEach(el => el.onsubmit = e => { e.preventDefault(); const s = v.approval[+el.dataset.approve], f = new FormData(el);
    busy(el.querySelector('[type=submit]'), async () => { await save(approve(items(), s, { by: who, now: nowS(), owner: f.get('owner'), due: f.get('due') }), `Approved Halberd's suggestion: ${s.title}`.slice(0, 120)); say('Approved. It is now an open task.'); redraw(); }); });
  document.querySelectorAll('[data-dismiss]').forEach(el => el.onclick = () => { const s = v.approval[+el.dataset.dismiss];
    busy(el, async () => { await save(dismiss(items(), s, { by: who, now: nowS() }), `Dismissed Halberd's suggestion: ${s.title}`.slice(0, 120)); say('Dismissed. Halberd will not suggest it again while it stays the same.'); redraw(); }); });
  document.querySelectorAll('[data-close]').forEach(el => el.onclick = () => { const t = items().find(i => i.id === el.dataset.close);
    busy(el, async () => { await save(closeTask(items(), t.id, { by: who, now: nowS() }), `Closed the task ${t.title}`.slice(0, 120)); say('Marked done.'); redraw(); }); });
  document.querySelectorAll('[data-reopen]').forEach(el => el.onclick = () => { const t = items().find(i => i.id === el.dataset.reopen);
    busy(el, async () => { await save(reopenTask(items(), t.id), `Reopened the task ${t.title}`.slice(0, 120)); say('Reopened.'); redraw(); }); });
}

// What Halberd suggests for one robot or machine (its record's Machine view): the site's suggestions about it and its own
// Watch and Act now findings, with the same keys as on Tasks, so a decision taken on either page holds on both.
// id: the asset's id (a robot's serial, a machine's id). Returns the suggestions still waiting and its open tasks.
export function assetSuggestions(kit, items, id) {
  if (!id) return { pending: [], open: [] };
  const enc = encodeURIComponent(id), base = h => String(h || '').split('?')[0];
  const about = h => { const b = base(h); return b.endsWith(`/${enc}`) || b.includes(`/${enc}/`); };
  const row = (kit.actx?.rows || []).find(r => r.id === id);
  const open = items.filter(i => i.state === 'open' && about(i.href));
  if (kit.agentOff) return { pending: [], open };
  const fromList = suggestionsFrom(kit.list).filter(s => about(s.href));
  const fromChecks = row ? (row.findings || []).filter(f => f.level === 'watch' || f.level === 'act')
    .map(f => ({ kind: 'watch', level: f.level, title: `${row.name}: ${String(f.check).toLowerCase()}`, action: f.detail || '', detail: '', href: row.href || null }))
    .map(s => ({ ...s, key: suggestionKey(s) })) : [];
  // A check the site's list already speaks of is shown once, as the list's suggestion with the check's level.
  const said = (s, c) => s.title.toLowerCase().includes(c.title.slice(c.title.lastIndexOf(': ') + 2));
  const list = fromList.map(s => { const c = fromChecks.find(x => said(s, x)); return c ? { ...s, level: c.level } : s; });
  const checks = fromChecks.filter(c => !fromList.some(s => said(s, c)));
  const decided = new Set(items.map(i => i.key).filter(Boolean)), seen = new Set();
  const pending = [...list, ...checks].filter(s => !decided.has(s.key) && !seen.has(s.key) && seen.add(s.key))
    .sort((a, b) => (b.level === 'act') - (a.level === 'act'));
  return { pending, open };
}
