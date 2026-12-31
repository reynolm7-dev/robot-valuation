// Drawings (#/orders/drawings, /new and /<id>): which revision people work to. One is approved at a time, only a draft can be changed,
// and approving the next replaces the one before: quotes on the old one stop, and the plan says it has changed. The rules are in
// engine/drawing.js and supabase/drawings.sql. Halberd keeps where the file is, not the file.
import { state, page, pageHead, say, ask, busy, words } from './app.js';
import { freshRecords, recordsOf, newId } from './records.js';
import { canQuote } from './quotes.js';
import { loadDrawings, saveDrawing, moveDrawing } from './drawings.js';
import { STATES, clean } from './engine/drawing.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many;
const link = id => `#/orders/drawings/${encodeURIComponent(id)}`;
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const tag = st => `<span class="q-state">${st === 'approved' ? mark('ok') : ['review', 'draft'].includes(st) ? mark('watch') : ''}${STATES[st]}</span>`;
const parts = () => recordsOf(state.data, 'part'), partNamed = name => parts().find(p => p.name.trim().toLowerCase() === String(name).trim().toLowerCase()) || null;
const file = l => !l ? 'Not filled in' : /^https?:\/\/\S+$/i.test(l) ? `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">Open the file</a>` : esc(l);
const sim = () => state.data.demo ? '<span class="prov simulated">Simulated</span>' : '', current = d => d.revisions.find(r => r.state === 'approved');
let kit = null;

function off(why) { page(kit.frame('', `<p>${why}</p>`), 'orders'); }
export async function drawingPage(sub, given) {
  kit = given; const data = state.data, here = location.hash;
  if (!canQuote(data)) return off('Drawings are kept with the site\'s own records, and these are not switched on for this site yet.');
  try { await freshRecords(data, ['part']); await loadDrawings(data); } catch { return location.hash === here && off('Drawings could not be read just now. Reload to try again.'); }
  if (location.hash !== here) return;
  if (sub === 'new') return formView(null);
  if (!sub) return listView(data.drawings);
  const d = data.drawings.find(x => x.id === sub);
  return d ? oneView(d) : page(`${pageHead({ back: ['#/orders/drawings', 'All drawings'], title: 'Drawing not found' })}<p>That drawing isn't on this site.</p>`, 'orders');
}

