// Profit (#/profit): what each order cost and what is left of its price, the factory's own costs by month, leases and loans,
// the next robot, and the four answers the money figures need. The arithmetic is in engine/profit.js (monitor/profit.mjs);
// this file gathers what it needs and draws it. A robot's cost an hour is the Financials figure, asked for, not worked again.
import { page, pageHead, state, busy, say, eur, num, words, ask, useData, dataEnd, isoDay, nameOf, jobRows, ppc } from './app.js';
import { allRows, costsOf, moneyFigs, ownCosts, basis, labourRate } from './command.js';
import { esc } from './api.js';
import { mark } from './marks.js';
import { saveSettings, logActivity } from './data.js';
import { loadRecords, recordsOf, saveRecord, removeRecord } from './records.js';
import { econTable } from './engine/economics.js';
import { robotMoney, measured } from './engine/money.js';
import { WEEKDAYS } from './engine/shifts.js';
import { COSTS, monthName, monthSpend, newMonth, monthRecord, leftOut, shareParts, monthHours, costOrders, byProduct, byLine, partsLead, planSpan, floorPrice, agreementNow, weeklyRun, nextRobot, caseResult, setupSettings, demoCosting, attention } from './engine/profit.js';

const $ = id => document.getElementById(id);
const TABS = [['', 'Orders'], ['parts', 'Parts and lines'], ['costs', 'Costs and leases'], ['next', 'Next robot'], ['setup', 'Setup']];
const view = { next: null };   // what is typed on the next robot's form, for this visit
const eur2 = v => `${v < 0 ? '−' : ''}€${Math.abs(v).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const h1 = v => `${v.toLocaleString('en-IE', { maximumFractionDigits: v < 10 ? 1 : 0 })} h`;
const date = iso => isoDay(iso), years = v => v == null ? 'Not at this rate' : `${v.toFixed(1)} years`;
const firstUp = s => s.replace(/^./, c => c.toUpperCase());
const own = () => state.data.demo || state.data.keeps;   // whether this site can hold the page's own records
const table = (head, rows, cls = '') => `<div class="tablewrap"><table class="ftable stack-sm ${cls}"><thead><tr>${head.map(h => `<th scope="col"${h.startsWith('#') ? ' class="n"' : ''}>${h.replace(/^#/, '')}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;

// ---- What the page works from ------------------------------------------------------------------------------------
// part, item and stock-move are other pages' records. They are read without being held, so the page that owns them still
// brings its own examples when it is opened.
async function shared(data, kinds) {
  const had = kinds.filter(k => data.records?.[k]);
  await loadRecords(data, kinds);
  const out = Object.fromEntries(kinds.map(k => [k, recordsOf(data, k)]));
  for (const k of kinds) if (!had.includes(k)) delete data.records[k];
  return out;
}
const lineOf = serial => state.data.settings.lineOf?.[serial] || null;
async function gather() {
  // A real site's now is today, so a silent robot doesn't stop the clock; a demo's is the end of its data.
  const data = state.data, end = data.demo ? dataEnd() : Date.now() / 1000, robots = state.robots.map(r => ({ serial: r.serial, name: nameOf(r), hours: r.hours, cfg: state.site, line: lineOf(r.serial) }));
  const jobs = jobRows(), demo = data.demo ? demoCosting({ factory: data.factory, end, jobs: jobs.map(j => j.job), robots, eurPerPart: +data.settings.eurPerPart || 1 }) : null;
  let other = { part: [], item: [], 'stock-move': [] };
  if (own()) {
    await loadRecords(data, ['cost', 'agreement', 'case'], demo ? { cost: demo.cost, agreement: demo.agreement, case: demo.case } : {});
    other = await shared(data, ['part', 'item', 'stock-move']);
  }
  // In a demo, a part or item nobody has made yet is the example one.
  const fill = (saved, made, key) => [...saved, ...(made || []).filter(x => !saved.some(y => y[key] === x[key]))];
  const parts = fill(other.part, demo?.parts, 'name'), items = fill(other.item, demo?.items, 'id');
  // The cost of a robot's planned hour, as Financials has it.
  const all = state.robots.length ? allRows() : { rows: [] }, per = state.robots.length ? costsOf(all.rows).per : [];
  const rates = Object.fromEntries(per.map(x => [x.row.id, { perHour: x.perHour, typical: x.typical.price || x.typical.run }]));
  const cellHoursAMonth = monthHours(robots, end);
  const months = recordsOf(data, 'cost'), agreements = recordsOf(data, 'agreement'), cases = recordsOf(data, 'case');
  const at = s => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s}Z`) / 1000;
  const counted = jobs.map(j => { const from = at(j.job.start || ''); return { job: j.job, made: j.p.made || 0, status: j.p.status, from: from <= end ? from : null, to: j.p.status === 'done' ? j.p.eta : end }; });
  const orders = shareParts(counted, robots, ppc(), end);
  const stations = Object.fromEntries((data.machines || []).map(h => [h.machine?.id, h.machine?.name]));
  const costed = costOrders(orders, { robots, rates, parts, items, moves: other['stock-move'], months, cellHoursAMonth, eurPerPart: +data.settings.eurPerPart || null, stations });
  return { data, end, robots, orders: costed, months, agreements, cases, cellHoursAMonth, lines: [...new Set(Object.values(data.settings.lineOf || {}))] };
}

