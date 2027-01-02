// Work (#/orders/work and /<station>): the steps of the released plan at each robot and machine, and what the people there report: begun, how many
// are good, scrap or waiting for rework so far, stopped and why, finished, checked. Each step shows the instruction it is worked to, and a report names it. The rules
// are in engine/stepwork.js and supabase/stepwork.sql. With no connection a report waits on this device (waiting.js), if this page was open before it went. A report
// tells people where the work stands. It moves no machine, and it is never added to what a cell counts by itself.
import { state, page, say, ask as sure, busy, num, words } from './app.js';
import { newId, freshRecords, recordsOf } from './records.js';
import { mayWork } from './limit.js';
import { waiting, others, dropWaiting, sendWaiting } from './waiting.js';
import { withWaiting } from './engine/waiting.js';
import { current, limitsText, isLook } from './engine/methods.js';
import { canPlan, loadPlan, reportStep } from './plans.js';
import { stepsOf, isOpenJob } from './engine/stepwork.js';
import { nameAt, stateText, madeText, workText } from './stepwork-text.js';
import { mark } from './marks.js';
import { esc, session } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many, key = x => `${x.o.job}|${x.n}`;
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
let form = null;   // { at: 'job|step', what: 'count', 'mend', 'block', 'pass' or 'fail' }, the one form that is open

// Why only a stop can be reported at a step: it is on hold, or there is nothing known to work to. '' when neither.
const shut = x => x.held ? (x.held.unread ? 'Quality holds could not be read just now, so only a stop can be reported. Reload to try again.' : `${esc(x.held)}. Only a stop can be reported until <a href="#/quality/order/${encodeURIComponent(x.o.job)}">the hold is cleared</a>.`)
  : x.to === undefined ? 'The instructions could not be read just now, so only a stop can be reported. Reload to try again.' : x.to?.state === 'withdrawn' ? `The instruction for this step was withdrawn: ${esc(x.to.why)}${/[.!?]$/.test(x.to.why) ? '' : '.'} Only a stop can be reported until <a href="${methodLink(x)}">there is a new one</a>.` : '';
const methodLink = x => `#/orders/instructions/${encodeURIComponent(`${x.o.part}.${x.n}`)}`;
function buttons(x) {
  if (!mayWork()) return '';
  const b = (what, text, quiet) => `<button type="button" class="${quiet ? 'linkbtn' : 'secondary small'}" data-sw="${what}" data-swat="${esc(key(x))}" aria-label="${text}, ${esc(x.o.name)} step ${x.n}">${text}</button>`;
  if (shut(x)) return x.state === 'going' || x.state === 'waiting' ? b('block', 'Report a stop', true) : '';
  if (x.state === 'done') return b('reopen', 'Open it again', true);
  if (x.state === 'checking') return `${b('pass', 'Check the step')} ${b('fail', 'Send it back', true)}`;
  const mend = x.rework > 0 && b('mend', 'Report the rework');
  if (x.state === 'blocked') return [b('clear', 'Clear the stop'), x.now.began != null && b('count', 'Report the count'), mend, x.now.began != null && b('hours', 'Type the hours', true)].filter(Boolean).join(' ');
  if (x.state === 'going') return [b('count', 'Report the count'), mend, x.good + x.scrap > 0 && !x.rework && b('done', 'Finish the step'), b('hours', 'Type the hours', true), b('block', 'Report a stop', true)].filter(Boolean).join(' ');
  return [x.ready && b('start', 'Start the step'), b('block', 'Report a stop', true)].filter(Boolean).join(' ');
}
const figure = (name, label, value) => `<label>${label} <input name="${name}" type="number" min="0" max="1000000" step="1" inputmode="numeric" value="${value}"></label>`;
const FORMS = {
  count: x => [`${figure('good', 'Good so far', x.now.good || '')}${figure('scrap', 'Scrap so far', x.now.scrap)}${figure('rework', 'Waiting for rework', x.now.rework || 0)}`, 'Save the count', 'All that has been made at this step so far, not only since the last report. A piece is good, scrap or waiting for rework, never two of them.'],
  mend: x => [`${figure('good', 'Came good', '')}${figure('scrap', 'Are scrap', '')}`, 'Save the rework', `Of the ${num(x.rework)} waiting for rework: how many are dealt with now.`],
  block: () => ['<label class="wide">What is stopping it <input name="why" maxlength="200"></label>', 'Report the stop'],
  hours: x => [`<label>Hours so far <input name="hours" type="number" min="0" max="100000" step="0.25" inputmode="decimal" value="${x.now.hours ?? ''}"></label>`, 'Save the hours', 'All the time people have put into this step so far, added together. Only the total is kept with the step, with your name as the one who typed it.'],
  fail: () => ['<label class="wide">What is wrong <input name="why" maxlength="200"></label>', 'Send it back'],
  pass: x => [(x.to?.checks || []).map((c, k) => isLook(c) ? `<label>${esc(c.what)} <select name="f${k}"><option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option></select></label>` : `<label>${esc(c.what)}${c.unit ? `, ${esc(c.unit)}` : ''} <input name="f${k}" type="text" inputmode="decimal" autocomplete="off" aria-describedby="swLim${k}"><span class="small muted" id="swLim${k}">${esc(limitsText(c))}</span></label>`).join(''), 'Pass the step', x.now.by === 'You' || x.now.by === session()?.email ? 'You finished this step yourself. Better that someone else checks it; if you do, the record says so.' : ''],
};
const formOf = x => { if (form?.at !== key(x)) return ''; const [fields, go, note] = FORMS[form.what](x);
  return `<form id="swForm" class="jobform" novalidate>${fields}<p class="od-acts"><button type="submit">${go}</button> <button type="button" class="secondary" id="swCancel">Cancel</button></p>${note ? `<p class="small muted">${note}</p>` : ''}</form>`; };

