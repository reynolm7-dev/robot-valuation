// The Tasks page (#/tasks), loaded when it is first opened: everything in the inbox that needs a person, the open tasks and
// what was done. What other pages share with it (taking on a problem, the count in the menu) is in work-page.js. A task is a job
// with a stage (engine/jobs.js): what it shows of one, and the filter, are in job-view.js.
import { findingHref, isFinding, issueKey, areaOf } from './engine/steps.js';
import { dismiss, addTask, takeBack, reopenTask, openFor, madeBy, named } from './engine/work.js';
import { countsText, settle, findItem, itemFor } from './engine/inbox.js';
import { nextStep, mayApprove, mayWork } from './limit.js';
import { isRepair } from './engine/acts.js';
import { mkSvg } from './marks.js';
import { esc, when } from './api.js';
import { ifHere, undoBar } from './command.js';
import { undoOf } from './engine/inbox-groups.js';
import { inboxView, bindInbox, inboxAddress } from './inbox-view.js';
import { markWaiting, soFar, reasonForm, bindReason, leads, stepHtml, runStep, PAST } from './work-page.js';
import { setDetail, approveJob, startJob, checkJob, tickStep, stageNote, byReadings, verdictOf, keepVerdicts, stepsLeft, filterKeys, parseFilter, filterQuery, passes } from './engine/jobs.js';
import { stageLine, jobBlock, startedLine, detailFields, readDetail, filterBar } from './job-view.js';

