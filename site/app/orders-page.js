// Orders (#/orders): when each open order will finish, what a new one would move, the date to promise, which cell can
// take it, and marking an order finished and sent. Late is judged only by orderPlan() (app.js, engine/schedule.js), the
// same plan Jobs, Production and George read; a trial is that plan run again on a changed list, and saves nothing.
// The sums are in engine/orderplan.js (monitor/orderplan.mjs).
import { page, pageHead, state, orderPlan, dataEnd, ppc, eurPart, nameOf, outputRobot, say, ask, busy, words, num, dayOf, myName, $ } from './app.js';
import { saveList } from './data.js';
import { loadRecords } from './records.js';
import { esc } from './api.js';
import { mark } from './marks.js';
import { pace } from './engine/schedule.js';
import { shiftsFor } from './engine/shifts.js';
import { rateFactor } from './engine/sim.js';
import * as O from './engine/orderplan.js';

const view = { sort: 'due', draft: null };
const enc = encodeURIComponent, link = id => `#/orders/${enc(id)}`;
const list = () => state.data.settings.jobs || [];
const s = (n, one, many = `${one}s`) => n === 1 ? one : many;
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const dayName = date => dayOf(Date.parse(`${date}T12:00:00Z`) / 1000);
const mins = m => m >= 10 ? num(m) : m.toFixed(m >= 1 ? 1 : 2);
const hrs = n => `${num(n)} planned ${s(n, 'hour')}`;

// The app's own plan, run on another list (and, for a comparison, with some orders moved to the front). The site is put
// back before anything else can read it, so a trial is never seen elsewhere and never saved.
function planWith(jobs, first = null) {
  const d = state.data, was = d.settings, sim = state.sim;
  d.settings = { ...was, jobs };
  if (first) state.sim = { ...(sim || {}), order: first };
  try { return orderPlan(); } finally { d.settings = was; state.sim = sim; }
}
const book = jobs => planWith(jobs);

// Records other pages own. Read into a copy, so reading them here never stands in for that page's own first read.
async function records() {
  const d = state.data;
  if (!d.demo && !d.keeps) return { part: [], hold: [] };
  const copy = { ...d, records: { ...(d.records || {}) } };
  try { await loadRecords(copy, ['part', 'hold']); } catch { return { part: copy.records.part || [], hold: [], failed: true }; }
  return { part: copy.records.part || [], hold: copy.records.hold || [] };
}

// Everything the views share.
function gather(rec) {
  const now = dataEnd(), cfg = state.site, rows = orderPlan().jobs, factor = rateFactor(state.robots.map(r => r.serial), state.sim);
  const open = rows.filter(x => x.p.status !== 'done' && x.p.status !== 'bad');
  const cells = state.robots.map(r => {
    const P = pace(r.hours, { now, cfg, partsPerCycle: ppc() }), own = shiftsFor(r.hours, cfg), queue = open.filter(x => x.r === r).sort((a, b) => (a.p.eta ?? Infinity) - (b.p.eta ?? Infinity));
    return { serial: r.serial, name: nameOf(r), r, cfg: own, rate: P.rate == null ? null : P.rate * factor, queue,
      free: !queue.length ? now : queue.every(x => x.p.eta != null) ? Math.max(...queue.map(x => x.p.eta)) : null,
      stopped: O.stoppedFor(r.hours, { now, cfg, partsPerCycle: ppc() }) };
  });
  const times = O.measured(rows, { cfg }), daily = new Map();
  const cellOf = x => cells.find(c => c.r === x.r) || null;
  const dailyOf = c => { if (!daily.has(c)) daily.set(c, O.dailyRates(c.r.hours, { now, cfg, partsPerCycle: ppc() })); return daily.get(c); };
  return { now, cfg, rows, open, cells, times, cellOf, dailyOf, factor, parts: rec.part, holds: rec.hold, failed: rec.failed };
}
const ownCell = (g, job) => g.cells.find(c => c.serial === job.robot) || null;
const holdOn = (g, job) => g.holds.find(h => h.about === `order:${job.id}` && h.open) || null;

// "Fri 8 Jan to Tue 12 Jan": the same parts at the slower and faster half of recent days. '' when it is one day.
function steady(g, c) {
  const d = c && g.dailyOf(c);
  return d ? `On half of the last ${d.days} working days it made between ${num(d.low * g.factor)} and ${num(d.high * g.factor)} parts a planned hour.` : 'There are too few working days yet to say how much that rate varies.';
}
function range(g, c, parts) {
  const d = c && g.dailyOf(c);
  if (!d || !(c.rate > 0)) return '';
  const at = rate => O.finishAt(parts, rate * g.factor, { now: g.now, cfg: c.cfg });
  const early = at(Math.max(d.high, c.rate / g.factor)), late = at(Math.min(d.low, c.rate / g.factor));
  if (early == null) return '';
  if (late == null) return `${dayOf(early)} or much later`;
  return dayOf(early) === dayOf(late) ? '' : `${dayOf(early)} to ${dayOf(late)}`;
}

