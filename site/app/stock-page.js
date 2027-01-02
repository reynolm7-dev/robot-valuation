// Stock (#/stock): what is in stock and why, what the open orders will use, and what to ask a supplier for. It opens on what
// needs a person. The arithmetic is in engine/stock.js (monitor/stock.mjs); this file draws it and saves what people record.
//   #/stock  #/stock/material  #/stock/buying  #/stock/goods  #/stock/suppliers[/<name>]  #/stock/quotes/<request>  #/stock/count  #/stock/read  #/stock/new  #/stock/item/<id>
// Halberd drafts a request, a person approves it (approval-form.js), orders it outside Halberd and writes
// down what came. Goods in, suppliers and quotes are drawn by buying-page.js.
import { stockValue, readStockCsv, planImport, blankItem, usedByOrder, stillToCome, waitingFor, orderText, coverText, dateOf, amount, money, round, dayText, weeksText, orderBy, BASIS, MAX_BYTES } from './engine/stock.js';
import { page, pageHead, state, say, busy, words, myName } from './app.js';
import { KINDS, figures } from './needs-stock.js';
import { loadRecords, recordsOf, saveRecord, removeRecord, newId } from './records.js';
import { loadPlan, promise, endPromise } from './plans.js';
import { stillHeld, isOpen } from './engine/reserve.js';
import { holdForm, holdsHtml, wireHolds } from './holds-ui.js';
import { batchOf, affected } from './engine/holds.js';
import { logActivity } from './data.js';
import { standing } from './engine/buying.js';
import { against, diffText } from './engine/invoice.js';
import { batchKey } from './engine/holds.js';
import { goods } from './buying-rules.js';
import { mayApprove, mayWork, seesCosts } from './limit.js';
import { askApproval } from './approval-form.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const view = { place: '', preview: null, text: '', newName: '', newUse: 'material', moves: { item: '', n: 0 } };
const LATEST = 200;   // moves shown at once: an item can have thousands
export const simulated = () => state.data.demo ? '<span class="prov simulated">Simulated</span>' : '';

export const itemLink = i => `<a href="#/stock/item/${encodeURIComponent(i.id)}">${esc(i.name)}</a>`;
const qtyOrNot = (q, unit) => q == null ? '<span class="muted">Not counted</span>' : esc(amount(q, unit));
const orderOpts = (orders, chosen = '') => `<option value="">No order</option>${orders.map(o => `<option value="${esc(o.id)}"${o.id === chosen ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}`;
// A number typed in a field: null when empty, and never below 0.
export function typed(input, label) {
  const v = input.value.trim(); if (!v) return null;
  const n = +v.replace(',', '.'); if (!(n >= 0) || !Number.isFinite(n)) throw new Error(`${label} needs to be a number of 0 or more.`);
  return round(n);
}
// A price as it was, to the last figure, unless another is typed: a quote can be finer than a cent.
const priceOr = (input, was, label) => { const v = typed(input, label); return was != null && v === round(was) ? was : v; };
export const num = (name, value = '', extra = '') => `<input name="${name}" inputmode="decimal" autocomplete="off" value="${esc(value ?? '')}" ${extra}>`;
const move = (itemId, qty, why, order = null, note = null, batch = '') => saveRecord(state.data, 'stock-move', { item: itemId, qty, why, order, ...(batch && { batch }), seq: Date.now() }, { by: myName(), note, subject: 'site' });

// ---- The frame every view shares ------------------------------------------------------------------------------------
export function frame(F, tab, body, { lead, actions = '' } = {}) {
  const tabs = [['', 'Stock'], ['material', 'Material for orders'], ['buying', 'Buying'], ['goods', 'Goods in'], ['suppliers', 'Suppliers']];
  return `${pageHead({ title: __WORKSPACES__ ? 'Materials' : 'Stock', lead: esc(lead), status: simulated(), actions })}
