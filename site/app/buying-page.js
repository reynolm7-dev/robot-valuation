// The parts of Materials about who supplies it and what came: #/stock/goods (goods in), #/stock/suppliers[/<name>] and #/stock/quotes/<request>.
// Loaded by stock-page.js when one of them is opened, which draws the frame. The rules are in engine/buying.js and engine/goods-in.js.
import { standing, findSupplier, compare, choose, addDays } from './engine/buying.js';
import { WHAT } from './engine/goods-in.js';
import { suppliers as supplierRows, amount, money, dayText } from './engine/stock.js';
import { frame, itemLink, num, typed, onForm, all, byId, draw, goTo, savePurchase, simulated, press } from './stock-page.js';
import { pageHead, say, words, myName } from './app.js';
import { recordsOf, saveRecord, removeRecord } from './records.js';
import { goods } from './buying-rules.js';
import { mayApprove, mayWork, seesCosts, BOSS, COSTS_FOR } from './limit.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const many = (n, one, more = `${one}s`) => n === 1 ? one : more, cap = s => s[0].toUpperCase() + s.slice(1);
const date = (name, value = '', extra = '') => `<input type="date" name="${name}" value="${esc(value || '')}" ${extra}>`;
const field = (name, label, { value = '', max = 200, wide = true, extra = '' } = {}) => `<label${wide ? ' class="st-wide"' : ''}>${label}<input name="${name}" maxlength="${max}" autocomplete="off" value="${esc(value)}" ${extra}></label>`;
const day = iso => iso ? esc(dayText(iso)) : '<span class="muted">Not known</span>', year = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const supHref = name => `#/stock/suppliers/${encodeURIComponent(name.trim())}`, supLink = name => name ? `<a href="${supHref(name)}">${esc(name)}</a>` : 'No supplier named';
const itemOf = (F, r) => { const i = F.items.find(x => x.id === r.item); return i ? itemLink(i) : esc(r.name); };
const traceLink = b => b ? `<a href="#/quality/trace/${encodeURIComponent(b)}">${esc(b)}</a>` : '<span class="muted">None given</span>';

