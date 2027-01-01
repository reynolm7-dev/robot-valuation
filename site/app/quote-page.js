// Quotes (#/orders/quotes, /new and /<id>): what the factory offers a customer, in versions. Every cost says where it comes from, one
// that is not known stops it going for approval, and an accepted quote becomes its order. The rules are in engine/quote.js and
// supabase/quotes.sql. Halberd sends nothing to a customer: a person sends the quote and marks it here.
import { state, page, pageHead, say, ask, busy, words, num, nameOf, dayOf } from './app.js';
import { freshRecords, recordsOf, newId } from './records.js';
import { canQuote, loadQuotes, loadQuote, saveQuote, moveQuote, acceptQuote, localDay, start } from './quotes.js';
import { loadDrawings, EXAMPLE } from './drawings.js';
import { stopOf, approvedFor, labelOf, STATES as DRAWN } from './engine/drawing.js';
import { figures, load as prices } from './needs-profit.js';
import { KINDS, BASIS, STATES, clean, sums, lacks, counts, draftLines } from './engine/quote.js';
import { monthBefore, monthSpend, monthName } from './engine/profit.js';
import { resolve } from './engine/customers.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many;
const link = id => `#/orders/quotes/${encodeURIComponent(id)}`, orderLink = id => `#/job/${encodeURIComponent(id)}`;
const money = c => c == null ? 'Not known' : `€${(c / 100).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayName = d => d ? dayOf(Date.parse(`${d}T12:00:00Z`) / 1000) : 'Not set';
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const todayIs = () => localDay(Date.now() / 1000), ahead = n => localDay(Date.now() / 1000 + n * 86400);
const pct = v => `${Math.round(v * 1000) / 10}%`;
const cents = v => String(v).trim() === '' || !Number.isFinite(+v) ? null : Math.round(+v * 100), box = c => c == null ? '' : (c / 100).toFixed(2);
const tag = st => `<span class="q-state">${['approved', 'accepted'].includes(st) ? mark('ok') : ['awaiting', 'expired', 'review', 'request'].includes(st) ? mark('watch') : ''}${STATES[st]}</span>`;
const parts = () => recordsOf(state.data, 'part'), partNamed = name => parts().find(p => p.name.trim().toLowerCase() === String(name).trim().toLowerCase()) || null;
let kit = null, g = null;

// The costs worked out from what the factory keeps.
function drafted(name, qty) {
  const W = figures(), day = todayIs(), m = monthBefore(W.months, day.slice(0, 7)), part = partNamed(name);
  const an = keys => !m || !(W.cellHoursAMonth > 0) || keys.some(k => m[k] === undefined || m[k] === '') ? null : keys.reduce((n, k) => n + +m[k], 0) * monthSpend(m).share / 100 / W.cellHoursAMonth;
  const names = Object.fromEntries([...(state.data.machines || []).map(h => [h.machine?.id, h.machine?.name]), ...state.robots.map(r => [r.serial, nameOf(r)])]);
  return draftLines({ part, qty, items: recordsOf(state.data, 'item'), rates: W.rates, names, times: g.times, month: m && { name: monthName(m.month), labour: an(['wages']), overhead: an(['rent', 'outside', 'other']) }, date: day });
}
const example = () => { const p = parts()[0], qty = 200, revision = { drawing: EXAMPLE, n: 2 }, d = state.data.drawings, kept = d?.some(x => x.id === EXAMPLE && x.revisions.length > 1), drawing = kept ? labelOf(d, revision) : 'Example drawing, revision B'; return { customer: 'Example Pumps', name: p?.name || 'Bracket', part: p?.id || null, qty, drawing, revision: kept ? revision : null, delivery: ahead(35), valid: ahead(30), notes: 'A simulated quote, to show how one looks.', each: cents(p?.price || 5), lines: drafted(p?.name || '', qty).map(l => ({ ...l, drawing })) }; };

function off(why) { page(kit.frame('', `<p>${why}</p>`), 'orders'); }
// gatherNow: the orders as Orders reads them. frame(lead, body): its head and tabs. trial(order): when it would start and finish.
export async function quotePage(sub, given) {
  kit = given; const data = state.data;
  if (!canQuote(data)) return off('Quotes are kept with the site\'s own records, and these are not switched on for this site yet.');
  const here = location.hash; let quotes, q = null;
  try {
    await freshRecords(data, ['part', 'item', 'cost', 'agreement', 'case', 'stock-move', 'customer']); await loadDrawings(data); g = kit.gatherNow();
    if (sub && sub !== 'new') q = await loadQuote(data, sub, example); else quotes = await loadQuotes(data, example);
  } catch (e) { return location.hash === here && off(/owner or a manager|^your role/.test(e.message) ? 'Quotes show costs and prices, so only an owner or a manager of this site can open them.' : 'Quotes could not be read just now. Reload to try again.'); }
  if (q?.state === 'accepted') await prices(data);
  if (location.hash !== here) return;
  if (sub === 'new') return formView(null);
  if (sub) return q ? oneView(q) : page(`${pageHead({ back: ['#/orders/quotes', 'All quotes'], title: 'Quote not found' })}<p>That quote isn't on this site.</p>`, 'orders');
  listView(quotes);
}

