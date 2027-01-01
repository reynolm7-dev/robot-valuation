// Work (#/orders/work and /<station>): the steps of the released plan at each robot and machine, and what the people there report: begun, how many
// are good and how many scrap so far, stopped and why, finished. The rules are in engine/stepwork.js and supabase/stepwork.sql. A report
// tells people where the work stands. It moves no machine, and it is never added to what a cell counts by itself.
import { state, page, say, busy, num, words } from './app.js';
import { newId } from './records.js';
import { canPlan, loadPlan, reportStep } from './plans.js';
import { stepsOf, isOpenJob } from './engine/stepwork.js';
import { nameAt, stateText, madeText, workText } from './stepwork-text.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many, key = x => `${x.o.job}|${x.n}`;
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
let form = null;   // { at: 'job|step', what: 'count' or 'block' }, the one form that is open

function buttons(x) {
  if (x.held) return x.state === 'going' || x.state === 'waiting' ? `<button type="button" class="linkbtn" data-sw="block" data-swat="${esc(key(x))}" aria-label="Report a stop, ${esc(x.o.name)} step ${x.n}">Report a stop</button>` : '';
  const b = (what, text, quiet) => `<button type="button" class="${quiet ? 'linkbtn' : 'secondary small'}" data-sw="${what}" data-swat="${esc(key(x))}" aria-label="${text}, ${esc(x.o.name)} step ${x.n}">${text}</button>`;
  if (x.state === 'done') return b('reopen', 'Open it again', true);
  if (x.state === 'blocked') return [b('clear', 'Clear the stop'), x.now.began != null && b('count', 'Report the count')].filter(Boolean).join(' ');
  if (x.state === 'going') return [b('count', 'Report the count'), x.good + x.scrap > 0 && b('done', 'Finish the step'), b('block', 'Report a stop', true)].filter(Boolean).join(' ');
  return [x.ready && b('start', 'Start the step'), b('block', 'Report a stop', true)].filter(Boolean).join(' ');
}
const formOf = x => form?.at !== key(x) ? '' : `<form id="swForm" class="jobform" novalidate>${form.what === 'count'
  ? `<label>Good so far <input name="good" type="number" min="0" max="1000000" step="1" inputmode="numeric" value="${x.now.good || ''}"></label><label>Scrap so far <input name="scrap" type="number" min="0" max="1000000" step="1" inputmode="numeric" value="${x.now.scrap}"></label>`
  : '<label class="wide">What is stopping it <input name="why" maxlength="200"></label>'}<p class="od-acts"><button type="submit">${form.what === 'count' ? 'Save the count' : 'Report the stop'}</button> <button type="button" class="secondary" id="swCancel">Cancel</button></p>${form.what === 'count' ? '<p class="small muted">All that has been made at this step so far, not only since the last report.</p>' : ''}</form>`;

function row(x, kit) {
  const { o, now } = x, counted = kit.madeAt(o.job, x.station), drawn = (o.drawings || []).map(d => d.label).join(' and ');
  return `<li class="sw-row"><div><b>${esc(o.name)}</b>, step ${x.n} of ${o.steps.length}: ${esc(x.note || 'no note')}
<span class="small od-sub">${stateText(x)}${now ? `. Reported by ${esc(now.by === 'You' ? 'you' : now.by)}, ${esc(clock(now.at))}` : ''}</span>${x.state === 'blocked' ? `<span class="od-sub">${esc(now.why)}</span>` : ''}${x.held ? `<span class="small od-sub">${x.held.unread ? 'Quality holds could not be read just now, so only a stop can be reported. Reload to try again.' : `${esc(x.held)}. Only a stop can be reported until <a href="#/quality/order/${encodeURIComponent(o.job)}">the hold is cleared</a>.`}</span>` : ''}
<span class="small muted od-sub">${[x.good != null && `${madeText(x)} reported, of ${num(o.qty)} ordered`, x.here > 0 && `${num(x.here)} waiting here`, x.state !== 'done' && x.good == null && workText(x), drawn && `Drawing: ${esc(drawn)}`].filter(Boolean).join('. ')}</span>
${counted > 0 ? `<span class="small muted od-sub">${esc(nameAt(x.station))} has counted ${num(counted)} by itself since this order started there.</span>` : ''}</div><div class="od-acts">${buttons(x)}</div>${formOf(x)}</li>`;
}

