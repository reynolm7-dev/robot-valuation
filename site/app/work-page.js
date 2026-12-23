// Tasks (#/tasks): work for people, in four groups (doc 15, section 4.3). The working-out is in engine/work.js
// (monitor/work.mjs); this file draws it. George only suggests: approving makes a task for a person, nothing is sent to
// a machine. Stored in the site settings as `work` (in this browser for the demo), with every change in the activity log.
import { matchProblem, matchDecision } from './engine/factnotes.js';
import { findingHref, issueKey } from './engine/steps.js';
import { suggestionsFrom, checkSuggestions, followupsFrom, workView, workOn, dismiss, addTask, closeTask, takeBack, reopenTask, madeBy, named } from './engine/work.js';
import { takeUp, countsText } from './engine/inbox.js';
import { saveLists } from './data.js';
import { mkSvg } from './marks.js';
import { esc, when } from './api.js';

// A YYYY-MM-DD date as "14 January 2027".
const longDay = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const nowS = () => Math.floor(Date.now() / 1000);
const dueText = d => { if (!d) return ''; const t = Date.parse(`${d}T23:59:59`), late = t < Date.now();
  return `<span class="${late ? 'wk-late' : ''}">Due ${esc(new Date(`${d}T12:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }))}${late ? ', late' : ''}</span>`; };

// Investigations kept in this browser by George's page, with when each was last touched (seconds).
function investigations(siteKey) {
  try {
    const all = JSON.parse(localStorage.getItem(`hb-threads:${siteKey}`)) || {};
    return Object.entries(all).filter(([id, t]) => id !== 'main' && t && !t.closed)
      .map(([id, t]) => ({ id, title: t.title, at: Math.floor(Math.max(t.at || 0, ...(t.turns || []).map(x => x.at || 0)) / 1000) }));
  } catch { return []; }
}

// What George suggests: the site's insights (lines short, Act now findings, orders that will be late, spare time), then the
// robots' Watch findings to make three, so Tasks and the shift note on George's page always show the same jobs. Nothing while
// George is off.
// facts: the site's factory notes. A suggestion on the same robot as an open known problem, with a word in common,
// carries that note as `known` (engine/factnotes.js matchProblem), so it is shown as already known. One that a decision
// still in force covers carries it as `decided` (matchDecision) and is held back the same way until the review date.
export function jobSuggestions(kit, facts = []) {
  if (kit.agentOff) return [];
  const sugg = suggestionsFrom(kit.list);
  const watch = (kit.actx?.rows || []).flatMap(r => checkSuggestions(r));
  // Watch findings only top the list up to three, as the old assistant's page did, so the list stays a short to-do list.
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
  return workView({ items, suggestions: jobSuggestions(kit, state.data.settings.facts || []), followups: followupsFrom({ rows, investigations: investigations(typeof siteKey === 'function' ? siteKey() : siteKey), now: nowS() }), now: nowS() });
}

// How much needs someone, for the count beside Tasks in the menu. c: the inbox's counts (engine/inbox.js).
export function markWaiting(c) {
  const el = document.getElementById('railTasksN');
  if (!el) return;
  el.hidden = !c.total; el.textContent = c.total ? String(c.total) : '';
  el.closest('a')?.setAttribute('aria-label', c.total ? `Tasks: ${countsText(c)}` : 'Tasks');
}

// Someone takes on an item of the inbox, from any page: one task for it, saved at once. A problem nobody has confirmed yet asks
// first whether it is real (repair.js), and both are saved as one change. Resolves { task }, { wrong: true } when it is no
// problem after all, or null when the question was left.
export async function takeOn(data, item, { by, owner = '', due = '', action = null }) {
  const problem = item.suggestion ? item.suggestion.issue : item.id;
  const said = findingHref(problem) ? await (await import('./repair.js')).askReal({ ...item, id: problem }) : {};
  if (!said) return null;
  const title = item.name ? `${item.title}, ${item.name}` : item.title, robot = /^([A-Za-z0-9._-]{1,60}):/.exec(findingHref(problem) ? problem : '')?.[1];
  const work = said.wrong ? null : takeUp(data.settings.work || [], item, { by, now: nowS(), owner, due, action });
  await saveLists(data, { ...(said.findings && { findings: said.findings }), ...(work && { work }) }, `${said.wrong ? 'Not a problem' : said.findings ? 'Confirmed and approved' : item.suggestion ? 'Approved' : 'Took on'}: ${title}`.slice(0, 120), robot && robot !== 'm' ? `robot:${robot}` : null);
  return said.wrong ? { wrong: true } : { task: work[0] };
}
// A suggestion as an item of the inbox, for pages that list suggestions.
export const itemOf = s => ({ id: s.issue || s.key, title: s.says || s.title, name: s.says ? s.name : '', next: s.action, fact: s.detail, href: findingHref(s.issue) || s.href, suggestion: s });

// Why a suggestion is dismissed: asked the same way on the floor and on Tasks. k: a number that makes its fields its own.
export const reasonForm = k => `<form class="nysform"><fieldset><legend class="small">Why dismiss it?</legend>${['Already handled', 'Not a problem here', 'Not now'].map((w, j) => `<label class="nysr"><input type="radio" name="nysR${k}" value="${w}"${j ? '' : ' checked'}> ${w}</label>`).join('')}
<label class="nysr"><input type="radio" name="nysR${k}" value=""> Something else</label><input class="nysother" maxlength="160" aria-label="Your reason" placeholder="Your reason"></fieldset><div class="nysact"><button type="submit" class="secondary nysno">Dismiss</button><button type="button" class="quiet nyscancel">Cancel</button></div></form>`;
export function bindReason(el, save, cancel) {
  const f = el.querySelector('.nysform'); f.querySelector('input').focus();
  f.onsubmit = e => { e.preventDefault(); save(f.querySelector('input[type=radio]:checked')?.value || f.querySelector('.nysother').value.trim() || 'No reason given'); };
  f.querySelector('.nyscancel').onclick = cancel;
}

// Where a task or a suggestion leads: to its finding when it is about a problem Halberd found, else to what it names.
const leads = t => /^#\/finding\//.test(t.href || '') ? t.href : findingHref(t.issue) || t.href;

// Finishing a task made for a robot's problem asks what was done (repair.js), so Halberd can check it; any other task just
// closes. Resolves false when the question was left.
export async function finishTask(t, close) {
  if (!findingHref(t.issue)) { await close(); return true; }
  const is = issueKey(t.issue), cut = is.lastIndexOf(':'), { askRepair } = await import('./repair.js');
  return !!await askRepair({ title: t.title, serial: is.slice(0, cut), checks: [is.slice(cut + 1)], nothing: true, ok: 'Mark done' });
}

export function workPage({ state, page, pageHead, words = n => String(n), say, saveList, myName, kit, rows, box, busy }) {
  const B = box(kit), v = B.view, wait = [...B.action, ...B.review, ...B.approval];
  markWaiting(B.counts);
  const items = () => state.data.settings.work || [];
  const save = (list, note) => saveList(state.data, 'work', list, note);
  const who = myName();
  const assetOpts = rows.map(r => `<option value="${esc(r.href || '')}">${esc(r.name)}</option>`).join('');

  const SAY = { crit: 'Act now', warn: 'Watch', attn: 'Due soon' };
  // A problem someone already wrote about in the factory notes carries the note where it stands, not a second time below.
  const noteOn = new Map(v.known.filter(s => s.issue).map(s => [issueKey(s.issue), s])), listed = new Set([...wait, ...B.hand].map(i => i.id)), known = v.known.filter(s => !s.issue || !listed.has(issueKey(s.issue)));
  const noteLine = i => { const s = noteOn.get(i.id), n = s && (s.known || s.decided); return n ? `<p class="small muted">${s.known ? 'In your factory notes' : 'Decided in your factory notes'}: "${esc(n.text)}"${n.by ? ` (${esc(n.by)})` : ''}. <a href="#/notes">Open notes</a></p>` : ''; };
  const itemRow = i => { const k = wait.indexOf(i), title = esc(i.name ? `${i.title}, ${i.name}` : i.title), href = i.href && esc(i.href);
    return `<li class="wk-row" data-item="${esc(i.id)}"><div class="wk-main"><p class="wk-t">${SAY[i.sev] ? `${mkSvg(i.sev)}<span class="vh">${SAY[i.sev]}: </span>` : ''}${href ? `<a href="${href}">${title}</a>` : title}</p>
