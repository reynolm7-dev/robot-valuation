// Business overview (#/business), the first page of Command: orders that will be late, what waits for a yes, what the robots cost and save,
// what each order leaves, and what money matter comes next. Every figure is another page's, asked for and not worked again.
import { page, pageHead, state, orderPlan, eur, num, words, still, unreadNote } from './app.js';
import { siteInbox, allRows, costsOf } from './command.js';
import { esc } from './api.js';
import { mark } from './marks.js';
import { inboxRead } from './work-page.js';
import { loadRecords } from './records.js';
import { KINDS, own, figures, needsOf } from './needs-profit.js';
import { isLate } from './engine/schedule.js';
import { shareNote } from './engine/costs.js';

const pl = (n, one, many = `${one}s`) => `${words(n)} ${n === 1 ? one : many}`, up = s => s.replace(/^./, c => c.toUpperCase());
export async function businessPage() {
  if (own()) await still(loadRecords(state.data, KINDS));
  const sim = state.data.demo ? '<span class="prov simulated">Simulated</span>' : '';
  if (!state.robots.length) return page(`${pageHead({ title: 'Business overview', lead: 'Costs and orders show here once a robot has sent data.' })}<div class="empty"><b>No robot has sent data yet.</b> <a href="#/connect">Connect a robot</a></div>`, 'business', 'wide');
  const open = orderPlan().S.rows, late = open.filter(isLate), whole = inboxRead.whole(), yes = whole ? siteInbox().approval.length : null, all = allRows(), c = costsOf(all.rows), net = c.labourEur - c.cost;
  const W = figures(), costed = W.orders.filter(o => o.cost != null), next = needsOf(W);
  const lead = [open.length ? late.length ? `${up(words(late.length))} of ${pl(open.length, 'open order')} will be late` : open.length === 1 ? 'The open order is on time' : `All ${pl(open.length, 'open order')} are on time` : 'No order is open', yes == null ? '' : yes ? `${pl(yes, 'thing waits', 'things wait')} for your yes` : 'nothing waits for your yes'].filter(Boolean).join(', and ');
  const fig = (k, v, t, href) => `<a class="kf" data-fig="${k}" href="${href}"><b>${v}</b><span>${t}</span></a>`;
  page(`${pageHead({ title: 'Business overview', lead: `${esc(lead)}.`, status: sim })}
<div class="kfigs biz-figs" role="group" aria-label="Key figures">${fig('orders', open.length ? `${late.length} of ${open.length}` : 'None', open.length ? 'open orders at risk' : 'open orders', '#/orders')}
${fig('yes', yes == null ? '<span class="biz-wait" data-redraw>Looking</span>' : num(yes), 'waiting for your yes', '#/approvals')}
${fig('net', eur(net), 'net saving, 7 days, estimated', '#/financials')}${fig('cost', eur(c.cost), 'cost of the robots, 7 days, estimated', '#/financials')}</div>${unreadNote(all)}${shareNote(c.per) ? `<p class="small muted">${shareNote(c.per)}</p>` : ''}
<div class="biz-two"><section aria-labelledby="bizOrders"><h2 id="bizOrders">What each order leaves</h2>
${costed.length ? `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th scope="col">Order</th><th scope="col" class="n">Price of parts made</th><th scope="col" class="n">Cost so far</th><th scope="col" class="n">Left, at most</th></tr></thead><tbody>${costed.map(o => `<tr><td data-label="Order"><a href="#/profit/order/${encodeURIComponent(o.id)}"><b>${esc(o.name)}</b></a><span class="small muted pf-sub">${o.status === 'done' ? 'Finished' : `${num(o.made)} made so far`}</span></td>
<td class="n" data-label="Price of parts made">${o.revenue == null ? '<span class="muted">No price</span>' : eur(o.revenue)}</td><td class="n" data-label="Cost so far">${eur(o.cost)}</td><td class="n" data-label="Left, at most">${o.left == null ? '<span class="muted">Not known</span>' : o.left < 0 ? `<span class="status watch">${mark('watch')}${eur(-o.left)} short</span>` : eur(o.left)}</td></tr>`).join('')}</tbody></table></div>
${costed.some(o => o.missing.length) ? '<p class="small muted">Not all costs are counted yet, so what is left is the most it could be. <a href="#/profit">See what is missing</a></p>' : ''}` : '<p class="muted">No order can be costed yet. <a href="#/profit">See why</a></p>'}</section>
<section aria-labelledby="bizNext"><h2 id="bizNext">Coming up</h2>${next.length ? `<ul class="rlist biz-next">${next.map(n => `<li>${mark('watch')}<span><a href="${n.href}"><b>${esc(n.title)}</b></a><span class="small muted pf-sub">${esc(n.fact)}</span></span></li>`).join('')}</ul>` : '<p class="muted">No lease, loan or monthly cost needs you.</p>'}</section></div>`, 'business', 'wide');
}
