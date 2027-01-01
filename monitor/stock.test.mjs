import test from 'node:test';
import assert from 'node:assert/strict';
import { levels, readStockCsv, planImport, materialCheck, usedByOrder, suppliers, suggestions, orderText, spareNeeds, attention, stockValue, coverText } from './stock.mjs';

const DAY = 86400, T = Date.parse('2027-01-11T06:00:00Z') / 1000;
const bar = { id: 'bar', name: 'Steel bar', unit: 'm', use: 'material', min: 20, place: 'Rack A', supplier: 'Example Metals', cost: 4, costBasis: 'paid', leadDays: 5 };
const move = (why, qty, at, more = {}) => ({ item: 'bar', why, qty, at, order: null, ...more });

test('the amount in stock is the last count and the moves since it', () => {
  const l = levels([bar], [move('count', 100, T - 5 * DAY), move('used', 30, T - 4 * DAY), move('count', 60, T - 3 * DAY), move('received', 50, T - 2 * DAY), move('used', 12.5, T - DAY), move('waste', 2, T - DAY)]).get('bar');
  assert.deepEqual([l.onHand, l.counted.qty, l.counted.at, l.received, l.used, l.waste, l.low, l.moves.length], [95.5, 60, T - 3 * DAY, 50, 12.5, 2, false, 6]);
  assert.equal(levels([bar], [move('count', 19, T)]).get('bar').low, true);
});
test('an item nobody counted has no amount, whatever came in', () => {
  const l = levels([bar], [move('received', 50, T)]).get('bar');
  assert.deepEqual([l.onHand, l.counted, l.low], [null, null, false]);
});
test('two moves in one second keep the order they were saved in', () => {
  assert.equal(levels([bar], [move('used', 5, T, { seq: 2 }), move('count', 40, T, { seq: 1 })]).get('bar').onHand, 35);
});

test('a comma file: loose headers, quotes, and each bad row named with why', () => {
  const r = readStockCsv('Description,UOM,Qty on hand,Reorder level,Bin,Vendor,Unit price,Lead time (days),Type\nSteel bar,m,120.5,20,Rack A,Example Metals,"1,250.00",5,Raw material\n,pc,3,,,,,,\nGripper pads,pc,lots,,,,,,spare\n=HYPERLINK(1),pc,4,,,,,,\n');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows[0], { row: 2, name: 'Steel bar', unit: 'm', qty: 120.5, min: 20, place: 'Rack A', supplier: 'Example Metals', cost: 1250, leadDays: 5, use: 'material', errors: [] });
  assert.deepEqual(r.rows[1].errors, ['It has no name']);
  assert.match(r.rows[2].errors[0], /Quantity "lots" is not a number/);
  assert.equal(r.rows[2].use, 'spare');
  assert.equal(r.rows[3].name, '=HYPERLINK(1)');
});
test('a semicolon file with decimal commas and lead time in weeks', () => {
  const r = readStockCsv('name;unit;quantity;price;lead time (weeks)\r\nSheet;pc;1.200;3,50;2\r\nWire;kg;12,5;€ 7;\r\nGas;pc;-1;;\r\n');
  assert.deepEqual(r.rows.slice(0, 2).map(x => [x.name, x.qty, x.cost, x.leadDays]), [['Sheet', 1200, 3.5, 14], ['Wire', 12.5, 7, undefined]]);
  assert.match(r.rows[2].errors[0], /below 0/);
});
test('a file with no name column, too large, or repeating a name says so', () => {
  assert.match(readStockCsv('a,b\n1,2').errors[0], /needs a column for the name/);
  assert.match(readStockCsv('name\n' + 'x'.repeat(1.1e6)).errors[0], /larger than 1 MB/);
  assert.match(readStockCsv('name,qty\nBar,1\nbar,2').rows[1].errors[0], /also on row 2/);
});
test('reading in changes only what the file gives, and a quantity becomes a count', () => {
  const rows = readStockCsv('name,qty,min\nsteel bar,70,\nNew thing,,5\n').rows;
  const p = planImport(rows, [bar]);
  assert.deepEqual([p.added, p.updated, p.counts], [1, 1, 1]);
  assert.deepEqual(p.items[0], { item: bar, qty: 70 });
  assert.deepEqual(p.items[1].item, { name: 'New thing', unit: 'pc', use: 'material', min: 5, place: '', supplier: '', cost: null, costBasis: null, leadDays: null });
  assert.equal(p.items[1].qty, null);
});

