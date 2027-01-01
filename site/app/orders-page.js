// Orders (#/orders): when each open order will finish, what a new one would move, the date to promise, which cell can
// take it, and marking an order finished and sent. Late is judged only by orderPlan() (app.js, engine/schedule.js), the
// same plan Jobs, Production and George read; a trial is that plan run again on a changed list, and saves nothing.
// The sums are in engine/orderplan.js (monitor/orderplan.mjs).
import { page, pageHead, state, orderPlan, eurPart, nameOf, outputRobot, say, ask, busy, words, num, dayOf, myName, tlNow, $, still, Moved } from './app.js';
import { saveList } from './data.js';
import { freshRecords, loadRecords, recordsOf } from './records.js';
import { esc } from './api.js';
import { mark } from './marks.js';
import { tooLate } from './engine/schedule.js';
import { onFactoryClock } from './engine/business.js';
import { record, passText } from './engine/quality.js';
import * as O from './engine/orderplan.js';
import { resolve } from './engine/customers.js';
import { gather, today } from './needs-orders.js';
import { canPlan, loadPlan } from './plans.js';
import { orderSteps } from './stepwork-text.js';

const view = { draft: null };
const enc = encodeURIComponent, link = id => `#/orders/${enc(id)}`;
const list = () => state.data.settings.jobs || [];
const s = (n, one, many = `${one}s`) => n === 1 ? one : many;
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const dayName = date => dayOf(Date.parse(`${date}T12:00:00Z`) / 1000);
const mins = m => m >= 10 ? num(m) : m.toFixed(m >= 1 ? 1 : 2);
const hrs = n => `${num(n)} planned ${s(n, 'hour')}`;
// A moment as a date and time box shows it, on the factory's clock.
const boxTime = t => new Date(t * 1000).toLocaleString('sv-SE', { timeZone: state.site.timezone }).slice(0, 16).replace(' ', 'T');
const firstReading = r => Math.min(...r.hours.map(h => Date.parse(h.periodFrom) / 1000));

// The app's own plan, run on another list (and, for a comparison, with some orders moved to the front). The site's own list
// is never touched, so a trial is never seen elsewhere and never saved.
const planWith = (jobs, first = null) => orderPlan({ jobs, first });
const book = jobs => planWith(jobs);

// Records other pages own (Quality's and Stock's), read again each time: a hold put on since is on every page at once. A kind that
// can't be read comes back null: unknown, which is not none.
async function records() {
  const d = state.data;
  if (!d.demo && !d.keeps) return { part: [], hold: [], inspection: [] };
  const read = (...kinds) => freshRecords(d, kinds).then(() => kinds.map(k => recordsOf(d, k))).catch(() => kinds.map(() => null));
  const [[part], [hold, inspection]] = await Promise.all([read('part'), read('hold', 'inspection')]);
  return { part, hold, inspection };
}

const ownCell = (g, job) => g.cells.find(c => c.serial === job.robot) || null;
const holdSays = h => `On quality hold${h.batch ? `, batch ${h.batch}` : ''}: ${String(h.why).replace(/\.$/, '')}.`, holdText = h => esc(holdSays(h)), UNREAD = 'Holds could not be read, so it can\'t be marked sent.';
const holdOn = (g, job) => { const b = O.sendBlock(job.id, g); return b?.why ? b : null; };
// What this page could not read or has not heard, said above everything it works out.
function unknowns(g) {
  const out = [];
  if (g.unread) out.push('Quality holds could not be read just now, so no order can be marked sent. Reload to try again.');
  if (g.rec.part === null) out.push('Parts could not be read just now, so their prices and routes are not shown.');
  for (const c of g.cells) if (c.silent) out.push(`No readings from ${c.name} since ${clock(c.last)}, so whether it is running is not known. Its dates are worked out from the readings up to then.`);
  return out.map(t => `<p class="small od-unknown">${esc(t)}</p>`).join('');
}
// An order that started before the readings held here: parts made before them are not counted.
function shortCount(g, x) {
  const c = g.cellOf(x);
  if (state.data.demo || !c || !c.r.hours.length) return '';
  const first = firstReading(c.r), start = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(x.job.start) ? x.job.start : `${x.job.start}Z`) / 1000;
  return start < first ? `<p class="small">Readings here go back to ${esc(dayOf(first))}. Parts made before then are not in this count.</p>` : '';
}
// What a cell has made a planned hour, and what the plan uses instead when the demo's controls have slowed the line.
function rateText(g, c) {
  if (!c) return 'No cell to plan with.';
  if (c.real == null) return `There are no readings from ${esc(c.name)} in planned hours of the last 7 days, so there is no rate to plan with.`;
  if (!(c.real > 0)) return `${esc(c.name)} counted no parts in the last 7 days, so there is no rate to plan with.`;
  const made = `${esc(c.name)} made ${num(c.real)} finished parts a planned hour ${firstReading(c.r) > c.last - 7 * 86400 ? `since its first reading, ${esc(clock(firstReading(c.r)))}` : 'over the last 7 days'}, or ${mins(60 / c.real)} minutes a part, stops included.`;
  return g.factor === 1 ? made : `${made} ${g.factor ? `The demo's controls have the line at ${Math.round(g.factor * 100)}% of that pace, and the plan uses it.` : "The demo's controls have the line stopped, so the plan makes nothing."}`;
}

