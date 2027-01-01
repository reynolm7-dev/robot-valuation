// The findings (#/findings) and one finding (#/finding/<id>): every problem the checks found, from the first reading to the
// checked result. The record itself is engine/ledger.js; this file draws it and saves what people say about it. Found,
// confirmed, approved, done and checked are separate steps, each with who and when, so an approval never reads as a repair.
// Approving makes a task for a person on Tasks; nothing is sent to a robot. An id is a finding's own, or "robot:check".
import { state, page, pageHead, busy, say, num, eur, myName, dataEnd, isoDay, eurPart, analysis, trialData, askGeorge, frameSections } from './app.js';
import { allRows, learnNote, dShort, fleetEnd, nw, nwc, pl, esc, LEVEL, DAY, ifHere } from './command.js';
import { PAST } from './work-page.js';
import { mark } from './marks.js';
import { saveList } from './data.js';
import { machineHref } from './machine-words.js';
import { siteFindings, storiesOf, stopsSince } from './findings.js';
import { askRepair, logSubject, asKept } from './repair.js';
import { detailHtml, askApproval, canKeep, keepAfter } from './approval-form.js';
import { requestFor, withCost, earlierOn, sentBack, decisions, whoCanApprove } from './engine/approvals.js';
import { myLimit, mayApprove, mayWork, meOn, COST_FIELD } from './limit.js';
import { downloadFile, csvText } from './download.js';
import { findFinding, nextOf, waitsLine, unsureLine, STATES, STEPS, SURE, ANSWERS, answerFinding, leaveFinding, reopenFinding, worthFinding, creditFinding, ledgerRows } from './engine/ledger.js';
import { addTask, takeBack, openFor } from './engine/work.js';
import { currentWork } from './engine/inbox.js';
import { readingOf } from './engine/steps.js';
import { traceFor } from './engine/trace.js';
import { traceChart } from './engine/tracechart.js';

const $ = id => document.getElementById(id), nowS = () => Math.floor(Date.now() / 1000), end = () => dataEnd() || fleetEnd(state.data.fleet);
const hrefOf = f => `#/finding/${encodeURIComponent(f.id)}`, issueOf = f => `${f.subject}:${f.check}`;
const robotHref = f => f.kind === 'arm' ? `#/robots/${encodeURIComponent(f.subject)}` : f.kind === 'machine' ? machineHref(f.subject.replace(/^m:/, '')) : `#/fleet/${encodeURIComponent(f.subject)}`;
const parts = n => { const s = num(n); return `${s} ${s === '1' ? 'part' : 'parts'}`; }, hoursOf = n => `${num(n)} running hour${num(n) === '1' ? '' : 's'}`;
const money = x => !x ? null : x.eur > 0 ? eur(x.eur) : x.parts > 0 ? parts(x.parts) : x.eur === 0 ? eur(0) : null;
// What a problem has cost so far, in money or in parts: none is said in words, never as "€0".
const lossOf = e => !e || e.parts == null ? null : e.parts > 0 ? money(e) : 'No parts lost';
const spell = s => s < 90 ? `${Math.round(s)} seconds` : s < 5400 ? `${Math.round(s / 60)} minutes` : `${(s / 3600).toFixed(1)} hours`;

// ---- What both pages say the same way --------------------------------------------------------------------------------------
// Where a finding stands: its state, and how bad the readings are while it is open.
function standing(f) {
  const l = !f.open ? (f.state === 'fixed' || f.state === 'gone' ? 'ok' : 'none') : f.state === 'checking' ? 'learning' : f.level;
  return { l, state: STATES[f.state].label, level: f.open && f.state !== 'checking' && f.level !== 'ok' ? LEVEL[f.level] : '' };
}
const lasted = f => { const d = Math.max(1, Math.round(((f.open && !f.waits ? end() : f.last) - f.from) / DAY)); return `${num(d)} ${pl(d, 'day', 'days')}`; };
const began = f => `${dShort(f.from)}${f.cut ? ' or earlier' : ''}`;
// The four kinds of figure. They measure different things, so they stand side by side and are never added up.
const KIND = { estimated: ['Estimated', 'b-estimated'], confirmed: ['Confirmed', 'b-rec'], verified: ['Verified', 'b-measured'], credited: ['Credited', 'b-calculated'] };
const figure = (k, v, says) => `<div><span class="basis ${KIND[k][1]}">${KIND[k][0]}</span><b${v ? '' : ' class="nil"'}>${v || 'None yet'}</b><span class="small muted">${says}</span></div>`;

// ---- The list ------------------------------------------------------------------------------------------------------------------
const VIEWS = [['open', 'Open', f => f.open], ['closed', 'Closed', f => !f.open], ['all', 'All', () => true]], PER = 12, view = { show: 'open', q: '', page: 1 };

