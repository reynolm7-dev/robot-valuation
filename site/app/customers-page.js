// Customers (#/customers): who the factory makes things for, what they have open, and whether promises to them are kept.
//   #/customers  #/customers/new  #/customers/bring  #/customers/<id>  and then /quotes /orders /contacts /history
// An order is a customer's when it holds one of the names kept for them (engine/customers.js). Whether one will be late is the order
// book's word. Prices are only on the Quotes tab, which the database opens to owners and managers alone.
import { page, pageHead, state, say, ask, words, num, dayOf } from './app.js';
import { loadCustomers, saveOne, removeOne, history, dayIs } from './customers.js';
import { newId } from './records.js';
import { start as quoteStart } from './quotes.js';
import { errLine, onSubmit } from './holds-ui.js';
import { mayWork, mayApprove } from './limit.js';
import { FEW, OPEN } from './engine/customers.js';
import { customerLink } from './engine/orderplan.js';
import { STATES, sums } from './engine/quote.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many, enc = encodeURIComponent, link = (id, tab = '') => `#/customers/${enc(id)}${tab && `/${tab}`}`;
const sim = () => state.data.demo ? '<span class="prov simulated">Simulated</span>' : '', day = d => d ? dayOf(Date.parse(`${d}T12:00:00Z`) / 1000) : 'No date';
const list = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
const share = t => t.share == null ? 'Too few orders to say' : `${Math.round(t.share * 100)}%, ${num(t.good)} of ${num(t.judged.length)}`;
const WHY = { role: 'Quotes show prices, so only an owner or a manager of this site can see them.', unread: 'Quotes could not be read just now. Reload to try again.' };
const TABS = [['', 'Overview'], ['quotes', 'Quotes'], ['orders', 'Orders'], ['contacts', 'Contacts'], ['history', 'History']];
let D = null, q = '';

export async function modulePage(arg, sub) {
  const here = location.hash;
  try { D = await loadCustomers(state.data); } catch { if (location.hash === here) page(`${pageHead({ title: 'Customers', status: sim() })}<p>Customers could not be read just now. Reload to try again.</p>`, 'customers'); return; }
  if (location.hash !== here) return;
  if (arg === 'new') return formPage();
  if (arg === 'bring') return bringPage();
  if (!arg) return listPage();
  const c = D.byId.get(arg);
  if (!c) return page(`${pageHead({ back: ['#/customers', 'All customers'], title: 'Customer not found' })}<p>That customer isn't on this site.</p>`, 'customers');
  return recordPage(c, TABS.some(([k]) => k === sub) ? sub : '');
}
const again = (arg, sub) => modulePage(arg, sub);

// ---- The list -------------------------------------------------------------------------------------------------------
function listPage() {
  const rows = D.list.map(c => ({ c, at: D.stand(c) })), late = rows.filter(r => r.at.late.length).length, n = rows.length, loose = D.loose.length, work = mayWork();
  const lead = !n ? 'No customers yet.' : `${words(n, true)} ${s(n, 'customer')}. ${late ? `${words(late, true)} ${s(late, 'has', 'have')} an order that will be late.` : 'None has an order that will be late.'}`;
  const bring = loose ? `<p>${n ? `${words(loose, true)} ${s(loose, 'name')} on your orders and quotes ${s(loose, 'is', 'are')} not a customer yet.` : 'The names on your existing orders can be brought in.'} ${work ? `<a${n ? '' : ' class="btn secondary"'} href="#/customers/bring">See the ${s(loose, 'name')}</a>` : ''}</p>` : '';
  page(`${pageHead({ title: 'Customers', lead, status: sim() })}<div class="od-body cu">
${work ? '<p><a class="btn" href="#/customers/new">Add a customer</a></p>' : ''}${bring}
${n ? `<label class="cu-find">Find a customer <input id="cuQ" type="search" autocomplete="off" value="${esc(q)}"></label>
<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Customer</th><th scope="col" class="n">Open quotes</th><th scope="col" class="n">Open orders</th><th scope="col">Next date due</th><th scope="col">Sent on time, 12 months</th></tr></thead><tbody id="cuRows"></tbody></table></div>
<p id="cuNone" class="muted" hidden>No customer has that in a name.</p>
<p class="small muted">${D.why ? `${WHY[D.why]} ` : ''}Sent on time needs ${words(FEW)} sent orders that had a date. Until then it says there are too few.</p>` : ''}</div>`, 'customers');
  const draw = () => {
    const find = q.trim().toLowerCase(), shown = rows.filter(r => !find || r.c.allNames.some(x => x.toLowerCase().includes(find)));
    document.getElementById('cuRows').innerHTML = shown.map(({ c, at }) => `<tr><td data-label="Customer"><a class="reclink" href="${link(c.id)}"><b>${esc(c.name)}</b></a></td><td data-label="Open quotes" class="n">${at.open ? num(at.open.length) : D.why === 'role' ? 'Not shown' : 'Not known'}</td><td data-label="Open orders" class="n">${num(at.orders.length)}</td>
<td data-label="Next date due">${at.orders.length ? esc(day(at.next)) : 'None open'}${at.late.length ? `<span class="small od-sub">${mark('watch')} ${words(at.late.length, true)} will be late</span>` : ''}</td><td data-label="Sent on time">${at.time.judged.length ? `<a href="${link(c.id, 'orders')}">${share(at.time)}</a>` : share(at.time)}</td></tr>`).join('');
    document.getElementById('cuNone').hidden = !!shown.length;
  };
  if (n) { draw(); document.getElementById('cuQ').oninput = e => { q = e.target.value; draw(); }; }
}