const parts = [{ id: 'p1', name: 'Bearing caps', material: [{ item: 'bar', qty: 0.1 }] }];
const orders = [{ id: 'j1', name: 'Bearing caps', left: 600 }, { id: 'j2', name: 'Unknown thing', left: 5 }, { id: 'j3', name: 'Caps again', part: 'p1', left: 300 }, { id: 'j0', name: 'Bearing caps', left: 0 }];
const hours = [{ at: T, id: 'j1', parts: 300 }, { at: T + DAY, id: 'j1', parts: 300 }, { at: T + 2 * DAY, id: 'j3', parts: 300 }];
const counted = q => [move('count', q, T - DAY)];

test('the material check says when an item runs short, by the hours in the plan', () => {
  const m = materialCheck({ orders, parts, items: [bar], moves: counted(50), hours });
  const r = m.rows[0];
  assert.deepEqual([r.item.id, r.onHand, r.need, r.short, r.shortAt, r.shortOrder, r.state], ['bar', 50, 90, 40, T + DAY, 'j1', 'short']);
  assert.deepEqual(r.orders.map(o => [o.id, o.qty]), [['j1', 60], ['j3', 30]]);
  assert.deepEqual(m.unchecked.map(o => o.id), ['j2']);
});
test('a delivery that lands in time covers the shortage; one that lands late does not', () => {
  const po = expected => [{ id: 'po', item: 'bar', qty: 40, state: 'ordered', expected }];
  const day = t => new Date(t * 1000).toISOString().slice(0, 10);
  const a = materialCheck({ orders, parts, items: [bar], moves: counted(50), hours, purchases: po(day(T)) }).rows[0];
  assert.deepEqual([a.state, a.short, a.shortAt, a.onOrder], ['covered', 0, null, 40]);
  const b = materialCheck({ orders, parts, items: [bar], moves: counted(50), hours, purchases: po(day(T + 9 * DAY)) }).rows[0];
  assert.deepEqual([b.state, b.short, b.shortAt], ['late', 0, T + DAY]);
});
test('parts the plan cannot place are still needed, with no date; an uncounted item cannot be checked', () => {
  const r = materialCheck({ orders: [orders[0]], parts, items: [bar], moves: counted(10), hours: [] }).rows[0];
  assert.deepEqual([r.short, r.shortAt, r.state], [50, null, 'short']);
  assert.equal(materialCheck({ orders, parts, items: [bar], moves: [], hours }).rows[0].state, 'uncounted');
  assert.deepEqual(materialCheck({ orders, parts: [{ id: 'p1', name: 'Bearing caps', material: [{ item: 'gone', qty: 1 }] }], items: [bar], moves: [], hours }).missing, ['Bearing caps']);
});

test('material used and wasted by order, against what the parts made should take', () => {
  const u = usedByOrder({ moves: [move('used', 30, T, { order: 'j1' }), move('used', 5, T, { order: 'j1' }), move('waste', 3, T, { order: 'j1' }), move('waste', 2, T), move('count', 9, T)], items: [bar], parts, orders: [{ id: 'j1', name: 'Bearing caps', made: 300 }] });
  assert.deepEqual(u.rows[0], { order: 'j1', name: 'Bearing caps', item: bar, used: 35, waste: 3, expected: 30, wasteEur: 12 });
  assert.deepEqual([u.rows[1].order, u.rows[1].waste, u.rows[1].expected], [null, 2, null]);
  assert.equal(u.wasteEur, 20);
});

