// app engine
// Quotes: the rules of supabase/quotes.sql, for demos and for what a page shows, and a first draft of a quote's costs from the factory's
// own figures. Both must give the same answers in the same words (supabase/tests/quote-same.mjs). Pure functions, no I/O.
//   quote    { id, number, version, state, job, at, versions: [{ version, body, by, at }] newest first, events: [{ version, state, note, by, at }] }
//   body     { customer, name, part, qty, drawing, revision, delivery, valid, notes, currency, each (cents), lines: [{ kind, what, cents, currency, basis, source, date, drawing }] }
// drawing is the drawing and revision by name; revision points to the one Halberd keeps (engine/drawing.js), or is null for one typed by
// hand. A line's drawing is the one its cost was worked out for: a cost for another revision does not count (MSI-012).
// Money is whole cents. cents: null is a cost that is not known, which is never 0.
import { labelOf, stopOf } from './drawing.mjs';
export const KINDS = { material: 'Material', machine: 'Machine time', labour: 'Labour', tooling: 'Tooling', outside: 'Outside work', energy: 'Energy', delivery: 'Delivery', overhead: 'Overhead', other: 'Other' };
export const BASIS = { measured: 'Measured', calculated: 'Calculated', estimated: 'Estimated' };
export const STATES = { request: 'Request', review: 'In review', costed: 'Costed', awaiting: 'Awaiting approval', approved: 'Approved', sent: 'Sent', accepted: 'Accepted', lost: 'Lost', expired: 'Expired', declined: 'Declined' };
const ALWAYS = ['material', 'machine', 'labour'], MOST = 1e11;
const no = why => { throw new Error(why); };
const text = (v, n) => String(v ?? '').trim().slice(0, n), some = (v, n) => text(v, n) || null;
const whole = (v, low, high) => typeof v === 'number' && Number.isInteger(v) && v >= low && v <= high;
const day = v => { const t = /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? new Date(`${v}T00:00:00Z`) : null; return t && !isNaN(t) && t.toISOString().slice(0, 10) === v ? v : null; };
const word = s => s === 'request' ? 'a request' : s === 'review' ? 'in review' : s === 'awaiting' ? 'awaiting approval' : s;

export function clean(p) {
  const body = { customer: text(p.customer, 60), name: text(p.name, 60), part: String(p.part ?? '').slice(0, 80) || null, qty: p.qty, drawing: some(p.drawing, 80), revision: p.revision && typeof p.revision.drawing === 'string' && whole(p.revision.n, 1, 1e6) ? { drawing: p.revision.drawing, n: p.revision.n } : null, notes: some(p.notes, 1000), delivery: day(p.delivery), valid: day(p.valid), currency: 'EUR', each: p.each ?? null };
  if (!body.customer) no('say who it is for');
  if (!body.name) no('say what is being quoted');
  if (!whole(p.qty, 1, 1e7)) no('the quantity needs to be a whole number above 0');
  if ((p.currency ?? 'EUR') !== 'EUR') no('quotes are kept in euro');
  if (body.each != null && !whole(body.each, 1, MOST)) no('the price needs to be whole cents, above 0');
  if ((p.lines || []).length > 100) no('a quote can have 100 cost lines');
  const lines = (p.lines || []).map(l => {
    if (!Object.hasOwn(KINDS, l.kind)) no('a cost line is of a kind that is not kept');
    const what = text(l.what, 80), source = some(l.source, 300), known = l.cents != null;
    if (known && !whole(l.cents, 0, MOST)) no(`the cost of ${what || l.kind} needs to be whole cents`);
    if (known && (!source || !Object.hasOwn(BASIS, l.basis || '') || !day(l.date))) no(`say where the cost of ${what || l.kind} comes from`);
    return { kind: l.kind, what, cents: l.cents ?? null, currency: 'EUR', source, basis: known ? l.basis : null, date: day(l.date), drawing: known ? some(l.drawing, 80) : null };
  });
  for (const kind of ALWAYS) if (!lines.some(l => l.kind === kind)) lines.push({ kind, what: '', cents: null, currency: 'EUR', source: null, basis: null, date: null, drawing: null });
  return { ...body, lines };
}
// Whether a cost counts: it is known, and for this quote's drawing. A line kept before costs said which one is for its own quote's.
export const counts = (b, l) => l.cents != null && (l.drawing === undefined || (l.drawing || null) === (b.drawing || null));
export const stage = b => b.drawing && b.delivery && b.valid && b.each != null && b.lines.every(l => counts(b, l)) ? 'costed' : b.each != null || b.lines.some(l => l.cents != null) ? 'review' : 'request';
export const stateOf = (q, today) => q.state === 'sent' && q.versions[0].body.valid < today ? 'expired' : q.state;