// ---- Adding one, and bringing in the names there are ------------------------------------------------------------------
function formPage() {
  if (!mayWork()) return listPage();
  page(`${pageHead({ back: ['#/customers', 'All customers'], title: 'Add a customer', status: sim() })}<form id="cuNew" class="cu"><div class="formgrid"><label>Name <input name="name" required maxlength="60" autocomplete="off"></label><label>Terms, if you have any <input name="terms" maxlength="200" autocomplete="off" placeholder="For example: paid 30 days after delivery"></label></div>
<p class="small muted">An order or a quote is theirs when it has this name on it.</p>${errLine}<p><button type="submit">Add the customer</button></p></form>`, 'customers');
  onSubmit(document.getElementById('cuNew'), async f => { const name = f.get('name').trim(), id = newId(); await saveOne(state.data, 'customer', { id, name, names: [name], terms: f.get('terms').trim(), joined: [] }, `Added the customer ${name}`); location.hash = link(id); say(`Added ${name}.`); });
}
// Each name on the orders and quotes that is no customer's. Those that look alike are a question, and no answer is filled in.
function bringPage() {
  const groups = D.loose, work = mayWork();
  if (!groups.length || !work) return page(`${pageHead({ back: ['#/customers', 'All customers'], title: 'Names on your orders', status: sim() })}<p>${groups.length ? 'An owner, a manager or a technician adds customers.' : 'Every name on your orders and quotes belongs to a customer.'}</p>`, 'customers');
  const from = g => [g.orders && `${words(g.orders)} ${s(g.orders, 'order')}`, g.quotes && `${words(g.quotes)} ${s(g.quotes, 'quote')}`].filter(Boolean).join(' and ');
  const row = (g, i) => { const like = g.like && D.byId.get(g.like), ask2 = like || g.names.length > 1;
    return `<fieldset class="cu-name"><legend>${list(g.names.map(esc))}</legend><p class="small muted">On ${from(g)}.</p>${ask2 ? `<label>${like ? `Is this ${esc(like.name)}?` : 'Are these the same customer?'} <select name="g${i}" required><option value="">Choose</option>${like ? `<option value="like">Yes, it is ${esc(like.name)}</option><option value="apart">No, ${g.names.length > 1 ? 'they are other customers' : 'it is another customer'}</option>` : `<option value="one">Yes, one customer</option><option value="apart">No, ${words(g.names.length)} customers</option>`}<option value="skip">Leave for now</option></select></label>`
      : `<label><select name="g${i}" aria-label="What to do with ${esc(g.names[0])}"><option value="one">Add as a customer</option><option value="skip">Leave for now</option></select></label>`}</fieldset>`; };
  page(`${pageHead({ back: ['#/customers', 'All customers'], title: 'Names on your orders', lead: `${words(groups.length, true)} ${s(groups.length, 'name')} to look at. Nothing is added until you save.`, status: sim() })}<form id="cuBring" class="cu">${groups.map(row).join('')}${errLine}<p><button type="submit">Save these</button></p></form>`, 'customers');
  onSubmit(document.getElementById('cuBring'), async f => {
    let n = 0; const add = names => saveOne(state.data, 'customer', { id: newId(), name: names[0], names, terms: '', joined: [] }, `Added the customer ${names[0]}`);
    try { for (const [i, g] of groups.entries()) { const a = f.get(`g${i}`);
      if (a === 'one') { await add(g.names); n++; } else if (a === 'apart') for (const x of g.names) { await add([x]); n++; }
      else if (a === 'like') { const r = D.all.find(x => x.id === g.like); await saveOne(state.data, 'customer', { ...r, names: [...r.names, ...g.names] }, `Added the name ${g.names[0]} to ${r.name}`); n++; } }
    } catch (e) { if (n) { say(`${words(n, true)} saved before this: ${e.message}`, true); return again('bring'); } throw e; }
    location.hash = '#/customers'; say(n ? `${words(n, true)} ${s(n, 'name')} saved.` : 'Nothing was added.');
  });
}