// ---- The frame ---------------------------------------------------------------------------------------------------
const head = (tab, lead, sub, actions = '') => `${pageHead({ title: 'Profit', lead, sub, actions, status: state.data.demo ? '<span class="prov simulated">Simulated</span>' : '' })}
<nav class="subnav" aria-label="Profit">${TABS.map(([k, l]) => `<a href="#/profit${k && `/${k}`}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
const show = html => page(html, 'profit', 'pfpage');
const cantKeep = what => `<div class="empty"><b>${what} can't be saved on this site yet.</b> Order costs from your robots' hours and the setup form work now.</div>`;

// What the setup still lacks, of the four answers.
function lacking() {
  const s = state.data.settings, figs = moneyFigs().robots;
  return [!s.shifts?.length && 'shift times and closed days', !(+s.eurPerStoppedHour > 0) && 'the cost of a stopped hour',
    !state.robots.every(r => figs[r.serial]?.people > 0) && 'the paid hours each robot replaces'].filter(Boolean);
}

// ---- Orders ------------------------------------------------------------------------------------------------------
const orderHref = o => `#/profit/order/${encodeURIComponent(o.id)}`;
const leftHtml = o => o.left == null ? '<span class="muted">No price</span>'
  : `${o.left < 0 ? `<span class="status watch">${mark('watch')}${eur(-o.left)} short</span>` : eur(o.left)}${o.missing.length && o.left >= 0 ? '<span class="small muted pf-sub">At most, see below</span>' : ''}`;
