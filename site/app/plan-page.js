// The plan (#/orders/plan): the version each cell works to, what has changed since, and releasing the next one. The rules are in
// engine/reserve.js and supabase/plan.sql. A released plan is a list of work for people: nothing here reaches a machine.
import { state, page, say, ask, busy, words, num, dayOf, orderPlan } from './app.js';
import { freshRecords, recordsOf, newId } from './records.js';
import { loadPlan, releasePlan, canPlan } from './plans.js';
import { orderSteps, nameAt } from './stepwork-text.js';
import { loadDrawings } from './drawings.js';
import { draftPlan, releaseOf, changedSince, isOpen, stillHeld } from './engine/reserve.js';
import { partOf, amount } from './engine/stock.js';
import { stopping } from './engine/holds.js';
import { runners } from './engine/people.js';
import { todayOf, dayIn } from './needs-people.js';
import { realDates, finishHtml, closuresHtml, bindClosures } from './plan-dates.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const KINDS = ['part', 'item', 'stock-move', 'hold', 'inspection', 'person', 'purchase', 'closure'];
const clock = t => t == null ? 'Not known' : new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const s = (n, one, many = `${one}s`) => n === 1 ? one : many;
const link = id => `#/job/${encodeURIComponent(id)}`;
const startOf = job => { const t = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(job.start) ? job.start : `${job.start}Z`) / 1000; return Number.isFinite(t) ? t : null; };
let pick = {}, key = newId(), asked = '';

// The app's own plan as the rows a release is made of. An order whose count is reached stays while its last released step is open.
function rowsOf(g, prev) {
  const planned = new Map(orderPlan().S.rows.map(r => [r.id, r.start]));
  return g.rows.filter(x => x.p.status !== 'bad' && isOpen(x.job) && (x.p.status !== 'done' || prev?.orders.some(o => o.job === x.job.id && (o.begun || state.data.plan.work.some(w => w.job === o.job))))).map(x => {
    const c = g.cellOf(x), before = x.job.before || [], here = x.p.made - before.reduce((n, b) => n + b.made, 0), begun = here > 0, done = x.p.status === 'done';
    const from = begun ? startOf(x.job) : planned.get(x.job.id) ?? x.p.from;
    return { id: x.job.id, name: x.job.name, part: x.job.part, qty: x.p.qty, made: x.p.made, left: done ? 0 : x.p.left ?? Math.max(0, x.p.qty - x.p.made), cell: c?.serial || null, place: c?.name || 'No cell',
      from: from == null ? null : Math.round(from), to: x.p.eta == null ? null : Math.round(x.p.eta), due: x.p.due ?? null, quoted: x.job.quote?.drawing || null, begun: begun || done, was: before.map(b => ({ cell: b.robot, place: nameAt(b.robot), until: b.until, made: b.made })) };
  });
}
function materialText(o) {
  if (!o.material.length) return 'Not known: no part says what it is made of';
  return o.material.map(m => m.held == null ? `Not known: ${m.name} is ${m.why}` : m.held < m.need ? `Short: ${m.held ? `only ${amount(m.held, m.unit)}` : 'none'} of the ${amount(m.need, m.unit)} of ${m.name} ${m.held ? 'is' : 'are'} free`
    : m.need ? `${amount(m.need, m.unit)} of ${m.name}` : `Nothing more of ${m.name}`).join('. ');
}
// Who can run an order on the day it starts, or today if that has gone by: trained then, for each station it goes through. Nobody is ranked.
const longDay = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
// People keeps a machine as m:<id> (command.js machineList); a part's steps name it without.
const assetOf = id => state.machines.some(({ m }) => m.id === id) ? `m:${id}` : id, placeAt = id => nameAt(id.replace(/^m:/, ''));
const crewOf = o => { const today = todayOf(), from = o.from == null ? today : dayIn(o.from), stations = [...new Set([o.cell, ...(o.steps || []).map(x => x.station)].filter(Boolean).map(assetOf))];
  return { stations, ends: o.to == null ? null : dayIn(o.to), ...runners({ people: recordsOf(state.data, 'person'), stations, on: from > today ? from : today }) }; };
