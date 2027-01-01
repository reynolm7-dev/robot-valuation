import test from 'node:test';
import assert from 'node:assert/strict';
import { standing, supplierRefusal, keepSupplier, purchaseRefusal, keepPurchase, offerRefusal, compare, choose, buyingNeeds } from './buying.mjs';

const today = '2027-01-10', me = { by: 'Mo', at: 1e6 };
const metals = { id: 's1', name: 'Example Metals', state: 'approved', why: 'Ten good years', evidence: 'ISO 9001 certificate seen', until: '2027-12-31' };
const S = { suppliers: [metals, { id: 's2', name: 'New Co' }, { ...metals, id: 's3', name: 'Old Co', until: '2027-01-09' }, { id: 's4', name: 'Bad Co', state: 'stopped', why: 'Late and wrong.' }, { ...metals, id: 's5', name: 'Maybe Co', state: 'conditions', conditions: 'Small orders only' }], today };
const po = (more = {}) => ({ item: 'bar', name: 'Bar', unit: 'kg', qty: 100, cost: 2, supplier: 'Example Metals', state: 'draft', ...more });

test('a supplier is approved with a reason, what it rests on and an end, and no other way', () => {
  const ok = s => standing(S.suppliers, s, today);
  assert.deepEqual(['example metals ', 'New Co', 'Old Co', 'Bad Co', 'Maybe Co', 'Nobody', ''].map(n => [ok(n).ok, ok(n).state]), [[true, 'approved'], [false, 'none'], [false, 'expired'], [false, 'stopped'], [true, 'conditions'], [false, 'none'], [false, 'unnamed']]);
  assert.match(ok('Old Co').no, /ran out on 2027-01-09/); assert.match(ok('Bad Co').no, /stopped: Late and wrong$/);
  assert.equal(standing(S.suppliers, 'Example Metals', '2027-12-31').ok, true, 'its last day still counts');
  const no = (now, was = null) => supplierRefusal(was, now, S);
  assert.equal(no({ name: 'Fresh Co' }), ''); assert.match(no({ name: ' new co' }), /New Co is on the list already/); assert.match(no({ name: '  ' }), /name/);
  const { id, name, ...yes } = metals, fresh = { name: 'Fresh Co', ...yes };
  assert.equal(no(fresh), ''); for (const [k, re] of [['why', /say why/], ['evidence', /rests on/], ['until', /day the approval ends/]]) assert.match(no({ ...fresh, [k]: '' }), re);
  assert.match(no({ ...fresh, until: today.replace('10', '09') }), /today or later/); assert.match(no({ ...fresh, until: '2027-02-30' }), /day the approval ends/); assert.match(no({ ...fresh, state: 'conditions' }), /conditions are/); assert.match(no({ ...fresh, state: 'great' }), /approved, approved with conditions or stopped/);
  assert.equal(no({ name: 'Fresh Co', state: 'stopped', why: 'Burrs' }), '');
  assert.match(no({ ...metals, name: 'Other' }, metals), /name can not be changed/); assert.match(no(null, metals), /stop it instead/);
  assert.equal(no({ ...S.suppliers[2], note: 'Phone first' }, S.suppliers[2]), '', 'a note is saved though the approval ran out');
  const k = keepSupplier(null, { ...fresh, saidBy: 'The owner', extra: 1 }, me); assert.deepEqual([k.saidBy, k.saidAt, 'extra' in k], ['Mo', 1e6, false]);
  const noted = keepSupplier({ ...k, id: 'x' }, { ...k, note: 'Phone' }, { by: 'Lou', at: 2e6 }); assert.deepEqual([noted.saidBy, noted.note], ['Mo', 'Phone'], 'a note changes nobody\'s approval');
});

