// Tasks: what the Tasks page and the other pages share. The list of work, the count in the menu, and taking a problem on, the
// same way from every page. The working-out is in engine/work.js and engine/inbox.js; the page itself is tasks-page.js, which
// loads when it is opened. George only suggests: approving makes a task for a person, nothing is sent to a machine. Stored in
// the site settings as `work` (in this browser for the demo), with every change in the activity log.
import { matchProblem, matchDecision } from './engine/factnotes.js';
import { findingHref, issueKey } from './engine/steps.js';
import { suggestionsFrom, checkSuggestions, followupsFrom, workView, workOn } from './engine/work.js';
import { takeUp, countsText } from './engine/inbox.js';
import { saveLists } from './data.js';

const nowS = () => Math.floor(Date.now() / 1000);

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
// first whether it is real (repair.js), and both are saved as one change. Resolves { task, undo }, { wrong: true, undo } when it
// is no problem after all, or null when the question was left. undo() takes back the task and the answer together, and throws
// when that can't be saved. answer: what they already said ("wrong" from "Not a problem"); when the finding was answered
// before, { answered: true }, and its own page has what can still be done.
export async function takeOn(data, item, { by, owner = '', due = '', action = null, answer = '' }) {
  const problem = item.suggestion ? item.suggestion.issue : item.id;
  const said = findingHref(problem) ? await (await import('./repair.js')).askReal({ ...item, id: problem, ...(action != null && { next: action }) }, answer, { owner, due }) : {};
  if (!said || said.answered) return said;
  const title = item.name ? `${item.title}, ${item.name}` : item.title, robot = /^([A-Za-z0-9._-]{1,60}):/.exec(findingHref(problem) ? problem : '')?.[1];
  const work = said.wrong ? null : takeUp(data.settings.work || [], item, { by, now: nowS(), owner: said.owner || owner, due: said.due || due, action });
  // The answered finding's entry as it was, if there was one: what undo puts back.
  const answered = said.findings?.[0].id, before = (data.settings.findings || []).find(x => x.id === answered);
  const subject = robot && robot !== 'm' ? `robot:${robot}` : null, log = what => `${what}: ${title}`.slice(0, 120);
  await saveLists(data, { ...(said.findings && { findings: said.findings }), ...(work && { work }) }, log(said.wrong ? 'Not a problem' : said.findings ? 'Confirmed and approved' : item.suggestion ? 'Approved' : 'Took on'), subject);
  const undo = () => saveLists(data, {
    ...(work && { work: (data.settings.work || []).filter(t => t.id !== work[0].id) }),
    ...(answered && { findings: (data.settings.findings || []).flatMap(x => x.id !== answered ? [x] : before ? [before] : []) }),
  }, log(work ? 'Took back the task' : 'Took back the answer'), subject);
  return said.wrong ? { wrong: true, undo } : { task: work[0], undo };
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
export const leads = t => /^#\/finding\//.test(t.href || '') ? t.href : findingHref(t.issue) || t.href;

// Finishing a task made for a robot's problem asks what was done (repair.js), so Halberd can check it; any other task just
// closes. Resolves false when the question was left.
export async function finishTask(t, close) {
  if (!findingHref(t.issue)) { await close(); return true; }
  const is = issueKey(t.issue), cut = is.lastIndexOf(':'), { askRepair } = await import('./repair.js');
  return !!await askRepair({ title: t.title, serial: is.slice(0, cut), checks: [is.slice(cut + 1)], nothing: true, ok: 'Mark done' });
}

// What George suggests for one robot or machine (its record's Machine view): the site's suggestions about it and its own
// Watch and Act now findings, with the same keys as on Tasks, so a decision taken on either page holds on both.
// id: the asset's id (a robot's serial, "m:" and a machine's id). Returns the suggestions still waiting and its open tasks.
export function assetSuggestions(kit, items, id) {
  if (!id) return { pending: [], open: [] };
  const on = kit.agentOff ? {} : { suggestions: suggestionsFrom(kit.list), checks: checkSuggestions([...kit.all.rows, ...kit.all.machines].find(r => r.id === id), ['watch', 'act']) };
  return workOn(id, { items, ...on, now: nowS() });
}
