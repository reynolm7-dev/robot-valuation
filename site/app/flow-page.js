// Flow (#/flow): where the shift and the week will end, what waits between stations, parts and their routes, instructions,
// and a past shift played back on the floor plan. Also the small blocks on a robot's, machine's and order's own record.
// The rules and arithmetic are in engine/flow.js (monitor/flow.mjs); this file only draws them.
import { state, page, pageHead, say, ask, busy, myName, dataEnd, ppc, num, shellData, words } from './app.js';
import { esc } from './api.js';
import { loadRecords, recordsOf, saveRecord, removeRecord } from './records.js';
import { seesCosts } from './limit.js';
import { KINDS, parts, series, places, waitingList } from './needs-flow.js';
import { shiftNow, weekOf, ownShifts, forecast, headline, shiftsBack, moment, momentText, clock, partFor, linksOf } from './engine/flow.js';
import { checkPart, checkInstruction } from './engine/part-form.js';
import { agentKit, mapItems } from './command.js';
import { planView } from './plan-view.js';
import { floorSize, fitFloor } from './floor-view.js';
import { isAbout } from './engine/work.js';
import { handMachines } from './hand-machines.js';

// ---- What every view reads -----------------------------------------------------------------------------------------
const canSave = data => !!(data.demo || data.keeps);
async function load() {
  const data = state.data; if (!canSave(data)) return;
  await loadRecords(data, KINDS);
}
const notes = () => recordsOf(state.data, 'instruction');
const names = () => Object.fromEntries(places().map(s => [s.id, s.name]));
// Names come from Stock's records.
const items = () => Object.fromEntries((state.data.records?.item || []).map(i => [i.id, i.name]));
const tz = () => state.site.timezone;
const day = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz(), weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
const shiftName = s => s.name ? `${s.name} shift` : 'day';
const hoursText = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} ${Math.round(h * 60) <= 1 ? 'minute' : 'minutes'}` : `${h.toFixed(1)} hours`;
const stationLink = id => state.robots.some(r => r.serial === id) ? `#/robot/${encodeURIComponent(id)}` : handMachines().find(m => m.id === id)?.href || `#/machine/${encodeURIComponent(id)}`;
const httpsLink = x => /^https:\/\//i.test(x || '') ? x : null;

