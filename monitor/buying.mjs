// app engine
// Buying: who may be bought from, what each supplier asks, and every version of an order. The rules of supabase/buying.sql, for demos and
// for what a page shows; both must give the same answers in the same words (supabase/tests/buying-same.mjs). Pure functions, no I/O.
//   supplier  { id, name, note, state: none yet, 'approved', 'conditions' or 'stopped', why, evidence, conditions, until (YYYY-MM-DD), saidBy, saidAt }
//   offer     { id, item, purchase, supplier, ref, each, breaks: [{ from, each }], min, delivery, cur, rate (euro for one of cur), rateOn, terms, days, until, got, note }
//   purchase  as in stock.mjs, and: delivery, askedBy, approvedBy, version, versions: [{ n, qty, cost, delivery, supplier, by, at, why }], offer, chose
// What came of an order (received, waiting, aside, less) is written by goods-in.mjs and by nothing else. Nothing here is sent to a supplier.
const text = v => typeof v === 'string' ? v.trim() : '', key = v => text(v).toLowerCase(), cents = n => Math.round(n * 100) / 100, fine = n => Math.round(n * 1e4) / 1e4;
const above = v => typeof v === 'number' && Number.isFinite(v) && v > 0, notBelow = v => typeof v === 'number' && Number.isFinite(v) && v >= 0, long = (v, most) => !text(v) || text(v).length > most;
export const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && !Number.isNaN(Date.parse(s)) && new Date(Date.parse(s)).toISOString().slice(0, 10) === s;
export const addDays = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const none = v => v === null || v === undefined || v === '';

// ---- Suppliers ------------------------------------------------------------------------------------------------------
export const findSupplier = (suppliers, name) => suppliers.find(s => key(s.name) === key(name)) || null;
// Whether an order can go to this supplier today, and if not, why not, in the words the database uses.
export function standing(suppliers, name, today) {
  const rec = findSupplier(suppliers, name), called = rec ? rec.name.trim() : text(name);
  if (!called) return { ok: false, state: 'unnamed', rec: null, no: 'name the supplier first' };
  if (rec?.state === 'stopped') return { ok: false, state: 'stopped', rec, no: `${called} is stopped: ${text(rec.why).replace(/\.$/, '')}` };
  if (!rec?.state) return { ok: false, state: 'none', rec, no: `${called} is not an approved supplier` };
  if (rec.until < today) return { ok: false, state: 'expired', rec, no: `the approval of ${called} ran out on ${rec.until}` };
  return { ok: true, state: rec.state, rec, no: '' };
}
const SAID = ['state', 'why', 'evidence', 'conditions', 'until'];
const sameWord = (a, b, f) => text(a?.[f]) === text(b?.[f]);
export function supplierRefusal(was, now, { suppliers, today }) {
  if (!now) return 'a supplier can not be removed: stop it instead';
  if (long(now.name, 60)) return 'give the supplier a name, in up to 60 characters';
  if (was && key(was.name) !== key(now.name)) return 'a supplier’s name can not be changed: add the new one';
  const other = suppliers.find(s => s.id !== was?.id && key(s.name) === key(now.name));
  if (!was && other) return `${other.name.trim()} is on the list already`;
  if (SAID.every(f => sameWord(was, now, f))) return '';
  if (!['approved', 'conditions', 'stopped'].includes(now.state)) return 'a supplier is approved, approved with conditions or stopped';
  if (long(now.why, 200)) return 'say why, in up to 200 characters';
  if (now.state === 'stopped') return '';
  if (long(now.evidence, 300)) return 'say what the approval rests on, in up to 300 characters';
  if (now.state === 'conditions' && long(now.conditions, 300)) return 'say what the conditions are, in up to 300 characters';
  if (!isDay(now.until)) return 'give the day the approval ends';
  return now.until < today ? 'the approval has to end today or later' : '';
}
// As it is kept: who said so and when are not taken from the page, and a changed note leaves the approval alone.
export function keepSupplier(was, now, { by, at }) {
  const out = { name: text(was?.name) || text(now.name), note: text(now.note) };
  if (!now.state) return out;
  Object.assign(out, { state: now.state, why: text(now.why) });
  if (now.state !== 'stopped') Object.assign(out, { evidence: text(now.evidence), until: now.until });
  if (now.state === 'conditions') out.conditions = text(now.conditions);
  const old = was && SAID.every(f => sameWord(was, now, f));
  return { ...out, saidBy: old ? was.saidBy : by, saidAt: old ? was.saidAt : at };
}

