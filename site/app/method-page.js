// Instructions (#/orders/instructions, /<part>.<step> and /<part>.<step>.<revision>): what each step of a part is worked to. Each revision is approved by an owner or a
// manager, an approved one never changes, and the newest is the one Work shows and a report names. Checks on it are made before the step is finished.
// The rules are in engine/methods.js and supabase/running.sql.
import { state, page, pageHead, say, ask, busy, words, myName } from './app.js';
import { freshRecords, recordsOf, saveRecord, removeRecord } from './records.js';
import { canPlan } from './plans.js';
import { mayApprove, mayWork, BOSS } from './limit.js';
import { nameAt } from './stepwork-text.js';
import { STATES, current, standing, methodId, limitsText } from './engine/methods.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many, $ = id => document.getElementById(id);
const link = (part, step) => `#/orders/instructions/${encodeURIComponent(`${part}.${step}`)}`;
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const sim = () => state.data.demo ? '<span class="prov simulated">Simulated</span>' : '', who = n => esc(n === 'You' ? 'you' : n);
const methods = () => recordsOf(state.data, 'method'), parts = () => recordsOf(state.data, 'part');
const OPEN = ['draft', 'review'];
// A part's steps as its route has them now, each with its revisions, newest first.
const stepsFor = p => (p.route || []).map((r, k) => { const of = methods().filter(m => m.part === p.id && m.step === k + 1).sort((a, b) => b.n - a.n); return { p, n: k + 1, station: r.station, note: r.note, of, now: current(of, p.id, k + 1, r.station), next: of.find(m => OPEN.includes(m.state)) }; });
let kit = null;

export async function methodPage(sub, given) {
  kit = given; const data = state.data, here = location.hash, off = why => page(kit.frame('', `<p>${why}</p>`), 'orders');
  if (!canPlan(data)) return off('Instructions are kept with the site\'s own records, and these are not switched on for this site yet.');
  try { await freshRecords(data, ['part', 'method']); } catch { return location.hash === here && off('Instructions could not be read just now. Reload to try again.'); }
  if (location.hash !== here) return;
  if (!sub) return listView();
  const at = /^(.+?)\.(\d+)(?:\.(\d+))?$/.exec(sub), x = at && parts().filter(p => p.id === at[1]).flatMap(stepsFor).find(y => y.n === +at[2]);
  return x ? oneView(x) : page(`${pageHead({ back: ['#/orders/instructions', 'All instructions'], title: 'Step not found' })}<p>No part on this site has that step now.</p>`, 'orders');
}

function listView() {
  const all = parts().flatMap(stepsFor), told = all.filter(x => x.now?.state === 'approved').length, wait = all.filter(x => x.next?.state === 'review').length, gone = all.filter(x => x.now?.state === 'withdrawn').length;
  const lead = !all.length ? 'No part has a route yet, so there is no step to write an instruction for.' : `${told ? words(told, true) : 'None'} of ${words(all.length)} ${s(all.length, 'step')} ${told === 1 ? 'has' : 'have'} an instruction to work to.${wait ? ` ${words(wait, true)} ${s(wait, 'waits', 'wait')} for approval.` : ''}${gone ? ` ${words(gone, true)} ${s(gone, 'was', 'were')} withdrawn, and no work can be reported there but a stop.` : ''}`;
  page(kit.frame(lead, `<div class="od-body">${all.length ? parts().filter(p => p.route?.length).map(p => `<h2>${esc(p.name)}</h2><div class="tablewrap"><table class="ftable stack-sm od-table me-table"><thead><tr><th scope="col">Step</th><th scope="col">Work to</th><th scope="col">Coming next</th></tr></thead><tbody>${stepsFor(p).map(x => `<tr><td><a class="reclink" href="${link(p.id, x.n)}"><b>${x.n}. ${esc(x.note || nameAt(x.station))}</b></a><span class="small muted od-sub">${esc(nameAt(x.station))}</span></td>
<td>${!x.now ? '<span class="muted">No instruction</span>' : x.now.state === 'withdrawn' ? `${mark('act')}Withdrawn` : `Revision ${x.now.n}${x.now.checks.length ? `, with ${words(x.now.checks.length)} ${s(x.now.checks.length, 'check')}` : ''}`}</td><td>${x.next ? `${x.next.state === 'review' ? mark('watch') : ''}Revision ${x.next.n}, ${STATES[x.next.state].toLowerCase()}` : '<span class="muted">Nothing</span>'}</td></tr>`).join('')}</tbody></table></div>`).join('') : '<p><a class="btn" href="#/flow/parts">Add a part and its route</a></p>'}
<p class="small muted">A step with no instruction can still be worked. Once one is approved, a report there says which revision it was worked to. An order in the plan uses the steps it was released with.</p></div>`), 'orders');
}