const TABS = [['', 'Output'], ['parts', 'Parts and instructions'], ['replay', 'Replay a shift']];
// Parts and instructions are records: on a site that can't keep them there is no tab to add them in.
const tabs = view => `<nav class="subnav" aria-label="Flow">${TABS.filter(([k]) => k !== 'parts' || canSave(state.data)).map(([k, t]) => `<a href="#/flow${k && `/${k}`}"${k === view ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
const simulated = () => state.data.demo ? '<span class="prov simulated">Simulated</span>' : '';
const draw = (view, head, body, keep = null) => page(`${pageHead({ title: 'Flow', status: simulated(), ...head })}${tabs(view)}<div class="fl">${body}</div>`, 'flow', 'wide', keep);

export async function modulePage(view = '') {
  stopPlay(); const here = location.hash;
  await load(); if (location.hash !== here) return;   // gone to another page meanwhile
  if (view === 'parts' && canSave(state.data)) return partsPage();
  if (view === 'replay') return replayPage();
  return outputPage();
}

// ---- Output and what waits -----------------------------------------------------------------------------------------
const silent = n => `<span class="small muted">${num(n)} ${n === 1 ? 'hour' : 'hours'} sent no reading</span>`;
const madeCell = f => f.made == null ? '<span class="muted">No reading</span>' : !f.readings && !f.gaps ? '<span class="muted">Not started</span>' : `${num(f.made)}${f.gaps ? silent(f.gaps) : ''}`;
const ending = f => f.expected == null ? `<span class="muted">${esc(f.why)}</span>`
  : !f.left ? `<b>${num(f.expected)}</b><span class="small muted">No planned hours left</span>`
    : `<b>About ${num(f.expected)}</b><span class="small muted">${f.low == null ? esc(f.why) : f.low === f.high ? 'No spread in past hours' : `Likely ${num(f.low)} to ${num(f.high)}`}</span>`;

function outputPage() {
  const data = state.data, now = dataEnd();
  if (!state.robots.length) return draw('', { lead: 'Output is forecast from a robot\'s counts, and no robot has sent any yet.' }, '<p><a class="btn" href="#/connect">Connect a robot</a></p>');
  const stations = series(), robots = stations.slice(0, state.robots.length), week = weekOf(now, tz());
  // Each robot's own shift, running or next: one that doesn't work the night is forecast for its next morning.
  const rows = robots.map(s => { const span = shiftNow(now, ownShifts(s, state.site)); return { s, span, shift: forecast(s, { now, span, cfg: state.site }), week: forecast(s, { now, span: week, cfg: state.site }) }; });
  const one = !!shellData().line?.one, out = rows.at(-1), wait = waitingList(now, places());
  const worst = w => w.stalled ? Infinity : w.hours || 0, longest = w => w.stopped?.since ?? Infinity;
  const known = wait.filter(w => w.pile != null).sort((a, b) => worst(b) - worst(a) || longest(a) - longest(b)), unknown = wait.filter(w => w.pile == null);
  const pile = headline(wait), halted = unknown.filter(w => w.stopped).sort((a, b) => a.stopped.since - b.stopped.since);
  const span = out.span, what = span && `${span.running ? 'the' : 'the next'} ${shiftName(span)}`;
  const whenIs = x => !x ? '' : x.running ? `${shiftName(x)}, ends ${clock(x.to, tz())}` : `${shiftName(x)}, starts ${day(x.from)} at ${clock(x.from, tz())}`;
  const said = !span ? 'No working hours are planned, so there is nothing to forecast.'
    : out.shift.expected == null ? `${esc(out.s.name)}: ${esc(out.shift.why)}.`
      : `At this pace ${esc(out.s.name)} ends ${esc(what)} at about ${num(out.shift.expected)} parts${out.shift.low != null && out.shift.low !== out.shift.high ? `, likely ${num(out.shift.low)} to ${num(out.shift.high)}` : ''}.`;
  const lead = `${said}${!pile ? '' : pile.stopped && (pile.pile == null || pile.stopped.silent || pile.long) ? ` ${esc(pile.toName)} ${esc(pile.stopped.phrase)}.`
    : pile.current ? ` Parts are piling up before ${esc(pile.toName)}.` : ` Parts were piling up before ${esc(pile.toName)} at the end of its last shift.`}`;
  const table = `<div class="tablewrap"><table class="ftable stack-sm fl-out"><thead><tr><th scope="col">Robot</th><th scope="col">Shift, now or next</th><th scope="col">Made so far</th><th scope="col">End of that shift</th><th scope="col">This week so far</th><th scope="col">End of this week</th></tr></thead>
<tbody>${rows.map(r => `<tr><th scope="row"><a href="${stationLink(r.s.id)}">${esc(r.s.name)}</a></th><td>${esc(whenIs(r.span))}</td><td>${madeCell(r.shift)}</td><td>${ending(r.shift)}</td><td>${madeCell(r.week)}</td><td>${ending(r.week)}</td></tr>`).join('')}</tbody></table></div>`;
  const basis = `<details class="small muted fl-how"><summary>How these are worked out</summary><p>Parts are robot cycles${ppc() > 1 ? ` times ${ppc()} parts a cycle` : ''}. To what was made so far, Halberd adds the planned hours still to come at the average planned hour of the last 28 days. "Likely" is the range 8 in 10 past stretches of that many planned hours fell in, widened where needed to take in the forecast. With little history it rests on as few as 8 overlapping stretches. In the hours behind that average and the range, an hour with no reading counts as nothing made. Holidays, orders running out and new faults aren't known.</p></details>`;
  const lineSays = rows.length < 2 ? '' : `<p class="small muted">${one ? `These robots count as one line, so the line makes what ${esc(out.s.name)} counts. Don't add the rows together.` : 'These robots aren\'t one line, so each is forecast on its own and nothing is added up.'}</p>`;
  const waitRows = `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th scope="col">Waiting for</th><th scope="col">Waiting, by the counts</th><th scope="col">Work waiting</th><th scope="col">How sure</th></tr></thead>
<tbody>${known.map(w => `<tr><th scope="row"><a href="${stationLink(w.to)}">${esc(w.toName)}</a><span class="small muted">from ${esc(w.fromName)}, since ${esc(day(w.since))} ${clock(w.since, tz())}</span>${w.dropped ? `<span class="small muted">${esc(w.dropped)}.</span>` : ''}</th><td>${w.pile ? `<b>About ${num(w.pile)}</b> parts` : 'None that the counts show'}${w.pile ? '<span class="small muted">Scrapped or hand-moved parts still show as waiting</span>' : ''}</td><td>${w.stalled ? `The station ${w.stopped && (w.long || w.stopped.silent) ? esc(w.stopped.phrase) : w.current ? 'made nothing this shift' : 'made nothing in its last shift'}` : w.pile ? `About ${hoursText(w.hours)}` : 'None'}${w.long && !w.stopped && w.pile ? '<span class="small muted">Held up since the station stood still</span>' : ''}${w.scrap ? '<span class="small muted">Few enough to be ordinary scrap</span>' : ''}</td><td>${w.sure === 'fairly' ? 'Fairly sure' : 'A rough count'}<span class="small muted">${esc(w.basis)}.</span></td></tr>`).join('')}</tbody></table></div>
<details class="small muted fl-how"><summary>How what waits is counted</summary><p>Parts into one station less parts out of the next, hour by hour, over the shift now running or the last one both worked. After 4 hours or more in which the next station made nothing, the count runs on from where that began until it has made those parts up, for up to 14 days. Scrapped or hand-moved parts are never taken off, so they still show as waiting; where 5% scrap could explain the whole figure it raises no alert. Hours with a reading missing are left out of the comparison of the two counts, but what the next station made in them is still taken off. What was already waiting before the count starts isn't in it, and a counter can read low or high. "Fairly sure" needs counts within 5% of each other with no hour left out and no reading missing.</p></details>`;
  // A stopped station is said in the open, never folded away with the other moves that can't be counted.
  const line = w => `<li><b>${esc(w.fromName)} to ${esc(w.toName)}.</b> ${esc(w.why)}.</li>`, rest = unknown.filter(w => !w.stopped);
  const stops = halted.length ? `<ul class="fl-why">${halted.map(line).join('')}</ul>` : '', why = rest.length ? `<ul class="fl-why">${rest.map(line).join('')}</ul>` : '';
  const waitBody = !wait.length ? (canSave(data) ? `<div class="empty"><b>No move between stations is known yet.</b> Waiting is counted along a part's route. <a href="#/flow/parts">Add a part</a> with its steps.</div>` : '')
    : known.length ? `${stops}${waitRows}${why ? `<details class="fl-how"><summary>${rest.length === 1 ? 'One move where it can\'t be known' : `${words(rest.length, true)} moves where it can't be known`}</summary>${why}</details>` : ''}`
      : `<p>What waits can't be worked out here. It needs two stations where everything from one goes to the other, with counts that agree.</p>${stops}${why}`;
  draw('', { lead }, `<section><h2>Where the shift and week will end</h2>${table}${lineSays}${basis}</section>${waitBody && `<section><h2>Waiting between stations</h2>${waitBody}</section>`}`);
}