test('a supplier with its items and how often it delivered on time', () => {
  const s = suppliers({ suppliers: [{ id: 's1', name: 'Example Metals', note: 'Order by email' }, { id: 's2', name: 'Idle Co' }], items: [bar], purchases: [
    { supplier: 'Example Metals', state: 'received', expected: '2027-01-10', receivedOn: '2027-01-10' }, { supplier: 'example metals', state: 'received', expected: '2027-01-10', receivedOn: '2027-01-12' },
    { supplier: 'Example Metals', state: 'received', receivedOn: '2027-01-12' }, { supplier: 'Example Metals', state: 'ordered', expected: '2027-01-20' }] });
  assert.deepEqual(s.map(x => [x.name, x.items.length, x.delivered, x.judged, x.onTime, x.worstLate]), [['Example Metals', 1, 3, 2, 1, 2], ['Idle Co', 0, 0, 0, 0, 0]]);
});

test('drafts what to ask for: the orders and the minimum, less what is here and on its way', () => {
  const m = materialCheck({ orders, parts, items: [bar], moves: counted(50), hours });
  const s = suggestions({ items: [bar], moves: counted(50), check: m });
  assert.deepEqual(s.map(x => [x.item.id, x.qty]), [['bar', 60]]);
  assert.equal(suggestions({ items: [bar], moves: counted(50), check: m, purchases: [{ item: 'bar', qty: 60, state: 'draft' }] }).length, 0);
  assert.equal(suggestions({ items: [bar], moves: [], check: m }).length, 0);
});
test('the text of an order to copy, and the value of stock with what has no price', () => {
  assert.equal(orderText({ name: 'Steel bar', qty: 40, unit: 'm', supplier: 'Example Metals', cost: 4, costBasis: 'paid' }, 'Demo works'),
    'Order for Example Metals from Demo works\n\n40 m of Steel bar\nPrice we expect: €4.00 each (the last price paid)\n\nPlease confirm the price and the delivery date.');
  assert.deepEqual(stockValue([bar, { ...bar, id: 'x', cost: null }], [move('count', 10, T), move('count', 2, T, { item: 'x' })]), { eur: 40, priced: 1, unpriced: 1, uncounted: 0 });
});

const trend = { joints: [{ name: 'Shoulder', weeksLeft: 4, status: 'wearing' }, { name: 'Elbow', weeksLeft: null }] };
const spare = { id: 'sh', name: 'Shoulder unit', use: 'spare', unit: 'pc', leadDays: 28, cost: 3400 };
test('a robot part is ordered in time from the item’s lead time, never an invented one', () => {
  const site = [{ joint: 'Shoulder', part: 'Shoulder unit', leadTimeWeeks: 9 }], robots = [{ serial: 'a', name: 'Cell 2', trend }];
  const at = (items, more = {}) => spareNeeds({ robots, settings: site, items, moves: [], ...more })[0];
  assert.deepEqual([at([]).state, at([]).part, at([]).leadDays], ['unlisted', 'Shoulder unit', 63]);
  const none = spareNeeds({ robots, settings: [{ joint: 'Shoulder', part: 'Shoulder unit' }], items: [{ ...spare, leadDays: null }], moves: [{ item: 'sh', why: 'count', qty: 0, at: T }] })[0];
  assert.deepEqual([none.state, none.orderInWeeks], ['nolead', null]);
  const counted0 = [{ item: 'sh', why: 'count', qty: 0, at: T }], x = at([spare], { moves: counted0 });
  assert.deepEqual([x.state, x.orderInWeeks, x.weeksLeft, x.joints[0].robot], ['order', 0, 4, 'Cell 2']);
  assert.equal(at([{ ...spare, leadDays: 7 }], { moves: counted0 }).orderInWeeks, 2);
  assert.equal(at([spare], { moves: [{ item: 'sh', why: 'count', qty: 1, at: T }] }).state, 'have');
  assert.equal(at([spare], { purchases: [{ item: 'sh', qty: 1, state: 'ordered', expected: '2027-01-20' }] }).state, 'coming');
});