// What the step is worked to, folded away once it has been read: a report names the revision shown here.
const toldHtml = x => !x.to || x.to.state !== 'approved' ? '' : `<details class="od-more sw-told"${x.state === 'waiting' && x.ready ? ' open' : ''}><summary>Work to revision ${x.to.n}: ${esc(x.to.title)}</summary><ol class="od-basis">${x.to.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ol>${x.to.checks.length ? `<p class="small">Checked before the step is finished: ${x.to.checks.map(c => `${esc(c.what)}${limitsText(c) && `, ${esc(limitsText(c))}`}`).join('; ')}.</p>` : ''}</details>`;
const foundHtml = (x, list) => { const f = x.now?.found, m = f && list.find(y => y.id === x.now.method); return !f ? '' : `<span class="small od-sub">${m?.checks.length ? `Checked: ${m.checks.map((c, k) => isLook(c) ? `${esc(c.what)}, yes` : `${esc(c.what)} ${esc(f.values[k])}${c.unit ? ` ${esc(c.unit)}` : ''}`).join('; ')}. ` : ''}${f.finished === x.now.by ? 'Checked by the same person who finished it.' : `Finished by ${esc(f.finished)}, checked by ${esc(x.now.by)}.`}</span>`; };

function row(x, kit) {
  const { o, now } = x, why = shut(x), counted = kit.madeAt(o.job, x.station), drawn = (o.drawings || []).map(d => d.label).join(' and ');
  return `<li class="sw-row"><div><b>${esc(o.name)}</b>, step ${x.n} of ${o.steps.length}: ${esc(x.note || 'no note')}
<span class="small od-sub">${stateText(x)}${now ? `. Reported by ${esc(now.by === 'You' ? 'you' : now.by)}, ${esc(clock(now.made ?? now.at))}${now.waiting ? '. Waits on this device to be sent' : now.made ? ', with no connection' : ''}` : ''}</span>${x.state === 'blocked' ? `<span class="od-sub">${esc(now.why)}</span>` : ''}${x.state === 'going' && now.why ? `<span class="od-sub">Sent back: ${esc(now.why)}</span>` : ''}${why ? `<span class="small od-sub">${why}</span>` : ''}${foundHtml(x, kit.methods || [])}${toldHtml(x)}
<span class="small muted od-sub">${[x.good != null && `${madeText(x)} reported, of ${num(o.qty)} ordered`, x.here > 0 && `${num(x.here)} waiting here`, x.now?.hours != null && `${x.now.hours.toLocaleString('en-IE')} ${x.now.hours === 1 ? 'hour' : 'hours'} of people’s time`, x.state !== 'done' && x.good == null && workText(x), drawn && `Drawing: ${esc(drawn)}`].filter(Boolean).join('. ')}</span>
${counted > 0 ? `<span class="small muted od-sub">${esc(nameAt(x.station))} has counted ${num(counted)} by itself since this order started there.</span>` : ''}</div><div class="od-acts">${buttons(x)}</div>${formOf(x)}</li>`;
}