// What there is to say about the whole list: what held first, then what is open and where to start.
function leadOf(list, T, learning) {
  const open = list.filter(f => f.open), asked = open.filter(f => nextOf(f)?.who === 'you'), act = asked.filter(f => f.level === 'act').length, won = T.verified.parts;
  const win = T.fixed ? `${nwc(T.fixed)} ${pl(T.fixed, 'repair', 'repairs')} held${won > 0 ? ` and gained about ${parts(won)}` : ''}. ` : '';
  if (!state.robots.length && !state.data.fleet) return 'Every problem Halberd reads from your robots is kept here, from the first reading to the checked repair.';
  if (!list.length) return learning ? 'Halberd is learning what normal looks like here. What moves away from it will be listed on this page.' : 'Nothing has moved away from normal since Halberd started watching.';
  if (!open.length) return `${win}Nothing is open.`;
  const one = open.length === 1, only = one && { approved: 'its repair is approved and waiting to be done', checking: 'Halberd is checking its repair' }[open[0].state];
  return `${win}${nwc(open.length)} ${pl(open.length, 'finding is', 'findings are')} open${only ? `, and ${only}` : one && nextOf(open[0]) ? `: ${nextOf(open[0]).text.replace(/^./, c => c.toLowerCase())}`
    : act ? `: start with the ${act === 1 ? 'one' : nw(act)} marked Act now` : asked.length ? `, and ${nw(asked.length)} ${pl(asked.length, 'needs', 'need')} a decision` : ', and none needs a decision from you'}.`;
}
const worthCell = f => { const k = ['verified', 'confirmed', 'estimated'].find(x => f.value[x] && (x !== 'estimated' || f.value[x].parts != null)), v = k && f.value[k];
  if (!k) return '<span class="muted">Not estimated</span>';
  return `${k === 'estimated' ? lossOf(v) : money(v)}<span class="small muted fdsub">${KIND[k][0]}${v.parts > 0 && v.eur > 0 ? `, ${parts(v.parts)}` : ''}</span>`; };
function nextCell(f) {
  const n = nextOf(f); if (!n) { const why = f.wrong?.why || f.left?.why || ((f.returned || f.waits?.later) && 'It came back later, as a finding of its own'); return `<span class="muted">Nothing more to do</span>${why ? `<span class="small muted fdsub">${esc(why)}</span>` : ''}`; }
  const who = n.who === 'you' ? '' : n.who === 'halberd' ? 'Nothing for you to do' : [n.owner || 'Nobody named', n.due && `by ${isoDay(n.due)}`].filter(Boolean).join(', ');
  return `${n.who === 'you' ? `<b>${esc(n.text)}</b>` : esc(n.text)}${who ? `<span class="small muted fdsub">${esc(who)}</span>` : ''}`;
}
const rowHtml = f => { const s = standing(f);
  return `<tr><td><a class="rowlink" href="${hrefOf(f)}"><b>${esc(f.title)}</b></a><span class="small muted fdsub">${esc(f.name)}</span></td><td><span class="fdst">${mark(s.l)}${esc(s.level || s.state)}</span>${s.level ? `<span class="small muted fdsub">${esc(s.state)}</span>` : ''}</td>
<td>${esc(began(f))}<span class="small muted fdsub">${f.waits ? `Last seen ${esc(dShort(f.last - 1))}` : `${f.open ? '' : 'Lasted '}${lasted(f)}`}</span></td><td>${esc(SURE[f.sure])}<span class="small muted fdsub">${esc(f.evidence)}</span></td><td>${worthCell(f)}</td><td>${nextCell(f)}</td></tr>`; };