// ---- Parts, routes and instructions --------------------------------------------------------------------------------
let form = null;      // { kind: 'part' | 'note', id, value, errors }
const stepLine = (s, n) => `<li><a href="${stationLink(s.station)}">${esc(n[s.station] || 'A station no longer on this site')}</a> <span class="muted">${esc(String(s.minutes))} min${s.setup ? `, ${esc(String(s.setup))} min to set up` : ''}${s.whole ? ', once the whole order is there' : ''}${s.also?.length ? `, or ${esc(s.also.map(a => n[a] || a).join(', '))}` : ''}</span>${s.note ? `<span class="small muted">${esc(s.note)}</span>` : ''}</li>`;
const aboutName = (about, n) => about.startsWith('part:') ? parts().find(p => p.id === about.slice(5))?.name : n[about.slice(8)];
const noteHtml = x => `<b>${esc(x.title)}</b>${x.text ? `<span class="fl-text">${esc(x.text)}</span>` : ''}${httpsLink(x.link) ? `<a href="${esc(x.link)}" target="_blank" rel="noopener">Open the link<span class="vh"> for ${esc(x.title)} (opens in a new tab)</span></a>` : ''}`;

function partsPage(focus = null) {
  const data = state.data, n = names(), list = [...parts()].sort((a, b) => a.name.localeCompare(b.name)), its = items(), named = Object.keys(its).length > 0;
  const lead = list.length ? `${words(list.length, true)} ${list.length === 1 ? 'part has' : 'parts have'} a route through the factory.` : 'No parts yet. A part is what you make and the steps it takes.';
  const table = list.length ? `<div class="tablewrap"><table class="ftable stack-sm fl-parts"><thead><tr><th scope="col">Part</th><th scope="col">Steps, in order</th>${named ? '<th scope="col">Material</th>' : ''}${seesCosts() ? '<th scope="col">Price a piece</th>' : ''}<th scope="col"><span class="vh">Actions</span></th></tr></thead>
<tbody>${list.map(p => `<tr><th scope="row">${esc(p.name)}</th><td><ol class="fl-steps">${p.route.map(s => stepLine(s, n)).join('')}</ol></td>${named ? `<td>${p.material?.length ? p.material.map(m => `${esc(String(m.qty))} × ${its[m.item] ? esc(its[m.item]) : 'an item not in Stock'}`).join('<br>') : '<span class="muted">None listed</span>'}</td>` : ''}${seesCosts() ? `<td>${p.price == null ? '<span class="muted">Not set</span>' : `€${esc(Number(p.price).toFixed(2))}`}</td>` : ''}
<td><button type="button" class="quiet small" data-edit="${esc(p.id)}">Edit<span class="vh"> ${esc(p.name)}</span></button></td></tr>`).join('')}</tbody></table></div>` : '';
  const byAbout = [...notes()].sort((a, b) => String(aboutName(a.about, n)).localeCompare(String(aboutName(b.about, n))) || a.title.localeCompare(b.title));
  const noteTable = byAbout.length ? `<ul class="fl-notes">${byAbout.map(x => `<li><div><span class="small muted">${esc(aboutName(x.about, n) || 'Something no longer on this site')}</span>${noteHtml(x)}</div>
<div class="fl-acts"><button type="button" class="quiet small" data-note="${esc(x.id)}">Edit<span class="vh"> ${esc(x.title)}</span></button></div></li>`).join('')}</ul>`
    : '<div class="empty"><b>No instructions yet.</b> Write one, or give a link, and it shows on the robot\'s or machine\'s record and on orders for that part.</div>';
  draw('parts', { lead, sub: data.demo ? 'These are examples. What you save stays in this browser.' : '', actions: form ? '' : '<button type="button" id="flAdd">Add a part</button>' },
    `${form?.kind === 'part' ? partForm(n) : ''}<section><h2 id="flPartsH" tabindex="-1">Parts and their routes</h2>${table || '<p class="muted">Nothing to show yet.</p>'}</section>
<section><h2 id="flNotesH" tabindex="-1">Instructions</h2><p class="small muted">Notes beside a station or a part. What a step is worked to, with its revisions and checks, is in <a href="#/orders/instructions">Instructions, in Orders</a>.</p>${form?.kind === 'note' ? noteForm(n) : ''}${noteTable}${form ? '' : '<p><button type="button" class="secondary" id="flAddNote">Add an instruction</button></p>'}</section>`,
    focus ? '.fl' : null);
  bindParts();
  if (focus) document.querySelector(focus)?.focus();
}
const opt = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`;
const errorsHtml = e => e?.length ? `<div class="banner act" role="alert"><div>${e.map(x => `<p>${esc(x)}</p>`).join('')}</div></div>` : '';

function partForm(n) {
  const v = form.value, its = items(), ids = Object.keys(n);
  const stepRow = (s, i) => `<fieldset class="fl-row" data-step="${i}"><legend>Step ${i + 1}</legend>
