// The one form that asks a person to approve something. Every page that needs a yes calls askApproval and nothing else.
//   request: { kind, title, why, affects, eur, basis, effect, evidence: [{ text, href }], subject }
//            ref may also be given: the record it is about (a finding's "robot:check"), so its history can find the answer;
//            and current(), false once someone else has dealt with it, when nothing is saved.
//   returns { answer: 'yes' | 'no' | 'changes', why } once it is saved, or null when nobody answered.
// The answer is saved as an `approval` record (in a demo, or on a site that can keep records) and noted in the activity log.
// A yes changes no machine and no order: the page that asked makes the task, or says a person may go ahead.
import { state, dataEnd } from './app.js';
import { loadRecords, recordsOf, saveRecord } from './records.js';
import { logActivity } from './data.js';
import { esc, plain } from './api.js';
import { levelOf, recordOf, noteOf, subjectFor, earlierOn, moneyLine, demoApprovals, WHO, ANSWERS } from './engine/approvals.js';

export const canKeep = data => !!(data.demo || data.keeps);
// The site's approval records, with the demo's examples under what was answered here. In a demo they are read again each
// time: another page may have read the list before these examples were put under it.
export async function loadApprovals(data = state.data) {
  if (!canKeep(data)) return [];
  if (data.demo && data.records) delete data.records.approval;
  const robots = [...new Set(data.hours.map(h => h.robot.serial))].map(serial => ({ serial, name: data.settings.robots?.[serial]?.name || serial }));
  await loadRecords(data, ['approval'], data.demo ? { approval: demoApprovals({ factory: data.factory, robots, jobs: data.settings.jobs || [], end: dataEnd() }) } : {});
  return recordsOf(data, 'approval');
}
export const apDay = at => new Date(at * 1000).toLocaleDateString('en-IE', { timeZone: state.site.timezone, day: 'numeric', month: 'short', year: 'numeric' });
const link = e => /^(#|https:\/\/)/.test(e.href || '') ? `<a href="${esc(e.href)}">${esc(e.text)}</a>` : esc(e.text);

// What someone needs to see before they answer: the same facts wherever a yes is asked. earlier: decisions about the same.
export function detailHtml(r, earlier = []) {
  const row = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '', evidence = (r.evidence || []).filter(e => e?.text);
  return `<dl class="ap-facts">${row('Why', esc(r.why))}${row('Affects', esc([].concat(r.affects || []).join(', ')))}${row('If approved', esc(r.effect))}
${row('Cost', esc(r.eur == null && r.basis ? r.basis : moneyLine(r.eur, r.basis)))}${row('Evidence', evidence.map(link).join('<br>'))}${row('Who can approve', esc(WHO))}
${row('Decided before', earlier.map(d => `${esc(ANSWERS[d.answer])} by ${esc(d.by === 'You' ? 'you' : d.by || 'someone')}, ${esc(apDay(d.at))}: ${esc(d.title)}${d.why ? `. ${esc(d.why)}` : ''}`).join('<br>'))}</dl>`;
}

const MORE = { no: ['Why not?', 'Reject'], changes: ['What should change?', 'Send back'] };
export async function askApproval(r) {
  const data = state.data, never = levelOf(r.kind, r) === 'never';
  const records = await loadApprovals(data).catch(() => []);   // earlier decisions are a help; the question is asked without them
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'askdlg fixdlg ap-dlg'; d.setAttribute('aria-labelledby', 'apH');
    d.innerHTML = `<form><h2 id="apH" tabindex="-1">${esc(r.title)}</h2>${detailHtml(r, earlierOn(records, r))}
<p class="small muted">${never ? 'Halberd does not offer this, so nobody can approve it here. Settings and commands for a machine are changed at the machine.' : 'Your answer is written down. It does not change a machine or an order.'}</p>
<label class="ap-why" hidden><span></span><input name="why" maxlength="200" autocomplete="off"></label><p class="fixerr" role="alert"></p>
<div class="askrow ap-row">${never ? '<button type="button" class="secondary" data-cancel>Close</button>' : `<button type="button" class="quiet" data-cancel>Cancel</button><button type="button" class="quiet" data-back hidden>Back</button>
<button type="button" class="quiet" data-answer="changes">Request changes</button><button type="button" class="secondary" data-answer="no">Reject</button><button type="button" data-answer="yes">Approve</button><button type="submit" hidden></button>`}</div></form>`;
    document.body.append(d);
    const form = d.querySelector('form'), why = d.querySelector('.ap-why'), go = form.querySelector('[type=submit]'), back = form.querySelector('[data-back]'), err = d.querySelector('.fixerr');
    let step = '', saving = false;
    const end = v => { removeEventListener('hashchange', leave); d.close(); d.remove(); done(v); }, leave = () => end(null);
    const show = a => { step = MORE[a] ? a : ''; err.textContent = ''; why.hidden = go.hidden = back.hidden = !step;
      form.querySelectorAll('[data-answer]').forEach(b => { b.hidden = !!step; });
      if (step) { [why.querySelector('span').textContent, go.textContent] = MORE[step]; form.why.focus(); } };
    const answered = async answer => {
      if (saving) return;
      err.textContent = '';
      try {
        const rec = recordOf(r, { answer, why: MORE[answer] ? form.why.value : '' }), note = noteOf(r, rec), subject = subjectFor(r.subject);
        if (r.current && !r.current()) throw new Error('Someone has already dealt with this, so nothing is saved. Press Cancel to see where it stands.');
        saving = true; form.setAttribute('aria-busy', 'true');
        if (canKeep(data)) await saveRecord(data, 'approval', rec, { note, subject }); else await logActivity(data, note, subject);
        end({ answer, why: rec.why });
      } catch (e) { saving = false; form.removeAttribute('aria-busy'); err.textContent = plain(e).message; if (step) form.why.focus(); }
    };
    form.noValidate = true;
    form.querySelectorAll('[data-answer]').forEach(b => b.onclick = () => (MORE[b.dataset.answer] ? show(b.dataset.answer) : answered(b.dataset.answer)));
    if (back) back.onclick = () => { const was = step; show(''); form.querySelector(`[data-answer="${was}"]`).focus(); };
    form.onsubmit = e => { e.preventDefault(); if (step) answered(step); };
    d.querySelector('[data-cancel]').onclick = () => end(null);
    d.addEventListener('cancel', e => { e.preventDefault(); end(null); });
    addEventListener('hashchange', leave);   // a link to the evidence leaves the question
    d.showModal(); d.querySelector('#apH').focus();
  });
}
