// app engine
// Example stock for the four demo factories: items, counts, moves, suppliers and purchase requests, sized from what each
// factory's open orders still have to make, so every demo has one item running short, one delivery on its way, one request
// waiting with quotes to compare, goods to check, some that failed, and a robot part to think about. What one piece takes is in demo-parts.mjs too: the two say the same.
const DAY = 86400;
// For each order: its material and how much one piece takes. cover: the share of the need that is in stock.
const item = (id, name, unit, place, supplier, cost, leadDays, more = {}) => ({ id, name, unit, use: 'material', min: null, place, supplier, cost, costBasis: 'paid', leadDays, ...more });
const MACHINING = {
  from: ['Example Castings', 'Example Metals', 'Example Tooling'],
  orders: [['Pump housings', 'st-housing', 1], ['Valve bodies', 'st-valve', 1], ['Bearing caps', 'st-bar', 0.04], ['Motor flanges', 'st-flange', 1]],
  items: [item('st-housing', 'Pump housing casting', 'pc', 'Bay 1', 'Example Castings', 6.4, 14), item('st-valve', 'Valve body casting', 'pc', 'Bay 1', 'Example Castings', 4.1, 14),
    item('st-bar', 'Bearing steel bar, 60 mm', 'm', 'Bar rack', 'Example Metals', 18.5, 7), item('st-flange', 'Flange blank', 'pc', 'Bay 2', 'Example Metals', 2.2, 7),
    item('st-oil', 'Cutting coolant', 'l', 'Chemical store', 'Example Tooling', 5.8, 3, { min: 60 }), item('st-insert', 'Carbide insert', 'pc', 'Tool cabinet', 'Example Tooling', 9.5, 5, { min: 20, costBasis: 'list' })],
  counts: { 'st-oil': 35, 'st-insert': 46 }, ask: ['st-oil', 100],
};
const EXAMPLES = {
  // The shop's parts are small: its castings cost less than the mixed factory's.
  shop: { ...MACHINING, items: MACHINING.items.map(i => ({ ...i, cost: { 'st-housing': 1.6, 'st-valve': 1.9 }[i.id] ?? i.cost })), spare: { name: null, other: ['Gripper finger pads', 4, 38] } },
  mixed: { ...MACHINING, spare: { name: null, other: ['Gripper finger pads', 4, 38] } },
  packing: {
    from: ['Example Cartons', 'Example Film', 'Example Labels'],
    orders: [['Pump housings', 'st-c1', 1], ['Valve bodies', 'st-c2', 1], ['Bearing caps', 'st-c3', 0.1], ['Motor flanges', 'st-c4', 0.25]],
    items: [item('st-c1', 'Housing carton', 'pc', 'Aisle A', 'Example Cartons', 0.62, 7), item('st-c2', 'Valve body carton', 'pc', 'Aisle A', 'Example Cartons', 0.48, 7),
      item('st-c3', 'Ten-pack carton', 'pc', 'Aisle B', 'Example Cartons', 0.55, 7), item('st-c4', 'Flange tray', 'pc', 'Aisle B', 'Example Cartons', 0.9, 10),
      item('st-film', 'Stretch film', 'rolls', 'Dispatch', 'Example Film', 11.5, 3, { min: 24 }), item('st-label', 'Pallet labels', 'rolls', 'Dispatch', 'Example Labels', 7.2, 5, { min: 6, costBasis: 'list' })],
    counts: { 'st-film': 15, 'st-label': 14 }, ask: ['st-film', 48], spare: { name: null, other: ['Vacuum cups, set', 3, 64] },
  },
  welding: {
    from: ['Example Pressings', 'Example Steel', 'Example Weld Supplies'],
    orders: [['Pump housings', 'st-w1', 1], ['Valve bodies', 'st-w2', 1], ['Bearing caps', 'st-tube', 0.08], ['Motor flanges', 'st-plate', 1]],
    items: [item('st-w1', 'Housing pressing', 'pc', 'Bay 1', 'Example Pressings', 3.8, 14), item('st-w2', 'Valve body pressing', 'pc', 'Bay 1', 'Example Pressings', 3.1, 14),
      item('st-tube', 'Steel tube, 40 mm', 'm', 'Tube rack', 'Example Steel', 7.4, 7), item('st-plate', 'Flange plate blank', 'pc', 'Bay 2', 'Example Steel', 2.6, 7),
      item('st-gas', 'Shielding gas cylinder', 'pc', 'Gas cage', 'Example Weld Supplies', 62, 3, { min: 4 }), item('st-tip', 'Contact tips', 'pc', 'Tool cabinet', 'Example Weld Supplies', 0.85, 5, { min: 40, costBasis: 'list' })],
    counts: { 'st-gas': 2, 'st-tip': 120 }, ask: ['st-gas', 6], spare: { name: null, other: ['Wire feed liner', 5, 24] },
  },
};
// orders: [{ id, name, left, made }], the factory's own. now: the end of the demo's data. spares: its settings' wear parts.
export function demoStock({ factory, orders = [], now, spares = [] }) {
  const F = EXAMPLES[factory] || EXAMPLES.shop;
  const at = days => Math.floor(now - days * DAY), date = days => new Date((now + days * DAY) * 1000).toISOString().slice(0, 10);
  const rec = (id, days, body, by = 'You') => ({ id, ...body, by, at: at(days), rev: 1 });
  const need = name => { const [, , per] = F.orders.find(o => o[0] === name); return Math.ceil((orders.find(o => o.name === name)?.left || 0) * per); };
  const idOf = name => F.orders.find(o => o[0] === name)[1], orderId = name => orders.find(o => o.name === name)?.id || null;
  const [casting, metal] = F.from;
  const robotSpares = spares.map((s, k) => item(`st-joint${k}`, s.part || `${s.joint} joint drive`, 'pc', 'Spares shelf', 'Your robot supplier', s.priceEur ?? null, s.leadTimeWeeks != null ? s.leadTimeWeeks * 7 : null, { use: 'spare', costBasis: s.priceEur != null ? 'list' : null }));
  const [padName, padStock, padCost] = F.spare.other, pads = item('st-pad', padName, 'pc', 'Spares shelf', F.from[2], padCost, 7, { use: 'spare', min: 2 });
  const items = [...F.items, ...robotSpares, pads];

  const moves = [], move = (days, id, qty, why, order = null, batch = '') => moves.push(rec(`st-m${moves.length}`, days, { item: id, qty, why, order, ...(batch && { batch }) }));
  // The finished order's material, before the last count, so it shows against the order and no longer against the stock.
  const [done, running, next, later] = F.orders.map(o => o[0]);
  const soFar = name => Math.round((orders.find(o => o.name === name)?.made || 0) * F.orders.find(o => o[0] === name)[2]);
  if (soFar(done)) { move(9, idOf(done), soFar(done), 'used', orderId(done)); move(9, idOf(done), Math.ceil(soFar(done) * 0.008), 'waste', orderId(done)); }
  const took = Math.round(need(running) * 0.12), spoiled = Math.ceil(need(running) * 0.01);
  move(6, idOf(running), Math.ceil(need(running) * 1.2) + took + spoiled, 'count');
  move(6, idOf(next), Math.round(need(next) * 0.65), 'count');
  move(6, idOf(later), Math.round(need(later) * 0.6), 'count');
  move(6, idOf(done), 180, 'count');
  for (const [id, qty] of Object.entries(F.counts)) move(6, id, qty, 'count');
  for (const s of robotSpares) move(6, s.id, 0, 'count');
  move(6, pads.id, padStock, 'count');
  if (soFar(running) > took) move(8, idOf(running), soFar(running) - took, 'used', orderId(running));
  move(2, idOf(running), took, 'used', orderId(running), 'Lot 2291'); move(2, idOf(running), spoiled, 'waste', orderId(running));

  const po = (id, days, itemId, qty, state, more = {}) => { const i = items.find(x => x.id === itemId);
    return rec(id, days, { item: itemId, name: i.name, unit: i.unit, qty, supplier: i.supplier, cost: i.cost, costBasis: i.costBasis, why: '', state, received: state === 'received' ? qty : 0, ...more }); };
  const [askId, askQty] = F.ask;
  const purchases = [
    po('st-po-ask', 1, askId, askQty, 'draft', { why: 'Below the minimum.', askedBy: 'You', version: 1 }),
    po('st-po-part', 8, F.items[5].id, 40, 'ordered', { expected: date(-2), promised: date(-2), received: 34, aside: 6, receivedOn: date(-2), version: 1 }),
    po('st-po-new', 6, idOf(done), 60, 'ordered', { expected: date(0), promised: date(0), waiting: 60, version: 1 }),
    po('st-po-way', 4, idOf(later), Math.ceil(need(later) * 0.5), 'ordered', { expected: date(1), job: orderId(later) }),
    po('st-po-got', 16, idOf(next), Math.round(need(next) * 0.5) || 100, 'received', { expected: date(-9), receivedOn: date(-9) }),
    po('st-po-late', 24, idOf(running), Math.round(need(running) * 0.8) || 500, 'received', { expected: date(-12), receivedOn: date(-9) }),
  ];
  // What came and was checked, newest last. The first batch is the one the checks of quality-demo.mjs name.
  const receipt = (p, days, batch, more) => rec(`${p.id}-in`, days, { purchase: p.id, item: p.item, name: p.name, unit: p.unit, supplier: p.supplier, came: p.qty, on: date(-days), batch, doc: '', state: 'done', good: p.qty, bad: 0, saw: 'Counted, and five measured', why: '', paid: null, wroteBy: 'You', wroteAt: at(days), checkedBy: 'You', checkedAt: at(days), ...more });
  const of = id => purchases.find(p => p.id === id), { good, bad, saw, why, paid, checkedBy, checkedAt, ...unchecked } = receipt(of('st-po-new'), 0, 'Lot 2318', { state: 'waiting' });
  const receipts = [unchecked, receipt(of('st-po-part'), 2, 'Lot 2315', { state: 'aside', good: 34, bad: 6, why: 'The boxes are crushed and the edges are marked' }),
    ...purchases.filter(p => p.state === 'received').map(p => receipt(p, 9, p.item === idOf(running) ? 'Lot 2291' : 'Lot 2304'))];
  for (const r of receipts.filter(r => r.good)) { const m = rec(`${r.id}-1`, r.state === 'aside' ? 2 : 9, { item: r.item, qty: r.good, why: 'received', order: null, batch: r.batch, receipt: r.id, purchase: r.purchase }); if (r.state === 'aside') moves.push(m); else moves.unshift(m); }
  // Who may be bought from. The last one sent a cheap quote, and nobody has approved it.
  const said = (why, evidence, until) => ({ state: 'approved', why, evidence, until: date(until), saidBy: 'You', saidAt: at(200) });
  const suppliers = [[casting, 'Orders by email. Cut-off 2 pm.', said('Two years of good deliveries.', 'Quality certificate seen, first order measured in full', 165)], [metal, 'Phone for a quote on cut lengths.', said('The only one near us that cuts to length.', 'Material certificates come with each lot', 210)],
    [F.from[2], '', { ...said('Good prices on small amounts.', 'Trial order checked', 120), state: 'conditions', conditions: 'Every delivery is opened and looked at' }], ...(robotSpares.length ? [['Your robot supplier', '', said('The maker of the robots.', 'Service agreement', 300)]] : []), ['Example Direct', 'Found online.', {}]].map(([name, note, more], k) => rec(`st-sup${k}`, 30, { name, note, ...more }));
  const ask = items.find(i => i.id === askId), cent = n => Math.round(n * 100) / 100;
  const offers = [[F.from[2], ask.cost, { ref: 'Q-118', delivery: 15, days: 3, breaks: [{ from: askQty * 2, each: cent(ask.cost * 0.92) }] }], [metal, cent(ask.cost * 0.9), { ref: '5521', delivery: 20, days: 21 }], [casting, cent(ask.cost * 0.8), { ref: '', cur: 'GBP', delivery: 10, days: 9 }], ['Example Direct', cent(ask.cost * 0.7), { ref: 'Web', delivery: 0, days: 5 }]]
    .map(([supplier, each, more], k) => rec(`st-of${k}`, 1, { item: askId, purchase: 'st-po-ask', supplier, each, breaks: [], min: null, cur: 'EUR', rate: null, rateOn: null, terms: '', until: date(30), got: date(-1), note: '', ...more }));
  return { item: items.map(({ id, ...x }) => rec(id, 40, x)), 'stock-move': moves.reverse(), supplier: suppliers, purchase: purchases, receipt: receipts, offer: offers };
}
