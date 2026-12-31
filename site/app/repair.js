// "What did you do?": the one question asked before a problem's work counts as done, wherever that happens (Tasks, the
// floor, Today or the finding's own page), and the one place its answer is saved. The repair is written down and the tasks
// made for it are closed in the same change, so Halberd's check of the repair always starts. Loaded when first needed.
import { state, say, myName } from './app.js';
import { saveLists, logActivity } from './data.js';
import { esc, plain } from './api.js';
import { recordRepair, takeBack, costOf } from './engine/work.js';
import { myLimit, mayApprove, COST_FIELD } from './limit.js';
import { onFactoryClock } from './engine/business.js';
import { findFinding, answerFinding } from './engine/ledger.js';
import { siteFindings } from './findings.js';
import { detailHtml, loadApprovals, canKeep, keepAnswer, keepAfter } from './approval-form.js';
import { requestFor, withCost, earlierOn, recordOf } from './engine/approvals.js';

const WHAT = ['Adjusted or reset', 'Replaced a part', 'Cleaned', 'Changed the program', 'Something else'], NOTHING = 'Nothing was done';
const nowS = () => Math.floor(Date.now() / 1000);
const clock = (t, timeZone) => new Date(t * 1000).toLocaleString('sv-SE', { timeZone }).slice(0, 16).replace(' ', 'T');
// A finding with what people have said about it as the list has it now, not as it was when the page was drawn.
export const asKept = (f, kept) => ({ ...f, stored: kept.find(x => x.id === (f.stored?.id || f.id)) });
// Where the activity log files it: on the robot's timeline, or the site's for a machine.
export const logSubject = serial => /^[A-Za-z0-9._-]{1,60}$/.test(serial) ? `robot:${serial}` : 'site';

// x: { title (what the work was for), serial, checks, l (how bad it was), nothing (offer "Nothing was
// done", for closing a task), ok (the button) }. Resolves { at, what } once saved, { nothing: true } when the task went
// without a repair, or null when the question was left.
export function askRepair(x) {
  const tz = state.site.timezone, opened = clock(nowS(), tz);
  const found = x.checks.map(c => findFinding(siteFindings().list, `${x.serial}:${c}`)).filter(Boolean), after = found.length ? Math.min(...found.map(f => f.from)) : null;
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'askdlg fixdlg'; d.setAttribute('aria-labelledby', 'fixH');
    d.innerHTML = `<form><h2 id="fixH">What did you do?</h2><p class="small muted">${esc(x.title)}. Halberd then reads the running hours after it and says whether it held.</p>
<fieldset><legend class="vh">What was done</legend>${[...WHAT, ...(x.nothing ? [NOTHING] : [])].map(w => `<label class="fixopt"><input type="radio" name="what" value="${esc(w)}" required> ${esc(w)}</label>`).join('')}</fieldset>
<label>Note (optional) <input name="note" maxlength="120" autocomplete="off" placeholder="For example: air regulator replaced"></label>
<label>When it was done <input name="at" type="datetime-local" value="${opened}" max="${opened}" required></label>
<label class="fixopt"><input type="checkbox" name="tested"> The machine was tested afterwards</label>
<details class="fixmore"><summary>Add the hours and parts it took</summary><div class="fixcost"><label>Hours of work <input name="labourH" type="number" min="0" max="1000" step="0.25" inputmode="decimal"></label><label>Parts, € <input name="partsEur" type="number" min="0" step="0.01" inputmode="decimal"></label></div></details>
<p class="fixerr" role="alert"></p>
<div class="askrow"><button type="button" class="secondary">Cancel</button><button type="submit">${esc(x.ok || 'Record the repair')}</button></div></form>`;
    document.body.append(d);
    const f = d.querySelector('form'), go = f.querySelector('[type=submit]'), stop = d.querySelector('button.secondary'), end = v => { d.close(); d.remove(); done(v); };
    f.noValidate = true;   // what is missing is said beside the form, in the same words every time
    // It stays open while it saves: the repair is on its way, and pressing again would write it down twice. A browser lets a second
    // Escape close a window whatever the page says, so it is opened again.
    const saves = on => { stop.disabled = on; if (on) go.setAttribute('aria-busy', 'true'); else go.removeAttribute('aria-busy'); };
    stop.onclick = () => end(null);
    d.addEventListener('cancel', e => { e.preventDefault(); if (!stop.disabled) end(null); });
    d.addEventListener('close', () => { if (d.isConnected && stop.disabled) d.showModal(); });
    // "Nothing was done" has no time and no cost.
    f.onchange = () => { const none = f.what.value === NOTHING; for (const n of ['note', 'at', 'tested', 'labourH', 'partsEur']) f[n].disabled = none; };
    // Saved is saved: its line in the activity log gets two seconds, so the page drawn next shows it, and one that is late or fails
    // is not the repair failing.
    const save = async (change, note) => { if (await saveLists(state.data, change)) await Promise.race([logActivity(state.data, note, logSubject(x.serial)), new Promise(r => setTimeout(r, 2000))]); };
    f.onsubmit = async e => {
      e.preventDefault(); if (stop.disabled) return;   // one press, one repair
      const now = nowS(), err = f.querySelector('.fixerr'); err.textContent = '';
      saves(true);
      try {
        if (f.what.value === NOTHING) {
          await save(s => ({ work: takeBack(s.work || [], x.task) }), `Closed with nothing done: ${x.title}`);
          end({ nothing: true }); say('Task closed. No repair is recorded.'); return;
        }
        const at = f.at.value === opened ? now : f.at.value ? Date.parse(onFactoryClock(f.at.value, tz)) / 1000 : NaN;
        const r = { serial: x.serial, checks: x.checks, l: x.l || found[0]?.worst, what: f.what.value, note: f.note.value, labourH: f.labourH.value, partsEur: f.partsEur.value, tested: f.tested.checked, at, after };
        await save(s => recordRepair({ work: s.work, fixes: s.fixes }, r, { by: myName(), now }), `Repaired: ${x.title}. ${f.what.value}${f.note.value.trim() ? `: ${f.note.value.trim()}` : ''}`);
        end({ at, what: f.what.value }); say('Recorded. Halberd now reads the running hours after it, and says whether it held.');
      } catch (x2) { err.textContent = plain(x2).message; saves(false); }
    };
    d.showModal(); f.querySelector('input[name=what]').focus();
  });
}

