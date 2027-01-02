// Tasks: what the Tasks page and the other pages share. The list of work, the count in the menu, and taking a problem on, the
// same way from every page. The working-out is in engine/work.js and engine/inbox.js; the page itself is tasks-page.js, which
// loads when it is opened. George only suggests: approving makes a task for a person, nothing is sent to a machine. Stored in
// the site settings as `work` (in this browser for the demo), with every change in the activity log.
import { matchProblem, matchDecision } from './engine/factnotes.js';
import { findingHref, issueKey } from './engine/steps.js';
import { suggestionsFrom, checkSuggestions, followupsFrom, workView, workOn, closeTask, openFor } from './engine/work.js';
import { nextStep, mayApprove } from './limit.js';
import { takeUp, settle, countsText, currentWork } from './engine/inbox.js';
import { saveList, saveLists } from './data.js';
import { esc, plain } from './api.js';

const nowS = () => Math.floor(Date.now() / 1000);

// Investigations kept in this browser by George's page, with when each was last touched (seconds).
function investigations(siteKey) {
  try {
    const all = JSON.parse(localStorage.getItem(`hb-threads:${siteKey}`)) || {};
    return Object.entries(all).filter(([id, t]) => id !== 'main' && t && !t.closed)
      .map(([id, t]) => ({ id, title: t.title, at: Math.floor(Math.max(t.at || 0, ...(t.turns || []).map(x => x.at || 0)) / 1000) }));
  } catch { return []; }
}

