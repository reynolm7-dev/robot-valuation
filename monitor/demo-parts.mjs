// app engine
// The demo factories' example parts: the `part` records Flow keeps and other pages read, named as the demo's orders are
// (schedule.mjs demoJobs), so an order finds its part by name. All simulated.
//   { id, name, route: [{ station, minutes, note, also? }], material: [{ item, qty }], price, by }
//   station: a robot's serial or a machine's id. minutes: what one piece takes there. also: other stations that can do the step.
//   material.item: an `item` id (Stock's records). The ids are in DEMO_ITEMS, so Stock can keep the same ones.
export const DEMO_ITEMS = {
  'item-cast-blank': 'Cast iron blank', 'item-brass-bar': 'Brass bar, 40 mm', 'item-steel-bar': 'Steel bar, 60 mm', 'item-flange-forging': 'Flange forging',
  'item-carton': 'Carton', 'item-insert': 'Card insert', 'item-steel-plate': 'Steel plate blank', 'item-weld-wire': 'Welding wire, grams',
};
const step = (station, minutes, note, also) => ({ station, minutes, note, ...(also ? { also } : {}) });
const use = (item, qty = 1) => ({ item, qty });
const L = '20235300101', M = '20235300102', D = '20225300417';
const B = '20245300513';
// Each demo's last move is one station feeding one other (deburr to the outfeed conveyor, say), so what waits there can be counted.
const out = step('m-conv', 0.7, 'Out on the conveyor'), feed = step('p-convB', 0.45, 'Feed in'), dispatch = step('x-conv', 0.6, 'Carry to dispatch');
const W1 = '20235300721', W2 = '20235300722', W3 = '20225300723';
const X1 = '20235300901', X2 = '20235300902', X3 = '20245300903';
const PARTS = {
  shop: [
    ['Pump housings', [step(L, 1.1, 'Turn the bore and both faces'), step(D, 0.7, 'Deburr, check and pack'), out], [use('item-cast-blank')], 3.8],
    ['Valve bodies', [step(L, 1.1, 'Turn'), step(M, 1.5, 'Mill the ports and drill'), step(D, 0.7, 'Deburr and pack'), out], [use('item-brass-bar')], 4.2],
    ['Bearing caps', [step(M, 1.5, 'Mill and drill'), step(D, 0.7, 'Deburr and pack'), out], [use('item-steel-bar')], 3.1],
    ['Motor flanges', [step(L, 1.1, 'Turn'), step(M, 1.5, 'Drill the bolt circle'), step(D, 0.7, 'Deburr and pack'), out], [use('item-flange-forging')], 3.5],
  ],
  packing: [
    ['Pump housings', [feed, step(B, 0.45, 'Pack in cartons', ['20245300511']), step('p-palB', 0.25, 'Layer on the pallet', ['20245300512'])], [use('item-carton'), use('item-insert', 2)], 1.4],
    ['Valve bodies', [feed, step(B, 0.45, 'Pack in cartons', ['20245300511'])], [use('item-carton')], 1.2],
    ['Bearing caps', [feed, step(B, 0.45, 'Pack in cartons'), step('p-palB', 0.25, 'Layer on the pallet')], [use('item-carton'), use('item-insert')], 1.1],
    ['Motor flanges', [feed, step(B, 0.45, 'Pack in cartons'), step('p-palB', 0.25, 'Layer on the pallet')], [use('item-carton'), use('item-insert', 2)], 1.3],
  ],
  welding: [
    ['Pump housings', [step(W3, 1.6, 'Tack and weld the lugs')], [use('item-steel-plate'), use('item-weld-wire', 12)], 13],
    ['Valve bodies', [step(W1, 2.3, 'Weld the bracket', [W2]), step(W3, 1.6, 'Weld the fittings')], [use('item-steel-plate'), use('item-weld-wire', 20)], 16],
    ['Bearing caps', [step(W3, 1.6, 'Weld')], [use('item-steel-plate'), use('item-weld-wire', 8)], 12],
    ['Motor flanges', [step(W1, 2.3, 'Weld the bracket'), step(W2, 3.5, 'Weld to the frame'), step(W3, 1.6, 'Finish welds')], [use('item-steel-plate', 2), use('item-weld-wire', 45)], 19],
  ],
  mixed: [
    ['Pump housings', [step(X1, 1.2, 'Turn'), dispatch, step(X3, 0.6, 'Palletise for dispatch')], [use('item-cast-blank')], 18],
    ['Valve bodies', [step(X1, 1.2, 'Turn'), step(X2, 1.5, 'Mill the ports'), dispatch, step(X3, 0.6, 'Palletise')], [use('item-brass-bar')], 21],
    ['Bearing caps', [step(X2, 1.5, 'Mill and drill'), dispatch, step(X3, 0.6, 'Palletise')], [use('item-steel-bar')], 16],
    ['Motor flanges', [step(X1, 1.2, 'Turn'), step(X2, 1.5, 'Drill the bolt circle'), dispatch, step(X3, 0.6, 'Palletise')], [use('item-flange-forging')], 17],
  ],
};
export const partId = name => `part-${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
export const demoParts = data => (PARTS[data?.factory] || PARTS.shop).map(([name, route, material, price]) => ({ id: partId(name), name, route: route.map(s => ({ ...s })), material: material.map(m => ({ ...m })), price, by: 'Demo example' }));