// "Is it a real problem?": asked before anyone takes on a problem nobody has confirmed, wherever that happens. One press answers:
// "Yes" saves at once, the other two first ask for a few words. x: an item of the inbox. answer: what they already said, so it
// opens on that answer's words. owner, due: what the page has already been given. Resolves { by } when there is nothing to ask:
// who answered before, or '' (with past: true when an answer was given, as it can't be kept). Else { answer, wrong, owner, due, eur, keep },
// answer(findings) being the list with the answer in it, still to be saved, and keep(made) keeping the yes or no as the approval
// form does, once it is saved. eur is asked only of someone with a spending limit. null when it was left, or changes were asked
// for (which is kept here).
export function askReal(x, answer = '', { owner = '', due = '' } = {}) {
  const { list } = siteFindings(), f = findFinding(list, x.id);
  if (!f || f.state !== 'new') return Promise.resolve({ by: f?.stored?.answer ? f.stored.by || 'someone' : '', ...(answer && { past: true }) });
  const boss = mayApprove(state.data); if (!boss) { owner = myName(); if (answer === 'wrong') answer = ''; }
  return new Promise(done => {
    const d = document.createElement('dialog'), more = { partly: ['What else is behind it?', boss ? 'Approve the repair' : 'Take the repair on'], wrong: ['Why is it not a problem?', 'Close it'], changes: ['What should change?', 'Send back'] }; d.className = 'askdlg fixdlg'; d.setAttribute('aria-labelledby', 'realH');
    d.innerHTML = `<form><h2 id="realH" tabindex="-1">Is it a real problem?</h2><p class="small muted">${esc(f.title)}, ${esc(f.name)}. ${esc(f.evidence)}. Someone who knows the robot decides.</p>${x.next ? `<p>What would be done: ${esc(x.next)}</p>` : ''}
<details class="fixmore"${owner || due ? ' open' : ''}><summary>Set an owner and a due date</summary><div class="fixcost"><label>Owner <input name="owner" maxlength="80" autocomplete="off" value="${esc(owner)}"${boss ? '' : ' readonly'}></label><label>Due <input name="due" type="date" value="${esc(due)}"></label></div></details>
${boss ? '' : '<p class="small muted">An owner or a manager can say it is not a problem, or give the repair to someone else.</p>'}<label id="realWhy" hidden><span></span> <input name="cause" maxlength="200" autocomplete="off"></label><p class="fixerr" role="alert"></p>
<div class="askrow askstack"><button type="button" data-answer="right">${boss ? 'Yes, approve the repair' : 'Yes, take the repair on'}</button><button type="button" class="secondary" data-answer="partly">Partly</button>${boss ? '<button type="button" class="quiet" data-answer="wrong">No, not a problem</button>' : ''}${boss && canKeep(state.data) ? '<button type="button" class="quiet" data-answer="changes">Request changes</button>' : ''}
<button type="submit" hidden></button><button type="button" class="quiet" data-back hidden>Back</button><button type="button" class="quiet" data-cancel>Cancel</button></div></form>`;
    document.body.append(d);
    const form = d.querySelector('form'), why = d.querySelector('#realWhy'), go = form.querySelector('[type=submit]'), back = form.querySelector('[data-back]'), err = d.querySelector('.fixerr');
    const end = v => { d.close(); d.remove(); done(v); };
    let step = '';   // the answer whose words are being asked for, or '' while the three answers show
    const show = a => { step = more[a] ? a : ''; err.textContent = ''; why.hidden = go.hidden = back.hidden = !step;
      form.querySelectorAll('[data-answer]').forEach(b => { b.hidden = !!step; });
      form.querySelector('details').hidden = step === 'wrong' || step === 'changes';   // no task is made, so there is nobody to give it to
      if (step) { [why.querySelector('span').textContent, go.textContent] = more[step]; form.cause.focus(); } };
    const req = addFacts(d, x, f);
    const answered = async a => {
      try {
        // Nothing about the problem changes: the request is kept, and shown until someone says yes or no.
        if (a === 'changes') { recordOf(req, { answer: a, why: form.cause.value });
          form.querySelectorAll('button').forEach(b => { b.disabled = true; });
          await keepAnswer(req, { answer: a, why: form.cause.value }); end(null); return say('Sent back. It stays on Approvals until someone approves or rejects it.'); }
        const said = { answer: a, cause: more[a] ? form.cause.value : '', by: myName(), now: nowS() }, answer = kept => answerFinding(kept, asKept(f, kept), said, list);
        const eur = a === 'wrong' ? undefined : costOf(form.eur?.value);
        answer([]);   // says what is missing while the question is still open
        form.querySelectorAll('button').forEach(b => { b.disabled = true; });
        const why = more[a] ? form.cause.value : '';
        end({ answer, wrong: a === 'wrong', owner: form.owner.value.trim(), due: form.due.value, eur, keep: made => keepAfter(withCost(req, eur), { answer: a === 'wrong' ? 'no' : 'yes', why, made }) });
      } catch (er) { form.querySelectorAll('button').forEach(b => { b.disabled = false; }); err.textContent = plain(er).message; }
    };
    form.noValidate = true;
    form.querySelectorAll('[data-answer]').forEach(b => b.onclick = () => (more[b.dataset.answer] ? show(b.dataset.answer) : answered(b.dataset.answer)));
    back.onclick = () => { const was = step; show(''); form.querySelector(`[data-answer="${was}"]`).focus(); };
    d.querySelector('[data-cancel]').onclick = () => end(null);
    d.addEventListener('cancel', e => { e.preventDefault(); end(null); });
    form.onsubmit = e => { e.preventDefault(); if (step) answered(step); };   // Enter in the owner's field answers nothing
    d.showModal(); if (more[answer]) show(answer); else d.querySelector('#realH').focus();
    myLimit(state.data).then(n => { if (n == null || !d.isConnected) return;
      const box = form.querySelector('details'); box.querySelector('.fixcost').insertAdjacentHTML('beforeend', COST_FIELD); box.querySelector('summary').textContent = 'Set an owner, a due date and the cost'; box.open = true; });
  });
}
// "Yes" approves a repair, so the facts the approval form gives are here too, closed until someone wants them.
function addFacts(d, x, f) {
  const req = requestFor(x, { ...f, next: x.next || f.next });
  d.querySelector('#realWhy').insertAdjacentHTML('beforebegin', `<details class="fixmore ap-more"><summary>Cost, evidence and who can approve</summary><div>${detailHtml(req)}</div></details>`);
  loadApprovals().then(list => { d.querySelector('.ap-more > div').innerHTML = detailHtml(req, earlierOn(list, req)); }).catch(() => { d.querySelector('.ap-more > div').innerHTML = detailHtml(req, [], true); });   // earlier decisions are a help
  // A link to the evidence leaves the question.
  d.addEventListener('click', e => { if (e.target.closest('.ap-facts a')) d.dispatchEvent(new Event('cancel', { cancelable: true })); });
  return req;
}