// "Fri 8 Jan to Tue 12 Jan": the same parts at the slower and faster half of recent days. '' when it is one day.
function steady(g, c) {
  const d = c && g.dailyOf(c);
  return d ? `On half of the last ${d.days} working days it made between ${num(d.low)} and ${num(d.high)} parts a planned hour.` : 'There are too few working days yet to say how much that rate varies.';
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
    if (r && x.p.from > g.now && tooLate(r)) return 'Late: it can\'t start before its due date';
    return r?.lateH ? `Late by ${r.lateH < 24 ? `${Math.max(1, Math.round(r.lateH))} h` : `${(r.lateH / 24).toFixed(1)} days`}${r.extra ? `. ${hrs(r.extra)} more before its date would bring it in` : ''}` : m ? 'Past its date' : 'Its date has passed or nothing is being made';
  }
  if (!m) return '';
  return `${m.spare ? `${hrs(m.spare)} to spare` : 'No planned hour to spare'}${m.falls != null && m.spare && !(x.p.from > g.now) ? `, or the rate falling ${Math.floor(m.falls * 100)}%` : ''}`;
}
const badge = p => `<span class="jst ${p.status}">${p.status === 'behind' ? mark('act') : ''}${esc(p.note)}</span>`;

// With the four workspaces, Quotes and Planning are pages of the Work menu, so they leave these tabs and carry their own names.
const OWN = __WORKSPACES__ ? { quotes: 'Quotes', plan: 'Planning' } : {}, titleOf = at => OWN[at] || 'Orders';
const tabs = at => OWN[at] ? '' : `<nav class="subnav od-tabs" aria-label="Orders views">${[['', 'In hand'], ['try', 'New order'], ['cells', 'Cells'], ...(canPlan(state.data) ? [['plan', 'Plan'], ['work', 'Work'], ['quotes', 'Quotes'], ['drawings', 'Drawings']] : [])].filter(([k]) => !OWN[k]).map(([k, t]) => `<a href="#/orders${k && `/${k}`}"${k === at ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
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
  const dated = g.open.filter(x => x.p.due != null).length, none = g.open.length - dated;
  if (!dated) return `${words(g.open.length, true)} open ${s(g.open.length, 'order has', 'orders have')} no due date, so none can be late.`;
  return `${none ? `${words(dated, true)} open ${s(dated, 'order with a date is', 'orders with a date are')}` : g.open.length === 1 ? 'The open order is' : `All ${words(g.open.length)} open orders are`} on time.${none ? ` ${words(none, true)} ${s(none, 'has', 'have')} no date.` : ''}${tight ? ` The closest is <a href="${link(tight[0].job.id)}">${esc(tight[0].job.name)}</a>, with ${hrs(tight[1].spare)} to spare.` : ''}`;
}

const stoppedNotes = g => g.cells.filter(c => c.stopped >= O.STOPPED_AFTER && c.queue.length).map(c => `<div class="banner act od-note">${mark('act')}<p><b>${esc(c.name)} has counted no part in ${hrs(c.stopped)}.</b> ${esc(c.queue.map(x => x.job.name).join(', '))} ${c.queue.length === 1 ? 'is' : 'are'} at risk.</p><a class="btn secondary small" href="#/orders/cells">See who could take it</a></div>`).join('');