// What it costs, what is asked, and what is left. cost and left are null while any line is not known: a part of a sum is not the sum.
export function sums(b) {
  const known = b.lines.reduce((n, l) => n + (counts(b, l) ? l.cents : 0), 0), unknown = b.lines.filter(l => !counts(b, l)).length, cost = unknown ? null : known, price = b.each == null ? null : b.each * b.qty;
  const left = cost == null || price == null ? null : price - cost;
  return { known, unknown, cost, price, left, margin: left == null ? null : left / price };
}
// What still has to be filled in before it can go for approval, in words.
export function lacks(b) {
  const cost = l => `the cost of ${(l.what || KINDS[l.kind]).replace(/^[A-Z](?![A-Z\d])/, c => c.toLowerCase())}`, off = b.lines.filter(l => !counts(b, l)), out = off.filter(l => l.cents == null).map(cost);
  for (const d of new Set(off.filter(l => l.cents != null).map(l => l.drawing || ''))) {
    const same = off.filter(l => l.cents != null && (l.drawing || '') === d), why = d ? `worked out for ${d}` : 'worked out before there was a drawing';
    out.push(same.length > 1 ? `${same.length} costs, which were ${why}` : `${cost(same[0])}, which was ${why}`);
  }
  if (b.each == null) out.push('the price'); if (!b.drawing) out.push('the drawing and its revision'); if (!b.delivery) out.push('the delivery date'); if (!b.valid) out.push('the date it is valid until');
  return out;
}

const flat = v => Array.isArray(v) ? v.map(flat) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, flat(v[k])])) : v;
const put = (quotes, q) => [q, ...quotes.filter(x => x.id !== q.id)].sort((a, b) => b.number - a.number);
export function save(quotes, id, was, sent, { by, at, drawings }) {
  const body = clean(sent); if (body.revision) body.drawing = labelOf(drawings, body.revision);
  const state = stage(body), old = quotes.find(q => q.id === id), next = was + 1;
  if (!old && was) no('no such quote');
  if (old) {
    const last = old.versions[0];
    if (old.version === next && JSON.stringify(flat(last.body)) === JSON.stringify(flat(body))) return quotes;
    if (old.version !== was) no(`version ${old.version} was saved by ${last.by}`);
    if (old.state === 'accepted' || old.state === 'declined') no(`this quote is ${old.state}, so it can not be changed`);
  }
  const base = old || { id, number: Math.max(0, ...quotes.map(q => q.number)) + 1, job: null, versions: [], events: [] };
  return put(quotes, { ...base, version: next, state, at, versions: [{ version: next, body, by, at }, ...base.versions] });
}
const MOVES = { awaiting: ['costed'], approved: ['awaiting'], costed: ['awaiting'], sent: ['approved'], lost: ['sent', 'expired'], declined: ['request', 'review', 'costed', 'awaiting', 'approved'] };
function at_(quotes, id, version) {
  const q = quotes.find(x => x.id === id); if (!q) no('no such quote');
  if (q.version !== version) no(`version ${q.version} was saved by ${q.versions[0].by}`);
  return q;
}
const drawn = (b, drawings) => { const stop = stopOf(drawings, b.revision); if (stop) no(stop); };
export function move(quotes, id, version, to, note, { by, at, today, drawings }) {
  const q = at_(quotes, id, version), now = stateOf(q, today), why = some(note, 300);
  if (now === to) return quotes;
  if (!MOVES[to]?.includes(now)) no(`a quote that is ${word(now)} can not be marked ${word(to)}`);
  if (to === 'costed' && !why) no('say why it goes back');
  if (to === 'sent' && q.versions[0].body.valid < today) no('the date it is valid until has passed');
  if (['awaiting', 'approved', 'sent'].includes(to)) drawn(q.versions[0].body, drawings);
  return put(quotes, { ...q, state: to, at, events: [...q.events, { version, state: to, note: why, by, at }] });
}
// The price agreed for an order, in cents: the one on the version of its quote that was accepted. It is never kept on the order, which everyone
// at the site can read. quotes: the list, or null when it was not read. may: whether this person may see prices.
// why there is none: 'none' (the order has no quote), 'role' or 'unread'.
export function agreedPrice(job, quotes, may = true) {
  if (!job.quote) return { each: null, why: 'none' };
  if (!may) return { each: null, why: 'role' };
  const each = quotes?.find(q => q.id === job.quote.id)?.versions.find(v => v.version === job.quote.version)?.body.each ?? null;
  return { each, why: each == null ? 'unread' : null };
}
// Returns { quotes, job, order }: order is what goes at the front of the orders, or null when it is there already.
export function accept(quotes, jobs, id, version, { robot, start }, { by, at, today, drawings }) {
  const q = at_(quotes, id, version), b = q.versions[0].body;
  if (q.state === 'accepted') return { quotes, job: q.job, order: null };
  if (q.state !== 'sent') no(`a quote that is ${word(q.state)} can not be marked accepted`);
  if (b.valid < today) no(`it was valid until ${b.valid}: save a new version first`);
  drawn(b, drawings);
  if (!robot || !start) no('choose the cell and the start');
  if (jobs.length >= 30) no('there are 30 orders on the list: take a finished one off first');
  const job = `q${q.number}`, order = { id: job, name: b.name, customer: b.customer, ...(b.part && { part: b.part }), qty: b.qty, robot, start, due: b.delivery, quote: { id, number: q.number, version, ...(b.drawing && { drawing: b.drawing }) } };
  return { quotes: put(quotes, { ...q, state: 'accepted', job, at, events: [...q.events, { version, state: 'accepted', note: null, by, at }] }), job, order };
}