// A YYYY-MM-DD date as "14 January 2027".
const longDay = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const nowS = () => Math.floor(Date.now() / 1000);
const dueText = d => { if (!d) return ''; const t = Date.parse(`${d}T23:59:59`), late = t < Date.now();
  return `<span class="${late ? 'wk-late' : ''}">Due ${esc(new Date(`${d}T12:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }))}${late ? ', late' : ''}</span>`; };

// The findings record, which says whether a repair held. It is asked for only when a finished task waits on it.
let record = null, asking = null;

export function workPage({ state, page, pageHead, words = n => String(n), say, saveList, myName, kit, rows, box, busy }) {
  const B = box(kit), v = B.view, wait = [...B.action, ...B.review, ...B.approval];
  markWaiting(B.counts);
  // Where each robot's loaded readings start: a real site loads only its latest weeks, and a repair from before them is not
  // judged from them. What the readings say is the findings record's answer (engine/jobs.js verdictOf).
  const starts = new Map((state.robots || []).filter(r => r.hours.length).map(r => [r.serial, r.hours.reduce((n, h) => Math.min(n, Date.parse(h.periodFrom) / 1000), Infinity)]));
  const since = id => starts.get(id) ?? null, found = record?.siteFindings().list || null;
  const read = { since, stopsSince: found ? record.stopsSince() : null };
  const verdict = t => found && t.state === 'done' && byReadings(t) ? verdictOf(t, found, read) || 'unknown' : null;
  // What the readings have completed is written down in whatever this page saves next.
  const kept = list => found ? keepVerdicts(list, found, read) : list;
  const items = () => kept(state.data.settings.work || []);
  const save = (change, note, subject) => { if (__WORKSPACES__) document.getElementById('undoBar')?.remove(); return saveList(state.data, 'work', l => change(kept(l)), note.slice(0, 120), subject); };   // an Undo for what came before would take back only half. change: the list as it stands, to the new one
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
<form data-approve="${k}" class="wk-form"><label>Owner <input name="owner" maxlength="80" autocomplete="off" placeholder="Name or team"${s.do === 'approve' && !mayApprove() ? ` value="${esc(who)}" readonly` : ''}></label><label>Due <input name="due" type="date"></label><button type="submit" class="small">Make it a task</button></form></details>`;
  const stepOf = (i, k) => { if (i.source === 'fixed' && (i.task.waits || (i.task.inOrder && stepsLeft(i.task)))) return mainStep(i.task);
    const step = nextStep(i), take = step.more.find(m => m.do === 'take');
    if (step.do === 'approve' || step.do === 'take') return approveForm(i, k, step, 'secondary nstep');
    const main = stepHtml(step, i.id, { quiet: true, more: false });
    return i.source === 'fixed' ? closes(main, i.task.id) : main + (take ? approveForm(i, k, take, 'quiet nmore') : ''); };
  // Filled once the instructions are read: those written for the robot or machine the job is about.
  const slot = t => `<div data-instr="${esc(t.id)}"></div>`;
  const itemRow = i => { const k = wait.indexOf(i), title = esc(i.name ? `${i.title}, ${i.name}` : i.title), href = i.href && esc(i.href);
    const t = i.source === 'fixed' ? i.task : null;
    return `<li class="wk-row" data-item="${esc(i.id)}"${t ? ` data-task="${esc(t.id)}"` : ''}><div class="wk-main"><p class="wk-t">${SAY[i.sev] ? `${mkSvg(i.sev)}<span class="vh">${SAY[i.sev]}: </span>` : ''}${href ? `<a href="${href}">${title}</a>` : title}</p>
${i.source === 'fixed' ? '' : i.suggestion?.action || i.next ? `<p class="small">${esc(i.suggestion?.action || i.next)}</p>` : ''}${i.fact ? `<p class="small muted">${esc(i.fact)}${i.source === 'george' ? ' Suggested by George.' : ''}</p>` : ''}${noteLine(i)}${t ? jobBlock(t) + slot(t) : ''}</div>
<div class="wk-acts">${stepOf(i, k)}${i.source === 'fixed' ? '' : i.source === 'george' ? `<button type="button" class="quiet small" data-dismiss="${k}">Dismiss</button>` : isFinding(i) ? !mayApprove() ? '' : `<button type="button" class="quiet small" data-no="${k}">Not a problem</button>` : areaOf(i.id) ? '' : `<button type="button" class="quiet small" data-settle="${k}">Done</button>`}</div>${t ? editForm(t) : ''}</li>`; };
  // An open task goes by its item's id (itemFor), so the focus can follow a problem from waiting to open. One about a finding
  // asks for the repair to be recorded; any other is marked done.
  const taskStep = t => { const i = itemFor(B, t); return closes(stepHtml(nextStep(i), i.id, { quiet: true, more: false }), t.id); };
  // One main button to a row: a yes for a job that waits for one, else its next step. A job whose steps go in order has
  // none until they are ticked, unless it is a repair, which is recorded as it happened.
  const mainStep = t => { const left = stepsLeft(t), i = itemFor(B, t);
    if (t.waits && !mayApprove()) return '<p class="nstep nwait small muted">Waits for an owner or a manager</p>';
    if (t.waits) return `<button type="button" class="secondary nstep small" data-job-approve="${esc(t.id)}">Approve</button>`;
    return t.inOrder && left && (i.source === 'fixed' || !isFinding(i)) ? `<p class="nstep nwait small muted">${left} step${left === 1 ? '' : 's'} left</p>` : taskStep(t); };
  // A repair is changed or put back by whoever may approve it, or whose it is; one nobody has can be taken on.
  const mine = t => mayApprove() || !isRepair(t) || !t.owner || t.owner.toLowerCase() === who.toLowerCase(), held = t => mine(t) && (mayApprove() || !isRepair(t) || !!t.owner);
  const editForm = t => !mine(t) ? '' : `<details class="jb-edit"><summary>Edit the job</summary><form class="jb-fields" data-edit="${esc(t.id)}"><label>Owner <input name="owner" maxlength="80" autocomplete="off" value="${esc(t.owner || '')}"></label><label>Due <input name="due" type="date" value="${esc(t.due || '')}"></label>${detailFields(t)}<div class="jb-wide"><button type="submit" class="secondary small">Save the job</button></div></form></details>`;
  const taskRow = t => `<li class="wk-row" data-task="${esc(t.id)}"><div class="wk-main"><p class="wk-t">${leads(t) ? `<a href="${esc(leads(t))}">${esc(t.title)}</a>` : esc(t.title)}</p>
${t.action ? `<p class="small">${esc(t.action)}</p>` : ''}<p class="small muted">${stageLine(t)}${esc(madeBy(t))}, ${esc(when(t.at * 1000))}. ${t.owner ? `Owner: ${esc(t.owner)}.` : 'No owner yet.'} ${dueText(t.due)}${startedLine(t)}</p>${jobBlock(t)}${slot(t)}</div>
<div class="wk-acts">${mainStep(t)}${t.waits || t.started ? '' : `<button type="button" class="quiet small" data-job-start="${esc(t.id)}">Start</button>`}${t.issue && held(t) ? `<button type="button" class="quiet small" data-back="${esc(t.id)}">Put back</button>` : ''}</div>
${editForm(t)}</li>`;
  const knownRow = s => { const n = s.known || s.decided;
    const by = `${esc(n.by || 'someone')}, ${esc(when(n.at * 1000))}`, stop = t => /[.!?]$/.test(t) ? t : `${t}.`;
    const said = s.known ? `Already in the factory notes: "${esc(n.text)}" (${by}).` : `Decided in the factory notes (${by}): "${esc(n.text)}".${n.why ? ` Why: ${esc(stop(n.why))}` : ''}`;
    const back = s.known ? 'George will suggest it again once the problem is closed in the notes.'
      : n.until ? `George will suggest it again after the review date, ${esc(longDay(n.until))}, or if the decision is deleted.` : 'George will suggest it again if the decision is deleted or given a review date that passes.';
    return `<li class="wk-row known"><div class="wk-main"><p class="wk-t">${esc(named(s))}</p>
<p class="small">${said}</p><p class="small muted">${back}${leads(s) ? ` <a href="${esc(leads(s))}">See the evidence</a>` : ''}</p></div></li>`; };
  const followRow = f => `<li class="wk-row"><div class="wk-main"><p class="wk-t">${f.href ? `<a href="${esc(f.href)}">${esc(f.title)}</a>` : esc(f.title)}</p><p class="small muted">${esc(f.detail)} ${f.source === 'investigation' ? '<span class="wk-tag engine">From your investigations</span>' : ''}</p></div></li>`;
  // Done is not checked: each finished task says its stage and how it is known.
  const tested = new Set((state.data.settings.fixes || []).filter(f => f.tested && f.task).map(f => f.task));
  const doneText = t => { const note = stageNote(t, verdict(t), { since });
    return `<p class="small muted">${stageLine(t, verdict(t))}${note ? `${esc(note)}. ` : ''}Done by ${esc(t.closedBy || 'someone')}, ${esc(when(t.closedAt * 1000))}. ${esc(madeBy(t))}.${t.steps?.length ? ` Checklist, ${t.steps.length - stepsLeft(t)} of ${t.steps.length} ticked.` : ''}${tested.has(t.id) ? ' Tested afterwards.' : ''}${t.trimmed ? ' Its checklist and notes were dropped to make room.' : ''}</p>`; };
  const doneTitle = t => `<p class="wk-t">${findingHref(t.issue) ? `<a href="${esc(leads(t))}">${esc(t.title)}</a>` : esc(t.title)}</p>`;
  const reopen = t => `<button type="button" class="linkbtn" data-reopen="${esc(t.id)}">Reopen</button>`;
  const checkBtn = (t, cls) => `<button type="button" class="secondary small${cls}" data-job-check="${esc(t.id)}">Checked, it held</button>`;
  // A person may settle a repair only when the readings can't: none loaded, gone, or no answer in them.
  const unread = t => t.unchecked && byReadings(t) && (!starts.size || t.closedAt < since(t.issue.slice(0, t.issue.lastIndexOf(':'))) || ['unknown', 'unsure'].includes(verdict(t)));
  const doneRow = t => `<li class="wk-row done" data-task="${esc(t.id)}"><div class="wk-main">${doneTitle(t)}${doneText(t)}</div><div class="wk-acts">${unread(t) ? checkBtn(t, '') : ''}${reopen(t)}</div></li>`;
  const checkRow = t => `<li class="wk-row done" data-task="${esc(t.id)}"><div class="wk-main">${doneTitle(t)}${doneText(t)}</div><div class="wk-acts">${checkBtn(t, ' nstep')}${reopen(t)}</div></li>`;
  const group = (id, title, list, row, empty) => `<section class="wk-grp" aria-labelledby="${id}"><h2 id="${id}" tabindex="-1">${title} <span class="wk-n">${list.length}</span></h2>
<ul class="wk-list">${list.length ? list.map(row).join('') : `<li class="wk-empty muted">${empty}</li>`}</ul></section>`;

  const fixed = new Set(B.review.filter(i => i.source === 'fixed').map(i => i.task.id)), open = v.open.filter(t => !fixed.has(t.id)), nO = open.length;
  const done = items().filter(t => t.state === 'done').sort((x, y) => y.closedAt - x.closedAt), toCheck = done.filter(t => t.unchecked && !byReadings(t));
  const later = [...B.hand.filter(i => i.checking).map(i => ({ href: i.href, title: `${i.title}, ${i.name}`, detail: 'Halberd is checking the repair. Nothing to do until it has read enough hours.' })), ...v.followups.filter(f => !f.subject), ...B.info.map(i => ({ ...i, detail: i.fact }))];
  // The filter in the address (engine/jobs.js). Notes and what can wait are not work anyone holds, so a filter leaves them out.
  const chosen = parseFilter(location.hash), filtered = Object.keys(chosen).length > 0;
  const keep = list => filtered ? list.filter(x => passes(filterKeys(x, { now: nowS(), verdict: x.state ? verdict(x) : null }), chosen)) : list;
  const closedList = done.filter(t => !toCheck.includes(t));
  const act = keep(B.action), review = keep(B.review), approval = keep(B.approval), openList = keep(open), checkList = keep(toCheck), doneList = keep(closedList).slice(0, 30);
  const people = [...new Set(items().map(t => t.owner).filter(Boolean))];
  const shown = act.length + review.length + approval.length + openList.length + checkList.length + doneList.length, of = wait.length + nO + toCheck.length + Math.min(30, closedList.length);
  const none = text => filtered ? 'Nothing here matches the filter.' : text;
  const many = (n, one, more) => n ? `${n} ${n === 1 ? one : more}` : '';
  const needs = [B.counts.total ? `<span data-inbox="${countsText(B.counts)}">${countsText(B.counts)}${soFar()}</span>` : '', many(open.filter(t => t.waits).length, 'job waits for approval', 'jobs wait for approval'), many(toCheck.length, 'job waits for a check', 'jobs wait for a check')].filter(Boolean);
  const tLead = `${needs.join('. ') || 'Nothing needs you'}. ${nO ? words(nO, true) : 'No'} ${nO === 1 ? 'task is' : 'tasks are'} open.`;
  // With the workspaces on: six groups, and the full row of the one that is open in a panel beside them.
  const byId = id => items().find(t => t.id === id), fullRow = r => r.item && r.item.source !== 'job' && !r.item.checking ? itemRow(r.item) : r.item?.checking ? followRow({ href: r.item.href, title: r.item.title, detail: 'Halberd is checking the repair. Nothing to do until it has read enough hours.' })
    : (t => t.state === 'open' ? taskRow(t) : t.state === 'dismissed' ? `<li class="wk-row done"><div class="wk-main">${doneTitle(t)}<p class="small muted">Dismissed by ${esc(t.closedBy || 'someone')}, ${esc(when(t.closedAt * 1000))}.${t.reason ? ` "${esc(t.reason)}"` : ''}</p></div></li>` : toCheck.includes(t) ? checkRow(t) : doneRow(t))(byId((r.task || r.item.task).id) || r.task || r.item.task);
  // The machine an item is about: named on it, or the start of its own id.
  const machines = __WORKSPACES__ ? new Map([...kit.all.rows, ...kit.all.machines].map(r => [r.id, r.fresh])) : null, freshOf = i => machines.get(i?.subject || i?.asset) || [...machines].find(([id]) => [i?.id, i?.issue].some(v => String(v || '').replace(/^readers:/, '').startsWith(id)))?.[1] || null;
  const I = __WORKSPACES__ ? inboxView({ B, work: items(), findings: state.data.settings.findings || [], me: who, now: nowS(), freshOf, full: fullRow, main: mainStep, check: t => checkBtn(t, ' nstep'), dueText, stage: t => stageLine(t, verdict(t)), leads, known, later: later.filter(f => !B.hand.some(i => i.checking && i.href === f.href)), knownRow, laterRow: followRow }) : null;
  page(`${pageHead({ title: __WORKSPACES__ ? 'Inbox' : 'Tasks', lead: I?.lead || tLead, sub: __WORKSPACES__ ? '' : 'Everything that needs a person, once each. George suggests what to do; a person approves, owns and closes each task. Nothing here is sent to a machine.',
    actions: '<button type="button" class="btn" id="wkAddBtn" aria-expanded="false" aria-controls="wkAdd">Add a task</button>' })}
<form id="wkAdd" class="wk-add" hidden><label>What needs doing <input name="title" maxlength="160" required autocomplete="off"></label>
<label>Owner <input name="owner" maxlength="80" autocomplete="off" placeholder="Name or team"></label><label>Due <input name="due" type="date"></label>
<label>About <select name="href"><option value="">The whole site</option>${assetOpts}</select></label>
<details><summary>Priority, checklist, parts and safety</summary><div class="jb-fields">${detailFields()}<label class="jb-check jb-wide"><input type="checkbox" name="waits"> Needs approval before anyone starts</label></div></details><div class="row"><button type="submit">Add task</button><button type="button" class="secondary" id="wkCancel">Cancel</button></div></form>
${kit.agentOff ? '<p class="muted small">George is paused, so no new tasks are suggested. Tasks people added still show.</p>' : ''}
${__WORKSPACES__ ? I.html : `${filterBar(chosen, people, shown, of)}
${group('wkAction', 'To act on', act, itemRow, none('Nothing to act on now.'))}
${group('wkReview', 'To review', review, itemRow, none('Nothing to review.'))}
${group('wkApprove', 'To approve', approval, itemRow, none('Nothing else suggested. What George suggests about a problem stands with the problem, above.'))}
${known.length && !filtered ? group('wkKnown', 'Already known or decided', known, knownRow, '') : ''}
${group('wkOpen', 'Open', openList, taskRow, none('No open tasks. Approve something above, or add a task.'))}
${toCheck.length ? group('wkVerify', 'To check', checkList, checkRow, none('')) : ''}
${filtered ? '' : group('wkFollow', 'When there is time', later, followRow, 'Nothing here: no repair being checked, no hour without a reason and no investigation left for a week.')}
${group('wkDone', 'Done', doneList, doneRow, none('Nothing closed yet.'))}
<p class="small muted">Who made each task is shown on it: "Suggested by George" for a suggestion someone approved, "Assigned by" for a task a person added. The robot work log, what each robot was asked to do, is under <a href="#/worklog">Fleet, Work log</a>.</p>`}`, 'tasks', 'wide');

  if (!mayWork()) document.querySelectorAll('[data-step]').forEach(b => { b.disabled = true; });
  const addBtn = document.getElementById('wkAddBtn'), form = document.getElementById('wkAdd');
  const toggle = open => { form.hidden = !open; addBtn.setAttribute('aria-expanded', String(open)); if (open) form.title.focus(); };
  addBtn.onclick = () => toggle(form.hidden);
  document.getElementById('wkCancel').onclick = () => { toggle(false); addBtn.focus(); };
  const redraw = ifHere(() => workPage({ state, page, pageHead, say, saveList, myName, kit, rows, box, words, busy }));   // not over a page opened while a save was under way
  // After a step: the same item's new button if it is still listed (or the task just made of it), else the group's heading.
  // Focus waits for the page's windows to be drawn (app.js frameSections), as moving a button there would drop it.
  const after = (id, group, task) => { if (__WORKSPACES__) {   // the row that has taken this one's place, so the list can be worked through
      const nth = [...document.querySelectorAll('.ib-row')].findIndex(r => r.dataset.item === id || r.dataset.item === `task:${id}`), y = scrollY; redraw(); scrollTo(0, y);
      queueMicrotask(() => { const r = document.querySelectorAll('.ib-row')[Math.max(0, nth)]; (r?.querySelector('.nstep:not(.nwait)') || r?.querySelector('.ib-t') || document.querySelector('#wkAddBtn'))?.focus({ preventScroll: true }); }); return; }
    redraw(); queueMicrotask(() => (document.querySelector(`.wk-list .nstep[data-item="${CSS.escape(id)}"]`) || (task && document.querySelector(`[data-close="${CSS.escape(task)}"]`)) || document.querySelector(`#${group} h2`))?.focus()); };
  const groupOf = el => el.closest('.wk-grp [id]').id;   // the window the row is in, named for its heading
  form.onsubmit = e => { e.preventDefault(); const f = new FormData(form);
    busy(form.querySelector('[type=submit]'), async () => {
      const input = { ...readDetail(form), waits: f.has('waits') };
      try { await save(l => { const list = addTask(l, { title: f.get('title'), owner: f.get('owner'), due: f.get('due'), href: f.get('href') || null }, { by: who, now: nowS() });
        return setDetail(list, list[0].id, input); }, `Added the task ${String(f.get('title')).trim().slice(0, 80)}`); }
      catch (x) { say(x.message, true); return; }
      say('Task added.'); redraw(); }); };
  // Every press that takes something on or finishes it (work-page.js runStep), on the item as it stands at the press.
  const press = async (button, id, what, more) => { const group = groupOf(button), B = box(kit), was = __WORKSPACES__ && (document.getElementById('undoBar')?.remove(), state.data.settings.work || []), t = button.dataset.close && items().find(x => x.id === button.dataset.close);
    let got; try { got = await runStep(state.data, t ? itemFor(B, t) : findItem(B, id), what, { by: who, button, ...more }); } catch (x) { say(x.message, true); return; }
    if (!got) return;
    const known = more?.answer && got.did === 'settled' && findItem(B, id); if (known) { location.hash = known.href; return; }   // answered before: closed on its own page
    if (got.did === 'closed' && t?.check) say('Marked done. It now waits for someone to check it.'); else if (got.text) say(got.text);
    after(id, group, got.task);
    if (__WORKSPACES__ && got.did !== 'repair' && got.did !== 'settled') { const back = undoOf(was, state.data.settings.work || []), undo = got.undo || (back && (() => save(back, `Took back: ${got.text || what}`)));
      if (undo && got.text) { say(''); undoBar(got.text, undo, () => redraw()); } } };
  document.querySelectorAll('[data-approve]').forEach(el => el.onsubmit = e => { e.preventDefault(); const f = new FormData(el);
    press(el.querySelector('[type=submit]'), wait[+el.dataset.approve].id, el.closest('details').querySelector('summary').dataset.next, { owner: f.get('owner'), due: f.get('due') }); });
  document.querySelectorAll('.wk-list button[data-next]').forEach(el => el.onclick = () => press(el, el.dataset.item, el.dataset.next));
  document.querySelectorAll('[data-dismiss]').forEach(el => el.onclick = () => { const k = +el.dataset.dismiss, i = wait[k], box = el.closest('.wk-acts'), li = el.closest('.wk-row');   // the row pressed: the Inbox has the item twice, in its list and in the panel
    box.outerHTML = `<div class="wk-acts">${reasonForm(k)}</div>`;
    bindReason(li, reason => busy(null, async () => { let lost = false; await save(l => { const now = nowS(), next = dismiss(l, i.suggestion, { by: who, now, reason });
        lost = l.some(x => x.state === 'dismissed' && x.key !== i.suggestion.key && now - x.closedAt < 30 * 86400 && !next.some(y => y.id === x.id)); return next; }, `Dismissed George's suggestion: ${i.title} (${reason})`);
      say(`Dismissed. George will not suggest it again for a month while it stays the same.${lost ? ' The list is full, so an older dismissal was dropped: George may suggest that one again.' : ''}`); redraw(); }), () => { redraw(); document.querySelector(`[data-dismiss="${k}"]`)?.focus(); }); });
  // A listed problem leaves when it is answered, an order, a line or a service when it is dealt with; only George's own suggestions
  // can be dismissed, because dismissing one says nothing about a problem.
  document.querySelectorAll('[data-no]').forEach(el => el.onclick = () => press(el, wait[+el.dataset.no].id, 'answer', { answer: 'wrong' }));
  document.querySelectorAll('[data-settle]').forEach(el => el.onclick = () => { const i = wait[+el.dataset.settle];
    busy(el, async () => { const done = await save(l => settle(l, i, { by: who, now: nowS() }), `Done: ${i.title}${i.name ? `, ${i.name}` : ''}`, i.source === 'order' ? `job:${i.id.slice(6)}` : null); say(done ? 'Marked done.' : PAST.text); redraw(); }); });
  document.querySelectorAll('[data-back]').forEach(el => el.onclick = () => { const t = items().find(i => i.id === el.dataset.back);
    busy(el, async () => { const back = t && await save(l => { const left = takeBack(l, t.id); return left.length < l.length ? left : null; }, `Put back: ${t.title}`); say(back ? 'Put back. It needs someone again.' : PAST.text); redraw(); }); });
  document.querySelectorAll('[data-reopen]').forEach(el => el.onclick = () => { const t = items().find(i => i.id === el.dataset.reopen);
    busy(el, async () => { const back = t && await save(l => reopenTask(l, t.id, { by: who, now: nowS() }), `Reopened the task ${t.title}`), has = !back && t && openFor(items(), t);
      say(back ? 'Reopened.' : has ? 'Not reopened. There is already an open task for this.' : PAST.text); redraw();
      if (has) queueMicrotask(() => document.querySelector(`[data-close="${CSS.escape(has.id)}"]`)?.focus()); }); });

  // A job's own moves (engine/jobs.js). Each saves one fact; a refusal says why and changes nothing. focus: where to put it.
  const move = async (el, id, make, note, told, focus) => {
    const t = items().find(x => x.id === id), group = groupOf(el);
    try { await save(make, `${note}: ${t?.title || ''}`); } catch (x) { say(x.message, true); return false; }
    if (told) say(told);
    const half = [...document.querySelectorAll('.jb-edit[open]')].filter(d => !d.contains(el));   // half typed: kept over the redraw
    redraw(); for (const d of half) document.querySelector(`[data-edit="${CSS.escape(d.firstElementChild.nextElementSibling.dataset.edit)}"]`)?.parentElement.replaceWith(d);
    queueMicrotask(() => (document.querySelector(focus) || document.querySelector(`[data-task="${CSS.escape(id)}"] :is(button, summary)`) || document.querySelector(`#${group} h2`))?.focus()); return true; };
  const by = () => ({ by: who, now: nowS() }), main = id => `[data-close="${CSS.escape(id)}"], [data-job-approve="${CSS.escape(id)}"]`;
  const press1 = (attr, name, fn) => document.querySelectorAll(`[${attr}]`).forEach(el => el.onclick = () => { const id = el.dataset[name]; busy(el, () => fn(el, id)); });
  press1('data-job-approve', 'jobApprove', (el, id) => move(el, id, l => approveJob(l, id, by()), 'Approved', 'Approved.', main(id)));
  press1('data-job-start', 'jobStart', (el, id) => move(el, id, l => startJob(l, id, by()), 'Started', 'Started.', main(id)));
  press1('data-job-check', 'jobCheck', (el, id) => move(el, id, l => checkJob(l, id, by()), 'Checked', 'Checked. The job is completed.', `[data-reopen="${CSS.escape(id)}"]`));
  document.querySelectorAll('[data-step]').forEach(el => el.onchange = async () => { const id = el.dataset.job, k = +el.dataset.step, on = el.checked;
    el.disabled = true;
    if (!await move(el, id, l => tickStep(l, id, k, by(), on), on ? 'Ticked a step of' : 'Took back a tick on', '', `[data-job="${CSS.escape(id)}"][data-step="${k}"]`)) { el.disabled = false; el.checked = !on; el.focus(); } });
  document.querySelectorAll('[data-edit]').forEach(el => el.onsubmit = e => { e.preventDefault(); const id = el.dataset.edit, f = new FormData(el);
    const input = { ...readDetail(el), owner: f.get('owner'), due: f.get('due') };
    busy(el.querySelector('[type=submit]'), () => move(el, id, l => setDetail(l, id, input), 'Changed the job', 'Saved.', `[data-task="${CSS.escape(id)}"] .jb-edit > summary`)); });
  document.querySelectorAll('[data-filter]').forEach(el => el.onchange = () => { const k = el.dataset.filter; setFilter({ ...chosen, [k]: el.value }, `[data-filter="${k}"]`); });
  const clear = document.getElementById('jbClear');
  if (clear) clear.onclick = () => setFilter({}, '.jb-filterbox > summary');

  if (__WORKSPACES__) bindInbox(I, (next, focus) => { const y = scrollY; history.replaceState(null, '', inboxAddress(next)); redraw(); scrollTo(0, y); queueMicrotask(() => document.querySelector(focus)?.focus({ preventScroll: true })); });

  const slots = [...document.querySelectorAll('[data-instr]')];
  if (slots.length) import('./flow-page.js').then(m => m.taskNotes(slots, items())).catch(() => {});   // without them the job still reads as before

  // The findings record arrives: drawn again, unless someone is in the middle of something, with the focus where it was.
  if (!record && done.some(t => (t.unchecked || t.checked?.read) && byReadings(t))) asking ||= import('./findings.js').then(m => { record = m; const at = document.activeElement;
    if (document.querySelector('dialog[open], #page details[open]:not(.jb-filterbox), #wkAdd:not([hidden])') || at?.matches('#page :is(input, select, textarea)') || !document.getElementById('msg').hidden) return;
    const held = at?.dataset.item ? `.nstep[data-item="${CSS.escape(at.dataset.item)}"]` : at?.id && `#${CSS.escape(at.id)}`;
    redraw(); if (held) queueMicrotask(() => document.querySelector(held)?.focus({ preventScroll: true })); }).catch(() => { asking = null; });
  function setFilter(next, focus) {
    history.replaceState(null, '', `${location.pathname}${location.search}#/tasks${filterQuery(next)}`);
    redraw(); queueMicrotask(() => document.querySelector(focus)?.focus()); }
}