function mainView(g, sort) {
  const rank = x => x.p.status === 'behind' ? 0 : 1;
  const byDue = [...g.open].sort((a, b) => (a.p.due ?? Infinity) - (b.p.due ?? Infinity) || rank(a) - rank(b));
  const best = O.bestPaying(g.open, { parts: g.parts, eurPerPart: eurPart(), rateOf: x => g.cellOf(x)?.rate });
  // Best paying is a what-if order of work: each row keeps the plan's own finish and status, and says beside them what
  // running in this order would do.
  const can = best.rows.length > 1, paying = can && sort === 'pay';
  let shown = byDue, note = '', ifRun = new Map();
  if (paying) {
    const after = planWith(list(), best.ids).jobs;
    ifRun = new Map(after.map(x => [x.job.id, x.p]));
    const at = new Map(byDue.map(x => [x.job.id, x]));
    shown = [...best.ids.map(id => at.get(id)), ...byDue.filter(x => !best.ids.includes(x.job.id))];
    const moved = O.slips(g.rows, after), newly = moved.filter(x => x.newlyLate), saved = moved.filter(x => x.saved), was = g.open.filter(x => x.p.status === 'behind').length, is = after.filter(x => x.p.status === 'behind').length;
    const flat = new Set(best.rows.map(x => x.hour)).size === 1;
    note = `<p class="od-say">${flat ? 'Each pays the same for a planned hour, so the one with most left to earn goes first. ' : ''}${!moved.length ? 'Running them in this order would change no finish date.' : `Run in this order, ${words(is)} would finish after ${s(is, 'its', 'their')} date, against ${words(was)} on the plan.${newly.length ? ` ${esc(newly.map(x => x.name).join(', '))} would miss ${newly.length === 1 ? 'its' : 'their'} date.` : ''}${saved.length ? ` ${esc(saved.map(x => x.name).join(', '))} would make ${saved.length === 1 ? 'its' : 'their'} date.` : ''}`} This is a what-if: Jobs, Production and the status here stay by due date.</p>`;
  }
  const payCell = x => { const r = best.rows.find(y => y.id === x.job.id), w = ifRun.get(x.job.id); if (!r) return '<span class="muted">No price or rate</span>';
    return `${best.ids.indexOf(x.job.id) + 1}. ${w?.eta ? `Finishes ${esc(dayOf(w.eta))}${w.due ? w.status === 'behind' ? ', after its date' : ', by its date' : ''}` : 'No finish date'}<span class="small muted od-sub">€${num(r.hour)} a planned hour, €${num(r.left)} still to make</span>`; };
  const row = x => {
    const c = g.cellOf(x), p = x.p, own = ownCell(g, x.job), rng = p.eta && !(p.from > g.now) ? range(g, c, (p.before || 0) + p.left) : '', hold = holdOn(g, x.job);
    return `<tr data-order="${esc(x.job.id)}"><td><a class="reclink" href="${link(x.job.id)}"><b>${esc(x.job.name)}</b></a><span class="small muted od-sub">${esc([x.job.customer, c && `${own ? '' : 'no cell of its own, counted at '}${c.name}`].filter(Boolean).join(', '))}</span></td>
<td class="n">${num(p.left ?? p.qty - p.made)}<span class="small muted od-sub">of ${num(p.qty)}</span></td>
<td>${p.eta ? esc(dayOf(p.eta)) : '<span class="muted">Not known</span>'}${rng ? `<span class="small muted od-sub">${esc(rng)} at recent rates</span>` : ''}</td>
<td>${p.due ? esc(dayOf(p.due)) : '<span class="muted">None</span>'}</td>
<td>${badge(p)}<span class="small muted od-sub">${esc([marginText(g, x), hold && 'On quality hold'].filter(Boolean).join('. '))}</span></td>${paying ? `<td>${payCell(x)}</td>` : ''}</tr>`;
  };
  const priceNote = !g.open.length ? '' : best.missing.length ? `<p class="small muted">To rank ${esc(best.missing.join(', '))} by what pays best, ${eurPart() ? 'a cell with a counted rate is needed' : 'set what a part is worth in <a href="#/settings">Settings</a>'}.</p>` : '';
  const done = g.rows.filter(x => x.p.status === 'done'), sent = done.filter(x => x.job.sent), waiting = done.filter(x => !x.job.sent);
  const bad = g.rows.filter(x => x.p.status === 'bad');
  return `${stoppedNotes(g)}
${g.open.length ? `<div class="od-head"><h2>Open orders</h2>${can ? `<div class="seg" role="group" aria-label="Order the list">${[['due', 'By due date'], ['pay', 'Best paying']].map(([k, t]) => `<button type="button" data-odsort="${k}" aria-pressed="${sort === k}">${t}</button>`).join('')}</div>` : ''}</div>
${note}<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Order</th><th scope="col" class="n">Left to make</th><th scope="col">Finishes</th><th scope="col">Due</th><th scope="col">On this plan</th>${paying ? '<th scope="col">What-if: run in this order</th>' : ''}</tr></thead><tbody>${shown.map(row).join('')}</tbody></table></div>${priceNote}` : ''}
${waiting.length ? `<h2>Made, not yet sent</h2><ul class="od-done">${waiting.map(x => doneRow(g, x)).join('')}</ul>` : ''}
${sent.length ? `<details class="od-sent"><summary>${words(sent.length, true)} sent</summary><ul class="od-done">${sent.map(x => doneRow(g, x)).join('')}</ul></details>` : ''}
${bad.length ? `<p class="small muted">${esc(bad.map(x => x.job.name).join(', '))}: no quantity or start, so nothing can be worked out. See <a href="#/jobs">Jobs</a>.</p>` : ''}
${list().length ? limits() : '<p><a class="btn" href="#/orders/try">Try a new order</a></p><p class="small muted">Or bring your open orders in from a file on <a href="#/jobs">Jobs</a>.</p>'}`;
}