test('attention: short, low, a robot part to order, a request waiting and a late delivery', () => {
  const low = { ...bar, id: 'oil', name: 'Coolant', min: 10 };
  const check = materialCheck({ orders, parts, items: [bar, low], moves: [...counted(50), move('count', 3, T, { item: 'oil' })], hours });
  const none = [{ item: 'sh', why: 'count', qty: 0, at: T }];
  const list = attention({ items: [bar, low, spare], moves: [...counted(50), move('count', 3, T, { item: 'oil' })], check, now: T,
    spares: spareNeeds({ robots: [{ serial: 'a', name: 'Cell 2', trend }], settings: [{ joint: 'Shoulder', part: 'Shoulder unit' }], items: [spare], moves: none }),
    purchases: [{ id: 'q', item: 'oil', name: 'Coolant', qty: 5, unit: 'l', state: 'draft' }, { id: 'r', item: 'x', name: 'Film', qty: 2, unit: 'rolls', state: 'ordered', expected: '2027-01-05' }] });
  assert.deepEqual(list.map(x => [x.id, x.sev]), [['stock:short:bar', 'crit'], ['stock:spare:Shoulder unit', 'crit'], ['stock:approve:q', 'warn'], ['stock:late:r', 'warn']]);
  assert.ok(list.every(x => x.source === 'stock' && x.title && x.fact && x.next && x.href.startsWith('#/stock')));
  assert.equal(attention({ items: [low], moves: [move('count', 3, T, { item: 'oil' })], now: T })[0].id, 'stock:low:oil');
});

test('each demo factory has something running short, something covered by a delivery, and a request waiting', async () => {
  const { demoStock } = await import('./stock-demo.mjs'), { demoParts } = await import('./demo-parts.mjs');
  const orders = [{ id: 'j1', name: 'Pump housings', left: 0 }, { id: 'j2', name: 'Valve bodies', left: 1783, made: 3767 }, { id: 'j3', name: 'Bearing caps', left: 3750 }, { id: 'j4', name: 'Motor flanges', left: 4100 }];
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const s = demoStock({ factory, orders, now: T, spares: factory === 'shop' ? [{ joint: 'Shoulder', part: 'Shoulder unit', leadTimeWeeks: 4, priceEur: 3400 }] : [] });
    const check = materialCheck({ orders, parts: demoParts({ factory }), items: s.item, moves: s['stock-move'], purchases: s.purchase });
    assert.deepEqual([check.unchecked, check.missing], [[], []]);
    assert.equal(check.rows.filter(r => r.state === 'short').length, 1, factory);
    assert.equal(check.rows.filter(r => r.state === 'covered').length, 1, factory);
    assert.equal(s.purchase.filter(p => p.state === 'draft').length, 1);
    const u = usedByOrder({ moves: s['stock-move'], items: s.item, parts: demoParts({ factory }), orders });
    assert.equal(u.rows.find(r => r.order === 'j2').used, u.rows.find(r => r.order === 'j2').expected, factory);
    assert.ok(s.item.every(i => s['stock-move'].some(m => m.item === i.id && m.why === 'count')), factory);
  }
});