// What would make an order late, or how late it is, in one line.
function marginText(g, x) {
  const m = O.margin(x, { cfg: g.cellOf(x)?.cfg || g.cfg });
  if (x.p.status === 'behind') {
    // The plan's own figures, as Production shows them: how late, and the extra planned hours that would save it.
    const r = x.plan || orderPlan().S.rows.find(y => y.id === x.job.id);
    return r?.lateH ? `Late by ${r.lateH < 24 ? `${Math.max(1, Math.round(r.lateH))} h` : `${(r.lateH / 24).toFixed(1)} days`}${r.extra ? `. ${hrs(r.extra)} more before its date would bring it in` : ''}` : m ? 'Past its date' : 'Its date has passed or nothing is being made';
  }
  if (!m) return '';
  return `${m.spare ? `${hrs(m.spare)} to spare` : 'No planned hour to spare'}${m.falls != null && m.spare ? `, or the rate falling ${Math.floor(m.falls * 100)}%` : ''}`;
}
const badge = p => `<span class="jst ${p.status}">${p.status === 'behind' ? mark('act') : ''}${esc(p.note)}</span>`;

const tabs = at => `<nav class="subnav od-tabs" aria-label="Orders views">${[['', 'In hand'], ['try', 'New order'], ['cells', 'Cells']].map(([k, t]) => `<a href="#/orders${k && `/${k}`}"${k === at ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
const sim = () => state.data.demo ? '<span class="prov simulated">Simulated</span>' : '';
const limits = () => `<p class="small muted od-limits">Parts are counted at one cell from each order's start, so two orders running there at once count the same parts. Public holidays aren't known: any shift day counts as a working day. An order with no cell of its own is counted at ${esc(outputRobot() ? nameOf(outputRobot()) : 'the last cell')}, and can't be measured.</p>`;

// ---- In hand ------------------------------------------------------------------------------------------------------
function leadOf(g) {
  if (!list().length) return 'No orders yet. Add one to see when it will finish and what it leaves room for.';
  if (!g.open.length) return 'No order is waiting to be made.';
  const late = g.open.filter(x => x.p.status === 'behind').sort((a, b) => (a.p.due ?? Infinity) - (b.p.due ?? Infinity));
  if (late.length) return `${words(late.length, true)} of ${words(g.open.length)} open ${s(g.open.length, 'order')} will be late. Start with <a href="${link(late[0].job.id)}">${esc(late[0].job.name)}</a>, due ${esc(dayOf(late[0].p.due))}.`;
  const unseen = g.open.filter(x => x.p.eta == null).length;
  if (unseen) return `${words(unseen, true)} open ${s(unseen, 'order has', 'orders have')} no finish date yet: not enough has been counted to plan ${s(unseen, 'it', 'them')}.`;
  const tight = g.open.map(x => [x, O.margin(x, { cfg: g.cellOf(x)?.cfg || g.cfg })]).filter(([, m]) => m).sort((a, b) => a[1].spare - b[1].spare)[0];
  return `${g.open.length === 1 ? 'The open order is' : `All ${words(g.open.length)} open orders are`} on time.${tight ? ` The closest is <a href="${link(tight[0].job.id)}">${esc(tight[0].job.name)}</a>, with ${hrs(tight[1].spare)} to spare.` : ''}`;
}

const stoppedNotes = g => g.cells.filter(c => c.stopped >= O.STOPPED_AFTER && c.queue.length).map(c => `<div class="banner act od-note">${mark('act')}<p><b>${esc(c.name)} has counted no part in ${hrs(c.stopped)}.</b> ${esc(c.queue.map(x => x.job.name).join(', '))} ${c.queue.length === 1 ? 'is' : 'are'} at risk. <a href="#/orders/cells">See who could take the work</a></p></div>`).join('');

function mainView(g) {
  const rank = x => x.p.status === 'behind' ? 0 : 1;
  const byDue = [...g.open].sort((a, b) => (a.p.due ?? Infinity) - (b.p.due ?? Infinity) || rank(a) - rank(b));
  const best = O.bestPaying(g.open, { parts: g.parts, eurPerPart: eurPart(), rateOf: x => g.cellOf(x)?.rate });
  const can = best.rows.length > 1, paying = can && view.sort === 'pay';
  let shown = byDue, note = '';
  if (paying) {
    const run = planWith(list(), best.ids), after = run.jobs, at = new Map(after.map(x => [x.job.id, { ...x, plan: run.S.rows.find(r => r.id === x.job.id) }]));
    shown = [...best.ids.map(id => at.get(id)), ...byDue.filter(x => !best.ids.includes(x.job.id)).map(x => at.get(x.job.id))];
    const moved = O.slips(g.rows, after), newly = moved.filter(x => x.newlyLate), saved = moved.filter(x => x.saved), was = g.open.filter(x => x.p.status === 'behind').length, is = shown.filter(x => x.p.status === 'behind').length;
    const flat = new Set(best.rows.map(x => x.hour)).size === 1;
    note = `<p class="od-say">${flat ? 'Each pays the same for a planned hour, so the one with most left to earn goes first. ' : ''}${!moved.length ? 'Running them in this order would change no finish date.' : `In this order ${words(is)} ${s(is, 'order is', 'orders are')} late, against ${words(was)} by due date.${newly.length ? ` Newly late: ${esc(newly.map(x => x.name).join(', '))}.` : ''}${saved.length ? ` No longer late: ${esc(saved.map(x => x.name).join(', '))}.` : ''}`} This is a comparison only: Jobs and Production keep the plan by due date.</p>`;
  }
  const payCell = x => { const r = best.rows.find(y => y.id === x.job.id); return r ? `€${num(r.hour)} a planned hour<span class="small muted od-sub">€${num(r.left)} still to make</span>` : '<span class="muted">No price or rate</span>'; };
  const row = x => {
    const c = g.cellOf(x), p = x.p, own = ownCell(g, x.job), rng = p.eta && !paying ? range(g, c, (p.before || 0) + p.left) : '', hold = holdOn(g, x.job);
    return `<tr data-order="${esc(x.job.id)}"><td><a class="reclink" href="${link(x.job.id)}"><b>${esc(x.job.name)}</b></a><span class="small muted od-sub">${esc([x.job.customer, c && `${own ? '' : 'no cell of its own, counted at '}${c.name}`].filter(Boolean).join(', '))}</span></td>
<td class="n">${num(p.left ?? p.qty - p.made)}<span class="small muted od-sub">of ${num(p.qty)}</span></td>
<td>${p.eta ? esc(dayOf(p.eta)) : '<span class="muted">Not known</span>'}${rng ? `<span class="small muted od-sub">${esc(rng)} at recent rates</span>` : ''}</td>
<td>${p.due ? esc(dayOf(p.due)) : '<span class="muted">None</span>'}</td>
<td>${badge(p)}<span class="small muted od-sub">${esc(marginText(g, x))}${hold ? ' On quality hold.' : ''}</span></td>${paying ? `<td>${payCell(x)}</td>` : ''}</tr>`;
  };
  const priceNote = !g.open.length ? '' : best.missing.length ? `<p class="small muted">To rank ${esc(best.missing.join(', '))} by what pays best, ${eurPart() ? 'a cell with a counted rate is needed' : 'set what a part is worth in <a href="#/settings">Settings</a>'}.</p>` : '';
  const done = g.rows.filter(x => x.p.status === 'done'), sent = done.filter(x => x.job.sent), waiting = done.filter(x => !x.job.sent);
  const bad = g.rows.filter(x => x.p.status === 'bad');
  return `${stoppedNotes(g)}
${g.open.length ? `<div class="od-head"><h2>Open orders</h2>${can ? `<div class="seg" role="group" aria-label="Order the list">${[['due', 'By due date'], ['pay', 'Best paying']].map(([k, t]) => `<button type="button" data-odsort="${k}" aria-pressed="${view.sort === k}">${t}</button>`).join('')}</div>` : ''}</div>
${note}<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Order</th><th scope="col" class="n">Left to make</th><th scope="col">Finishes</th><th scope="col">Due</th><th scope="col">On this plan</th>${paying ? '<th scope="col">Pays</th>' : ''}</tr></thead><tbody>${shown.map(row).join('')}</tbody></table></div>${priceNote}` : ''}
${waiting.length ? `<h2>Made, not yet sent</h2><ul class="od-done">${waiting.map(x => doneRow(g, x)).join('')}</ul>` : ''}
${sent.length ? `<details class="od-sent"><summary>${words(sent.length, true)} sent</summary><ul class="od-done">${sent.map(x => doneRow(g, x)).join('')}</ul></details>` : ''}
${bad.length ? `<p class="small muted">${esc(bad.map(x => x.job.name).join(', '))}: no quantity or start, so nothing can be worked out. See <a href="#/jobs">Jobs</a>.</p>` : ''}
${list().length ? limits() : '<p><a class="btn" href="#/orders/try">Try a new order</a></p><p class="small muted">Or bring your open orders in from a file on <a href="#/jobs">Jobs</a>.</p>'}`;
}

// ---- Done and sent ------------------------------------------------------------------------------------------------
function doneAct(g, x) {
  const { job } = x, hold = holdOn(g, job);
  if (job.sent) return `<span class="small muted">Sent ${esc(dayOf(job.sent.at))} by ${esc(job.sent.by)}</span> <button type="button" class="linkbtn" data-odact="unsend" data-id="${esc(job.id)}" aria-label="Undo sent for ${esc(job.name)}">Undo</button>`;
  if (!job.finished) return `<button type="button" class="secondary small" data-odact="finish" data-id="${esc(job.id)}" aria-label="Mark ${esc(job.name)} finished">Mark finished</button>`;
  return `<span class="small muted">Marked finished ${esc(dayOf(job.finished.at))} by ${esc(job.finished.by)}</span> ${hold ? `<span class="small">${mark('watch')}On quality hold: ${esc(hold.why)}. <a href="#/quality">Quality</a></span>` : `<button type="button" class="secondary small" data-odact="send" data-id="${esc(job.id)}" aria-label="Mark ${esc(job.name)} sent">Mark sent</button>`} <button type="button" class="linkbtn" data-odact="unfinish" data-id="${esc(job.id)}" aria-label="Undo finished for ${esc(job.name)}">Undo</button>`;
}
const doneRow = (g, x) => `<li><span><a href="${link(x.job.id)}"><b>${esc(x.job.name)}</b></a><span class="small muted od-sub">${esc([x.job.customer, `${num(x.p.qty)} counted by ${dayOf(x.p.eta)}`].filter(Boolean).join(', '))}</span></span><span class="od-acts">${doneAct(g, x)}</span></li>`;

async function change(id, act) {
  const job = list().find(j => j.id === id);
  if (!job) return;
  const at = Math.floor(Date.now() / 1000), who = { at, by: myName() };
  const next = act === 'finish' ? { ...job, finished: who } : act === 'send' ? { ...job, sent: who } : act === 'unsend' ? (({ sent, ...rest }) => rest)(job) : (({ finished, ...rest }) => rest)(job);
  const note = { finish: `Marked ${job.name} finished`, send: `Marked ${job.name} sent`, unsend: `Took back "sent" on ${job.name}`, unfinish: `Took back "finished" on ${job.name}` }[act];
  await saveList(state.data, 'jobs', list().map(j => j.id === id ? next : j), note.slice(0, 120), `job:${id}`);
  say(`${note}.`);
}

// ---- One order ----------------------------------------------------------------------------------------------------
function orderView(g, id) {
  const x = g.rows.find(r => r.job.id === id);
  if (!x) return page(`${pageHead({ back: ['#/orders', 'All orders'], title: 'Order not found' })}<p>That order isn't on this site any more.</p>`, 'orders');
  const { job, p } = x, c = g.cellOf(x), own = ownCell(g, job), rate = c?.rate, open = p.status !== 'done' && p.status !== 'bad';
  const mine = g.times.find(t => t.serial === c?.serial && t.key === O.partKey(job.name));
  const sent = job.sent ? 'Sent' : job.finished ? 'Marked finished' : '';
  let when = '';
  if (open) {
    const rng = p.eta ? range(g, c, (p.before || 0) + p.left) : '';
    when = `<h2>When it will finish</h2><dl class="hkv od-facts"><dt>Finishes</dt><dd>${p.eta ? esc(clock(p.eta)) : 'Not known'}</dd><dt>Due</dt><dd>${p.due ? esc(dayOf(p.due)) : 'None'}</dd>${rng ? `<dt>At recent rates</dt><dd>${esc(rng)}</dd>` : ''}<dt>Left to make</dt><dd>${num(p.left ?? p.qty - p.made)} of ${num(p.qty)}</dd></dl>
<p>${p.status === 'behind' ? `${esc(marginText(g, x))}.` : p.due && p.eta ? `It turns late after ${esc(marginText(g, x).replace(' to spare', ' stopped'))}.` : p.eta ? 'It has no due date, so it can\'t be late.' : esc(p.note) + '.'}</p>
<h3>How this is worked out</h3><ul class="od-basis">${rate > 0 ? `<li>${esc(c.name)} made ${num(rate)} finished parts a planned hour over the last 7 days, or ${mins(60 / rate)} minutes a part, stops included.</li>` : '<li>No parts counted in the last 7 days, so there is no rate to plan with.</li>'}
<li>${steady(g, c)}</li>
<li>${p.before ? `${num(p.before)} parts of other orders go first at that cell.` : 'No other order goes first at that cell.'} Only planned shift hours count.</li>
${mine ? `<li>Its finished orders there measured ${mins(mine.minutes)} minutes a part.</li>` : ''}</ul>`;
  }
  const cells = open ? O.cellsFor(job.name, { rows: g.rows, cells: g.cells, parts: g.parts, times: g.times, job }) : [];
  const others = cells.filter(k => k.serial !== c?.serial), able = others.filter(k => k.made || k.route);
  const moveRow = k => {
    const moved = O.moveJob(job, { to: k.serial, made: p.made, now: g.now }), after = planWith(list().map(j => j.id === job.id ? moved : j)).jobs;
    const me = after.find(y => y.job.id === job.id).p, moves = O.slips(g.rows, after).filter(y => y.id !== job.id && y.newlyLate);
    return `<tr><td><b>${esc(k.name)}</b>${k.stopped >= O.STOPPED_AFTER ? `<span class="small od-sub">${mark('act')}No part in ${hrs(k.stopped)}</span>` : ''}</td><td>${k.made ? 'Has made it' : k.route ? 'On its route, not yet made' : 'Never made it'}${k.minutes != null ? `<span class="small muted od-sub">${mins(k.minutes)} minutes a part, measured</span>` : ''}</td><td>${k.free ? esc(dayOf(k.free)) : 'Not known'}</td>
<td>${me.eta ? esc(dayOf(me.eta)) : 'Not known'}<span class="small od-sub ${me.status === 'behind' ? '' : 'muted'}">${me.status === 'behind' ? 'Late' : me.eta ? 'On time' : esc(me.note)}${moves.length ? `. Makes ${esc(moves.map(y => y.name).join(', '))} late` : ''}</span></td>
<td><button type="button" class="secondary small" data-odmove="${esc(k.serial)}" aria-label="Move to ${esc(k.name)}">Move here</button></td></tr>`;
  };
  const moveTable = rows => `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Cell</th><th scope="col">This part</th><th scope="col">Free from</th><th scope="col">Would finish</th><th scope="col"><span class="vh">Move</span></th></tr></thead><tbody>${rows.map(moveRow).join('')}</tbody></table></div>`;
  const take = !open || !others.length ? '' : `<h2>Cells that could take it</h2>${able.length ? moveTable(able) : `<p>No other cell has made ${esc(job.name)}${g.parts.length ? ' or is on its route' : ''}.</p>`}
${others.length > able.length ? `<details class="od-more"><summary>${able.length ? 'Other cells' : 'Show the other cells'}</summary><p class="small muted">A date for a cell that has never made this part uses its pace on other work, so check it with the person who sets it up.</p>${moveTable(others.filter(k => !able.includes(k)))}</details>` : ''}`;
  const moved = (job.moved || []).map(m => `${num(m.made)} made earlier at ${g.cells.find(k => k.serial === m.from)?.name || 'another cell'}`).join(', ');
  page(`${pageHead({ back: ['#/orders', 'All orders'], title: job.name, status: `${badge(p)}${sim()}`, sub: esc([job.customer, `${num(p.qty)} parts`, c && `${own ? 'at' : 'no cell of its own, counted at'} ${c.name}`, moved, sent].filter(Boolean).join(', ')) })}
<div class="od-body">${when}${take}
${p.status === 'done' ? `<h2>Done and sent</h2><p>The count reached ${num(p.qty)} on ${esc(clock(p.eta))}.</p><p class="od-acts">${doneAct(g, x)}</p>` : open ? `<h2>Done and sent</h2><p class="muted">It can be marked finished once the count reaches ${num(p.qty)}.</p>` : ''}
<p><a href="#/job/${enc(job.id)}">Open the order on Jobs</a> for its timeline and customer link.</p>${limits()}</div>`, 'orders');
  bindActs(() => orderView(gather({ part: g.parts, hold: g.holds }), id));
  document.querySelectorAll('[data-odmove]').forEach(b => b.onclick = () => busy(b, async () => {
    const to = g.cells.find(k => k.serial === b.dataset.odmove), from = c?.name || 'no cell';
    const text = `Move ${job.name} from ${from} to ${to.name}? ${p.made > 0 ? `The ${num(p.made)} already made stay counted at ${from}, and the order becomes the ${num(p.qty - p.made)} left, counted at ${to.name} from now.` : 'Nothing is made yet, so only the cell changes.'} This changes the plan. Your team moves the work.`;
    if (!await ask(text, 'Move the order', { danger: false })) return;
    await saveList(state.data, 'jobs', list().map(j => j.id === job.id ? O.moveJob(j, { to: to.serial, made: p.made, now: g.now }) : j), `Moved ${job.name} from ${from} to ${to.name}`.slice(0, 120), `job:${job.id}`);
    say(`Moved ${job.name} to ${to.name} on the plan.`); orderView(gather({ part: g.parts, hold: g.holds }), id); $('page').querySelector('h1')?.focus();
  }));
}

function bindActs(redraw) {
  document.querySelectorAll('[data-odact]').forEach(b => b.onclick = () => busy(b, async () => {
    const id = b.dataset.id; await change(id, b.dataset.odact); redraw();
    (document.querySelector(`[data-odact][data-id="${CSS.escape(id)}"]`) || $('page').querySelector('h1'))?.focus();
  }));
}

// ---- A new order: the date to promise, and what it would move ------------------------------------------------------
function knownParts(g) {
  return [...new Map([...g.rows.map(x => x.job.name), ...g.parts.map(p => p.name)].filter(Boolean).map(n => [O.partKey(n), n])).values()];
}
// The cell to offer first: one that has made the part, else one on its route, the soonest free; else where parts are counted.
function bestCell(g, name) {
  const found = O.cellsFor(name, { rows: g.rows, cells: g.cells, parts: g.parts, times: g.times }).find(k => (k.made || k.route) && k.rate > 0);
  return found?.serial || outputRobot()?.serial || '';
}
// No date can be earlier than the one it would finish on with the cell to itself, so the search starts there.
const promiseFor = (g, c, trial) => O.promise(trial, { jobs: list(), book, from: O.finishAt(trial.qty, c.rate, { now: g.now, cfg: c.cfg }) ?? g.now, cfg: c.cfg });
function resultHtml(g, d) {
  const c = g.cells.find(k => k.serial === d.robot), trial = O.trialOrder({ name: d.name, qty: d.qty, robot: d.robot, now: g.now });
  if (!c || !(c.rate > 0)) return `<div class="od-result" role="status"><p><b>No date can be given.</b> ${esc(c ? c.name : 'This cell')} has counted no parts in the last 7 days, so there is no rate to plan with. Try another cell.</p></div>`;
  const p = promiseFor(g, c, trial);
  const cells = O.cellsFor(d.name, { rows: g.rows, cells: g.cells, parts: g.parts, times: g.times }), me = cells.find(k => k.serial === c.serial);
  const want = d.due || p?.date;
  const run = first => { const after = planWith([{ ...trial, due: want }, ...list()], first ? ['trial'] : null); return { after, me: after.jobs.find(x => x.job.id === 'trial').p, moves: O.slips(g.rows, after.jobs) }; };
  const moveList = moves => moves.length ? `<ul class="od-slips">${moves.map(m => `<li>${m.newlyLate ? mark('act') : '<i></i>'}<span><b>${esc(m.name)}</b> ${m.was ? esc(dayOf(m.was)) : 'no date'} becomes ${m.now ? esc(dayOf(m.now)) : 'no date'}${m.newlyLate ? ', now late' : m.saved ? ', no longer late' : m.late ? ', still late' : ', still on time'}</span></li>`).join('')}</ul>` : '<p>No other order\'s finish date moves.</p>';
  let asked = '';
  if (d.due) {
    const a = run(false), b = run(true), onTime = x => x.me.eta != null && x.me.status !== 'behind';
    asked = `<h3>For ${esc(dayName(d.due))}</h3><p>${a.me.eta ? `It would finish ${esc(dayOf(a.me.eta))}, ${onTime(a) ? 'in time' : 'too late'}.` : 'It would not fit the plan.'}</p>${moveList(a.moves)}
${b.me.eta !== a.me.eta ? `<h3>If your team ran it first</h3><p>It would finish ${b.me.eta ? esc(dayOf(b.me.eta)) : 'outside the plan'}, ${onTime(b) ? 'in time' : 'too late'}. Saving does not do this: the plan keeps started orders first, then due date.</p>${moveList(b.moves)}` : ''}`;
  }
  const d2 = g.dailyOf(c), parts = (p?.before || 0) + d.qty;
  const rates = p ? [c.rate, me?.minutes ? 60 / me.minutes : null, d2 ? d2.low * g.factor : null, d2 ? d2.high * g.factor : null].filter(r => r > 0) : [];
  const ends = rates.map(r => O.finishAt(parts, r, { now: g.now, cfg: c.cfg })), lo = ends.filter(v => v != null).sort((a, b) => a - b);
  const span = lo.length && (dayOf(lo[0]) !== dayOf(lo.at(-1)) || ends.includes(null)) ? `${dayOf(lo[0])} to ${ends.includes(null) ? 'much later' : dayOf(lo.at(-1))}` : '';
  return `<div class="od-result" role="status">${p ? `<p class="od-promise">Date to promise <b>${esc(dayName(p.date))}</b></p><p>The plan would finish it ${esc(clock(p.eta))}, and no other order turns late.</p>` : '<p class="od-promise"><b>No date in the next 120 days keeps every order on time.</b></p>'}
${p ? `<h3>How this is worked out</h3><ul class="od-basis"><li>${esc(c.name)} made ${num(c.rate)} finished parts a planned hour over the last 7 days, or ${mins(60 / c.rate)} minutes a part.</li>
<li>${p.before ? `${num(p.before)} parts of other orders are ahead of it.` : 'Nothing is ahead of it.'} With its ${num(d.qty)}, that is ${hrs(Math.ceil(parts / c.rate))}.</li>
<li>${me?.made ? me.minutes ? `Its finished orders here measured ${mins(me.minutes)} minutes a part.` : `${esc(c.name)} has made it, but no finished order measures it yet.` : `${esc(c.name)} has never made it: this uses its pace on other work.`}</li>
<li>${steady(g, c)}</li>
${span ? `<li>At slower and faster recent rates it finishes between ${esc(span)}.</li>` : ''}</ul>` : ''}${asked}
${want ? `<div class="od-save"><button type="button" id="odSave">Save the order</button><p class="small muted">Nothing is saved yet. Saving adds it to your orders, due ${esc(dayName(want))}.</p></div>` : ''}</div>`;
}

function tryView(g) {
  const d = view.draft, robot = d?.robot || outputRobot()?.serial || '';
  return `<div class="od-body"><h2>Try a new order</h2><p class="muted">See the date to promise and what it would move. Nothing changes until you save it.</p>
<form id="odForm" class="jobform">
<label>Part <input name="name" required maxlength="60" list="odParts" value="${esc(d?.name || '')}" autocomplete="off"></label>
<label>Quantity <input name="qty" type="number" min="1" max="10000000" required value="${d?.qty || ''}"></label>
<label>Cell <select name="robot">${g.cells.map(k => `<option value="${esc(k.serial)}"${k.serial === robot ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>
<label>Wanted by, if asked <input name="due" type="date" min="${new Date(g.now * 1000).toLocaleDateString('sv-SE', { timeZone: g.cfg.timezone })}" value="${esc(d?.due || '')}"></label>
<label>Customer or order <input name="customer" maxlength="60" value="${esc(d?.customer || '')}"></label>
<div class="jobbtn"><button type="submit"${d ? ' class="secondary"' : ''}>See the date</button></div></form>
<datalist id="odParts">${knownParts(g).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
<div id="odOut">${d ? resultHtml(g, d) : ''}</div>
${d ? `<h3>Cells for this part</h3><div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Cell</th><th scope="col">This part</th><th scope="col">Free from</th></tr></thead><tbody>${O.cellsFor(d.name, { rows: g.rows, cells: g.cells, parts: g.parts, times: g.times }).map(k => `<tr><td><b>${esc(k.name)}</b></td><td>${k.made ? 'Has made it' : k.route ? 'On its route, not yet made' : 'Never made it'}${k.minutes != null ? `<span class="small muted od-sub">${mins(k.minutes)} minutes a part, measured</span>` : ''}</td><td>${k.free ? esc(dayOf(k.free)) : 'Not known'}</td></tr>`).join('')}</tbody></table></div>` : ''}
${limits()}</div>`;
}

function bindTry(g) {
  const form = $('odForm');
  if (!form) return;
  let chosen = !!view.draft;
  form.robot.onchange = () => { chosen = true; };
  form.name.onchange = () => { if (!chosen) form.robot.value = bestCell(g, form.name.value); };
  const draw = focus => { page(`${head(g, 'try')}${tryView(g)}`, 'orders'); bindTry(g); if (focus) { const out = $('odOut'); out.tabIndex = -1; out.focus({ preventScroll: true }); out.scrollIntoView({ block: 'nearest' }); } };
  form.onsubmit = e => { e.preventDefault(); const f = new FormData(form), name = String(f.get('name')).trim().slice(0, 60), qty = Math.round(+f.get('qty'));
    if (!name || !(qty > 0)) return say('Enter a part and a quantity above 0.', true);
    view.draft = { name, qty, robot: String(f.get('robot') || outputRobot()?.serial || ''), due: String(f.get('due') || ''), customer: String(f.get('customer') || '').trim().slice(0, 60) }; draw(true); };
  const save = $('odSave');
  if (save) save.onclick = () => busy(save, async () => {
    const d = view.draft, c = g.cells.find(k => k.serial === d.robot), trial = O.trialOrder({ name: d.name, qty: d.qty, robot: d.robot, now: g.now });
    const due = d.due || promiseFor(g, c, trial)?.date;
    // Counting starts at its turn in the plan, so the parts of the order ahead of it aren't counted for it too.
    const start = planWith([{ ...trial, due }, ...list()]).S.rows.find(r => r.id === 'trial')?.start ?? g.now;
    const job = { id: `j${Date.now().toString(36)}`, name: d.name, customer: d.customer, qty: d.qty, robot: d.robot, start: `${new Date(start * 1000).toISOString().slice(0, 16)}Z`, due };
    const next = O.addOrder(list(), job, j => g.rows.some(x => x.job === j && x.p.status === 'done'));
    if (!next) return say('There are 30 open orders, the most Halberd keeps. Remove one on Jobs first.', true);
    await saveList(state.data, 'jobs', next, `Added job ${job.name}, ${job.qty} parts`.slice(0, 120), `job:${job.id}`);
    view.draft = null; say(`Added ${job.name}. Parts are counted from ${clock(start)}.`); location.hash = link(job.id);
  });
}

// ---- Cells and rates ----------------------------------------------------------------------------------------------
function cellsView(g) {
  const one = c => {
    const times = g.times.filter(t => t.serial === c.serial);
    return `<section class="od-cell"><h2>${esc(c.name)}</h2>
<p>${c.rate > 0 ? `${num(c.rate)} finished parts a planned hour over the last 7 days, or ${mins(60 / c.rate)} minutes a part.` : 'No parts counted in the last 7 days, so nothing can be planned here.'} ${c.queue.length ? c.free ? `Free from ${esc(clock(c.free))}.` : 'When it is free is not known.' : 'No open order, so it is free now.'}</p>
${c.stopped >= O.STOPPED_AFTER ? `<p class="od-stop">${mark('act')}No part counted in ${hrs(c.stopped)}.</p>` : ''}
${c.queue.length ? `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Order here</th><th scope="col">Finishes</th><th scope="col">If this cell stops</th><th scope="col"><span class="vh">Move</span></th></tr></thead><tbody>${c.queue.map(x => { const m = O.margin(x, { cfg: c.cfg });
      return `<tr><td><b>${esc(x.job.name)}</b><span class="small muted od-sub">${esc(x.job.customer || '')}</span></td><td>${x.p.eta ? esc(dayOf(x.p.eta)) : 'Not known'}</td><td>${x.p.status === 'behind' ? 'Already late' : m ? m.spare ? `Late after ${hrs(m.spare)} stopped` : 'Late at once' : x.p.due ? 'Not known' : 'No due date'}</td><td><a href="${link(x.job.id)}">Who could take it</a></td></tr>`; }).join('')}</tbody></table></div>` : ''}
${times.length ? `<h3>Measured from finished orders</h3><div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Part</th><th scope="col" class="n">Minutes a part</th><th scope="col">From</th></tr></thead><tbody>${times.map(t => `<tr><td><b>${esc(t.part)}</b></td><td class="n">${mins(t.minutes)}${t.orders > 1 ? `<span class="small muted od-sub">${mins(t.low)} to ${mins(t.high)}</span>` : ''}</td><td>${t.orders} finished ${s(t.orders, 'order')}, ${num(t.parts)} parts${t.overlap ? '<span class="small muted od-sub">Another order ran there at the same time, so the true figure is higher</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">No finished order of its own to measure from yet.</p>'}</section>`;
  };
  const busyFirst = [...g.cells].sort((a, b) => b.queue.length - a.queue.length);
  return `<div class="od-body">${busyFirst.map(one).join('') || '<p>No cell has sent data yet. <a href="#/connect">Connect a robot</a>.</p>'}
<p class="small muted">Measured minutes are planned shift time from an order's start to its last part, over its quantity, so stops and waiting are in them.</p>${limits()}</div>`;
}

function head(g, at) {
  const lead = at === '' ? leadOf(g) : '';
  return `${pageHead({ title: 'Orders', status: sim(), lead })}${tabs(at)}${g.failed ? '<p class="small">Parts and holds could not be read just now, so neither is shown.</p>' : ''}`;
}

export async function modulePage(arg) {
  const rec = await records();
  if (!location.hash.startsWith('#/orders')) return;
  const g = gather(rec);
  if (arg && arg !== 'try' && arg !== 'cells') return orderView(g, arg);
  const at = arg || '';
  page(`${head(g, at)}${at === 'try' ? tryView(g) : at === 'cells' ? cellsView(g) : mainView(g)}`, 'orders');
  if (at === 'try') return bindTry(g);
  const redraw = () => modulePage(arg);
  bindActs(redraw);
  document.querySelectorAll('[data-odsort]').forEach(b => b.onclick = async () => { view.sort = b.dataset.odsort; await redraw(); document.querySelector(`[data-odsort="${view.sort}"]`)?.focus(); });
}