// ---- Orders ---------------------------------------------------------------------------------------------------------
const CAME = ['received', 'waiting', 'aside', 'less'], num = v => typeof v === 'number' && Number.isFinite(v) ? v : 0;
export const come = p => cents(num(p.received) + num(p.waiting) + num(p.aside) + num(p.less));
const TERMS = ['qty', 'cost', 'delivery', 'supplier'];
export const termsChanged = (was, now) => TERMS.some(f => f === 'supplier' ? key(was[f]) !== key(now[f]) : (was[f] ?? null) !== (now[f] ?? null));
const over = p => ['received', 'rejected', 'cancelled'].includes(p.state);
export function purchaseRefusal(was, now, { suppliers, today }) {
  const late = 'what came is written down at Goods in', who = () => standing(suppliers, now.supplier, today).no;
  if (!now) return was?.state === 'draft' ? '' : 'an order that had a yes can not be removed: close it instead';
  if (was && over(was)) return 'this request is finished';
  if (was && was.item !== now.item) return 'a request can not be moved to another item';
  if (now.state === 'received' || CAME.some(f => num(was?.[f]) !== num(now[f])) || (was?.receivedOn ?? null) !== (now.receivedOn ?? null)) return late;
  if (!['draft', 'approved', 'rejected', 'ordered', 'cancelled'].includes(now.state)) return 'a request is a draft, approved, rejected, ordered or cancelled';
  if (was && now.state === 'cancelled') return '';
  if (!above(now.qty)) return 'say how much, above 0';
  if (!none(now.cost) && !notBelow(now.cost) || !none(now.delivery) && !notBelow(now.delivery)) return 'a price is a number of 0 or more';
  if (!none(now.expected) && !isDay(now.expected)) return 'the day it is expected is not a date';
  if (!was) return now.state === 'draft' ? '' : 'a new request waits for a yes first';
  if (was.state === 'draft') return now.state === 'ordered' ? 'nobody has said yes to this request' : now.state === 'approved' ? who() : '';
  if (now.state === 'draft' || now.state === 'rejected' || was.state === 'ordered' && now.state === 'approved') return 'an order that had a yes can not go back: close it instead';
  if (!termsChanged(was, now)) return now.state !== was.state ? who() : '';
  if (long(now.changed, 200)) return 'say why the order is changed, in up to 200 characters';
  if (now.state !== was.state) return 'change it first, then mark it ordered';
  const here = come(was);
  if (here > 0 && key(was.supplier) !== key(now.supplier)) return 'some of it has come: close this order and ask again';
  if (now.qty < here) return `${here} ${was.unit} has come already`;
  return who();
}
// Nothing more to come and nothing to decide: the order is over. state otherwise stays.
export const stateAfter = p => p.state === 'ordered' && come(p) >= p.qty && !num(p.waiting) && !num(p.aside) ? num(p.received) > 0 ? 'received' : 'cancelled' : p.state;
const KEPT = ['askedBy', 'askedAt', 'approvedBy', 'approvedAt', 'orderedBy', 'orderedAt', 'version', 'versions', 'promised', 'receivedOn', ...CAME];
const flat = o => JSON.stringify(Object.entries(o || {}).sort(([a], [b]) => a < b ? -1 : 1));
const tidy = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
export function keepPurchase(was, now, { by, at }) {
  const sent = Object.fromEntries(Object.entries(now).filter(([k]) => !KEPT.includes(k) && k !== 'changed'));
  // The quote it was chosen from stays with it while its terms do. Who may not see quotes is not shown it, so its absence changes nothing;
  // and other terms with the same quote still on them were not chosen from it.
  if (was?.chose) {
    const moved = termsChanged(was, now), old = now.chose && flat(now.offer) === flat(was.offer) && flat(now.chose) === flat(was.chose);
    if (moved && old) { delete sent.offer; delete sent.chose; } else if (!moved && !now.chose) Object.assign(sent, { offer: was.offer, chose: was.chose });
  }
  if (!was) return { ...sent, askedBy: by, askedAt: at, version: 1 };
  const kept = tidy(Object.fromEntries(KEPT.map(k => [k, was[k]])));
  if (now.state === 'cancelled') return { ...was, said: text(now.said) || was.said || '', state: 'cancelled' };
  const out = { ...sent, ...kept, version: was.version || 1 };
  if (was.state === 'draft') return now.state === 'approved' ? { ...out, approvedBy: by, approvedAt: at } : out;
  if (termsChanged(was, now)) Object.assign(out, { version: out.version + 1, versions: [...(was.versions || []), { n: out.version, qty: was.qty, cost: was.cost ?? null, delivery: was.delivery ?? null, supplier: text(was.supplier), by: was.approvedBy ?? null, at: was.approvedAt ?? null, why: text(now.changed) }], approvedBy: by, approvedAt: at });
  if (was.state === 'approved' && now.state === 'ordered') Object.assign(out, { orderedBy: by, orderedAt: at });
  // The first day the supplier gave is what it is judged by, however often the day is moved.
  if (now.state === 'ordered' && !out.promised && now.expected) out.promised = now.expected;
  return { ...out, state: stateAfter(out) };
}