// ---- Goods in -------------------------------------------------------------------------------------------------------
function goodsView(F) {
  const waiting = F.receipts.filter(r => r.state === 'waiting'), aside = F.receipts.filter(r => r.state === 'aside'), done = F.receipts.filter(r => r.state === 'done'), boss = mayApprove(F.data), works = mayWork(F.data);
  const bits = [waiting.length && `${words(waiting.length)} ${many(waiting.length, 'delivery waits', 'deliveries wait')} for a check`, aside.length && `${words(aside.length)} ${many(aside.length, 'has', 'have')} goods set aside`].filter(Boolean).join(', and ');
  const paper = r => [`Came ${esc(dayText(r.on))} from ${supLink(r.supplier)}`, r.batch && `batch ${esc(r.batch)}`, r.doc && `delivery note ${esc(r.doc)}`, r.wroteBy && `written down by ${esc(r.wroteBy)}`].filter(Boolean).join(', ');
  const check = (r, k) => `<li id="in-${esc(r.id)}"><div><p><b>${esc(amount(r.came, r.unit))} of ${itemOf(F, r)}</b></p><p class="small muted">${paper(r)}.</p>
${works ? `<form class="st-inline st-do" data-check="${esc(r.id)}" novalidate><label>How much is good, ${esc(r.unit)}${num('good')}</label><label>Price paid for one, €${num('paid', '', 'placeholder="If you know it"')}</label>${field('saw', 'What you checked', { max: 300 })}${field('why', 'What is wrong with the rest, if any')}<button type="submit" class="${k ? 'secondary' : ''}">Save the check</button></form>` : ''}</div></li>`;
  const decide = (r, k) => `<li id="in-${esc(r.id)}"><div><p><b>${esc(amount(r.bad, r.unit))} of ${itemOf(F, r)}</b></p><p class="small">${mark('watch')} ${esc(r.why)}.</p><p class="small muted">${paper(r)}. Checked by ${esc(r.checkedBy)}: ${esc(r.saw)}. The other ${esc(amount(r.good, r.unit))} went into stock.</p>
${works ? `<form class="st-inline st-do" data-settle="${esc(r.id)}" novalidate><label>What happens to it<select name="what"><option value="back">Send it back</option><option value="scrap">Scrap it</option>${boss ? '<option value="accept">Accept it after all</option>' : ''}</select></label>${field('why', 'Why')}
<label class="st-tick"><input type="checkbox" name="again">The supplier sends it again</label><label data-day hidden>Expected on${date('expected')}</label><button type="submit" class="${waiting.length || k ? 'secondary' : ''}">Save the decision</button></form>${boss ? '' : '<p class="small muted">Only an owner or a manager can accept it after all.</p>'}` : ''}</div></li>`;
  const end = r => !r.bad ? 'All good' : `${esc(amount(r.bad, r.unit))} ${WHAT[r.what]}${r.again ? ', to come again' : ''}<span class="small muted">${esc(r.why)}. ${esc(r.whatWhy)}, ${esc(r.whatBy)}</span>`;
  return { tab: 'goods', lead: bits ? `${cap(bits)}.` : 'Nothing waits for a check.', body: `<p class="small muted">What arrives is written down on its order under <a href="#/stock/buying">Buying</a>. It is stock once someone has checked it.</p>
${waiting.length ? `<section aria-labelledby="inWait"><h2 id="inWait">Waiting for a check</h2><ul class="st-list">${waiting.map(check).join('')}</ul></section>` : ''}
${aside.length ? `<section aria-labelledby="inSide"><h2 id="inSide">Set aside</h2><p class="small muted">None of this is counted as stock or promised to an order.</p><ul class="st-list">${aside.map(decide).join('')}</ul></section>` : ''}
<section aria-labelledby="inDone"><h2 id="inDone" tabindex="-1">Checked</h2>${done.length ? `<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Came</th><th scope="col">What</th><th scope="col">Supplier</th><th scope="col">Batch</th><th scope="col" class="n">Good</th><th scope="col">The rest</th><th scope="col">Checked by</th></tr></thead>
<tbody>${done.slice(0, 50).map(r => `<tr><td>${esc(dayText(r.on))}</td><td>${itemOf(F, r)}</td><td>${supLink(r.supplier)}</td><td>${traceLink(r.batch)}</td><td class="n">${esc(amount(r.what === 'accept' ? r.came : r.good, r.unit))}<span class="small muted">of ${esc(amount(r.came, r.unit))}</span></td><td>${end(r)}</td><td>${esc(r.checkedBy)}<span class="small muted">${esc(r.saw)}</span></td></tr>`).join('')}</tbody></table></div>${done.length > 50 ? `<p class="small muted">The latest 50 of ${done.length}.</p>` : ''}` : '<div class="empty"><b>No delivery has been checked yet.</b></div>'}</section>` };
}

