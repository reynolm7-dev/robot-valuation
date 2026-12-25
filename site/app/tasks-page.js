// The Tasks page (#/tasks), loaded when it is first opened: everything in the inbox that needs a person, the open tasks and
// what was done. What other pages share with it (taking on a problem, the count in the menu) is in work-page.js.
import { findingHref, isFinding, issueKey } from './engine/steps.js';
import { dismiss, addTask, takeBack, reopenTask, openFor, madeBy, named } from './engine/work.js';
import { countsText, settle, findItem, itemFor } from './engine/inbox.js';
import { nextStep } from './engine/nextstep.js';
import { mkSvg } from './marks.js';
import { esc, when } from './api.js';
import { ifHere } from './command.js';
import { markWaiting, reasonForm, bindReason, leads, stepHtml, runStep, PAST } from './work-page.js';

// A YYYY-MM-DD date as "14 January 2027".
const longDay = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const nowS = () => Math.floor(Date.now() / 1000);
const dueText = d => { if (!d) return ''; const t = Date.parse(`${d}T23:59:59`), late = t < Date.now();
  return `<span class="${late ? 'wk-late' : ''}">Due ${esc(new Date(`${d}T12:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }))}${late ? ', late' : ''}</span>`; };

export function workPage({ state, page, pageHead, words = n => String(n), say, saveList, myName, kit, rows, box, busy }) {
  const B = box(kit), v = B.view, wait = [...B.action, ...B.review, ...B.approval];
  markWaiting(B.counts);
  const items = () => state.data.settings.work || [];
  const save = (change, note, subject) => saveList(state.data, 'work', change, note.slice(0, 120), subject);   // change: the list as it stands, to the new one
  const who = myName();
  const assetOpts = rows.map(r => `<option value="${esc(r.href || '')}">${esc(r.name)}</option>`).join('');

  const SAY = { crit: 'Act now', warn: 'Watch', attn: 'Due soon' };
  // A problem someone already wrote about in the factory notes carries the note where it stands, not a second time below.
  const noteOn = new Map(v.known.filter(s => s.issue).map(s => [issueKey(s.issue), s])), listed = new Set([...wait, ...B.hand].map(i => i.id)), known = v.known.filter(s => !s.issue || !listed.has(issueKey(s.issue)));
  const noteLine = i => { const s = noteOn.get(i.id), n = s && (s.known || s.decided); return n ? `<p class="small muted">${s.known ? 'In your factory notes' : 'Decided in your factory notes'}: "${esc(n.text)}"${n.by ? ` (${esc(n.by)})` : ''}. <a href="#/notes">Open notes</a></p>` : ''; };
  // A button from stepHtml that closes a task carries [data-close] too.
  const closes = (html, id) => html.replace('<button ', `<button data-close="${esc(id)}" `);
  // The next step (engine/nextstep.js), on a secondary button. To approve or make a task it opens the owner and due form; an
  // order or a line leads to its page and can still be made a task.
  const approveForm = (i, k, s, cls) => `<details class="wk-approve"><summary class="btn small ${cls}" data-next="${s.do}" data-item="${esc(i.id)}">${esc(s.text)}</summary>
<form data-approve="${k}" class="wk-form"><label>Owner <input name="owner" maxlength="80" autocomplete="off" placeholder="Name or team"></label><label>Due <input name="due" type="date"></label><button type="submit" class="small">Make it a task</button></form></details>`;
  const stepOf = (i, k) => { const step = nextStep(i), take = step.more.find(m => m.do === 'take');
    if (step.do === 'approve' || step.do === 'take') return approveForm(i, k, step, 'secondary nstep');
    const main = stepHtml(step, i.id, { quiet: true, more: false });
    return i.source === 'fixed' ? closes(main, i.task.id) : main + (take ? approveForm(i, k, take, 'quiet nmore') : ''); };
  const itemRow = i => { const k = wait.indexOf(i), title = esc(i.name ? `${i.title}, ${i.name}` : i.title), href = i.href && esc(i.href);
    return `<li class="wk-row" data-item="${esc(i.id)}"><div class="wk-main"><p class="wk-t">${SAY[i.sev] ? `${mkSvg(i.sev)}<span class="vh">${SAY[i.sev]}: </span>` : ''}${href ? `<a href="${href}">${title}</a>` : title}</p>
${i.source === 'fixed' ? '' : i.suggestion?.action || i.next ? `<p class="small">${esc(i.suggestion?.action || i.next)}</p>` : ''}${i.fact ? `<p class="small muted">${esc(i.fact)}${i.source === 'george' ? ' Suggested by George.' : ''}</p>` : ''}${noteLine(i)}</div>
<div class="wk-acts">${stepOf(i, k)}${i.source === 'fixed' ? '' : i.source === 'george' ? `<button type="button" class="quiet small" data-dismiss="${k}">Dismiss</button>` : isFinding(i) ? `<button type="button" class="quiet small" data-no="${k}">Not a problem</button>` : `<button type="button" class="quiet small" data-settle="${k}">Done</button>`}</div></li>`; };
  // An open task goes by its item's id (itemFor), so the focus can follow a problem from waiting to open. One about a finding
  // asks for the repair to be recorded; any other is marked done.
  const taskStep = t => { const i = itemFor(B, t); return closes(stepHtml(nextStep(i), i.id, { quiet: true, more: false }), t.id); };
  const taskRow = t => `<li class="wk-row"><div class="wk-main"><p class="wk-t">${leads(t) ? `<a href="${esc(leads(t))}">${esc(t.title)}</a>` : esc(t.title)}</p>