// ---- Done and sent ------------------------------------------------------------------------------------------------
function doneAct(g, x) {
  const { job } = x, block = O.sendBlock(job.id, g);
  if (job.sent) return `<span class="small muted">Sent ${esc(dayOf(job.sent.at))} by ${esc(job.sent.by)}</span> <button type="button" class="linkbtn" data-odact="unsend" data-id="${esc(job.id)}" aria-label="Undo sent for ${esc(job.name)}">Undo</button>`;
  if (!job.finished) return `<button type="button" class="secondary small" data-odact="finish" data-id="${esc(job.id)}" aria-label="Mark ${esc(job.name)} finished">Mark finished</button>`;
  return `<span class="small muted">Marked finished ${esc(dayOf(job.finished.at))} by ${esc(job.finished.by)}</span> ${block ? `<span class="small">${mark('watch')}${block.unread ? UNREAD : `${holdText(block)} <a href="#/quality/order/${encodeURIComponent(job.id)}">See the hold</a>`}</span>` : `<button type="button" class="secondary small" data-odact="send" data-id="${esc(job.id)}" aria-label="Mark ${esc(job.name)} sent">Mark sent</button>`} <button type="button" class="linkbtn" data-odact="unfinish" data-id="${esc(job.id)}" aria-label="Undo finished for ${esc(job.name)}">Undo</button>`;
}
const doneRow = (g, x) => `<li><span><a href="${link(x.job.id)}"><b>${esc(x.job.name)}</b></a><span class="small muted od-sub">${esc([x.job.customer, `${num(x.p.qty)} counted by ${dayOf(x.p.eta)}`, x.p.note === 'Done, late' && 'after its due date'].filter(Boolean).join(', '))}${!x.job.finished && holdOn(g, x.job) ? `. ${holdText(holdOn(g, x.job))}` : ''}</span></span><span class="od-acts">${doneAct(g, x)}</span></li>`;

// One order changed in the list as it stands when the save's turn comes; null, nothing saved, when it is no longer there.
const changed = (id, turn) => now => now.some(j => j.id === id) ? now.map(j => j.id === id ? turn(j) : j) : null, GONE = 'That order is no longer on the list, so nothing was changed.';
async function change(id, act, rec) {
  const job = list().find(j => j.id === id);
  if (!job) return;
  if (act === 'send') {   // someone may have put it on hold since the page was drawn
    Object.assign(rec, await records());
    const block = O.sendBlock(id, gather(rec)); if (block) return say(block.unread ? UNREAD : `${holdSays(block)} It isn't marked sent.`, true);
  }
  const at = Math.floor(Date.now() / 1000), who = { at, by: myName() };
  const turn = j => act === 'finish' ? { ...j, finished: who } : act === 'send' ? { ...j, sent: who } : act === 'unsend' ? (({ sent, ...rest }) => rest)(j) : (({ finished, ...rest }) => rest)(j);
  const note = { finish: `Marked ${job.name} finished`, send: `Marked ${job.name} sent`, unsend: `Took back "sent" on ${job.name}`, unfinish: `Took back "finished" on ${job.name}` }[act];
  const done = await saveList(state.data, 'jobs', changed(id, turn), note.slice(0, 120), `job:${id}`);
  say(done ? `${note}.` : GONE, !done);
}

// Whether the order is in the plan people work to, and what is held for it.
function releasedText(id, held) {
  const P = state.data.plan; if (!canPlan(state.data)) return '';
  if (!P) return '<p class="small">The released plan could not be read just now.</p>';
  const p = [...P.plans].sort((a, b) => b.version - a.version)[0], o = p?.orders.find(x => x.job === id);
  return `<p>${o ? `In version ${p.version} of the plan, at ${esc(o.place)}.` : p ? `Not in version ${p.version} of the plan, the one released.` : 'No plan has been released yet.'} <a href="#/orders/plan">Open the plan</a></p>${o ? orderSteps(o, P.work, held) : ''}`;
}