${i.source === 'fixed' ? '' : i.suggestion?.action || i.next ? `<p class="small">${esc(i.suggestion?.action || i.next)}</p>` : ''}${i.fact ? `<p class="small muted">${esc(i.fact)}${i.source === 'george' ? ' Suggested by George.' : ''}</p>` : ''}${noteLine(i)}</div>
<div class="wk-acts">${i.source === 'fixed' ? `<button type="button" class="secondary small" data-close="${esc(i.task.id)}">Close task</button>` : `<details class="wk-approve"><summary class="btn small${B.review.includes(i) ? ' secondary' : ''}">${i.suggestion || i.next ? 'Approve' : 'Make a task'}</summary>
<form data-approve="${k}" class="wk-form"><label>Owner <input name="owner" maxlength="80" autocomplete="off" placeholder="Name or team"></label><label>Due <input name="due" type="date"></label><button type="submit" class="small">Make it a task</button></form></details>${i.suggestion ? `
<button type="button" class="quiet small" data-dismiss="${k}">Dismiss</button>` : ''}`}</div></li>`; };
  const taskRow = t => `<li class="wk-row"><div class="wk-main"><p class="wk-t">${leads(t) ? `<a href="${esc(leads(t))}">${esc(t.title)}</a>` : esc(t.title)}</p>