// ---- Quotes ---------------------------------------------------------------------------------------------------------
export function offerRefusal(o, today) {
  if (long(o.supplier, 60)) return 'name the supplier, in up to 60 characters';
  if (!above(o.each)) return 'give the price for one, above 0';
  if (!Array.isArray(o.breaks ?? []) || (o.breaks || []).length > 10 || (o.breaks || []).some(b => !above(b?.from) || !above(b?.each))) return 'a price break is an amount and a price, both above 0';
  if (!none(o.min) && !above(o.min)) return 'the smallest order has to be above 0';
  if (!none(o.delivery) && !notBelow(o.delivery)) return 'the delivery cost has to be 0 or more';
  if (!/^[A-Z]{3}$/.test(o.cur || '')) return 'give the currency in three letters, like EUR';
  if (o.cur !== 'EUR' && !none(o.rate)) {
    if (!above(o.rate)) return 'the exchange rate has to be above 0';
    if (!isDay(o.rateOn) || o.rateOn > today) return 'give the day of the exchange rate, today or earlier';
  }
  if (!none(o.days) && !(Number.isInteger(o.days) && o.days >= 0 && o.days <= 1000)) return 'the delivery time is a number of whole days';
  if (!none(o.until) && !isDay(o.until)) return 'the day the quote is valid until is not a date';
  return isDay(o.got) && o.got <= today ? '' : 'give the day the quote came, today or earlier';
}
// Each quote for the amount needed, in euro: { offer, buy (never under the smallest order), each, total, arrives, inTime, usable, why: [what
// stops it or is not known], cheapest }. total is null when part of it is not known; such a quote is never called the cheapest.
export function compare(offers, { qty, needBy = null, suppliers, today }) {
  const rows = offers.map(offer => {
    const buy = Math.max(qty, offer.min || 0), at = (offer.breaks || []).filter(b => b.from <= buy).sort((a, b) => b.from - a.from)[0], each = at ? at.each : offer.each;
    const rate = offer.cur === 'EUR' ? 1 : offer.rate || null, st = standing(suppliers, offer.supplier, today), arrives = none(offer.days) ? null : addDays(today, offer.days);
    const out = offer.until && offer.until < today, stops = [!rate && `it is in ${offer.cur}, with no exchange rate`, out && `the quote ran out on ${offer.until}`, !st.ok && st.no].filter(Boolean);
    const open = [none(offer.delivery) && 'the delivery cost is not known', none(offer.days) && 'the delivery time is not known'].filter(Boolean);
    return { offer, buy, each, total: !rate || none(offer.delivery) ? null : cents((buy * each + offer.delivery) * rate), arrives, inTime: !needBy || !arrives ? null : arrives <= needBy, usable: !stops.length, why: [...stops, ...open], standing: st };
  });
  const totals = rows.filter(r => r.usable && r.total != null).map(r => r.total), least = totals.length ? Math.min(...totals) : null;
  return rows.map(r => ({ ...r, cheapest: r.usable && r.total != null && r.total === least }))
    .sort((a, b) => b.usable - a.usable || (a.total ?? Infinity) - (b.total ?? Infinity) || (a.offer.id < b.offer.id ? -1 : 1));
}
// What choosing a quote puts on the request. A copy is kept, so a quote changed later changes no order.
export function choose(row, rows, why) {
  if (!row.usable) throw new Error(`This quote can’t be used: ${row.why[0]}.`);
  if (!row.cheapest && !text(why)) throw new Error('Say why this one, as it is not the cheapest that can be compared.');
  const { offer } = row, rate = offer.cur === 'EUR' ? 1 : offer.rate;
  return { supplier: text(offer.supplier), qty: row.buy, cost: fine(row.each * rate), costBasis: 'quote', delivery: none(offer.delivery) ? null : cents(offer.delivery * rate),
    offer: { id: offer.id, ref: offer.ref || '', each: row.each, cur: offer.cur, rate: offer.rate ?? null, rateOn: offer.rateOn ?? null, until: offer.until ?? null, days: offer.days ?? null, total: row.total },
    chose: { why: text(why), of: rows.length, cheapest: rows.find(r => r.cheapest)?.total ?? null } };
}