// ---- Suppliers ------------------------------------------------------------------------------------------------------
const TAG = { approved: ['ok', 'Approved'], conditions: ['ok', 'Approved with conditions'], expired: ['watch', 'Approval has run out'], stopped: ['watch', 'Stopped'], none: ['watch', 'Not approved'] };
const tag = s => `<span class="st-flag">${mark(TAG[s.state][0])}${TAG[s.state][1]}</span>`;
const onTime = s => !s.judged ? (s.delivered ? 'No dates to judge by' : 'No finished orders') : `${s.onTime} of ${s.judged} on time${s.worstLate ? `, the worst ${s.worstLate} ${many(s.worstLate, 'day')} late` : ''}`;
const passed = s => s.checked ? `${s.whole} of ${s.checked} passed in full` : 'No delivery checked';
const rowsOf = F => supplierRows({ suppliers: F.suppliers, items: F.items, purchases: F.purchases, receipts: F.receipts }).map(s => ({ ...s, st: standing(F.suppliers, s.name, F.today) }));
function suppliersView(F) {
  const rows = rowsOf(F), not = rows.filter(s => !s.st.ok && s.items.length);
  return { tab: 'suppliers', lead: !rows.length ? 'No suppliers yet.' : not.length ? `${cap(words(not.length))} ${many(not.length, 'supplier', 'suppliers')} named on your items ${many(not.length, 'is', 'are')} not approved, so nothing can be ordered from ${many(not.length, 'it', 'them')}.` : 'Every supplier named on your items is approved.',
    body: `<section aria-labelledby="stSupH"><h2 id="stSupH" tabindex="-1">Suppliers</h2>${rows.length ? `<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Supplier</th><th scope="col">Can we order</th><th scope="col">Supplies</th><th scope="col">Orders on time</th><th scope="col">Passed the check</th></tr></thead>
<tbody>${rows.map(s => `<tr><td><b>${supLink(s.name)}</b>${s.note ? `<span class="small muted">${esc(s.note)}</span>` : ''}</td><td>${tag(s.st)}${s.st.ok ? `<span class="small muted">Until ${esc(year(s.st.rec.until))}</span>` : ''}</td><td class="small">${s.items.map(itemLink).join(', ') || '<span class="muted">No item names it</span>'}</td><td>${esc(onTime(s))}</td><td>${esc(passed(s))}</td></tr>`).join('')}</tbody></table></div>
<p class="small muted">An order is on time when the last of it came by the first day the supplier gave. These are counts, not a score.</p>` : '<div class="empty"><b>No suppliers yet.</b> Name one on an item, or add it here.</div>'}
${mayWork(F.data) ? `<h2>Add a supplier</h2><form id="stSup" class="st-inline st-do" novalidate>${field('name', 'Name', { max: 60, wide: false })}${field('note', 'How to order, no personal details', { max: 160 })}<button type="submit">Add the supplier</button></form>` : ''}</section>` };
}
function supplierView(F, name) {
  const s = rowsOf(F).find(x => x.name.toLowerCase() === name.trim().toLowerCase()); if (!s) return { html: `${pageHead({ back: ['#/stock/suppliers', 'Suppliers'], title: 'Supplier not found' })}<p>No item, order or list here names it.</p>` };
  const r = s.st.rec || {}, boss = mayApprove(F.data), now = r.state || '', orders = F.purchases.filter(p => p.supplier?.trim().toLowerCase() === s.name.toLowerCase() && ['ordered', 'received', 'cancelled'].includes(p.state)), fact = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
  const pick = (v, l) => `<option value="${v}"${(now === 'stopped' ? 'stopped' : now || 'approved') === v ? ' selected' : ''}>${l}</option>`;
  return { html: `${pageHead({ back: ['#/stock/suppliers', 'Suppliers'], title: s.name, status: `${simulated()}${tag(s.st)}`, lead: esc(s.st.ok ? `You can order from them until ${year(r.until)}.` : `Nothing can be ordered from them: ${s.st.no}.`) })}
<div class="st"><section aria-labelledby="spAp"><h2 id="spAp" tabindex="-1">Approval</h2>${now ? `<dl class="ap-facts">${fact(now === 'stopped' ? 'Why stopped' : 'Why', r.why)}${fact('Conditions', r.conditions)}${fact('It rests on', r.evidence)}${fact('Ends', r.until && year(r.until))}${fact('Decided by', r.saidBy && `${r.saidBy}, ${year(new Date(r.saidAt * 1000).toISOString().slice(0, 10))}`)}</dl>` : '<p class="small muted">Nobody has decided about them yet.</p>'}
${boss ? `<${now ? 'details class="st-more"' : 'div'}>${now ? '<summary>Change the decision</summary>' : ''}<form id="spSay" class="st-form" novalidate><label>Decision<select name="state">${pick('approved', 'Approve')}${pick('conditions', 'Approve with conditions')}${pick('stopped', 'Stop')}</select></label><label>Why<input name="why" maxlength="200" autocomplete="off"></label>
<label data-yes>What it rests on<input name="evidence" maxlength="300" autocomplete="off" value="${esc(r.evidence || '')}"></label><label data-cond>Conditions<input name="conditions" maxlength="300" autocomplete="off" value="${esc(r.conditions || '')}"></label><label data-yes>Ends on${date('until', addDays(F.today, 365), `min="${F.today}"`)}</label><div class="st-formacts"><button type="submit">Save the decision</button></div></form></${now ? 'details' : 'div'}>` : `<p class="small muted">${BOSS}</p>`}</section>
<section aria-labelledby="spRec"><h2 id="spRec">Their record here</h2><p>Orders: ${esc(onTime(s).replace(/^No/, 'no'))}. Deliveries: ${esc(passed(s).replace(/^No/, 'no'))}.</p>${s.amounts.length ? `<ul class="small">${s.amounts.map(a => `<li>${esc(a.name)}: ${esc(amount(a.good, a.unit))} of ${esc(amount(a.came, a.unit))} passed</li>`).join('')}</ul>` : ''}
${orders.length ? `<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Order</th><th scope="col">First day given</th><th scope="col">Last of it came</th><th scope="col" class="n">In stock from it</th></tr></thead><tbody>${orders.slice(0, 50).map(p => `<tr><td>${esc(amount(p.qty, p.unit))} of ${itemOf(F, p)}${p.state === 'cancelled' ? '<span class="small muted">Closed early</span>' : ''}</td><td>${day(p.promised || p.expected)}</td><td>${p.state === 'ordered' ? 'Still open' : day(p.receivedOn)}</td><td class="n">${esc(amount(p.received || 0, p.unit))}</td></tr>`).join('')}</tbody></table></div>` : ''}</section>
<section aria-labelledby="spIt"><h2 id="spIt">What they supply</h2>${s.items.length ? `<ul class="small">${s.items.map(i => `<li>${itemLink(i)}: ${i.cost == null ? 'no price' : `${esc(money(i.cost))} (${i.costBasis === 'paid' ? 'paid' : 'list'})`}, ${i.leadDays == null ? 'delivery time not known' : `${i.leadDays} days`}</li>`).join('')}</ul>` : '<p class="small muted">No item names them.</p>'}
${mayWork(F.data) ? `<form id="spNote" class="st-inline st-do" novalidate>${field('note', 'How to order, no personal details', { max: 160, value: s.note })}<button type="submit" class="secondary">Save the note</button></form>` : ''}</section></div>` };
}