${t.action ? `<p class="small">${esc(t.action)}</p>` : ''}<p class="small muted">${esc(madeBy(t))}, ${esc(when(t.at * 1000))}. ${t.owner ? `Owner: ${esc(t.owner)}.` : 'No owner yet.'} ${dueText(t.due)}</p></div>
<div class="wk-acts"><button type="button" class="secondary small" data-close="${esc(t.id)}">Mark done</button>${t.issue ? `<button type="button" class="quiet small" data-back="${esc(t.id)}">Put back</button>` : ''}</div></li>`;
  const knownRow = s => { const n = s.known || s.decided;
    const by = `${esc(n.by || 'someone')}, ${esc(when(n.at * 1000))}`, stop = t => /[.!?]$/.test(t) ? t : `${t}.`;
    const said = s.known ? `Already in the factory notes: "${esc(n.text)}" (${by}).` : `Decided in the factory notes (${by}): "${esc(n.text)}".${n.why ? ` Why: ${esc(stop(n.why))}` : ''}`;
    const back = s.known ? 'George will suggest it again once the problem is closed in the notes.'
      : n.until ? `George will suggest it again after the review date, ${esc(longDay(n.until))}, or if the decision is deleted.` : 'George will suggest it again if the decision is deleted or given a review date that passes.';
    return `<li class="wk-row known"><div class="wk-main"><p class="wk-t">${esc(named(s))}</p>