export async function workPage(sub, kit) {
  const data = state.data, here = location.hash, off = why => page(kit.frame('', `<p>${why}</p>`), 'orders');
  if (!canPlan(data)) return off('Work is reported against a released plan, and the site\'s own records are not switched on for this site yet.');
  if (!data.plan) return off('The released plan could not be read just now. Reload to try again.');
  const plan = data.plan.plans.reduce((a, p) => !a || p.version > a.version ? p : a, null);
  if (!plan) return off('No plan has been released yet. Its steps show here, under the robot or machine each is done at. <a href="#/orders/plan">Release a plan</a>');
  const all = plan.orders.filter(o => isOpenJob(data.settings.jobs || [], o.job)).flatMap(o => { const held = kit.hold(o.job); return stepsOf(o, data.plan.work, held).map(x => ({ ...x, o })); });
  const stations = [...new Set(all.map(x => x.station))], at = stations.includes(sub) ? sub : '', shown = at ? [at] : stations, count = st => all.filter(x => x.state === st && (!at || x.station === at)).length;
  const held = new Set(all.filter(x => x.held && !x.held.unread && (!at || x.station === at)).map(x => x.o.job)).size, can = all.filter(x => x.state === 'waiting' && x.ready && (!at || x.station === at)).length, bare = plan.orders.filter(o => !o.steps?.length && isOpenJob(data.settings.jobs || [], o.job));
  const lead = !all.length ? `Version ${plan.version} of the plan has no steps left to work on.` : `Version ${plan.version} of the plan${at ? `, at ${nameAt(at)}` : ''}: ${words(count('going'))} ${s(count('going'), 'step')} in progress, ${can ? words(can) : 'none'} that can start${count('blocked') ? `, ${words(count('blocked'))} stopped` : ''}.${held ? ` ${words(held, true)} ${s(held, 'order is', 'orders are')} on hold.` : ''}${all.some(x => x.held?.unread) ? ' Quality holds could not be read just now.' : ''}`;
  const rank = { blocked: 0, going: 1, waiting: 2, done: 3 }, order = (a, b) => rank[a.state] - rank[b.state] || b.ready - a.ready || (a.o.from ?? Infinity) - (b.o.from ?? Infinity);
  page(kit.frame(lead, `<div class="od-body">${sub && !at ? `<p>${mark('watch')}No step of this plan is at ${esc(nameAt(sub))}.</p>` : ''}
${stations.length > 1 ? `<label class="sw-pick">Show <select id="swAt"><option value="">Every robot and machine</option>${stations.map(id => `<option value="${esc(id)}"${id === at ? ' selected' : ''}>${esc(nameAt(id))}</option>`).join('')}</select></label>` : ''}
${shown.map(id => { const mine = all.filter(x => x.station === id).sort(order), left = mine.filter(x => x.state !== 'done'), done = mine.filter(x => x.state === 'done');
    return `<h2>${esc(nameAt(id))}</h2>${left.length ? `<ul class="sw-list">${left.map(x => row(x, kit)).join('')}</ul>` : '<p>Every step here is reported finished.</p>'}${done.length ? `<details class="od-more"${done.some(x => form?.at === key(x)) ? ' open' : ''}><summary>${words(done.length, true)} reported finished</summary><ul class="sw-list">${done.map(x => row(x, kit)).join('')}</ul></details>` : ''}`; }).join('')}
${bare.length ? `<p class="small">No steps for ${bare.map(o => `<a href="#/job/${encodeURIComponent(o.job)}">${esc(o.name)}</a>`).join(', ')}: no route was kept for the part when the plan was released.</p>` : ''}
<p class="small muted sw-foot">Counts here are what people report. They are kept apart from the parts a cell counts by itself, and finishing every step does not mark the order finished. Hours of work are the pieces left to make on release, times the part's minutes at that step. Nothing here starts or stops a machine.</p></div>`), 'orders');

  // The focus waits for the page's windows to be drawn (frameSections in app.js): moving a button there would drop it.
  const redraw = focus => { if (location.hash !== here) return; workPage(sub, kit); queueMicrotask(() => { const at = [focus || []].flat().map(q => document.querySelector(q)).find(Boolean); (at || document.querySelector('#page h1'))?.focus({ preventScroll: true }); at?.closest('.sw-row')?.scrollIntoView({ block: 'nearest' }); }); };
  const find = k => all.find(x => key(x) === k), btn = (what, k) => `[data-sw="${what}"][data-swat="${CSS.escape(k)}"]`;
  const TEXT = { start: 'Started', count: 'Count saved', block: 'Stop reported', clear: 'Stop cleared', done: 'Step finished', reopen: 'Step opened again' };
  // A step's answer can come while the form at another is open: that form stays, with what is typed in it and the cursor where it was.
  const keepForm = () => {
    const was = document.getElementById('swForm'), typed = [...was.elements].filter(i => i.name).map(i => [i.name, i.value]), on = was.contains(document.activeElement) && document.activeElement.name;
    redraw(on ? `#swForm [name=${on}]` : null);
    const now = document.getElementById('swForm'); if (now) for (const [n, v] of typed) now.elements[n].value = v;
  };
  const send = async (x, what, more = {}) => {
    const mine = form;
    const ask = { id: newId(), job: x.o.job, step: x.n, version: plan.version, n: x.now?.n || 0, what, ...more };
    try { await reportStep(data, ask, `${TEXT[what]}: step ${x.n} of ${x.o.name}${more.why ? `, ${more.why}` : ''}`.slice(0, 120)); }
    catch (e) {
      // An answer that was lost: read again, and if the report is there it was kept.
      await Promise.all([loadPlan(data), kit.again()]).catch(() => {});
      if (!data.plan?.work.some(w => w.id === ask.id)) { if (form && form !== mine) keepForm(); else redraw(form ? '#swForm input' : null); return say(`Not kept: ${e.message.replace(/\.$/, '')}.`, true); }
    }
    if (form && form !== mine && location.hash === here && document.getElementById('swForm')) keepForm();
    else { form = null; redraw(what === 'done' ? null : ['done', 'count', 'start'].map(w => btn(w, key(x)))); }
    say(`${TEXT[what]}.`);
  };
  const pick = document.getElementById('swAt'); if (pick) pick.onchange = () => { form = null; location.hash = `#/orders/work${pick.value ? `/${encodeURIComponent(pick.value)}` : ''}`; };
  document.querySelectorAll('[data-sw]').forEach(b => b.onclick = () => {
    const x = find(b.dataset.swat), what = b.dataset.sw;
    if (what === 'count' || what === 'block') { form = { at: b.dataset.swat, what }; return redraw('#swForm input'); }
    return busy(b, () => send(x, what));
  });
  const f = document.getElementById('swForm'); if (!f) return;
  document.getElementById('swCancel').onclick = () => { const { at: k, what } = form; form = null; redraw(btn(what, k)); };
  f.onsubmit = e => { e.preventDefault(); const x = find(form.at), v = n => f.elements[n].value.trim(), whole = t => /^\d+$/.test(t) ? +t : null;
    return busy(f.querySelector('[type=submit]'), () => send(x, form.what, form.what === 'count' ? { good: whole(v('good')), scrap: whole(v('scrap')) } : { why: v('why') })); };
}