function listView(list) {
  const wait = list.filter(d => d.revisions[0].state === 'review').length, none = list.filter(d => !current(d)).length;
  const lead = !list.length ? 'No drawings yet.' : `${words(list.length, true)} ${s(list.length, 'drawing')}. ${[wait && `${words(wait, true)} ${s(wait, 'has', 'have')} a revision waiting for approval.`, none && `${words(none, true)} ${s(none, 'has', 'have')} no approved revision.`].filter(Boolean).join(' ') || (list.length === 1 ? 'It has an approved revision, and nothing is waiting.' : 'Each has an approved revision, and none is waiting.')}`;
  page(kit.frame(lead, `<div class="od-body"><p><a class="btn" href="#/orders/drawings/new">Add a drawing</a></p>
${list.length ? `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Drawing</th><th scope="col">Work to</th><th scope="col">Coming next</th></tr></thead><tbody>${list.map(d => { const now = current(d), next = d.revisions.find(r => ['draft', 'review'].includes(r.state));
    return `<tr><td><a class="reclink" href="${link(d.id)}"><b>${esc(d.number)}</b></a><span class="small muted od-sub">${esc((now || d.revisions[0]).name)}</span></td><td>${now ? `Revision ${esc(now.rev)}` : `${mark('watch')}None approved`}</td><td>${next ? `Revision ${esc(next.rev)}, ${STATES[next.state].toLowerCase()}` : '<span class="muted">Nothing</span>'}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
<p class="small muted">Halberd keeps which revision to work to and where its file is. The file stays where you keep it.</p></div>`), 'orders');
}

const EVENT = { draft: 'Saved as a draft', review: 'Sent for approval', approved: 'Approved', replaced: 'Replaced', withdrawn: 'Withdrawn' };
function oneView(d) {
  const r = d.revisions[0], now = current(d), at = n => d.revisions.find(x => x.n === n), busyRev = ['draft', 'review'].includes(r.state);
  const lead = { draft: `Revision ${r.rev} is a draft. ${now ? `Work to revision ${now.rev} until it is approved.` : 'Nothing is approved yet, so there is nothing to work to.'}`, review: `Revision ${r.rev} waits for approval. ${now ? `Work to revision ${now.rev} until then.` : 'Nothing is approved yet, so there is nothing to work to.'}` }[r.state] || (now ? `Work to revision ${now.rev}.` : 'Its last revision was withdrawn, so there is nothing to work to.');
  const act = { draft: `<button type="button" data-drmove="review">Send for approval</button> <button type="button" class="secondary" id="drEdit">Change the draft</button>`, review: `<button type="button" data-drmove="approved">Approve revision ${esc(r.rev)}</button> <button type="button" class="secondary" data-drwhy="draft" data-drn="${r.n}">Send it back</button>` }[r.state] || `<button type="button"${now ? ' class="secondary"' : ''} id="drEdit">Add the next revision</button>`;
  const card = x => `<dl class="hkv od-facts"><dt>What it is of</dt><dd>${esc(x.name)}</dd><dt>What changed</dt><dd>${esc(x.note || 'Not filled in')}</dd><dt>Where the file is</dt><dd>${file(x.link)}</dd></dl>`;
  const out = [now, busyRev ? r : null].filter(Boolean);
  page(`${pageHead({ back: ['#/orders/drawings', 'All drawings'], title: `Drawing ${d.number}`, status: `${tag(r.state)}${sim()}`, lead: esc(lead) })}<div class="od-body"><p class="od-acts">${act}</p>
<form id="drWhyBox" hidden><label>Why <input id="drWhy" maxlength="300"></label> <button type="submit" class="secondary" id="drWhyGo"></button></form>
${out.map(x => `<h2>Revision ${esc(x.rev)}, ${x === now ? 'the one to work to' : STATES[x.state].toLowerCase()}</h2>${card(x)}`).join('')}
${d.revisions.length > out.length ? `<h2>Earlier revisions</h2><ul class="od-done">${d.revisions.filter(x => !out.includes(x)).map(x => `<li><span><b>Revision ${esc(x.rev)}</b><span class="small muted od-sub">${STATES[x.state]}. ${esc(x.note || 'No note')}</span></span></li>`).join('')}</ul>` : ''}
<h2>What has happened</h2><ul class="od-done">${[...d.events].reverse().map(e => `<li><span><b>Revision ${esc(at(e.n)?.rev || '')}: ${e.state === 'draft' && e.note ? 'sent back' : EVENT[e.state].toLowerCase()}${e.note ? `. ${esc(e.note)}` : ''}</b><span class="small muted od-sub">${esc(e.by)}, ${esc(clock(e.at))}</span></span></li>`).join('')}</ul>
${out.map(x => `<p><button type="button" class="linkbtn" data-drwhy="withdrawn" data-drn="${x.n}">Withdraw revision ${esc(x.rev)}</button></p>`).join('')}</div>`, 'orders');
  const $ = id => document.getElementById(id), again = async (what, bad) => { await drawingPage(d.id, kit); document.querySelector('#page h1')?.focus(); say(what, bad); };
  const go = async (x, to, why) => { try { await moveDrawing(state.data, d, x, to, why); } catch (e) { return again(`Nothing changed: ${e.message.replace(/\.$/, '')}.`, true); } await again(to === 'draft' ? 'Sent back.' : `${EVENT[to]}.`); };
  if ($('drEdit')) $('drEdit').onclick = () => formView(d);
  document.querySelectorAll('[data-drmove]').forEach(k => k.onclick = () => busy(k, async () => {
    const to = k.dataset.drmove;
    if (to === 'approved' && !await ask(`Approve revision ${r.rev} of drawing ${d.number}?${now ? ` It replaces revision ${now.rev}: open quotes on that one stop until they have a new version, and the plan says the drawing has changed.` : ' It becomes the one to work to.'}`, `Approve revision ${r.rev}`, { danger: false })) return;
    await go(r, to, null);
  }));
  let want = null; const label = { draft: 'Send it back', withdrawn: 'Withdraw it' };
  document.querySelectorAll('[data-drwhy]').forEach(k => k.onclick = () => { want = { to: k.dataset.drwhy, x: at(+k.dataset.drn) }; $('drWhyBox').hidden = false; $('drWhyGo').textContent = label[want.to]; $('drWhyBox').firstElementChild.firstChild.data = want.to === 'draft' ? 'Why it goes back ' : `Why revision ${want.x.rev} is withdrawn `; $('drWhy').focus(); });
  $('drWhyBox').onsubmit = e => { e.preventDefault(); busy($('drWhyGo'), async () => {
    const why = $('drWhy').value.trim(); if (!why) return say('Say why first.', true);
    if (want.to === 'withdrawn' && !await ask(`Withdraw revision ${want.x.rev} of drawing ${d.number}?${want.x === now ? ' There is then nothing approved to work to.' : ''} It can't be brought back: you would add it again as a new revision.`, 'Withdraw it')) return;
    await go(want.x, want.to, why);
  }); };
}

function formView(d) {
  const r = d?.revisions[0], edit = r?.state === 'draft', id = d?.id || newId(), was = d?.version || 0, fixed = d && !(edit && r.n === 1);
  page(`${pageHead({ back: d ? [link(id), `Drawing ${d.number}`] : ['#/orders/drawings', 'All drawings'], title: !d ? 'Add a drawing' : edit ? `Change revision ${r.rev}` : `Add a revision of ${d.number}`, status: sim(), lead: 'It is saved as a draft. Nobody works to it until it is approved.' })}<div class="od-body"><form id="drForm"><div class="jobform">
<label>Drawing number <input name="number" required maxlength="40" value="${esc(d?.number || '')}"${fixed ? ' readonly' : ''}></label><label>Revision <input name="rev" required maxlength="20" value="${esc(edit ? r.rev : '')}"></label><label>What it is of <input name="name" required maxlength="60" list="drParts" autocomplete="off" value="${esc(r?.name || '')}"></label>
<label class="wide">What changed <input name="note" maxlength="500" value="${esc(edit ? r.note || '' : '')}"></label><label class="wide">Where the file is <input name="link" maxlength="300" value="${esc(edit ? r.link || '' : '')}" aria-describedby="drPart"></label></div>
<datalist id="drParts">${parts().map(p => `<option value="${esc(p.name)}">`).join('')}</datalist><p class="small muted" id="drPart" role="status"></p><p><button type="submit">Save the draft</button></p></form></div>`, 'orders');
  const f = document.getElementById('drForm'), tell = () => { document.getElementById('drPart').textContent = !f.name.value.trim() ? '' : partNamed(f.name.value) ? 'Halberd keeps a part of this name, so its orders and quotes will use this drawing.' : 'Halberd keeps no part of this name, so the plan can\'t tie this drawing to an order.'; };
  f.oninput = tell; tell();
  f.onsubmit = e => { e.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    const o = { number: f.number.value, rev: f.rev.value, name: f.name.value, part: partNamed(f.name.value)?.id || null, note: f.note.value, link: f.link.value };
    try { clean(o); await saveDrawing(state.data, id, was, o); } catch (err) { return say(`Not saved: ${err.message.replace(/\.$/, '')}.`, true); }
    say('Saved as a draft.'); if (location.hash === link(id)) { await drawingPage(id, kit); document.querySelector('#page h1')?.focus(); } else location.hash = link(id);
  }); };
}
