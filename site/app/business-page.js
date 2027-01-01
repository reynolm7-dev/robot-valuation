// Business overview (#/business), the first page of Command: orders that will be late, what waits for a yes, what the robots cost and save,
// what each order leaves, and what money matter comes next. Every figure is another page's, asked for and not worked again.
import { page, pageHead, state, orderPlan, eur, num, still, unreadNote } from './app.js';
import { siteInbox, allRows, costsOf } from './command.js';
import { leadHtml, missedNote, looking } from './overview-head.js';
import { esc } from './api.js';
import { mark } from './marks.js';
import { inboxRead } from './work-page.js';
import { loadRecords } from './records.js';
import { KINDS, own, load, figures, needsOf } from './needs-profit.js';
import { UNSEEN } from './engine/profit.js';
import { seesCosts, COSTS_FOR } from './limit.js';
import { isLate } from './engine/schedule.js';
import { shareNote, shownSaving } from './engine/costs.js';
import { moneyLead } from './engine/lead.js';

const FEW = 8;   // orders listed here; Order profit has them all
export async function businessPage() {
  if (own()) await still(Promise.all([loadRecords(state.data, KINDS), load(state.data)]));
  const sim = state.data.demo ? '<span class="prov simulated">Simulated</span>' : '';
  if (!state.robots.length) return page(`${pageHead({ title: 'Business overview', lead: 'Costs and orders show here once a robot has sent data.' })}<div class="empty"><b>No robot has sent data yet.</b> <a href="#/connect">Connect a robot</a></div>`, 'business', 'wide');
  const open = orderPlan().S.rows, late = open.filter(isLate).sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity)), box = siteInbox(), whole = inboxRead.whole(), yes = whole ? box.approval.length : null, missed = whole ? box.missed : [], all = allRows(), c = costsOf(all.rows), net = shownSaving(c);
  const W = figures(), costed = W.orders.filter(o => o.cost != null).sort((a, b) => (a.status === 'done') - (b.status === 'done')), next = needsOf(W);
  const lead = leadHtml(moneyLead({ open: open.length, late: late.map(o => ({ name: o.name, href: `#/job/${encodeURIComponent(o.id)}` })), yes, missed })), shown = costed.slice(0, FEW);
  const fig = (k, v, t, href, cls = '') => `<a class="kf${cls}" data-fig="${k}" href="${href}"><b>${v}</b><span>${t}</span></a>`;
  page(`${pageHead({ title: 'Business overview', lead, status: sim })}${missedNote(missed)}
<div class="kfigs biz-figs" role="group" aria-label="Key figures">${fig('orders', open.length ? `${late.length} of ${open.length}` : 'None', open.length ? 'open orders at risk' : 'open orders', '#/orders', late.length ? ' biz-first act' : ' biz-first')}
${fig('yes', yes == null ? looking : !yes && missed.length ? 'Not known' : num(yes), yes && missed.length ? 'or more waiting for your yes' : 'waiting for your yes', '#/approvals', ' biz-first')}
${fig('net', eur(net), 'net saving, 7 days, estimated', '#/financials')}${fig('cost', eur(c.cost), 'cost of the robots, 7 days, estimated', '#/financials')}</div>${unreadNote(all)}${shareNote(c.per) ? `<p class="small muted">${shareNote(c.per).replace('on Money', 'on <a href="#/money">Prices</a>')}</p>` : ''}
${!seesCosts() ? `<section aria-labelledby="bizOrders"><h2 id="bizOrders">What each order leaves</h2><p>${COSTS_FOR}</p></section>` : `<div class="biz-two"><section aria-labelledby="bizOrders"><h2 id="bizOrders">What each order leaves</h2>
${costed.length ? `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th scope="col">Order</th><th scope="col" class="n">Price of parts made</th><th scope="col" class="n">Cost so far</th><th scope="col" class="n">Left, at most</th></tr></thead><tbody>${shown.map(o => `<tr><td data-label="Order"><a href="#/profit/order/${encodeURIComponent(o.id)}"><b>${esc(o.name)}</b></a><span class="small muted pf-sub">${o.status === 'done' ? 'Finished' : `${num(o.made)} made so far`}</span></td>
<td class="n" data-label="Price of parts made">${o.revenue == null ? `<span class="muted">${UNSEEN[o.noPrice] || 'No price'}</span>` : eur(o.revenue)}</td><td class="n" data-label="Cost so far">${eur(o.cost)}</td><td class="n" data-label="Left, at most">${o.left == null ? '<span class="muted">Not known</span>' : o.left < 0 ? `<span class="status watch">${mark('watch')}${eur(-o.left)} short</span>` : eur(o.left)}</td></tr>`).join('')}</tbody></table></div>${costed.length > FEW ? `<p class="small"><a href="#/profit">See all ${num(costed.length)} orders</a></p>` : ''}
${costed.some(o => o.missing.length) ? '<p class="small muted">Not all costs are counted yet, so what is left is the most it could be. <a href="#/profit">See what is missing</a></p>' : ''}` : '<p class="muted">No order can be costed yet. <a href="#/profit">See why</a></p>'}</section>
<section aria-labelledby="bizNext"><h2 id="bizNext">Coming up</h2>${next.length ? `<ul class="rlist biz-next">${next.map(n => `<li>${mark('watch')}<span><a href="${n.href}"><b>${esc(n.title)}</b></a><span class="small muted pf-sub">${esc(n.fact)}</span></span></li>`).join('')}</ul>` : '<p class="muted">No lease, loan or monthly cost needs you.</p>'}</section></div>`}`, 'business', 'wide');
}