test("the demo's buying records keep to the rules: each goes the way its figures say, and the cheapest quote is from someone not approved", async () => {
  const { demoStock } = await import('./stock-demo.mjs'), { compare, standing, supplierRefusal } = await import('./buying.mjs');
  const orders = [{ id: 'j1', name: 'Pump housings', left: 0, made: 2000 }, { id: 'j2', name: 'Valve bodies', left: 1783, made: 3767 }, { id: 'j3', name: 'Bearing caps', left: 3750 }, { id: 'j4', name: 'Motor flanges', left: 4100 }], today = new Date(T * 1000).toISOString().slice(0, 10);
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const s = demoStock({ factory, orders, now: T, spares: [{ joint: 'Shoulder', part: 'Shoulder unit', leadTimeWeeks: 4, priceEur: 3400 }] });
    for (const p of s.purchase) { const mine = s.receipt.filter(r => r.purchase === p.id), sum = (f, l = mine) => l.reduce((n, r) => n + (r[f] || 0), 0);
      assert.deepEqual([p.received || 0, p.waiting || 0, p.aside || 0], [sum('good'), sum('came', mine.filter(r => r.state === 'waiting')), sum('bad', mine.filter(r => r.state === 'aside'))], `${factory} ${p.id}`);
      assert.equal(s['stock-move'].filter(m => m.why === 'received' && m.purchase === p.id).reduce((n, m) => n + m.qty, 0), p.received || 0, `${factory} ${p.id}`); }
    for (const x of s.supplier.filter(x => x.state)) assert.equal(supplierRefusal(null, x, { suppliers: [], today }), '', `${factory} ${x.name}`);
    const po = s.purchase.find(p => p.state === 'draft'), rows = compare(s.offer, { qty: po.qty, needBy: null, suppliers: s.supplier, today });
    assert.ok(standing(s.supplier, po.supplier, today).ok, factory);
    assert.ok(rows.filter(r => r.usable).length >= 2 && rows.some(r => r.total == null), factory);
    assert.match(rows.find(r => r.offer.supplier === 'Example Direct').why.join(), /approved/);
  }
});

const iso = t => new Date(t * 1000).toISOString().slice(0, 10);
const need100 = [{ id: 'j1', name: 'Bearing caps', left: 1000 }];
const ordered = expected => [{ id: 'po', item: 'bar', qty: 90, unit: 'm', name: 'Steel bar', state: 'ordered', expected }];

