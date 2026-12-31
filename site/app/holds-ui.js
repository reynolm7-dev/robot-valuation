// Putting something on quality hold, what the hold touches, and clearing it: the same on Quality and on a stock item. The rules are
// engine/holds.js and supabase/holds.sql. An open hold stops an order's reports and sending, and keeps stock back. It locks no machine.
import { state, busy, myName } from './app.js';
import { saveRecord, recordsOf, newId } from './records.js';
import { newHold, clearHold, affected, batchOf } from './engine/holds.js';
import { aboutName } from './engine/quality.js';
import { amount } from './engine/stock.js';
import { mark } from './marks.js';
import { esc } from './api.js';
import { mayApprove, BOSS } from './limit.js';

const jobs = () => state.data.settings.jobs || [], items = () => recordsOf(state.data, 'item'), who = by => by === 'You' ? 'you' : by || 'someone';
const day = at => new Date(at * 1000).toLocaleDateString('en-IE', { timeZone: state.site.timezone, day: 'numeric', month: 'short' });
// A form's own place for what went wrong, so it is said beside the button that was pressed.
export const errLine = '<p class="fderr" role="alert"></p>';
export const onSubmit = (form, fn) => { if (form) form.onsubmit = e => { e.preventDefault(); const err = form.querySelector('.fderr'); if (err) err.textContent = '';
  busy(e.submitter, async () => { try { await fn(new FormData(form), form); } catch (x) { if (!err) throw x; err.textContent = x.message; } }); }; };

const named = h => h.qty == null ? aboutName(h.about, jobs(), items()) : `${amount(h.qty, items().find(i => `item:${i.id}` === h.about)?.unit || '')} of ${aboutName(h.about, jobs(), items())}`;
const list = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
const orderLinks = ids => list(ids.map(id => { const j = jobs().find(x => x.id === id); return j ? `<a href="#/orders/${encodeURIComponent(id)}">${esc(j.name)}</a>` : 'an order no longer on the list'; }));
// What an open hold stops, in a line or two.
function touches(h) {
  const a = affected(h, { inspections: recordsOf(state.data, 'inspection'), moves: recordsOf(state.data, 'stock-move'), promises: state.data.plan ? state.data.plan.promises : null }), out = [];
  if (a.orders.length) out.push(`Until it is cleared, no work but a stop can be reported on ${orderLinks(a.orders)}, and ${a.orders.length === 1 ? "it can't" : a.orders.length === 2 ? 'neither can' : 'none of them can'} be marked sent.`);
  if (a.stock.length) out.push(`Kept back from every order: ${list(a.stock.map(s => { const i = items().find(x => x.id === s.item), name = i ? `<a href="#/stock/item/${encodeURIComponent(i.id)}">${esc(i.name)}</a>` : 'stock no longer on the list'; return s.qty == null ? `all of the ${name}` : `${esc(amount(s.qty, i?.unit || ''))} of ${name}`; }))}.${batchOf(h.about) ? ' That is all that came of the batch, as what is left of it is not known.' : ''}`);
  if (a.promised === null && a.stock.length) out.push('Which orders it was promised to could not be read just now.');
  else if (a.promised?.length) out.push(`Some of that stock is promised to ${orderLinks(a.promised)}. The ${a.promised.length === 1 ? 'promise stays' : 'promises stay'} until someone takes ${a.promised.length === 1 ? 'it' : 'them'} back.`);
  if (!out.length) out.push('No order and no stock is tied to this batch yet. One that is later will stop too.');
  return out.map(t => `<p class="small">${t}</p>`).join('');
}

const SAYS = { order: 'No work but a stop can then be reported on it, and it can\'t be marked sent.', batch: 'Every order with a check that names this batch is then stopped, and what came in from it is kept back from every order.', item: 'What is on hold is still counted, and is kept back from every order.' };
export function holdForm(about, unit = null) {
  return `<details class="ql-more"><summary>Put on hold</summary><form data-hold="${esc(about)}">${unit ? `<label>How much, ${esc(unit)}<input name="qty" inputmode="decimal" autocomplete="off" placeholder="Leave empty for all of it"></label>` : ''}<label>Why is it on hold?<input name="why" maxlength="200" autocomplete="off" placeholder="For example: burrs found on the last tray"></label>${errLine}<div><button type="submit" class="secondary">Put on hold</button></div>
<p class="small muted">${SAYS[about.split(':')[0]]} Clearing it asks why, and what shows it can be. It locks no machine and no door.</p></form></details>`;
}
export function holdsHtml(holds) {
  return holds.map(h => h.open ? `<div class="ql-hold"><p><span class="status watch">${mark('watch')}On hold</span> <b>${esc(h.why)}</b><span class="small muted ql-sub">${esc(named(h))}, put on by ${esc(who(h.heldBy))} on ${esc(day(h.heldAt))}.</span></p>${touches(h)}
${!mayApprove() ? `<p class="small muted">Clearing it: ${BOSS[0].toLowerCase()}${BOSS.slice(1)}</p></div>` : `<form data-clear="${esc(h.id)}"><label>Why can it be cleared?<input name="why" maxlength="200" autocomplete="off" placeholder="For example: deburred"></label><label>What shows it?<input name="evidence" maxlength="300" autocomplete="off" placeholder="For example: 20 of 20 checked again, all good"></label><button type="submit" class="secondary">Clear the hold</button>${errLine}</form></div>`}`
    : `<p class="small muted">Hold cleared by ${esc(who(h.clearedBy))} on ${esc(day(h.clearedAt))}: ${esc(h.why.replace(/\.$/, ''))}. ${esc(String(h.clearedWhy || '').replace(/\.$/, ''))}${h.evidence ? `. Shown by: ${esc(h.evidence)}` : ''}</p>`).join('');
}
// after(focus, toast): draws the page again, puts the focus there and says so.
export function wireHolds(after) {
  const nowS = () => Math.floor(Date.now() / 1000), subject = about => about.startsWith('order:') ? `job:${about.slice(6)}` : null;
  const save = (rec, note, about) => saveRecord(state.data, 'hold', rec, { note: note.slice(0, 120), subject: subject(about), by: myName() });
  for (const f of document.querySelectorAll('[data-hold]')) onSubmit(f, async fd => {
    const about = f.dataset.hold, typed = String(fd.get('qty') || '').trim().replace(',', '.'), qty = typed ? +typed : null;
    if (typed && !(qty > 0)) throw new Error('How much needs to be a number above 0. Leave it empty for all of it.');
    const h = newHold({ about, why: fd.get('why'), qty, by: myName(), at: nowS() });
    await save({ id: newId(), ...h }, `Put ${named(h)} on hold: ${h.why}`, about); after('.ql-hold', 'On hold.');
  });
  for (const f of document.querySelectorAll('[data-clear]')) onSubmit(f, async fd => {
    const h = recordsOf(state.data, 'hold').find(x => x.id === f.dataset.clear), c = clearHold(h, { why: fd.get('why'), evidence: fd.get('evidence'), by: myName(), at: nowS() });
    await save(c, `Cleared the hold on ${named(h)}: ${c.clearedWhy}`, h.about); after('h1', 'Hold cleared.');
  });
}