<label>Where <select name="station">${opt('', 'Choose a robot or machine', s.station)}${ids.map(k => opt(k, n[k], s.station)).join('')}${s.station && !n[s.station] ? opt(s.station, 'No longer on this site', s.station) : ''}</select></label>
<label class="fl-min">Minutes a piece <input name="minutes" type="number" min="0.01" step="any" inputmode="decimal" value="${esc(String(s.minutes ?? ''))}"></label>
<label class="fl-min">Set-up, minutes an order <input name="setup" type="number" min="0" step="any" inputmode="decimal" value="${esc(String(s.setup ?? ''))}"></label>
<label class="fl-wide">What is done <input name="note" maxlength="200" value="${esc(s.note || '')}"></label>
<details class="fl-also"><summary>Others that can do this step${s.also?.length ? ` (${s.also.length})` : ''}</summary><div>${ids.filter(k => k !== s.station).map(k => `<label class="check"><input type="checkbox" name="also" value="${esc(k)}"${s.also?.includes(k) ? ' checked' : ''}> ${esc(n[k])}</label>`).join('')}</div></details>
${i ? `<label class="check"><input type="checkbox" name="whole"${s.whole ? ' checked' : ''}> Waits for the whole order from step ${i}</label>` : ''}
<button type="button" class="quiet small" data-drop="route:${i}">Remove step ${i + 1}</button></fieldset>`;
  const matRow = (m, i) => `<fieldset class="fl-row" data-mat="${i}"><legend>Material ${i + 1}</legend>
<label>Item <select name="item">${opt('', 'Choose an item', m.item)}${Object.entries(its).map(([k, t]) => opt(k, t, m.item)).join('')}${m.item && !its[m.item] ? opt(m.item, 'The item already on this part', m.item) : ''}</select></label>
<label class="fl-min">How much a piece <input name="qty" type="number" min="0.001" step="any" inputmode="decimal" value="${esc(String(m.qty ?? ''))}"></label>
<button type="button" class="quiet small" data-drop="material:${i}">Remove material ${i + 1}</button></fieldset>`;
  return `<section class="fl-form"><h2 id="flFormH" tabindex="-1">${form.id ? `Change ${esc(v.name)}` : 'Add a part'}</h2>${errorsHtml(form.errors)}