test('an overdue delivery does not count as coming in time: it keeps its old date and the check says what holds without it', () => {
  for (const h of [[], [{ at: T + DAY, id: 'j1', parts: 1000 }]]) {
    const r = materialCheck({ orders: need100, parts, items: [bar], moves: counted(10), hours: h, purchases: ordered(iso(T - 9 * DAY)), now: T }).rows[0];
    assert.deepEqual([r.state, r.short, r.overdue, r.overdueSince, r.expected, r.onOrder], ['short', 90, 90, iso(T - 9 * DAY), null, 90]);
    const a = attention({ items: [bar], moves: counted(10), purchases: ordered(iso(T - 9 * DAY)), check: { rows: [r] }, now: T })[0];
    assert.match(a.fact, /90 m was expected on .* and has not come, so it is not counted/);
    assert.equal(a.next, 'Chase the overdue delivery.');
  }
});
test('a delivery with no date is not counted and never gives a date', () => {
  for (const h of [[], [{ at: T + DAY, id: 'j1', parts: 1000 }]]) {
    const r = materialCheck({ orders: need100, parts, items: [bar], moves: counted(10), hours: h, purchases: ordered(null), now: T }).rows[0];
    assert.deepEqual([r.state, r.short, r.undated, r.expected, r.shortAt], ['short', 90, 90, null, h.length ? T + DAY : null]);
  }
});
test('a delivery that covers use the plan has no date for is marked so', () => {
  const r = materialCheck({ orders: need100, parts, items: [bar], moves: counted(10), purchases: ordered(iso(T + DAY)), now: T }).rows[0];
  assert.deepEqual([r.state, r.dateUnknown], ['covered', true]);
});
test('uncounted or unchecked material is not known, never enough', () => {
  const ok = materialCheck({ orders: [orders[0]], parts, items: [bar], moves: counted(100), hours });
  assert.equal(coverText(ok), 'What is in stock and on order covers the open orders.');
  const not = materialCheck({ orders: [orders[0]], parts, items: [bar], moves: [], hours });
  assert.equal(coverText(not), 'Not known whether stock covers the open orders: 1 material has not been counted.');
  const some = materialCheck({ orders, parts, items: [bar], moves: counted(100), hours });
  assert.equal(coverText(some), 'Not known whether stock covers the open orders: 1 order has no material listed.');
  const both = materialCheck({ orders: [...orders, orders[1]], parts, items: [bar], moves: counted(5), hours });
  assert.equal(coverText(both), '1 material runs short for the open orders. For the rest it is not known: 2 orders have no material listed.');
  assert.match(coverText(materialCheck({ orders: [orders[0]], parts: [{ name: 'Bearing caps', material: [{ item: 'gone', qty: 1 }] }], items: [bar], moves: [] })), /^Not known .*not in the stock list/);
  assert.equal(coverText(materialCheck({ orders: [], parts, items: [bar], moves: [] })), 'No open order needs material.');
});
test('a file that gives another unit than the kept item is refused for that row', () => {
  const p = planImport(readStockCsv('name,unit,qty\nSteel bar,mm,5000\nsteel BAR 2,M,1').rows, [bar, { ...bar, id: 'b2', name: 'Steel bar 2' }]);
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].item.unit, 'm');
  assert.match(p.rows[0].errors[0], /kept in m, the file says mm/);
});
test('a point or comma before three figures groups thousands only after 1 to 3 figures that are not 0', () => {
  const semi = readStockCsv('name;qty;price\nX;0.125;0.125\nY;1.200;1234.567').rows;
  assert.deepEqual(semi.map(r => [r.qty, r.cost]), [[0.125, 0.125], [1200, 1234.567]]);
  const comma = readStockCsv('name,qty,price\nX,"0,125","1,200"\nY,"1234,567",1').rows;
  assert.deepEqual(comma.map(r => [r.qty, r.cost]), [[0.125, 1200], [1234.567, 1]]);
});
test('a spare takes the delivery time on the item, else the one in Settings the robot report uses', () => {
  const robots = [{ serial: 'a', name: 'Cell 2', trend }], settings = [{ joint: 'Shoulder', part: 'Shoulder unit', leadTimeWeeks: 2 }], moves = [{ item: 'sh', why: 'count', qty: 0, at: T }];
  const own = spareNeeds({ robots, settings, items: [spare], moves })[0], set = spareNeeds({ robots, settings, items: [{ ...spare, leadDays: null }], moves })[0];
  assert.deepEqual([own.leadDays, own.leadFrom, set.leadDays, set.leadFrom, set.state, set.orderInWeeks], [28, 'item', 14, 'settings', 'order', 1]);
  assert.equal(spareNeeds({ robots, settings, items: [], moves })[0].leadDays, 14);
});
test('a spare nobody counted is not taken to be none', () => {
  const s = spareNeeds({ robots: [{ serial: 'a', name: 'Cell 2', trend }], settings: [], items: [{ ...spare, name: 'Shoulder joint drive' }], moves: [] })[0];
  assert.equal(s.state, 'uncounted');
  assert.equal(attention({ spares: [s], now: T })[0].title, 'It has not been counted');
});
test('a kind column that names something else does not turn a robot part into material', () => {
  assert.deepEqual(readStockCsv('name,category\nA,Fasteners\nB,Raw material\nC,Robot spare').rows.map(r => r.use), [undefined, 'material', 'spare']);
});

const worn = [{ serial: 'a', name: 'Cell 2', trend }], shoulder = [{ joint: 'Shoulder', part: 'Shoulder unit' }], none = [{ item: 'sh', why: 'count', qty: 0, at: T }];
const po = (state, expected = null, id = 'p', qty = 1) => ({ id, item: 'sh', name: 'Shoulder unit', unit: 'pc', qty, state, expected });
const need = purchases => spareNeeds({ robots: worn, settings: shoulder, items: [spare], moves: none, purchases, now: T })[0];