// ---- What needs a person (joined to Stock's own list) ---------------------------------------------------------------
const AHEAD = 30, say = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export function buyingNeeds({ receipts = [], purchases = [], items = [], suppliers = [], today }) {
  const put = (id, name, title, fact, next, href) => ({ id: `stock:${id}`, source: 'stock', sev: 'warn', name, title, fact, next, href }), goods = '#/stock/goods';
  const used = new Set([...items, ...purchases.filter(p => !over(p))].map(x => key(x.supplier)).filter(Boolean));
  return [
    ...receipts.filter(r => r.state === 'waiting').map(r => put(`goods:${r.id}`, r.name, 'Goods wait for a check', `${r.came} ${r.unit} came from ${r.supplier || 'a supplier'} on ${say(r.on)}. It is not in stock yet.`, 'Check it and say how much is good.', goods)),
    ...receipts.filter(r => r.state === 'aside').map(r => put(`aside:${r.id}`, r.name, 'Failed goods wait for a decision', `${r.bad} ${r.unit} is set aside: ${text(r.why).replace(/\.$/, '')}.`, 'Send it back, scrap it or accept it after all.', goods)),
    ...suppliers.filter(s => used.has(key(s.name)) && ['approved', 'conditions'].includes(s.state) && s.until <= addDays(today, AHEAD)).sort((a, b) => a.until < b.until ? -1 : 1).map(s =>
      put(`supplier:${key(s.name)}`, s.name, s.until < today ? 'The supplier’s approval has run out' : 'The supplier’s approval runs out soon', `${s.until < today ? 'It ran out' : 'It runs out'} on ${say(s.until)}.${s.until < today ? ' Nothing can be ordered from them until it is renewed.' : ''}`, 'Look at their record, then approve or stop them.', '#/stock/suppliers')),
  ];
}