// What the inbox is given (engine/inbox.js): each quote that waits for approval. The version is in the id, so a task about the one
// before doesn't cover it. quotes: null when they could not be read, which is not the same as none.
export function attention(quotes) {
  if (!quotes) no('the quotes are not known');
  return quotes.filter(q => q.state === 'awaiting').map(q => { const b = q.versions[0].body;
    return { id: `quotes:approve:${q.id}:v${q.version}`, source: 'quotes', sev: 'warn', name: `Quote ${q.number}, ${b.name}`, title: 'A quote waits for approval', fact: `${b.qty.toLocaleString('en-IE')} for ${b.customer}, version ${q.version}`, next: 'Open it to approve it or send it back', href: `#/orders/quotes/${encodeURIComponent(q.id)}` }; });
}

// ---- A first draft of the costs ---------------------------------------------------------------------------------
// From what the factory already keeps: the part's material and route, each robot's cost an hour (the Financials figure), minutes measured
// on finished orders, and the newest month of factory costs. What isn't kept comes back as not known, with what is missing.
// part: a `part` record or null. names, rates: by station. times: [{ serial, part, minutes, orders }]. month: { name, labour, overhead } in euro an hour of cell time.
export function draftLines({ part, qty, items = [], rates = {}, names = {}, times = [], month = null, date }) {
  const line = (kind, what, eur, basis, source) => ({ kind, what, cents: eur == null ? null : Math.round(eur * 100), currency: 'EUR', basis: eur == null ? null : basis, source, date });
  if (!part) return clean({ customer: '-', name: '-', qty: 1 }).lines;
  const n = (v, dp = 2) => v.toLocaleString('en-IE', { maximumFractionDigits: dp }), eur = v => `€${v.toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, out = [];
  for (const m of part.material || []) {
    const item = items.find(i => i.id === m.item), need = +m.qty * qty, has = item && item.cost != null && item.cost !== '';
    out.push(has ? line('material', item.name, need * +item.cost, 'calculated', `${n(need)} ${item.unit} at ${eur(+item.cost)}, the price on the Stock page`) : line('material', item?.name || 'An item no longer in stock', null, null, item ? 'No price on the Stock page' : 'Not on the Stock page'));
  }
  let hours = 0, robots = 0;
  for (const s of part.route || []) {
    const rate = rates[s.station], name = names[s.station] || 'A machine', t = times.find(x => x.serial === s.station && x.part.trim().toLowerCase() === part.name.trim().toLowerCase()), minutes = t ? t.minutes : +s.minutes;
    if (rate) robots++;
    if (!(minutes > 0)) { out.push(line('machine', name, null, null, 'No minutes on the part\'s route')); continue; }
    const h = minutes * qty / 60; if (rate) hours += h;
    const from = t ? `${n(minutes)} ${minutes === 1 ? 'minute' : 'minutes'} each, measured on ${t.orders} finished ${t.orders === 1 ? 'order' : 'orders'}` : `${n(minutes)} ${minutes === 1 ? 'minute' : 'minutes'} each, from the part's route, with no waiting or stops`;
    out.push(rate?.perHour == null ? line('machine', name, null, null, 'Its cost an hour is not entered') : line('machine', name, h * rate.perHour, t && !rate.typical ? 'calculated' : 'estimated', `${n(h, 1)} hours at ${eur(rate.perHour)}: ${from}${rate.typical ? '. Typical robot costs' : ''}`));
  }
  const share = (kind, what, perHour) => out.push(!robots || perHour == null ? line(kind, what, null, null, month ? `Not entered for ${month.name}` : 'No month of factory costs entered on Profit') : line(kind, what, hours * perHour, 'estimated', `${n(hours, 1)} hours of cell time at ${eur(perHour)}, from the costs of ${month.name}`));
  share('labour', 'Wages', month?.labour); share('overhead', 'Rent and other factory costs', month?.overhead);
  for (const kind of ALWAYS) if (!out.some(l => l.kind === kind)) out.push(line(kind, '', null, null, null));
  return out;
}