export function findingsPage() {
  const { list, totals: T, trial } = siteFindings(), rows = allRows().rows, learning = learnNote(rows), t = trialData(), inTrial = !!t && t.days < 35;
  // From a robot's page the list opens on that robot, open and closed; from the menu it opens as it was left.
  const asked = new URLSearchParams(location.hash.split('?')[1] || '').get('q');
  if (asked != null) Object.assign(view, { q: asked, show: 'all', page: 1, linked: true }); else if (view.linked) Object.assign(view, { q: '', show: 'open', page: 1, linked: false });
  const hay = new Map(list.map(f => [f, [f.title, f.name, f.area, f.check, STATES[f.state].label, f.steps.approved?.owner].filter(Boolean).join(' ').toLowerCase()]));
  page(`${pageHead({ title: 'Findings', lead: esc(leadOf(list, T, learning)), sub: list.length && learning ? learning : '' })}
<div class="listframe fdlist"><div class="listbar"><div class="seg" role="group" aria-label="Show">${VIEWS.map(([k, w, is]) => `<button type="button" data-fview="${k}" aria-pressed="${k === view.show}">${w} <span class="n">${list.filter(is).length}</span></button>`).join('')}</div>
<label class="search">Search<input type="search" id="fdQ" placeholder="Problem, robot or person" value="${esc(view.q)}"></label><button type="button" class="secondary" id="fdCsv"${list.length ? '' : ' disabled'}>Export as CSV</button></div>
<table class="fdtable stack-sm"><thead><tr><th scope="col">Finding</th><th scope="col">Status</th><th scope="col">Since</th><th scope="col">How sure</th><th scope="col">Worth</th><th scope="col">Next</th></tr></thead><tbody id="fdRows"></tbody></table>
<nav class="pager" aria-label="Finding pages"><button type="button" id="fdPrev" class="secondary">Previous</button><span id="fdPage" aria-live="polite"></span><button type="button" id="fdNext" class="secondary">Next</button></nav></div>
${list.length ? `<h2>What they are worth</h2><p class="small muted">Four kinds of figure that measure different things, so they are never added together.</p>
<div class="fdfour" id="fdTotals">${figure('estimated', T.estimated.n ? lossOf(T.estimated) : null, T.estimated.n ? `${T.estimated.eur > 0 ? `${parts(T.estimated.parts)} lost` : 'Lost'} while ${pl(T.estimated.n, 'one problem', `${nw(T.estimated.n)} problems`)} lasted` : 'Parts lost while a problem lasts')}
${figure('confirmed', money(T.confirmed), T.confirmed.n ? `What your team said ${pl(T.confirmed.n, 'one of them was', `${nw(T.confirmed.n)} of them were`)} worth` : 'What your team says a repair was worth')}
${figure('verified', money(T.verified), T.verified.n ? `${T.verified.eur > 0 ? `${parts(T.verified.parts)} gained` : 'Gained'}, measured after ${pl(T.verified.n, 'one repair', `${nw(T.verified.n)} repairs`)}` : 'Parts gained after a repair, measured')}
${figure('credited', money(T.credited), 'The share of a verified gain your team puts down to Halberd')}</div>
${eurPart() ? '' : '<p class="small fdnote">Say what a finished part is worth and these also show in euro. <a href="#/settings/setOutput">Set the value of a part</a></p>'}` : ''}
${inTrial || state.data.demo ? `<p class="small fdnote">In a trial Halberd aims for ${nw(trial.needed)} findings on your robots that you can act on. ${trial.count ? `It has ${nw(trial.count)} so far` : 'It has none yet'}${trial.confirmed ? `, ${nw(trial.confirmed)} of them confirmed by your team` : ''}. <a href="#/trial">Open the trial scorecard</a></p>` : ''}`, 'findings', 'wide');

  const why = () => !state.robots.length && !state.data.fleet ? 'No robot is connected yet. Connect one, and Halberd learns its normal for three days, then lists here what moves away from it. <a href="#/connect">Connect a robot</a>'
    : learning || (list.length ? view.show === 'open' ? 'Nothing is open. <button type="button" class="linkbtn" data-fgo="closed">See the closed findings</button>' : 'Nothing is closed yet.' : 'No findings yet. A finding opens when a reading stays away from that robot\'s own normal.');
  const draw = () => {
    const q = view.q.trim().toLowerCase(), hits = list.filter(VIEWS.find(v => v[0] === view.show)[2]).filter(f => !q || q.split(/\s+/).every(w => hay.get(f).includes(w)));
    const pages = Math.max(1, Math.ceil(hits.length / PER)); view.page = Math.min(view.page, pages); const from = (view.page - 1) * PER, shown = hits.slice(from, from + PER);
    $('fdRows').innerHTML = shown.length ? shown.map(rowHtml).join('') : `<tr><td colspan="6" class="emptyrow">${q ? `No findings match "${esc(view.q.trim())}". <button type="button" class="linkbtn" data-fgo="clear">Clear the search</button>` : why()}</td></tr>`;
    $('fdPage').textContent = hits.length ? `${from + 1} to ${from + shown.length} of ${hits.length}` : '0 findings'; $('fdPrev').disabled = view.page <= 1; $('fdNext').disabled = view.page >= pages;
    document.querySelectorAll('[data-fview]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fview === view.show)));
    document.querySelectorAll('[data-fgo]').forEach(b => b.onclick = () => { if (b.dataset.fgo === 'clear') { view.q = $('fdQ').value = ''; $('fdQ').focus(); } else { view.show = b.dataset.fgo; document.querySelector(`[data-fview="${view.show}"]`).focus(); } view.page = 1; draw(); });
  };
  document.querySelectorAll('[data-fview]').forEach(b => b.onclick = () => { view.show = b.dataset.fview; view.page = 1; draw(); });
  $('fdQ').oninput = () => { view.q = $('fdQ').value; view.page = 1; draw(); };
  $('fdPrev').onclick = () => { view.page--; draw(); }; $('fdNext').onclick = () => { view.page++; draw(); };
  $('fdCsv').onclick = () => { const tz = state.site.timezone, day = at => at == null ? '' : new Date(at * 1000).toLocaleDateString('sv-SE', { timeZone: tz });
    downloadFile(`halberd-findings-${day(nowS())}.csv`, csvText(ledgerRows(list, day)), 'text/csv;charset=utf-8'); say(`Downloaded ${num(list.length)} ${pl(list.length, 'finding', 'findings')}.`); };
  draw();
}

// ---- One finding -----------------------------------------------------------------------------------------------------------------
// The five steps. While a repair didn't hold, the steps are those of the next one: what was tried is listed under Details.
const html = s => ({ html: s });   // text that is escaped already
const STEP = { found: 'Found', confirmed: 'Confirmed', approved: 'Approved', done: 'Done', checked: 'Checked' };
const WAITS = { confirmed: 'Waiting for someone who knows the robot', approved: 'Waiting for a decision', done: 'Waiting for the repair', checked: 'Halberd is reading' };
function stepsHtml(f) {
  const s = f.steps, now = { new: 'confirmed', confirmed: 'approved', approved: 'done', checking: 'checked', still: 'approved' }[f.state], stop = { wrong: 'confirmed', left: 'approved' }[f.state], cut = STEPS.indexOf(now || stop || '');
  const last = STEPS.reduce((n, k, i) => s[k] && (cut < 0 || i < cut) ? i : n, 0), tell = {
    found: () => [f.evidence], confirmed: () => [s.confirmed.partly ? `Partly. Also behind it: ${s.confirmed.note}` : s.confirmed.note],
    approved: () => [[s.approved.owner && `For ${s.approved.owner}`, s.approved.due && `${s.approved.owner ? 'by' : 'By'} ${isoDay(s.approved.due)}`].filter(Boolean).join(', ')],
    done: () => [html(repairOf(s.done))],
    checked: () => [s.checked.status === 'fixed' ? `${f.unsure ? 'Normal' : 'It held'}${f.result?.ran ? ` for ${hoursOf(f.result.ran)}` : ''}${f.returned ? ', then it came back' : f.unsure ? ', not known after that' : ''}` : 'It was still there'] };
  return `<ol class="fdsteps" id="fdSteps">${STEPS.map((k, i) => {
    const is = k === now ? 'now' : k === stop ? 'stop' : cut >= 0 && i > cut ? 'none' : s[k] ? 'done' : 'none';
    const text = is === 'done' ? [`${dShort(s[k].at)}, ${s[k].by === 'You' ? 'you' : esc(s[k].by || 'someone')}`, ...tell[k]().filter(Boolean).map(x => x.html || esc(x))]
      : is === 'now' ? [f.state === 'still' ? 'Waiting for another decision' : WAITS[k]] : is === 'stop' ? [k === 'confirmed' ? `Not a problem, ${dShort(f.wrong.at)}` : `Left as it is, ${dShort(f.left.at)}`] : i < last ? ['Not recorded'] : [];
    return `<li data-step="${k}" data-is="${is}"${is === 'now' ? ' aria-current="step"' : ''}><b>${STEP[k]}</b>${text.map((x, j) => `<span class="small${j ? '' : ' muted'}">${x}</span>`).join('')}<span class="vh">${{ done: 'Done', now: 'This step is next', stop: 'It ended here', none: 'Not yet' }[is]}</span></li>`; }).join('')}</ol>`;
}

// The form that approves a repair, for a finding just confirmed and for one whose repair didn't hold.
const approveForm = f => `<form id="fdApprove"><label>What to do<textarea name="action" rows="3" maxlength="300" required>${esc(f.next)}</textarea></label>
<div class="fdtwo"><label>Who (optional)<input name="owner" maxlength="80" autocomplete="off" placeholder="Maintenance"${mayApprove() ? '' : ` value="${esc(myName())}" readonly`}></label><label>By when (optional)<input name="due" type="date"></label></div>
<p class="fderr" role="alert"></p><button type="submit">${mayApprove() ? 'Approve the repair' : 'Take the repair on'}</button><p class="small muted">This makes a task for ${mayApprove() ? 'a person' : 'you'} on Tasks. Nothing is sent to the robot. ${esc(whoCanApprove(meOn()))}</p></form>
<p class="small ap-back" id="fdBack" hidden></p><details class="fixmore" id="fdFacts"><summary>Cost, evidence and who can approve</summary><div></div></details>`;
const leaveForm = `<form id="fdLeave" hidden><label>Why leave it?<input name="why" maxlength="200" autocomplete="off" placeholder="For example: new gripper ordered for March"></label><p class="fderr" role="alert"></p><div class="fdrow"><button type="submit" class="secondary">Leave it as it is</button><button type="button" class="quiet" id="fdLeaveNo">Cancel</button></div></form>`;
const askBack = () => mayApprove() && canKeep(state.data) && ['fdAsk', 'Request changes'];
// What only an owner or a manager may press (engine/acts.js) is not offered to anyone else.
const BOSSES = ['fdLeaveBtn'];
const reopenBtn = () => mayApprove() ? '<button type="button" class="secondary" id="fdReopen">Open it again</button>' : `<p class="small muted">An owner or a manager can open it again.</p>`;
const others = (...list) => `<p class="fdothers">${list.filter(x => x && (mayApprove() || !BOSSES.includes(x[0]))).map(([id, w]) => `<button type="button" class="quiet" id="${id}">${w}</button>`).join('')}</p>`;
const answerForm = f => { const was = f.stored?.answer && f.stored.answer !== 'wrong' ? f.stored.answer : '';
  return `<form id="fdAnswer"><fieldset><legend class="vh">Is it a real problem?</legend>${Object.entries(ANSWERS).filter(([k]) => k !== 'wrong' || mayApprove()).map(([k, w]) => `<label class="fixopt"><input type="radio" name="answer" value="${k}"${k === was ? ' checked' : ''}> ${esc(w)}</label>`).join('')}</fieldset>
<label id="fdCause" hidden><span></span><input name="cause" maxlength="200" autocomplete="off" value="${esc(was ? f.stored.cause || '' : '')}"></label><p class="fderr" role="alert"></p><button type="submit">Save the answer</button></form>`; };
const repairOf = d => d.what === 'Task closed' ? 'The task was closed without saying what was done' : `${esc(d.what)}${d.note ? `: ${esc(d.note.replace(/\.$/, ''))}` : ''}`;

// What the finding asks for now: one question, one form or one thing to know.
const ACT = {
  new: f => `<h2>Is it a real problem?</h2><p class="small muted">Someone who knows the robot decides. Halberd only says what the readings show.</p>${answerForm(f)}${others(['fdRepair', 'It is already repaired'])}`,
  confirmed: f => `<h2>${mayApprove() ? 'Approve a repair' : mayWork() ? 'Take the repair on' : 'Waiting for a decision on the repair'}</h2>${approveForm(f)}${others(askBack(), ['fdLeaveBtn', 'Leave it as it is'], ['fdRepair', 'It is already repaired'], ['fdChange', 'Change the answer'])}${leaveForm}`,
  approved: f => { const a = f.steps.approved, t = (state.data.settings.work || []).find(w => w.id === a.task);
    return `<h2>${mayWork() ? 'Repair it, then say what was done' : 'Waiting for the repair'}</h2><dl class="hkv fddl"><dt>What to do</dt><dd>${esc(t?.action || f.next)}</dd><dt>Who</dt><dd>${esc(a.owner || 'Nobody named')}</dd>${a.due ? `<dt>By</dt><dd>${esc(isoDay(a.due))}</dd>` : ''}</dl>
<button type="button" id="fdRepair">Record the repair</button><p class="small muted">Halberd starts its check when the repair is recorded, not when it is approved.</p>${mayApprove() || (a.owner || '').toLowerCase() === myName().toLowerCase() ? others(['fdTakeBack', mayApprove() ? 'Take back the approval' : 'Give the repair back']) : ''}`; },
  checking: f => { const { ran, need, unread } = f.result, all = ran + need, late = unread ? ' The readings around the first stops after the repair are no longer held, so only the days after those count.' : '';
    // Nothing after the repair can be read yet: no count to show.
    if (need == null) return `<h2>Halberd is checking the repair</h2><p>Nothing to do now. Halberd has no readings from after the repair yet. Once it has, it says whether the repair held.</p>${others(['fdRepair', 'More was done to it'])}`;
    return `<h2>Halberd is checking the repair</h2><p>Nothing to do now. Halberd reads ${hoursOf(need)}${ran ? ' more' : ''}, then says whether it held.${late}</p><div class="meter" role="progressbar" aria-label="Hours read after the repair" aria-valuemin="0" aria-valuemax="${Math.round(all)}" aria-valuenow="${Math.round(ran)}"><span style="width:${all ? (ran / all * 100).toFixed(1) : 0}%"></span></div><p class="small muted">${num(ran)} of ${hoursOf(all)} read</p>${others(['fdRepair', 'More was done to it'])}`; },
  still: f => `<h2>${f.unsure ? 'It stops more than normal again' : 'The repair did not hold'}</h2><p>${repairOf(f.repairs.at(-1))}, on ${dShort(f.repairs.at(-1).at)}. ${f.unsure ? unsureLine(f) : `${f.returned ? 'The problem went away, then came back' : 'The readings after it still show the problem'}, so look for another cause.`}</p>${approveForm(f)}${others(askBack(), ['fdLeaveBtn', 'Leave it as it is'], ['fdRepair', 'It is already repaired again'])}${leaveForm}`,
  fixed: f => { const v = f.value; return `<h2>Fixed, and checked</h2><p>${f.result?.ran ? `The readings stayed normal for ${hoursOf(f.result.ran)} after the repair.` : 'The readings went back to normal after the repair.'}${v.verified ? ` It gained ${parts(v.verified.parts)}.` : ''}</p>
<form id="fdWorthForm"><h3>What was it worth to you?</h3><label>In euro<input name="eur" type="number" min="0" step="1" inputmode="decimal" value="${v.confirmed?.eur ?? ''}"></label><label>How you know<input name="how" maxlength="200" autocomplete="off" placeholder="For example: a Saturday shift not needed" value="${esc(v.confirmed?.how || '')}"></label><p class="fderr" role="alert"></p><button type="submit">${v.confirmed ? 'Change the figure' : 'Save the figure'}</button></form>
${v.verified?.eur != null ? `<form id="fdCredit"><h3>How much of the gain is down to Halberd?</h3><label><span class="vh">Share</span><select name="share"><option value="">Choose a share</option>${SHARES.map(([s, w]) => `<option value="${s}"${v.credited?.share === s ? ' selected' : ''}>${w}</option>`).join('')}</select></label><p class="fderr" role="alert"></p><button type="submit" class="secondary">Save the share</button></form>` : ''}`; },
  back: f => { const d = f.repairs.at(-1), next = f.returned.at && siteFindings().list.find(x => x.subject === f.subject && x.check === f.check && x.from === f.returned.at);
    return `<h2>The repair did not last</h2><p>${repairOf(d)}, on ${dShort(d.at)}. ${f.result?.status === 'fixed' && f.result.ran ? `The readings were normal for ${hoursOf(f.result.ran)} after it, then the problem came back` : 'The problem came back before Halberd had finished checking it'}${f.returned.at ? ` on ${dShort(f.returned.at)}` : ''}. No gain is counted from it.</p>${next ? `<p><a class="btn secondary" href="${hrefOf(next)}">Open the later finding</a></p>` : ''}`; },
  unsure: f => { const d = f.repairs.at(-1); return `<h2>Not known if the repair held</h2><p>${repairOf(d)}, on ${dShort(d.at)}. ${unsureLine(f)} No gain is counted from it.</p>`; },
  gone: f => `<h2>Back to normal</h2><p>The readings went back to normal, and nobody has said why. If someone repaired it, write that down: Halberd can then say what the repair gained.</p><button type="button" class="secondary" id="fdRepair">Record the repair</button>${f.steps.confirmed ? '' : `<h3>Was it a real problem?</h3>${answerForm(f)}`}`,
  left: f => `<h2>Left as it is</h2><p>${esc(f.left.why)}</p><p class="small muted">${esc(f.left.by)}, ${dShort(f.left.at)}</p>${reopenBtn()}`,
  wrong: f => `<h2>Not a problem</h2><p>${esc(f.wrong.why)}</p><p class="small muted">${esc(f.wrong.by)}, ${dShort(f.wrong.at)}</p>${reopenBtn()}`,
};
const SHARES = [[1, 'All of it'], [0.75, 'Three quarters'], [0.5, 'Half'], [0.25, 'A quarter'], [0, 'None of it']], shareWord = s => (SHARES.find(x => x[0] === s)?.[1] || `${Math.round(s * 100)}%`).replace(' of it', '');

// Its four figures, each with what it stands on, or why it is empty.
function worthHtml(f) {
  const v = f.value, e = v.estimated, S = f.state, before = ['new', 'confirmed', 'approved'].includes(S);
  const lost = !e || e.parts == null ? (f.kind === 'arm' ? 'The pace before it isn\'t known' : 'Halberd can\'t count the parts a machine like this loses') : e.seconds != null ? `The robot stood still for ${spell(e.seconds)} in all`
    : e.slower >= 0.01 ? `Its cycles were ${Math.round(e.slower * 100)}% slower while it lasted` : 'Its cycles were no slower while it lasted';
  return `<h2>What it is worth</h2><div class="fdfour" id="fdWorth">${figure('estimated', lossOf(e), `${e?.eur > 0 && e.parts > 0 ? `${parts(e.parts)} lost. ` : ''}${lost}`)}
${figure('confirmed', money(v.confirmed), v.confirmed ? `${esc(v.confirmed.how)}, ${esc(v.confirmed.by === 'You' ? 'you' : v.confirmed.by)}, ${dShort(v.confirmed.at)}` : S === 'fixed' ? 'Your own figure, once you give one' : S === 'unsure' ? 'You gave none' : 'Your own figure, once it is repaired')}
${figure('verified', money(v.verified), v.verified ? `${v.verified.eur > 0 ? `${parts(v.verified.parts)} gained` : 'Gained'} in the ${hoursOf(v.verified.hours || 0)} after the repair, from a faster pace` : before || S === 'gone' ? 'Measured in the hours after a repair' : S === 'checking' ? 'Halberd is reading the hours after the repair' : S === 'unsure' ? 'Nothing is counted while it is not known if the repair held' : S === 'still' || S === 'back' ? 'The repair did not hold' : S === 'fixed' ? 'The problem is gone. The pace didn\'t change, so there are no extra parts to count' : 'No repair to measure')}
${figure('credited', v.credited ? eur(v.credited.eur) : null, v.credited ? `${shareWord(v.credited.share)} of the verified gain, ${esc(v.credited.by === 'You' ? 'you' : v.credited.by)}, ${dShort(v.credited.at)}` : 'The share of the verified gain you put down to Halberd')}</div>${eurPart() || f.kind !== 'arm' ? '' : '<p class="small fdnote">Say what a finished part is worth to see these in euro. <a href="#/settings/setOutput">Set the value of a part</a></p>'}`;
}
function detailsHtml(f, list) {
  const row = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '', near = id => id && list.find(x => x.id === id), link = (x, w) => x ? `<li><a href="${hrefOf(x)}">${w}: ${esc(STATES[x.state].label)}</a><span class="small muted fdsub">${esc(began(x))}, lasted ${lasted(x)}</span></li>` : '';
  const more = link(near(f.before), 'The time before') + link(near(f.after), f.returned || !f.steps.done ? 'It came back' : 'The time after');
  return `<h2>Details</h2><dl class="hkv">${row(f.kind === 'machine' ? 'Machine' : 'Robot', `<a href="${robotHref(f)}">${esc(f.name)}</a>`)}${row('Check', esc(f.check))}${row('Began', esc(began(f)))}${row('Found', dShort(f.found))}${f.open && f.last >= end() - DAY / 2 ? '' : row(f.waits ? 'Last seen' : 'Last read', dShort(f.last - 1))}${row('How sure', esc(SURE[f.sure]))}</dl><p class="small muted fdhow">${esc(f.evidence)}. ${{ clear: 'The readings leave little doubt that something changed; what caused it is known once someone looks.', likely: 'Something probably changed. More hours will say.', early: 'A first sign. It may still pass.' }[f.sure]}</p>
${more ? `<h3>The same check on this robot</h3><ul class="fdtried">${more}</ul>` : ''}<div id="fdHistory"></div>`;
}

// Its parts from Approvals: what stands beside a yes, and its one history (engine/history.js). Both wait for the saved answers.
async function approvalParts(f) {
  const req = requestFor({ id: issueOf(f) }, f), facts = document.querySelector('#fdFacts > div'), box = $('fdHistory');
  if (facts) facts.innerHTML = detailHtml(req);
  const A = await import('./approvals-page.js'), records = await A.historyBlock(box, { finding: f.id });
  if (!records || !facts?.isConnected) return;   // drawn again, or left
  facts.innerHTML = detailHtml(req, earlierOn(records, req));
  const [asked] = sentBack(records, decisions({ records, work: state.data.settings.work || [], findings: [f] })).filter(r => r.ref === req.ref);
  if (asked) { $('fdBack').hidden = false; $('fdBack').textContent = `Changes asked by ${asked.by === 'You' ? 'you' : asked.by || 'someone'}: ${asked.why}`; }
}

// What the drawing needs for each kind of robot or machine (engine/trace.js).
function traceOf(f) {
  const now = end(), timezone = state.site.timezone, base = { now, timezone };
  if (f.kind === 'machine') { const m = state.machines.find(x => `m:${x.m.id}` === f.subject); return m ? traceFor(f, { ...base, machine: m.m }) : null; }
  if (f.kind !== 'arm') { const F = state.data.fleet, robot = F?.robots.find(r => r.id === f.subject); return robot ? traceFor(f, { ...base, robot, hours: F.hours.filter(h => h.id === f.subject) }) : null; }
  const r = state.robots.find(x => x.serial === f.subject); if (!r) return null;
  // Days before the stops held aren't drawn as days without any.
  return traceFor(f, { ...base, hours: r.hours, base: analysis(r)?.base, stories: storiesOf(f.subject), stopsSince: stopsSince() });
}

export function findingPage(id, stay = null) {
  const { list } = siteFindings(), f = findFinding(list, String(id || ''));
  if (!f) return page(`${pageHead({ title: 'Finding not found' })}<p class="lead">No finding on this site has that address. The readings may have gone back to normal before anyone wrote anything down, or the link is from another site.</p><p><a class="btn secondary" href="#/findings">See all findings</a></p>`, 'findings', 'wide');
  const s = standing(f), t = traceOf(f), reading = readingOf(f.fact, f) || f.evidence, stake = f.stake;
  page(`${pageHead({ back: ['#/findings', 'All findings'], title: f.title, status: `<span class="badge" id="fdState">${mark(s.l)}${esc(s.state)}${s.level ? `, ${s.level[0].toLowerCase()}${s.level.slice(1)}` : ''}</span>`, lead: esc(reading),
    sub: `<a href="${robotHref(f)}">${esc(f.name)}</a>${f.area ? `, ${esc(f.area)}` : ''}. ${f.waits ? `${esc(began(f))}, last seen ${esc(dShort(f.last - 1))}` : f.open ? `Since ${esc(began(f))}, ${lasted(f)}` : `${esc(began(f))}, lasted ${lasted(f)}`}.${state.data.demo ? ' <span class="prov simulated">Simulated</span>' : ''}`,
    actions: '<button type="button" class="secondary" id="fdGeorge">Ask George about it</button>' })}
${stepsHtml(f)}
<div class="fdgrid"><div class="fdact panel" id="fdAct" role="region" aria-label="What it asks for next">${ACT[f.state](f)}</div>
<div class="fdmain"><div id="fdTrace"><h2>What the readings show</h2>${f.waits ? `<p id="fdWaits">${esc(waitsLine(f, dShort))}</p>` : ''}${t ? '<div id="fdDraw"></div>' : `<p>${f.old ? 'There is nothing left to draw: Halberd keeps the readings around a stop for 14 days and the rest for six weeks. What was read then is above.' : f.open ? 'There are too few readings to draw yet.' : 'There are too few readings left from then to draw. What was read is above.'}</p>`}</div>
<div class="fdwhy"><div><h2>Why it matters</h2><p>${esc(f.why)}${stake ? ` At its normal pace this robot makes about ${parts(stake.parts)} in 8 hours${stake.eur ? `, worth ${eur(stake.eur)}` : ''}.` : ''}</p></div><div><h2>Where to look first</h2><p>${esc(f.next)}</p></div></div>
<div>${worthHtml(f)}</div></div>
<div id="fdDetails" role="region" aria-label="Details">${detailsHtml(f, list)}</div></div>`, 'findings', 'wide', stay);
  frameSections();
  approvalParts(f);
  $('fdGeorge').onclick = e => askGeorge(e.currentTarget);
  wire(f);
  if (t) drawTrace(t, f);   // last, so a drawing that fails never leaves the forms dead
}

// The drawing at its column's own width, drawn again when that changes. The numbers behind it are a table, one a day.
let seen = null;
function drawTrace(t, f) {
  const box = $('fdDraw'), at = w => { const c = traceChart(t, f, { width: w, timezone: state.site.timezone }), on = box.querySelector('details')?.open;
    box.innerHTML = `${t.form === 'line' ? c.svg + c.legend : c.legend + c.svg}<details class="fdnums"${on ? ' open' : ''}><summary>The numbers, day by day</summary><div class="tablewrap">${c.table}</div></details>`; };
  let w = Math.round(box.clientWidth); at(w || 640); seen?.disconnect();
  (seen = new ResizeObserver(([e]) => { const n = Math.round(e.contentRect.width); if (n && Math.abs(n - w) > 4) { w = n; at(n); } })).observe(box);
}

// ---- What people say about it, saved ------------------------------------------------------------------------------------------------
function wire(f) {
  const all = siteFindings().list, by = () => ({ by: myName(), now: nowS() }), on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
  // After a save the page is drawn again where it was, with the focus on what is asked next.
  const draw = ifHere(() => { findingPage(f.id, '#fdAct'); const h = $('fdAct')?.querySelector('h2'); if (h) { h.tabIndex = -1; queueMicrotask(() => h.focus({ preventScroll: true })); } });   // once the page's windows are drawn (app.js frameSections): moving a heading drops the focus
  const again = said => { draw(); if (said) say(said); };
  // change: the list as it stands when this save's turn comes, to the new one, or to null when there is nothing to save (past says why).
  // then: what to do once it is saved, before the page is drawn again.
  const save = async (key, change, note, said, past = PAST.text, then = null) => { const ok = await saveList(state.data, key, change, `${note}: ${f.title}, ${f.name}`.slice(0, 120), logSubject(f.subject)); if (ok) await then?.(); again(ok ? said : past); };
  // Without open tasks made for an earlier occurrence, which do not stand for this one.
  const current = l => currentWork(siteFindings().list, l);
  const asks = next => requestFor({ id: issueOf(f) }, { ...f, next });
  // A yes or a no is kept as the approval form keeps it. why: for a no, in the person's words.
  const keep = (answer, why, made, next = f.next, eur = '') => () => keepAfter(withCost(asks(next), eur), { answer, why, made: made() });
  // What is wrong with a form is said beside it, or by the app when its page has been left.
  const form = (id, fn) => { const el = $(id); if (!el) return; el.noValidate = true;
    el.onsubmit = e => { e.preventDefault(); const err = el.querySelector('.fderr'); err.textContent = ''; const b = el.querySelector('[type=submit]'); b.disabled = true;
      Promise.resolve().then(() => fn(new FormData(el), el)).catch(x => { if (!el.isConnected) return say(x.message, true); err.textContent = x.message; el.querySelector('input:not([type=radio]), select, textarea')?.focus(); }).finally(() => { b.disabled = false; }); }; };
  const answering = () => { const el = $('fdAnswer'); if (!el) return; const box = $('fdCause'), ask = { partly: 'What else is behind it?', wrong: 'Why is it not a problem?' };
    const show = () => { const w = ask[el.answer.value]; box.hidden = !w; if (w) box.querySelector('span').textContent = w; }; el.onchange = show; show();
    form('fdAnswer', d => { const answer = d.get('answer'); return save('findings', l => !f.stored?.answer && asKept(f, l).stored?.answer ? null : answerFinding(l, asKept(f, l), { answer, cause: ask[answer] ? d.get('cause') : '', ...by() }, all), { right: 'Confirmed', partly: 'Partly confirmed', wrong: 'Not a problem' }[answer], answer === 'wrong' ? 'Saved. It is closed, with your reason.' : 'Saved as a real problem. Next, approve a repair.', PAST.text, answer === 'wrong' ? keep('no', d.get('cause'), () => `finding:${f.id}`) : null); }); };
  answering();
  if ($('fdApprove')) myLimit(state.data).then(n => { if (n != null) $('fdApprove')?.querySelector('.fdtwo').insertAdjacentHTML('beforeend', COST_FIELD); });
  form('fdApprove', d => { if (!String(d.get('action')).trim()) throw new Error('Say what to do, in a few words.');
    let task;
    return save('work', l => { if (openFor(current(l), { issue: issueOf(f) })) return null;
      const next = addTask(l, { title: `${f.title}, ${f.name}`, action: d.get('action'), owner: d.get('owner'), due: d.get('due'), eur: d.get('eur'), href: hrefOf(f), issue: issueOf(f) }, by()); task = next[0].id; return next; },
    mayApprove() ? 'Approved a repair' : 'Took on a repair', mayApprove() ? 'Approved. It is now a task on Tasks.' : 'It is now your task on Tasks.', 'There is already an open task for this. It is on Tasks.', keep('yes', '', () => `task:${task}`, String(d.get('action')), d.get('eur'))); });
  form('fdLeave', d => save('findings', l => leaveFinding(l, asKept(f, l), { why: d.get('why'), ...by() }, all), 'Left as it is', 'Saved. It is closed, with your reason.', PAST.text, keep('no', d.get('why'), () => `finding:${f.id}`)));
  on('fdAsk', async () => { const open = () => !openFor(current(state.data.settings.work || []), { issue: issueOf(f) });
    if (await askApproval({ ...asks(f.next), open: 'changes', current: open })) again('Sent back. It stays until someone approves or rejects it.'); else $('fdAsk')?.focus(); });
  form('fdWorthForm', d => save('findings', l => worthFinding(l, asKept(f, l), { eur: d.get('eur'), how: d.get('how'), ...by() }, all), 'Gave its worth', 'Saved. This is your own figure, kept apart from Halberd\'s.'));
  form('fdCredit', d => { if (d.get('share') === '') throw new Error('Choose a share first.'); return save('findings', l => creditFinding(l, asKept(f, l), { share: d.get('share'), ...by() }, all), 'Credited a share', 'Saved.'); });
  on('fdLeaveBtn', () => { $('fdLeave').hidden = false; $('fdLeave').why.focus(); });
  on('fdLeaveNo', () => { $('fdLeave').hidden = true; $('fdLeaveBtn').focus(); });
  on('fdChange', () => { $('fdAct').innerHTML = `<h2>Is it a real problem?</h2>${answerForm(f)}${others(['fdKeep', 'Keep the answer'])}`; answering(); on('fdKeep', () => again()); $('fdAnswer').querySelector(':checked, input').focus(); });
  on('fdRepair', async e => { const b = e.currentTarget, done = await askRepair({ title: `${f.title}, ${f.name}`, serial: f.subject, checks: [f.check], l: f.worst }); if (done) again(); else b.focus(); });
  on('fdTakeBack', e => busy(e.currentTarget, () => save('work', l => { const left = takeBack(l, f.steps.approved?.task); return left.length < l.length ? left : null; }, 'Took back the approval', 'Taken back. The task is gone from Tasks.')));
  on('fdReopen', e => busy(e.currentTarget, () => save('findings', l => reopenFinding(l, asKept(f, l), all), 'Opened again', 'Open again.')));
}
