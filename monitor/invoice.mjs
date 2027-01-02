// app engine
// Invoice references: one sent to a customer or one a supplier sent, as a number, its dates and its amount. The rules of supabase/money.sql, for demos and
// for what a page shows; both must give the same answers in the same words (supabase/tests/money-same.mjs). Pure functions, no I/O.
//   invoice  { id, way: 'out' (to a customer) or 'in' (from a supplier), number, party, job, purchase, kind, date, due, net, vat (cents, vat null when it was not
//              typed), cur, rate (euro for one of cur), rateOn, paid (the day, or null), why, whyBy, whyAt (why a difference from what came is accepted) }
// Halberd sends no invoice, takes no payment and works out no VAT. The accounts stay the record of what is owed.
import { KINDS } from './quote.mjs';
export const COST_KINDS = ['outside', 'tooling', 'delivery', 'other'];   // what an invoice can be a job's cost for, when no order says what came
const text = v => typeof v === 'string' ? v.trim() : '', key = v => text(v).toLowerCase(), none = v => v === null || v === undefined || v === '', cents = v => Math.round(v * 100) / 100;
const isDay = s => /^\d{4}-\d\d-\d\d$/.test(typeof s === 'string' ? s : '') && !Number.isNaN(Date.parse(s)) && new Date(Date.parse(s)).toISOString().slice(0, 10) === s, whole = (v, low) => Number.isInteger(v) && v >= low && v <= 1e11;
const FIELDS = ['way', 'number', 'party', 'job', 'purchase', 'kind', 'date', 'due', 'net', 'vat', 'cur', 'rate', 'rateOn'];
const rated = x => x.cur === 'EUR' ? { rate: null, rateOn: null } : { rate: x.rate, rateOn: x.rateOn };
const tidy = x => ({ way: x.way, number: text(x.number), party: text(x.party), job: x.job || null, purchase: x.purchase || null, kind: x.kind || null, date: x.date, due: x.due || null, net: x.net, vat: x.vat ?? null, cur: x.cur, ...rated(x) });
const sameAs = (a, b) => { const p = tidy(a), q = tidy(b); return FIELDS.every(f => p[f] === q[f]); };
// S: { invoices, purchases, today }
export function invoiceRefusal(was, now, { invoices, purchases, today }) {
  if (was?.paid && (!now || !sameAs(was, now))) return 'this invoice is marked paid: take that back first';
  if (!now) return '';
  if (now.way !== 'in' && now.way !== 'out') return 'an invoice is to a customer or from a supplier';
  if (!text(now.number) || text(now.number).length > 40) return 'give the invoice number, in up to 40 characters';
  if (!text(now.party) || text(now.party).length > 60) return 'say who it is to or from, in up to 60 characters';
  if (invoices.some(x => x.id !== (was || now).id && x.way === now.way && key(x.number) === key(now.number) && key(x.party) === key(now.party))) return `invoice ${text(now.number)} is on the list already`;
  if (now.way === 'out' && (!none(now.purchase) || !none(now.kind))) return 'only a supplier’s invoice is for an order or a kind of cost';
  if (!none(now.purchase) && !purchases.some(p => p.id === now.purchase)) return 'that order is not on the list';
  if (!none(now.purchase) && !none(now.kind)) return 'the order says what it is for already';
  if (now.way === 'in' && none(now.purchase) && (!none(now.job) || !none(now.kind)) && (none(now.job) || !COST_KINDS.includes(now.kind))) return 'choose the job and what kind of cost it is';
  if (!isDay(now.date) || now.date > today) return 'give the day of the invoice, today or earlier';
  if (!none(now.due) && (!isDay(now.due) || now.due < now.date)) return 'the day it is due is a date on or after the invoice';
  if (!whole(now.net, 1)) return 'the amount without VAT is whole cents, above 0';
  if (!none(now.vat) && !whole(now.vat, 0)) return 'the VAT is whole cents, 0 or more';
  if (!/^[A-Z]{3}$/.test(typeof now.cur === 'string' ? now.cur : '')) return 'give the currency in three letters, like EUR';
  if (now.cur !== 'EUR') {
    if (!(typeof now.rate === 'number' && Number.isFinite(now.rate) && now.rate > 0)) return 'give the exchange rate, above 0';
    if (!isDay(now.rateOn) || now.rateOn > today) return 'give the day of the exchange rate, today or earlier';
  }
  if (!none(now.paid) && (!isDay(now.paid) || now.paid > today)) return 'the day it was paid is today or earlier';
  return text(now.why).length > 200 ? 'say why the difference is right, in up to 200 characters' : '';
}
// A difference that was accepted was that difference: once what the invoice says changes, it is asked again.
export function keepInvoice(was, now, { by, at }) {
  const why = was && !sameAs(was, now) ? '' : text(now.why), old = why && why === was?.why;
  return { ...tidy(now), paid: now.paid || null, why: why || null, whyBy: !why ? null : old ? was.whyBy : by, whyAt: !why ? null : old ? was.whyAt : at };
}
export const euroOf = x => cents(x.net / 100 * (x.cur === 'EUR' ? 1 : x.rate));
// The suppliers' invoices that are one of a job's costs themselves. One for an order is not: what came is stock, and is a cost when it is used.
export const billsFor = (job, invoices) => invoices.filter(x => x.way === 'in' && !x.purchase && x.job === job && COST_KINDS.includes(x.kind));