<nav class="subnav" aria-label="Stock views">${tabs.map(([k, l]) => `<a href="#/stock${k ? `/${k}` : ''}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
<div class="st">${body}</div>`;
}
function lead(F) {
  if (!F.items.length) return 'Add what you keep, and Halberd will say when the open orders will run it out.';
  const [first, ...rest] = F.needs;
  if (!first) return F.check.rows.length || F.check.unchecked.length || F.check.missing.length ? `Nothing needs you. ${coverText(F.check, n => words(n))}` : 'Nothing needs you.';
  const title = first.title.startsWith('It ') ? first.title.slice(3) : `${first.title[0].toLowerCase()}${first.title.slice(1)}`;
  return `${first.name} ${first.title.startsWith('It ') ? title : `: ${title}`}${rest.length ? `, and ${words(rest.length)} more ${rest.length === 1 ? 'thing needs' : 'things need'} you` : ''}.`.replace(' : ', ': ');
}

// ---- Stock: what needs a person, then the list ----------------------------------------------------------------------
// A yes to a request is an owner's or a manager's.
const WAITS = '<span class="small muted">Waits for an owner or a manager.</span>';
const GO = { goods: 'Check the goods', aside: 'Decide about it', supplier: 'Open Suppliers' };
function needRow(F, n, first) {
  const cls = first ? '' : 'secondary', [, kind, ...rest] = n.id.split(':'), key = rest.join(':');
  const draft = F.suggested.find(s => s.item.id === key), spare = kind === 'spare' && F.spares.find(s => s.part === key);
  let act;
  if ((kind === 'short' || kind === 'low') && draft) act = `<button type="button" class="${cls}" data-draft="${esc(key)}">Draft a request for ${esc(amount(draft.qty, draft.item.unit))}</button>`;
  else if (kind === 'approve') act = mayApprove(F.data) ? `<button type="button" class="${cls}" data-approve="${esc(key)}">Review the request</button>` : WAITS;
  else if (spare?.state === 'order') act = `<button type="button" class="${cls}" data-spare="${esc(key)}">Draft the request</button>`;
  else if (spare?.state === 'unlisted') act = `<button type="button" class="${cls}" data-addpart="${esc(key)}">Add the part</button>`;
  else if (spare?.state === 'uncounted') act = `<a class="btn ${cls}" href="#/stock/item/${encodeURIComponent(spare.item.id)}">Count it</a>`;
  else if (spare?.state === 'nolead') act = `<a class="btn ${cls}" href="#/stock/item/${encodeURIComponent(spare.item.id)}">Type the delivery time</a>`;
  else if (GO[kind]) act = `<a class="btn ${cls}" href="${esc(n.href)}">${GO[kind]}</a>`;
  else act = `<a class="btn ${cls}" href="${esc(n.href)}">${spare?.state === 'overdue' ? 'Chase it' : kind === 'late' || kind === 'spare' ? 'Open Buying' : 'See the orders'}</a>`;
  return `<li>${mark(n.sev === 'crit' ? 'act' : 'watch')}<div><p><b>${esc(n.name)}</b> <span>${esc(n.title)}</span></p><p class="small muted">${esc(n.fact)}</p></div>${act}</li>`;
}
function howWorkedOut(l, unit) {
  if (!l.counted) return 'Never counted';
  const bits = [['received', 'received'], ['used', 'used'], ['waste', 'wasted']].filter(([k]) => l[k]).map(([k, w]) => `${amount(l[k], unit)} ${w}`);
  return `${amount(l.counted.qty, unit)} counted ${dayText(l.counted.at)}${bits.length ? `, then ${bits.join(', ')}` : ''}`;
}
function statusOf(F, i) {
  const r = F.check.rows.find(x => x.item.id === i.id), l = F.levels.get(i.id);
  if (r?.state === 'short' || r?.state === 'late') return `<span class="st-flag">${mark('watch')}${r.shortAt ? `Runs short ${esc(dayText(r.shortAt))}` : 'Short for orders'}</span>`;
  if (F.free.get(i.id).free < 0) return `<span class="st-flag">${mark('watch')}More promised than ${F.free.get(i.id).held ? 'can be used' : 'is there'}</span>`;
  return l.low ? `<span class="st-flag">${mark('watch')}Below minimum</span>` : '';
}
function listView(F) {
  const actions = !mayWork(F.data) ? '' : '<a class="btn secondary" href="#/stock/count">Count stock</a><a class="btn secondary" href="#/stock/read">Read in a file</a><a class="btn secondary" href="#/stock/new">Add an item</a>';
  if (!F.items.length) return frame(F, '', `<div class="empty"><b>No stock is kept yet.</b> Read in a list saved as CSV, or add your first item. Stock is then what you count, less what you record as used.</div>
<p class="row"><a class="btn" href="#/stock/read">Read in a file</a><a class="btn secondary" href="#/stock/new">Add an item</a></p>`, { lead: lead(F) });
  const places = [...new Set(F.items.map(i => i.place).filter(Boolean))].sort();
  if (!places.includes(view.place)) view.place = '';
  const shown = F.items.filter(i => !view.place || i.place === view.place), v = stockValue(shown, F.moves);
  const need = F.needs.length ? `<section aria-labelledby="stNeed"><h2 id="stNeed">Needs you</h2><ul class="st-need">${F.needs.map((n, k) => needRow(F, n, !k)).join('')}</ul></section>` : '';
  return frame(F, '', `${need}<section aria-labelledby="stList"><h2 id="stList">In stock</h2>
${places.length > 1 ? `<label class="st-pick">Place <select id="stPlace"><option value="">All places</option>${places.map(p => `<option${p === view.place ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label>` : ''}
<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Item</th><th scope="col" class="n">In stock</th><th scope="col">Worked out from</th><th scope="col" class="n">Minimum</th><th scope="col">Place</th></tr></thead>
<tbody>${shown.map(i => { const l = F.levels.get(i.id); return `<tr><td>${itemLink(i)}${i.use === 'spare' ? '<span class="small muted">Robot part</span>' : ''}${statusOf(F, i)}</td><td class="n">${qtyOrNot(l.onHand, i.unit)}${freeText(F, i)}</td>
<td class="small">${esc(howWorkedOut(l, i.unit))}</td><td class="n">${i.min ? esc(amount(i.min, i.unit)) : '<span class="muted">None</span>'}</td><td>${i.place ? esc(i.place) : '<span class="muted">None</span>'}</td></tr>`; }).join('')}</tbody></table></div>
<p class="small muted">${v.priced ? `Worth about ${esc(money(v.eur))}, each item at its own price (the last price paid, or the list price typed in).` : 'No value: no counted item has a price.'}${v.unpriced ? ` ${v.unpriced} with no price ${v.unpriced === 1 ? 'is' : 'are'} left out.` : ''}${v.uncounted ? ` ${v.uncounted} not counted ${v.uncounted === 1 ? 'is' : 'are'} left out.` : ''}</p></section>`, { lead: lead(F), actions });
}

// Under what is in stock: how much of it is promised to orders, how much is on quality hold, and what is left for others.
const freeText = (F, i) => { const f = F.free.get(i.id); return f.promised || f.held !== 0 ? `<span class="small muted">${[f.promised && `${esc(amount(f.promised, i.unit))} promised`, f.held !== 0 && (f.held == null ? 'some on hold' : `${esc(amount(f.held, i.unit))} on hold`)].filter(Boolean).join(', ')}, ${f.free == null ? 'free not known' : `${esc(amount(Math.max(0, f.free), i.unit))} free`}</span>` : ''; };
// Its own holds, and those on a batch it came in.
function heldView(F, i) {
  const mine = F.holds.filter(h => h.about === `item:${i.id}` || batchOf(h.about) && affected(h, { moves: F.moves }).stock.some(s => s.item === i.id)), open = mine.filter(h => h.open);
  return `<section aria-labelledby="stHold"><h2 id="stHold">Quality hold</h2>${open.length ? holdsHtml(open) : '<p class="small muted">None of it is on hold.</p>'}${open.some(h => !batchOf(h.about)) ? '' : holdForm(`item:${i.id}`, i.unit)}${holdsHtml(mine.filter(h => !h.open).slice(0, 3))}
<p class="small muted">To hold one batch of it, use <a href="#/quality/trace">Batch trace</a>.</p></section>`;
}
function promisedView(F, i) {
  if (F.promises === null) return '<section aria-labelledby="stProm"><h2 id="stProm">Promised to orders</h2><p class="small">This could not be read just now, so what is free is not known. Reload to try again.</p></section>';
  const f = F.free.get(i.id), mine = F.promises.filter(r => r.item === i.id && r.state === 'held'), name = id => F.orders.find(o => o.id === id)?.name || 'An order no longer here';
  const open = (F.data.settings.jobs || []).filter(j => isOpen(j) && !mine.some(r => r.job === j.id));
  const row = r => `<tr><td><a href="#/job/${encodeURIComponent(r.job)}">${esc(name(r.job))}</a><span class="small muted">${r.plan ? `By version ${r.plan} of the plan, released by ${esc(r.by)}` : `By ${esc(r.by)}`}, ${esc(dayText(r.at))}</span></td><td class="n">${esc(amount(r.qty, r.unit))}</td><td class="n">${esc(amount(stillHeld(r, F.moves), r.unit))}</td><td><button type="button" class="quiet" data-unpromise="${esc(r.id)}" aria-label="Take back what is promised to ${esc(name(r.job))}">Take it back</button></td></tr>`;
  return `<section aria-labelledby="stProm"><h2 id="stProm">Promised to orders</h2>${mine.length ? `<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Order</th><th scope="col" class="n">Promised</th><th scope="col" class="n">Still held</th><th scope="col"><span class="vh">Take back</span></th></tr></thead><tbody>${mine.map(row).join('')}</tbody></table></div>` : '<p class="small muted">None of it is promised.</p>'}
<p class="small">${f.free == null ? 'Count it first: what is free is not known.' : f.free < 0 ? `${mark('watch')}${esc(amount(-f.free, i.unit))} more is promised than ${f.held ? 'can be used' : 'is there'}.` : f.free ? `${esc(amount(f.free, i.unit))} is free to promise.` : 'None of it is free to promise.'} ${f.held ? `${esc(amount(f.held, i.unit))} is on quality hold. ` : ''}What an order records as used comes out of its promise.</p>
${f.free > 0 && open.length ? `<form id="stPromise" class="st-inline" novalidate><label>How much, ${esc(i.unit)}${num('qty')}</label><label>For the order<select name="order">${open.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select></label><button type="submit" class="secondary">Promise it</button></form>` : ''}</section>`;
}

// ---- One item: its figure, every move behind it, and what can be recorded -------------------------------------------
const WHY = { count: 'Counted', used: 'Used', received: 'Received', waste: 'Wasted' };
function itemForm(F, i, isNew) {
  const locked = !isNew && F.levels.get(i.id).moves.length > 0;
  const field = (label, html) => `<label>${label}${html}</label>`;
  return `<form id="stItem" class="st-form" novalidate>${field('Name', `<input name="name" maxlength="80" value="${esc(i.name)}" required>`)}
${field('Unit', `<input name="unit" maxlength="16" value="${esc(i.unit)}"${locked ? ' readonly' : ''}>`)}
${field('Kind', `<select name="use"><option value="material"${i.use === 'material' ? ' selected' : ''}>Material</option><option value="spare"${i.use === 'spare' ? ' selected' : ''}>Robot part</option></select>`)}
${field('Minimum to keep', num('min', i.min))}${field('Place', `<input name="place" maxlength="40" value="${esc(i.place)}">`)}
${field('Supplier', `<input name="supplier" maxlength="60" list="stSups" value="${esc(i.supplier)}"><datalist id="stSups">${[...new Set([...F.suppliers.map(s => s.name), ...F.items.map(x => x.supplier).filter(Boolean)])].sort().map(n => `<option value="${esc(n)}">`).join('')}</datalist>`)}
${field('Price for one, €', num('cost', i.cost))}${field('That price is', `<select name="costBasis"><option value="list"${i.costBasis !== 'paid' ? ' selected' : ''}>The list price</option><option value="paid"${i.costBasis === 'paid' ? ' selected' : ''}>The last price paid</option></select>`)}
${field('Delivery time, days', num('leadDays', i.leadDays))}${isNew ? field('In stock now', num('qty', '', 'placeholder="Leave empty if not counted"')) : ''}
<div class="st-formacts"><button type="submit"${isNew ? '' : ' class="secondary"'}>${isNew ? 'Add the item' : 'Save the details'}</button></div></form>`;
}
function itemView(F, i) {
  const l = F.levels.get(i.id), r = F.check.rows.find(x => x.item.id === i.id), draft = F.suggested.find(s => s.item.id === i.id);
  const open = F.purchases.filter(p => p.item === i.id && ['draft', 'approved', 'ordered'].includes(p.state));
  const rows = [...l.moves].reverse(), at = l.counted ? rows.findIndex(m => m.why === 'count') : -1;
  const batches = [...new Map(rows.filter(m => m.why === 'received' && batchKey(m.batch)).map(m => [batchKey(m.batch), m.batch.trim()])).values()].slice(0, 30);
  const orderName = id => F.orders.find(o => o.id === id)?.name || ''; if (view.moves.item !== i.id) view.moves = { item: i.id, n: LATEST };
  const value = l.onHand != null && i.cost != null ? `About ${money(Math.max(0, l.onHand) * i.cost)} in stock, at ${BASIS[i.costBasis] || 'the price typed in'}.` : i.cost == null ? 'No price, so no value is shown.' : '';
  return `${pageHead({ back: ['#/stock', 'Stock'], title: i.name, status: `${simulated()}${statusOf(F, i)}`, lead: esc(l.onHand == null ? 'Not counted yet. Count it to start.' : `${amount(l.onHand, i.unit)} in stock${l.received || l.used || l.waste ? `: ${howWorkedOut(l, i.unit)}` : `, counted ${dayText(l.counted.at)}`}.`), sub: esc(value) })}
<div class="st">${l.onHand < 0 ? `<div class="banner info">${mark('watch')}<p>More has been recorded as used than was there. Count it again to put the figure right.</p></div>` : ''}
${waitingFor(F.purchases, i.id) || F.receipts.some(x => x.item === i.id && x.state === 'aside') ? `<p class="small">${[waitingFor(F.purchases, i.id) && `${esc(amount(waitingFor(F.purchases, i.id), i.unit))} came and waits for a check`, F.receipts.some(x => x.item === i.id && x.state === 'aside') && 'some failed its check and is set aside'].filter(Boolean).join(', and ')}. <a href="#/stock/goods">Open Goods in</a>. Leave it out when you count.</p>` : ''}
${r ? `<p class="small">Open orders need ${esc(amount(r.need, i.unit))}. <a href="#/stock/material">See which</a></p>` : ''}
<div class="st-cols"><section aria-labelledby="stCnt"><h2 id="stCnt">Count it</h2><form id="stCount" class="st-inline" novalidate><label>Counted now, ${esc(i.unit)}${num('qty')}</label><button type="submit">Save the count</button></form></section>
<section aria-labelledby="stUse"><h2 id="stUse">Record use or waste</h2><form id="stUsed" class="st-inline" novalidate><label>How much, ${esc(i.unit)}${num('qty')}</label><label>What happened<select name="why"><option value="used">Used</option><option value="waste">Wasted</option></select></label>
<label>For the order<select name="order">${orderOpts(F.orders)}</select></label>${batches.length ? `<label>From batch<select name="batch"><option value="">Not known</option>${batches.map(b => `<option>${esc(b)}</option>`).join('')}</select></label>` : ''}<button type="submit" class="secondary">Record it</button></form></section></div>
${open.length ? '<p class="row"><a class="btn secondary" href="#/stock/buying">See its open request</a></p>' : draft ? `<p class="row"><button type="button" class="secondary" data-draft="${esc(i.id)}">Draft a request for ${esc(amount(draft.qty, i.unit))}</button></p>`
    : `<form id="stAsk" class="st-inline" novalidate><label>How much to ask for, ${esc(i.unit)}${num('qty')}</label><button type="submit" class="secondary">Draft a request</button></form>`}
${heldView(F, i)}${i.use === 'spare' ? '' : promisedView(F, i)}
<section aria-labelledby="stMoves"><h2 id="stMoves">Every move</h2>${rows.length ? `<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col" class="n">How much</th><th scope="col">Order</th><th scope="col">Who</th></tr></thead>
<tbody>${rows.slice(0, view.moves.n).map((m, k) => `<tr${at >= 0 && k > at ? ' class="st-old"' : ''}><td>${esc(dayText(m.at))}${at >= 0 && k > at ? '<span class="small">Before the last count</span>' : ''}</td><td>${WHY[m.why] || esc(m.why)}${m.batch ? `<span class="small muted">Batch ${esc(m.batch)}</span>` : ''}</td><td class="n">${esc(amount(m.qty, i.unit))}</td><td>${esc(orderName(m.order))}</td><td>${esc(m.by || '')}</td></tr>`).join('')}</tbody></table></div>
${rows.length > view.moves.n ? `<p class="row"><span class="small muted">The latest ${view.moves.n.toLocaleString('en-IE')} of ${rows.length.toLocaleString('en-IE')}. The stock counts them all.</span> <button type="button" class="secondary small" id="stOlder">Show older moves</button></p>` : ''}
<p class="small muted">A move is never changed. A mistake is put right with a new count.</p>` : '<div class="empty"><b>Nothing recorded yet.</b></div>'}</section>
<section aria-labelledby="stDet"><h2 id="stDet">Details</h2>${itemForm(F, i, false)}
${!l.moves.length && !F.purchases.some(p => p.item === i.id) ? '<p><button type="button" class="quiet danger" id="stRemove">Remove this item</button></p>' : ''}</section></div>`;
}
const newView = F => `${pageHead({ back: ['#/stock', 'Stock'], title: 'Add an item', status: simulated() })}<div class="st">${itemForm(F, { ...blankItem(view.newName), use: view.newUse }, true)}</div>`;

// ---- Count by place, and read a list in -----------------------------------------------------------------------------
function countView(F) {
  const places = [...new Set(F.items.map(i => i.place || ''))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  return `${pageHead({ back: ['#/stock', 'Stock'], title: 'Count stock', status: simulated(), lead: 'Type what is there now. Leave a box empty to keep its figure.' })}
<div class="st"><form id="stCounts" novalidate>${places.map(p => `<fieldset class="st-place"><legend>${esc(p || 'No place given')}</legend>${F.items.filter(i => (i.place || '') === p).map(i => { const q = F.levels.get(i.id).onHand;
    return `<label class="st-countrow"><span><b>${esc(i.name)}</b><span class="small muted">${q == null ? 'Not counted' : `On record: ${esc(amount(q, i.unit))}`}</span></span><input name="${esc(i.id)}" inputmode="decimal" autocomplete="off" aria-label="${esc(i.name)}, counted, ${esc(i.unit)}"><span class="st-unit">${esc(i.unit)}</span></label>`; }).join('')}</fieldset>`).join('')}
${F.items.length ? '<p class="row"><button type="submit">Save the counts</button></p>' : '<div class="empty"><b>No items to count.</b> <a href="#/stock/new">Add an item</a></div>'}</form></div>`;
}
function previewHtml(F) {
  const p = view.preview; if (!p) return '';
  if (p.errors.length) return `<div class="banner act" role="alert">${mark('act')}<div><p><b>This file can't be read.</b></p>${p.errors.map(e => `<p>${esc(e)}</p>`).join('')}</div></div>`;
  const plan = planImport(p.rows, F.items), bad = plan.rows.filter(r => r.errors.length);
  const kept = name => F.items.some(i => i.name.toLowerCase() === name.toLowerCase());
  const show = (v, f = x => x) => v == null ? '<span class="muted">Not given</span>' : esc(f(v));
  return `<h2 id="stPrev" tabindex="-1">What will be saved</h2><p role="status">${plan.added} new, ${plan.updated} changed, ${plan.counts} counted.${bad.length ? ` ${bad.length} ${bad.length === 1 ? 'row' : 'rows'} can't be read and ${bad.length === 1 ? 'is' : 'are'} left out.` : ''}</p>
<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Row and item</th><th scope="col" class="n">In stock</th><th scope="col" class="n">Minimum</th><th scope="col">Place</th><th scope="col">Supplier</th><th scope="col" class="n">Price</th><th scope="col" class="n">Delivery days</th></tr></thead>
<tbody>${plan.rows.map(r => `<tr><td><b>${r.row}. ${r.name ? esc(r.name) : 'No name'}</b>${r.errors.length ? `<span class="st-flag">${mark('watch')}Left out. ${esc(r.errors.join('. '))}.</span>` : `<span class="small muted">${kept(r.name) ? 'Already kept' : 'New'}</span>`}</td>
<td class="n">${show(r.qty, q => `${q}${r.unit ? ` ${r.unit}` : ''}`)}</td><td class="n">${show(r.min)}</td><td>${show(r.place)}</td><td>${show(r.supplier)}</td><td class="n">${show(r.cost, c => `€${c.toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`)}</td><td class="n">${show(r.leadDays)}</td></tr>`).join('')}</tbody></table></div>
<p class="row"><button type="button" id="stKeep"${plan.added + plan.updated ? '' : ' disabled'}>Keep ${plan.items.length} ${plan.items.length === 1 ? 'item' : 'items'}</button><button type="button" class="secondary" id="stDrop">Discard</button></p>`;
}
const SAMPLE = 'name;unit;quantity;minimum;place;supplier;price;lead time (days);kind\nHex bolt M8;pc;400;150;Bin 4;Example Fixings;0,12;3;material\nGrease cartridge;pc;6;4;Spares shelf;Example Fixings;4,80;5;spare\n';
function readView(F) {
  return `${pageHead({ back: ['#/stock', 'Stock'], title: 'Read in a list', status: simulated(), lead: 'Check what the file says before anything is saved.' })}
<div class="st"><p class="small muted">A CSV file with a header row, split by commas or semicolons. A column for the name is needed. These are read too: unit, quantity, minimum, place, supplier, price, lead time (days) and kind. A point or comma groups thousands only when three figures follow it, one to three figures not starting with 0 come before it, and it is a point in a semicolon file or a comma otherwise. In every other case it is the decimal. With both a point and a comma, the last one is the decimal. Check the figures below. The file is read in your browser.</p>
<div class="st-in"><label>Choose a CSV file <input type="file" id="stFile" accept=".csv,text/csv,text/plain"></label><label>Or paste the rows<textarea id="stText" rows="6" spellcheck="false" placeholder="name;unit;quantity;minimum">${esc(view.text)}</textarea></label>
<p class="row"><button type="button" class="${view.preview?.rows.length ? 'secondary' : ''}" id="stCheck">Check the list</button>${F.data.demo ? '<button type="button" class="quiet" id="stSample">Fill in a sample</button>' : ''}</p></div>
<div id="stOut">${previewHtml(F)}</div></div>`;
}

// ---- Material for orders, and what was used -------------------------------------------------------------------------
function materialView(F) {
  const { check } = F, says = coverText(check, n => words(n));
  const q = (n, r) => esc(amount(n, r.item.unit));
  // What is on order but not counted, so the answer beside it is what holds without it.
  const notCounted = r => [r.overdue > 0 && `${q(r.overdue, r)} overdue since ${esc(dayText(r.overdueSince))}`, r.undated > 0 && `${q(r.undated, r)} with no date`].filter(Boolean).join(', ');
  const answer = r => r.state === 'uncounted' ? '<span class="muted">Not known. Count it first</span>' : r.state === 'ok' ? `${mark('ok')}Enough`
    : r.state === 'covered' ? `${mark('ok')}Enough with what comes by ${esc(dayText(r.expected))}${r.dateUnknown ? ', if it is not needed sooner' : ''}`
      : r.state === 'late' ? `${mark('watch')}Runs short ${esc(dayText(r.shortAt))}, before the delivery` : `${mark('watch')}Short ${q(r.short, r)}${r.shortAt ? ` from ${esc(dayText(r.shortAt))}` : ', date not known'}`;
  const verdict = r => `<span class="st-flag">${answer(r)}</span>${notCounted(r) ? `<span class="small muted">Not counting ${notCounted(r)}</span>` : ''}`;
  const table = check.rows.length ? `<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Material</th><th scope="col" class="n">Orders need</th><th scope="col" class="n">In stock</th><th scope="col" class="n">On order</th><th scope="col">Will it last</th></tr></thead>
<tbody>${check.rows.map(r => `<tr><td>${itemLink(r.item)}<span class="small muted">${r.orders.map(o => `${esc(o.name)}: ${esc(amount(o.qty, r.item.unit))}`).join('<br>')}</span></td><td class="n">${esc(amount(r.need, r.item.unit))}</td><td class="n">${qtyOrNot(r.onHand, r.item.unit)}${r.held ? `<span class="small muted">${esc(amount(r.held, r.item.unit))} on hold</span>` : ''}</td>
<td class="n">${r.onOrder ? esc(amount(r.onOrder, r.item.unit)) : '<span class="muted">Nothing</span>'}</td><td>${verdict(r)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><b>Nothing to check yet.</b> Give each part its material on <a href="#/flow">Flow</a>, and add the material to the stock list.</div>';
  const u = usedByOrder({ moves: F.moves, items: F.items, parts: F.parts, orders: F.orders });
  return frame(F, 'material', `<section aria-labelledby="stMat"><h2 id="stMat">The coming weeks</h2>${table}
<p class="small muted">What each order still has to make, times the material in one piece. The date is when the plan on Jobs reaches the piece that has nothing left to take. Material used but not yet recorded is still counted as in stock.</p>
${check.unchecked.length ? `<p class="small">Not known for these orders, because no part says what they are made of: ${check.unchecked.map(o => esc(o.name)).join(', ')}.</p>` : ''}
${check.missing.length ? `<p class="small">These parts use material that is not in the stock list: ${check.missing.map(esc).join(', ')}.</p>` : ''}</section>
<section aria-labelledby="stWaste"><h2 id="stWaste">Used and wasted by order</h2>${u.rows.length ? `<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Order and material</th><th scope="col" class="n">Recorded used</th><th scope="col" class="n">Parts made should take</th><th scope="col" class="n">Wasted</th><th scope="col" class="n">Cost of the waste</th></tr></thead>
<tbody>${u.rows.map(r => `<tr><td><b>${esc(r.name || 'No order named')}</b><span class="small muted">${itemLink(r.item)}</span></td><td class="n">${esc(amount(r.used, r.item.unit))}</td><td class="n">${r.expected == null ? '<span class="muted">Not known</span>' : esc(amount(r.expected, r.item.unit))}</td>
<td class="n">${r.waste ? esc(amount(r.waste, r.item.unit)) : '<span class="muted">None</span>'}</td><td class="n">${r.wasteEur == null ? '<span class="muted">No price</span>' : r.waste ? esc(money(r.wasteEur)) : '<span class="muted">None</span>'}</td></tr>`).join('')}</tbody></table></div>
<p class="small muted">Waste recorded comes to about ${esc(money(u.wasteEur))}, at each item's price.${u.unpriced ? ' Waste of items with no price is left out.' : ''}</p>` : '<div class="empty"><b>Nothing recorded as used or wasted yet.</b></div>'}
${F.items.length ? `<form id="stUsed" class="st-inline" novalidate><label>Material<select name="item">${F.items.map(i => `<option value="${esc(i.id)}">${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select></label><label>How much${num('qty')}</label>
<label>What happened<select name="why"><option value="used">Used</option><option value="waste">Wasted</option></select></label><label>For the order<select name="order">${orderOpts(F.orders)}</select></label><button type="submit">Record it</button></form>` : ''}</section>`, { lead: says });
}

// ---- Buying ---------------------------------------------------------------------------------------------------------
const jobOf = p => p.job && (state.data.settings.jobs || []).find(j => j.id === p.job);
const jobPick = p => `<label>Bought for<select name="job"><option value="">No job in particular</option>${(state.data.settings.jobs || []).filter(j => !j.sent || j.id === p.job).map(j => `<option value="${esc(j.id)}"${j.id === p.job ? ' selected' : ''}>${esc(j.name)}</option>`).join('')}</select></label>`;
// Who sees costs is told what was billed beside what came.
function billText(F, p) {
  if (!seesCosts(F.data) || !['ordered', 'received', 'cancelled'].includes(p.state)) return '';
  const a = against(p, recordsOf(F.data, 'invoice')), add = `<a href="#/profit/invoices/${encodeURIComponent(`new.order.${p.id}`)}">Add ${a.list.length ? 'another' : 'its'} invoice</a>`;
  return `<p class="small">${a.list.length ? `${esc(money(a.billed))} billed${a.came == null ? '' : `, ${esc(money(a.came))} come`}. ${a.diff && Math.abs(a.diff) >= 0.02 ? `${a.accepted ? '' : `${mark('watch')} `}${esc(diffText(a))} <a href="#/profit/invoices">${a.accepted ? 'Accepted' : 'See the difference'}</a>. ` : ''}` : ''}${add}</p>`;
}
const costText = p => p.cost == null ? 'No price' : `About ${money(p.qty * p.cost + (p.delivery || 0))}${p.delivery ? ` with ${money(p.delivery)} delivery` : ''}, at ${money(p.cost)} each (${BASIS[p.costBasis] || 'typed in'})`;
const people = p => p.approvedBy ? `Approved by ${esc(p.approvedBy)}, ${esc(dayText(p.approvedAt || p.at))}${p.askedBy && p.askedBy === p.approvedBy ? ', the same person who asked for it' : ''}.` : '';
// Each version before this one, and why it was changed.
const earlier = p => p.versions?.length ? `<details><summary>Version ${p.version}: see what changed</summary><ol class="small st-vers">${p.versions.map(v => `<li>${esc(amount(v.qty, p.unit))} from ${esc(v.supplier)}${v.cost == null ? '' : ` at ${esc(money(v.cost))} each`}${v.delivery ? `, ${esc(money(v.delivery))} delivery` : ''}${v.by ? `, approved by ${esc(v.by)}` : ''}. Changed because: ${esc(v.why)}</li>`).join('')}</ol></details>` : '';
// An order that had a yes: changing what it says needs a new yes, which an owner's or a manager's change is.
const changeForm = (F, p) => { const boss = mayApprove(F.data); if (!boss && p.state !== 'ordered' || !mayWork(F.data)) return '';
  return `<details><summary>${boss ? 'Change the order' : 'Change the day'}</summary><form class="st-inline" data-change="${esc(p.id)}" novalidate>${boss ? `<label>How much, ${esc(p.unit)}${num('qty', p.qty)}</label><label>Supplier<input name="supplier" maxlength="60" value="${esc(p.supplier)}"></label><label>Price for one, €${num('cost', p.cost)}</label><label>Delivery cost, €${num('delivery', p.delivery)}</label>` : ''}${p.state === 'ordered' ? `<label>Expected on<input type="date" name="expected" value="${esc(p.expected || '')}"></label>` : ''}${boss ? jobPick(p) : ''}${boss ? '<label class="st-wide">Why it is changed<input name="changed" maxlength="200" autocomplete="off"></label>' : ''}<button type="submit" class="secondary">Save the change</button></form>${boss ? '<p class="small muted">A new amount, supplier or price is a new version, approved by you. Tell the supplier yourself.</p>' : ''}</details>`; };
function requestRow(F, p, solid) {
  const today = F.today, rest = stillToCome(p), works = mayWork(F.data);
  const item = F.items.find(i => i.id === p.item), due = item?.leadDays != null ? dateOf(F.now + item.leadDays * 86400, state.site.timezone) : '', st = standing(F.suppliers, p.supplier, today);
  const offers = recordsOf(F.data, 'offer').filter(o => o.item === p.item).length, sup = p.supplier ? `<a href="#/stock/suppliers/${encodeURIComponent(p.supplier.trim())}">${esc(p.supplier)}</a>` : 'No supplier named';
  const head = `<p><b>${esc(amount(p.qty, p.unit))} of ${item ? itemLink(item) : esc(p.name)}</b></p><p class="small muted">${sup}. ${esc(costText(p))}.</p>${p.chose ? `<p class="small">Chosen from ${p.chose.of} ${p.chose.of === 1 ? 'quote' : 'quotes'}${p.chose.why ? `: ${esc(p.chose.why)}` : ', the cheapest that could be compared'}.</p>` : ''}${jobOf(p) ? `<p class="small">For <a href="#/job/${encodeURIComponent(p.job)}/costs">${esc(jobOf(p).name)}</a>.</p>` : ''}${billText(F, p)}${p.state !== 'ordered' && !st.ok ? `<p class="small"><span class="st-flag">${mark('watch')}${esc(st.no[0].toUpperCase() + st.no.slice(1))}, so this can’t be ${p.state === 'draft' ? 'approved' : 'ordered'} yet.</span></p>` : ''}`;
  const close = label => works ? `<button type="button" class="quiet" data-cancel="${esc(p.id)}">${label}</button>` : '';
  if (p.state === 'draft') return `<li id="po-${esc(p.id)}"><div>${head}${p.why ? `<p class="small">${esc(p.why)}</p>` : ''}${p.said ? `<p class="small"><b>Changes asked for:</b> ${esc(p.said)}</p>` : ''}
${works ? `<details><summary>Change the request</summary><form class="st-inline" data-edit="${esc(p.id)}" novalidate><label>How much, ${esc(p.unit)}${num('qty', p.qty)}</label><label>Supplier<input name="supplier" maxlength="60" value="${esc(p.supplier)}"></label><label>Price for one, €${num('cost', p.cost)}</label><label>Delivery cost, €${num('delivery', p.delivery)}</label>${jobPick(p)}<button type="submit" class="secondary">Save the change</button></form></details>` : ''}</div>
<div class="st-acts">${seesCosts(F.data) ? `<a class="btn secondary" href="#/stock/quotes/${encodeURIComponent(p.id)}">${offers ? `Compare ${offers} ${offers === 1 ? 'quote' : 'quotes'}` : 'Add quotes'}</a>` : ''}${mayApprove(F.data) ? `<button type="button" class="${solid ? '' : 'secondary'}" data-approve="${esc(p.id)}">Review the request</button>` : WAITS}${close('Cancel it')}</div></li>`;
  if (p.state === 'approved') return `<li id="po-${esc(p.id)}"><div>${head}<p class="small muted">${people(p)}</p>${earlier(p)}
<details><summary>The text of the order, to copy</summary><textarea class="st-text" readonly rows="7" aria-label="Text of the order">${esc(orderText(p, F.data.name))}</textarea><p><button type="button" class="secondary" data-copy>Copy the text</button></p></details>${changeForm(F, p)}
${works && st.ok ? `<form class="st-inline" data-ordered="${esc(p.id)}" novalidate><label>Expected on<input type="date" name="expected" value="${due}"></label><button type="submit" class="${solid ? '' : 'secondary'}">Mark it ordered</button></form>` : ''}</div>
<div class="st-acts">${close('Cancel it')}</div></li>`;
  const late = rest > 0 && p.expected && p.expected < today, say_ = [[p.received, 'in stock'], [p.waiting, 'waiting for a check'], [p.aside, 'set aside'], [p.less, 'failed and not coming again'], [rest, 'still to come']].filter(([n]) => n > 0).map(([n, w]) => `${esc(amount(n, p.unit))} ${w}`).join(', ');
  return `<li id="po-${esc(p.id)}"><div>${head}<p class="small">${late ? `<span class="st-flag">${mark('watch')}Late: expected ${esc(dayText(p.expected))}.</span>` : rest > 0 ? p.expected ? `Expected ${esc(dayText(p.expected))}. ` : 'No delivery date. ' : ''}${rest < p.qty ? `${say_}.` : ''}</p>${p.approvedBy ? `<p class="small muted">${people(p)}</p>` : ''}${earlier(p)}${changeForm(F, p)}
${rest > 0 && works ? `<form class="st-inline" data-came="${esc(p.id)}" novalidate><label>How much came, ${esc(p.unit)}${num('qty', rest)}</label><label>On<input type="date" name="on" value="${today}" max="${today}"></label><label>Batch<input name="batch" maxlength="80" autocomplete="off" placeholder="If it has one"></label><label>Delivery note<input name="doc" maxlength="80" autocomplete="off" placeholder="Its number"></label><button type="submit" class="${solid ? '' : 'secondary'}">Write down what came</button></form>` : ''}</div>
<div class="st-acts">${p.waiting || p.aside ? '<a class="btn secondary" href="#/stock/goods">Open Goods in</a>' : ''}${rest > 0 ? close(rest < p.qty ? 'No more is coming' : 'Cancel it') : ''}</div></li>`;
}
function spareRow(s, purchases) {
  const who = s.joints.map(j => `${j.robot}, ${j.joint.toLowerCase()} joint`).join('; ');
  const late = s.overdue > 0 && purchases.find(p => p.item === s.item.id && p.state === 'ordered' && p.expected === s.overdueSince);
  const what = { have: 'In stock', coming: 'On the way', overdue: s.overdueSince && `Overdue since ${dayText(s.overdueSince)}`, undated: 'Ordered, no date', approved: 'Approved, not ordered', waiting: 'Came, waits for a check', draft: 'Waiting for a yes', uncounted: 'Not counted', order: orderBy(s.orderInWeeks), nolead: 'Delivery time not known', unlisted: 'Not in the stock list' }[s.state];
  return `<tr><td>${s.item ? itemLink(s.item) : `<b>${esc(s.part)}</b>`}<span class="small muted">${esc(who)}</span></td><td>${esc(weeksText(s.weeksLeft))}</td><td>${s.leadDays == null ? '<span class="muted">Not known</span>' : `${s.leadDays} days${s.leadFrom === 'settings' ? '<span class="small muted">From Settings</span>' : ''}`}</td><td class="n">${qtyOrNot(s.onHand, s.item?.unit || 'pc')}</td>
<td><span class="st-flag">${s.state === 'have' || s.state === 'coming' ? mark('ok') : mark('watch')}${esc(what)}</span>${late && s.state !== 'overdue' ? `<span class="small muted">${esc(amount(s.overdue, s.item.unit))} overdue since ${esc(dayText(s.overdueSince))}</span>` : ''}${s.state === 'unlisted' ? `<button type="button" class="linkbtn" data-addpart="${esc(s.part)}">Add the part</button>` : s.state === 'order' ? `<button type="button" class="linkbtn" data-spare="${esc(s.part)}">${s.onOrder ? 'Draft a request for the rest' : 'Draft the request'}</button>` : ''}${late ? `<button type="button" class="linkbtn" data-chase="po-${esc(late.id)}">Chase it</button>` : ''}</td></tr>`;
}
function buyingView(F) {
  const by = s => F.purchases.filter(p => p.state === s), waiting = by('draft'), toOrder = by('approved'), coming = by('ordered'), closed = F.purchases.filter(p => ['received', 'rejected', 'cancelled'].includes(p.state));
  const today = dateOf(F.now, state.site.timezone), isLate = p => stillToCome(p) > 0 && !!p.expected && p.expected < today, todo = coming.filter(p => stillToCome(p) > 0);
  const n = (list, one, many) => list.length && `${words(list.length)} ${list.length === 1 ? one : many}`;
  const bits = [n(waiting, 'request waits for a yes', 'requests wait for a yes'), n(toOrder, 'is approved and to be ordered', 'are approved and to be ordered'), n(todo.filter(p => !isLate(p)), 'delivery is on the way', 'deliveries are on the way'), n(coming.filter(isLate), 'delivery is overdue', 'deliveries are overdue')].filter(Boolean).join(', ');
  const says = bits ? `${bits[0].toUpperCase()}${bits.slice(1)}.` : 'Nothing is being bought.';
  let solid = true;
  const group = (title, list) => list.length ? `<section><h2>${title}</h2><ul class="st-list">${list.map(p => { const row = requestRow(F, p, solid); if (/class=""/.test(row)) solid = false; return row; }).join('')}</ul></section>` : '';
  const open = [...waiting, ...toOrder, ...coming].length;
  return frame(F, 'buying', `<p class="small muted">Halberd drafts and keeps the record. Nothing is sent to a supplier: a person places each order.</p>
${group('Waiting for a yes', waiting)}${group('To order', toOrder)}${group('Ordered', coming)}
${F.suggested.length ? `<section><h2>Halberd suggests asking for</h2><ul class="st-list">${F.suggested.map((s, k) => `<li><div><p><b>${esc(amount(s.qty, s.item.unit))} of ${itemLink(s.item)}</b></p><p class="small muted">${esc(s.why)}</p></div><div class="st-acts"><button type="button" class="${!solid || k ? 'secondary' : ''}" data-draft="${esc(s.item.id)}">Draft the request</button></div></li>`).join('')}</ul></section>` : ''}
${!open && !F.suggested.length ? '<div class="empty"><b>Nothing to buy now.</b> A request can be drafted from any item on the Stock list.</div>' : ''}
<section aria-labelledby="stSpare"><h2 id="stSpare">Robot parts in time</h2>${F.spares.length ? `<div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Part</th><th scope="col">Wear limit in</th><th scope="col">Delivery takes</th><th scope="col" class="n">In stock</th><th scope="col">What to do</th></tr></thead><tbody>${F.spares.map(s => spareRow(s, F.purchases)).join('')}</tbody></table></div>
<p class="small muted">From the wear forecast of each joint's current. The delivery time is the one typed on the item, or else the one in Settings that the robot report uses, with a week to spare.</p>` : '<div class="empty"><b>No joint is wearing towards its limit.</b> A part to order shows here when the wear forecast finds one.</div>'}</section>
${closed.length ? `<details class="st-more"><summary>Finished requests (${closed.length})</summary><div class="tablewrap"><table class="ftable stack-sm st-table"><thead><tr><th scope="col">Request</th><th scope="col">How it ended</th><th scope="col">Supplier</th></tr></thead><tbody>${closed.map(p => `<tr><td>${esc(amount(p.qty, p.unit))} of ${esc(p.name)}</td><td>${p.state === 'received' ? `${p.received < p.qty ? `${esc(amount(p.received, p.unit))} received` : 'Received'} ${p.receivedOn ? esc(dayText(p.receivedOn)) : ''}${p.expected ? `, expected ${esc(dayText(p.expected))}` : ''}` : p.state === 'rejected' ? `Rejected${p.said ? `: ${esc(p.said)}` : ''}` : `Cancelled${p.received ? ` after ${esc(amount(p.received, p.unit))} came` : ''}`}${billText(F, p)}</td><td>${esc(p.supplier)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}`, { lead: says });
}

// ---- Drawing and saving ---------------------------------------------------------------------------------------------
let ctx = null, buying = null;
const SPLIT = ['goods', 'suppliers', 'quotes'];   // drawn by buying-page.js
export async function modulePage(arg, sub) {
  const here = location.hash; [buying] = await Promise.all([SPLIT.includes(arg) ? import('./buying-page.js') : null, loadRecords(state.data, [...KINDS, 'offer']), loadPlan(state.data)]); if (location.hash !== here) return;   // gone to another page meanwhile
  ctx = { arg: arg || '', sub };
  draw();
}
// focus: what to put the keyboard on after a press; keep: true holds the page where it is.
export function draw(focus = null, keep = false) {
  const F = figures(), { arg, sub } = ctx, item = arg === 'item' && F.items.find(i => i.id === decodeURIComponent(sub || ''));
  const y = scrollY;
  const split = SPLIT.includes(arg) && buying, html = item ? itemView(F, item) : split ? split.view(F, arg, sub) : arg === 'new' ? newView(F) : arg === 'count' ? countView(F) : arg === 'read' ? readView(F) : arg === 'material' ? materialView(F) : arg === 'buying' ? buyingView(F) : listView(F);
  page(html, 'stock');
  if (keep) scrollTo(0, y);
  // On a phone the tabs run off the side: the one in use is brought into view.
  const tab = document.querySelector('#page .subnav a[aria-current]'); if (tab) { const nav = tab.parentElement; nav.scrollLeft = Math.max(0, tab.offsetLeft - nav.offsetLeft + tab.offsetWidth - nav.clientWidth); }
  // A viewer reads an item's details, and changes none.
  if (item && !mayWork(F.data)) document.querySelectorAll('#stItem :is(input, select, textarea)').forEach(x => { x.disabled = true; });
  bind(F, item); if (split) split.bind(F, sub);
  const to = focus && document.querySelector(focus);
  if (to) { to.focus({ preventScroll: keep }); }
}
export const goTo = hash => { if (location.hash === hash) draw(); else location.hash = hash; };
export const all = (sel, fn) => document.querySelectorAll(`#page ${sel}`).forEach(fn);
export const byId = id => document.getElementById(id);
// A form's submit, one save at a time, with what went wrong said rather than lost.
export const onForm = (form, fn) => { if (form) form.onsubmit = e => { e.preventDefault(); busy(form.querySelector('[type="submit"]'), () => fn(form.elements, form)); }; };
export const savePurchase = (p, note) => saveRecord(state.data, 'purchase', p, { note, subject: 'site', by: myName() });
async function draftRequest(F, item, qty, why) {
  const p = await savePurchase({ id: newId(), item: item.id, name: item.name, unit: item.unit, qty, supplier: item.supplier || '', cost: item.cost ?? null, costBasis: item.costBasis || null, why, state: 'draft', received: 0 }, `Drafted a purchase request: ${amount(qty, item.unit)} of ${item.name}`);
  say('Request drafted. It waits for a yes.');
  if (ctx.arg === 'buying') draw(`#po-${p.id} [data-approve]`); else goTo('#/stock/buying');
}
async function approve(F, p) {
  const r = F.check.rows.find(x => x.item.id === p.item), needs = r?.orders.map(o => o.name).join(', ');
  const carry = async ({ answer, why }) => {
    const next = answer === 'yes' ? { state: 'approved', approvedBy: myName(), approvedAt: Math.floor(Date.now() / 1000), said: '' } : { state: answer === 'no' ? 'rejected' : 'draft', said: why || '' };
    await savePurchase({ ...p, ...next }, `${answer === 'yes' ? 'Approved' : answer === 'no' ? 'Rejected' : 'Asked for changes to'} a purchase request for ${p.name}`);
    return answer === 'changes' ? '' : `purchase:${p.id}`;
  };
  const answer = await askApproval({ carry, ref: `purchase:${p.id}`, kind: 'purchase', title: `Order ${amount(p.qty, p.unit)} of ${p.name}${p.supplier ? ` from ${p.supplier}` : ''}`,
    why: `${p.why || 'Asked for by a person.'} ${costText(p)}. Halberd sends nothing: a person places the order.`, affects: needs ? `Orders: ${needs}` : 'No open order uses it', eur: p.cost == null ? null : round(p.qty * p.cost + (p.delivery || 0)), basis: p.cost == null ? 'No price' : BASIS[p.costBasis] || 'typed in',
    effect: 'A yes marks the request approved. A person then places the order.', evidence: [...(p.chose ? [{ text: `The quotes it was chosen from${p.chose.why ? `: ${p.chose.why}` : ''}`, href: `#/stock/quotes/${p.id}` }] : []), { text: 'The stock and every move behind it', href: `#/stock/item/${p.item}` }, { text: 'What the open orders need', href: '#/stock/material' }], subject: `purchase:${p.id}` });
  if (!answer) return draw(`[data-approve="${p.id}"]`, true);
  say(answer.answer === 'yes' ? 'Approved. Now place the order and mark it ordered.' : 'Saved.');
  if (ctx.arg === 'buying') draw(`#po-${p.id} summary`, true); else goTo('#/stock/buying');
}
async function saveItem(F, was, f) {
  const name = f.name.value.trim(); if (!name) { f.name.focus(); throw new Error('Give the item a name.'); }
  if (F.items.some(i => i.id !== was?.id && i.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already in the list.`);
  const cost = typed(f.cost, 'Price'), lead = typed(f.leadDays, 'Delivery time'), qty = f.qty ? typed(f.qty, 'In stock now') : null;
  const out = await saveRecord(F.data, 'item', { ...(was || { id: newId() }), name, unit: f.unit.value.trim() || 'pc', use: f.use.value, min: typed(f.min, 'Minimum'), place: f.place.value.trim(), supplier: f.supplier.value.trim(),
    cost, costBasis: cost == null ? null : f.costBasis.value, leadDays: lead == null ? null : Math.round(lead) }, { note: `${was ? 'Changed' : 'Added'} the stock item ${name}`, subject: 'site', by: myName() });
  if (qty != null) await move(out.id, qty, 'count');
  say(was ? 'Saved.' : `Added ${name}.`);
  if (was) draw('#stItem [type="submit"]', true); else { view.newName = ''; view.newUse = 'material'; goTo(`#/stock/item/${out.id}`); }
}
async function keepList(F) {
  // The list as it is now, so pressing again after a failure part way doesn't add an item twice.
  const items = [...recordsOf(F.data, 'item')], plan = planImport(view.preview.rows, items);
  for (const { item, qty } of plan.items) {
    const was = items.find(i => i.id === item.id);
    const out = item === was ? item : await saveRecord(F.data, 'item', item, { by: myName() });
    if (qty != null) await move(out.id, qty, 'count');
  }
  await logActivity(F.data, `Read in a stock list: ${plan.added} new, ${plan.updated} changed, ${plan.counts} counted`, 'site');
  view.preview = null; view.text = '';
  say(`Kept ${plan.items.length} ${plan.items.length === 1 ? 'item' : 'items'}.`); goTo('#/stock');
}
export const press = (sel, fn) => all(sel, b => b.onclick = () => busy(b, () => fn(b)));
function bind(F, item) {
  const find = id => F.purchases.find(p => p.id === id);
  press('#stOlder', () => { view.moves.n += LATEST; draw(view.moves.n < (F.levels.get(item.id)?.moves.length || 0) ? '#stOlder' : '#stMoves', true); });
  press('[data-draft]', b => { const s = F.suggested.find(x => x.item.id === b.dataset.draft); return draftRequest(F, s.item, s.qty, s.why); });
  onForm(byId('stAsk'), async f => { const q = typed(f.qty, 'How much'); if (!q) throw new Error('Type how much to ask for.'); await draftRequest(F, item, q, ''); });
  press('[data-unpromise]', async b => { const p = F.promises.find(x => x.id === b.dataset.unpromise); await endPromise(F.data, p, `${amount(p.qty, p.unit)} of ${item.name} promised to ${F.orders.find(o => o.id === p.job)?.name || 'an order'}`); say('Taken back. It is free again.'); draw('#stPromise [name="qty"], h1', true); });
  onForm(byId('stPromise'), async f => { const q = typed(f.qty, 'How much'); if (!q) throw new Error('How much needs to be above 0.'); const o = f.order.selectedOptions[0];
    await promise(F.data, { item, job: o.value, qty: q }, o.textContent); say(`Promised ${amount(q, item.unit)} to ${o.textContent}.`); draw('[data-unpromise]', true); });
  press('[data-spare]', b => { const s = F.spares.find(x => x.part === b.dataset.spare);
    return draftRequest(F, s.item, Math.max(1, s.joints.length - (s.onHand || 0) - s.onOrder), `${s.joints.map(j => `${j.robot}, ${j.joint.toLowerCase()} joint`).join('; ')}: ${weeksText(s.weeksLeft)} to the wear limit. Delivery takes ${s.leadDays} days${s.leadFrom === 'settings' ? ', as set in Settings' : ''}.`); });
  // Chasing it is a person's call to the supplier: this goes to the request, where what came is marked.
  all('[data-chase]', b => b.onclick = () => { const row = byId(b.dataset.chase); row?.scrollIntoView({ block: 'center' }); (row?.querySelector('[data-came] input') || row?.querySelector('a, button'))?.focus({ preventScroll: true }); });
  all('[data-addpart]', b => b.onclick = () => { view.newName = b.dataset.addpart; view.newUse = 'spare'; goTo('#/stock/new'); });
  press('[data-approve]', b => approve(F, find(b.dataset.approve)));
  press('[data-cancel]', async b => { const p = find(b.dataset.cancel); await savePurchase({ ...p, state: 'cancelled' }, `Closed a purchase request for ${p.name}`); say('Closed. It is under Finished requests.'); draw('.subnav a[aria-current]', true); });
  all('[data-copy]', b => b.onclick = async () => { const t = b.closest('details').querySelector('textarea'); try { await navigator.clipboard.writeText(t.value); say('Copied.'); } catch { t.select(); say('Select and copy the text above.'); } });
  all('[data-edit]', form => onForm(form, async f => { const p = find(form.dataset.edit), qty = typed(f.qty, 'How much'); if (!qty) throw new Error('How much needs to be above 0.');
    const cost = priceOr(f.cost, p.cost, 'Price'); await savePurchase({ ...p, qty, supplier: f.supplier.value.trim(), cost, delivery: typed(f.delivery, 'Delivery cost') ?? (p.delivery === undefined ? undefined : null), costBasis: cost === p.cost ? p.costBasis : 'list', job: f.job.value || null, said: '' }, `Changed a purchase request for ${p.name}`); say('Saved.'); draw(`#po-${p.id} [data-approve]`, true); }));
  all('[data-ordered]', form => onForm(form, async f => { const p = find(form.dataset.ordered); await savePurchase({ ...p, state: 'ordered', expected: f.expected.value || null }, `Marked ${p.name} as ordered`); say('Marked as ordered.'); draw(`#po-${p.id} input`, true); }));
  all('[data-came]', form => { const id = newId(); onForm(form, async f => { const p = find(form.dataset.came), qty = typed(f.qty, 'How much came'); if (!qty) throw new Error('Type how much came, above 0.');
    await goods(F.data, { do: 'arrive', id, purchase: p.id, qty, on: f.on.value, batch: f.batch.value, doc: f.doc.value }, `${amount(qty, p.unit)} of ${p.name} came`); say('Written down. It is stock once someone has checked it.'); goTo('#/stock/goods'); }); });
  all('[data-change]', form => onForm(form, async f => { const p = find(form.dataset.change), more = { ...(f.expected && { expected: f.expected.value || null }), ...(f.job && { job: f.job.value || null }) };
    if (f.qty) { const cost = priceOr(f.cost, p.cost, 'Price'), delivery = typed(f.delivery, 'Delivery cost'); Object.assign(more, { qty: typed(f.qty, 'How much'), supplier: f.supplier.value.trim(), cost, costBasis: cost === p.cost ? p.costBasis : 'list', ...((delivery ?? null) !== (p.delivery ?? null) && { delivery }), changed: f.changed.value }); }
    await savePurchase({ ...p, ...more }, `Changed the order for ${p.name}`); say('Saved.'); draw(`#po-${p.id} summary`, true); }));
  wireHolds((focus, toast) => { draw(focus, true); say(toast); });
  onForm(byId('stItem'), f => saveItem(F, item || null, f));
  onForm(byId('stCount'), async f => { const q = typed(f.qty, 'The count'); if (q == null) throw new Error('Type what you counted.'); await move(item.id, q, 'count', null, `Counted ${item.name}: ${amount(q, item.unit)}`); say('Count saved.'); draw('#stCount input', true); });
  onForm(byId('stUsed'), async (f, form) => { const q = typed(f.qty, 'How much'), id = item ? item.id : f.item.value, kept = F.items.find(i => i.id === id); if (!q) throw new Error('How much needs to be above 0.');
    await move(id, q, f.why.value, f.order.value || null, `Recorded ${amount(q, kept.unit)} of ${kept.name} ${f.why.value === 'used' ? 'used' : 'wasted'}`, f.batch?.value || ''); say(`Recorded ${amount(q, kept.unit)} ${f.why.value === 'used' ? 'used' : 'wasted'}.`); draw(`#${form.id} [name="qty"]`, true); });
  onForm(byId('stCounts'), async (f, form) => {
    const got = [...form.querySelectorAll('input')].map(i => [i.name, typed(i, i.getAttribute('aria-label'))]).filter(([, q]) => q != null);
    if (!got.length) throw new Error('Type at least one count.');
    for (const [id, q] of got) await move(id, q, 'count');
    await logActivity(F.data, `Counted ${got.length} stock ${got.length === 1 ? 'item' : 'items'}`, 'site');
    say(`${got.length} ${got.length === 1 ? 'count' : 'counts'} saved.`); goTo('#/stock');
  });
  const rm = byId('stRemove');
  if (rm) rm.onclick = () => busy(rm, async () => { await removeRecord(F.data, 'item', item.id, { note: `Removed the stock item ${item.name}`, subject: 'site' }); say('Removed.'); goTo('#/stock'); });
  const place = byId('stPlace');
  if (place) place.onchange = () => { view.place = place.value; draw('#stPlace', true); };
  const check = byId('stCheck');
  if (check) {
    const read = text => { view.text = text; view.preview = readStockCsv(text); draw('#stPrev, #stCheck', false); };
    check.onclick = () => read(byId('stText').value);
    const sample = byId('stSample'); if (sample) sample.onclick = () => read(SAMPLE);
    byId('stFile').onchange = async e => { const file = e.target.files?.[0]; if (!file) return;
      if (file.size > MAX_BYTES) { view.preview = { rows: [], errors: ['The file is larger than 1 MB. Save only the stock columns and try again.'] }; return draw('#stCheck'); }
      read(await file.text()); };
    const keepBtn = byId('stKeep'); if (keepBtn) keepBtn.onclick = () => busy(keepBtn, () => keepList(F));
    const drop = byId('stDrop'); if (drop) drop.onclick = () => { view.preview = null; view.text = ''; draw('#stCheck'); };
  }
}