function listView(quotes) {
  const wait = quotes.filter(q => q.state === 'awaiting').length, out = quotes.filter(q => q.state === 'sent').length;
  const lead = !quotes.length ? 'No quotes yet.' : `${words(quotes.length, true)} ${s(quotes.length, 'quote')}. ${wait || out ? [wait && `${words(wait, true)} ${s(wait, 'is', 'are')} awaiting approval`, out && `${words(out, !wait)} ${s(out, 'is', 'are')} with ${s(out, 'a customer', 'customers')}`].filter(Boolean).join(', and ') : 'None is waiting for approval or with a customer'}.`;
  page(kit.frame(lead, `<div class="od-body"><p><a class="btn" href="#/orders/quotes/new">Write a quote</a></p>
${quotes.length ? `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Quote</th><th scope="col">Where it stands</th><th scope="col" class="n">Price</th><th scope="col" class="n">Margin</th><th scope="col">Valid until</th></tr></thead><tbody>${quotes.map(q => { const b = q.versions[0].body, x = sums(b);
    return `<tr><td><a class="reclink" href="${link(q.id)}"><b>${q.number}. ${esc(b.name)}</b></a><span class="small muted od-sub">${esc(b.customer)}, ${num(b.qty)}, version ${q.version}</span></td><td>${tag(q.state)}</td><td class="n">${money(x.price)}</td><td class="n">${x.margin == null ? 'Not known' : pct(x.margin)}</td><td>${esc(dayName(b.valid))}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
<p class="small muted">Halberd sends nothing to a customer. You send the quote, then mark it sent here.</p></div>`), 'orders');
}

// ---- One quote ----------------------------------------------------------------------------------------------------
// Why it can't go on: its drawing is not the approved revision. null once it is settled, or for a drawing typed by hand.
const stopped = (q, b) => ['costed', 'awaiting', 'approved', 'sent'].includes(q.state) ? stopOf(state.data.drawings, b.revision) : null;
const whatNext = (q, b) => {
  const stop = stopped(q, b); if (stop) return `${stop}.`;
  const no = lacks(b), late = b.valid && b.valid < todayIs();
  return { request: `Still to fill in: ${no.join(', ')}.`, review: `Still to fill in: ${no.join(', ')}.`, costed: 'Every cost is known. It can go for approval.', awaiting: 'Someone has to approve this version before it goes to the customer.',
    approved: late ? 'It was approved, but the date it is valid until has passed. Save a new version with a later one.' : 'Send it to the customer yourself, then mark it sent.', sent: 'It is with the customer.', accepted: 'The customer accepted it, and its order is on the list.',
    lost: 'The customer said no.', expired: 'The date it was valid until has passed. Save a new version to offer it again.', declined: 'You chose not to quote for this.' }[q.state];
};
function costTable(b) {
  const x = sums(b);
  return `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Cost</th><th scope="col">Where it comes from</th><th scope="col">Kind of figure</th><th scope="col" class="n">Amount</th></tr></thead><tbody>${b.lines.map(l => `<tr><td><b>${esc(KINDS[l.kind])}</b>${l.what ? `<span class="small muted od-sub">${esc(l.what)}</span>` : ''}</td><td>${esc(l.source || 'Not filled in')}</td><td>${l.basis ? `${BASIS[l.basis]}<span class="small muted od-sub">${esc(dayName(l.date))}</span>` : '<span class="muted">None</span>'}</td><td class="n">${l.cents == null ? `${mark('watch')}Not known` : counts(b, l) ? money(l.cents) : `${mark('watch')}${money(l.cents)}<span class="small muted od-sub">${l.drawing ? `For ${esc(l.drawing)}` : 'From before there was a drawing'}, so not counted</span>`}</td></tr>`).join('')}
<tr><td><b>${x.unknown ? 'Known so far' : 'Cost'}</b></td><td>${x.unknown ? `${words(x.unknown, true)} ${s(x.unknown, 'cost is', 'costs are')} not known for this drawing, so this is not the whole cost` : `${money(Math.round(x.cost / b.qty))} each`}</td><td></td><td class="n"><b>${money(x.known)}</b></td></tr></tbody></table></div>`;
}
// What it cost so far, beside what was quoted, and never added to it. Profit works out the actual cost.
function actual(q, b) {
  const o = figures().orders.find(y => y.id === q.job), x = sums(b);
  const said = !o ? 'The order is no longer on the list, so its cost can\'t be worked out.' : o.cost == null ? o.why : null;
  return `<h2>Quoted against actual</h2>${said ? `<p>${esc(said)}</p>` : `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">For each part</th><th scope="col" class="n">Quoted</th><th scope="col" class="n">So far</th></tr></thead><tbody>
<tr><td><b>Cost</b><span class="small muted od-sub">${num(o.made)} of ${num(b.qty)} made</span></td><td class="n">${money(Math.round(x.cost / b.qty))}</td><td class="n">${money(Math.round(o.cost / o.made * 100))}</td></tr>
<tr><td><b>Price</b></td><td class="n">${money(b.each)}</td><td class="n">${o.price == null ? 'Could not be read' : money(cents(o.price))}</td></tr></tbody></table></div>${o.missing.length ? `<p class="small muted">Not counted in the cost so far: ${esc(o.missing.join('; '))}.</p>` : ''}<p class="small muted">The cost so far is worked out on <a href="#/profit">Profit</a>, from readings and the costs entered there.</p>`}`;
}
function acceptForm(q, b) {
  const first = g.cells.find(c => partNamed(b.name)?.route?.some(r => r.station === c.serial)) || g.cells[0];
  if (!first) return '<p>No cell has sent data yet, so there is nowhere to put the order.</p>';
  return `<h2>If the customer accepts</h2><form id="quAccept" class="jobform"><label>Cell for the order <select name="robot">${g.cells.map(c => `<option value="${esc(c.serial)}"${c === first ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><div class="jobbtn"><button type="submit">Accept and add the order</button></div></form><p id="quWhen"></p>`;
}
const EVENT = { awaiting: 'Sent for approval', approved: 'Approved', costed: 'Sent back', sent: 'Marked sent', accepted: 'Accepted', lost: 'Lost', declined: 'Declined' };
function oneView(q) {
  const v = q.versions[0], b = v.body, x = sums(b), open = !['accepted', 'declined'].includes(q.state), late = b.valid && b.valid < todayIs(), stop = stopped(q, b);
  const main = stop ? null : { costed: ['awaiting', 'Send for approval'], awaiting: ['approved', `Approve version ${q.version}`], ...(late ? {} : { approved: ['sent', 'Mark it sent'] }) }[q.state];
  const change = `<button type="button" id="quEdit"${main || q.state === 'sent' && !stop ? ' class="secondary"' : ''}>${['request', 'review'].includes(q.state) ? 'Fill in the rest' : 'Change it'}</button>`;
  page(`${pageHead({ back: ['#/orders/quotes', 'All quotes'], title: `Quote ${q.number}: ${b.name}`, status: `${tag(q.state)}${state.data.demo ? '<span class="prov simulated">Simulated</span>' : ''}`, lead: esc(whatNext(q, b)) })}<div class="od-body">
<p class="od-acts">${main ? `<button type="button" data-qumove="${main[0]}">${esc(main[1])}</button> ` : ''}${open ? change : `<a class="btn" href="${orderLink(q.job || '')}"${q.job ? '' : ' hidden'}>Open the order</a>`}${q.state === 'awaiting' ? ' <button type="button" class="secondary" id="quBack">Send it back</button>' : ''}</p>
${q.state === 'awaiting' ? '<p id="quWhyBox" hidden><label>Why it goes back <input id="quWhy" maxlength="300"></label> <button type="button" class="secondary" data-qumove="costed">Send it back</button></p>' : ''}
<h2>The offer</h2><dl class="hkv od-facts"><dt>Customer</dt><dd>${esc(b.customer)}</dd><dt>Quantity</dt><dd>${num(b.qty)}</dd><dt>Drawing and revision</dt><dd>${b.revision ? `<a href="#/orders/drawings/${encodeURIComponent(b.revision.drawing)}">${esc(b.drawing)}</a>` : b.drawing ? `${esc(b.drawing)}<span class="small muted od-sub">Typed in, so Halberd can't tell when it changes</span>` : 'Not filled in'}</dd><dt>Delivery promised</dt><dd>${esc(dayName(b.delivery))}</dd><dt>Valid until</dt><dd>${esc(dayName(b.valid))}</dd><dt>Price each</dt><dd>${money(b.each)}</dd><dt>Price</dt><dd>${money(x.price)}</dd><dt>Left after costs</dt><dd>${x.left == null ? 'Not known until every cost and the price are' : `${x.left < 0 ? 'A loss of ' : ''}${money(Math.abs(x.left))}, ${pct(x.margin)} of the price`}</dd></dl>
${b.notes ? `<p><b>Assumptions:</b> ${esc(b.notes)}</p>` : ''}
${q.state === 'accepted' ? actual(q, b) : ''}${q.state === 'sent' && !stop ? acceptForm(q, b) : ''}
<h2>What it costs to make</h2>${costTable(b)}
<h2>What has happened</h2><ul class="od-done">${[...q.events.map((e, k) => ({ at: e.at, n: e.version, k: k + 1, t: `${EVENT[e.state]}, version ${e.version}${e.note ? `: ${e.note}` : ''}`, by: e.by })), ...q.versions.map(y => ({ at: y.at, n: y.version, k: 0, t: `Version ${y.version} saved`, by: y.by, y }))].sort((a, c) => c.n - a.n || c.k - a.k).map(e => `<li><span><b>${esc(e.t)}</b><span class="small muted od-sub">${esc(e.by)}, ${esc(clock(e.at))}</span>${e.y && e.y !== v ? `<details class="od-more"><summary>See version ${e.y.version}</summary><p>${num(e.y.body.qty)} at ${money(e.y.body.each)} each, drawing ${esc(e.y.body.drawing || 'not filled in')}, delivery ${esc(dayName(e.y.body.delivery))}.</p>${costTable(e.y.body)}</details>` : ''}</span></li>`).join('')}</ul>
${['sent', 'expired'].includes(q.state) || (open && q.state !== 'lost') ? `<p><button type="button" class="linkbtn" data-qumove="${['sent', 'expired'].includes(q.state) ? 'lost">Mark it lost' : 'declined">Decline to quote'}</button></p>` : ''}</div>`, 'orders');
  const $ = id => document.getElementById(id);
  if ($('quEdit')) $('quEdit').onclick = () => formView(q);
  if ($('quBack')) $('quBack').onclick = () => { $('quWhyBox').hidden = false; $('quWhy').focus(); };
  const again = async (what, bad) => { await quotePage(q.id, kit); document.querySelector('#page h1')?.focus(); say(what, bad); };
  const SURE = { approved: [`Approve version ${q.version} at ${money(x.price)}, ${pct(x.margin ?? 0)} left after costs? A change after this needs approving again.`, 'Approve it'], sent: ['Have you sent this version to the customer? Halberd does not send it.', 'Mark it sent'], lost: ['Mark this quote lost?', 'Mark it lost'], declined: ['Decline to quote for this? It can\'t be changed afterwards.', 'Decline to quote'] };
  document.querySelectorAll('[data-qumove]').forEach(k => k.onclick = () => busy(k, async () => {
    const to = k.dataset.qumove, why = to === 'costed' ? $('quWhy').value.trim() : null;
    if (to === 'costed' && !why) return say('Say why it goes back, so it can be put right.', true);
    if (SURE[to] && !await ask(...SURE[to], { danger: to === 'declined' })) return;
    try { await moveQuote(state.data, q, to, why); } catch (e) { return again(`Nothing changed: ${e.message.replace(/\.$/, '')}.`, true); }
    await again(`${EVENT[to]}.`);
  }));
  const f = $('quAccept'); if (!f) return;
  const trial = () => kit.trial({ name: b.name, qty: b.qty, robot: f.robot.value, due: b.delivery });
  const when = () => { const t = trial(), over = t.eta && localDay(t.eta) > b.delivery; $('quWhen').innerHTML = t.eta ? `${over ? mark('act') : ''}On today's plan it would finish ${esc(dayOf(t.eta))}, and ${esc(dayName(b.delivery))} is promised.` : 'When it would finish there is not known.'; };
  f.robot.onchange = when; when();
  f.onsubmit = e => { e.preventDefault(); const go = f.querySelector('button'); busy(go, async () => {
    if (!await ask(`Has the customer accepted version ${q.version}, ${num(b.qty)} at ${money(b.each)} each? It becomes an order due ${dayName(b.delivery)}. No machine starts.`, 'Accept and add the order', { danger: false })) return;
    try { await acceptQuote(state.data, q, { robot: f.robot.value, start: `${new Date(trial().start * 1000).toISOString().slice(0, 16)}Z` }); } catch (err) { return again(`Nothing changed: ${err.message.replace(/\.$/, '')}.`, true); }
    await again('Accepted. Its order is on the list.');
  }); };
}

// ---- Writing one --------------------------------------------------------------------------------------------------
function formView(q) {
  const id = q?.id || newId(), was = q?.version || 0, b = q ? q.versions[0].body : { customer: start.customer || '', name: '', qty: '', drawing: '', delivery: '', valid: ahead(30), notes: start.terms, each: null, lines: ['material', 'machine', 'labour'].map(kind => ({ kind, what: '', cents: null, basis: null, source: '', date: null })) };
  start.customer = null; start.terms = '';
  // A line's drawing: the one its cost was worked out for. undefined: worked out here, so for the one this version is on.
  let lines = b.lines.map(l => ({ ...l, drawing: l.cents == null ? undefined : l.drawing === undefined ? b.drawing : l.drawing }));
  const ref = b.revision ? `${b.revision.drawing}|${b.revision.n}` : '', sheets = state.data.drawings.flatMap(d => d.revisions.filter(r => ['approved', 'review', 'draft'].includes(r.state) || ref === `${d.id}|${r.n}`).map(r => ({ v: `${d.id}|${r.n}`, t: `${d.number}, revision ${r.rev}`, state: r.state })));
  const row = (l, i) => `<tr data-line="${i}"><td><select data-f="kind" aria-label="Kind of cost ${i + 1}">${Object.entries(KINDS).map(([k, t]) => `<option value="${k}"${k === l.kind ? ' selected' : ''}>${t}</option>`).join('')}</select><input data-f="what" aria-label="What cost ${i + 1} is" maxlength="80" value="${esc(l.what)}" placeholder="What it is"></td>
<td><textarea data-f="source" rows="3" aria-label="Where cost ${i + 1} comes from" maxlength="300" placeholder="A supplier's quote, a time you measured">${esc(l.source || '')}</textarea></td><td><select data-f="basis" aria-label="Kind of figure for cost ${i + 1}">${Object.entries(BASIS).map(([k, t]) => `<option value="${k}"${k === (l.basis || 'estimated') ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
<td class="n"><input data-f="cents" type="number" min="0" step="0.01" inputmode="decimal" aria-label="Amount of cost ${i + 1} in euro" value="${box(l.cents)}" placeholder="Not known"></td><td><button type="button" class="linkbtn" data-drop="${i}" aria-label="Remove cost ${i + 1}">Remove</button></td></tr>`;
  page(`${pageHead({ back: q ? [link(q.id), `Quote ${q.number}`] : ['#/orders/quotes', 'All quotes'], title: q ? `Change quote ${q.number}` : 'Write a quote', status: state.data.demo ? '<span class="prov simulated">Simulated</span>' : '', lead: q ? `Saving makes version ${was + 1}, which needs approving. Version ${was} stays as it is.` : 'Fill in what you know. What you leave empty is kept as not known.' })}<div class="od-body"><form id="quForm">
<div class="jobform"><label>Customer <input name="customer" required maxlength="60" list="quWho" autocomplete="off" value="${esc(b.customer)}"></label><label>What is quoted <input name="name" required maxlength="60" list="quParts" autocomplete="off" value="${esc(b.name)}"></label><label>Quantity <input name="qty" type="number" min="1" max="10000000" step="1" required value="${b.qty}"></label>${sheets.length ? `<label>Drawing <select name="sheet"><option value="">One not kept here</option>${sheets.map(x => `<option value="${esc(x.v)}"${x.v === ref ? ' selected' : ''}>${esc(x.t)}${x.state === 'approved' ? '' : ` (${DRAWN[x.state].toLowerCase()})`}</option>`).join('')}</select></label>` : ''}<label id="quTyped">Drawing and revision <input name="drawing" maxlength="80" value="${esc(b.revision ? '' : b.drawing || '')}"></label><label>Delivery promised <input name="delivery" type="date" value="${esc(b.delivery || '')}"></label><label>Valid until <input name="valid" type="date" value="${esc(b.valid || '')}"></label></div>
<datalist id="quWho">${resolve(recordsOf(state.data, 'customer')).list.map(c => `<option value="${esc(c.name)}">`).join('')}</datalist><datalist id="quParts">${parts().map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>
<h2>What it costs to make</h2><p><button type="button" class="secondary" id="quDraft">Work out the costs</button></p><p class="small muted">From the part's material and route, prices on the Stock page, and the costs on Financials and Profit. Check each one.</p>
<div class="tablewrap"><table class="ftable stack-sm od-table q-lines"><thead><tr><th scope="col">Cost</th><th scope="col">Where it comes from</th><th scope="col">Kind of figure</th><th scope="col" class="n">Amount in €</th><th scope="col"><span class="vh">Remove</span></th></tr></thead><tbody id="quLines"></tbody></table></div>
<p id="quStale" hidden><span></span> <button type="button" class="secondary">They are right for this one too</button></p>
<p><button type="button" class="linkbtn" id="quAdd">Add a cost</button></p>
<h2>The price</h2><div class="jobform"><label>Price each in € <input name="each" type="number" min="0.01" step="0.01" inputmode="decimal" value="${box(b.each)}"></label><label class="wide">Assumptions <input name="notes" maxlength="1000" value="${esc(b.notes || '')}"></label></div><p id="quSum" role="status"></p>
<p><button type="submit">Save version ${was + 1}</button></p></form></div>`, 'orders');
  const f = document.getElementById('quForm'), body = document.getElementById('quLines');
  const read = () => { lines = [...body.querySelectorAll('[data-line]')].map(tr => { const v = k => tr.querySelector(`[data-f="${k}"]`).value, old = lines[+tr.dataset.line], c = cents(v('cents'));
    return { kind: v('kind'), what: v('what').trim(), source: v('source').trim(), basis: v('basis'), cents: c, date: c === old.cents && old.date ? old.date : todayIs(), drawing: c === old.cents ? old.drawing : undefined }; }); };
  const sheet = () => sheets.find(x => x.v === f.sheet?.value) || null, on = () => sheet()?.t || f.drawing.value.trim() || null;
  const offer = () => ({ customer: f.customer.value, name: f.name.value, part: partNamed(f.name.value)?.id || null, qty: +f.qty.value, drawing: on(), revision: sheet() ? { drawing: sheet().v.split('|')[0], n: +sheet().v.split('|')[1] } : null, delivery: f.delivery.value, valid: f.valid.value, notes: f.notes.value, each: cents(f.each.value), currency: 'EUR', lines: lines.map(l => ({ ...l, drawing: l.drawing === undefined ? on() : l.drawing })) });
  const total = () => { read(); const o = offer(), x = sums(o), old = o.lines.filter(l => l.cents != null && !counts(o, l)), box = document.getElementById('quStale');
    document.getElementById('quTyped').hidden = !!sheet(); box.hidden = !old.length || !on();
    if (!box.hidden) box.firstElementChild.textContent = `${words(old.length, true)} ${s(old.length, 'cost was', 'costs were')} worked out ${[...new Set(old.map(l => l.drawing ? `for ${l.drawing}` : 'before there was a drawing'))].join(' and ')}, and won't count for ${on()} until you check ${s(old.length, 'it', 'them')}.`, box.lastElementChild.textContent = s(old.length, 'It is right for this one too', 'They are right for this one too');
    document.getElementById('quSum').textContent = !(o.qty > 0) ? '' : x.unknown ? `Known so far: ${money(x.known)}. ${words(x.unknown, true)} ${s(x.unknown, 'cost is', 'costs are')} not known${old.length ? ' for this drawing' : ''}.` : `It costs ${money(x.cost)}, ${money(Math.round(x.cost / o.qty))} each.${x.left == null ? '' : x.left < 0 ? ` At this price it loses ${money(-x.left)}.` : ` At this price ${money(x.left)} is left, ${pct(x.margin)} of the price.`}`; };
  const draw = () => { body.innerHTML = lines.map(row).join(''); body.querySelectorAll('[data-drop]').forEach(k => k.onclick = () => { read(); lines.splice(+k.dataset.drop, 1); draw(); document.getElementById('quAdd').focus(); }); total(); };
  // An amount typed over no longer comes from where the old one did, so the source is asked for again.
  body.addEventListener('input', e => { if (e.target.dataset.f !== 'cents') return; const tr = e.target.closest('tr'), from = tr.querySelector('[data-f="source"]'); if (from.value && from.value === from.defaultValue) { from.value = ''; tr.querySelector('[data-f="basis"]').value = 'estimated'; } });
  f.oninput = total; draw();
  // The part's own drawing, unless another was chosen.
  f.name.addEventListener('change', () => { const kept = approvedFor(state.data.drawings, partNamed(f.name.value)?.id); if (f.sheet && !f.sheet.value && !f.drawing.value.trim() && kept.length === 1) { f.sheet.value = `${kept[0].drawing}|${kept[0].n}`; total(); } });
  document.getElementById('quStale').lastElementChild.onclick = () => { read(); lines = lines.map(l => ({ ...l, drawing: undefined })); draw(); f.querySelector('[type=submit]').focus(); };
  document.getElementById('quAdd').onclick = () => { read(); lines.push({ kind: 'other', what: '', source: '', basis: 'estimated', cents: null, date: null }); draw(); body.querySelector('tr:last-child select').focus(); };
  document.getElementById('quDraft').onclick = async () => {
    if (!partNamed(f.name.value)) return say('Halberd keeps no part of that name, so it can\'t work out its costs. Type them in, or add the part first.', true);
    if (!(+f.qty.value > 0)) return say('Enter the quantity first.', true);
    read(); if (lines.some(l => l.cents != null) && !await ask('Replace the costs below with the ones Halberd works out?', 'Replace the costs')) return;
    lines = drafted(f.name.value, Math.round(+f.qty.value)); draw(); say('Worked out. Check each cost.');
  };
  f.onsubmit = e => { e.preventDefault(); busy(f.querySelector('[type=submit]'), async () => {
    read(); const o = offer(), bare = lines.find(l => l.cents != null && !l.source); if (bare) return say(`Say where the cost of ${bare.what || KINDS[bare.kind].toLowerCase()} comes from.`, true);
    try { clean(o); await saveQuote(state.data, id, was, o); } catch (err) { return say(`Not saved: ${err.message.replace(/\.$/, '')}.`, true); }
    say(`Saved version ${was + 1}.`); if (location.hash === link(id)) { await quotePage(id, kit); document.querySelector('#page h1')?.focus(); } else location.hash = link(id);
  }); };
}