// One order beside its invoices, in euro without VAT. came: what passed its check, with the delivery once anything has. diff: billed less came; null while
// there is nothing to say: no invoice, no price, or less billed than came on an order that is still open.
export function against(p, invoices) {
  const mine = invoices.filter(x => x.way === 'in' && x.purchase === p.id), priced = p.cost != null && p.cost !== '', got = p.received || 0, over = ['received', 'cancelled'].includes(p.state);
  const came = priced ? cents(got * p.cost + (got > 0 ? p.delivery || 0 : 0)) : null, billed = mine.length ? cents(mine.reduce((n, x) => n + euroOf(x), 0)) : null, gap = came == null || billed == null ? null : cents(billed - came);
  return { list: mine, ordered: priced ? cents(p.qty * p.cost + (p.delivery || 0)) : null, came, billed, diff: gap == null || gap < 0 && !over ? null : gap, accepted: mine.length > 0 && mine.some(x => x.why) ? mine.find(x => x.why) : null };
}
const eur = v => `€${Math.abs(v).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, say = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', timeZone: 'UTC' });
export const diffText = a => a.diff > 0 ? `${eur(a.diff)} more was billed than has come.` : `${eur(a.diff)} less was billed than came.`;
// What needs a person. purchases null: they could not be read, so no difference is named.
export function attention({ invoices, purchases, today }) {
  const put = (id, name, title, fact, next) => ({ id: `money:${id}`, source: 'money', sev: 'warn', name, title, fact, next, href: '#/profit/invoices' }), late = way => invoices.filter(x => x.way === way && !x.paid && x.due && x.due < today).sort((a, b) => a.due < b.due ? -1 : 1);
  return [
    ...(purchases || []).flatMap(p => { const a = against(p, invoices); return a.diff && Math.abs(a.diff) >= 0.02 && !a.accepted ? [put(`differs:${p.id}:${Math.round(a.billed * 100)}`, p.name, 'An invoice differs from what came', `${diffText(a)} ${eur(a.billed)} billed by ${text(p.supplier) || 'the supplier'}.`, 'Ask the supplier, or say why it is right')] : []; }),
    ...late('in').map(x => put(`due:${x.id}`, x.party, 'A supplier’s invoice is past its day', `Invoice ${x.number}, ${eur(euroOf(x))} without VAT, was due on ${say(x.due)}.`, 'Mark it paid once it is')),
    ...late('out').map(x => put(`due:${x.id}`, x.party, 'A customer’s invoice is past its day', `Invoice ${x.number}, ${eur(euroOf(x))} without VAT, was due on ${say(x.due)}.`, 'Ask the customer, or mark it paid')),
  ];
}
export const kindName = k => KINDS[k];