const card = m => `<ol class="od-basis">${m.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ol>${m.checks.length ? `<h3>Checked before the step is finished</h3><ul>${m.checks.map(c => `<li>${esc(c.what)}${limitsText(c) && `: ${esc(limitsText(c))}`}</li>`).join('')}</ul>` : '<p class="small muted">No checks before the step is finished.</p>'}${m.note ? `<p class="small">What changed: ${esc(m.note)}</p>` : ''}`;
const past = m => [m.writtenAt && `Written by ${who(m.writtenBy)}, ${esc(clock(m.writtenAt))}`, m.approvedAt && `approved by ${who(m.approvedBy)}${m.approvedBy === m.writtenBy ? ', who wrote it' : ''}, ${esc(clock(m.approvedAt))}`, m.endedAt && `withdrawn by ${who(m.endedBy)}, ${esc(clock(m.endedAt))}: ${esc(m.why)}`].filter(Boolean).join('; ');
function oneView(x) {
  const { p, n, now, next, of } = x, good = now?.state === 'approved' ? now : null, top = of[0]?.n || 0;
  const standsAt = good ? `Work to revision ${good.n}${next ? ` until revision ${next.n} is approved` : ''}.` : now ? `Revision ${now.n} was withdrawn, so there is nothing to work to, and no work can be reported here but a stop.` : 'No instruction is approved for this step yet. It can still be worked.';
  const acts = !mayWork() ? '' : next?.state === 'draft' ? `<button type="button" data-memove="review">Send for approval</button> <button type="button" class="secondary" id="meEdit">Change the draft</button> <button type="button" class="linkbtn" id="meDrop">Remove the draft</button>`
    : next ? `${mayApprove() ? `<button type="button" data-memove="approved">Approve revision ${next.n}</button> ` : ''}<button type="button" class="secondary" data-mewhy="draft">Send it back</button>${mayApprove() ? '' : ` <span class="small muted">It waits for approval. ${BOSS}</span>`}` : `<button type="button"${good ? ' class="secondary"' : ''} id="meEdit">${top ? 'Write the next revision' : 'Write an instruction'}</button>`;
  const rest = of.filter(m => m !== good && m !== next), moved = of.some(m => m.station !== x.station && m !== next);
  page(`${pageHead({ back: ['#/orders/instructions', 'All instructions'], title: `${p.name}, step ${n}`, status: sim(), lead: esc(standsAt) })}<div class="od-body"><p>${esc(x.note || 'No note')}, at ${esc(nameAt(x.station))}.</p><p class="od-acts">${acts}</p>
<form id="meWhyBox" hidden><label><span id="meWhyIs">Why</span> <input id="meWhy" maxlength="300"></label> <button type="submit" class="secondary" id="meWhyGo"></button></form>
${next?.state === 'draft' && next.why ? `<p>${mark('watch')}Sent back: ${esc(next.why)}</p>` : ''}
${[next, good].filter(Boolean).map(m => `<h2>Revision ${m.n}: ${esc(m.title)}</h2><p class="small muted">${m === good ? 'The one to work to' : STATES[m.state]}. ${past(m)}.</p>${card(m)}`).join('')}
${rest.length ? `<h2>Earlier revisions</h2>${rest.map(m => `<details class="od-more"><summary>Revision ${m.n}: ${esc(m.title)}, ${STATES[standing(m, of)].toLowerCase()}</summary><p class="small muted">${past(m)}.</p>${card(m)}</details>`).join('')}` : ''}
${moved ? `<p class="small">${mark('watch')}An earlier revision was written for another robot or machine. The step has moved to ${esc(nameAt(x.station))} since, so it does not hold here.</p>` : ''}
${good && mayApprove() ? `<p><button type="button" class="linkbtn" data-mewhy="withdrawn">Withdraw revision ${good.n}</button></p>` : ''}</div>`, 'orders');
  const here = link(p.id, n), again = async (what, bad) => { if (!location.hash.startsWith('#/orders/instructions')) return; await methodPage(`${p.id}.${n}`, kit); document.querySelector('#page h1')?.focus({ preventScroll: true }); say(what, bad); };
  const move = async (m, to, why, done) => { try { await saveRecord(state.data, 'method', { ...m, state: to, why }, { by: myName(), subject: 'site', note: `${done}: revision ${m.n} of the instruction for ${p.name}, step ${n}`.slice(0, 120) }); } catch (e) { return again(`Nothing changed: ${e.message.replace(/\.$/, '')}.`, true); } await again(`${done}.`); };
  if ($('meEdit')) $('meEdit').onclick = () => formView(x, here);
  if ($('meDrop')) $('meDrop').onclick = async () => { if (!await ask(`Remove the draft of revision ${next.n}?`, 'Remove the draft')) return; try { await removeRecord(state.data, 'method', next.id, { subject: 'site', note: `Removed the draft of revision ${next.n} of the instruction for ${p.name}, step ${n}`.slice(0, 120) }); } catch (e) { return again(`Nothing changed: ${e.message.replace(/\.$/, '')}.`, true); } await again('Draft removed.'); };
  document.querySelectorAll('[data-memove]').forEach(b => b.onclick = () => busy(b, async () => {
    if (b.dataset.memove === 'review') return move(next, 'review', null, 'Sent for approval');
    if (!await ask(`Approve revision ${next.n} for step ${n} of ${p.name}? ${good ? `It replaces revision ${good.n} at once: whoever is at the step has to read it before their next report.` : 'It becomes the one to work to at once.'}`, `Approve revision ${next.n}`, { danger: false })) return;
    await move(next, 'approved', null, 'Approved');
  }));
  let to = null;
  document.querySelectorAll('[data-mewhy]').forEach(b => b.onclick = () => { to = b.dataset.mewhy; $('meWhyBox').hidden = false; $('meWhyIs').textContent = to === 'draft' ? 'Why it goes back' : `Why revision ${good.n} is withdrawn`; $('meWhyGo').textContent = to === 'draft' ? 'Send it back' : 'Withdraw it'; $('meWhy').focus(); });
  $('meWhyBox').onsubmit = e => { e.preventDefault(); busy($('meWhyGo'), async () => {
    const why = $('meWhy').value.trim(); if (!why) return say('Say why first.', true);
    if (to === 'withdrawn' && !await ask(`Withdraw revision ${good.n}? There is then nothing to work to at this step, and only a stop can be reported there until a new revision is approved.`, 'Withdraw it')) return;
    await move(to === 'draft' ? next : good, to, why, to === 'draft' ? 'Sent back' : 'Withdrawn');
  }); };
}

