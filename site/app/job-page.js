// One job, from quote to delivery (#/job/<id>, and then /commercial /engineering /planning /materials /execution /quality /costs /history).
// Every list, map and link opens this one address. It owns no figures: each tab reads what another page keeps and links to it there.
// What nobody recorded says so. The rules are in engine/jobrecord.js (monitor/jobrecord.mjs).
import { page, pageHead, state, jobRows, nameOf, num, dayOf, dataEnd, still, progressBar } from './app.js';
import { gather } from './needs-orders.js';
import { planOf, planTab, badge, doneAct, holdOn, holdText, unknowns, bindActs } from './orders-page.js';
import { drawTimeline, recordHistory, startsAt, removeJobs, shareBox } from './app-pages.js';
import { siteInbox, pressStep } from './command.js';
import { stepHtml } from './work-page.js';
import { loadRecords, recordsOf } from './records.js';
import { loadDrawings } from './drawings.js';
import { loadQuote, start } from './quotes.js';
import { load as prices, figures } from './needs-profit.js';
import { KINDS as MONEY, budgetHref, plannedFor } from './needs-money.js';
import { canPlan } from './plans.js';
import { orderSteps, nameAt } from './stepwork-text.js';
import { nextStep, mayApprove, COSTS_FOR } from './limit.js';
import { findItem } from './engine/inbox.js';
import { STAGES, stageOf, batchesOf } from './engine/jobrecord.js';
import { fiveFigures, committedOf, lostAt, lesson } from './engine/jobmoney.js';
import { euroOf } from './engine/invoice.js';
import { stepsOf, planWith } from './engine/stepwork.js';
import { stillHeld } from './engine/reserve.js';
import { approvedFor } from './engine/drawing.js';
import { partOf } from './engine/stock.js';
import { record, passText } from './engine/quality.js';
import { holdsOf, batchOf } from './engine/holds.js';
import { resolve } from './engine/customers.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const $ = id => document.getElementById(id), enc = encodeURIComponent, link = (id, tab = '') => `#/job/${enc(id)}${tab && `/${tab}`}`, s = (n, one, many = `${one}s`) => n === 1 ? one : many;
const TABS = [['', 'Overview'], ['commercial', 'Commercial'], ['engineering', 'Engineering'], ['planning', 'Planning'], ['materials', 'Materials'], ['execution', 'Execution'], ['quality', 'Quality'], ['costs', 'Costs'], ['history', 'History']];
const NONE = '<span class="muted">Not recorded</span>', UNREAD = '<span class="muted">Could not be read</span>', NOT_KEPT = '<p class="muted">This can\'t be kept on this site yet.</p>';
const andList = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`, euro = v => `${v < 0 ? '−' : ''}€${Math.abs(v).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, hours = v => `${v.toLocaleString('en-IE', { maximumFractionDigits: v < 10 ? 1 : 0 })} h`;
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const facts = rows => `<dl class="hkv od-facts">${rows.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const table = (head, rows) => `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr>${head.map(h => `<th scope="col"${h[0] === '#' ? ' class="n"' : ''}>${h.replace('#', '')}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${head[i][0] === '#' ? ' class="n"' : ''} data-label="${head[i].replace('#', '')}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

const kept = () => canPlan(state.data);
// A kind of record, or null when it could not be read: not known, which is not none.
const read = async (...kinds) => { if (!kept()) return []; try { await loadRecords(state.data, kinds); return kinds.map(k => recordsOf(state.data, k)); } catch { return kinds.map(() => null); } };

export async function jobPage(id, tab = '') {
  const here = location.hash, rec = await planOf();
  const rows = jobRows(), row = rows.find(x => x.job.id === id);
  if (!row) return page(`${pageHead({ back: ['#/jobs', 'All jobs'], title: 'Job not found' })}<p>That job isn't on this site any more. If it was sent, its customer's page still lists it. <a href="#/customers">Customers</a></p>`, 'jobs');
  if (!TABS.some(([k]) => k === tab)) tab = '';
  const [[items, moves], [customers], drawings] = await still(Promise.all([read('item', 'stock-move'), read('customer'), kept() ? loadDrawings(state.data).catch(() => null) : []]));
  const quote = tab === 'commercial' || tab === 'costs' ? await still(quoteOf(row.job)) : null;
  if (tab === 'costs' && kept()) await still(Promise.all([loadRecords(state.data, MONEY).catch(() => { rec.noMoney = true; }), prices(state.data)]));
  if (location.hash !== here) return;
  const X = look(rec, id, { items, moves, customers, drawings, quote });
  const again = () => jobPage(id, tab), frame = body => shell(X, tab, body, again);
  if (tab === 'planning') return planTab(X.g, X.x, frame, again);
  ({ '': overview, commercial, engineering, materials, execution, quality, costs, history })[tab](X, frame, again);
}
// The quote its order came from, at the version that was accepted. why: 'none', 'role' (only an owner or a manager may see prices) or 'unread'.
async function quoteOf(job) {
  if (!job.quote) return { why: 'none' };
  if (!mayApprove()) return { why: 'role' };
  try {
    const q = await loadQuote(state.data, job.quote.id, () => null), body = q?.versions.find(v => v.version === job.quote.version)?.body;
    return body ? { q, body } : { why: 'unread' };
  } catch { return { why: 'unread' }; }
}
// Everything the tabs share, worked out once.
function look(rec, id, more) {
  const g = gather(rec), x = g.rows.find(r => r.job.id === id), { job, p } = x, part = partOf(job, g.parts) || null, plan = state.data.plan;
  // Once it is finished, the plan it was made to: a later one leaves it out.
  const over = job.finished || job.sent, latest = plan?.plans.length ? over && planWith(plan.plans, id) || [...plan.plans].sort((a, b) => b.version - a.version)[0] : null, inPlan = latest?.orders.find(o => o.job === id) || null;
  const steps = inPlan && plan.work ? stepsOf(inPlan, plan.work) : [], hold = holdOn(g, job), stop = steps.find(t => t.state === 'blocked');
  const stage = stageOf({ job, made: p.made, route: !!part?.route?.length, placed: !!job.robot && p.eta != null, released: !!inPlan, begun: steps.some(t => t.now), hold, blocked: !!stop });
  const drawn = job.quote?.drawing ? [{ label: job.quote.drawing, from: 'as quoted' }] : inPlan?.drawings?.length ? inPlan.drawings.map(d => ({ id: d.drawing, label: d.label, from: `released with version ${latest.version} of the plan` })) : part && more.drawings ? approvedFor(more.drawings, part.id).map(d => ({ id: d.drawing, label: d.label, from: 'the approved revision now' })) : [];
  for (const d of drawn) d.id ||= more.drawings?.find(k => k.revisions.some(v => d.label === `${k.number}, revision ${v.rev}`))?.id;
  return { ...more, g, x, job, p, part, plan, latest, inPlan, steps, hold, stop, ended: steps.at(-1)?.state === 'done', stage, drawn, cell: g.cellOf(x), owner: more.customers ? resolve(more.customers).byName?.get(job.customer) || null : null,
    batches: g.unread ? null : batchesOf(id, g.inspections, more.moves || []), checks: g.unread ? null : record(g.inspections, id) };
}
const drawingHtml = X => X.drawn.length ? X.drawn.map(d => `${d.id ? `<a href="#/orders/drawings/${enc(d.id)}">${esc(d.label)}</a>` : esc(d.label)}`).join(', ') : X.drawings === null ? UNREAD : NONE;
const batchHtml = X => X.batches === null ? UNREAD : X.batches.length ? `<a href="#/quality/trace">${esc(X.batches.join(', '))}</a>` : NONE;
const checkHtml = X => X.checks === null ? UNREAD : X.checks.checked ? `<a href="#/quality/order/${enc(X.job.id)}">${esc(passText(X.checks))}</a>` : NONE;

const stageHtml = X => `<span class="jst ${({ 'On hold': 'held', Blocked: 'behind' })[X.stage.stage] || ''}" data-stage="${esc(X.stage.stage)}">${X.stage.under ? mark(X.stage.stage === 'Blocked' ? 'act' : 'watch') : ''}${X.stage.stage}</span>`;
function shell(X, tab, body, again) {
  const { job, p } = X, lateItem = () => findItem(siteInbox(), `order:${job.id}`), item = lateItem();
  // Its next step while it is late. This page is what "Open the order" opens, so the step after that one is the main one here.
  let step = item && nextStep(item, { href: link(job.id) }); if (step?.do === 'open') step = { ...step.more[0], more: step.more.slice(1) };
  const act = job.sent || (p.status !== 'done' && !X.ended) ? null : !job.finished ? ['finish', 'Mark finished'] : X.hold || X.g.unread ? null : ['send', 'Mark sent'];
  const nav = (cls, label) => `<nav class="${cls}" aria-label="${label}">${TABS.map(([k, t]) => `<a href="${link(job.id, k)}"${k === tab ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
  page(`${pageHead({ back: ['#/jobs', 'All jobs'], title: job.name, sub: esc([job.customer, job.ref && `order ${job.ref}`, `${num(p.qty)} parts`, p.due ? `due ${dayOf(p.due)}` : 'no due date'].filter(Boolean).join(', ')), status: `${stageHtml(X)}${state.data.demo ? '<span class="prov simulated">Simulated</span>' : ''}`,
    actions: `<button type="button" class="secondary jb-edit" id="jobDel">Remove</button><button type="button" class="${item || act ? 'secondary ' : ''}jb-edit" id="jobShareBtn">Share with the customer</button>${item ? stepHtml(step, item.id) : act ? `<button type="button" class="jb-edit" data-odact="${act[0]}" data-id="${esc(job.id)}">${act[1]}</button>` : ''}` })}
<div id="jobShare" hidden></div>${nav(`subnav jb-tabs${tab ? ' under' : ''}`, 'Job')}${tab ? `<p class="jb-back"><a href="${link(job.id)}">Overview of this job</a></p>` : ''}
<div class="od-body">${unknowns(X.g)}${body}</div>${tab ? '' : nav('jb-list', 'More about this job')}`, 'jobs');
  $('jobShareBtn').onclick = () => shareBox(job);
  $('jobDel').onclick = () => removeJobs([job], () => { location.hash = '#/jobs'; });
  document.querySelectorAll('#page .phead button[data-next]').forEach(b => b.onclick = async () => { if (await pressStep(lateItem(), b, again)) (document.querySelector('#page .phead .nstep:is(a, button)') || $('jobShareBtn'))?.focus({ preventScroll: true }); });
  bindActs(X.g.rec, again);
}

const END = { reported: 'Reported made', marked: 'Marked finished' };   // how a job ended that its cell did not count in full
// What it waits for, in one line; '' when nothing is known to stop it.
function waits(X) {
  const { hold, stop, stage, p, job } = X;
  if (stage.stage === 'Closed') return '';
  if (hold) return `${mark('watch')} ${holdText(hold)} <a href="#/quality/order/${enc(job.id)}">See the hold</a>`;
  if (stop) return `${mark('act')} Stopped at step ${stop.n}, ${esc(stop.place || nameAt(stop.station))}: ${esc(stop.now.why)}. <a href="#/orders/work/${enc(stop.station)}">Open the step</a>`;
  if (stage.stage === 'Draft') return `It still needs ${[!(+job.qty > 0) && 'a quantity', !job.due && 'a due date', !job.customer && 'a customer'].filter(Boolean).join(' and ')}.`;
  if (stage.stage === 'Made') return job.finished ? 'It is made. It waits to be sent.' : `${p.said ? 'All of it is reported made' : 'Its parts are counted'}. It waits for someone to mark it finished.`;
  if (X.ended) return `Its last step is reported finished, and ${num(p.made)} of ${num(p.qty)} ${p.said ? 'are reported good' : 'are counted'}. Mark it finished if that is all of it.`;
  return p.before ? `${num(p.before)} parts of other orders go first at its cell.` : '';
}
function overview(X, frame) {
  const { job, p, stage, cell } = X, w = waits(X), robot = cell?.r;
  frame(`<ol class="jb-stages" aria-label="Stages">${STAGES.map((t, i) => `<li${i === stage.at ? ' aria-current="step"' : i < stage.at ? ' class="past"' : ''}>${t}</li>`).join('')}</ol>
${w ? `<p>${w}</p>` : ''}
<h2>Progress</h2>${progressBar(p)}<p>${num(p.made)} of ${num(p.qty)} made${p.said === 'reported' ? ', as reported at its last step' : ''}.${p.rate && p.status !== 'done' ? ` ${esc(nameOf(robot))} makes about ${num(p.rate)} a working day, over the last 7 days.` : ''}${p.status === 'behind' && p.need ? ` To make the due date it would need ${num(p.need)} a working day.` : ''}</p>
${facts([['On the plan', badge(p)], ['Due', p.due ? esc(dayOf(p.due)) : 'None'], [p.status === 'done' ? END[p.said] || 'Count reached' : 'Done about', p.eta ? esc(dayOf(p.eta)) : 'Not known'], ['Counted at', robot ? `<a href="#/robot/${enc(robot.serial)}">${esc(nameOf(robot))}</a>` : 'No robot'], ['Starts', job.start ? esc(startsAt(job.start)) : 'Not set']])}
${job.finished || job.sent ? `<p class="od-acts">${job.sent || X.hold ? doneAct(X.g, X.x) : `<span class="small muted">Marked finished ${esc(dayOf(job.finished.at))} by ${esc(job.finished.by)}</span>`}</p>` : ''}
${kept() ? `<h2>Where it came from</h2>${facts([['Drawing', drawingHtml(X)], ['Material batch', batchHtml(X)], ['Checks', checkHtml(X)]])}` : ''}
<p class="small muted">Parts are counted at one cell, so a part that passes two machines is counted once. Two orders running there at once count the same parts.</p>`);
}

const priced = X => mayApprove() ? null : `<p>${COSTS_FOR}</p>`;
function commercial(X, frame) {
  const { job, quote, owner, p } = X, each = quote.body?.each != null ? quote.body.each / 100 : null, none = quote.why === 'unread' ? UNREAD : NONE, from = job.quote && `<a href="#/orders/quotes/${enc(job.quote.id)}">Quote ${num(job.quote.number)}, version ${num(job.quote.version)}</a>`;
  frame(`${facts([['Customer', owner ? `<a href="#/customers/${enc(owner.id)}">${esc(owner.name)}</a>` : esc(job.customer) || NONE], ['Promised date', p.due ? esc(dayOf(p.due)) : 'None'], ['Terms', owner ? esc(owner.terms) || NONE : X.customers === null ? UNREAD : NONE], ['Quote', from && mayApprove() ? from : job.quote ? `Quote ${num(job.quote.number)}, version ${num(job.quote.version)}` : 'Not from a quote'],
    mayApprove() && ['Price each', each != null ? euro(each) : none], mayApprove() && ['Price for the order', each != null ? euro(each * +job.qty) : none]])}
${priced(X) || ''}${quote.why === 'unread' ? '<p>The quote could not be read just now. Reload to try again.</p>' : quote.body && quote.q.versions.length > 1 ? `<p class="small">That quote has ${num(quote.q.versions.length)} versions. This order is from version ${num(job.quote.version)}.</p>` : ''}
${job.customer && !owner && X.customers?.length ? `<p class="small">${esc(job.customer)} is not a customer yet. <a href="#/customers/bring">See names like this</a></p>` : ''}`);
}

// The hours the job was on its cell, as far as the readings go. Its window ends when the last part was counted.
function span(X) {
  const { job, p, cell } = X; if (!cell || !job.start) return null;
  const at = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(job.start) ? job.start : `${job.start}Z`) / 1000, to = p.status === 'done' ? p.eta : dataEnd();
  return at > to ? null : { from: at, to, list: cell.r.hours.filter(h => { const t = Date.parse(h.periodFrom) / 1000; return t + 3600 > at && t < to; }) };
}
function engineering(X, frame) {
  const w = span(X), programs = w ? [...new Set(w.list.flatMap(h => [h.programs?.loaded, ...(h.programs?.changes || []).map(c => c[1])]).filter(Boolean))] : [];
  frame(`<h2>Drawing</h2>${X.drawn.length ? `<ul>${X.drawn.map(d => `<li>${d.id ? `<a href="#/orders/drawings/${enc(d.id)}">${esc(d.label)}</a>` : esc(d.label)}, ${esc(d.from)}</li>`).join('')}</ul>` : `<p>${drawingHtml(X)}</p>`}
<div id="flJob">${kept() ? '' : `<h2>Route and instructions</h2>${NOT_KEPT}`}</div><h2>Programs and fixtures</h2>${facts([[`Programs run on ${esc(X.cell?.name || 'its cell')}`, programs.length ? esc(programs.join(', ')) : NONE], ['Fixtures', NONE]])}<p class="small muted">Programs are the ones the cell had loaded while this job ran. Another job there at the same time may have used them.</p>`);
  import('./flow-page.js').then(m => m.jobFlow($('flJob'), X.job));
}
function materials(X, frame) {
  const { job, part, moves, items, plan } = X;
  if (!kept()) return frame(NOT_KEPT);
  if (!items || !moves) return frame('<p>Stock could not be read just now. Reload to try again.</p>');
  const mine = why => moves.filter(m => m.order === job.id && m.why === why), total = (l, id) => l.filter(m => m.item === id).reduce((n, m) => n + Math.abs(+m.qty || 0), 0), used = mine('used'), waste = mine('waste'), held = plan?.promises.filter(r => r.job === job.id) || [];
  const needs = new Map((part?.material || []).map(m => [m.item, m.qty * (+job.qty || 0)])), ids = [...new Set([...needs.keys(), ...used.map(m => m.item), ...waste.map(m => m.item), ...held.map(r => r.item)])], fix = v => num(Math.round(v * 100) / 100);
  const rows = ids.map(id => { const it = items.find(i => i.id === id), unit = it?.unit || '', wasted = total(waste, id), some = used.some(m => m.item === id);
    return [`<a href="#/stock/item/${enc(id)}"><b>${esc(it?.name || 'An item no longer in Stock')}</b></a>`, needs.has(id) ? `${fix(needs.get(id))} ${esc(unit)}` : NONE, plan ? `${fix(held.filter(r => r.item === id).reduce((n, r) => n + stillHeld(r, moves), 0))} ${esc(unit)}` : UNREAD, `${some ? `${fix(total(used, id))} ${esc(unit)}` : NONE}${wasted ? `<span class="small muted od-sub">and ${fix(wasted)} wasted</span>` : ''}`]; });
  frame(`<h2>Needed, reserved and used</h2>${rows.length ? table(['Material', '#Needed for the order', '#Reserved now', '#Used'], rows) : `<p>${part ? `No material is listed for ${esc(part.name)}.` : `No part is called ${esc(job.name)}, so what it is made of is not known.`} <a href="#/flow/parts">Open parts in Flow</a></p>`}
<h2>Batches</h2><p>${batchHtml(X)}</p><p class="small muted">A batch is listed when a check or a use of material named it for this job.</p>`);
}
function execution(X, frame) {
  const { job, p, inPlan, plan, cell } = X, w = span(X), all = w ? w.list.flatMap(h => [...(h.summary?.stops || []).map(t => ({ at: t.at, kind: t.kind })), ...(h.summary?.programStops || []).map(t => ({ at: t, kind: 'Program stopped' }))]).filter(t => t.at >= w.from && t.at <= w.to).sort((a, b) => b.at - a.at) : [];
  const cost = w ? figures().orders.find(o => o.id === job.id) : null, reports = (plan?.work || []).filter(k => k.job === job.id).sort((a, b) => b.at - a.at), who = [...new Set([...reports.map(k => k.by), job.finished?.by, job.sent?.by].filter(Boolean))];
  frame(`${facts([['Parts made', `${num(p.made)} of ${num(p.qty)}`], ['Started', w ? esc(clock(w.from)) : 'Not yet'], [p.status === 'done' && END[p.said] || 'Last part counted', p.status === 'done' ? esc(clock(p.eta)) : w ? 'Still being made' : NONE], ['Time on the cell', cost?.cost != null ? `${hours(cost.planned)} planned, ${hours(cost.running)} running` : 'Not known'], [`Stops at ${esc(cell?.name || 'its cell')}`, w?.list.length ? num(all.length) : 'Not known'], ['People', who.length ? esc(who.join(', ')) : NONE]])}
${all.length ? `<h2>Latest stops</h2>${table(['When', 'What'], all.slice(0, 6).map(t => [esc(clock(t.at)), esc(t.kind)]))}<p class="small"><a href="#/robot/${enc(cell.serial)}">Every stop at ${esc(cell.name)}</a></p>` : ''}
<h2>Work reported</h2>${inPlan ? orderSteps(inPlan, plan.work, X.hold || false) : `<p>${plan === null ? 'The released plan could not be read just now.' : 'It is not in a released plan, so nobody reports steps for it.'}</p>`}
<p class="small muted">Stops are those of the cell while this job ran there. Another job may have been running too. People are those who reported or marked something, not everyone who worked on it.</p>`);
}
function quality(X, frame) {
  const { checks, g, job, p } = X;
  if (!kept()) return frame(NOT_KEPT);
  if (!checks) return frame('<p>Quality records could not be read just now. Reload to try again.</p>');
  const holds = holdsOf(g.holds, g.inspections, job.id);
  frame(`<h2>Results</h2><p>${esc(passText(checks, p.made))}${checks.scrap ? `, ${num(checks.scrap)} scrapped` : ''}${checks.rework ? `, ${num(checks.rework)} to rework` : ''}${checks.mended ? `, ${num(checks.mended)} reworked` : ''}.</p>
${checks.list.length ? table(['Checked', 'Batch', '#Good', '#Scrap', '#To rework', 'By'], checks.list.map(k => [esc(dayOf(k.at)), esc(k.batch) || NONE, num(k.good || 0), num(k.scrap || 0), num(k.rework || 0), esc(k.by) || NONE])) : ''}<p><a href="#/quality/order/${enc(job.id)}">Open its checks in Quality</a></p>
<h2>Holds</h2>${holds.length ? `<ul>${holds.map(h => `<li>${h.open ? `${mark('watch')} <b>Open</b>` : 'Cleared'}${batchOf(h.about) ? `, batch ${esc(batchOf(h.about))}` : ''}: ${esc(h.why)}<span class="small muted od-sub">${h.open ? `Put on ${h.heldAt ? esc(dayOf(h.heldAt)) : ''} by ${esc(h.heldBy || h.by)}` : `Cleared${h.clearedAt ? ` ${esc(dayOf(h.clearedAt))}` : ''} by ${esc(h.clearedBy)}. ${esc(h.clearedWhy || '')}`}</span></li>`).join('')}</ul>` : '<p>It has not been on hold.</p>'}
<h2>Certificates</h2><p>No certificate is tied to one job yet. <a href="#/quality/certificates">See the factory's certificates</a></p>`);
}

// Five answers side by side, by kind of cost, each with where it comes from and its date. They are never added together: what is committed is not spent yet, and
// what was planned is not what it took.
function costs(X, frame) {
  const { job, quote, p } = X, no = priced(X), W = figures(), none = (v, t) => v == null ? `<span class="muted">${t}</span>` : euro(v);
  if (no) return frame(no);
  if (X.g.rec.noMoney) return frame('<p>Costs could not be read just now. Reload to try again.</p>');
  const o = W.orders.find(k => k.id === job.id), over = X.stage.at >= 6, short = over && p.made < +job.qty, price = o?.price != null ? o.price * (short ? p.made : +job.qty) : null, has = k => recordsOf(state.data, k), day = t => esc(dayOf(t));
  const budget = has('budget').find(b => b.id === `job.${job.id}`), agreed = budget?.state === 'approved' ? budget : null, planned = X.plan === null ? null : plannedFor(job, X.inPlan, W), com = committedOf(job.id, has('purchase'), (X.part?.material || []).map(m => m.item)), invoices = has('invoice'), sold = invoices.filter(x => x.way === 'out' && x.job === job.id);
  const R = fiveFigures({ quote: quote.body || null, budget: agreed?.lines || null, planned, committed: com, cost: o?.cost == null ? null : o, price, over }), T = R.totals, lost = lostAt(job.id, X.plan?.work, X.part, has('item')), learn = lesson(R.rows, over);
  const why = !over ? 'It is not made yet, so what is left of its price is not final.' : price == null ? o?.noPrice ? 'Its price is on a quote that could not be read just now.' : 'It has no price, so there is nothing to compare its costs with.' : R.lacking.length ? `There is no final margin, because ${andList(R.lacking.map(l => l.toLowerCase()))} ${s(R.lacking.length, 'is', 'are')} not recorded.` : o?.cost == null ? o?.why || 'Its cost could not be worked out.' : '';
  const quotedAt = quote.q?.events?.find(e => e.state === 'accepted')?.at, mixed = R.rows.some(r => r.kind === 'labour' && r.actual == null) && R.rows.some(r => r.kind === 'overhead' && r.actual != null), bad = R.over.find(x => !x.kind) || R.over[0];
  // A column with nothing in it is left out of the table, and the list under it says why there is none.
  const cols = [['Quoted', quote.body, r => none(r.quoted, r.asked ? 'Not recorded' : 'Not in it'), none(T.quoted, 'Not complete')], ['Budget', agreed, r => none(r.budget, 'Not in it'), none(T.budget, '')], ['Planned', planned, r => none(r.planned, 'Not known'), none(T.planned, 'Not complete')],
    ['Committed', com.orders.length, r => r.kind === 'material' ? none(com.eur, 'No price on it') : '<span class="muted">None</span>', none(T.committed, 'Not known')], ['Actual', true, r => r.actual == null && r.known ? `At least ${euro(r.known)}` : none(r.actual, r.kind === 'labour' && mixed ? 'In overhead' : 'Not recorded'), T.actual == null && T.known ? `At least ${euro(T.known)}` : none(T.actual, 'Not complete')]].filter(c => c[1]);
  const from = [['Quoted', quote.body ? `<a href="#/orders/quotes/${enc(job.quote.id)}">Quote ${num(job.quote.number)}, version ${num(job.quote.version)}</a>, accepted${quotedAt ? ` ${day(quotedAt)}` : ''}` : quote.why === 'unread' ? 'The quote could not be read just now' : 'It came from no quote'],
    ['Budget', agreed ? `<a href="${budgetHref(budget.id)}">Version ${num(budget.n)}</a>, approved by ${esc(budget.approvedBy)}, ${day(budget.approvedAt)}${budget.next ? '. A new version waits for a yes' : ''}` : budget ? `<a href="${budgetHref(budget.id)}">One waits for a yes</a>` : `None yet. <a href="${budgetHref(`job.${job.id}`)}">Write one</a>`],
    ['Planned', planned ? `Version ${num(X.latest.version)} of the <a href="${link(job.id, 'planning')}">released plan</a>${X.latest.at ? `, ${day(X.latest.at)}` : ''}: its minutes and recipe at your rates now` : X.plan === null ? 'The released plan could not be read just now' : X.inPlan ? 'Its part is not kept in Flow, so its recipe is not known' : 'It is in no released plan'],
    ['Committed', `${com.orders.length ? com.orders.map(q => `<a href="#/stock/buying">${esc(q.name)}</a> ordered from ${esc(q.supplier || 'a supplier')}, still to come`).join('. ') : 'Nothing ordered for this job is still to come'}${com.loose ? `. ${num(com.loose)} open ${s(com.loose, 'order', 'orders')} for its material ${s(com.loose, 'names', 'name')} no job, so ${s(com.loose, 'it is', 'they are')} not here` : ''}`],
    ['Actual', o?.cost == null ? esc(o?.why || 'Its cost could not be worked out') : `Readings and records up to ${day(o.to || W.end)}, for the ${num(o.made)} parts costed so far. <a href="#/profit/order/${enc(job.id)}">How each is worked out</a>`]];
  frame(`<p class="jb-margin">${R.left == null ? esc(why) : `${euro(R.left)} is left of its price, ${Math.round(R.left / price * 100)}%.${R.small.length ? ` Not counted, as small in the quote: ${esc(andList(R.small).toLowerCase())}.` : ''}`}</p>
${bad ? `<p class="small">${mark('watch')} ${bad.kind ? `${esc(R.rows.find(r => r.kind === bad.kind).label)} is` : 'It is'} ${euro(bad.by / 100)} over its budget. <a href="${budgetHref(budget.id)}">See the budget</a></p>` : ''}${quote.why === 'unread' ? '<p>The quote could not be read just now, so what was quoted is not shown.</p>' : ''}
${table(['Cost', ...cols.map(c => `#${c[0]}`)], [...R.rows.map(r => [`<b>${esc(r.label)}</b>`, ...cols.map(c => c[2](r))]), ['<b>All costs</b>', ...cols.map(c => c[3])]])}
<p class="jb-price"><b>Its price:</b> ${price == null ? o?.noPrice ? 'could not be read' : 'none' : `${euro(price)}${short ? `, for the ${num(p.made)} made` : ''}`}.</p>
<p class="small muted">${cols.length > 1 ? 'Each column answers its own question, so they are never added together. ' : ''}${com.orders.length ? 'Goods leave Committed as they come, and are an actual cost once they are used. ' : ''}A cost nobody recorded says so and is not 0.${mixed ? ' Nobody has typed hours at its steps, so its share of the wages is in overhead.' : ''}</p>
<h2>Where each comes from</h2>${facts(from).replace('od-facts', 'od-facts jb-from')}
${o?.missing?.length ? `<h2>Not counted</h2><ul>${o.missing.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
<h2>Scrap and rework</h2><p>${lost ? `${num(lost.scrap)} scrapped, ${num(lost.waiting)} waiting for rework and ${num(lost.mended)} put right, as reported at its steps.${lost.scrap ? ` ${lost.eur == null ? 'What the scrap cost in material is not known.' : `The material in the scrap cost ${euro(lost.eur)}. It is a part of the costs above, not added to them.`}` : ''}` : 'Nothing is reported at its steps, so scrap and rework are not known.'}</p>
<h2>Invoices to the customer</h2><p>${sold.length ? `${sold.map(x => `<a href="#/profit/invoices/${enc(x.id)}">${esc(x.number)}</a>, ${euro(euroOf(x))}, ${x.paid ? 'paid' : 'not paid yet'}`).join('. ')}.${price != null ? ` ${euro(sold.reduce((n, x) => n + euroOf(x), 0))} of its ${euro(price)} price is invoiced.` : ''} ` : 'None yet. '}<a href="#/profit/invoices/${enc(`new.job.${job.id}`)}">Add an invoice</a></p>
${over ? `<h2>For the next quote</h2><p>${learn ? `${esc(learn.label)} ${/ and /.test(learn.label) ? 'were' : 'was'} furthest from the quote${R.rows.some(r => r.quoted != null && r.actual == null && !(r.kind === 'labour' && mixed)) ? ', of what is recorded in full' : ''}: ${euro(learn.actual)} against ${euro(learn.quoted)}, ${euro(Math.abs(learn.diff))} ${learn.diff > 0 ? 'more' : 'less'}.` : quote.body ? 'Nothing that was quoted and recorded came out different.' : 'It came from no quote, so there is nothing to compare.'}</p><p><button type="button" class="secondary jb-edit" id="jobAgain">Write a new quote from this job</button></p>` : ''}`);
  const again = $('jobAgain'); if (again) again.onclick = () => { const each = o?.cost != null && o.made ? o.cost / o.made : null;
    Object.assign(start, { customer: job.customer || null, name: job.name, qty: job.qty, terms: [`Made before as ${job.name}${job.ref ? `, order ${job.ref}` : ''}.`, each != null && `The costs counted came to ${euro(each)} each${o.missing.length ? ', with some not counted' : ''}.`, learn && `${learn.label} ${/ and /.test(learn.label) ? 'were' : 'was'} ${euro(Math.abs(learn.diff))} ${learn.diff > 0 ? 'more' : 'less'} than quoted.`].filter(Boolean).join(' ') }); location.hash = '#/orders/quotes/new'; };
}
function history(X, frame) {
  const { job } = X;
  frame(`${job.quote ? `<p>It began as ${mayApprove() ? `<a href="#/orders/quotes/${enc(job.quote.id)}">quote ${num(job.quote.number)}</a>` : `quote ${num(job.quote.number)}`}, version ${num(job.quote.version)}. ` : '<p>'}${X.inPlan ? `It is in version ${num(X.latest.version)} of the released plan.` : ''}</p><div id="apRec"></div><h2>Timeline</h2><div id="tlBox"></div>`);
  drawTimeline($('tlBox'), `job:${job.id}`); recordHistory($('apRec'), { order: job.id }, true);
}
