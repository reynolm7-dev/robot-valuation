// app engine
// Goods in: what arrived, what a person found when checking it, and what became of what failed. The rules of supabase/buying.sql, for
// demos and for what a page shows; both must give the same answers in the same words (supabase/tests/buying-same.mjs). Pure, no I/O.
//   receipt { id, purchase, item, name, unit, supplier, came, on, batch, doc, by, at, state: 'waiting', 'aside' or 'done', good, bad, saw, why, paid,
//             checkedBy, checkedAt, what: 'back', 'scrap' or 'accept', again, whatWhy, whatBy, whatAt }
// On the order: received (good, in stock), waiting (not checked), aside (failed, not decided) and less (failed, and not coming again).
// Only the good part is ever a move, so nothing that waits or failed can be counted, promised or planned with.
import { batchKey } from './holds.mjs';
import { isDay, stateAfter } from './buying.mjs';

const text = v => typeof v === 'string' ? v.trim() : '', cents = n => Math.round(n * 100) / 100, real = v => typeof v === 'number' && Number.isFinite(v), num = v => real(v) ? v : 0;
const no = why => { throw new Error(why); };
// One step, whole or refused. s: { items, purchases, receipts }. Returns every record to keep, [{ kind, id, body }]; none when this very step
// was done already, so pressing twice counts once.
export function goodsIn(s, act, { by, at, seq, today, boss }) {
  const r = s.receipts.find(x => x.id === act.id), part = { receipt: r, purchase: s.purchases.find(p => p.id === (r ? r.purchase : act.purchase)) };
  if (act.do === 'arrive') return arrive(part, act, { by, at, today });
  if (act.do !== 'check' && act.do !== 'settle') no('no such step');
  if (!r || !part.purchase) no('no such delivery');
  return act.do === 'check' ? checked(s, part, act, { by, at, seq }) : settle(part, act, { by, at, seq, boss });
}
const strip = ({ id, rev, ...body }) => body;
const order = (p, more) => { const next = { ...strip(p), ...more, promised: p.promised || p.expected || null }; return { kind: 'purchase', id: p.id, body: { ...next, state: stateAfter(next) } }; };
const into = (r, n, qty, at, seq) => ({ kind: 'stock-move', id: `${r.id}-${n}`, body: { item: r.item, qty, why: 'received', order: null, ...(r.batch && { batch: r.batch }), receipt: r.id, purchase: r.purchase, seq } });

function arrive({ receipt: r, purchase: p }, act, { by, at, today }) {
  const qty = real(act.qty) ? cents(act.qty) : null, batch = text(act.batch).slice(0, 80), doc = text(act.doc).slice(0, 80);
  if (r) return r.purchase === act.purchase && r.came === qty && r.on === act.on && r.batch === batch && r.doc === doc ? [] : no('this delivery was already written down as something else');
  if (!p) no('no such order');
  if (p.state !== 'ordered') no('this order is not placed, or is finished');
  if (!(qty > 0)) no('say how much came, above 0');
  if (!isDay(act.on) || act.on > today) no('give the day it came, today or earlier');
  return [{ kind: 'receipt', id: act.id, body: { purchase: p.id, item: p.item, name: p.name, unit: p.unit, supplier: text(p.supplier), came: qty, on: act.on, batch, doc, state: 'waiting', wroteBy: by, wroteAt: at } },
    order(p, { waiting: cents(num(p.waiting) + qty) })];
}
function checked(s, { receipt: r, purchase: p }, act, { by, at, seq }) {
  const good = real(act.good) ? cents(act.good) : null, saw = text(act.saw), why = text(act.why), paid = act.paid ?? null;
  if (r.state !== 'waiting') return r.good === good ? [] : no(`this delivery was checked already by ${r.checkedBy}`);
  if (good == null || good < 0 || good > r.came) no(`say how much is good, from 0 to ${r.came}`);
  if (!saw || saw.length > 300) no('say what was checked, in up to 300 characters');
  const bad = cents(r.came - good);
  if (bad > 0 && (!why || why.length > 200)) no('say what is wrong with the rest, in up to 200 characters');
  if (paid != null && !(real(paid) && paid >= 0)) no('the price paid has to be 0 or more');
  const item = paid != null && s.items.find(i => i.id === r.item);
  return [{ kind: 'receipt', id: r.id, body: { ...strip(r), state: bad > 0 ? 'aside' : 'done', good, bad, saw, why: bad > 0 ? why : '', paid, checkedBy: by, checkedAt: at } },
    order(p, { waiting: cents(num(p.waiting) - r.came), received: cents(num(p.received) + good), aside: cents(num(p.aside) + bad), ...(good > 0 && { receivedOn: [p.receivedOn || '', r.on].sort()[1] }) }),
    ...(good > 0 ? [into(r, 1, good, at, seq)] : []), ...(item ? [{ kind: 'item', id: item.id, body: { ...strip(item), cost: paid, costBasis: 'paid' } }] : [])];
}
function settle({ receipt: r, purchase: p }, act, { by, at, seq, boss }) {
  const why = text(act.why), again = act.what !== 'accept' && act.again === true, day = act.expected || null;
  if (r.state === 'done' && r.what && r.what === act.what) return [];
  if (r.state !== 'aside') no('nothing of this delivery waits for a decision');
  if (!['back', 'scrap', 'accept'].includes(act.what)) no('say what happens to it: sent back, scrapped or accepted after all');
  if (act.what === 'accept' && !boss) no('only an owner or a manager accepts goods that failed the check');
  if (!why || why.length > 200) no('say why, in up to 200 characters');
  if (again && day && !isDay(day)) no('the day the replacement is expected is not a date');
  const kept = act.what === 'accept';
  return [{ kind: 'receipt', id: r.id, body: { ...strip(r), state: 'done', what: act.what, again, whatWhy: why, whatBy: by, whatAt: at } },
    order(p, { aside: cents(num(p.aside) - r.bad), ...(kept ? { received: cents(num(p.received) + r.bad), receivedOn: [p.receivedOn || '', r.on].sort()[1] } : !again && { less: cents(num(p.less) + r.bad) }), ...(again && day && { expected: day }) }),
    ...(kept ? [into(r, 2, r.bad, at, seq)] : [])];
}

export const WHAT = { back: 'sent back', scrap: 'scrapped', accept: 'accepted after all' };
// One batch from who sent it to who used it, through recorded links only. Use recorded with no batch named is not guessed at.
export function batchStory(name, { receipts = [], moves = [], items = [], orders = [] }) {
  const mine = x => batchKey(x.batch) && batchKey(x.batch) === batchKey(name), used = new Map(), of = id => items.find(i => i.id === id);
  for (const m of moves) if (mine(m) && (m.why === 'used' || m.why === 'waste')) {
    const k = `${m.order || ''}|${m.item}`, u = used.get(k) || used.set(k, { order: m.order || null, name: orders.find(o => o.id === m.order)?.name || (m.order ? 'An order no longer listed' : 'No order named'), item: m.item, material: of(m.item)?.name || 'An item no longer listed', unit: of(m.item)?.unit || '', qty: 0 }).get(k);
    u.qty = cents(u.qty + num(m.qty)); }
  // A delivery from before goods were checked has only its move.
  return { from: [...receipts.filter(mine), ...moves.filter(m => mine(m) && m.why === 'received' && !m.receipt).map(m => ({ id: m.id, item: m.item, name: of(m.item)?.name || '', unit: of(m.item)?.unit || '', came: num(m.qty), good: num(m.qty), at: m.at, state: 'unchecked', supplier: '', purchase: null }))], used: [...used.values()] };
}