const checkRow = (c, k) => `<fieldset class="me-check"><legend class="small">Check ${k + 1}</legend><div class="jobform"><label>What to look at <input name="what" maxlength="80" value="${esc(c?.what || '')}"></label><label>Unit <input name="unit" maxlength="12" value="${esc(c?.unit || '')}"></label><label>Lowest allowed <input name="low" type="text" inputmode="decimal" autocomplete="off" value="${esc(c?.low ?? '')}"></label><label>Highest allowed <input name="high" type="text" inputmode="decimal" autocomplete="off" value="${esc(c?.high ?? '')}"></label></div></fieldset>`;
function formView(x, here) {
  const { p, n, station, next, of } = x, edit = next?.state === 'draft' ? next : null, from = edit || of[0], rev = edit?.n || (of[0]?.n || 0) + 1;
  page(`${pageHead({ back: [here, `${p.name}, step ${n}`], title: edit ? `Change revision ${rev}` : of.length ? `Write revision ${rev}` : 'Write an instruction', status: sim(), lead: `For step ${n} of ${esc(p.name)}, at ${esc(nameAt(station))}. It is saved as a draft: nobody works to it until it is approved.` })}<div class="od-body"><form id="meForm" novalidate>
<div class="jobform"><label class="wide">Title <input name="title" maxlength="80" value="${esc(from?.title || x.note || '')}"></label><label class="wide">What to do, one line for each thing <textarea name="lines" rows="7">${esc((from?.lines || []).join('\n'))}</textarea></label>${rev > 1 ? `<label class="wide">What changed since revision ${rev - 1} <input name="note" maxlength="300" value="${esc(edit?.note || '')}"></label>` : ''}</div>
<h2>Checks before the step is finished</h2><p class="small muted">With checks here, a finished step waits until someone has made them. Leave both limits empty for something that is only looked at.</p><div id="meChecks">${(from?.checks || []).map(checkRow).join('')}</div><p><button type="button" class="secondary small" id="meMore">Add a check</button></p>
<p class="fderr" role="alert" hidden></p><p><button type="submit">Save the draft</button></p></form></div>`, 'orders');
  const f = $('meForm'), err = f.querySelector('.fderr'), box = $('meChecks'), limit = t => !t.trim() ? null : /^-?\d+([.,]\d+)?$/.test(t.trim()) ? +t.trim().replace(',', '.') : t;
  const more = () => { $('meMore').hidden = box.children.length >= 10; }; more();
  $('meMore').onclick = () => { box.insertAdjacentHTML('beforeend', checkRow(null, box.children.length)); more(); box.lastElementChild.querySelector('input').focus(); };
  f.onsubmit = e => { e.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    const v = (r, k) => r.querySelector(`[name=${k}]`).value, rows = [...box.children].map(r => ({ what: v(r, 'what').trim(), unit: v(r, 'unit').trim(), low: limit(v(r, 'low')), high: limit(v(r, 'high')) })).filter(c => c.what || c.unit || c.low !== null || c.high !== null);
    const body = { part: p.id, step: n, station, n: rev, title: f.title.value.trim(), lines: f.lines.value.split('\n').map(l => l.trim()).filter(Boolean), checks: rows, note: rev > 1 ? f.note.value.trim() : null, state: 'draft' };
    try { await saveRecord(state.data, 'method', { ...(edit || {}), ...body, id: methodId(body) }, { by: myName() }); } catch (x2) { err.textContent = `Not saved: ${x2.message.replace(/\.$/, '')}.`; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); return; }
    if (location.hash === here) { await methodPage(`${p.id}.${n}`, kit); document.querySelector('#page h1')?.focus({ preventScroll: true }); } else location.hash = here;
    say('Saved as a draft.');
  }); };
  f.querySelector('input').focus();
}
