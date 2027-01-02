// app engine
// The demo factories' example parts: the `part` records Flow keeps and other pages read, named as the demo's orders are
// (schedule.mjs demoJobs), so an order finds its part by name. All simulated.
//   { id, name, route: [{ station, minutes, note, also? }], material: [{ item, qty }], price, by }
//   setup: minutes to set a station up for an order, before its first piece. whole: the step waits for the whole order.
//   station: a robot's serial or a machine's id. minutes: what one piece takes there. also: other stations that can do the step.
//   material.item: an `item` id, and qty how much one piece takes: the Stock page's example items (monitor/stock-demo.mjs).
const step = (station, minutes, note, also) => ({ station, minutes, note, ...(also ? { also } : {}) });
const use = (item, qty = 1) => ({ item, qty });
const L = '20235300101', M = '20235300102', D = '20225300417';
const B = '20245300513';
// Each demo's last move is one station feeding one other (deburr to the outfeed conveyor, say), so what waits there can be counted.
const out = step('m-conv', 0.7, 'Out on the conveyor'), feed = step('p-convB', 0.45, 'Feed in'), dispatch = step('x-conv', 0.6, 'Carry to dispatch');
const W1 = '20235300721', W2 = '20235300722', W3 = '20225300723';
const X1 = '20235300901', X2 = '20235300902', X3 = '20245300903';
// What a change of order takes at the stations where the tools or the fixture change.
const SETUP = { [L]: 20, [M]: 25, [W1]: 30, [W2]: 30, [W3]: 20, [X1]: 20, [X2]: 25, [B]: 10 };
const PARTS = {
  shop: [
    ['Pump housings', [step(L, 1.1, 'Turn the bore and both faces'), step(D, 0.7, 'Deburr, check and pack'), out], [use('st-housing')], 3.8],
    ['Valve bodies', [step(L, 1.1, 'Turn'), step(M, 1.5, 'Mill the ports and drill'), step(D, 0.7, 'Deburr and pack'), out], [use('st-valve')], 4.2],
    ['Bearing caps', [step(M, 1.5, 'Mill and drill'), step(D, 0.7, 'Deburr and pack'), out], [use('st-bar', 0.04)], 3.1],
    ['Motor flanges', [step(L, 1.1, 'Turn'), step(M, 1.5, 'Drill the bolt circle'), step(D, 0.7, 'Deburr and pack'), out], [use('st-flange')], 3.5],
  ],
  packing: [
    ['Pump housings', [feed, step(B, 0.45, 'Pack in cartons'), step('p-palB', 0.25, 'Layer on the pallet', ['20245300512'])], [use('st-c1')], 1.4],
    ['Valve bodies', [feed, step(B, 0.45, 'Pack in cartons')], [use('st-c2')], 1.2],
    ['Bearing caps', [feed, step(B, 0.45, 'Pack in cartons'), step('p-palB', 0.25, 'Layer on the pallet')], [use('st-c3', 0.1)], 1.1],
    ['Motor flanges', [feed, step(B, 0.45, 'Pack in cartons'), step('p-palB', 0.25, 'Layer on the pallet')], [use('st-c4', 0.25)], 1.3],
  ],
  welding: [
    ['Pump housings', [step(W3, 1.6, 'Tack and weld the lugs')], [use('st-w1')], 13],
    ['Valve bodies', [step(W1, 2.3, 'Weld the bracket', [W2]), step(W3, 1.6, 'Weld the fittings')], [use('st-w2')], 16],
    ['Bearing caps', [step(W3, 1.6, 'Weld')], [use('st-tube', 0.08)], 12],
    ['Motor flanges', [step(W1, 2.3, 'Weld the bracket'), step(W2, 3.5, 'Weld to the frame'), step(W3, 1.6, 'Finish welds')], [use('st-plate')], 19],
  ],
  mixed: [
    ['Pump housings', [step(X1, 1.2, 'Turn'), dispatch, step(X3, 0.6, 'Palletise for dispatch')], [use('st-housing')], 18],
    ['Valve bodies', [step(X1, 1.2, 'Turn'), step(X2, 1.5, 'Mill the ports'), dispatch, step(X3, 0.6, 'Palletise')], [use('st-valve')], 21],
    ['Bearing caps', [step(X2, 1.5, 'Mill and drill'), dispatch, step(X3, 0.6, 'Palletise')], [use('st-bar', 0.04)], 16],
    ['Motor flanges', [step(X1, 1.2, 'Turn'), step(X2, 1.5, 'Drill the bolt circle'), dispatch, step(X3, 0.6, 'Palletise')], [use('st-flange')], 17],
  ],
};
export const partId = name => `part-${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
export const demoParts = data => (PARTS[data?.factory] || PARTS.shop).map(([name, route, material, price]) => ({ id: partId(name), name, route: route.map(s => ({ ...s, ...(SETUP[s.station] && { setup: SETUP[s.station] }) })), material: material.map(m => ({ ...m })), price, by: 'Demo example' }));

// Example instructions for the steps themselves, with their revisions (methods.mjs): Motor flanges has one to work to at each of its first two
// steps, the first of them with checks before the step is finished, and a new revision of it that waits for approval.
const LOOK = what => ({ what, unit: '', low: null, high: null });
const TOLD = {
  shop: [['Turn the flange', ['Load the blank against the stop.', 'Turn the face, then the bore.', 'Blow the chips off before you unload.'], [{ what: 'Bore', unit: 'mm', low: 39.98, high: 40.02 }, LOOK('No burrs on the bore')], 'Blow the chuck clean between parts.', 'Marks on the face from chips in the chuck'],
    ['Drill the bolt circle', ['Fit the drill plate on both pins.', 'Drill the six holes.', 'Run a finger round each hole.'], []]],
  packing: [['Feed the flanges', ['One flange in each pocket of the belt.', 'Flat side down.'], [LOOK('Flat side down on the last ten')], 'Leave an empty pocket between orders.', 'Two orders were mixed at the change'], ['Pack in cartons', ['One insert under the flanges and one on top.', 'Close both flaps.'], []]],
  welding: [['Weld the bracket', ['Clamp the bracket on both pins.', 'Weld the two long seams.', 'Let it cool on the rack.'], [{ what: 'Bracket height', unit: 'mm', low: 119.5, high: 120.5 }, LOOK('No gap along the seam')], 'Tack both ends before the long seams.', 'Brackets pulled up at one end'], ['Weld to the frame', ['Set the frame on the table stops.', 'Weld the four corners in turn.'], []]],
  mixed: [['Turn the flange', ['Load the blank against the stop.', 'Turn the face, then the bore.'], [{ what: 'Bore', unit: 'mm', low: 39.98, high: 40.02 }, LOOK('No burrs on the bore')], 'Blow the chuck clean between parts.', 'Marks on the face from chips in the chuck'], ['Drill the bolt circle', ['Fit the drill plate on both pins.', 'Drill the six holes.'], []]],
};
export function demoMethods(data, end) {
  const part = demoParts(data).find(p => p.name === 'Motor flanges'), day = d => end - d * 86400, who = 'Demo example';
  const one = (k, n, [title, lines, checks], more) => ({ id: `${part.id}.${k + 1}.${n}`, part: part.id, step: k + 1, station: part.route[k].station, n, title, lines, checks, note: null, why: null, state: 'approved', writtenBy: who, writtenAt: day(21), approvedBy: who, approvedAt: day(20), endedBy: null, endedAt: null, by: who, at: day(20), rev: 3, ...more });
  return (TOLD[data?.factory] || TOLD.shop).flatMap((t, k) => [one(k, 1, t), ...(t[3] ? [one(k, 2, [t[0], [...t[1], t[3]], t[2]], { note: t[4], state: 'review', writtenAt: day(1), approvedBy: null, approvedAt: null, at: day(1), rev: 2 })] : [])]);
}

// Example instructions beside a station or a part. end: the demo's end of data (seconds); days count back from it.
const NOTES = {
  shop: [[`station:${D}`, 'Restarting after a safety stop', 'Check why it stopped before you restart. Note the cause on the robot\'s record.', 12],
    [`station:${L}`, 'Changing the gripper fingers', 'Stop the program and move to the change position. Fit both fingers, then run one part by hand.', 30],
    ['part:part-valve-bodies', 'Checks on every fiftieth piece', 'Bore diameter and port position. Write the sizes on the order sheet.', 8]],
  packing: [['station:20245300511', 'Changing the vacuum cups', 'Change all cups together. Test the hold with one empty carton.', 14],
    ['station:p-convB', 'Belt tension', 'Press the belt at the middle. It should give about a finger\'s width.', 25],
    ['part:part-motor-flanges', 'Two inserts in each carton', 'One under the flanges and one on top.', 6]],
  welding: [['station:20225300723', 'Clearing spatter from the fixture', 'Pause the program from the pendant before you reach in.', 9],
    [`station:w-ps2`, 'Low gas pressure', 'Check the cylinder, then the hose joints with soapy water.', 16],
    ['part:part-motor-flanges', 'Order of the welds', 'Bracket first, then the frame, then the finish welds.', 21]],
  mixed: [['station:20235300902', 'Tool change on the mill', 'Change the tool when the machine asks. Reset its tool life count.', 11],
    ['station:x-conv', 'Jam at dispatch', 'Stop the conveyor before you clear a jam.', 19],
    ['part:part-bearing-caps', 'Deburr check', 'Run a finger round both holes of the first piece of each order.', 5]],
};
export const demoInstructions = (data, end) => (NOTES[data?.factory] || NOTES.shop).map(([about, title, text, days], k) => ({ id: `demo-instr-${data?.factory}-${k}`, about, title, text, link: '', by: 'Demo example', at: Math.floor(end - days * 86400) }));

// The demo's example: one machine booked for a service, three days on. Made up. station: one its orders go through.
export const demoClosures = ({ station, today }) => { const d = new Date(Date.parse(`${today}T12:00:00Z`) + 3 * 86400000).toISOString().slice(0, 10); return station ? [{ id: 'demo-closure', asset: station, from: d, to: d, why: 'Service', demo: true }] : []; };