// Stations short for the same reason are said together.
const GAP = { unknown: at => `Not known: nobody is listed for ${at}`, nobody: at => `Nobody is trained to run ${at}`, away: at => `Everyone trained to run ${at} is away`, ended: (at, until) => `Nobody for ${at}: training ran out on ${longDay(until)}` };
const gapText = gaps => { const same = new Map(); for (const g of gaps) { const k = `${g.why} ${g.until || ''}`; (same.get(k) || same.set(k, { ...g, at: [] }).get(k)).at.push(placeAt(g.station)); }
  return [...same.values()].map(g => GAP[g.why](g.at.length < 2 ? g.at[0] : `${g.at.slice(0, -1).join(', ')} or ${g.at.at(-1)}`, g.until)).join('. '); };
function crewHtml(o) {
  const c = crewOf(o), said = !c.stations.length ? '<span class="muted">No cell yet</span>' : c.gaps.length ? `<span class="pl-mat">${mark('watch')}<span>${esc(gapText(c.gaps))}</span></span>`
    : !c.who.length ? 'Each station has somebody, but nobody runs them all' : c.who.map(p => `<span class="pe-who">${esc(p.name)}${p.until && c.ends && p.until < c.ends ? `<span class="small muted od-sub">Trained until ${esc(longDay(p.until))}, before it finishes</span>` : ''}</span>`).join('');
  return `<td data-crew="${esc(c.stations.join(' '))}">${said}</td>`;
}
// Which drawing an order is made to, and the one it was quoted on when that is another.
const drawingText = o => { const now = (o.drawings || []).map(d => d.label); return `${now.length ? `Drawing: ${now.join(' and ')}` : 'No approved drawing is kept for it'}${o.quoted && !now.includes(o.quoted) ? `. Quoted on ${o.quoted}` : ''}`; };
const CHANGE = { drawing: c => c.to ? `is now made to ${c.to}` : 'has no approved drawing any more', made: () => 'has been made', sent: () => 'has been sent', removed: () => 'is no longer on the list', moved: c => `moved to ${c.to}`, quantity: c => `is for ${num(c.to)}, not ${num(c.from)}`, late: c => `would now finish late, ${dayOf(c.to)}`, added: () => 'is new, and not in it', stuck: () => 'has no finish date any more', ready: () => 'was left out, and its material can now be held' };
const changeText = c => `<a href="${link(c.job)}">${esc(c.name)}</a> ${esc(CHANGE[c.what](c))}`;