// ---- Quotes side by side --------------------------------------------------------------------------------------------
const need = { id: '', by: '' };
const CUR = { EUR: '€', GBP: '£', USD: '$' }, priced = (v, cur) => `${CUR[cur] || `${cur} `}${v.toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
function quotesView(F, id) {
  const p = F.purchases.find(x => x.id === id), back = ['#/stock/buying', 'Buying']; if (!p) return { html: `${pageHead({ back, title: 'Request not found' })}<p>It may have been removed.</p>` };
  if (!seesCosts(F.data)) return { html: `${pageHead({ back, title: `Quotes for ${p.name}` })}<p>${COSTS_FOR}</p>` };
  if (need.id !== id) { const at = F.check.rows.find(r => r.item.id === p.item)?.shortAt; Object.assign(need, { id, by: at ? new Date(at * 1000).toISOString().slice(0, 10) : '' }); }
  const rows = compare(recordsOf(F.data, 'offer').filter(o => o.item === p.item), { qty: p.qty, needBy: need.by || null, suppliers: F.suppliers, today: F.today }), draft = p.state === 'draft', usable = rows.filter(r => r.usable), best = rows.filter(r => r.cheapest), intime = usable.filter(r => r.inTime);
  const line = !rows.length ? 'No quotes typed in yet.' : !best.length ? 'None of these quotes can be used and compared yet.' : `${best.map(r => r.offer.supplier).join(' and ')} ${best.length > 1 ? 'are' : 'is'} the cheapest that can be compared, at ${money(best[0].total)}.${need.by ? ` ${intime.length ? `In time: ${intime.map(r => r.offer.supplier).join(', ')}.` : 'None is known to come in time.'}` : ''}`;
  const row = r => { const o = r.offer, first = best[0] === r && r.inTime !== false; return `<tr${r.usable ? '' : ' class="st-not"'}><td>${draft && r.usable ? `<label class="st-pickone"><input type="radio" name="offer" value="${esc(o.id)}"${first ? ' checked' : ''}>${esc(o.supplier)}</label>` : `<b>${esc(o.supplier)}</b>`}<span class="small muted">${[o.ref && `Quote ${esc(o.ref)}`, `came ${esc(dayText(o.got))}`].filter(Boolean).join(', ')}</span>${o.note ? `<span class="small muted">${esc(o.note)}</span>` : ''}</td>
