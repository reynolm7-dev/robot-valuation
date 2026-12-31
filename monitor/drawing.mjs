// app engine
// Drawings and their revisions: the rules of supabase/drawings.sql, for demos and for what a page shows. Both must give the same answers
// in the same words (supabase/tests/drawing-same.mjs). Pure functions, no I/O.
//   drawing   { id, number, version, at, revisions: [{ n, rev, name, part, note, link, state, by, at }] newest first, events: [{ n, state, note, by, at }] }
// version counts every change, so a yes is to what was on the page. One revision is approved at a time: approving the next replaces it.
export const STATES = { draft: 'Draft', review: 'In review', approved: 'Approved', replaced: 'Replaced', withdrawn: 'Withdrawn' };
const no = why => { throw new Error(why); };
const text = (v, n) => String(v ?? '').trim().slice(0, n), some = (v, n) => text(v, n) || null, word = s => s === 'review' ? 'in review' : s === 'draft' ? 'a draft' : s;
const low = s => s.toLowerCase();

export function clean(p) {
  const body = { number: text(p.number, 40), rev: text(p.rev, 20), name: text(p.name, 60), part: String(p.part ?? '').slice(0, 80) || null, note: some(p.note, 500), link: some(p.link, 300) };
  if (!body.number) no('give the drawing its number'); if (!body.rev) no('say which revision it is'); if (!body.name) no('say what it is a drawing of');
  return body;
}
const put = (list, d) => [d, ...list.filter(x => x.id !== d.id)].sort((a, b) => low(a.number) < low(b.number) ? -1 : 1);
const lastBy = d => [...d.events].pop()?.by || d.revisions[0].by;
export function save(list, id, was, sent, { by, at }) {
  const { number, ...rev } = clean(sent), old = list.find(d => d.id === id), next = was + 1;
  if (!old && was) no('no such drawing');
  if (list.some(d => d.id !== id && low(d.number) === low(number))) no(`drawing ${number} is already kept`);
  if (!old) return put(list, { id, number, version: 1, at, revisions: [{ n: 1, ...rev, state: 'draft', by, at }], events: [{ n: 1, state: 'draft', note: null, by, at }] });
  const last = old.revisions[0], same = Object.keys(rev).every(k => last[k] === rev[k]) && old.number === number;
  if (old.version === next && last.state === 'draft' && same) return list;
  if (old.version !== was) no(`it was changed by ${lastBy(old)}`);
  if (last.state === 'review') no(`revision ${last.rev} is in review, so it can not be changed`);
  if (old.number !== number && (last.state !== 'draft' || last.n > 1)) no(`the number ${old.number} can not change`);
  const draft = last.state === 'draft', n = draft ? last.n : last.n + 1;
  if (old.revisions.some(r => r.n !== n && low(r.rev) === low(rev.rev))) no(`revision ${rev.rev} is already kept`);
  if (n > 200) no('this drawing has 200 revisions');
  return put(list, { ...old, number, version: next, at, revisions: [{ n, ...rev, state: 'draft', by, at }, ...old.revisions.slice(draft ? 1 : 0)], events: [...old.events, { n, state: 'draft', note: null, by, at }] });
}
const MOVES = { review: ['draft'], draft: ['review'], approved: ['review'], withdrawn: ['draft', 'review', 'approved'] };
export function move(list, id, version, n, to, note, { by, at }) {
  const d = list.find(x => x.id === id); if (!d) no('no such drawing');
  const r = d.revisions.find(x => x.n === n), why = some(note, 300); if (!r) no('no such revision');
  if (r.state === to) return list;
  if (d.version !== version) no(`it was changed by ${lastBy(d)}`);
  if (!MOVES[to]?.includes(r.state)) no(`a revision that is ${word(r.state)} can not be marked ${word(to)}`);
  if (['draft', 'withdrawn'].includes(to) && !why) no(to === 'draft' ? 'say why it goes back' : 'say why it is withdrawn');
  const over = to === 'approved' ? d.revisions.find(x => x.state === 'approved') : null, event = (n, state, note) => ({ n, state, note, by, at });
  return put(list, { ...d, version: version + 1, at, revisions: d.revisions.map(x => x === r ? { ...x, state: to } : x === over ? { ...x, state: 'replaced' } : x),
    events: [...d.events, ...(over ? [event(over.n, 'replaced', `By revision ${r.rev}`)] : []), event(n, to, why)] });
}

// ---- What other pages ask: ref is { drawing: id, n }. list: null when drawings could not be read, which is not the same as none. ----
const known = list => list || no('the drawings are not known');
const find = (list, ref) => { const d = known(list).find(x => x.id === ref.drawing), r = d?.revisions.find(x => x.n === ref.n); return r ? { d, r } : no('that drawing revision is not kept here'); };
const label = (d, r) => `${d.number}, revision ${r.rev}`;
export const labelOf = (list, ref) => { const { d, r } = find(list, ref); return label(d, r); };
// Why a quote on this revision can't go on, or null. null for one typed by hand: Halberd can't check that.
export function stopOf(list, ref) {
  if (!ref) return null;
  const { d, r } = find(list, ref), now = d.revisions.find(x => x.state === 'approved');
  return r.state === 'approved' ? null : ['draft', 'review'].includes(r.state) ? `${label(d, r)} is not approved yet`
    : `${label(d, r)} was ${r.state === 'withdrawn' || !now ? 'withdrawn' : `replaced by revision ${now.rev}`}: save a new version first`;
}
// The approved revision of each drawing of a part.
export const approvedFor = (list, part) => !part ? [] : known(list).flatMap(d => d.revisions.filter(r => r.state === 'approved' && r.part === part).map(r => ({ drawing: d.id, n: r.n, rev: r.rev, label: label(d, r) })));
// What the inbox is given (engine/inbox.js): each revision that waits for a yes.
export const attention = list => known(list).flatMap(d => d.revisions.filter(r => r.state === 'review').map(r => ({ id: `drawings:approve:${d.id}:v${d.version}`, source: 'drawings', sev: 'warn', name: label(d, r), title: 'A drawing revision waits for approval',
  fact: `${r.name}${r.note ? `: ${r.note.length > 80 ? `${r.note.slice(0, 79).trimEnd()}…` : r.note}` : ''}`, next: 'Open it to approve it or send it back', href: `#/orders/drawings/${encodeURIComponent(d.id)}` })));