function lead(draft, changes) {
  const { prev } = draft;
  if (!prev) return 'No plan has been released yet. Until one is, the dates here are only what Halberd works out.';
  return `Version ${prev.version} was released by ${prev.by} on ${clock(prev.at)}. ${changes.length ? `${words(changes.length, true)} ${s(changes.length, 'thing has', 'things have')} changed since.` : 'Nothing has changed since.'}`;
}
// What people work to: the released orders under each cell, in the order they start.
function released(p, promises, moves) {
  const cells = new Map(); for (const o of p.orders) cells.set(o.place, [...(cells.get(o.place) || []), o]);
  const held = o => { const mine = promises.filter(r => r.job === o.job && r.state === 'held'), items = recordsOf(state.data, 'item');
    return mine.length ? mine.map(r => `${amount(stillHeld(r, moves), r.unit)} of ${items.find(i => i.id === r.item)?.name || r.item} held for it`).join(', ') : 'No material held for it'; };
  const out = (state.data.settings.jobs || []).filter(j => isOpen(j) && p.out?.includes(j.id));
  const steps = o => orderSteps(o, state.data.plan.work, !!stopping(recordsOf(state.data, 'hold'), recordsOf(state.data, 'inspection'), o.job));
  return `<section aria-labelledby="plNow"><h2 id="plNow">Version ${p.version}, by cell</h2>${[...cells].map(([place, os]) => `<h3>${esc(place)}</h3><div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">Order</th><th scope="col">Starts</th><th scope="col">Finishes</th><th scope="col">Material</th></tr></thead><tbody>${os.map(o =>
    `<tr><td><a class="reclink" href="${link(o.job)}"><b>${esc(o.name)}</b></a><span class="small muted od-sub">${num(o.left)} to make when released, of ${num(o.qty)}</span>${o.was.map(w => `<span class="small muted od-sub">Begun at ${esc(w.place)}</span>`).join('')}<span class="small muted od-sub">${esc(drawingText(o))}</span>${steps(o)}</td>
<td>${esc(clock(o.from))}${o.begun ? '<span class="small muted od-sub">Begun when released</span>' : ''}</td><td>${esc(clock(o.to))}</td><td>${esc(held(o))}</td></tr>`).join('')}</tbody></table></div>`).join('')}
${out.length ? `<p>Left out: ${out.map(j => `<a href="${link(j.id)}">${esc(j.name)}</a>`).join(', ')}.</p>` : ''}
<p class="small muted">Starts and finishes are as they were on release. So are the drawings: check the revision on the sheet before the first piece.</p></section>`;
}
function nextVersion(draft, changes) {
  const n = draft.orders.filter(o => o.in).length, begun = o => o.worked || o.begun && draft.prev?.orders.some(b => b.job === o.job && b.begun);
  return `<section aria-labelledby="plNext"><h2 id="plNext">Release version ${draft.version}</h2>
${changes.length ? `<ul class="od-basis">${changes.map(c => `<li>${changeText(c)}.</li>`).join('')}</ul>` : ''}
${draft.orders.length ? `<div class="tablewrap"><table class="ftable stack-sm od-table"><thead><tr><th scope="col">In this version</th><th scope="col">Starts</th><th scope="col">Finishes</th><th scope="col">Material to hold</th><th scope="col">Who can run it</th></tr></thead><tbody>${draft.orders.map(o => `<tr><td><label class="pl-pick"><input type="checkbox" data-plpick="${esc(o.job)}"${o.in ? ' checked' : ''}${begun(o) ? ' disabled' : ''}><span><b>${esc(o.name)}</b><span class="small muted od-sub">${num(o.left)} to make at ${esc(o.place)}${begun(o) ? '. Begun, so it stays' : ''}</span>${o.onHold ? `<span class="small od-sub">${mark('watch')}${esc(o.onHold.replace(/^o/, 'O'))}</span>` : ''}${o.rerouted ? '<span class="small od-sub">The route for this part has changed. This order finishes on the steps it began with.</span>' : ''}<span class="small muted od-sub">${esc(drawingText(o))}</span></span></label></td>
<td>${esc(o.from == null && o.real?.stopped ? 'No date yet' : clock(o.from))}</td><td>${finishHtml(o, clock)}</td><td><span class="pl-mat">${o.state === 'ready' ? mark('ok') : mark('watch')}<span>${esc(materialText(o))}</span></span></td>${crewHtml(o)}</tr>`).join('')}</tbody></table></div>
<p class="small muted">An order not begun yet is left out while it is on quality hold, or its material is short or not known, unless you tick it. What is free is then held for it, and the rest is still to be found.</p>
<p class="small muted">An order finishes when its last step does. The dates count set-up time, each station's shifts and the orders in front of it, closed days, days with nobody trained there, and material still to come. A step starts when the first piece reaches it. Stops can still make it later.</p>
<p class="small muted">Who can run it is whoever <a href="#/people">People</a> has as trained on the day it starts. Training that has run out does not count.</p>
<p><button type="button" id="plRelease" class="${draft.prev && !changes.length ? 'secondary' : ''}"${n ? '' : ' disabled'}>Release version ${draft.version}</button></p>
<p class="small muted">Releasing makes this the list each cell works to, holds the material for it and puts its steps under Work. It starts no machine.</p>` : '<p>No order is waiting to be made.</p>'}</section>`;
}
const history = plans => plans.length < 2 ? '' : `<details class="od-more"><summary>${words(plans.length - 1, true)} earlier ${s(plans.length - 1, 'version')}</summary><ul class="od-done">${plans.slice(1).map(p => `<li><span><b>Version ${p.version}</b><span class="small muted od-sub">Released by ${esc(p.by)}, ${esc(clock(p.at))}. ${esc(p.orders.map(o => `${o.name} at ${o.place}`).join(', '))}</span></span></li>`).join('')}</ul></details>`;