test('a request needs a yes, an approved supplier and a new yes for any change', () => {
  const no = (was, now) => purchaseRefusal(was, now, S);
  assert.equal(no(null, po()), ''); assert.match(no(null, po({ state: 'approved' })), /waits for a yes first/); assert.match(no(null, po({ qty: 0 })), /above 0/); assert.match(no(null, po({ expected: 'soon' })), /not a date/);
  assert.equal(no(po(), po({ state: 'approved' })), ''); assert.match(no(po(), po({ state: 'ordered' })), /nobody has said yes/);
  for (const [s, re] of [['New Co', /New Co is not an approved supplier/], ['Old Co', /ran out/], ['Bad Co', /stopped/], ['', /name the supplier/]]) assert.match(no(po({ supplier: s }), po({ supplier: s, state: 'approved' })), re);
  assert.equal(no(po({ supplier: 'New Co' }), po({ supplier: 'New Co', state: 'rejected' })), '', 'a no needs no supplier');
  const yes = po({ state: 'approved' });
  // The fault this closes: another supplier after the yes.
  assert.match(no(yes, { ...yes, state: 'ordered', supplier: 'Maybe Co' }), /say why the order is changed/); assert.match(no(yes, { ...yes, supplier: 'Maybe Co' }), /say why/);
  assert.equal(no(yes, { ...yes, supplier: 'Maybe Co', changed: 'Metals has none' }), ''); assert.match(no(yes, { ...yes, state: 'ordered', qty: 5, changed: 'x' }), /change it first/);
  assert.match(no(yes, { ...yes, state: 'draft' }), /can not go back/); assert.match(no(yes, { ...yes, item: 'rod' }), /another item/);
  const gone = { ...S, suppliers: [{ ...metals, state: 'stopped' }] }; assert.match(purchaseRefusal(yes, { ...yes, state: 'ordered' }, gone), /stopped/, 'stopped between the yes and the order');
  const out = { ...yes, state: 'ordered', received: 30, waiting: 10 };
  assert.equal(purchaseRefusal(out, { ...out, expected: '2027-02-01' }, gone), '', 'a new date is no new order'); assert.match(no(out, { ...out, qty: 39, changed: 'Less' }), /40 kg has come already/); assert.match(no(out, { ...out, supplier: 'Maybe Co', changed: 'x' }), /close this order/);
  assert.match(no(out, { ...out, received: 60 }), /Goods in/); assert.match(no(out, { ...out, state: 'received' }), /Goods in/); assert.equal(no(out, { ...out, state: 'cancelled' }), ''); assert.match(no({ ...out, state: 'cancelled' }, out), /finished/); assert.match(no(out, null), /close it/); assert.equal(no(po(), null), '');
});

test('each version of an order is kept, and who said yes is not taken from the page', () => {
  const a = keepPurchase(null, po({ askedBy: 'The owner', approvedBy: 'The owner' }), me); assert.deepEqual([a.askedBy, a.version, 'approvedBy' in a], ['Mo', 1, false]);
  const b = keepPurchase(a, { ...a, state: 'approved', approvedBy: 'X' }, { by: 'Kay', at: 2e6 }); assert.deepEqual([b.approvedBy, b.approvedAt], ['Kay', 2e6]);
  const c = keepPurchase(b, { ...b, qty: 120, changed: ' Another order came ' }, { by: 'Lou', at: 3e6 });
  assert.deepEqual([c.version, c.approvedBy, 'changed' in c], [2, 'Lou', false]); assert.deepEqual(c.versions, [{ n: 1, qty: 100, cost: 2, delivery: null, supplier: 'Example Metals', by: 'Kay', at: 2e6, why: 'Another order came' }]);
  assert.deepEqual(keepPurchase(c, { ...c, state: 'ordered', version: 9, versions: [] }, me).versions, c.versions);
  assert.equal(keepPurchase(c, { ...c, qty: 1, state: 'cancelled' }, me).qty, 120, 'closing changes nothing else');
  // The quote it was chosen from: kept for who can't see it, dropped when the terms are no longer the quote's.
  const q = { ...a, offer: { id: 'o' }, chose: { why: '' } }, { offer: _, chose: __, ...blind } = q;
  assert.deepEqual(keepPurchase(q, { ...blind, state: 'approved' }, me).offer, { id: 'o' }); assert.equal(keepPurchase(q, { ...q, qty: 7 }, me).chose, undefined); assert.deepEqual(keepPurchase(q, { ...q, qty: 7, offer: { id: 'p' } }, me).offer, { id: 'p' });
});

