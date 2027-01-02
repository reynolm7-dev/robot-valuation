// Invoices, a part of Profit (#/profit/invoices, /new, /new/job.<id>, /new/order.<id> as one address part, and /<id>): the number, the dates and the amount of an invoice, and whether
// it is paid. A supplier's is set beside what came. Halberd sends no invoice, takes no payment and works out no VAT: the accounts stay the record of what is
// owed. The rules are in engine/invoice.js and supabase/money.sql.
import { state, say, ask, busy, words } from './app.js';
import { freshRecords, recordsOf, saveRecord, removeRecord } from './records.js';
import { KINDS, jobText } from './needs-money.js';
import { todayOn } from './buying-rules.js';
import { COST_KINDS, kindName, euroOf, against, diffText } from './engine/invoice.js';
import { resolve } from './engine/customers.js';
import { amount } from './engine/stock.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many, euro = v => `€${v.toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, none = t => `<span class="muted">${t}</span>`;
const day = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), href = id => `#/profit/invoices/${encodeURIComponent(id)}`;
const jobs = () => state.data.settings.jobs || [], list = () => recordsOf(state.data, 'invoice'), orders = () => recordsOf(state.data, 'purchase').filter(p => ['ordered', 'received', 'cancelled'].includes(p.state)), pText = p => `${amount(p.qty, p.unit)} of ${p.name}${p.supplier ? ` from ${p.supplier}` : ''}`;
let K = null;

