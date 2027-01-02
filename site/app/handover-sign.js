// The part of the shift handover page (app-pages.js handoverPage) that both shifts sign: who hands over, what was open at that moment, and who took it over.
// Kept with the site's own records: the rules are in engine/handover.js and supabase/running.sql. Where no records are kept the page is the printed sheet alone.
import { state, say, busy, words, myName } from './app.js';
import { siteInbox } from './command.js';
import { inboxRead } from './work-page.js';
import { freshRecords, recordsOf, saveRecord } from './records.js';
import { canPlan, loadPlan } from './plans.js';
import { mayWork } from './limit.js';
import { stepsOf, isOpenJob } from './engine/stepwork.js';
import { newest } from './engine/handover.js';
import { nameAt, madeText } from './stepwork-text.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many, MOST = 60;
const clock = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: state.site.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
// One handover a shift, whenever in it the page is opened: by the hour the shift began, and its name.
export const shiftId = sp => `shift-${new Date(sp.from * 1000).toISOString().slice(0, 13).replace(/\D/g, '')}-${String(sp.shift || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`;

// The newer areas come in after the page: a handover signed before them would leave their items out, so saving waits for them, ten seconds at most.
const wholeInbox = async () => { for (let n = 0; n < 50 && !inboxRead.whole(); n++) await new Promise(r => setTimeout(r, 200)); };
// What is open now: the inbox, then the steps begun and not finished. What could not be read is a line of its own, never left out without a word.
export function openNow() {
  const d = state.data, B = siteInbox(), line = (text, href) => ({ text: text.replace(/\s+/g, ' ').trim().slice(0, 300), href: String(href || '').slice(0, 300) });
  const of = (list, tag) => list.map(i => line(`${tag}${[i.name, i.title].filter(Boolean).join(': ')}${i.fact ? `. ${i.fact}` : ''}`, i.href || '#/tasks'));
  const plan = d.plan?.plans.reduce((a, p) => !a || p.version > a.version ? p : a, null);
  const steps = (plan?.orders || []).filter(o => isOpenJob(d.settings.jobs || [], o.job)).flatMap(o => stepsOf(o, d.plan.work).filter(x => x.state === 'going').map(x => line(`In progress: ${o.name}, step ${x.n} at ${x.place || nameAt(x.station)}${madeText(x) && `, ${madeText(x)} reported`}`, `#/orders/work/${encodeURIComponent(x.station)}`)));
  const unread = [...(inboxRead.whole() ? [] : ['the rest of the inbox']), ...(B.missed || []), ...(d.plan === null ? ['the released plan'] : [])], not = unread.length ? [line(`Not read when this was signed: ${unread.join(', ')}`, '')] : [];
  const all = [...of(B.action, 'Act now: '), ...steps, ...of(B.approval, 'Waits for approval: '), ...of(B.review, '')], room = MOST - not.length;
  return [...not, ...(all.length > room ? [...all.slice(0, room - 1), line(`${all.length - room + 1} more in the inbox`, '#/tasks')] : all)];
}
const openHtml = list => list.length ? `<ul class="ho-open">${list.map(x => `<li>${/^#\//.test(x.href) ? `<a href="${esc(x.href)}">${esc(x.text)}</a>` : esc(x.text)}</li>`).join('')}</ul>` : '<p class="small muted">Nothing was open.</p>';
const as = (name, account) => `<b>${esc(name)}</b>, signed in as ${esc(account === 'You' ? 'you' : account)}`;
const body = h => `<p>Handed over by ${as(h.giver, h.gaveAccount)}, ${esc(clock(h.gaveAt))}.</p>${h.note ? `<p class="ho-note">${esc(h.note)}</p>` : ''}${h.state === 'taken' ? `<p>${mark('ok')}Taken over by ${as(h.taker, h.tookAccount)}, ${esc(clock(h.tookAt))}.</p>${h.takerNote ? `<p class="ho-note">${esc(h.takerNote)}</p>` : ''}` : ''}<details class="od-more"${h.state === 'given' ? ' open' : ''}><summary>${h.open.length ? `${words(h.open.length, true)} open ${s(h.open.length, 'item')} when it was signed` : 'Nothing was open when it was signed'}</summary>${openHtml(h.open)}</details>`;
const form = (kind, h, n) => `<form class="jobform ho-form" data-ho="${kind}" novalidate>${kind === 'take' ? '<label>Your name <input name="who" maxlength="60" autocomplete="off"></label><label class="wide">Anything to add <textarea name="note" rows="2" maxlength="1000"></textarea></label>'
  : `<label>Your name <input name="who" maxlength="60" autocomplete="off" value="${esc(h?.giver || '')}"></label><label class="wide">What the next shift should know <textarea name="note" rows="3" maxlength="1000">${esc(h?.note || '')}</textarea></label>`}<p class="od-acts wide"><button type="submit">${kind === 'take' ? 'Take over' : h ? 'Save the handover' : 'Hand over'}</button>${kind === 'change' ? ' <button type="button" class="secondary" data-hocancel>Cancel</button>' : ''}</p>
<p class="small muted wide">${kind === 'take' ? 'Your name says you have read it. Nothing in it can be changed after that.' : `${!inboxRead.whole() ? 'Everything open goes with it, as it stands' : `${n ? `${words(n, true)} open ${s(n, 'item goes', 'items go')}` : 'With nothing open, an empty list goes'} with it, as ${s(n, 'it stands', 'they stand')}`} when you press. It can be changed until someone takes over.`}</p><p class="fderr wide" role="alert" hidden></p></form>`;

// box: where it is drawn. span: { shift, from, to } of the shift chosen on the page; label: how that shift is called there.
export async function signBox(box, span, label, change = false) {
  const data = state.data; if (!canPlan(data)) return;
  box.dataset.for = shiftId(span);
  try { await Promise.all([freshRecords(data, ['handover']), loadPlan(data)]); } catch { box.innerHTML = '<h2>Signed handover</h2><p>Handovers could not be read just now. Reload to try again.</p>'; return; }
  if (!box.isConnected || box.dataset.for !== shiftId(span)) return;
  const all = [...recordsOf(data, 'handover')].sort((a, b) => b.from - a.from), h = all.find(x => x.id === shiftId(span)), last = newest(all), waits = last?.state === 'given' ? last : null, other = waits && waits !== h ? waits : null, rest = all.filter(x => x !== h && x !== other).slice(0, 14);
  const may = mayWork(), mine = !h ? may ? form('give', null, openNow().length) : '<p>Nobody has signed this shift over yet.</p>' : change ? form('change', h, openNow().length) : `${body(h)}${h.state === 'given' ? h === waits ? may ? `<h3>Take over</h3>${form('take')}<p><button type="button" class="linkbtn" data-hochange>Change the handover</button></p>` : '<p>Nobody has taken over yet.</p>' : `<p>${mark('watch')}Nobody took over from this shift, and a later one has been handed over since.</p>` : ''}`;
  box.innerHTML = `${other ? `<h2>${mark('watch')}${esc(other.shift || 'A shift')}, ${esc(clock(other.from))}, waits to be taken over</h2><div data-hoid="${esc(other.id)}">${body(other)}${may ? `<h3>Take over</h3>${form('take')}` : ''}</div>` : ''}
<h2>Signed handover: ${esc(label)}</h2><div data-hoid="${esc(h?.id || shiftId(span))}">${mine}</div>
${rest.length ? `<h2>Earlier handovers</h2>${rest.map(x => `<details class="od-more"><summary>${esc(x.shift || 'Shift')}, ${esc(clock(x.from))}: ${x.state === 'taken' ? `${esc(x.giver)} to ${esc(x.taker)}` : `handed over by ${esc(x.giver)}, and nobody took over`}</summary>${body(x)}</details>`).join('')}` : ''}`;
  // One main button at most: taking over comes first where both are here.
  if (other) box.querySelectorAll('[data-ho="give"] [type=submit], [data-ho="change"] [type=submit]').forEach(b => b.classList.add('secondary'));
  const again = async (what, edit) => { await signBox(box, span, label, edit); if (what) say(what); };
  box.querySelector('[data-hochange]')?.addEventListener('click', () => again('', true).then(() => box.querySelector('[data-ho=change] input')?.focus()));
  box.querySelector('[data-hocancel]')?.addEventListener('click', () => again());
  box.querySelectorAll('[data-ho]').forEach(f => f.onsubmit = e => { e.preventDefault(); const err = f.querySelector('.fderr'), take = f.dataset.ho === 'take', was = all.find(x => x.id === f.closest('[data-hoid]').dataset.hoid), name = f.who.value.trim(), note = f.note.value.trim();
    busy(f.querySelector('[type=submit]'), async () => {
      if (!take) await wholeInbox();
      const rec = take ? { ...was, state: 'taken', taker: name, takerNote: note } : { ...(was || { id: shiftId(span), shift: span.shift || '', from: Math.floor(span.from), to: Math.floor(span.to) }), giver: name, note, open: openNow(), state: 'given' };
      try { await saveRecord(data, 'handover', rec, { by: myName(), subject: 'site', note: `${take ? `${name} took over from` : `${name} handed over`} ${rec.shift || 'the shift'}`.slice(0, 120) }); }
      catch (x) { err.textContent = `Not saved: ${x.message.replace(/\.$/, '')}.`; err.hidden = false; return; }
      await again(take ? 'Taken over.' : 'Handed over.'); box.querySelector('h2')?.scrollIntoView({ block: 'nearest' });
    }); });
}