<td class="n">${esc(priced(r.each, o.cur))}${r.each !== o.each ? '<span class="small muted">price break</span>' : ''}${o.cur !== 'EUR' && o.rate ? `<span class="small muted">at ${o.rate}, ${esc(dayText(o.rateOn))}</span>` : ''}</td><td class="n">${r.total == null ? '<span class="muted">Can’t be compared</span>' : `<b>${esc(money(r.total))}</b>`}<span class="small muted">${r.buy !== p.qty ? `for ${esc(amount(r.buy, p.unit))}, their smallest` : o.delivery ? `with ${esc(priced(o.delivery, o.cur))} delivery` : o.delivery === 0 ? 'delivery free' : ''}</span></td>
<td>${r.arrives ? `${esc(dayText(r.arrives))}<span class="small muted">${o.days} days${r.inTime == null ? '' : r.inTime ? ', in time' : ', too late'}</span>` : '<span class="muted">Not known</span>'}</td><td>${o.until ? esc(year(o.until)) : '<span class="muted">No date</span>'}</td>
<td>${r.cheapest ? `<span class="st-flag">${mark('ok')}Cheapest</span>` : ''}${r.why.length ? `<span class="small">${esc(cap(r.why.join('; ')))}.</span>` : ''}${o.terms ? `<span class="small muted">${esc(o.terms)}</span>` : ''}<button type="button" class="linkbtn st-do" data-dropoffer="${esc(o.id)}" aria-label="Remove the quote from ${esc(o.supplier)}">Remove</button></td></tr>`; };
  return { html: `${pageHead({ back, title: `Quotes for ${p.name}`, status: simulated(), lead: esc(line), sub: `For ${esc(amount(p.qty, p.unit))}${draft ? '. The amount is changed on the request.' : `. This request is ${p.state === 'approved' ? 'approved' : p.state} already, so the choice is made.`}` })}