${t.action ? `<p class="small">${esc(t.action)}</p>` : ''}<p class="small muted">${esc(madeBy(t))}, ${esc(when(t.at * 1000))}. ${t.owner ? `Owner: ${esc(t.owner)}.` : 'No owner yet.'} ${dueText(t.due)}</p></div>
<div class="wk-acts">${taskStep(t)}${t.issue ? `<button type="button" class="quiet small" data-back="${esc(t.id)}">Put back</button>` : ''}</div></li>`;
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
  const group = (id, title, list, row, empty) => `<section class="wk-grp" aria-labelledby="${id}"><h2 id="${id}" tabindex="-1">${title} <span class="wk-n">${list.length}</span></h2>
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
  const redraw = ifHere(() => workPage({ state, page, pageHead, say, saveList, myName, kit, rows, box, words, busy }));   // not over a page opened while a save was under way
  // After a step: the same item's new button if it is still listed (or the task just made of it), else the group's heading.
  // Focus waits for the page's windows to be drawn (app.js frameSections), as moving a button there would drop it.
  const after = (id, group, task) => { redraw(); queueMicrotask(() => (document.querySelector(`.wk-list .nstep[data-item="${CSS.escape(id)}"]`) || (task && document.querySelector(`[data-close="${CSS.escape(task)}"]`)) || document.querySelector(`#${group} h2`))?.focus()); };
  const groupOf = el => el.closest('.wk-grp [id]').id;   // the window the row is in, named for its heading
  form.onsubmit = e => { e.preventDefault(); const f = new FormData(form);
    busy(form.querySelector('[type=submit]'), async () => {
      try { await save(l => addTask(l, { title: f.get('title'), owner: f.get('owner'), due: f.get('due'), href: f.get('href') || null }, { by: who, now: nowS() }), `Added the task ${String(f.get('title')).trim().slice(0, 80)}`); }
      catch (x) { say(x.message, true); return; }
      say('Task added.'); redraw(); }); };
  // Every press that takes something on or finishes it (work-page.js runStep), on the item as it stands at the press.
  const press = async (button, id, what, more) => { const group = groupOf(button), B = box(kit), t = button.dataset.close && items().find(x => x.id === button.dataset.close);
    let got; try { got = await runStep(state.data, t ? itemFor(B, t) : findItem(B, id), what, { by: who, button, ...more }); } catch (x) { say(x.message, true); return; }
    if (!got) return;
    const known = more?.answer && got.did === 'settled' && findItem(B, id); if (known) { location.hash = known.href; return; }   // answered before: closed on its own page
    if (got.text) say(got.text);
    after(id, group, got.task); };
  document.querySelectorAll('[data-approve]').forEach(el => el.onsubmit = e => { e.preventDefault(); const f = new FormData(el);
    press(el.querySelector('[type=submit]'), wait[+el.dataset.approve].id, el.closest('details').querySelector('summary').dataset.next, { owner: f.get('owner'), due: f.get('due') }); });
  document.querySelectorAll('.wk-list button[data-next]').forEach(el => el.onclick = () => press(el, el.dataset.item, el.dataset.next));
  document.querySelectorAll('[data-dismiss]').forEach(el => el.onclick = () => { const k = +el.dataset.dismiss, i = wait[k], box = el.closest('.wk-acts');
    box.outerHTML = `<div class="wk-acts">${reasonForm(k)}</div>`;
    bindReason(document.querySelector(`[data-item="${CSS.escape(i.id)}"]`), reason => busy(null, async () => { await save(l => dismiss(l, i.suggestion, { by: who, now: nowS(), reason }), `Dismissed George's suggestion: ${i.title} (${reason})`);
      say('Dismissed. George will not suggest it again for a month while it stays the same.'); redraw(); }), () => { redraw(); document.querySelector(`[data-dismiss="${k}"]`)?.focus(); }); });
  // A listed problem leaves when it is answered, an order, a line or a service when it is dealt with; only George's own suggestions
  // can be dismissed, because dismissing one says nothing about a problem.
  document.querySelectorAll('[data-no]').forEach(el => el.onclick = () => press(el, wait[+el.dataset.no].id, 'answer', { answer: 'wrong' }));
  document.querySelectorAll('[data-settle]').forEach(el => el.onclick = () => { const i = wait[+el.dataset.settle];
    busy(el, async () => { const done = await save(l => settle(l, i, { by: who, now: nowS() }), `Done: ${i.title}${i.name ? `, ${i.name}` : ''}`, i.source === 'order' ? `job:${i.id.slice(6)}` : null); say(done ? 'Marked done.' : PAST.text); redraw(); }); });
  document.querySelectorAll('[data-back]').forEach(el => el.onclick = () => { const t = items().find(i => i.id === el.dataset.back);
    busy(el, async () => { const back = t && await save(l => { const left = takeBack(l, t.issue); return left.length < l.length ? left : null; }, `Put back: ${t.title}`); say(back ? 'Put back. It needs someone again.' : PAST.text); redraw(); }); });
  document.querySelectorAll('[data-reopen]').forEach(el => el.onclick = () => { const t = items().find(i => i.id === el.dataset.reopen);
    busy(el, async () => { const back = t && await save(l => reopenTask(l, t.id), `Reopened the task ${t.title}`), has = !back && t && openFor(items(), t);
      say(back ? 'Reopened.' : has ? 'Not reopened. There is already an open task for this, under Open.' : PAST.text); redraw();
      if (has) queueMicrotask(() => document.querySelector(`[data-close="${CSS.escape(has.id)}"]`)?.focus()); }); });
}