const shortMissing = m => m.length ? `<span class="small muted pf-sub">Not all costs counted</span>` : '';
function leadOf(W) {
  // A site that can't keep factory costs isn't asked for them.
  const needs = attention({ orders: W.orders, agreements: W.agreements, months: W.months, now: W.end }).filter(n => own() || !n.id.startsWith('profit:month:'));
  if (needs.length) return { lead: needs.length === 1 ? `One thing needs you. ${needs[0].title}.` : `${words(needs.length, true)} things need you. Start here: ${needs[0].title}.`, needs };
  const priced = W.orders.filter(o => o.left != null);
  if (!W.orders.length) return { lead: 'Add an order and Halberd works out what it cost from the hours your robots spent on it.', needs };
  if (!priced.length) return { lead: W.orders.some(o => o.cost != null) ? 'No order costed so far has a price, so there is no price to compare its cost with.' : 'No order can be costed yet.', needs };
  const none = W.orders.filter(o => o.cost != null && o.left == null).length;
  const who = priced.length === 1 ? 'The order with a price is' : priced.length === 2 ? 'Both orders with a price are' : `All ${words(priced.length)} orders with a price are`;
  return { lead: `${who} priced above the costs counted${priced.some(o => o.missing.length) ? ', though not all costs are' : ''}.${none ? ` ${none === 1 ? 'One order has' : `${none} orders have`} no price to compare with.` : ''}`, needs };
}
function ordersTab(W) {
  const { lead, needs } = leadOf(W), costed = W.orders.filter(o => o.cost != null), rest = W.orders.filter(o => o.cost == null);
  const lack = lacking(), missing = [...new Set(costed.flatMap(o => o.missing))];
  const rows = costed.map(o => `<tr><td data-label="Order"><a href="${orderHref(o)}"><b>${esc(o.name)}</b></a><span class="small muted pf-sub">${esc(o.job.customer || '')}${o.job.customer ? ', ' : ''}${o.status === 'done' ? 'finished' : 'so far'}</span>${o.shared.length ? `<span class="small muted pf-sub">Ran alongside ${esc(o.shared.join(', '))}: each part counted once</span>` : ''}</td>
<td class="n" data-label="Parts made">${num(o.made)}</td><td class="n" data-label="Cost">${eur(o.cost)}${shortMissing(o.missing)}</td>
<td class="n" data-label="Price of those parts">${o.revenue == null ? '<span class="muted">No price</span>' : eur(o.revenue)}</td><td class="n" data-label="Left over">${leftHtml(o)}</td></tr>`);
  show(`${head('', esc(lead), 'What each order cost, from the hours it took and the costs that are known, and what is left of its price.')}
${needs.length ? `<ul class="rlist pf-needs">${needs.map(n => `<li>${mark('watch')}<span><b>${esc(n.title)}</b><span class="small muted pf-sub">${esc(n.fact)}</span></span><a class="btn secondary" href="${n.href}">${esc(n.next.replace(/\.$/, ''))}</a></li>`).join('')}</ul>` : ''}
${lack.length ? `<p class="small pf-note">The money figures still need ${esc(lack.join(', '))}. <a href="#/profit/setup">Fill them in one short form</a></p>` : ''}
${!state.robots.length ? '<div class="empty"><b>No robot has sent data yet.</b> Orders are costed from its hours. <a href="#/connect">Connect a robot</a></div>'
    : !W.orders.length ? '<div class="empty"><b>No orders yet.</b> Each order on Jobs is costed here once parts are counted for it. <a href="#/jobs">Add an order</a></div>'
    : `${costed.length ? table(['Order', '#Parts made', '#Cost', '#Price of those parts', '#Left over'], rows, 'pf-orders') : '<div class="empty"><b>No order can be costed yet.</b></div>'}
${rest.length ? `<ul class="rlist pf-rest">${rest.map(o => `<li><span><b>${esc(o.name)}</b><span class="small muted pf-sub">${esc(o.why)}</span></span></li>`).join('')}</ul>` : ''}
${missing.length ? `<p class="fsec">Not counted</p><ul class="pf-missing small">${missing.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}`}
<p class="small muted cardfoot">${state.data.demo ? 'Prices, material and factory costs here are examples. ' : ''}A robot's cost an hour and what stopped time costs are on <a href="#/financials">Financials</a>. What the robots save in labour is on <a href="#/money">Money</a>.</p>`);
}
function orderPage(W, id) {
  const o = W.orders.find(x => x.id === id);
  if (!o) return show(`${head('', 'That order is no longer on the list.', '')}<p><a href="#/profit">Back to the orders</a></p>`);
  const lead = o.cost == null ? o.why : `${num(o.made)} parts ${o.status === 'done' ? 'made' : 'so far'} cost ${eur(o.cost)}, ${eur2(o.perPart)} a part${o.left == null ? '. There is no price to compare that with.' : o.left < 0 ? `. That is ${eur(-o.left)} more than their price.` : `, leaving ${o.missing.length ? 'at most ' : ''}${eur(o.left)}.`}`;
  const lines = o.lines.map(l => `<tr><td data-label="Cost"><b>${esc(l.label)}</b></td><td data-label="How it is worked out">${esc(l.working)}</td><td data-label="Kind">${basis(l.basis)}</td><td class="n" data-label="Amount">${eur(l.eur)}</td></tr>`);
  show(`${head('', esc(lead), '')}
<p class="pback"><a href="#/profit">All orders</a></p><h2>${esc(o.name)}</h2>
<p class="small muted">${esc(o.job.customer || 'No customer named')}. ${num(o.made)} of ${num(+o.job.qty || 0)} made${o.from ? `, from ${esc(isoDay(new Date(o.from * 1000).toISOString().slice(0, 10)))}` : ''}${o.status === 'done' && o.to ? ` to ${esc(isoDay(new Date(o.to * 1000).toISOString().slice(0, 10)))}` : ''}.</p>
${o.cost == null ? '' : `${o.shared.length ? `<p class="small">It ran alongside ${esc(o.shared.join(', '))} on the same robot. Each part is counted once, to the order that started first, so this can be fewer than Jobs shows.</p>` : ''}
<p class="small">${basis('measured')} ${h1(o.planned)} of planned cell time on this order, ${h1(o.running)} of it running.</p>
${table(['Cost', 'How it is worked out', 'Kind', '#Amount'], [...lines, `<tr class="pf-total"><td data-label="Cost"><b>Counted cost</b></td><td></td><td></td><td class="n" data-label="Amount"><b>${eur(o.cost)}</b></td></tr>`,
  ...(o.revenue == null ? [] : [`<tr><td data-label="Cost"><b>Price</b></td><td data-label="How it is worked out">${num(o.made)} parts × ${eur2(o.price)}, ${o.priceFrom === 'part' ? 'the price on the part' : 'the value of a part in <a href="#/settings">Settings</a>'}</td><td class="small muted">Typed in</td><td class="n" data-label="Amount">${eur(o.revenue)}</td></tr>`,
    `<tr class="pf-total"><td data-label="Cost"><b>Left over</b></td><td data-label="How it is worked out">Price less the counted cost</td><td>${basis('calculated')}</td><td class="n" data-label="Amount"><b>${eur(o.left)}</b></td></tr>`])], 'pf-lines')}
${o.missing.length ? `<p class="fsec">Not counted</p><ul class="pf-missing">${o.missing.map(m => `<li>${esc(m)}</li>`).join('')}</ul><p class="small muted">So the cost is at least this, and what is left is at most this.</p>` : ''}
<p class="small muted cardfoot">An hour two orders share is split between them. Stopped time inside the order is in its hours; what lost output is worth is on <a href="#/financials">Financials</a> and is not added here.</p>`}`);
}

// ---- Parts and lines ---------------------------------------------------------------------------------------------
function partsTab(W) {
  const products = byProduct(W.orders), lines = byLine(W.orders, W.lines);
  const lead = partsLead(products);
  const leftCell = g => g.left == null ? '<span class="muted">No price</span>' : g.left < 0 ? `<span class="status watch">${mark('watch')}${eur(-g.left)} short</span>` : eur(g.left);
  const rows = products.map(p => { const price = W.orders.find(o => p.ids.includes(o.id))?.price;
    return `<tr><td data-label="Part"><b>${esc(p.name)}</b><span class="small muted pf-sub">${p.orders === 1 ? '1 order' : `${p.orders} orders`}, ${num(p.made)} made</span></td><td class="n" data-label="Cost a part">${eur2(p.cost / p.made)}</td>
<td class="n" data-label="Least to charge"><b>${p.missing.length ? 'At least ' : ''}${eur2(floorPrice(p))}</b></td><td class="n" data-label="Price now">${price == null ? '<span class="muted">None</span>' : eur2(price)}</td><td class="n" data-label="Left over">${leftCell(p)}</td></tr>`; });
  show(`${head('parts', esc(lead), 'By part, from the orders that have been costed. The least to charge is what the counted costs came to for each part made.')}
${products.length ? table(['Part', '#Cost a part', '#Least to charge', '#Price now', '#Left over'], rows) : '<div class="empty"><b>No part has been costed.</b> <a href="#/profit">See the orders</a></div>'}
${products.some(p => p.missing.length) ? `<p class="small muted">Not counted for some parts: ${esc([...new Set(products.flatMap(p => p.missing))].map(m => m.replace(/^./, c => c.toLowerCase())).join('; '))}. The least to charge leaves no room for profit or for scrap.</p>` : '<p class="small muted">The least to charge leaves no room for profit or for scrap.</p>'}
${W.orders.some(o => o.cost == null && o.from != null) ? `<p class="small muted">Left out, as they can't be costed in full: ${esc(W.orders.filter(o => o.cost == null && o.from != null).map(o => o.name).join(', '))}. <a href="#/profit">See why</a></p>` : ''}
${lines.length ? `<p class="fsec">By line</p>${table(['Line', '#Orders', '#Parts made', '#Cost', '#Left over'], lines.map(l => `<tr><td data-label="Line"><b>${esc(l.name)}</b></td><td class="n" data-label="Orders">${l.orders}</td><td class="n" data-label="Parts made">${num(l.made)}</td><td class="n" data-label="Cost">${eur(l.cost)}</td><td class="n" data-label="Left over">${leftCell(l)}</td></tr>`))}
<p class="small muted">An order belongs to the line of the robot that counts its parts.</p>` : ''}
${!W.lines.length && products.length ? '<p class="small muted">No robot here is put on a named line, so there is nothing to show by line.</p>' : ''}`);
}

// ---- Factory costs, leases and loans -----------------------------------------------------------------------------
const field = (name, label, value = '', attrs = 'type="number" min="0" step="1"') => `<label>${label} <input name="${name}" ${attrs} value="${esc(value)}"></label>`;
function costsTab(W, editing = null) {
  if (!own()) return show(`${head('costs', 'Factory costs, leases and loans are kept here.', '')}${cantKeep('Factory costs, leases and loans')}`);
  const months = [...W.months].sort((a, b) => b.month.localeCompare(a.month)), last = months[0];
  const soon = W.agreements.map(a => ({ a, x: agreementNow(a, W.end) })).filter(y => y.x && y.x.daysLeft >= 0 && y.x.daysLeft <= 90);
  const lead = soon.length ? `${soon[0].a.name} ends in ${soon[0].x.daysLeft} days.`
    : last ? `${monthName(last.month)} cost ${eur(monthSpend(last).total)} beside the robots' own costs.` : 'Enter what the factory costs a month, and orders are costed with wages and rent in them.';
  const edit = editing && months.find(m => m.id === editing);
  const next = newMonth(months, W.end);
  const rows = months.map(m => { const s = monthSpend(m); return `<tr><td data-label="Month"><b>${esc(monthName(m.month))}</b></td>${COSTS.map(([k, l]) => `<td class="n" data-label="${l}">${m[k] === undefined || m[k] === '' ? '<span class="muted">Not entered</span>' : eur(+m[k])}</td>`).join('')}
<td class="n" data-label="Total">${eur(s.total)}</td><td class="n" data-label="On the robot cells">${eur(s.shared)}<span class="small muted pf-sub">${s.share}%, materials apart</span></td>
<td data-label="Change"><button type="button" class="linkbtn" data-edit="${esc(m.id)}">Edit<span class="vh"> ${esc(monthName(m.month))}</span></button></td></tr>`; });
  const ags = W.agreements.map(a => { const x = agreementNow(a, W.end); return `<tr><td data-label="Name"><b>${esc(a.name)}</b><span class="small muted pf-sub">${a.kind === 'loan' ? 'Loan' : 'Lease'}${x && a.kind === 'loan' && a.amount ? `, ${eur(+a.amount)} lent at ${esc(a.ratePct || 0)}%` : ''}</span></td>
${x ? `<td class="n" data-label="A month">${eur(x.monthly)}<span class="small muted pf-sub">${x.worked ? 'Worked out' : 'Typed in'}</span></td><td class="n" data-label="Paid by now">${eur(x.paid)}<span class="small muted pf-sub">${x.paidN} of ${x.paidN + x.leftN} payments${+a.deposit > 0 ? ' and the deposit' : ''}</span></td>
<td class="n" data-label="Still to pay">${eur(x.left)}<span class="small muted pf-sub">${+a.final > 0 ? `${eur(+a.final)} of it at the end` : ''}${x.interest > 0 ? `${+a.final > 0 ? ', ' : ''}${eur(x.interest)} interest in all` : ''}</span></td><td data-label="Ends">${x.daysLeft < 0 ? `Ended ${esc(date(x.endsAt))}` : esc(date(x.endsAt))}${x.daysLeft >= 0 && x.daysLeft <= 90 ? `<span class="pf-sub"><span class="status watch">${mark('watch')} ${x.daysLeft} days</span></span>` : ''}</td>` : '<td colspan="4" class="muted">Needs a first payment date, a term and a payment or an amount lent.</td>'}
<td data-label="Remove"><button type="button" class="linkbtn" data-del="${esc(a.id)}">Remove<span class="vh"> ${esc(a.name)}</span></button></td></tr>`; });
  show(`${head('costs', esc(lead), 'What the factory spends beside the robots\' own costs, and the contracts still running. All of it is typed in by you.')}
<h2>Factory costs by month</h2>
${months.length ? table(['Month', ...COSTS.map(([, l]) => `#${l}`), '#Total', '#On the robot cells', 'Change'], rows, 'pf-months') : '<div class="empty"><b>No month entered yet.</b> Start with last month\'s wages and rent.</div>'}
<details class="pf-add"${edit || !months.length ? ' open' : ''}><summary>${edit ? `Change ${esc(monthName(edit.month))}` : 'Add a month'}</summary>
<form id="pfMonth"><div class="formgrid">${field('month', 'Month', edit?.month || next, `type="month" required${edit ? ' readonly' : ''}`)}${COSTS.map(([k, l]) => field(k, `${l}, €`, edit?.[k] ?? '')).join('')}${field('share', 'Share the robot cells carry, %', edit?.share ?? 100, 'type="number" min="0" max="100" step="1"')}</div>
<p class="small muted">Leave out what the robots themselves cost (their price, upkeep, software, power) and lease or loan payments for them: those are counted from <a href="#/financials">Financials</a>. Materials are kept for the record; an order's material comes from its parts. The share is for a factory where much of the work is done away from the robots.</p>
<p class="row"><button>Save the month</button></p></form></details>
<h2>Leases and loans</h2>
${W.agreements.length ? table(['Name', '#A month', '#Paid by now', '#Still to pay', 'Ends', 'Remove'], ags, 'pf-agreements') : '<div class="empty"><b>No lease or loan entered.</b> Add one from its contract to see what is still to pay and when it ends.</div>'}
<p class="small muted">Paid and still to pay are worked out from the dates, as if each payment was made on its day. Halberd doesn't see the payments.</p>
<p class="small muted">These payments are not added to any order: the robot's cost an hour already spreads its price over its life.</p>
<details class="pf-add"><summary>Add a lease or loan</summary><form id="pfAgreement"><div class="formgrid">
${field('name', 'Name', '', 'type="text" required maxlength="60"')}<label>Kind <select name="kind"><option value="lease">Lease</option><option value="loan">Loan</option></select></label>
<label>For <select name="robot"><option value="">Nothing in particular</option>${state.robots.map(r => `<option value="${esc(r.serial)}">${esc(nameOf(r))}</option>`).join('')}</select></label>
${field('first', 'First payment', '', 'type="date" required')}${field('months', 'Number of monthly payments', '', 'type="number" min="1" max="600" required')}${field('monthly', 'Payment a month, €', '', 'type="number" min="0" step="0.01"')}
${field('deposit', 'Deposit, €')}${field('final', 'Due at the end, €')}${field('amount', 'Amount lent, € (loan)')}${field('ratePct', 'Interest, % a year (loan)', '', 'type="number" min="0" max="50" step="0.01"')}</div>
<p class="small muted">Copy these from the contract. For a loan, leave the payment a month empty and it is worked out from the amount, the rate and the term.</p><p class="row"><button class="secondary">Add it</button></p></form></details>`);
  const again = (focus, e = null) => gather().then(w => { costsTab(w, e); document.querySelector(focus)?.focus(); });
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => again('#pfMonth [name="wages"]', b.dataset.edit));
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const a = W.agreements.find(x => x.id === b.dataset.del);
    if (!await ask(`Remove ${a.name}? Its terms are deleted from this page.`, 'Remove it')) return;
    busy(b, async () => { await removeRecord(state.data, 'agreement', a.id, { note: `Removed ${a.name}`, subject: 'site' }); say(`Removed ${a.name}.`); await again('#pfAgreement'); }); });
  // Choosing a month that is kept puts its figures in the form; a field's default is what it was drawn with.
  const form = $('pfMonth'), keys = [...COSTS.map(c => c[0]), 'share'];
  let loaded = !!edit;
  form.elements.month.onchange = () => { const kept = months.find(m => m.month === form.elements.month.value);
    // What the person typed stays in its field; the rest shows what is kept.
    if (kept || loaded) for (const k of keys) { const i = form.elements[k], typed = i.value !== '' && i.value !== i.defaultValue ? i.value : null; i.defaultValue = kept?.[k] ?? (k === 'share' ? 100 : ''); i.value = typed ?? i.defaultValue; }
    loaded = !!kept; form.parentElement.querySelector('summary').textContent = kept ? `Change ${monthName(kept.month)}` : 'Add a month'; };
  form.onsubmit = e => { e.preventDefault(); const month = form.elements.month.value;
    if (!/^\d{4}-\d{2}$/.test(month)) return say('Give the month as year and month, like 2026-11.', true);
    const rec = monthRecord(months.find(m => m.month === month), month, Object.fromEntries(keys.map(k => [k, form.elements[k].value])), Object.fromEntries(keys.map(k => [k, form.elements[k].defaultValue])));
    if (!COSTS.some(([k]) => rec[k] > 0)) return say('Enter at least one cost for the month.', true);
    busy(e.submitter, async () => { await saveRecord(state.data, 'cost', rec, { note: `Saved the factory costs for ${monthName(month)}`, subject: 'site' }); say(`Saved ${monthName(month)}.`); await again('h1'); }); };
  $('pfAgreement').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target), rec = { name: f.get('name').trim(), kind: f.get('kind'), robot: f.get('robot') || null, first: f.get('first') };
    for (const k of ['months', 'monthly', 'deposit', 'final', 'amount', 'ratePct']) if (f.get(k) !== '') rec[k] = +f.get(k);
    if (!rec.name) return say('Give it a name.', true);
    if (!agreementNow(rec, W.end)) return say(rec.kind === 'loan' ? 'A loan needs a payment a month, or an amount lent.' : 'A lease needs a payment a month.', true);
    busy(e.submitter, async () => { await saveRecord(state.data, 'agreement', rec, { note: `Added ${rec.name}`, subject: 'site' }); say(`Added ${rec.name}.`); await again('h1'); }); };
}

// ---- The next robot, and plan against result ---------------------------------------------------------------------
const typicalCell = () => econTable(ownCosts()).arm;
// The price starts empty: only the person's own quote gives a payback. The rest say where they start from.
function nextInputs() {
  if (view.next?.site === state.data.id) return view.next;
  const k = typicalCell();
  return { site: state.data.id, price: 0, people: k.people, rate: labourRate(), runEurPerMonth: Math.round((k.upkeepPerYear + k.softwarePerYear) / 12), eurPerKwh: +state.data.settings.priceEurPerKwh || 0.28 };
}
function sources() {
  const s = state.data.settings, o = s.costs?.arm || {};
  return { people: o.people != null ? 'From robot costs in Settings.' : 'A typical figure, not one of yours.',
    rate: +(s.labourEurPerHour ?? s.money?.labourEurPerHour) > 0 ? 'Your labour rate.' : 'A typical figure, not one of yours.',
    runEurPerMonth: o.upkeepPerYear != null || o.softwarePerYear != null ? 'From robot costs in Settings, typical where you left one empty.' : 'A typical figure for upkeep and software.' };
}
function nextResult(run, v, out = []) {
  const n = nextRobot(run, v);
  if (!n) return { n, ok: false, lead: 'A case needs a full week of readings from a robot you have.', html: '<div class="empty"><b>No robot has a full week of readings yet.</b> <a href="#/connect">Connect a robot</a></div>' };
  const quoted = v.price > 0, cases = n.single ? [['Case', n.mid]] : [['Low', n.low], ['Middle', n.mid], ['High', n.high]];
  const row = (label, f, kind) => `<tr><th scope="row">${label}${kind ? ` ${basis(kind)}` : ''}</th>${cases.map(([l, c]) => `<td class="n" data-label="${l}">${f(c)}</td>`).join('')}</tr>`;
  const short = x => x == null ? 'never' : x.toFixed(1), range = n.single || short(n.high.payback) === short(n.low.payback) ? '' : `, between ${short(n.high.payback)} and ${short(n.low.payback)}`;
  const lead = !quoted ? '' : n.mid.payback == null ? `${n.single ? 'On the hours your robot ran' : 'At the middle case'} another robot would not pay for itself: it would cost more to run than the work it stands in for.`
    : `On the hours your ${n.oneRobot ? 'robot' : 'robots'} ran, another would pay for itself in about ${n.mid.payback.toFixed(1)} years${range}. It is an estimate.`;
  const only = out.length ? 'One robot has a full week of readings' : 'One robot is connected';
  const without = out.map(x => ` ${esc(x.name)} is left out: ${x.why}.`).join('');
  const which = n.single ? `${only}, and under three weeks of them, so there is one case.` : n.oneRobot ? `${only}, so the three cases are its quietest, middle and busiest week.` : 'The three cases are the robot that ran least, the middle one and the one that ran most.';
  return { n, ok: quoted, lead, html: `${table(['<span class="vh">Figure</span>', ...cases.map(([l]) => `#${l}`)], [
    row('Follows', c => `<span class="small">${esc(c.from)}</span>`), row('Running hours a week', c => num(c.hoursWeek), 'measured'),
    row('Paid work it stands in for, a year', c => eur(c.labour), 'estimated'), row('Electricity a year', c => n.kwhAnHour == null ? '<span class="muted">Not measured, not taken off</span>' : eur(c.energy), 'estimated'),
    row('Running costs a year', c => eur(c.other), 'estimated'), row('Cash freed a year', c => `<b>${eur(c.cash)}</b>`, 'projected'),
    ...(quoted ? [row('Pays for itself in', c => `<b>${years(c.payback)}</b>`, 'projected')] : [])], 'pf-cases')}
${quoted ? '' : '<p class="small">Type your own quote above to see how long a cell would take to pay for itself.</p>'}
<p class="small muted">Paid work is running hours a year × ${v.people} paid hours for each × ${eur2(v.rate)}. ${n.kwhAnHour == null ? '' : `Electricity is the ${n.kwhAnHour.toFixed(2)} kWh your robots used for each running hour, at ${eur2(v.eurPerKwh)} a kWh (${+state.data.settings.priceEurPerKwh > 0 ? 'your price in Settings' : 'a typical price'}). `}${which}${without} The sum is the one on <a href="#/money">Money</a>. Hours are from readings up to ${esc(isoDay(new Date(Math.min(...run.map(x => x.to)) * 1000 - 1000).toISOString().slice(0, 10)))}. It is an estimate from your own hours and figures, not financial advice.</p>` };
}
function actualOf(W, serial) {
  const r = state.robots.find(x => x.serial === serial); if (!r) return null;
  // Set against Money's own end, the site's last reading.
  const span = planSpan(W.robots, serial);
  if (!span) return { r, none: true };
  const { from, to } = span, figs = moneyFigs();
  return { r, ...span, x: robotMoney(r.hours, { from, to, fig: figs.robots?.[serial] || {}, site: { labourEurPerHour: figs.labourEurPerHour, eurPerKwh: +state.data.settings.priceEurPerKwh || null }, kind: typicalCell(), partsPerCycle: ppc(), now: to }) };
}
function caseHtml(W, c) {
  const a = c.robot && actualOf(W, c.robot), res = a?.x && a.enough && caseResult(c.expected, a.x), on = t => isoDay(new Date(t * 1000).toISOString().slice(0, 10));
  const x = c.expected, expected = `Expected ${x.low === x.high ? `${eur(x.mid)} freed a year` : `${eur(x.low)}, ${eur(x.mid)} or ${eur(x.high)} freed a year (low, middle, high)`} on a price of ${eur(c.price)}, noted ${date(c.madeOn)}.`;
  return `<li class="pf-case"><div><h3>${esc(c.name)}</h3><p class="small muted">${esc(expected)}</p>
${a?.none ? `<p class="small">No reading from ${esc(nameOf(a.r))} yet, so there is nothing to set beside this.</p>` : a ? `<p>${res?.short ? mark('watch') : ''} <b>${res ? `${esc(firstUp(res.against))}.` : 'Less than a week of readings, too little to judge.'}</b> ${esc(nameOf(a.r))} ${res ? `is freeing ${eur(a.x.perYear || 0)} a year ${basis('projected')}. ` : ''}From ${esc(on(a.from))} to ${esc(on(a.to))} it freed ${eur(a.x.net || 0)} ${basis(a.x.typical.length ? 'estimated' : 'calculated')}, ${a.whole ? `the same figures as <a href="#/money">Money</a> since Halberd started` : `counted from its first reading to where <a href="#/money">Money</a> ends`}.${a.quiet ? ` No reading from it since ${esc(on(a.quiet))}.` : ''}${state.data.demo ? '' : ' Halberd holds the last 42 days of readings here, so this is not the whole of its life.'}</p>`
    : `<p class="small"><label class="pf-inline">Not in yet. It went in as <select data-link="${esc(c.id)}"><option value="">Choose a robot</option>${state.robots.map(r => `<option value="${esc(r.serial)}">${esc(nameOf(r))}</option>`).join('')}</select></label></p>`}</div>
<button type="button" class="linkbtn" data-drop="${esc(c.id)}">Remove<span class="vh"> ${esc(c.name)}</span></button></li>`;
}
function nextTab(W) {
  const run = weeklyRun(W.robots), out = leftOut(W.robots), v = nextInputs(), r = nextResult(run, v, out), from = sources();
  const input = (name, label, attrs, hint) => `<label>${label} <input name="${name}" type="number" min="0" ${attrs} value="${esc(v[name] || (name === 'price' ? '' : 0))}"><span class="small muted pf-ran">${hint}</span></label>`;
  show(`${head('next', `<span id="pfLead">${esc(r.lead)}</span>`, 'What another robot might return, worked out from the hours the ones you have really ran in up to their last four weeks of readings.')}
<form id="pfNext" class="formgrid">${input('price', 'Your quote for the cell, fitted, €', 'step="1"', 'For example, a quote of sixty thousand euro is typed as 60000.')}${input('people', 'Paid hours it replaces for each hour it runs', 'step="0.05"', from.people)}
${input('rate', 'An hour of that work, €', 'step="0.5"', from.rate)}${input('runEurPerMonth', 'Other running costs a month, €', 'step="1"', from.runEurPerMonth)}</form>
<div id="pfOut" aria-live="polite">${r.html}</div>
${!own() ? cantKeep('A plan') : `${r.n ? `<form id="pfKeep" class="row pf-keep"${r.ok ? '' : ' hidden'}><label>Name this plan <input name="name" maxlength="60" required placeholder="A fourth cell"></label><button>Keep this plan</button></form>` : ''}
<h2>Plan against result</h2>
${W.cases.length ? `<ul class="pf-caselist">${W.cases.map(c => caseHtml(W, c)).join('')}</ul>` : '<div class="empty"><b>No plan kept yet.</b> Keep one, and when the robot is in, what it returned is set beside what was expected.</div>'}`}`);
  const read = () => { const f = new FormData($('pfNext')); return (view.next = { ...v, ...Object.fromEntries(['price', 'people', 'rate', 'runEurPerMonth'].map(k => [k, +f.get(k) || 0])) }); };
  $('pfNext').oninput = () => { const now = nextResult(run, read(), out); $('pfOut').innerHTML = now.html; $('pfLead').textContent = now.lead; if ($('pfKeep')) $('pfKeep').hidden = !now.ok; };
  $('pfNext').onsubmit = e => e.preventDefault();
  const again = focus => gather().then(w => { nextTab(w); document.querySelector(focus)?.focus(); });
  if ($('pfKeep')) $('pfKeep').onsubmit = e => { e.preventDefault(); const name = new FormData(e.target).get('name').trim(), x = read(), n = nextRobot(run, x);
    if (!name) return say('Give the plan a name.', true);
    if (!(x.price > 0)) return say('Type your quote for the cell first.', true);
    const three = k => ({ low: Math.round(n.low[k]), mid: Math.round(n.mid[k]), high: Math.round(n.high[k]) });
    busy(e.submitter, async () => { await saveRecord(state.data, 'case', { name, robot: null, price: x.price, people: x.people, rate: x.rate, runEurPerMonth: x.runEurPerMonth, madeOn: new Date(W.end * 1000).toISOString().slice(0, 10), hours: three('hoursWeek'), expected: three('cash') }, { note: `Kept a robot plan: ${name}`, subject: 'site' }); say(`Kept ${name}.`); await again('h1'); }); };
  document.querySelectorAll('[data-link]').forEach(s => s.onchange = () => { const c = W.cases.find(x => x.id === s.dataset.link); if (!s.value) return;
    busy(s, async () => { await saveRecord(state.data, 'case', { ...c, robot: s.value }, { note: `Linked the plan ${c.name} to a robot`, subject: `robot:${s.value}` }); say('Saved.'); await again('h1'); }); });
  document.querySelectorAll('[data-drop]').forEach(b => b.onclick = async () => { const c = W.cases.find(x => x.id === b.dataset.drop);
    if (!await ask(`Remove the plan ${c.name}?`, 'Remove it')) return;
    busy(b, async () => { await removeRecord(state.data, 'case', c.id, { note: `Removed a robot plan: ${c.name}`, subject: 'site' }); say('Removed.'); await again('h1'); }); });
}

// ---- Setup: four answers into the settings the money figures use --------------------------------------------------
function setupTab() {
  const s = state.data.settings, figs = moneyFigs(), shifts = [...(s.shifts || []), {}];
  const hourOpts = v => (v ? '' : '<option value="" selected>--:--</option>') + Array.from({ length: 25 }, (_, h) => { const t = `${String(h).padStart(2, '0')}:00`; return `<option${t === v ? ' selected' : ''}>${t}</option>`; }).join('');
  const lack = lacking(), now = state.data.demo ? dataEnd() : Date.now() / 1000;
  // What each robot ran in the last week of readings; none is said as none, never as 0.
  const ran = Object.fromEntries(state.robots.map(r => { const m = measured(r.hours, now - 7 * 86400, now), first = r.hours.length ? Date.parse(r.hours[0].periodFrom) / 1000 : now;
    return [r.serial, m.coveredHours ? { h: m.runHours, since: first > now - 7 * 86400 ? isoDay(new Date(first * 1000).toISOString().slice(0, 10)) : '' } : null]; }));
  show(`${head('setup', lack.length ? `The money figures still need ${esc(lack.join(', ').replace(/, ([^,]*)$/, ' and $1'))}.` : 'The money figures have what they need. Change an answer here at any time.',
    `Four answers, saved to your ${state.data.demo ? 'demo settings until you reload' : 'site\'s Settings'}. Every other setting stays as it is.`)}
<form id="pfSetup">
<h2>When the factory works</h2>
<p class="small muted">A day left unticked is a day it is closed. Uptime and downtime cost count only these hours. Leave a name empty to drop a shift.</p>
${shifts.map((x, k) => `<fieldset class="pf-shift"><legend class="vh">Shift ${k + 1}</legend><input type="hidden" name="was${k}" value="${esc(x.name || '')}">
<label>Shift <input name="sname${k}" value="${esc(x.name || '')}" placeholder="${x.name ? '' : 'Another shift'}"></label><label>From <select name="sfrom${k}">${hourOpts(x.from)}</select></label><label>To <select name="sto${k}">${hourOpts(x.to)}</select></label>
<span class="pf-days" role="group" aria-label="Shift ${k + 1} working days">${WEEKDAYS.map(d => `<label><input type="checkbox" name="sday${k}" value="${d}"${!x.days?.length || x.days.includes(d) ? ' checked' : ''}>${d}</label>`).join('')}</span></fieldset>`).join('')}
<h2>What a stopped hour costs</h2>
<div class="formgrid"><label>An hour of stopped line, € <input name="eurPerStoppedHour" type="number" min="0" step="10" value="${s.eurPerStoppedHour ?? ''}"></label></div>
<p class="small muted">Lost output, idle people and late orders, in your own figure.</p>
<h2>What the robots replaced</h2>
<div class="formgrid"><label>An hour of that work, € with employer's costs <input name="labourEurPerHour" type="number" min="0" step="0.5" value="${figs.labourEurPerHour ?? ''}" placeholder="32"></label></div>
<p class="small muted">For each robot: how many paid hours it replaces for each hour it runs. Half an hour is 0.5; a full person standing at it is 1.</p>
<div class="formgrid">${state.robots.map(r => { const p = figs.robots?.[r.serial]?.people, x = ran[r.serial]; return `<label>${esc(nameOf(r))} <input name="p_${esc(r.serial)}" type="number" min="0" step="0.05" value="${p ?? ''}" placeholder="0.5" data-ran="${x ? x.h : ''}" data-since="${esc(x?.since || '')}"><span class="small muted pf-ran"></span></label>`; }).join('')}</div>
${state.robots.length ? '' : '<p class="small muted">Robots appear here once their monitor sends data.</p>'}
<p class="row"><button>Save the answers</button></p></form>
<p class="small muted">The rest of the settings are on <a href="#/settings">Settings</a>, and each robot's price on <a href="#/money">Money</a>.</p>`);
  // The working: what the share comes to on the hours the robot really ran.
  const working = i => { const v = +i.value || +i.placeholder; i.nextElementSibling.textContent = i.dataset.ran === '' ? 'No reading from it in the last 7 days.' : `It ran ${h1(+i.dataset.ran)} ${i.dataset.since ? `since its readings began on ${i.dataset.since}` : 'in the last 7 days'}: ${v} is ${num(+i.dataset.ran * v)} paid hours${i.dataset.since ? '' : ' a week'}${i.value ? '' : ', the typical share'}.`; };
  document.querySelectorAll('[data-ran]').forEach(i => { working(i); i.oninput = () => working(i); });
  $('pfSetup').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target), pay = e.target.elements.labourEurPerHour;
    let raw;
    try {
      raw = setupSettings(s, { shifts: shifts.map((_, k) => ({ was: f.get(`was${k}`), name: f.get(`sname${k}`), from: f.get(`sfrom${k}`), to: f.get(`sto${k}`), days: f.getAll(`sday${k}`) })),
        // A labour rate left as shown is not an answer: the saved one stays, and the typical one is not saved as theirs.
        eurPerStoppedHour: f.get('eurPerStoppedHour'), labourEurPerHour: pay.value === pay.defaultValue ? undefined : pay.value,
        people: Object.fromEntries(state.robots.map(r => [r.serial, f.get(`p_${r.serial}`)])), demo: !!state.data.demo }, figs);
    } catch (err) { return say(err.message, true); }
    busy(e.submitter, async () => { await saveSettings(state.data, raw); await logActivity(state.data, 'Saved the money setup answers'); useData(state.data); say('Saved. Every page now uses these.'); setupTab(); document.querySelector('h1')?.focus(); }); };
}

export async function modulePage(arg, sub) {
  if (arg === 'setup') return setupTab();
  const at = location.hash;
  const W = await gather();
  if (location.hash !== at) return;
  if (arg === 'order') return orderPage(W, sub && decodeURIComponent(sub));
  if (arg === 'parts') return partsTab(W);
  if (arg === 'costs') return costsTab(W);
  if (arg === 'next') return nextTab(W);
  return ordersTab(W);
}