<p class="small">${said}</p><p class="small muted">${back}${leads(s) ? ` <a href="${esc(leads(s))}">See the evidence</a>` : ''}</p></div></li>`; };
  const followRow = f => `<li class="wk-row"><div class="wk-main"><p class="wk-t">${f.href ? `<a href="${esc(f.href)}">${esc(f.title)}</a>` : esc(f.title)}</p><p class="small muted">${esc(f.detail)} ${f.source === 'investigation' ? '<span class="wk-tag engine">From your investigations</span>' : ''}</p></div></li>`;
  const doneRow = t => `<li class="wk-row done"><div class="wk-main"><p class="wk-t">${findingHref(t.issue) ? `<a href="${esc(leads(t))}">${esc(t.title)}</a>` : esc(t.title)}</p><p class="small muted">Done by ${esc(t.closedBy || 'someone')}, ${esc(when(t.closedAt * 1000))}. ${esc(madeBy(t))}.</p></div>
<div class="wk-acts"><button type="button" class="linkbtn" data-reopen="${esc(t.id)}">Reopen</button></div></li>`;
  const group = (id, title, list, row, empty) => `<section class="wk-grp" aria-labelledby="${id}"><h2 id="${id}">${title} <span class="wk-n">${list.length}</span></h2>
<ul class="wk-list">${list.length ? list.map(row).join('') : `<li class="wk-empty muted">${empty}</li>`}</ul></section>`;

  const fixed = new Set(B.review.filter(i => i.source === 'fixed').map(i => i.task.id)), open = v.open.filter(t => !fixed.has(t.id)), nO = open.length;
  const later = [...B.hand.filter(i => i.checking).map(i => ({ href: i.href, title: `${i.title}, ${i.name}`, detail: 'Halberd is checking the repair. Nothing to do until it has read enough hours.' })), ...v.followups.filter(f => !f.subject), ...B.info.map(i => ({ ...i, detail: i.fact }))];
  const tLead = `${B.counts.total ? `<span data-inbox="${countsText(B.counts)}">${countsText(B.counts)}</span>` : 'Nothing needs you'}. ${nO ? words(nO, true) : 'No'} ${nO === 1 ? 'task is' : 'tasks are'} open.`;
  page(`${pageHead({ title: 'Tasks', lead: tLead, sub: 'Everything that needs a person, once each. George suggests what to do; a person approves, owns and closes each task. Nothing here is sent to a machine.',
    actions: '<button type="button" class="btn" id="wkAddBtn" aria-expanded="false" aria-controls="wkAdd">Add a task</button>' })}