<form id="flPart" novalidate><div class="fl-top"><label>Part name <input name="name" maxlength="80" value="${esc(v.name)}" aria-describedby="flNameHint"></label>${seesCosts() ? `<label class="fl-min">Price a piece, euro <input name="price" type="number" min="0" step="any" inputmode="decimal" value="${esc(String(v.price ?? ''))}"></label>` : ''}</div>
<p class="small muted" id="flNameHint">Use the name your orders use, so each order finds its part.</p>
${v.route.map(stepRow).join('')}<p><button type="button" class="secondary small" data-more="route">Add a step</button></p>
${v.material.map(matRow).join('')}<p><button type="button" class="secondary small" data-more="material">Add material</button>${Object.keys(its).length ? '' : ' <span class="small muted">Items come from <a href="#/stock">Stock</a>.</span>'}</p>
<div class="row"><button type="submit">Save the part</button><button type="button" class="secondary" data-cancel>Cancel</button>${form.id ? '<button type="button" class="secondary danger" data-remove>Remove the part</button>' : ''}</div></form></section>`;
}
function noteForm(n) {
  const v = form.value;
  return `<div class="fl-form">${errorsHtml(form.errors)}<form id="flNote" novalidate>
<label>For <select name="about">${opt('', 'Choose a part, robot or machine', v.about)}<optgroup label="Robots and machines">${Object.keys(n).map(k => opt(`station:${k}`, n[k], v.about)).join('')}</optgroup><optgroup label="Parts">${parts().map(p => opt(`part:${p.id}`, p.name, v.about)).join('')}</optgroup></select></label>
<label>Title <input name="title" maxlength="80" value="${esc(v.title)}"></label>
<label>What to do <textarea name="text" rows="4" maxlength="1000">${esc(v.text)}</textarea></label>
<label>Link, starting with https:// <input name="link" type="url" maxlength="500" value="${esc(v.link)}"></label>
<div class="row"><button type="submit">Save the instruction</button><button type="button" class="secondary" data-cancel>Cancel</button>${form.id ? '<button type="button" class="secondary danger" data-remove>Remove the instruction</button>' : ''}</div></form></div>`;
}
// What is in the part form now, so a row can be added or taken away without losing what was typed.
function readPart(el) {
  const val = (box, name) => box.querySelector(`[name="${name}"]`)?.value ?? '';
  return { name: val(el, 'name'), price: val(el, 'price'),
    route: [...el.querySelectorAll('[data-step]')].map(b => ({ station: val(b, 'station'), minutes: val(b, 'minutes'), setup: val(b, 'setup'), whole: !!b.querySelector('[name="whole"]')?.checked, note: val(b, 'note'), also: [...b.querySelectorAll('[name="also"]:checked')].map(x => x.value) })),
    material: [...el.querySelectorAll('[data-mat]')].map(b => ({ item: val(b, 'item'), qty: val(b, 'qty') })) };
}
const blankStep = () => ({ station: '', minutes: '', note: '' });
function bindParts() {
  const root = document.querySelector('#page .fl'), head = document.getElementById('flAdd');
  const open = (kind, id, value) => { form = { kind, id, value, rev: value.rev, errors: [] }; partsPage(kind === 'part' ? '#flPart [name="name"]' : '#flNote [name="about"]'); };
  if (head) head.onclick = () => open('part', null, { name: '', price: '', route: [blankStep()], material: [] });
  const addNote = document.getElementById('flAddNote'); if (addNote) addNote.onclick = () => open('note', null, { about: '', title: '', text: '', link: '' });
  root.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { const p = parts().find(x => x.id === b.dataset.edit); open('part', p.id, structuredClone(p)); });
  root.querySelectorAll('[data-note]').forEach(b => b.onclick = () => { const x = notes().find(y => y.id === b.dataset.note); open('note', x.id, { ...x }); });
  const el = root.querySelector('#flPart') || root.querySelector('#flNote'); if (!el) return;
  const isPart = el.id === 'flPart', kind = isPart ? 'part' : 'instruction', back = isPart ? '#flPartsH' : '#flNotesH';
  const done = () => { form = null; partsPage(back); };
  el.querySelector('[data-cancel]').onclick = done;
  // Kept as it is typed, so a look at another tab loses nothing.
  el.oninput = () => { form.value = isPart ? readPart(el) : Object.fromEntries(new FormData(el)); };
  if (isPart) {
    el.querySelectorAll('[data-more]').forEach(b => b.onclick = () => { const v = readPart(el), k = b.dataset.more; v[k].push(k === 'route' ? blankStep() : { item: '', qty: '' }); form.value = v; partsPage(k === 'route' ? `[data-step="${v.route.length - 1}"] select` : `[data-mat="${v.material.length - 1}"] select`); });
    el.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { const v = readPart(el), [k, i] = b.dataset.drop.split(':'); v[k].splice(+i, 1); form.value = v; partsPage(`[data-more="${k}"]`); });
  }
  const was = () => recordsOf(state.data, kind).find(x => x.id === form.id);
  const remove = el.querySelector('[data-remove]');
  if (remove) remove.onclick = async () => {
    const x = was(), name = x.name || x.title;
    if (!await ask(`Remove ${name}? ${isPart ? 'Orders keep their name but lose their route.' : 'It will no longer show beside the work.'}`, `Remove ${isPart ? 'the part' : 'the instruction'}`)) return;
    await busy(remove, async () => { await removeRecord(state.data, kind, x.id, { note: `Removed the ${kind} ${name}` }); done(); say('Removed.'); });
  };
  el.onsubmit = e => {
    e.preventDefault();
    if (form.id && !was()) { form.errors = ['This was removed while you were changing it. Cancel, then add it again.']; return partsPage(isPart ? '#flPart [name="name"]' : '#flNote [name="about"]'); }
    const value = isPart ? readPart(el) : Object.fromEntries(new FormData(el));
    const r = isPart ? checkPart(value, { parts: parts(), id: form.id }) : checkInstruction(value);
    if (r.errors.length) { form.value = value; form.errors = r.errors; return partsPage(isPart ? '#flPart [name="name"]' : '#flNote [name="about"]'); }
    busy(el.querySelector('[type="submit"]'), async () => {
      const name = r.rec.name || r.rec.title;
      await saveRecord(state.data, kind, { ...(was() || {}), ...r.rec, ...(form.id ? { rev: form.rev } : {}) }, { note: `Saved the ${kind} ${name}`, by: myName() });
      done(); say(`Saved ${name}.`);
    });
  };
}

// ---- Replay a shift ------------------------------------------------------------------------------------------------
const play = { timer: null, key: null, at: 0 };
function stopPlay() { clearInterval(play.timer); play.timer = null; const b = document.getElementById('flPlay'); if (b) b.textContent = 'Play'; document.getElementById('flWords')?.setAttribute('aria-live', 'polite'); }
addEventListener('hashchange', stopPlay);
const TONE = { running: 'work', waiting: 'idle', stopped: 'fault', none: 'off' };
const STATE_WORD = { running: 'Running', waiting: 'Mostly waiting', stopped: 'Stopped or alarmed', none: 'No reading' };

function replayPage() {
  const now = dataEnd(), stations = series(), shifts = shiftsBack(stations, { now, cfg: state.site });
  if (!shifts.length) return draw('replay', { lead: 'There is no shift to play back yet. One appears after a robot has sent readings during working hours.' }, '');
  // Opens on the newest shift that most stations sent readings in: a night run by one cell is in the list, not in front, and so is a shift only an hour old.
  const sent = s => stations.filter(x => [...x.hours.keys()].some(t => t >= s.from && t < s.to)).length;
  if (!shifts.some(s => s.key === play.key)) { play.key = (shifts.find(s => s.to - s.from >= 7200 && sent(s) * 2 > stations.length) || shifts[0]).key; play.at = 0; }
  const span = shifts.find(s => s.key === play.key), hours = [];
  for (let t = span.from; t < span.to; t += 3600) hours.push(t);
  play.at = Math.min(play.at, hours.length - 1);
  const label = s => `${day(s.from)}, ${s.name ? `${s.name}, ` : ''}${clock(s.from, tz())} to ${clock(s.to, tz())}${s.to === now && shiftNow(now, state.site)?.from === s.from ? ', so far' : ''}`;
  draw('replay', { lead: 'A past shift on the floor plan, one hour at a time.', sub: 'The readings are hourly. Only a stop or an alarm has its own time.' },
    `<div class="fl-bar"><label>Shift <select id="flShift">${shifts.map(s => opt(s.key, label(s), play.key)).join('')}</select></label>