export async function invoicePage(sub, kit) {
  K = kit; const here = location.hash;
  try { await freshRecords(state.data, [...KINDS, 'customer', 'supplier']); } catch { return K.show(K.head('invoices', 'Invoices could not be read just now. Reload to try again.', '')); }
  if (location.hash !== here) return;
  const id = sub ? decodeURIComponent(sub) : ''; if (!id) return listView();
  if (id === 'new' || id.startsWith('new.')) return formView(null, id.slice(4));
  const x = list().find(r => r.id === id); if (x) return formView(x);
  K.show(`${K.head('invoices', 'That invoice is not on the list.', '')}<p><a href="#/profit/invoices">All invoices</a></p>`);
}
const save = (rec, note) => saveRecord(state.data, 'invoice', rec, { note, subject: rec.job ? `job:${rec.job}` : 'site' });
const why = e => say(`Not saved: ${e.message.replace(/\.$/, '')}.`, true);
function forText(x) {
  const p = x.purchase && recordsOf(state.data, 'purchase').find(r => r.id === x.purchase), j = x.job && jobs().find(r => r.id === x.job);
  return x.purchase ? p ? `<a href="#/stock/item/${encodeURIComponent(p.item)}">${esc(amount(p.qty, p.unit))} of ${esc(p.name)}</a>` : 'An order no longer on the list' : x.job ? `${j ? `<a href="#/job/${encodeURIComponent(j.id)}/costs">${esc(j.name)}</a>` : 'A job no longer on the list'}${x.kind ? `<span class="small muted pf-sub">${esc(kindName(x.kind))}</span>` : ''}` : none('Nothing named');
}
function listView() {
  const today = todayOn(state.data), mine = list(), by = way => mine.filter(x => x.way === way).sort((a, b) => !!a.paid - !!b.paid || (a.due || a.date).localeCompare(b.due || b.date)), late = x => !x.paid && x.due && x.due < today;
  const pairs = orders().map(p => ({ p, a: against(p, mine) })).filter(o => o.a.diff && Math.abs(o.a.diff) >= 0.02), open = pairs.filter(o => !o.a.accepted), past = mine.filter(late);
  const lead = !mine.length ? 'No invoice yet. Add one to see what is unpaid, and whether a supplier billed for more than came.' : open.length ? `${words(open.length, true)} ${s(open.length, 'order was', 'orders were')} billed for something other than what came.` : past.length ? `${words(past.length, true)} ${s(past.length, 'invoice is', 'invoices are')} past the day ${s(past.length, 'it was', 'they were')} due.` : 'No invoice is past its day, and what suppliers billed matches what came.';
  const row = x => `<tr><td data-label="Invoice"><a href="${href(x.id)}"><b>${esc(x.number)}</b></a><span class="small muted pf-sub">${esc(day(x.date))}</span></td><td data-label="${x.way === 'in' ? 'From' : 'To'}">${esc(x.party)}</td><td data-label="For">${forText(x)}</td>
<td class="n" data-label="Without VAT">${euro(euroOf(x))}${x.cur !== 'EUR' ? `<span class="small muted pf-sub">${esc(x.cur)} ${(x.net / 100).toFixed(2)} at ${x.rate}, ${esc(day(x.rateOn))}</span>` : ''}${x.vat == null ? '' : `<span class="small muted pf-sub">and ${x.cur === 'EUR' ? euro(x.vat / 100) : `${esc(x.cur)} ${(x.vat / 100).toFixed(2)}`} VAT</span>`}</td>
<td data-label="Due">${x.due ? esc(day(x.due)) : none('No date')}${late(x) ? `<span class="pf-sub"><span class="status watch">${mark('watch')}Past its day</span></span>` : ''}</td><td data-label="Paid">${x.paid ? `${mark('ok')} ${esc(day(x.paid))} <button type="button" class="linkbtn" data-unpaid="${esc(x.id)}">Take back<span class="vh"> that invoice ${esc(x.number)} is paid</span></button>` : `<button type="button" class="secondary small" data-paid="${esc(x.id)}">Mark paid<span class="vh">: invoice ${esc(x.number)}</span></button>`}</td></tr>`;
  const section = (way, title, empty) => { const l = by(way); return `<h2>${title}</h2>${l.length ? K.table(['Invoice', way === 'in' ? 'From' : 'To', 'For', '#Without VAT', 'Due', 'Paid'], l.map(row)) : `<div class="empty"><b>${empty}</b></div>`}`; };
  const pair = ({ p, a }) => `<li id="iv-${esc(p.id)}"><span><b>${esc(pText(p))}</b><span class="small pf-sub">${a.accepted ? '' : `${mark('watch')} `}${esc(diffText(a))}</span><span class="small muted pf-sub">Ordered ${euro(a.ordered)}, came ${euro(a.came)}, billed ${euro(a.billed)} (${esc(a.list.map(x => x.number).join(', '))})</span>${a.accepted ? `<span class="small muted pf-sub">Accepted by ${esc(a.accepted.whyBy)}: ${esc(a.accepted.why)}</span>` : `<form class="st-inline" data-accept="${esc(a.list.find(x => !x.paid)?.id || a.list[0].id)}" novalidate><label class="st-wide">Why it is right<input name="why" maxlength="200" autocomplete="off"></label><button type="submit" class="secondary">Accept the difference</button></form>`}</span></li>`;
  K.show(`${K.head('invoices', esc(lead), 'The number, the dates and the amount of each invoice. Halberd sends no invoice and takes no payment, and your accounts stay the record of what is owed.')}
<p class="row"><a class="btn" href="#/profit/invoices/new">Add an invoice</a></p>
${open.length ? `<h2>Billed and come don’t match</h2><ul class="rlist pf-needs">${open.map(pair).join('')}</ul>` : ''}${section('in', 'From suppliers', 'No supplier’s invoice yet.')}${section('out', 'To customers', 'No invoice to a customer yet.')}
${pairs.length > open.length ? `<details class="pf-add"><summary>Differences that were accepted (${pairs.length - open.length})</summary><ul class="rlist pf-needs">${pairs.filter(o => o.a.accepted).map(pair).join('')}</ul></details>` : ''}
<p class="small muted cardfoot">What came is counted once it has passed its check in <a href="#/stock/goods">Goods in</a>, at the price on the order. Amounts are compared without VAT.</p>`);
  const again = (focus, what) => { listView(); say(what); (document.querySelector(focus) || document.querySelector('#page h1'))?.focus({ preventScroll: true }); }, find = id => list().find(x => x.id === id);
  const press = (sel, key, run) => document.querySelectorAll(sel).forEach(b => b.onclick = () => busy(b, async () => { const x = find(b.dataset[key]); try { await run(x); } catch (e) { why(e); } }));
  press('[data-paid]', 'paid', async x => { await save({ ...x, paid: today }, `Marked invoice ${x.number} paid`); again(`[data-unpaid="${CSS.escape(x.id)}"]`, 'Marked paid, today.'); });
  press('[data-unpaid]', 'unpaid', async x => { await save({ ...x, paid: null }, `Took back that invoice ${x.number} is paid`); again(`[data-paid="${CSS.escape(x.id)}"]`, 'Taken back.'); });
  document.querySelectorAll('[data-accept]').forEach(f => f.onsubmit = e => { e.preventDefault(); busy(f.querySelector('button'), async () => { const x = find(f.dataset.accept); if (!f.why.value.trim()) return say('Say why the difference is right.', true); try { await save({ ...x, why: f.why.value }, `Accepted a difference on invoice ${x.number}`); again('h2', 'Saved.'); } catch (err) { why(err); } }); });
}
// at: where it was opened from, job.<id> or order.<id>, for what it starts with.
function formView(x, at = '') {
  const today = todayOn(state.data), k = at.indexOf('.'), from = at.slice(0, k), p0 = from === 'order' ? orders().find(p => p.id === at.slice(k + 1)) : null, j0 = from === 'job' ? jobs().find(j => j.id === at.slice(k + 1)) : null;
  const v = x || { way: j0 ? 'out' : 'in', number: '', party: p0?.supplier || j0?.customer || '', job: j0?.id || null, purchase: p0?.id || null, kind: null, date: today, due: '', net: null, vat: null, cur: 'EUR', rate: null, rateOn: today };
  const opt = (val, text, now) => `<option value="${esc(val)}"${(now || '') === val ? ' selected' : ''}>${esc(text)}</option>`, cents = c => c == null ? '' : (c / 100).toFixed(2), P = orders();
  if (x?.purchase && !P.some(p => p.id === x.purchase)) P.push({ id: x.purchase, qty: 0, unit: '', name: 'An order no longer on the list' });
  const head = `${K.head('invoices', x ? esc(`Invoice ${x.number}, ${x.way === 'in' ? 'from' : 'to'} ${x.party}.`) : 'Copy these from the invoice.', '')}<p class="pback"><a href="#/profit/invoices">All invoices</a></p>`;
  if (x?.paid) { K.show(`${head}<p>It was marked paid on ${esc(day(x.paid))}, so what it says can’t be changed. Take that back first.</p><p class="row"><button type="button" class="secondary" id="ivBack">Take back that it is paid</button></p>`);
    const b = document.getElementById('ivBack'); b.onclick = () => busy(b, async () => { try { const now = await save({ ...x, paid: null }, `Took back that invoice ${x.number} is paid`); formView(now); say('Taken back.'); document.querySelector('#ivForm input')?.focus(); } catch (e) { why(e); } }); return; }
  K.show(`${head}<form id="ivForm" novalidate><div class="formgrid"><label>It is <select name="way">${opt('in', 'From a supplier', v.way)}${opt('out', 'To a customer', v.way)}</select></label>
<label data-on="in">For the order <select name="purchase">${opt('', 'None kept here', v.purchase)}${P.map(p => opt(p.id, pText(p), v.purchase)).join('')}</select></label><label data-on="job">For the job <select name="job">${opt('', 'None', v.job)}${jobs().map(j => opt(j.id, jobText(j), v.job)).join('')}</select></label>
<label data-on="kind">What it paid for <select name="kind">${opt('', 'Choose', v.kind)}${COST_KINDS.map(c => opt(c, kindName(c), v.kind)).join('')}</select></label>
<label><span data-who>From</span> <input name="party" maxlength="60" list="ivWho" autocomplete="off" value="${esc(v.party)}"></label><datalist id="ivWho"></datalist><label>Its number <input name="number" maxlength="40" autocomplete="off" value="${esc(v.number)}"></label>
<label>Its date <input type="date" name="date" max="${today}" value="${esc(v.date || '')}"></label><label>Due on <input type="date" name="due" value="${esc(v.due || '')}"></label>
<label>Amount without VAT <input name="net" type="number" min="0" step="0.01" inputmode="decimal" value="${cents(v.net)}"></label><label>VAT on it <input name="vat" type="number" min="0" step="0.01" inputmode="decimal" value="${cents(v.vat)}"></label><label>Currency <input name="cur" maxlength="3" autocomplete="off" value="${esc(v.cur)}"></label>
<label data-on="rate">Euro for one of it <input name="rate" type="number" min="0" step="any" inputmode="decimal" value="${v.rate ?? ''}"></label><label data-on="rate">Rate on <input type="date" name="rateOn" max="${today}" value="${esc(v.rateOn || today)}"></label></div>
<p class="small muted" data-on="in">An invoice for an order is compared with what came. One for a job alone, such as plating done elsewhere, counts as that job’s cost.</p>
<p class="row"><button type="submit">${x ? 'Save the change' : 'Add the invoice'}</button>${x ? ' <button type="button" class="secondary" id="ivGone">Remove it</button>' : ''}</p></form>`);
  const f = document.getElementById('ivForm'), who = { in: recordsOf(state.data, 'supplier').map(r => r.name), out: resolve(recordsOf(state.data, 'customer')).list.map(r => r.name) };
  const show = () => { const way = f.way.value, order = way === 'in' && f.purchase.value, on = { in: way === 'in', job: !order, kind: way === 'in' && !order && !!f.job.value, rate: f.cur.value.trim().toUpperCase() !== 'EUR' };
    f.querySelectorAll('[data-on]').forEach(l => { l.hidden = !on[l.dataset.on]; }); f.querySelector('[data-who]').textContent = way === 'in' ? 'From' : 'To'; document.getElementById('ivWho').innerHTML = [...new Set(who[way])].map(n => `<option value="${esc(n)}">`).join(''); };
  f.purchase.onchange = () => { const p = P.find(q => q.id === f.purchase.value); if (p?.supplier && !f.party.value.trim()) f.party.value = p.supplier; show(); }; f.way.onchange = f.job.onchange = f.cur.oninput = show; show();
  const c = i => i.value.trim() === '' ? null : Math.round(+i.value * 100);
  f.onsubmit = e => { e.preventDefault(); busy(f.querySelector('[type=submit]'), async () => { const way = f.way.value, purchase = way === 'in' && f.purchase.value || null, job = !purchase && f.job.value || null, cur = f.cur.value.trim().toUpperCase();
    const now = { ...(x || {}), way, purchase, job, kind: way === 'in' && job && f.kind.value || null, party: f.party.value, number: f.number.value, date: f.date.value, due: f.due.value || null, net: c(f.net), vat: c(f.vat), cur, rate: cur === 'EUR' ? null : +f.rate.value || null, rateOn: cur === 'EUR' ? null : f.rateOn.value || null, paid: x?.paid || null, why: x?.why || null };
    try { await save(now, `${x ? 'Changed' : 'Added'} invoice ${now.number.trim()}, ${way === 'in' ? 'from' : 'to'} ${now.party.trim()}`.slice(0, 120)); } catch (err) { return why(err); }
    const diff = purchase && against(P.find(p => p.id === purchase), list()); location.hash = '#/profit/invoices'; say(diff?.diff && !diff.accepted ? `Saved. ${diffText(diff)}` : 'Saved.'); }); };
  const gone = document.getElementById('ivGone'); if (gone) gone.onclick = async () => { if (await ask(`Remove invoice ${x.number} from this list? Your accounts are not changed.`, 'Remove it')) busy(gone, async () => { try { await removeRecord(state.data, 'invoice', x.id, { note: `Removed invoice ${x.number}`, subject: 'site' }); } catch (e) { return why(e); } location.hash = '#/profit/invoices'; say('Removed.'); }); };
}