// gatherNow: the orders as Orders reads them now. frame(lead, body): its head and tabs around this page.
export async function planPage(gatherNow, frame) {
  const data = state.data, off = why => page(frame('', `<p>${why}</p>`), 'orders');
  if (!canPlan(data)) return off('A plan is released from the site\'s own records of parts and stock, and these are not switched on for this site yet.');
  const draw = (focus = null) => {
    const g = gatherNow(), { plans, promises } = data.plan, sorted = [...plans].sort((a, b) => b.version - a.version), moves = recordsOf(data, 'stock-move');
    const rules = { items: recordsOf(data, 'item'), moves, jobs: data.settings.jobs || [], plans, promises, drawings: data.drawings, work: data.plan.work, holds: recordsOf(data, 'hold'), inspections: recordsOf(data, 'inspection') };
    const draft = draftPlan({ rows: rowsOf(g, sorted[0]), parts: recordsOf(data, 'part'), partOf, s: rules, pick, placeOf: nameAt }); realDates(g, draft, new Map(g.rows.filter(x => x.p.from > g.now).map(x => [x.job.id, x.p.from])));
    const changes = changedSince(draft, rules.jobs);
    page(frame(lead(draft, changes), `<div class="od-body">${sorted[0] ? released(sorted[0], promises, moves) : ''}${nextVersion(draft, changes)}${closuresHtml()}${history(sorted)}</div>`), 'orders');
    document.querySelectorAll('[data-plpick]').forEach(b => b.onchange = () => { pick[b.dataset.plpick] = b.checked; draw(`[data-plpick="${CSS.escape(b.dataset.plpick)}"]`); });
    bindClosures(draw);
    const go = document.getElementById('plRelease'); if (go) go.onclick = () => busy(go, () => send(draft));
    if (focus) document.querySelector(focus)?.focus({ preventScroll: true });
  };
  const load = async () => { await Promise.all([freshRecords(data, KINDS).then(() => loadDrawings(data)), loadPlan(data)]); if (!data.plan) throw new Error('unread'); };
  const send = async draft => {
    // The same choice sent again keeps its key, so a release whose answer was lost is not made twice.
    const same = JSON.stringify([draft.version, draft.orders.filter(o => o.in).map(o => [o.job, o.cell, o.material, o.drawings])]); if (same !== asked) { asked = same; key = newId(); }
    const next = releaseOf(draft, key, o => o.from == null ? null : new Date(o.from * 1000).toLocaleDateString('sv-SE', { timeZone: state.site.timezone }));
    const short = draft.orders.filter(o => o.in && o.state !== 'ready').map(o => o.name);
    const bare = draft.orders.filter(o => o.in && crewOf(o).gaps.length).map(o => o.name);
    if (!await ask(`Release version ${next.version} with ${next.orders.map(o => o.name).join(', ')}?${short.length ? ` Not all the material is there for ${short.join(', ')}.` : ''}${bare.length ? ` Nobody is known to be trained to run ${bare.join(', ')}.` : ''} It becomes the list each cell works to. No machine starts.`, `Release version ${next.version}`, { danger: false })) return;
    let failed = null; try { await releasePlan(data, next); } catch (e) { failed = e; }
    await load().catch(() => {});
    if (!data.plan) return off('Released plans could not be read just now. Reload to see whether this one was released.');
    if (failed && !data.plan.plans.some(p => p.key === next.key)) { draw(); return say(`Not released: ${failed.message.replace(/\.$/, '')}.`, true); }
    pick = {}; draw(); document.querySelector('#page h1')?.focus(); say(`Released version ${next.version}.`);
  };
  try { await load(); } catch { return off('The released plan, or the stock it needs, could not be read just now. Reload to try again.'); }
  if (location.hash.startsWith('#/orders/plan')) draw();
}