<div class="fl-ctl"><button type="button" id="flPlay">Play</button><button type="button" class="secondary" id="flPrev">Previous hour</button><button type="button" class="secondary" id="flNext">Next hour</button></div>
<label class="fl-slide">Hour <input type="range" id="flAt" min="0" max="${hours.length - 1}" step="1" value="${play.at}"></label></div>
<div class="fl-replay"><div><div class="fl-map" id="flMap"></div>${state.data.fleet ? '<p class="small muted">Humanoids and mobile robots aren\'t replayed: this shows the arms and machines.</p>' : ''}</div><div><h3 id="flTime"></h3><p id="flWords" aria-live="polite"></p><div id="flRows"></div></div></div>`);
  // A copy of each robot and machine with only what it is, not how it is today: the plan colours and words the hour replayed.
  const { all } = agentKit(), still = ({ id, kind, name, model, type, area }) => ({ id, kind, name, model, type, area });
  const layout = mapItems({ rows: all.rows.filter(r => r.kind === 'arm').map(still), machines: all.machines.map(still) }).layout;
  const mapId = s => s.kind === 'machine' ? `m:${s.id}` : s.id;
  const box = document.getElementById('flMap'), slide = document.getElementById('flAt');
  const size = floorSize(box);
  const show = () => {
    const t = hours[play.at], rows = moment(stations, t), stationOf = Object.fromEntries(stations.map((s, i) => [mapId(s), rows[i]]));
    const map = sz => planView(layout, { ...sz, label: 'The floor in this hour', names: Object.fromEntries(stations.map(s => [mapId(s), s.name])),
      tone: Object.fromEntries(Object.entries(stationOf).map(([k, r]) => [k, TONE[r.state]])),
      word: Object.fromEntries(Object.entries(stationOf).map(([k, r]) => [k, r.state === 'none' ? 'No reading' : r.stops.length ? `${r.n} made, ${r.stops.length} ${r.stops.length === 1 ? (r.kind === 'machine' ? 'alarm' : 'stop') : (r.kind === 'machine' ? 'alarms' : 'stops')}` : `${r.n} made`])) });
    box.innerHTML = map(size); fitFloor(box, map, size);
    // The drawing repeats the words beside it, so it is left out for a screen reader and nothing in it takes focus.
    const svg = box.querySelector('svg.fv'); svg.setAttribute('aria-hidden', 'true'); svg.querySelectorAll('[tabindex]').forEach(x => { x.removeAttribute('tabindex'); x.removeAttribute('role'); });
    const time = `${day(t)}, ${clock(t, tz())} to ${clock(t + 3600, tz())}`;
    document.getElementById('flTime').textContent = time;
    slide.value = play.at; slide.setAttribute('aria-valuetext', time);
    const stops = rows.flatMap(r => r.stops.map(s => ({ ...s, name: r.name }))).sort((a, b) => a.at - b.at), none = rows.filter(r => r.state === 'none');
    const made = rows.filter(r => r.kind === 'robot' && r.n != null);
    document.getElementById('flWords').textContent = stops.length ? stops.map(s => `${s.name} ${s.alarm ? 'had an alarm' : 'stopped'} at ${clock(s.at, tz())}: ${s.kind.toLowerCase()}.`).join(' ')
      : made.length ? `No stops or alarms. ${none.length ? `No reading from ${none.map(r => r.name).join(', ')}.` : 'Every station sent a reading.'}` : 'No reading from any robot in this hour.';
    document.getElementById('flRows').innerHTML = `<table class="ftable fl-hour"><caption class="vh">${esc(momentText(rows, t, tz()))}</caption><thead><tr><th scope="col">Station</th><th scope="col">Made</th><th scope="col">Running</th><th scope="col">What happened</th></tr></thead><tbody>${rows.map(r => `<tr><th scope="row">${esc(r.name)}</th><td>${r.n == null ? '<span class="muted">No reading</span>' : num(r.n)}</td><td>${r.share == null ? '<span class="muted">Unknown</span>' : `${Math.round(r.share * 100)}%`}</td><td>${STATE_WORD[r.state]}</td></tr>`).join('')}</tbody></table>`;
    document.getElementById('flPrev').disabled = play.at === 0; document.getElementById('flNext').disabled = play.at === hours.length - 1;
  };
  show();
  const step = to => { play.at = Math.max(0, Math.min(hours.length - 1, to)); show(); };
  document.getElementById('flShift').onchange = e => { stopPlay(); play.key = e.target.value; play.at = 0; replayPage(); document.getElementById('flShift').focus(); };
  slide.oninput = () => { stopPlay(); step(+slide.value); };
  document.getElementById('flPrev').onclick = () => { stopPlay(); step(play.at - 1); };
  document.getElementById('flNext').onclick = () => { stopPlay(); step(play.at + 1); };
  document.getElementById('flPlay').onclick = e => {
    if (play.timer) return stopPlay();
    if (play.at === hours.length - 1) step(0);
    e.target.textContent = 'Pause'; document.getElementById('flWords').setAttribute('aria-live', 'off');
    play.timer = setInterval(() => { if (!box.isConnected) return stopPlay(); step(play.at + 1); if (play.at === hours.length - 1) stopPlay(); }, 2000);
  };
}

// ---- On a robot's, a machine's or an order's own record ------------------------------------------------------------
const notesBlock = list => list.length ? `<ul class="fl-notes">${list.map(x => `<li><div>${noteHtml(x)}</div></li>`).join('')}</ul>` : '<p class="muted small">No instructions for this yet. <a href="#/flow/parts">Add one</a></p>';

export async function stationLinks(box, id) {
  await load(); if (!box?.isConnected) return;   // no box: the page was left before this file arrived
  const n = names(), L = linksOf({ id, names: n, machines: state.machines.map(x => x.m.id), line: state.data.settings.line || [], parts: parts(), jobs: state.data.settings.jobs || [], hours: state.robots.find(r => r.serial === id)?.hours || [] });
  // On a site that can't keep records an empty row could never be filled, so it is left out.
  const keeps = canSave(state.data), link = k => `<a href="${stationLink(k)}">${esc(n[k] || k)}</a>`;
  const row = (label, list, more = '') => list.length ? `<dt>${label}</dt><dd>${list.join(', ')}${more}</dd>` : keeps ? `<dt>${label}</dt><dd><span class="muted">None recorded</span></dd>` : '';
  const partIds = new Set(L.parts.map(p => `part:${p.id}`));
  const rows = `${L.robot ? `<dt>Gripper</dt><dd>${L.gripper ? `${L.gripper} <span class="muted">(from what its monitor measures)</span>` : '<span class="muted">Not known</span>'}</dd>` : ''}
