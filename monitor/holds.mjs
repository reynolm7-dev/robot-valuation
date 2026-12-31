// app engine
// Quality holds, and what an open one stops: the rules of supabase/holds.sql, for demos and for what a page shows. Both must give the
// same answers in the same words (supabase/tests/holds-same.mjs). Pure functions, no I/O.
//   hold  { about: 'order:<id>', 'batch:<name>' or 'item:<id>', qty (of an item; none: all of it), why, open, heldBy, heldAt, clearedBy, clearedWhy, evidence, clearedAt }
// An order is stopped by its own hold, or by one on a batch that a check of the order named. It stops people being offered the work or
// the material, in Halberd. It locks no machine and no door.
export const batchKey = s => String(s ?? '').trim().toLowerCase();   // spaces at the ends, and capitals, make no other batch
const key = batchKey, text = v => typeof v === 'string' ? v.trim() : '', cents = n => Math.round(n * 100) / 100;
export const batchOf = about => String(about).startsWith('batch:') ? about.slice(6) : null;
const rank = h => batchOf(h.about) == null ? 0 : 1;

// Every hold an order is or was under. Open ones first, then its own, then by ID, so that everyone names the same one.
export function holdsOf(holds, inspections, order) {
  const batches = new Set(inspections.filter(x => x.order === order).map(x => key(x.batch)).filter(Boolean));
  return holds.filter(h => h.about === `order:${order}` || batches.has(key(batchOf(h.about)))).sort((a, b) => b.open - a.open || rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
}
export const stopping = (holds, inspections, order) => holdsOf(holds, inspections, order).find(h => h.open) || null;
export const stopText = h => `on quality hold${batchOf(h.about) ? `, batch ${batchOf(h.about)}` : ''}: ${h.why.replace(/\.$/, '')}`;

// How much of an item is on hold. A batch: all that ever came of it, as what is left of it is not known, and never more than is in
// stock. null: not known, because the item was never counted or the holds could not be read.
export function stockHeld(item, moves, holds, onHand) {
  if (!holds) return null;
  const open = holds.filter(h => h.open), own = open.filter(h => h.about === `item:${item}`), batches = new Set(open.map(h => key(batchOf(h.about))).filter(Boolean));
  const came = moves.filter(m => m.item === item && m.why === 'received' && batches.has(key(m.batch)));
  if (!own.length && !came.length) return 0;
  if (onHand == null) return null;
  const all = own.some(h => h.qty == null), sum = [...came, ...own].reduce((n, x) => n + (+x.qty || 0), 0);
  return cents(Math.max(0, all ? onHand : Math.min(onHand, sum)));
}

export function newHold({ about, why, qty = null, by, at }) {
  if (!text(why)) throw new Error('Say why it is on hold.');
  return { about, why: text(why), ...(qty != null && { qty: cents(qty) }), open: true, clearedBy: null, heldBy: by, heldAt: at };
}
export function clearHold(hold, { why, evidence, by, at }) {
  if (!text(why)) throw new Error('Say why the hold is being cleared.');
  if (!text(evidence)) throw new Error('Say what shows it can be cleared.');
  return { ...hold, open: false, clearedBy: by, clearedWhy: text(why), evidence: text(evidence), clearedAt: at };
}

// Why a hold can't be saved like this, or ''. was: as it is kept, null for a new one. now: null to remove it.
export function holdRefusal(was, now) {
  if (!now) return 'a hold can not be removed: clear it';
  const long = (v, most) => !text(v) || text(v).length > most;
  if (!was) {
    const [, kind, about] = /^(order|batch|item):([^]*)$/.exec(now.about) || [];
    if (long(about, 80)) return 'say what is on hold';
    if (long(now.why, 200)) return 'say why it is on hold, in up to 200 characters';
    if (now.qty != null && (kind !== 'item' || typeof now.qty !== 'number' || !(now.qty > 0))) return 'say how much is on hold, above 0';
    return now.open === true ? '' : 'a new hold is open until someone clears it';
  }
  if (!was.open) return 'this hold was cleared already';
  if (now.open !== false) return 'a hold can only be cleared, not changed';
  if (long(now.clearedWhy, 200)) return 'say why it can be cleared, in up to 200 characters';
  return long(now.evidence, 300) ? 'say what shows it can be cleared, in up to 300 characters' : '';
}
// A check is what ties an order to its batch. While the batch is on hold, the tie stays.
export const checkRefusal = (was, now, holds) => key(was?.batch) && holds.some(h => h.open && key(batchOf(h.about)) === key(was.batch)) && (!now || key(now.batch) !== key(was.batch) || now.order !== was.order)
  ? `batch ${text(was.batch)} is on hold: clear the hold before taking this check off it` : '';

// What a hold touches, for a person to see before it is put on or cleared: { orders (stopped, by ID), stock: [{ item, qty (null: all of it) }],
// promised (orders that are promised some of that stock, null when that could not be read) }. No promise is taken back by a hold.
export function affected(hold, { inspections = [], moves = [], promises = [] }) {
  const batch = key(batchOf(hold.about)), came = new Map(), own = /^(order|item):([^]*)$/.exec(hold.about) || [];
  if (batch) for (const m of moves) if (m.why === 'received' && key(m.batch) === batch) came.set(m.item, cents((came.get(m.item) || 0) + +m.qty));
  const stock = own[1] === 'item' ? [{ item: own[2], qty: hold.qty ?? null }] : [...came].map(([item, qty]) => ({ item, qty }));
  return { orders: own[1] === 'order' ? [own[2]] : batch ? [...new Set(inspections.filter(x => key(x.batch) === batch && x.order).map(x => x.order))] : [], stock,
    promised: promises && [...new Set(promises.filter(p => p.state === 'held' && stock.some(s => s.item === p.item)).map(p => p.job))] };
}