<form id="wkAdd" class="wk-add" hidden><label>What needs doing <input name="title" maxlength="160" required autocomplete="off"></label>
<label>Owner <input name="owner" maxlength="80" autocomplete="off" placeholder="Name or team"></label><label>Due <input name="due" type="date"></label>
<label>About <select name="href"><option value="">The whole site</option>${assetOpts}</select></label><div class="row"><button type="submit">Add task</button><button type="button" class="secondary" id="wkCancel">Cancel</button></div></form>
${kit.agentOff ? '<p class="muted small">George is paused, so no new tasks are suggested. Tasks people added still show.</p>' : ''}
${group('wkAction', 'To act on', B.action, itemRow, 'Nothing to act on now.')}
${group('wkReview', 'To review', B.review, itemRow, 'Nothing to review.')}
${group('wkApprove', 'To approve', B.approval, itemRow, 'Nothing else suggested. What George suggests about a problem stands with the problem, above.')}
${known.length ? group('wkKnown', 'Already known or decided', known, knownRow, '') : ''}
${group('wkOpen', 'Open', open, taskRow, 'No open tasks. Approve something above, or add a task.')}
${group('wkFollow', 'When there is time', later, followRow, 'Nothing here: no repair being checked, no hour without a reason and no investigation left for a week.')}
${group('wkDone', 'Done', v.done, doneRow, 'Nothing closed yet.')}
<p class="small muted">Who made each task is shown on it: "Suggested by George" for a suggestion someone approved, "Assigned by" for a task a person added. The robot work log, what each robot was asked to do, is under <a href="#/worklog">Fleet, Work log</a>.</p>`, 'tasks', 'wide');

  const addBtn = document.getElementById('wkAddBtn'), form = document.getElementById('wkAdd');
  const toggle = open => { form.hidden = !open; addBtn.setAttribute('aria-expanded', String(open)); if (open) form.title.focus(); };
  addBtn.onclick = () => toggle(form.hidden);
  document.getElementById('wkCancel').onclick = () => { toggle(false); addBtn.focus(); };
  const redraw = () => workPage({ state, page, pageHead, say, saveList, myName, kit, rows, box, words, busy });
  form.onsubmit = e => { e.preventDefault(); const f = new FormData(form);
    busy(form.querySelector('[type=submit]'), async () => {
      try { await save(addTask(items(), { title: f.get('title'), owner: f.get('owner'), due: f.get('due'), href: f.get('href') || null }, { by: who, now: nowS() }), `Added the task ${String(f.get('title')).trim().slice(0, 80)}`); }
      catch (x) { say(x.message, true); return; }
      say('Task added.'); redraw(); }); };
  document.querySelectorAll('[data-approve]').forEach(el => el.onsubmit = e => { e.preventDefault(); const i = wait[+el.dataset.approve], f = new FormData(el);
    busy(el.querySelector('[type=submit]'), async () => { const got = await takeOn(state.data, i, { by: who, owner: f.get('owner'), due: f.get('due') }); if (!got) return;
      say(got.wrong ? 'Saved. It is closed, with your reason.' : 'Approved. It is now an open task.'); redraw(); }); });
  document.querySelectorAll('[data-dismiss]').forEach(el => el.onclick = () => { const k = +el.dataset.dismiss, i = wait[k], box = el.closest('.wk-acts');
    box.outerHTML = `<div class="wk-acts">${reasonForm(k)}</div>`;
    bindReason(document.querySelector(`[data-item="${CSS.escape(i.id)}"]`), async reason => { await save(dismiss(items(), i.suggestion, { by: who, now: nowS(), reason }), `Dismissed George's suggestion: ${i.title} (${reason})`.slice(0, 120));
      say('Dismissed. George will not suggest it again for a month while it stays the same.'); redraw(); }, () => { redraw(); document.querySelector(`[data-dismiss="${k}"]`)?.focus(); }); });
  document.querySelectorAll('[data-back]').forEach(el => el.onclick = () => { const t = items().find(i => i.id === el.dataset.back);
    busy(el, async () => { await save(takeBack(items(), t.issue), `Put back: ${t.title}`.slice(0, 120)); say('Put back. It needs someone again.'); redraw(); }); });
  document.querySelectorAll('[data-close]').forEach(el => el.onclick = async () => { const t = items().find(i => i.id === el.dataset.close);
    const done = await finishTask(t, () => busy(el, async () => { await save(closeTask(items(), t.id, { by: who, now: nowS() }), `Closed the task ${t.title}`.slice(0, 120)); say('Marked done.'); }));
    if (done) redraw(); else el.focus(); });
  document.querySelectorAll('[data-reopen]').forEach(el => el.onclick = () => { const t = items().find(i => i.id === el.dataset.reopen);
    busy(el, async () => { await save(reopenTask(items(), t.id), `Reopened the task ${t.title}`.slice(0, 120)); say('Reopened.'); redraw(); }); });
}

// What George suggests for one robot or machine (its record's Machine view): the site's suggestions about it and its own
// Watch and Act now findings, with the same keys as on Tasks, so a decision taken on either page holds on both.
// id: the asset's id (a robot's serial, "m:" and a machine's id). Returns the suggestions still waiting and its open tasks.
export function assetSuggestions(kit, items, id) {
  if (!id) return { pending: [], open: [] };
  const on = kit.agentOff ? {} : { suggestions: suggestionsFrom(kit.list), checks: checkSuggestions([...kit.all.rows, ...kit.all.machines].find(r => r.id === id), ['watch', 'act']) };
  return workOn(id, { items, ...on, now: nowS() });
}