export async function workPage(sub, kit) {
  const data = state.data, here = location.hash;
  if (canPlan(data) && !kit.methods) { await readMethods(kit); if (location.hash !== here) return; if (waiting(data).length && !data.planAsOf) sendSoon(data, () => { if (location.hash === here && !form) { say(''); kit.refresh(); } }); }
  draw(sub, kit, here);
}
// The instructions as they are now; with no connection, as they were last read (the database looks again when a report arrives). null: not known, which is not none.
async function readMethods(kit) { const d = state.data; try { await freshRecords(d, ['method']); kit.methods = recordsOf(d, 'method'); } catch (e) { kit.methods = e instanceof TypeError && d.records?.method || null; } }
let watching = null;
// What waits is sent when the browser says the connection is back, and every half minute while this page is open. after: draws the page again once any was answered.
function sendSoon(data, after) {
  clearInterval(watching?.timer); if (watching) removeEventListener('online', watching.go);
  const go = async () => { if (state.data !== data || !waiting(data).some(x => !x.no)) return stop(); const was = waiting(data).filter(x => !x.no).length; await sendWaiting(data); if (waiting(data).filter(x => !x.no).length !== was) after(); };
  const stop = () => { clearInterval(watching?.timer); removeEventListener('online', watching?.go); watching = null; };
  watching = { go, timer: setInterval(go, 30000) }; addEventListener('online', go); go();
}
const ASKED = { start: () => 'Started', count: a => `Count: ${num(a.good)} good, ${num(a.scrap)} scrap${a.rework ? `, ${num(a.rework)} waiting for rework` : ''}`, mend: a => `Rework: ${num(a.good)} came good, ${num(a.scrap)} scrap`, block: a => `Stopped: ${a.why}`, clear: () => 'Stop cleared', done: () => 'Finished', pass: () => 'Checked and passed', fail: a => `Sent back: ${a.why}`, reopen: () => 'Opened again', hours: a => `Hours: ${num(a.hours)}` };
function waitHtml(data, stuck, plan) {
  const list = waiting(data).filter(x => !x.no), far = others(data), of = a => `${plan.orders.find(o => o.job === a.job)?.name || 'An order that is no longer in the plan'}, step ${a.step}`;
  return `${data.planAsOf ? `<p class="small">${mark('watch')}No connection. This is what was read ${esc(clock(data.planAsOf))}. You can go on reporting: it waits on this device and is checked when it is sent.</p>` : ''}
${list.length ? `<p class="od-acts" role="status"><span>${words(list.length, true)} ${s(list.length, 'report waits', 'reports wait')} on this device to be sent.</span> <button type="button" class="secondary small" id="swSend">Send now</button></p>` : ''}
${far ? `<p class="small">${words(far, true)} ${s(far, 'report', 'reports')} made under another account ${s(far, 'waits', 'wait')} here until that person signs in on this device.</p>` : ''}
${stuck.length ? `<h2>${mark('watch')}Reports that were not kept</h2><ul class="sw-list">${stuck.map(x => `<li class="sw-row"><div><b>${esc(of(x.ask))}</b>: ${esc((ASKED[x.ask.what] || (() => x.ask.what))(x.ask))}<span class="small muted od-sub">Made ${esc(clock(x.ask.made))} by ${esc(x.by)}</span><span class="small od-sub">${x.no ? 'Not kept' : 'It no longer fits what the site has'}: ${esc(x.why)}.</span></div><div class="od-acts"><button type="button" class="linkbtn" data-swdrop="${esc(x.ask.id)}" aria-label="Remove this report, ${esc(of(x.ask))}">Remove it</button></div></li>`).join('')}</ul>` : ''}`;
}
function draw(sub, kit, here) {
  const data = state.data, off = why => page(kit.frame('', `<p>${why}</p>`), 'orders');
  if (!canPlan(data)) return off('Work is reported against a released plan, and the site\'s own records are not switched on for this site yet.');
  if (!data.plan) return off('The released plan could not be read just now. Reload to try again.');
  const plan = data.plan.plans.reduce((a, p) => !a || p.version > a.version ? p : a, null);
  if (!plan) return off('No plan has been released yet. Its steps show here, under the robot or machine each is done at. <a href="#/orders/plan">Release a plan</a>');
  const jobs = data.settings.jobs || [], { work, stuck } = withWaiting({ jobs, plans: data.plan.plans, work: data.plan.work, holds: data.records?.hold || null, inspections: data.records?.inspection || [], methods: kit.methods }, waiting(data));
  const all = plan.orders.filter(o => isOpenJob(data.settings.jobs || [], o.job)).flatMap(o => { const held = kit.hold(o.job); return stepsOf(o, work, held).map(x => ({ ...x, o, to: kit.methods ? current(kit.methods, o.part, x.n, x.station) : undefined })); });
  const stations = [...new Set(all.map(x => x.station))], at = stations.includes(sub) ? sub : '', shown = at ? [at] : stations, count = st => all.filter(x => x.state === st && (!at || x.station === at)).length;
  const held = new Set(all.filter(x => x.held && !x.held.unread && (!at || x.station === at)).map(x => x.o.job)).size, can = all.filter(x => x.state === 'waiting' && x.ready && !shut(x) && (!at || x.station === at)).length, bare = plan.orders.filter(o => !o.steps?.length && isOpenJob(data.settings.jobs || [], o.job));
  const lead = !all.length ? `Version ${plan.version} of the plan has no steps left to work on.` : `Version ${plan.version} of the plan${at ? `, at ${nameAt(at)}` : ''}: ${words(count('going'))} ${s(count('going'), 'step')} in progress, ${can ? words(can) : 'none'} that can start${count('blocked') ? `, ${words(count('blocked'))} stopped` : ''}${count('checking') ? `, ${words(count('checking'))} waiting for a check` : ''}.${held ? ` ${words(held, true)} ${s(held, 'order is', 'orders are')} on hold.` : ''}${all.some(x => x.held?.unread) ? ' Quality holds could not be read just now.' : ''}`;
  const rank = { blocked: 0, checking: 1, going: 2, waiting: 3, done: 4 }, order = (a, b) => rank[a.state] - rank[b.state] || b.ready - a.ready || (a.o.from ?? Infinity) - (b.o.from ?? Infinity);
  page(kit.frame(lead, `<div class="od-body">${waitHtml(data, stuck, plan)}${sub && !at ? `<p>${mark('watch')}No step of this plan is at ${esc(nameAt(sub))}.</p>` : ''}
${stations.length > 1 ? `<label class="sw-pick">Show <select id="swAt"><option value="">Every robot and machine</option>${stations.map(id => `<option value="${esc(id)}"${id === at ? ' selected' : ''}>${esc(nameAt(id))}</option>`).join('')}</select></label>` : ''}
${shown.map(id => { const mine = all.filter(x => x.station === id).sort(order), left = mine.filter(x => x.state !== 'done'), done = mine.filter(x => x.state === 'done');
    return `<h2>${esc(nameAt(id))}</h2>${left.length ? `<ul class="sw-list">${left.map(x => row(x, kit)).join('')}</ul>` : '<p>Every step here is reported finished.</p>'}${done.length ? `<details class="od-more"${done.some(x => form?.at === key(x)) ? ' open' : ''}><summary>${words(done.length, true)} reported finished</summary><ul class="sw-list">${done.map(x => row(x, kit)).join('')}</ul></details>` : ''}`; }).join('')}
${bare.length ? `<p class="small">No steps for ${bare.map(o => `<a href="#/job/${encodeURIComponent(o.job)}">${esc(o.name)}</a>`).join(', ')}: no route was kept for the part when the plan was released.</p>` : ''}
<p class="small muted sw-foot">Counts here are what people report, and a step is worked to the newest approved <a href="#/orders/instructions">instruction</a>. They are kept apart from the parts a cell counts by itself, and finishing every step does not mark the order finished. Hours of work are the pieces left to make on release, times the part's minutes at that step. Nothing here starts or stops a machine.</p></div>`), 'orders');

  // The focus waits for the page's windows to be drawn (frameSections in app.js): moving a button there would drop it.
  const redraw = focus => { if (location.hash !== here) return; draw(sub, kit, here); queueMicrotask(() => { const at = [focus || []].flat().map(q => document.querySelector(q)).find(Boolean); (at || document.querySelector('#page h1'))?.focus({ preventScroll: true }); at?.closest('.sw-row')?.scrollIntoView({ block: 'nearest' }); }); };
  const find = k => all.find(x => key(x) === k), btn = (what, k) => `[data-sw="${what}"][data-swat="${CSS.escape(k)}"]`;
  kit.refresh = async () => { await Promise.all([loadPlan(data, { keep: true }), kit.again(), readMethods(kit)]); redraw(); };
  const TEXT = { start: 'Started', count: 'Count saved', mend: 'Rework saved', block: 'Stop reported', clear: 'Stop cleared', done: 'Step finished', pass: 'Step passed', fail: 'Step sent back', reopen: 'Step opened again', hours: 'Hours saved' };
  // A step's answer can come while the form at another is open: that form stays, with what is typed in it and the cursor where it was.
  const keepForm = () => {
    const was = document.getElementById('swForm'), typed = [...was.elements].filter(i => i.name).map(i => [i.name, i.value]), on = was.contains(document.activeElement) && document.activeElement.name;
    redraw(on ? `#swForm [name=${on}]` : null);
    const now = document.getElementById('swForm'); if (now) for (const [n, v] of typed) now.elements[n].value = v;
  };
  const send = async (x, what, more = {}) => {
    const mine = form, ask = { id: newId(), job: x.o.job, step: x.n, version: plan.version, n: x.now?.n || 0, what, ...(x.to && { method: x.to.id }), ...more }; let waits = false;
    try { waits = await reportStep(data, ask, `${TEXT[what]}: step ${x.n} of ${x.o.name}${more.why ? `, ${more.why}` : ''}`.slice(0, 120)); }
    catch (e) {
      // An answer that was lost: read again, and if the report is there it was kept.
      await Promise.all([loadPlan(data, { keep: true }), kit.again(), readMethods(kit)]).catch(() => {});
      if (!data.plan?.work.some(w => w.id === ask.id)) { if (form && form !== mine) keepForm(); else redraw(form ? '#swForm :is(input, select)' : null); return say(`Not kept: ${e.message.replace(/\.$/, '')}.`, true); }
    }
    if (form && form !== mine && location.hash === here && document.getElementById('swForm')) keepForm();
    else { form = null; redraw(what === 'done' || what === 'pass' ? btn('pass', key(x)) : ['pass', 'done', 'count', 'start'].map(w => btn(w, key(x)))); }
    say(waits ? `${TEXT[what]}. It waits on this device until there is a connection.` : what === 'done' && data.plan?.work.find(w => w.job === ask.job && w.step === ask.step)?.state === 'checking' ? 'Step finished. It waits for its check.' : `${TEXT[what]}.`);
    if (waits) sendSoon(data, () => { if (location.hash === here && !form) { say(''); kit.refresh(); } });
  };
  const pick = document.getElementById('swAt'); if (pick) pick.onchange = () => { form = null; location.hash = `#/orders/work${pick.value ? `/${encodeURIComponent(pick.value)}` : ''}`; };
  document.querySelectorAll('[data-sw]').forEach(b => b.onclick = () => {
    const x = find(b.dataset.swat), what = b.dataset.sw;
    if (FORMS[what] && (what !== 'pass' || x.to?.checks.length)) { form = { at: b.dataset.swat, what }; return redraw('#swForm :is(input, select)'); }
    if (what === 'pass') return busy(b, () => send(x, what, { found: [] }));
    return busy(b, () => send(x, what));
  });
  const now = document.getElementById('swSend'); if (now) now.onclick = () => busy(now, async () => { const n = await sendWaiting(data), left = waiting(data).filter(x => !x.no).length; await kit.refresh(); say(left ? 'There is still no connection. They go on waiting here.' : n ? `${words(n, true)} ${s(n, 'report', 'reports')} sent.` : 'None could be kept: see why below.', !!left); });
  document.querySelectorAll('[data-swdrop]').forEach(b => b.onclick = async () => { if (!await sure('Remove this report from the device? It was not kept on the site, so nothing else will have it.', 'Remove the report')) return; dropWaiting(data, b.dataset.swdrop); redraw(); say('Removed.'); });
  const f = document.getElementById('swForm'); if (!f) return;
  document.getElementById('swCancel').onclick = () => { const { at: k, what } = form; form = null; redraw(btn(what, k)); };
  f.onsubmit = e => { e.preventDefault(); const x = find(form.at), what = form.what, v = n => f.elements[n].value.trim(), whole = n => /^\d+$/.test(v(n)) ? +v(n) : null, size = t => /^-?\d+([.,]\d+)?$/.test(t) ? +t.replace(',', '.') : null;
    const more = { hours: () => ({ hours: size(v('hours')) }), count: () => ({ good: whole('good'), scrap: whole('scrap'), rework: whole('rework') ?? -1 }), mend: () => ({ good: whole('good') ?? (v('good') ? null : 0), scrap: whole('scrap') ?? (v('scrap') ? null : 0) }), pass: () => ({ found: x.to.checks.map((c, k) => isLook(c) ? { yes: true, no: false }[v(`f${k}`)] ?? null : size(v(`f${k}`))) }) }[what] || (() => ({ why: v('why') }));
    return busy(f.querySelector('[type=submit]'), () => send(x, what, more())); };
}