${row(L.robot ? 'Machine' : 'Robot', L.machines.map(link), ' <span class="muted">(by name)</span>')}
${L.line.length ? row('Line', L.line.map(link), ' <span class="muted">(as listed in Settings)</span>') : keeps ? '<dt>Line</dt><dd><span class="muted">Not in a line</span></dd>' : ''}
${row('Takes parts from', L.previous.map(link))}${row('Passes parts to', L.next.map(link))}
${row('Parts', L.parts.map(p => `<a href="#/flow/parts">${esc(p.name)}</a>`))}
${row('Orders', L.orders.map(j => `<a href="#/job/${encodeURIComponent(j.id)}">${esc(j.name)}</a>`))}`;
  // With nothing to say, no heading either.
  box.innerHTML = `${rows.trim() ? `<p class="fsec">Linked to</p><dl class="ws-dl">${rows}</dl> ` : ''}${canSave(state.data) ? `<p class="fsec">Instructions</p>${notesBlock(notes().filter(x => x.about === `station:${id}` || partIds.has(x.about)))}` : ''}`;
}
// The instructions beside a task: closed until asked for, and nothing at all when none is written for its robot or machine.
export async function taskNotes(boxes, tasks) {
  await load();
  const written = notes().filter(x => x.about.startsWith('station:')).map(x => { const id = x.about.slice(8); return { x, id, about: isAbout(state.robots.some(r => r.serial === id) ? id : `m:${id}`) }; }), n = names();
  for (const box of boxes) {
    const t = tasks.find(w => w.id === box.dataset.instr), own = t ? written.filter(w => w.about(t)) : [];
    if (own.length && box.isConnected) box.innerHTML = `<details class="small fl-task"><summary>${own.length === 1 ? 'Instruction' : `${own.length} instructions`} for ${esc(n[own[0].id] || 'this station')}</summary>${notesBlock(own.map(w => w.x))}</details>`;
  }
}
export async function jobFlow(box, job) {
  if (!canSave(state.data)) return;
  await load(); if (!box?.isConnected) return;   // no box: the page was left before this file arrived
  const p = partFor(job, parts()), n = names();
  if (!p) { box.innerHTML = `<h2>Route and instructions</h2><p class="muted small">No part is called ${esc(job.name)}. <a href="#/flow/parts">Add it in Flow</a></p>`; return; }
  const about = new Set([`part:${p.id}`, ...p.route.map(s => `station:${s.station}`)]);
  box.innerHTML = `<h2>Route and instructions</h2><ol class="fl-steps">${p.route.map(s => stepLine(s, n)).join('')}</ol>${notesBlock(notes().filter(x => about.has(x.about)))}`;
}
