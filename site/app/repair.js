// "What did you do?": the one question asked before a problem's work counts as done, wherever that happens (Tasks, the
// floor, Today or the finding's own page), and the one place its answer is saved. The repair is written down and the tasks
// made for it are closed in the same change, so Halberd's check of the repair always starts. Loaded when first needed.
import { state, say, myName } from './app.js';
import { saveLists } from './data.js';
import { esc } from './api.js';
import { recordRepair, takeBack } from './engine/work.js';
import { onFactoryClock } from './engine/business.js';
import { findFinding, answerFinding, ANSWERS } from './engine/ledger.js';
import { siteFindings } from './findings.js';

const WHAT = ['Adjusted or reset', 'Replaced a part', 'Cleaned', 'Changed the program', 'Something else'], NOTHING = 'Nothing was done';
const nowS = () => Math.floor(Date.now() / 1000);
const clock = (t, timeZone) => new Date(t * 1000).toLocaleString('sv-SE', { timeZone }).slice(0, 16).replace(' ', 'T');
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
<details class="fixmore"><summary>Add the hours and parts it took</summary><div class="fixcost"><label>Hours of work <input name="labourH" type="number" min="0" max="1000" step="0.25" inputmode="decimal"></label><label>Parts, € <input name="partsEur" type="number" min="0" step="0.01" inputmode="decimal"></label></div></details>
<p class="fixerr" role="alert"></p>
<div class="askrow"><button type="button" class="secondary">Cancel</button><button type="submit">${esc(x.ok || 'Record the repair')}</button></div></form>`;
    document.body.append(d);
    const f = d.querySelector('form'), go = f.querySelector('[type=submit]'), end = v => { d.close(); d.remove(); done(v); };
    f.noValidate = true;   // what is missing is said beside the form, in the same words every time
    d.querySelector('button.secondary').onclick = () => end(null);
    d.addEventListener('cancel', e => { e.preventDefault(); end(null); });
    // "Nothing was done" has no time and no cost.
    f.onchange = () => { const none = f.what.value === NOTHING; for (const n of ['note', 'at', 'labourH', 'partsEur']) f[n].disabled = none; };
    f.onsubmit = async e => {
      e.preventDefault();
      const s = state.data.settings, now = nowS(), work = s.work || [], fixes = s.fixes || [], err = f.querySelector('.fixerr'); err.textContent = '';
      go.setAttribute('aria-busy', 'true');
      try {
        if (f.what.value === NOTHING) {
          await saveLists(state.data, { work: x.checks.reduce((l, c) => takeBack(l, `${x.serial}:${c}`), work) }, `Closed with nothing done: ${x.title}`, logSubject(x.serial));
          end({ nothing: true }); say('Task closed. No repair is recorded.'); return;
        }
        const at = f.at.value === opened ? now : f.at.value ? Date.parse(onFactoryClock(f.at.value, tz)) / 1000 : NaN;
        const next = recordRepair({ work, fixes }, { serial: x.serial, checks: x.checks, l: x.l || found[0]?.worst, what: f.what.value, note: f.note.value, labourH: f.labourH.value, partsEur: f.partsEur.value, at, after }, { by: myName(), now });
        await saveLists(state.data, next, `Repaired: ${x.title}. ${f.what.value}${f.note.value.trim() ? `: ${f.note.value.trim()}` : ''}`, logSubject(x.serial));
        end({ at, what: f.what.value }); say('Recorded. Halberd now reads the running hours after it, and says whether it held.');
      } catch (x2) { err.textContent = x2.message; go.removeAttribute('aria-busy'); }
    };
    d.showModal(); f.querySelector('input[name=what]').focus();
  });
}

// "Is it a real problem?": asked before anyone takes on a problem nobody has confirmed, wherever that happens. x: an item of the
// inbox. Resolves {} when there is nothing to ask, { findings, wrong } with the answer still to be saved, or null when it was left.
export function askReal(x, answer = '') {
  const { list } = siteFindings(), f = findFinding(list, x.id);
  if (!f || f.state !== 'new') return Promise.resolve(answer ? { answered: true } : {});
  return new Promise(done => {
    const d = document.createElement('dialog'), more = { partly: 'What else is behind it?', wrong: 'Why is it not a problem?' }; d.className = 'askdlg fixdlg'; d.setAttribute('aria-labelledby', 'realH');
    d.innerHTML = `<form><h2 id="realH">Is it a real problem?</h2><p class="small muted">${esc(f.title)}, ${esc(f.name)}. ${esc(f.evidence)}. Someone who knows the robot decides.</p>
<fieldset><legend class="vh">Your answer</legend>${Object.entries(ANSWERS).map(([k, w]) => `<label class="fixopt"><input type="radio" name="answer" value="${k}"> ${esc(w)}</label>`).join('')}</fieldset>
<label id="realWhy" hidden><span></span> <input name="cause" maxlength="200" autocomplete="off"></label><p class="fixerr" role="alert"></p>
<div class="askrow"><button type="button" class="secondary">Cancel</button><button type="submit">Make the task</button></div></form>`;
    document.body.append(d);
    const form = d.querySelector('form'), why = d.querySelector('#realWhy'), end = v => { d.close(); d.remove(); done(v); };
    form.noValidate = true;
    form.onchange = () => { const a = form.answer.value; why.hidden = !more[a]; if (more[a]) why.querySelector('span').textContent = more[a]; form.querySelector('[type=submit]').textContent = a === 'wrong' ? 'Close it' : 'Make the task'; };
    d.querySelector('button.secondary').onclick = () => end(null);
    d.addEventListener('cancel', e => { e.preventDefault(); end(null); });
    form.onsubmit = e => { e.preventDefault(); const answer = form.answer.value;
      try { end({ findings: answerFinding(state.data.settings.findings || [], f, { answer, cause: more[answer] ? form.cause.value : '', by: myName(), now: nowS() }, list), wrong: answer === 'wrong' }); }
      catch (er) { d.querySelector('.fixerr').textContent = er.message; } };
    d.showModal(); if (answer) { form.answer.value = answer; form.onchange(); }
    form.querySelector(answer && more[answer] ? '#realWhy input' : 'input').focus();
  });
}