// ---- One order ----------------------------------------------------------------------------------------------------
function orderView(g, id) {
  const x = g.rows.find(r => r.job.id === id);
  if (!x) return page(`${pageHead({ back: ['#/orders', 'All orders'], title: 'Order not found' })}<p>That order isn't on this site any more.</p>`, 'orders');
  const { job, p } = x, c = g.cellOf(x), own = ownCell(g, job), open = p.status !== 'done' && p.status !== 'bad';
  const mine = g.times.find(t => t.serial === c?.serial && t.key === O.partKey(job.name));
  const hold = holdOn(g, job), checks = record(g.inspections, job.id);   // every check of this order added up, as Quality does it
  const sent = job.sent ? 'Sent' : job.finished ? 'Marked finished' : '';
  let when = '';
  if (open) {
    const rng = p.eta && !(p.from > g.now) ? range(g, c, (p.before || 0) + p.left) : '';
    when = `<h2>When it will finish</h2><dl class="hkv od-facts"><dt>Finishes</dt><dd>${p.eta ? esc(clock(p.eta)) : 'Not known'}</dd><dt>Due</dt><dd>${p.due ? esc(dayOf(p.due)) : 'None'}</dd>${rng ? `<dt>At recent rates</dt><dd>${esc(rng)}</dd>` : ''}<dt>Left to make</dt><dd>${num(p.left ?? p.qty - p.made)} of ${num(p.qty)}</dd></dl>
<p>${p.status === 'behind' ? `${esc(marginText(g, x))}.` : p.due && p.eta ? O.margin(x, { cfg: c?.cfg || g.cfg })?.spare ? `It turns late after ${esc(marginText(g, x).replace(' to spare', ' stopped'))}.` : 'Any stop would make it late.' : p.eta ? 'It has no due date, so it can\'t be late.' : esc(p.note) + '.'}</p>
<h3>How this is worked out</h3><ul class="od-basis"><li>${rateText(g, c)}</li>
<li>${steady(g, c)}</li>
<li>${p.before ? `${num(p.before)} parts of other orders go first at that cell.` : 'No other order goes first at that cell.'} Only planned shift hours count.</li>
${mine ? `<li>Its finished orders there measured ${mins(mine.minutes)} minutes a part.</li>` : ''}</ul>`;
  }
  const cells = open ? O.cellsFor(job.name, { rows: g.rows, cells: g.cells, parts: g.parts, times: g.times, job }) : [];
  const others = cells.filter(k => k.serial !== c?.serial), able = others.filter(k => k.made || k.route);
  const turns = new Map(), turnOf = k => { if (!turns.has(k)) turns.set(k, O.moveTurn(job, { to: k.serial, rows: g.rows, jobs: list(), book, now: tlNow(), from: c?.serial })); return turns.get(k); };
  const movedTo = (k, start, j = job) => O.moveJob(j, { to: k.serial, made: p.made, now: tlNow(), start, from: c?.serial });
  // What the plan would show if the order started at that cell then.
  const wouldFinish = (k, start) => {
    const moved = movedTo(k, start), after = planWith(list().map(j => j.id === job.id ? moved : j)).jobs;
    const me = after.find(y => y.job.id === job.id).p, moves = O.slips(g.rows, after).filter(y => y.id !== job.id && y.newlyLate);
    return `${me.eta ? esc(dayOf(me.eta)) : 'Not known'}<span class="small od-sub ${me.status === 'behind' ? '' : 'muted'}">${me.status === 'behind' ? 'Late' : me.eta && me.due ? 'On time' : me.eta ? 'No due date' : esc(me.note)}${moves.length ? `. Makes ${esc(moves.map(y => y.name).join(', '))} late` : ''}</span>`;
  };
  const moveRow = k => {
    const t = turnOf(k);
    return `<tr><td><b>${esc(k.name)}</b>${k.stopped >= O.STOPPED_AFTER ? `<span class="small od-sub">${mark('act')}No part in ${hrs(k.stopped)}</span>` : k.silent ? '<span class="small od-sub">No recent readings</span>' : ''}</td><td>${k.made ? 'Has made it' : k.route ? 'On its route, not yet made' : 'Never made it'}${k.minutes != null ? `<span class="small muted od-sub">${mins(k.minutes)} minutes a part, measured</span>` : ''}</td>
<td>${t ? `<input type="datetime-local" class="od-when" data-odwhen="${esc(k.serial)}" aria-label="Start at ${esc(k.name)}" value="${boxTime(t.start)}" min="${boxTime(t.min)}">` : '<span class="small">When it is free is not known, so it can\'t be moved there.</span>'}</td>
<td data-odends="${esc(k.serial)}">${t ? wouldFinish(k, t.start) : ''}</td><td>${t ? `<button type="button" class="secondary small" data-odmove="${esc(k.serial)}" aria-label="Move to ${esc(k.name)}">Move here</button>` : ''}</td></tr>`;
  };
  const moveTable = rows => `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Cell</th><th scope="col">This part</th><th scope="col">Starts there</th><th scope="col">Would finish</th><th scope="col"><span class="vh">Move</span></th></tr></thead><tbody>${rows.map(moveRow).join('')}</tbody></table></div>`;
  const take = !open || !others.length ? '' : `<h2>Cells that could take it</h2>${able.length ? moveTable(able) : `<p>No other cell has made ${esc(job.name)}${g.parts.length ? ' or is on its route' : ''}.</p>`}
${others.length > able.length ? `<details class="od-more"><summary>${able.length ? 'Other cells' : 'Show the other cells'}</summary><p class="small muted">A date for a cell that has never made this part uses its pace on other work, so check it with the person who sets it up.</p>${moveTable(others.filter(k => !able.includes(k)))}</details>` : ''}`;
  const moved = (job.before || []).filter(b => b.made > 0).map(b => `${num(b.made)} made at ${g.cells.find(k => k.serial === b.robot)?.name || 'another cell'} until ${dayOf(b.until)}`).join(', ');
  page(`${pageHead({ back: ['#/orders', 'All orders'], title: job.name, status: `${badge(p)}${sim()}`, sub: esc([job.customer, `${num(p.qty)} parts`, c && `${own ? 'at' : 'no cell of its own, counted at'} ${c.name}`, moved, sent].filter(Boolean).join(', ')) })}
<div class="od-body">${unknowns(g)}${shortCount(g, x)}${p.from > g.now ? `<p>Counting at ${esc(c?.name || 'its cell')} starts ${esc(clock(p.from))}.</p>` : ''}${when}${take}
${p.status === 'done' ? `<h2>Done and sent</h2><p>The count reached ${num(p.qty)} on ${esc(clock(p.eta))}.</p><p class="od-acts">${doneAct(g, x)}</p>` : open ? `<h2>Done and sent</h2><p class="muted">It can be marked finished once the count reaches ${num(p.qty)}.</p>` : ''}
${hold && (p.status !== 'done' || !job.finished) ? `<p>${mark('watch')}${holdText(hold)}</p>` : ''}${checks.checked ? `<p>Quality: ${esc(passText(checks, p.made))}${checks.scrap ? `, ${num(checks.scrap)} scrapped` : ''}. <a href="#/quality/order/${enc(job.id)}">See the checks</a></p>` : ''}
${releasedText(job.id, O.sendBlock(job.id, g))}${job.quote ? `<p>From <a href="#/orders/quotes/${enc(job.quote.id)}">quote ${num(job.quote.number)}, version ${num(job.quote.version)}</a>, at €${(job.quote.each / 100).toFixed(2)} each${job.quote.drawing ? `, on ${esc(job.quote.drawing)}` : ''}.</p>` : ''}<p><a href="#/job/${enc(job.id)}">Open the order on Jobs</a> for its timeline and customer link.</p>${limits()}</div>`, 'orders');
  bindActs(g.rec, () => orderView(gather(g.rec), id));
  // The moment in a row's box, when it is one the order can start at; else null.
  const chosen = k => { const box = document.querySelector(`[data-odwhen="${CSS.escape(k.serial)}"]`), at = Date.parse(onFactoryClock(box.value, state.site.timezone)) / 1000; return at >= Math.floor(turnOf(k).min / 60) * 60 ? at : null; };
  const tooSoon = k => `Choose ${boxTime(turnOf(k).min).replace('T', ' ')} or later: before then it is past, or ${k.name} is still making another order.`;
  document.querySelectorAll('[data-odwhen]').forEach(box => box.onchange = () => {
    const k = g.cells.find(x => x.serial === box.dataset.odwhen), at = chosen(k);
    document.querySelector(`[data-odends="${CSS.escape(k.serial)}"]`).innerHTML = at == null ? `<span class="small">${esc(tooSoon(k))}</span>` : wouldFinish(k, at);
  });
  document.querySelectorAll('[data-odmove]').forEach(b => b.onclick = () => busy(b, async () => {
    const to = g.cells.find(k => k.serial === b.dataset.odmove), from = c?.name || 'no cell', at = chosen(to);
    if (at == null) return say(tooSoon(to), true);
    const linked = O.customerLink(state.data.activity || [], job.id, tlNow()), link = `${linked === null ? 'If you have shared a customer link for it, that link' : 'It has a customer link, which'} counts only parts from the new cell${p.made > 0 ? `: the ${num(p.made)} already made will drop off it, and it won't show the order done until ${to.name} has made all ${num(p.qty)}` : ''}. `;
    const text = `Move ${job.name} from ${from} to ${to.name}, counting there from ${clock(at)}? ${p.made > 0 ? `The ${num(p.made)} already made stay on the order, so it still reads ${num(p.made)} of ${num(p.qty)}.` : 'Nothing is made yet.'} ${linked === false ? '' : link}This changes the plan. Your team moves the work.`;
    if (!await ask(text, 'Move the order', { danger: false })) return;
    const done = await saveList(state.data, 'jobs', changed(job.id, j => movedTo(to, at, j)), `Moved ${job.name} from ${from} to ${to.name}`.slice(0, 120), `job:${job.id}`);
    say(done ? `Moved ${job.name} to ${to.name} on the plan.` : GONE, !done); orderView(gather(g.rec), id); $('page').querySelector('h1')?.focus();
  }));
}