test('an overdue or undated delivery of a robot part is not coming', () => {
  assert.equal(need([po('ordered', iso(T + DAY))]).state, 'coming');
  assert.equal(need([po('ordered', iso(T))]).state, 'coming');
  const late = need([po('ordered', iso(T - 9 * DAY))]);
  assert.deepEqual([late.state, late.overdue, late.overdueSince], ['overdue', 1, iso(T - 9 * DAY)]);
  assert.equal(need([po('ordered')]).state, 'undated');
});
test('a request nobody has ordered is not coming: it says which it is', () => {
  assert.equal(need([po('draft')]).state, 'draft');
  assert.equal(need([po('approved')]).state, 'approved');
  assert.equal(need([po('draft', null, 'd'), po('approved', null, 'e')]).state, 'approved');
  assert.equal(need([po('cancelled'), po('rejected')]).state, 'order');
});
test('an overdue robot part stays in what needs a person, once', () => {
  const list = purchases => attention({ items: [spare], moves: none, purchases, spares: need(purchases) ? [need(purchases)] : [], now: T });
  const late = list([po('ordered', iso(T - 9 * DAY), 'p'), po('ordered', iso(T - 2 * DAY), 'q')]);
  assert.deepEqual(late.map(x => [x.id, x.sev, x.next]), [['stock:spare:Shoulder unit', 'crit', 'Chase it.']]);
  assert.match(late[0].title, /^Overdue since /);
  assert.deepEqual(list([po('draft')]).map(x => x.id), ['stock:approve:p']);
  assert.deepEqual(list([po('approved')]).map(x => [x.id, x.title]), [['stock:spare:Shoulder unit', 'Approved, not ordered yet']]);
  assert.deepEqual(list([po('ordered')]).map(x => [x.id, x.title]), [['stock:spare:Shoulder unit', 'Ordered, with no delivery date']]);
});
test('words for the kind are matched whole', () => {
  assert.deepEqual(readStockCsv('name,category\nA,Drawer slides\nB,Workwear\nC,Wear parts\nD,Consumables\nE,Spares').rows.map(r => r.use), [undefined, undefined, 'spare', 'material', 'spare']);
});

const twoWorn = [{ serial: 'a', name: 'Cell 1', trend }, { serial: 'b', name: 'Cell 2', trend }];
const two = purchases => spareNeeds({ robots: twoWorn, settings: shoulder, items: [spare], moves: none, purchases, now: T })[0];

test('an open quantity that covers only part of what is needed leaves the rest to be ordered', () => {
  for (const p of [po('ordered', iso(T - 9 * DAY)), po('ordered'), po('draft'), po('approved'), po('ordered', iso(T + DAY))]) {
    const s = two([p]);
    assert.deepEqual([s.joints.length, s.state, s.orderInWeeks, s.onOrder], [2, 'order', 0, 1], `${p.state} ${p.expected}`);
  }
});
test('the overdue quantity is still said beside the order for the rest, and keeps its late line', () => {
  const purchases = [po('ordered', iso(T - 9 * DAY))], s = two(purchases);
  assert.deepEqual([s.overdue, s.overdueSince], [1, iso(T - 9 * DAY)]);
  const list = attention({ items: [spare], moves: none, purchases, spares: [s], now: T });
  assert.deepEqual(list.map(x => [x.id, x.title]), [['stock:spare:Shoulder unit', 'Order now'], ['stock:late:p', 'The delivery is late']]);
});
test('a state stands alone only when the open quantities cover the need', () => {
  assert.equal(two([po('ordered', iso(T - 9 * DAY), 'p', 2)]).state, 'overdue');
  assert.equal(two([po('ordered', iso(T - 9 * DAY)), po('draft', null, 'd')]).state, 'overdue');
  assert.equal(two([po('ordered', null, 'p', 2)]).state, 'undated');
  assert.equal(two([po('approved', null, 'p', 2)]).state, 'approved');
  assert.equal(two([po('draft', null, 'p', 2)]).state, 'draft');
});
test('kind words may be plural, or joined by a line or a hyphen', () => {
  assert.deepEqual(readStockCsv('name,category\nA,Robots\nB,spare_parts\nC,wear-parts\nD,raw_materials\nE,Drawer-slides\nF,Workwear').rows.map(r => r.use), ['spare', 'spare', 'spare', 'material', undefined, undefined]);
});