<div class="st"><form id="qtBy" class="st-inline" novalidate><label>Needed by${date('by', need.by)}</label></form>
${rows.length ? `<form id="qtPick" novalidate><div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Supplier</th><th scope="col" class="n">Price for one</th><th scope="col" class="n">Whole cost</th><th scope="col">Would come</th><th scope="col">Valid until</th><th scope="col">Notes</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>
${draft && usable.length ? `<div class="st-inline">${field('why', best.length ? 'Why this one, if it is not the cheapest' : 'Why this one')}<button type="submit">Use this quote</button></div>` : ''}</form><p class="small muted">The day it would come counts from today. Using a quote puts its supplier and price on the request, which still needs a yes. Nothing is sent to anyone.</p>` : ''}
<section aria-labelledby="qtAdd"><h2 id="qtAdd">Add a quote</h2><form id="qtNew" class="st-form" novalidate><label>Supplier<input name="supplier" maxlength="60" list="qtSups" autocomplete="off"></label><datalist id="qtSups">${F.suppliers.map(s => `<option value="${esc(s.name)}"></option>`).join('')}</datalist><label>Their reference<input name="ref" maxlength="60" autocomplete="off"></label>
<label>Price for one ${esc(p.unit)}${num('each')}</label><label>Currency<input name="cur" maxlength="3" value="EUR" autocomplete="off"></label><label data-rate hidden>Euro for one of it${num('rate')}</label><label data-rate hidden>Rate on${date('rateOn', F.today, `max="${F.today}"`)}</label><label>Price breaks, one a line<textarea name="breaks" rows="2" placeholder="500 at 1.80"></textarea></label>
<label>Smallest order, ${esc(p.unit)}${num('min')}</label><label>Delivery cost${num('delivery', '', 'placeholder="0 if it is free"')}</label><label>Delivery takes, days${num('days')}</label><label>Delivery terms<input name="terms" maxlength="120" autocomplete="off"></label><label>Valid until${date('until')}</label><label>It came on${date('got', F.today, `max="${F.today}"`)}</label><label>Note<input name="note" maxlength="160" autocomplete="off"></label>
<div class="st-formacts"><button type="submit" class="${draft && usable.length ? 'secondary' : ''}">Add the quote</button></div></form></section></div>`, rows, p };
}
const breaks = text => text.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = /^([\d.,\s]+?)\s*(?:at|@|:|;|=)\s*[€£$]?\s*([\d.,]+)$/i.exec(l), n = s => +s.replace(/\s/g, '').replace(',', '.'); if (!m || !(n(m[1]) > 0) || !(n(m[2]) > 0)) throw new Error(`“${l}” is not a price break. Type an amount and a price, like 500 at 1.80.`); return { from: n(m[1]), each: n(m[2]) }; });
// Prices can be finer than a cent: a screw at 0.0125.
const price = (input, label) => { const v = input.value.trim(); if (!v) return null; const n = +v.replace(',', '.'); if (!(n >= 0) || !Number.isFinite(n)) throw new Error(`${label} needs to be a number of 0 or more.`); return n; };

// ---- What stock-page.js asks for ------------------------------------------------------------------------------------
export const VIEWS = ['goods', 'suppliers', 'quotes'];
let drawn = null;
export function view(F, arg, sub) {
  const name = sub ? decodeURIComponent(sub) : '';
  drawn = arg === 'goods' ? goodsView(F) : arg === 'quotes' ? quotesView(F, name) : name ? supplierView(F, name) : suppliersView(F);
  return drawn.html || frame(F, drawn.tab, drawn.body, { lead: drawn.lead });
}
const keepSupplier = (F, was, more, note) => saveRecord(F.data, 'supplier', { ...(was || {}), ...more }, { note, subject: 'site', by: myName() });
export function bind(F, sub) {
  const rec = id => F.receipts.find(r => r.id === id);
  all('[data-check]', form => onForm(form, async f => { const r = rec(form.dataset.check), good = typed(f.good, 'How much is good'); if (good == null) throw new Error('Type how much is good. 0 if none of it is.');
    await goods(F.data, { do: 'check', id: r.id, good, saw: f.saw.value, why: f.why.value, paid: typed(f.paid, 'Price paid') }, `Checked ${amount(r.came, r.unit)} of ${r.name}: ${amount(good, r.unit)} good`);
    say(good ? `${amount(good, r.unit)} added to stock${good < r.came ? '. The rest is set aside' : ''}.` : 'None added to stock. All of it is set aside.'); draw('#inSide, #inDone', true); }));
  all('[data-settle]', form => { const { what, again } = form.elements, show = () => { const can = what.value !== 'accept'; again.closest('label').hidden = !can; form.querySelector('[data-day]').hidden = !(can && again.checked); }; what.onchange = again.onchange = show; show();
    onForm(form, async f => { const r = rec(form.dataset.settle); await goods(F.data, { do: 'settle', id: r.id, what: f.what.value, why: f.why.value, again: f.again.checked, expected: f.expected.value || null }, `${amount(r.bad, r.unit)} of ${r.name} that failed its check: ${WHAT[f.what.value]}`); say('Saved.'); draw('#inDone', true); }); });
  onForm(byId('stSup'), async f => { const name = f.name.value.trim(); if (!name) throw new Error('Give the supplier a name.'); await keepSupplier(F, null, { name, note: f.note.value.trim() }, `Added the supplier ${name}`); say(mayApprove(F.data) ? 'Added. Decide whether you can order from them.' : 'Added. An owner or a manager decides whether you can order from them.'); goTo(supHref(name)); });
  const name = sub ? decodeURIComponent(sub).trim() : '', was = findSupplier(F.suppliers, name);
  onForm(byId('spNote'), async f => { await keepSupplier(F, was, { name: was?.name || name, note: f.note.value.trim() }, `Changed the note on ${name}`); say('Saved.'); draw('#spNote input', true); });
  const form = byId('spSay');
  if (form) { const show = () => { const v = form.elements.state.value; form.querySelectorAll('[data-yes]').forEach(l => { l.hidden = v === 'stopped'; }); form.querySelector('[data-cond]').hidden = v !== 'conditions'; }; form.elements.state.onchange = show; show();
    onForm(form, async f => { const v = f.state.value; await keepSupplier(F, was, { name: was?.name || name, state: v, why: f.why.value, evidence: f.evidence.value, conditions: f.conditions.value, until: f.until.value }, `${v === 'stopped' ? 'Stopped' : 'Approved'} the supplier ${was?.name || name}`); say('Saved.'); draw('#spAp'); }); }
  const by = byId('qtBy'); if (by) { by.onsubmit = e => e.preventDefault(); by.elements.by.onchange = e => { need.by = e.target.value; draw('#qtBy input', true); }; }
  onForm(byId('qtPick'), async f => { const { rows, p } = drawn, id = [...document.querySelectorAll('#qtPick [name="offer"]')].find(i => i.checked)?.value, row = rows.find(r => r.offer.id === id); if (!row) throw new Error('Choose a quote first.');
    const now = choose(row, rows, f.why.value); await savePurchase({ ...p, ...now, said: '' }, `Chose the quote from ${now.supplier} for ${p.name}`); say('On the request. It still needs a yes.'); goTo('#/stock/buying'); });
  press('[data-dropoffer]', async b => { const o = drawn.rows.find(r => r.offer.id === b.dataset.dropoffer).offer; await removeRecord(F.data, 'offer', o.id, { note: `Removed a quote from ${o.supplier}`, subject: 'site' }); say('Removed.'); draw('#qtAdd, h1', true); });
  const add = byId('qtNew');
  if (add) { const show = () => add.querySelectorAll('[data-rate]').forEach(l => { l.hidden = add.elements.cur.value.trim().toUpperCase() === 'EUR'; }); add.elements.cur.oninput = show; show();
    onForm(add, async f => { const cur = f.cur.value.trim().toUpperCase(), rate = cur === 'EUR' ? null : price(f.rate, 'The exchange rate');
      await saveRecord(F.data, 'offer', { item: drawn.p.item, purchase: drawn.p.id, supplier: f.supplier.value.trim(), ref: f.ref.value.trim(), each: price(f.each, 'The price for one'), breaks: breaks(f.breaks.value), min: typed(f.min, 'The smallest order'), delivery: price(f.delivery, 'The delivery cost'), cur, rate, rateOn: rate ? f.rateOn.value || null : null, terms: f.terms.value.trim(), days: typed(f.days, 'Delivery time'), until: f.until.value || null, got: f.got.value, note: f.note.value.trim() }, { note: `Typed in a quote from ${f.supplier.value.trim()} for ${drawn.p.name}`, subject: 'site', by: myName() });
      say('Added.'); draw('#qtPick input, h1', true); }); }
}