// ---- One customer -----------------------------------------------------------------------------------------------------
async function recordPage(c, tab) {
  const at = D.stand(c), here = location.hash, moved = !location.hash.includes(enc(c.id));
  const lead = at.late.length ? `${list(at.late.map(x => esc(x.job.name)))} will be late.` : at.orders.length ? 'Nothing of theirs will be late.' : 'Nothing is open for them.';
  const body = await ({ '': overview, quotes: quotesTab, orders: ordersTab, contacts: contactsTab, history: historyTab }[tab])(c, at);
  if (location.hash !== here) return;
  const start = mayApprove() && mayWork() && !tab ? '<button type="button" id="cuQuote">Start a quote</button>' : '';
  page(`${pageHead({ back: ['#/customers', 'All customers'], title: c.name, lead, status: sim(), actions: start })}
<nav class="subnav" aria-label="This customer">${TABS.map(([k, l]) => `<a href="${link(c.id, k)}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>${moved ? '<p class="small muted">The customer at that address was joined to this one.</p>' : ''}<div class="od-body cu">${body}</div>`, 'customers');
  const b = document.getElementById('cuQuote'); if (b) b.onclick = () => { Object.assign(quoteStart, { customer: c.name, terms: c.terms }); location.hash = '#/orders/quotes/new'; };
  wire(c, tab);
}
function overview(c, at) {
  const others = D.list.filter(x => x.id !== c.id), joined = (c.joined || []).map(id => D.all.find(x => x.id === id)).filter(Boolean), work = mayWork();
  return `<h2>Where things stand</h2><dl class="hkv od-facts"><dt>Open orders</dt><dd><a href="${link(c.id, 'orders')}">${num(at.orders.length)}</a></dd><dt>Next date due</dt><dd>${at.orders.length ? esc(day(at.next)) : 'None open'}</dd><dt>Open quotes</dt><dd>${at.open ? `<a href="${link(c.id, 'quotes')}">${num(at.open.length)}</a>` : D.why === 'role' ? 'For owners and managers' : 'Not known'}</dd>
<dt>Sent on time in the last 12 months</dt><dd>${at.time.judged.length ? `<a href="${link(c.id, 'orders')}">${share(at.time)}</a>` : share(at.time)}</dd></dl>
<h2>Who they are</h2><p><span class="muted">Terms:</span> ${esc(c.terms || 'none written down')}</p><p><span class="muted">Names on their orders and quotes:</span> ${c.allNames.map(esc).join(', ')}</p>
${joined.length ? `<p>Joined to it: ${joined.map(j => `${esc(j.name)}${work ? ` <button type="button" class="linkbtn" data-apart="${esc(j.id)}" aria-label="Take ${esc(j.name)} apart from ${esc(c.name)}">Take apart</button>` : ''}`).join(', ')}</p>` : ''}
${work ? `<details class="ql-more"><summary>Change the details</summary><form id="cuEdit"><div class="formgrid"><label>Name <input name="name" required maxlength="60" autocomplete="off" value="${esc(c.name)}"></label><label>Terms <input name="terms" maxlength="200" autocomplete="off" value="${esc(c.terms || '')}"></label><label>Another name on their orders <input name="also" maxlength="60" autocomplete="off"></label></div>${errLine}<p><button type="submit" class="secondary">Save the details</button></p></form></details>
${others.length ? `<details class="ql-more"><summary>Join another customer to this one</summary><form id="cuJoin"><label>Customer <select name="id" required><option value="">Choose</option>${others.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label><p class="small muted">Use this when two customers are the same. Their orders, quotes, contacts and history are then together here. You can take them apart again.</p>${errLine}<p><button type="submit" class="secondary">Join them</button></p></form></details>` : ''}
<p><button type="button" class="linkbtn" id="cuGone">Remove this customer</button></p>` : ''}`;
}
function quotesTab(c, at) {
  if (!at.quotes) return `<p>${WHY[D.why]}</p>`;
  if (!at.quotes.length) return '<p>No quotes for them yet.</p>';
  return `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Quote</th><th scope="col">Where it stands</th><th scope="col" class="n">Price</th><th scope="col">Valid until</th></tr></thead><tbody>${[...at.quotes].sort((a, b) => OPEN.includes(b.state) - OPEN.includes(a.state) || b.number - a.number).map(x => { const b = x.versions[0].body, price = sums(b).price;
    return `<tr><td data-label="Quote"><a class="reclink" href="#/orders/quotes/${enc(x.id)}"><b>${x.number}. ${esc(b.name)}</b></a><span class="small muted od-sub">${num(b.qty)}, version ${x.version}</span></td><td data-label="Where it stands">${STATES[x.state]}</td><td data-label="Price" class="n">${price == null ? 'Not known' : `€${(price / 100).toLocaleString('en-IE', { minimumFractionDigits: 2 })}`}</td><td data-label="Valid until">${esc(b.valid ? day(b.valid) : 'Not set')}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function ordersTab(c, at) {
  const t = at.time, shared = x => customerLink(state.data.activity || [], x.job.id, Date.now() / 1000), open = at.orders.map(x => `<tr><td data-label="Order"><a class="reclink" href="#/orders/${enc(x.job.id)}"><b>${esc(x.job.name)}</b></a><span class="small muted od-sub">${num(x.job.qty)}${x.job.customer !== c.name ? `, as ${esc(x.job.customer)}` : ''}</span></td>
<td data-label="Due">${esc(day(x.job.due))}</td><td data-label="Where it stands">${x.p.status === 'behind' ? `${mark('watch')} Will be late` : x.p.status === 'done' ? 'Made, not marked sent' : x.p.eta != null ? `Finishes ${esc(dayOf(x.p.eta))}` : 'Finish not known'}</td><td data-label="Progress link">${{ true: 'Open', false: 'None', null: 'Not known' }[String(shared(x))]}</td></tr>`).join('');
  return `<h2>Open</h2>${open ? `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Order</th><th scope="col">Due</th><th scope="col">Where it stands</th><th scope="col">Progress link</th></tr></thead><tbody>${open}</tbody></table></div>` : '<p>No open orders.</p>'}
<h2>Sent in the last 12 months</h2><p>${t.judged.length ? t.share == null ? `${words(t.judged.length, true)} sent with a date, ${words(t.good)} of them on time. That is too few orders to say how often: it needs ${words(FEW)}.` : `${share(t)} sent on time.` : 'None that had a date.'}${t.undated ? ` ${words(t.undated, true)} more had no date, so ${s(t.undated, 'it is', 'they are')} not counted.` : ''}</p>
${t.judged.length ? `<div class="tablewrap"><table class="ftable stack-sm od-table" id="cuSent"><thead><tr><th scope="col">Order</th><th scope="col">Due</th><th scope="col">Sent</th><th scope="col">On time</th></tr></thead><tbody>${t.judged.map(x => `<tr><td data-label="Order"><b>${esc(x.name)}</b><span class="small muted od-sub">${num(x.qty)}${x.customer !== c.name ? `, as ${esc(x.customer)}` : ''}</span></td><td data-label="Due">${esc(day(x.due))}</td><td data-label="Sent">${esc(day(dayIs(x.sentAt)))}</td><td data-label="On time">${x.late ? `${mark('watch')} Late` : 'On time'}</td></tr>`).join('')}</tbody></table></div>` : ''}
<p class="small muted">An order is on time when it was marked sent on its date or before.</p>`;
}
function contactsTab(c) {
  const mine = D.contacts.filter(x => c.ids.includes(x.customer)), work = mayWork();
  return `${mine.length ? `<ul class="cu-people">${mine.map(x => `<li><p><b>${esc(x.name)}</b>${x.role ? `, ${esc(x.role)}` : ''}</p><p class="small">${[x.email && `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>`, x.phone && `<a href="tel:${esc(x.phone.replace(/[^\d+]/g, ''))}">${esc(x.phone)}</a>`].filter(Boolean).join(', ') || 'No way to reach them written down'}</p>${work ? `<button type="button" class="linkbtn" data-nocontact="${esc(x.id)}" aria-label="Remove ${esc(x.name)}">Remove</button>` : ''}</li>`).join('')}</ul>` : '<p>Nobody written down yet.</p>'}
${work ? `<h2>Add a person</h2><form id="cuPerson"><div class="formgrid"><label>Name <input name="name" required maxlength="80" autocomplete="off"></label><label>Role <input name="role" maxlength="60" autocomplete="off"></label><label>Work email <input name="email" type="email" maxlength="120" autocomplete="off"></label><label>Work phone <input name="phone" type="tel" maxlength="40" autocomplete="off"></label></div>${errLine}<p><button type="submit">Add the person</button></p></form>` : ''}
<p class="small muted">Work details only. Everyone on this site can see them. When you remove a person, Halberd keeps no copy of their details in the history.</p>`;
}
async function historyTab(c) {
  let h; try { h = await history(state.data, c); } catch { return '<p>The history could not be read just now. Reload to try again.</p>'; }
  return h.length ? `<ol class="cu-past">${h.map(x => `<li><p>${esc(x.what)}${x.of ? `<span class="small muted"> (${esc(x.of)})</span>` : ''}</p><p class="small muted">${esc(x.by === 'You' ? 'You' : x.by)}, ${esc(day(dayIs(x.at)))}</p></li>`).join('')}</ol><p class="small muted">Changes to the customer. What happened to an order or a quote is on its own page.</p>` : '<p>No changes yet.</p>';
}

function wire(c, tab) {
  const rec = () => { const { parts, ids, allNames, ...r } = c; return r; }, $ = id => document.getElementById(id);
  onSubmit($('cuEdit'), async f => { const name = f.get('name').trim(), also = f.get('also').trim(), names = [...new Set([...c.names, name, ...(also ? [also] : [])])];
    await saveOne(state.data, 'customer', { ...rec(), name, names, terms: f.get('terms').trim() }, `Changed the details of ${name}`); say('Saved.'); await again(c.id, tab); });
  onSubmit($('cuJoin'), async f => { const id = f.get('id'), other = D.list.find(x => x.id === id); await saveOne(state.data, 'customer', { ...rec(), joined: [...(c.joined || []), id] }, `Joined ${other.name} to ${c.name}`); say(`${other.name} is now part of ${c.name}.`); await again(c.id, tab); });
  document.querySelectorAll('[data-apart]').forEach(b => b.onclick = () => act(b, async () => { await saveOne(state.data, 'customer', { ...rec(), joined: c.joined.filter(x => x !== b.dataset.apart) }, `Took a customer apart from ${c.name}`); await again(c.id, tab); }));
  onSubmit($('cuPerson'), async f => { await saveOne(state.data, 'contact', { id: newId(), customer: c.id, ...Object.fromEntries(['name', 'role', 'email', 'phone'].map(k => [k, f.get(k).trim()])) }, `Added a contact to ${c.name}`); say('Added.'); await again(c.id, tab); });
  document.querySelectorAll('[data-nocontact]').forEach(b => b.onclick = async () => { const x = D.contacts.find(y => y.id === b.dataset.nocontact); if (await ask(`Remove ${x.name}? Their details are deleted.`, 'Remove')) act(b, async () => { await removeOne(state.data, 'contact', x.id, `Removed a contact from ${c.name}`); say('Removed.'); await again(c.id, tab); }); });
  if ($('cuGone')) $('cuGone').onclick = async () => { if (await ask(`Remove ${c.name}? Their orders and quotes stay, and belong to no customer.`, 'Remove')) act($('cuGone'), async () => { await removeOne(state.data, 'customer', c.id, `Removed the customer ${c.name}`); location.hash = '#/customers'; say(`Removed ${c.name}.`); }); };
}
const act = async (b, fn) => { b.disabled = true; try { await fn(); } catch (e) { say(e.message, true); } finally { b.disabled = false; } };
