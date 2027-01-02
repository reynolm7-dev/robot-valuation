// app engine
// The hours people put into a step, by name, and their approval: the rules of supabase/people.sql, for demos and for what a page shows. Both must give the same
// answers in the same words (supabase/tests/people-same.mjs). Pure functions, no I/O.
//   time  { id, person, job, step (from 1), on (the day), hours, what ('work', 'set-up', 'rework'), note, instead (the approved hours this corrects), state ('sent',
//           'approved', 'back'), why, sentBy, sentAt, decidedBy, decidedAt }
// Approved hours never change: a correction is an entry of its own, and once it is approved it counts in place of the one it names. Only approved hours are costed.
// A step has hours by name, or the one total of stepwork.mjs. Where there are both, those by name count. Nothing here adds up or compares people.
import { isDay } from './eligible.mjs';

export const WHAT = { work: 'Work', 'set-up': 'Set-up', rework: 'Rework' };
const text = v => typeof v === 'string' ? v.trim() : '', blank = v => v == null || v === '', round = n => Math.round(n * 100) / 100;
const CONTENT = ['person', 'job', 'step', 'on', 'hours', 'what', 'note', 'instead'], flat = o => JSON.stringify(CONTENT.map(k => o[k] ?? null));
const content = x => ({ person: x.person, job: x.job, step: x.step, on: x.on, hours: x.hours, what: x.what, note: text(x.note) || null, instead: blank(x.instead) ? null : x.instead });
// What holds: everything approved that no approved correction has taken the place of.
export const holds = times => { const gone = new Set((times || []).filter(t => t.state === 'approved' && t.instead).map(t => t.instead)); return (times || []).filter(t => t.state === 'approved' && !gone.has(t.id)); };

export function timeRefusal(was, now, ctx) {
  if (!now) return was?.state === 'approved' ? 'approved hours stay on record: correct them with a new entry' : '';
  if (was?.state === 'approved') return 'approved hours do not change: correct them with a new entry';
  if (was && (was.person !== now.person || was.job !== now.job || was.step !== now.step || (was.instead ?? null) !== (now.instead || null))) return 'hours stay with their person and their step: write another entry';
  if (was && now.state !== 'sent') {
    if (was.state === 'back') return 'these were sent back: they have to be sent again';
    if (flat(was) !== flat(content(now))) return 'save them first, then approve them';
    return now.state === 'approved' ? '' : now.state !== 'back' ? 'approve them or send them back' : text(now.why).length >= 1 && text(now.why).length <= 200 ? '' : 'say why, in up to 200 characters';
  }
  if (now.state !== 'sent') return 'hours are sent first, then approved';
  if (!(ctx.people || []).some(p => p.id === now.person)) return 'that person is not on the list';
  if (!Number.isInteger(now.step) || !(ctx.plans || []).some(p => p.orders.some(o => o.job === now.job && o.steps?.[now.step - 1]))) return 'that step is not in a released plan';
  if (!(ctx.work || []).some(w => w.job === now.job && w.step === now.step && w.began != null)) return 'start this step first';
  if (!Object.hasOwn(WHAT, String(now.what))) return 'say what the time was for';
  if (!isDay(now.on) || now.on > ctx.today) return 'give the day, today or earlier';
  const fix = !blank(now.instead);
  if (!(typeof now.hours === 'number' && (now.hours > 0 || fix && now.hours === 0) && now.hours <= 24 && round(now.hours) === now.hours)) return 'give the hours, above 0 and up to 24, to two decimals at most';
  if (text(now.note).length > 200) return 'keep the note to 200 characters';
  const others = (ctx.times || []).filter(t => t.id !== now.id);
  if (fix) {
    const of = others.find(t => t.id === now.instead); if (of?.state !== 'approved' || of.person !== now.person || of.job !== now.job || of.step !== now.step) return 'only approved hours of theirs at this step are corrected like that';
    if (others.some(t => t.instead === now.instead)) return 'those hours are being corrected already';
    if (!text(now.note)) return 'say what was wrong with them, in up to 200 characters';
  }
  const gone = new Set(others.filter(t => t.state === 'approved' && t.instead).map(t => t.instead)), day = others.filter(t => t.person === now.person && t.on === now.on && t.state !== 'back' && !gone.has(t.id) && t.id !== now.instead);
  return round(day.reduce((n, t) => n + t.hours, 0) + now.hours) > 24 ? 'that is more than 24 hours for them on that day' : '';
}
export function keepTime(was, now, { by, at }) {
  const sent = now.state === 'sent';
  return { ...content(now), state: now.state, why: now.state === 'back' ? text(now.why) : null, sentBy: sent ? by : was.sentBy, sentAt: sent ? at : was.sentAt, decidedBy: sent ? null : by, decidedAt: sent ? null : at };
}
// Whether a step's hours are kept by name, so that no total is typed for it.
export const byName = (times, job, step) => (times || []).some(t => t.job === job && t.step === step && t.state !== 'back');
// For an order: Map of step → { hours (approved and holding), waiting (sent and not yet approved) }.
export function hoursAt(times, job) {
  const out = new Map(), at = s => out.get(s) || out.set(s, { hours: 0, waiting: 0 }).get(s);
  for (const t of holds(times)) if (t.job === job) at(t.step).hours = round(at(t.step).hours + t.hours);
  for (const t of times || []) if (t.job === job && t.state === 'sent') at(t.step).waiting = round(at(t.step).waiting + t.hours);
  return out;
}
// For the inbox of whoever approves, and for the person whose hours came back. mine: the person the signed-in account is, or null. may: they approve.
export function attention({ times = [], people = [], mine = null, may = true }) {
  const wait = times.filter(t => t.state === 'sent').length, back = times.filter(t => t.state === 'back' && (may || t.person === mine)), name = id => people.find(p => p.id === id)?.name || 'Someone';
  return [...(may && wait ? [{ id: 'people:time:waiting', source: 'people', sev: 'warn', name: 'Hours worked', title: 'Hours wait to be approved', fact: `${wait} ${wait === 1 ? 'entry' : 'entries'}. They are not costed until then.`, next: 'Approve them or send them back', href: '#/people/hours' }] : []),
    ...back.map(t => ({ id: `people:time:${t.id}`, source: 'people', sev: 'warn', name: name(t.person), title: 'Hours were sent back', fact: `${t.why}.`.replace(/([.!?])\.$/, '$1'), next: 'Correct them and send them again, or remove them', href: '#/people/hours' }))];
}