const stillOpen = (kit, list) => { const no = new Set(kit.closed().map(issueKey)); return list.filter(s => !no.has(issueKey(s.issue))); };
// What George suggests: the site's insights (lines short, Act now findings, orders that will be late, spare time), then the
// robots' Watch findings to make three, so Tasks and the shift note on George's page always show the same jobs. Nothing while
// George is off.
// facts: the site's factory notes. A suggestion on the same robot as an open known problem, with a word in common,
// carries that note as `known` (engine/factnotes.js matchProblem), so it is shown as already known. One that a decision
// still in force covers carries it as `decided` (matchDecision) and is held back the same way until the review date.
// One about a problem somebody closed as no problem is left out here and on the problem's own record (stillOpen).
export function jobSuggestions(kit, facts = []) {
  if (kit.agentOff) return [];
  const sugg = stillOpen(kit, suggestionsFrom(kit.list));
  const watch = stillOpen(kit, (kit.actx?.rows || []).flatMap(r => checkSuggestions(r)));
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
// Until everything the inbox is made from has loaded (app.js) the menu gives no number, as it would change under the reader, and
// a page that lists what there is so far says so (soFar).
export const inboxRead = { whole: () => false, tell: () => {} };   // tell: the menu's own numbers, page by page (workspace-bar.js)
// A page that can't say yet marks itself [data-redraw], and is drawn again then.
export const soFar = () => inboxRead.whole() ? '' : '<span data-sofar> so far</span>';
export function markWaiting(c) {
  const el = document.getElementById('railTasksN');
  if (!el) return;
  inboxRead.tell(inboxRead.whole() ? c.pages : null);
  const NAME = __WORKSPACES__ ? 'Inbox' : 'Tasks';
  if (__WORKSPACES__ && document.body.classList.contains('choosing')) return;   // the choice of workspace counts nothing
  if (!inboxRead.whole()) { el.hidden = true; el.textContent = ''; el.closest('a')?.setAttribute('aria-label', NAME); return; }
  el.hidden = !c.total; el.textContent = c.total ? String(c.total) : '';
  el.closest('a')?.setAttribute('aria-label', c.total ? `${NAME}: ${countsText(c)}` : NAME);
}

// Someone takes on an item of the inbox, from any page: one task for it, saved at once. A problem nobody has confirmed yet asks
// first whether it is real (repair.js), and both are saved as one change. Resolves { task, undo }, { wrong: true, undo } when it
// is no problem after all, or null when the question was left. undo() takes back the task and the answer together, and throws
// when that can't be saved. answer: what they already said ("wrong" from "Not a problem"). asked: the press was for the
// question. With nothing left to ask either saves nothing and gives { past: true }, with who answered it before (by), if anyone
// did. sure: told when nothing is left to ask and the saving starts, for a page that shows the yes at once. { past: true } too when someone already has a task for it: there is never a second one.
export async function takeOn(data, item, { by, owner = '', due = '', action = null, answer = '', asked = false, sure = null }) {
  const s = item.suggestion, problem = s ? s.issue : item.id, yes = mayApprove(data);
  if (!yes && (s || findingHref(problem))) owner = by;   // a technician takes a repair on, and gives it to nobody else
  const said = findingHref(problem) ? await (await import('./repair.js')).askReal({ ...item, id: problem, next: action ?? (s?.action || item.next) }, answer, { owner, due }) : {};
  if (!said || said.past) return said;
  if (asked && !said.answer) return { ...said, past: true };
  const title = item.name ? `${item.title}, ${item.name}` : item.title, robot = /^([A-Za-z0-9._-]{1,60}):/.exec(findingHref(problem) ? problem : '')?.[1];
  let task, answered, before;   // the finding's id, and its entry as it was, if there was one: what undo puts back
  const subject = robot && robot !== 'm' ? `robot:${robot}` : null, log = what => `${what}: ${title}`.slice(0, 120);
  const save = (...change) => saveLists(data, ...change);
  const records = findingHref(problem) ? (await import('./findings.js')).siteFindings().list : [];
  sure?.(said);
  // Worked out from what stands when its turn comes: by then someone may have answered, or taken it on.
  const saved = await save(now => {
    const findings = said.answer?.(now.findings || []), work = now.work || []; answered = findings?.[0].id; before = (now.findings || []).find(x => x.id === answered);
    if (before?.answer || (!said.wrong && openFor(currentWork(records, work), { issue: problem, key: s?.key }))) return null;
    const next = said.wrong ? null : takeUp(work, item, { by, now: nowS(), owner: said.owner || owner, due: said.due || due, action, eur: said.eur }); task = next?.[0];
    return { ...(findings && { findings }), ...(next && { work: next }) };
  }, log(said.wrong ? 'Not a problem' : said.answer ? yes ? 'Confirmed and approved' : 'Confirmed and took on' : item.suggestion && yes ? 'Approved' : 'Took on'), subject);
  if (!saved) return { past: true, by: before?.by };
  await said.keep?.(task ? `task:${task.id}` : `finding:${answered}`);   // the yes or no, kept once it is done
  const undo = () => save(now => ({
    ...(task && { work: (now.work || []).filter(t => t.id !== task.id) }),
    ...(answered && { findings: (now.findings || []).flatMap(x => x.id !== answered ? [x] : before ? [before] : []) }),
  }), log(task ? 'Took back the task' : 'Took back the answer'), subject);
  return said.wrong ? { wrong: true, undo } : { task, undo };
}
// A suggestion as an item of the inbox, for pages that list suggestions.
export const itemOf = s => ({ id: s.issue || s.key, title: s.says || s.title, name: s.says ? s.name : '', next: s.action, fact: s.detail, href: findingHref(s.issue) || s.href, suggestion: s });

// Why a suggestion is dismissed: asked the same way on the floor and on Tasks. k: a number that makes its fields its own.
export const reasonForm = k => `<form class="nysform"><fieldset><legend class="small">Why dismiss it?</legend>${['Already handled', 'Not a problem here', 'Not now'].map((w, j) => `<label class="nysr"><input type="radio" name="nysR${k}" value="${w}"${j ? '' : ' checked'}> ${w}</label>`).join('')}
<label class="nysr"><input type="radio" name="nysR${k}" value=""> Something else</label><input class="nysother" maxlength="160" aria-label="Your reason" placeholder="Your reason"></fieldset><div class="nysact"><button type="submit" class="secondary nysno">Dismiss</button><button type="button" class="quiet nyscancel">Cancel</button></div></form>`;
export function bindReason(el, save, cancel) {
  const f = el.querySelector('.nysform'), go = f.querySelector('.nysno'); f.querySelector('input').focus();
  f.onsubmit = async e => { e.preventDefault(); go.disabled = true; try { await save(f.querySelector('input[type=radio]:checked')?.value || f.querySelector('.nysother').value.trim() || 'No reason given'); } finally { go.disabled = false; } };
  f.querySelector('.nyscancel').onclick = cancel;
}

// Which page someone is on: the address without its query, so another lens or another robot on the map is still the same page.
export const where = () => location.hash.split('?')[0];

// Where a task or a suggestion leads: to its finding when it is about a problem Halberd found, else to what it names.
export const leads = t => /^#\/finding\//.test(t.href || '') ? t.href : findingHref(t.issue) || t.href;

// Finishing a task made for a robot's problem asks what was done (repair.js), so Halberd can check it; any other task just
// closes. Resolves false when the question was left, 'past' when it was closed meanwhile, else true, or what the question saved ({ nothing: true } for no repair).
export async function finishTask(t, close) {
  if (!findingHref(t.issue)) return await close() || 'past';
  const is = issueKey(t.issue), cut = is.lastIndexOf(':'), { askRepair } = await import('./repair.js');
  return await askRepair({ title: t.title, serial: is.slice(0, cut), checks: [is.slice(cut + 1)], nothing: true, task: t.id, ok: 'Mark done' }) || false;
}

// What George suggests for one robot or machine (its record's Machine view): the site's suggestions about it and its own
// Watch and Act now findings, with the same keys as on Tasks, so a decision taken on either page holds on both.
// id: the asset's id (a robot's serial, "m:" and a machine's id). Returns the suggestions still waiting and its open tasks.
export function assetSuggestions(kit, items, id) {
  if (!id) return { pending: [], open: [] };
  const on = kit.agentOff ? {} : { suggestions: stillOpen(kit, suggestionsFrom(kit.list)), checks: stillOpen(kit, checkSuggestions([...kit.all.rows, ...kit.all.machines].find(r => r.id === id), ['watch', 'act'])) };
  return workOn(id, { items, ...on, now: nowS() });
}

// The next step (engine/nextstep.js) as its buttons, the same on every page: the main one (.nstep), then the quiet ones beside
// it. id: the item's. quiet: the main one is secondary, for lists. Nothing to press is said, not drawn as a button.
export function stepHtml(step, id, { quiet = false, more = true } = {}) {
  const one = (s, cls) => { const at = `data-next="${s.do}" data-item="${esc(id)}"`; return s.href ? `<a class="btn ${cls}" href="${esc(s.href)}" ${at}>${esc(s.text)}</a>` : `<button type="button" class="${cls}" ${at}>${esc(s.text)}</button>`; };
  return (step.do ? one(step, quiet ? 'secondary nstep' : 'nstep') : `<p class="nstep nwait" role="status">${esc(step.text)}</p>`) + (more ? step.more.map(m => one(m, 'quiet nmore')).join('') : '');
}

// One step at a time. A double click's second click is dropped while a step runs and just after, so it can't answer the
// question or press the button that has taken the first one's place.
let running = false, ended = 0;
addEventListener('click', e => { if (e.detail > 1 && (running || Date.now() - ended < 500)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

// Carries out a step's press on an item of the inbox. what: its data-next. button: the one pressed, held until this settles.
// Resolves { did, text, undo?, task? } for the page to say and redraw: a task was made (task: its id), it was closed as no problem
// (wrong), a repair was recorded, nothing was done, a task or a line was closed, or the button was behind (settled): the item is
// gone or no longer asks for this, and nothing is saved. null when a question was left or another step is running. Rejects with
// words fit to show, having changed nothing. 'dismiss', 'again' and 'open' are the caller's to handle and resolve null. Bind
// button[data-next], since links carry data-next too, and give nextStep the href of the record it is about. item: null when the
// page's list no longer has it. answer: "wrong" from a press on "Not a problem".
export const PAST = { did: 'settled', text: 'This has changed since the page was drawn. Nothing was saved.' };
export async function runStep(data, item, what, { by, owner = '', due = '', action = null, answer = '', button = null, sure = null } = {}) {
  if (running) return null;
  const now = item && nextStep(item), has = [now, ...(now?.more || [])].some(s => s?.do === what), on = button?.dataset.item;
  if (!(has || (item && what === 'answer')) || (on && on !== item.id) || (item.task && !(data.settings.work || []).some(x => x.id === item.task.id && x.state === 'open'))) return PAST;
  running = true; button?.setAttribute('aria-busy', 'true'); button?.setAttribute('aria-disabled', 'true');   // not `disabled`, so a question can give focus back
  const t = item.task, title = item.name ? `${item.title}, ${item.name}` : item.title;
  const save = (change, note, subject = null) => saveList(data, 'work', change, note.slice(0, 120), subject);
  try {
    if (__WORKSPACES__ && item.source === 'job') { const { approveJob } = await import('./engine/jobs.js');
      return await save(l => l.some(x => x.id === t.id && x.waits) ? approveJob(l, t.id, { by, now: nowS() }) : null, `Approved: ${t.title}`) ? { did: 'approved', text: `Approved: ${t.title}` } : PAST; }
    if (what === 'answer' || what === 'approve' || what === 'take') {
      const got = await takeOn(data, item, { by, owner, due, action, answer, asked: what === 'answer', sure });
      if (!got) return null;
      if (got.past) return got.by ? { did: 'settled', text: 'Someone has already answered this. Its page shows what can still be done.' } : PAST;
      if (got.wrong) return { did: 'wrong', text: 'Saved. It is closed, with your reason.', undo: got.undo };
      return { did: 'task', text: `Task made: ${got.task.title}`, task: got.task.id, undo: got.undo };
    }
    if (what === 'record' || what === 'done' || what === 'close') {
      const close = () => save(l => l.some(x => x.id === t.id && x.state === 'open') ? closeTask(l, t.id, { by, now: nowS() }) : null, `Closed the task ${t.title}${what === 'close' ? ': the readings no longer show it' : ''}`);
      const got = what === 'done' ? await close() || 'past' : await finishTask(t, close);   // "Mark done" asks about no repair
      if (!got) return null;
      if (got === 'past') return PAST;
      if (got.nothing) return { did: 'nothing', text: '' };   // the question has said what happened, as it has for a repair
      return got === true ? { did: 'closed', text: `Closed: ${t.title}` } : { did: what === 'record' ? 'repair' : 'closed', text: '' };
    }
    if (what === 'settle') {
      return await save(l => settle(l, item, { by, now: nowS() }), `Done: ${title}`, item.source === 'order' ? `job:${item.id.slice(6)}` : null) ? { did: 'closed', text: `Done: ${title}` } : PAST;
    }
    return null;
  } catch (e) { throw plain(e); }
  finally { running = false; ended = Date.now(); button?.removeAttribute('aria-busy'); button?.removeAttribute('aria-disabled'); }
}
