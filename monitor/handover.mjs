// app engine
// One shift handing over to the next, signed by both: the rules of supabase/running.sql, for demos and for what a page shows. Both must give
// the same answers in the same words (supabase/tests/running-same.mjs). Pure functions, no I/O.
//   handover  { id (the shift's key), shift, from, to, giver, note, open: [{ text, href }], state: 'given' or 'taken', gaveAccount, gaveAt, taker, takerNote, tookAccount, tookAt }
// open is what was outstanding at the moment it was signed, kept as it was. People often share one signed-in screen on a floor, so each types their own
// name, and the account is kept beside it. Once taken over, nothing in it changes.
const text = v => typeof v === 'string' ? v.trim() : '', said = (v, most) => text(v).length >= 1 && text(v).length <= most, whole = Number.isInteger;

export function handoverRefusal(was, now) {
  if (!now) return 'a handover can not be removed';
  if (was?.state === 'taken') return 'this handover was taken over already';
  if (!whole(now.from) || !whole(now.to) || now.from >= now.to || was && (was.from !== now.from || was.to !== now.to)) return 'say which shift it is for';
  if (was && now.state === 'taken') return !said(now.taker, 60) ? 'say who is taking over' : text(now.taker).toLowerCase() === was.giver.toLowerCase() ? 'the person taking over must be someone else' : text(now.takerNote).length > 1000 ? 'keep the note to 1,000 characters' : '';
  if (now.state !== 'given') return 'a handover is given before it is taken over';
  if (!said(now.giver, 60)) return 'say who is handing over';
  if (text(now.note).length > 1000) return 'keep the note to 1,000 characters';
  if (!Array.isArray(now.open) || now.open.length > 60 || now.open.some(x => !said(x?.text, 300) || typeof x.href !== 'string' || x.href.length > 300)) return 'say what is open as up to 60 lines';
  return '';
}
export function keepHandover(was, now, { by, at }) {
  if (was && now.state === 'taken') { const { id, by: _b, at: _a, rev, ...kept } = was; return { ...kept, state: 'taken', taker: text(now.taker), takerNote: text(now.takerNote), tookAccount: by, tookAt: at }; }
  return { shift: text(now.shift).slice(0, 60), from: now.from, to: now.to, giver: text(now.giver), note: text(now.note), open: now.open.map(x => ({ text: text(x.text), href: x.href })), state: 'given', gaveAccount: by, gaveAt: at, taker: null, takerNote: '', tookAccount: null, tookAt: null };
}
export const newest = list => list.reduce((a, h) => !a || h.from > a.from ? h : a, null);
// Only the newest: an older one nobody took over was overtaken by the next shift's, and its page still says so.
export function attention(list) {
  const h = newest(list); if (!h || h.state !== 'given') return [];
  return [{ id: `stepwork:handover:${h.id}`, source: 'stepwork', sev: 'warn', name: h.shift || 'Shift', title: 'A shift handover waits to be taken over', fact: `${h.giver} handed over ${h.open.length ? `${h.open.length} open ${h.open.length === 1 ? 'item' : 'items'}` : 'with nothing open'}.`, next: 'Read it and take over', href: '#/handover' }];
}
