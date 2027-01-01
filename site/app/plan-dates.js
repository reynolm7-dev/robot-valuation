// The real dates on the plan (#/orders/plan): engine/capacity.js asked about the orders as they are, said in words, and the days nothing
// runs, which people type here. It changes no order and no released plan.
import { state, dayOf, nameOf, words, ask, busy, say } from './app.js';
import { recordsOf, saveRecord, removeRecord, newId } from './records.js';
import { capacity, cleanClosure, WHY_CLOSED } from './engine/capacity.js';
import { shiftsFor } from './engine/shifts.js';
import { amount, stillToCome } from './engine/stock.js';
import { nowOf } from './engine/stepwork.js';
import { nameAt } from './stepwork-text.js';
import { mayWork } from './limit.js';
import { todayOf } from './needs-people.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const day = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
const s = (n, one, many = `${one}s`) => n === 1 ? one : many;

// The steps as the plan has them. An order moved to a cell its route does not name is made there, in place of the step that cell can do.
function stepsFor(o, prev, work, rate) {
  const was = prev?.orders.find(x => x.job === o.job), k = o.steps.findIndex(x => x.station === o.cell), at = k >= 0 ? k : o.steps.findIndex(x => x.also?.includes(o.cell));
  return o.steps.map((x, i) => {
    const w = nowOf(work, o.job, i + 1), cell = i === at;
    return { station: cell ? o.cell : x.station, minutes: cell && rate > 0 ? 60 / rate : x.minutes, setup: x.setup, whole: x.whole, begun: !!w || cell && o.begun,
      left: !w ? o.left : w.state === 'done' ? 0 : w.good == null ? o.left : Math.max(0, (was?.left ?? o.qty) - w.good - w.scrap) };
  });
}
// Puts on each order of a draft its real dates: from, to (null when none can be given) and real, what engine/capacity.js says of it.
export function realDates(g, draft, from) {
  const cells = new Map(g.cells.map(c => [c.serial, c])), cfg = new Map(), today = todayOf();
  const cfgOf = id => { if (!cfg.has(id)) { const m = state.machines.find(x => x.m.id === id)?.m; cfg.set(id, cells.get(id)?.cfg || shiftsFor(m?.hours, g.cfg)); } return cfg.get(id); };
  const people = recordsOf(state.data, 'person').map(p => ({ ...p, skills: (p.skills || []).map(x => ({ ...x, asset: x.asset.replace(/^m:/, '') })) }));
  const coming = recordsOf(state.data, 'purchase').filter(p => p.state === 'ordered' && p.expected >= today && stillToCome(p) > 0).map(p => ({ item: p.item, qty: stillToCome(p), on: p.expected }));
  // What is in the plan goes before what is left out.
  const list = [...draft.orders.filter(o => o.in), ...draft.orders.filter(o => !o.in)];
  const said = capacity({ now: g.now, cfgOf, people, closures: recordsOf(state.data, 'closure'), coming, orders: list.map(o => ({ id: o.job, name: o.name, left: o.left, due: o.due, notBefore: o.begun ? null : from.get(o.job), floor: o.to,
    stop: o.onHold, material: o.material, steps: stepsFor(o, draft.prev, state.data.plan.work, cells.get(o.cell)?.rate) })) });
  for (const x of said) { const o = draft.orders.find(y => y.job === x.id); o.real = x; if (!(o.left > 0)) continue; if (!o.begun) o.from = x.from == null ? null : Math.round(x.from); o.to = x.to == null ? null : Math.round(x.to); }
  return draft;
}

const WAIT = {
  queue: w => `Waits for ${w.order} at ${nameAt(w.station)}`,
  material: w => `Waits for ${w.name}, due ${day(w.on)}`,
  closed: w => `${w.station ? `${nameAt(w.station)} is` : 'The site is'} closed for ${words(w.days)} ${s(w.days, 'day')} (${w.why})`,
  people: w => `${w.why === 'away' ? `Everyone trained to ${w.setup ? 'set up' : 'run'} ${nameAt(w.station)} is away` : `Nobody is trained to ${w.setup ? 'set up' : 'run'} ${nameAt(w.station)}`} for ${words(w.days)} ${s(w.days, 'day')}, from ${day(w.since)}`,
};
const STOP = {
  hold: () => 'None can be given while it is on hold',
  material: w => `${amount(w.short, w.unit || '')} of ${w.name} is still to be ordered, or has no delivery date`,
  hours: w => `${nameAt(w.station)} has no free hours in the next six months`,
  people: w => ({ away: `Everyone trained to ${w.setup ? 'set up' : 'run'} ${nameAt(w.station)} is away`, ended: `Training to ${w.setup ? 'set up' : 'run'} ${nameAt(w.station)} has run out`, nobody: `Nobody is trained to ${w.setup ? 'set up' : 'run'} ${nameAt(w.station)}` })[w.why],
};
const unknownText = list => { const at = what => [...new Set(list.filter(u => u.what === what).map(u => u.what === 'material' ? u.name : nameAt(u.station)))].join(', ');
  return [list.some(u => u.what === 'route') && 'the steps of this part', at('minutes') && `how long a piece takes at ${at('minutes')}`, at('people') && `who can run ${at('people')}`, at('material') && `how much ${at('material')} there is`].filter(Boolean).join(', and '); };
