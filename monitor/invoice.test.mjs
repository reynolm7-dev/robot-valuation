import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceRefusal, keepInvoice, euroOf, against, attention, billsFor } from './invoice.mjs';

const today = '2027-01-02', me = { by: 'Ann', at: 100 }, P = { id: 'p1', name: 'Bar', unit: 'm', supplier: 'Steel Ltd', qty: 10, cost: 5, delivery: 8, state: 'ordered', received: 0 };
const S = { invoices: [], purchases: [P], today };
const inn = { id: 'i1', way: 'in', number: 'S-1', party: 'Steel Ltd', job: null, purchase: 'p1', kind: null, date: '2026-12-20', due: '2027-01-19', net: 5800, vat: 1334, cur: 'EUR', rate: null, rateOn: null, paid: null, why: null };
const out = { ...inn, id: 'o1', way: 'out', number: 'H-1', party: 'Acme', job: 'a', purchase: null, net: 100000, vat: 23000 };
const no = (x, re, s = S, was = null) => assert.match(invoiceRefusal(was, x, s), re);

test('an invoice has a number, a name, dates and an amount', () => {
  assert.equal(invoiceRefusal(null, inn, S), ''); assert.equal(invoiceRefusal(null, out, S), '');
  no({ ...inn, way: 'x' }, /to a customer or from a supplier/); no({ ...inn, number: ' ' }, /number/); no({ ...inn, party: '' }, /who/);
  no({ ...inn, date: '2027-01-03' }, /today or earlier/); no({ ...inn, due: '2026-12-01' }, /due/); no({ ...inn, net: 0 }, /above 0/); no({ ...inn, net: 1.5 }, /whole cents/);
  no({ ...inn, vat: -1 }, /VAT/); no({ ...inn, paid: '2027-02-01' }, /paid/);
  assert.equal(invoiceRefusal(null, { ...inn, vat: null }, S), '', 'VAT that was not typed is not known');
});
test('another currency needs a rate and its day', () => {
  no({ ...inn, cur: 'USD' }, /exchange rate/); no({ ...inn, cur: 'USD', rate: 0.9 }, /day of the exchange rate/); no({ ...inn, cur: 'us' }, /three letters/);
  assert.equal(euroOf({ ...inn, cur: 'USD', rate: 0.9, rateOn: today }), 52.2);
});
test('the same invoice is kept once', () => {
  no({ ...inn, id: 'i2', number: 's-1', party: ' steel ltd' }, /on the list already/, { ...S, invoices: [inn] });
  assert.equal(invoiceRefusal(null, { ...inn, id: 'i2', party: 'Other' }, { ...S, invoices: [inn] }), '');
});
test('what it is for: an order from a supplier, or a kind of cost for a job', () => {
  no({ ...inn, purchase: 'zz' }, /not on the list/); no({ ...out, purchase: 'p1' }, /only a supplier/); no({ ...inn, purchase: null, job: 'a' }, /what kind of cost/);
  no({ ...inn, kind: 'outside' }, /the order says/); no({ ...inn, purchase: null, job: 'a', kind: 'material' }, /what kind of cost/);
});
test('a paid one is not changed or removed until that is taken back', () => {
  const was = { ...inn, paid: '2027-01-01' };
  no({ ...was, net: 1 }, /marked paid/, S, was); no(null, /marked paid/, S, was);
  assert.equal(invoiceRefusal(was, { ...was, paid: null }, S), ''); assert.equal(invoiceRefusal(inn, null, S), '');
});
test('a supplier is compared with what came, not with what was ordered alone', () => {
  const a = (p, ...i) => against({ ...P, ...p }, i);
  assert.deepEqual([a({}).ordered, a({}).came, a({}).billed, a({}).diff], [58, 0, null, null]);
  assert.equal(a({}, inn).diff, 58, 'billed before anything came');
  assert.equal(a({ received: 10, state: 'received' }, inn).diff, 0);
  assert.equal(a({ received: 4 }, inn).diff, 30);
  assert.equal(a({ received: 10, state: 'received' }, { ...inn, net: 5000 }).diff, -8);
  assert.equal(a({ received: 10 , state: 'ordered' }, { ...inn, net: 5000 }).diff, null, 'less than came, and more may be billed');
  assert.equal(a({ cost: null, received: 10 }, inn).diff, null, 'no price to compare with');
});
test('the inbox: a difference nobody accepted, and what is past its day', () => {
  const ids = (i, p = [P]) => attention({ invoices: i, purchases: p, today }).map(x => x.id);
  assert.deepEqual(ids([inn]), ['money:differs:p1:5800']);
  assert.deepEqual(ids([{ ...inn, why: 'Paid ahead' }]), []);
  const came = [{ ...P, received: 10, state: 'received' }];
  assert.deepEqual(ids([inn], came), []);
  assert.deepEqual(ids([{ ...inn, due: '2027-01-01' }, { ...out, due: '2027-01-01' }, { ...out, id: 'o2', due: '2027-01-02' }], came), ['money:due:i1', 'money:due:o1']);
  assert.deepEqual(ids([{ ...inn, due: '2027-01-01', paid: '2027-01-01' }], came), []);
  assert.deepEqual(ids([inn], null), [], 'orders that could not be read say nothing');
});
test('who accepted a difference is kept, and a new amount asks again', () => {
  const k = keepInvoice(inn, { ...inn, why: ' Paid ahead ' }, me); assert.deepEqual([k.why, k.whyBy, k.whyAt, k.number], ['Paid ahead', 'Ann', 100, 'S-1']);
  assert.equal(keepInvoice({ ...inn, ...k }, { ...inn, ...k, net: 9 }, me).why, null);
});
test('only a supplier\'s invoice for a kind of cost is one of a job\'s costs', () => {
  const t = { ...inn, id: 't', purchase: null, job: 'a', kind: 'outside', net: 4000 };
  assert.deepEqual(billsFor('a', [inn, out, { ...inn, id: 'q', job: 'a' }, t]).map(x => x.id), ['t']);
});