const offer = (id, supplier, more = {}) => ({ id, item: 'bar', supplier, each: 2, breaks: [], min: null, delivery: 0, cur: 'EUR', rate: null, rateOn: null, days: 7, until: '2027-02-01', got: '2027-01-08', ...more });
test('a quote that makes no sense is refused', () => {
  assert.equal(offerRefusal(offer('a', 'X'), today), '');
  for (const [more, re] of [[{ supplier: '' }, /supplier/], [{ each: 0 }, /price for one/], [{ each: '2' }, /price for one/], [{ breaks: [{ from: 0, each: 1 }] }, /price break/], [{ min: -1 }, /smallest/], [{ delivery: -1 }, /delivery cost/], [{ cur: 'pounds' }, /currency/], [{ cur: 'GBP', rate: 1.2 }, /day of the exchange rate/], [{ days: 1.5 }, /days/], [{ until: 'soon' }, /valid/], [{ got: '2027-01-11' }, /today or earlier/]]) assert.match(offerRefusal(offer('a', 'X', more), today), re);
  assert.equal(offerRefusal(offer('a', 'X', { cur: 'GBP' }), today), '', 'a rate can come later');
});
test('quotes side by side: the whole cost for the amount needed, and nothing unknown taken as nought', () => {
  const rows = compare([offer('dear', 'Example Metals', { each: 3, breaks: [{ from: 100, each: 2.5 }, { from: 500, each: 1 }], delivery: 20 }), offer('small', 'Maybe Co', { each: 2, min: 150, days: 30 }), offer('gbp', 'Example Metals', { each: 1, cur: 'GBP' }), offer('rated', 'Example Metals', { each: 2, cur: 'GBP', rate: 1.2, rateOn: today, delivery: 10 }),
    offer('old', 'Example Metals', { each: 0.1, until: '2027-01-09' }), offer('new', 'New Co', { each: 0.1 }), offer('open', 'Example Metals', { each: 0.2, delivery: null, days: null, until: null })], { qty: 100, needBy: '2027-01-20', ...S });
  const r = Object.fromEntries(rows.map(x => [x.offer.id, x]));
  assert.deepEqual([r.dear.buy, r.dear.each, r.dear.total, r.dear.inTime], [100, 2.5, 270, true]); assert.deepEqual([r.small.buy, r.small.total, r.small.inTime, r.small.arrives], [150, 300, false, '2027-02-09']); assert.equal(r.rated.total, 252);
  assert.deepEqual([r.gbp.total, r.gbp.usable, r.old.usable, r.new.usable], [null, false, false, false]); assert.match(r.gbp.why.join(), /exchange rate/); assert.match(r.old.why.join(), /ran out/); assert.match(r.new.why.join(), /not an approved/);
  assert.deepEqual([r.open.usable, r.open.total, r.open.inTime, r.open.cheapest], [true, null, null, false], 'with no delivery cost it is never the cheapest');
  assert.deepEqual(rows.filter(x => x.cheapest).map(x => x.offer.id), ['rated']); assert.deepEqual(rows.slice(0, 2).map(x => x.offer.id), ['rated', 'dear']);
  assert.deepEqual(choose(r.rated, rows, ''), { supplier: 'Example Metals', qty: 100, cost: 2.4, costBasis: 'quote', delivery: 12, offer: { id: 'rated', ref: '', each: 2, cur: 'GBP', rate: 1.2, rateOn: today, until: '2027-02-01', days: 7, total: 252 }, chose: { why: '', of: 7, cheapest: 252 } });
  assert.throws(() => choose(r.dear, rows, ' '), /Say why/); assert.equal(choose(r.dear, rows, 'Closer').chose.why, 'Closer'); assert.throws(() => choose(r.old, rows, 'x'), /ran out/); assert.equal(choose(r.open, rows, 'Quick').delivery, null);
});
test('what a person has to do about buying', () => {
  const rc = (id, more) => ({ id, purchase: 'p', item: 'bar', name: 'Bar', unit: 'kg', supplier: 'Example Metals', came: 10, on: today, state: 'waiting', ...more });
  const out = buyingNeeds({ receipts: [rc('1'), rc('2', { state: 'aside', bad: 3, why: 'Bent' }), rc('3', { state: 'done' })], purchases: [], items: [{ supplier: 'Old Co' }, { supplier: 'Soon Co' }, { supplier: 'New Co' }], suppliers: [...S.suppliers, { ...metals, name: 'Soon Co', until: '2027-02-08' }, { ...metals, name: 'Unused Co', until: today }], today });
  assert.deepEqual(out.map(x => x.id), ['stock:goods:1', 'stock:aside:2', 'stock:supplier:old co', 'stock:supplier:soon co']); assert.match(out[1].fact, /3 kg.*Bent/); assert.ok(out.every(x => x.source === 'stock' && x.next && x.href));
});