function bindActs(rec, redraw) {
  document.querySelectorAll('[data-odact]').forEach(b => b.onclick = () => busy(b, async () => {
    const id = b.dataset.id; await change(id, b.dataset.odact, rec); redraw();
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
const promiseFor = (g, c, trial) => O.promise(trial, { jobs: list(), book, from: Math.max(today(), O.finishAt(trial.qty, c.rate, { now: g.now, cfg: c.cfg }) ?? g.now), cfg: c.cfg });
function resultHtml(g, d) {
  const c = g.cells.find(k => k.serial === d.robot), trial = O.trialOrder({ name: d.name, qty: d.qty, robot: d.robot, now: g.now });
  if (!c || !(c.rate > 0)) return `<div class="od-result" role="status"><p><b>No date can be given.</b> ${rateText(g, c)} Try another cell.</p></div>`;
  const p = promiseFor(g, c, trial);
  const cells = O.cellsFor(d.name, { rows: g.rows, cells: g.cells, parts: g.parts, times: g.times }), me = cells.find(k => k.serial === c.serial);
  const want = d.due || p?.date;
  const run = first => { const after = planWith([{ ...trial, due: want }, ...list()], first ? ['trial'] : null); return { after, me: after.jobs.find(x => x.job.id === 'trial').p, moves: O.slips(g.rows, after.jobs) }; };
  const moveList = moves => moves.length ? `<ul class="od-slips">${moves.map(m => `<li>${m.newlyLate ? mark('act') : '<i></i>'}<span><b>${esc(m.name)}</b> ${m.was ? esc(dayOf(m.was)) : 'no date'} becomes ${m.now ? esc(dayOf(m.now)) : 'no date'}${m.newlyLate ? ', now late' : m.saved ? ', no longer late' : m.late ? ', still late' : ', still on time'}</span></li>`).join('')}</ul>` : '<p>No other order\'s finish date moves.</p>';
  // What saving it for the date to promise does to orders that are late already: none turns late, but one can get later.
  const slip = p ? O.slips(g.rows, planWith([{ ...trial, due: p.date }, ...list()], null).jobs) : [], worse = slip.filter(m => m.late && !m.newlyLate && (m.now ?? Infinity) > (m.was ?? Infinity));
  let asked = p && slip.length && d.due !== p.date ? `<h3>${d.due ? `What moves if you promise ${esc(dayName(p.date))}` : 'What it moves'}</h3>${moveList(slip)}` : '';
  if (d.due) {
    const a = run(false), b = run(true), onTime = x => x.me.eta != null && x.me.status !== 'behind';
    asked += `<h3>For ${esc(dayName(d.due))}</h3><p>${a.me.eta ? `It would finish ${esc(dayOf(a.me.eta))}, ${onTime(a) ? 'in time' : 'too late'}.` : 'It would not fit the plan.'}</p>${moveList(a.moves)}
${b.me.eta !== a.me.eta ? `<h3>If your team ran it first</h3><p>It would finish ${b.me.eta ? esc(dayOf(b.me.eta)) : 'outside the plan'}, ${onTime(b) ? 'in time' : 'too late'}. Saving does not do this: the plan keeps started orders first, then due date.</p>${moveList(b.moves)}` : ''}`;
  }
  const d2 = g.dailyOf(c), parts = (p?.before || 0) + d.qty;
  const rates = p ? [c.rate, me?.minutes ? 60 / me.minutes : null, d2 ? d2.low * g.factor : null, d2 ? d2.high * g.factor : null].filter(r => r > 0) : [];
  const ends = rates.map(r => O.finishAt(parts, r, { now: g.now, cfg: c.cfg })), lo = ends.filter(v => v != null).sort((a, b) => a - b);
  const span = lo.length && (dayOf(lo[0]) !== dayOf(lo.at(-1)) || ends.includes(null)) ? `${dayOf(lo[0])} to ${ends.includes(null) ? 'much later' : dayOf(lo.at(-1))}` : '';
  return `<div class="od-result" role="status">${p ? `<p class="od-promise">Date to promise <b>${esc(dayName(p.date))}</b></p><p>The plan would finish it ${esc(clock(p.eta))}, and no other order turns late.${worse.length ? ` ${worse.map(m => esc(m.name)).join(' and ')} ${worse.length === 1 ? 'is late already and would finish' : 'are late already and would finish'} later still.` : ''}</p>` : '<p class="od-promise"><b>No date in the next 120 days keeps every order on time.</b></p>'}
${p ? `<h3>How this is worked out</h3><ul class="od-basis"><li>${rateText(g, c)}</li>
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
<label>Wanted by, if asked <input name="due" type="date" min="${boxTime(today()).slice(0, 10)}" value="${esc(d?.due || '')}"></label>
<label>Customer <input name="customer" maxlength="60" list="odWho" autocomplete="off" value="${esc(d?.customer || '')}"></label>
<div class="jobbtn"><button type="submit"${d ? ' class="secondary"' : ''}>See the date</button></div></form>
<datalist id="odWho">${resolve(recordsOf(state.data, 'customer')).list.map(c => `<option value="${esc(c.name)}">`).join('')}</datalist><datalist id="odParts">${knownParts(g).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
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
    const start = Math.max(today(), planWith([{ ...trial, due }, ...list()]).S.rows.find(r => r.id === 'trial')?.start ?? g.now);
    const job = { id: `j${Date.now().toString(36)}`, name: d.name, customer: d.customer, qty: d.qty, robot: d.robot, start: `${new Date(start * 1000).toISOString().slice(0, 16)}Z`, due };
    let next = null;
    const added = await saveList(state.data, 'jobs', now => (next = O.addOrder(now, job, j => g.rows.some(x => x.job.id === j.id && x.p.status === 'done')))?.list, `Added job ${job.name}, ${job.qty} parts`.slice(0, 120), `job:${job.id}`);
    if (!added) return say('There are 30 open orders, the most Halberd keeps. Remove one on Jobs first.', true);
    view.draft = null; say(`Added ${job.name}. Parts are counted from ${clock(start)}.${next.dropped.length ? ` To keep to 30, removed: ${next.dropped.map(j => `${j.name}${j.sent ? '' : ' (not marked sent)'}`).join(', ')}.` : ''}`); location.hash = link(job.id);
  });
}

// ---- Cells and rates ----------------------------------------------------------------------------------------------
function cellsView(g) {
  const one = c => {
    const times = g.times.filter(t => t.serial === c.serial);
    return `<section class="od-cell"><h2>${esc(c.name)}</h2>
<p>${rateText(g, c)} ${c.queue.length ? c.free ? `Free from ${esc(clock(c.free))}.` : 'When it is free is not known.' : 'No open order, so it is free now.'}</p>
${c.stopped >= O.STOPPED_AFTER ? `<p class="od-stop">${mark('act')}No part counted in ${hrs(c.stopped)}.</p>` : ''}
${c.queue.length ? `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Order here</th><th scope="col">Finishes</th><th scope="col">If this cell stops</th><th scope="col"><span class="vh">Move</span></th></tr></thead><tbody>${c.queue.map(x => { const m = O.margin(x, { cfg: c.cfg });
      return `<tr><td><b>${esc(x.job.name)}</b><span class="small muted od-sub">${esc(x.job.customer || '')}</span></td><td>${x.p.eta ? esc(dayOf(x.p.eta)) : 'Not known'}</td><td>${x.p.status === 'behind' ? 'Already late' : m ? m.spare ? `Late after ${hrs(m.spare)} stopped` : 'Late at once' : x.p.due ? 'Not known' : 'No due date'}</td><td><a href="${link(x.job.id)}">Who could take it</a></td></tr>`; }).join('')}</tbody></table></div>` : ''}
${times.length ? `<h3>Measured from finished orders</h3><div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Part</th><th scope="col" class="n">Minutes a part</th><th scope="col">From</th></tr></thead><tbody>${times.map(t => `<tr><td><b>${esc(t.part)}</b></td><td class="n">${mins(t.minutes)}${t.orders > 1 ? `<span class="small muted od-sub">${mins(t.low)} to ${mins(t.high)}</span>` : ''}</td><td>${t.orders} finished ${s(t.orders, 'order')}, ${num(t.parts)} parts${t.overlap ? '<span class="small muted od-sub">Another order ran there at the same time, so the true figure is higher</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">No finished order of its own to measure from yet.</p>'}</section>`;
  };
  const busyFirst = [...g.cells].sort((a, b) => b.queue.length - a.queue.length);
  return `<div class="od-body">${busyFirst.map(one).join('') || '<p>No cell has sent data yet. <a href="#/connect">Connect a robot</a>.</p>'}
<p class="small muted">Measured minutes are planned shift time from an order's start to its last part, over its quantity, so stops and waiting are in them.${state.data.demo ? '' : ' Only orders that started within the readings held here, about the last six weeks, can be measured.'}</p>${limits()}</div>`;
}

function head(g, at) {
  const lead = at === '' ? leadOf(g) : '';
  return `${pageHead({ title: 'Orders', status: sim(), lead })}${tabs(at)}${unknowns(g)}`;
}

// sort: how the list is ordered. It starts by due date on every visit, so a what-if is never left standing.
export const modulePage = (...a) => draw(...a).catch(e => { if (!(e instanceof Moved)) throw e; });   // gone to another page meanwhile
async function draw(arg, sub, sort = 'due') {
  const [rec] = await still(Promise.all([records(), loadPlan(state.data)]));
  const g = gather(rec);
  if (arg === 'plan') return (await still(import('./plan-page.js'))).planPage(() => gather(rec), (lead, body) => `${pageHead({ title: titleOf('plan'), status: sim(), lead: esc(lead) })}${tabs('plan')}${unknowns(g)}${body}`);
  if (arg === 'work') return (await still(import('./stepwork-page.js'))).workPage(sub, { hold: job => { const b = O.sendBlock(job, gather(rec)); return b && (b.unread ? b : holdSays(b).replace(/\.$/, '')); }, again: async () => { Object.assign(rec, await records()); }, madeAt: (job, station) => { const x = gather(rec).rows.find(r => r.job.id === job); return x && x.job.robot === station ? x.p.made - (x.job.before || []).reduce((n, b) => n + b.made, 0) : null; }, frame: (lead, body) => `${pageHead({ title: 'Orders', status: sim(), lead: esc(lead) })}${tabs('work')}${body}` });
  if (arg === 'drawings') return (await still(import('./drawing-page.js'))).drawingPage(sub, { frame: (lead, body) => `${pageHead({ title: 'Orders', status: sim(), lead: esc(lead) })}${tabs('drawings')}${body}` });
  if (arg === 'quotes') return (await still(import('./quote-page.js'))).quotePage(sub, { gatherNow: () => gather(rec), trial: d => { const p = planWith([{ ...O.trialOrder({ ...d, now: g.now }), due: d.due }, ...list()]), at = p.S.rows.find(r => r.id === 'trial')?.start;
    return { start: Math.max(today(), at ?? g.now), eta: p.jobs.find(y => y.job.id === 'trial')?.p.eta ?? null }; }, frame: (lead, body) => `${pageHead({ title: titleOf('quotes'), status: sim(), lead: esc(lead) })}${tabs('quotes')}${body}` });
  if (arg && arg !== 'try' && arg !== 'cells') return orderView(g, arg);
  const at = arg || '';
  if (at === 'try' && (state.data.demo || state.data.keeps)) await still(loadRecords(state.data, ['customer']).catch(() => {}));   // names to choose from
  page(`${head(g, at)}${at === 'try' ? tryView(g) : at === 'cells' ? cellsView(g) : mainView(g, sort)}`, 'orders');
  if (at === 'try') return bindTry(g);
  const redraw = () => modulePage(arg, sub, sort);
  bindActs(rec, redraw);
  document.querySelectorAll('[data-odsort]').forEach(b => b.onclick = async () => { await modulePage(arg, sub, b.dataset.odsort); document.querySelector(`[data-odsort="${b.dataset.odsort}"]`)?.focus(); });
}