const MOST = 3;
// The date in a cell of the table, whether it is late, and what holds it back.
export function finishHtml(o, clock) {
  const x = o.real, small = (t, m = '') => `<span class="small od-sub">${m ? mark(m) : ''}${esc(t)}</span>`, late = o.due && o.to && o.to > o.due;
  if (!x) return esc(clock(o.to));
  if (x.stopped) return `No date yet${x.stops.map(w => small(STOP[w.what](w), 'act')).join('')}`;
  const why = x.waits.filter(w => w.what !== 'queue' || late && w.secs >= 3600).slice(0, MOST);
  return `${esc(x.sure || o.to == null ? clock(o.to) : `${clock(o.to)} at best`)}${late ? small(`After its due date, ${dayOf(o.due)}`, 'act') : ''}${why.map(w => small(WAIT[w.what](w))).join('')}${late && !why.length && x.slow ? small(`Most of the work is at ${nameAt(x.slow)}`) : ''}${x.unknown.length ? small(`Not known: ${unknownText(x.unknown)}`, 'watch') : ''}`;
}

// ---- Days nothing runs ----------------------------------------------------------------------------------------------
const stations = () => [...state.robots.map(r => [r.serial, nameOf(r)]), ...state.machines.map(({ m }) => [m.id, m.machine.name])];
export function closuresHtml() {
  const today = todayOf(), list = recordsOf(state.data, 'closure').filter(c => c.to >= today).sort((a, b) => a.from < b.from ? -1 : 1), may = mayWork();
  return `<section aria-labelledby="plShut"><h2 id="plShut" tabindex="-1">Days nothing runs</h2>
${list.length ? `<ul class="od-done">${list.map(c => `<li><span><b>${esc(c.asset ? nameAt(c.asset) : 'The whole site')}</b><span class="small muted od-sub">${esc(c.from === c.to ? day(c.from) : `${day(c.from)} to ${day(c.to)}`)}. ${esc(c.why)}</span></span>${may ? `<button type="button" class="linkbtn" data-unshut="${esc(c.id)}" aria-label="Remove ${esc(`${c.asset ? nameAt(c.asset) : 'the whole site'}, ${day(c.from)}`)}">Remove</button>` : ''}</li>`).join('')}</ul>` : '<p>None typed in. Add a holiday or a booked service, and the dates above leave it out.</p>'}
${may ? `<p><button type="button" class="secondary" id="plShutAdd">Add a closed day</button></p>
<form id="plShutForm" class="od-form" hidden novalidate><label>What is closed <select name="asset"><option value="">The whole site</option>${stations().map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('')}</select></label>
<label>First day <input name="from" type="date" min="${today}"></label><label>Last day <input name="to" type="date" min="${today}"></label>
<label>Why <select name="why">${WHY_CLOSED.map(w => `<option>${w}</option>`).join('')}</select></label><p class="fderr" role="alert" hidden></p>
<div class="row"><button type="submit" class="secondary">Save the closed day</button><button type="button" class="quiet" data-shutno>Cancel</button></div></form>` : ''}</section>`;
}
export function bindClosures(redraw) {
  const add = document.getElementById('plShutAdd'), f = document.getElementById('plShutForm');
  if (add) { add.onclick = () => { f.hidden = false; add.hidden = true; f.elements.asset.focus(); }; f.querySelector('[data-shutno]').onclick = () => { f.reset(); f.hidden = true; add.hidden = false; add.focus(); };
    f.onsubmit = e => { e.preventDefault(); const err = f.querySelector('.fderr'); err.hidden = true;
      let c; try { c = cleanClosure(Object.fromEntries(new FormData(f))); } catch (x) { err.textContent = x.message; err.hidden = false; return f.elements.from.focus(); }
      busy(f.querySelector('[type=submit]'), async () => { await saveRecord(state.data, 'closure', { id: newId(), ...c }, { note: `Closed ${c.asset ? nameAt(c.asset) : 'the site'} from ${c.from} to ${c.to}: ${c.why}`, subject: 'site' }); redraw('#plShut'); say('Saved. The dates above leave it out.'); }); }; }
  document.querySelectorAll('[data-unshut]').forEach(b => b.onclick = async () => { if (!await ask('Remove this closed day? The dates will count it as a working day again.', 'Remove')) return;
    busy(b, async () => { await removeRecord(state.data, 'closure', b.dataset.unshut, { note: 'Removed a closed day', subject: 'site' }); redraw('#plShut'); say('Removed.'); }); });
}
