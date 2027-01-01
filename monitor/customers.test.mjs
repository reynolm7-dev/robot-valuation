import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve, unlinked, onTime, standing, customerRefusal, contactRefusal, changes, sentRecord, allSent, demoCustomers, FEW } from './customers.mjs';

const cust = (id, name, more = {}) => ({ id, name, names: [name], terms: '', joined: [], rev: 1, by: 'Ann', at: 1, ...more });
const DAY = 86400, now = Date.parse('2026-12-31T12:00:00Z') / 1000, dayOf = t => new Date(t * 1000).toISOString().slice(0, 10);
const sent = (id, customer, due, at) => ({ id, name: `Order ${id}`, customer, qty: 10, due, sentAt: Date.parse(`${at}T10:00:00Z`) / 1000 });

test('two spellings are offered as one customer, and stay two until a person says so', () => {
  const got = unlinked([{ name: 'Murphy Ltd', from: 'order' }, { name: 'murphy  ltd.', from: 'order' }, { name: 'murphy  ltd.', from: 'quote' }, { name: 'Byrne', from: 'order' }, { name: ' ', from: 'order' }], []);
  assert.deepEqual(got, [{ names: ['Murphy Ltd', 'murphy  ltd.'], orders: 2, quotes: 1, like: null }, { names: ['Byrne'], orders: 1, quotes: 0, like: null }]);
  // Nothing is decided by the guess: only the names a customer was given are its own.
  const { byName } = resolve([cust('c1', 'Murphy Ltd')]);
  assert.equal(byName.get('Murphy Ltd').id, 'c1'); assert.equal(byName.get('murphy  ltd.'), undefined);
  assert.deepEqual(unlinked([{ name: 'murphy ltd', from: 'order' }], [cust('c1', 'Murphy Ltd')]), [{ names: ['murphy ltd'], orders: 1, quotes: 0, like: 'c1' }]);
});
test('joined customers are one, with every name and both histories, and come apart again', () => {
  const a = cust('a', 'Murphy Ltd', { joined: ['b'] }), b = cust('b', 'Murphys', { joined: ['c'] }), c = cust('c', 'M. Ltd');
  const r = resolve([c, b, a]);
  assert.deepEqual(r.list.map(x => [x.id, x.ids, x.allNames]), [['a', ['a', 'b', 'c'], ['Murphy Ltd', 'Murphys', 'M. Ltd']]]);
  assert.equal(r.byId.get('c').id, 'a', 'an old address opens the one it was joined to');
  assert.equal(r.byName.get('M. Ltd').id, 'a');
  assert.deepEqual(resolve([{ ...a, joined: [] }, b, c]).list.map(x => x.id).sort(), ['a', 'b']);
});
test('sent on time: the last 12 months, by the factory\'s day, and no share under five', () => {
  const four = [sent('1', 'x', '2026-12-10', '2026-12-10'), sent('2', 'x', '2026-12-10', '2026-12-11'), sent('3', 'x', '2026-11-10', '2026-11-09'), sent('4', 'x', '2026-10-10', '2026-10-10')];
  const few = onTime(four, { now, dayOf });
  assert.equal(few.share, null); assert.equal(few.judged.length, 4); assert.equal(FEW, 5);
  const all = onTime([...four, sent('5', 'x', '2026-09-10', '2026-09-01'), sent('6', 'x', null, '2026-09-01'), sent('7', 'x', '2025-12-01', '2025-12-02')], { now, dayOf });
  assert.equal(all.share, 0.8); assert.equal(all.good, 4); assert.equal(all.undated, 1);
  assert.deepEqual(all.judged.map(x => [x.id, x.late]), [['2', true], ['1', false], ['3', false], ['4', false], ['5', false]]);
});
test('an order sent is counted once, from the list or from what was kept of it', () => {
  const job = { id: 'j1', name: 'Caps', customer: 'Byrne', qty: 5, due: '2026-12-10', sent: { at: 7, by: 'Ann' } };
  assert.deepEqual(sentRecord(job), { id: 'j1', name: 'Caps', customer: 'Byrne', qty: 5, due: '2026-12-10', sentAt: 7, sentBy: 'Ann' });
  assert.deepEqual(allSent([job, { id: 'j2', sent: null }], [{ id: 'j1', sentAt: 1 }, { id: 'j2', sentAt: 3 }, { id: 'j0', sentAt: 2 }]).map(x => [x.id, x.sentAt]), [['j1', 7], ['j0', 2]], 'one taken back is not sent');
});
test('where a customer stands: open orders are those not sent, late by the one plan', () => {
  const rows = [{ job: { id: '1', customer: 'Byrne', due: '2027-01-09' }, p: { status: 'behind' } }, { job: { id: '2', customer: 'Byrne', due: '2027-01-03' }, p: { status: 'ok' } },
    { job: { id: '3', customer: 'Byrne', due: '2026-12-01', sent: { at: 1 } }, p: { status: 'done' } }, { job: { id: '4', customer: 'Murphy', due: '' }, p: { status: 'ok' } }];
  const quotes = [{ id: 'q', state: 'sent', versions: [{ body: { customer: 'Byrne' } }] }, { id: 'r', state: 'lost', versions: [{ body: { customer: 'Byrne' } }] }];
  const [one] = resolve([cust('c', 'Byrne')]).list, s = standing(one, { rows, quotes, sent: [], now, dayOf });
  assert.deepEqual([s.orders.length, s.late.length, s.next, s.open.length], [2, 1, '2027-01-03', 1]);
  assert.equal(standing(one, { rows, quotes: null, sent: [], now, dayOf }).open, null, 'quotes that can\'t be read are not none');
});
test('what is refused, in the words the database uses', () => {
  const all = [cust('a', 'Murphy Ltd'), cust('b', 'Byrne', { joined: ['d'] }), cust('d', 'Byrnes')], no = (id, body, old) => customerRefusal(all, id, body, old);
  const body = (name, more) => ({ name, names: [name], terms: '', joined: [], ...more });
  assert.equal(no('n', body('New')), '');
  assert.equal(no('n', body(' ')), 'give the customer a name, in up to 60 characters');
  assert.equal(no('n', body('New', { names: ['Other'] })), 'a customer\'s own name has to be among its names');
  assert.equal(no('n', body('New', { names: ['New', 'Murphy Ltd'] })), 'Murphy Ltd is already a name of Murphy Ltd');
  assert.equal(no('n', body('New', { terms: 'x'.repeat(201) })), 'terms can be up to 200 characters');
  assert.equal(no('a', body('Murphy Ltd', { joined: ['a'] })), 'a customer can not be joined to itself');
  assert.equal(no('a', body('Murphy Ltd', { joined: ['zz'] })), 'the customer to join was not found');
  assert.equal(no('a', body('Murphy Ltd', { joined: ['d'] })), 'Byrnes is already joined to Byrne');
  assert.equal(no('d', body('Byrnes', { joined: ['a'] })), 'Byrnes is joined to Byrne: change it there');
  assert.equal(no('b', null), 'take apart the customers joined to it first');
  assert.equal(no('d', null), 'Byrnes is joined to Byrne: change it there');
  assert.equal(no('a', null), '');
  assert.equal(customerRefusal(all, 'a', null, [{ customer: 'a' }]), 'remove its contacts first');
  assert.equal(contactRefusal(all, { customer: 'a', name: 'Pat', role: '', email: '', phone: '' }), '');
  assert.equal(contactRefusal(all, { customer: 'zz', name: 'Pat' }), 'that customer was not found');
  assert.equal(contactRefusal(all, { customer: 'a', name: '' }), 'give a name, in up to 80 characters');
  assert.equal(contactRefusal(all, { customer: 'a', name: 'Pat', email: 'pat' }), 'that is not an email address');
});
test('a customer\'s history says what changed', () => {
  const v = [{ rev: 1, at: 1, by: 'Ann', body: cust('a', 'Murphy') }, { rev: 2, at: 2, by: 'Bo', body: cust('a', 'Murphy Ltd', { names: ['Murphy', 'Murphy Ltd'], terms: '30 days' }) }, { rev: 3, at: 3, by: 'Ann', body: cust('a', 'Murphy Ltd', { names: ['Murphy', 'Murphy Ltd'], terms: '30 days', joined: ['b'] }) }, { rev: 4, at: 4, by: 'Ann', body: null }];
  assert.deepEqual(changes(v, { b: 'Byrne' }).map(x => x.what), ['Removed', 'Joined Byrne to it', 'Renamed from Murphy to Murphy Ltd. Added the name Murphy Ltd. Set the terms: 30 days', 'Added']);
});
test('the demo: one customer with enough sent orders for a share, one with too few, and a name not yet a customer', () => {
  const d = demoCustomers({ now }), { list } = resolve(d.customer), t = c => onTime(d.sent.filter(s => c.allNames.includes(s.customer)), { now, dayOf });
  assert.ok(list.some(c => t(c).share != null && t(c).share < 1)); assert.ok(list.some(c => t(c).share == null && t(c).judged.length));
  assert.deepEqual(d.customer.map(c => customerRefusal(d.customer, c.id, c)), d.customer.map(() => '')); assert.ok(d.contact.every(x => !contactRefusal(d.customer, x)));
});

test('the demo says the same at every hour of the day: an order sent late in the evening is not a day late', async () => {
  const { demoCustomers: make, onTime: judge } = await import('./customers.mjs'), dayOf = t => new Date(t * 1000).toLocaleDateString('en-CA', { timeZone: 'Europe/Dublin' });
  for (const month of [0, 6]) for (const h of [0, 12, 22, 23]) { const now = Date.UTC(2027, month, 1, h, 30) / 1000, s = make({ now });
    assert.equal(judge(s.sent.filter(x => /pumps/i.test(x.customer)), { now, dayOf }).judged.filter(x => x.late).length, 1, `month ${month + 1}, ${h}:30`); }
});
