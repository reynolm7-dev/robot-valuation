// What stands on the factory floor: the picture each robot and machine is drawn with, the room it takes, and how the
// equipment in one area stands together (an arm at the machine it tends, robots along their conveyor, a welding arm with
// its power source). Worked out from the equipment list, so it shows what belongs where, not where anything is now.
// Distances are metres at the pictures' own scale; layout.mjs fits them to the floor.

// The room each picture takes, from the point it stands on: left, back, right, front. The pictures are made in
// tools/floor-art/, and a test keeps these in step with site/app/floor-art.js.
export const ROOM = {
  'arm-tend': [-1.05, -0.94, 1.29, 0.57], 'arm-pack': [-1.11, -0.27, 1.52, 1.06], 'arm-pallet': [-1.07, -0.96, 1.65, 0.82],
  'arm-weld': [-1.09, -1.07, 1.59, 0.8], 'arm-deburr': [-1.05, -0.33, 1.87, 1.57], arm: [-1.03, -0.27, 1.36, 0.78],
  lathe: [-1.3, -0.74, 2.4, 1.11], mill: [-1.1, -0.9, 1.67, 1.13], machine: [-1, -0.62, 1.05, 0.78],
  belt: [-1.36, -0.37, 1.36, 0.44], rollers: [-1.36, -0.58, 1.36, 0.58], palletiser: [-2.2, -0.9, 1.71, 1.01], welder: [-0.26, -0.5, 0.26, 0.5],
  amr: [-0.51, -0.35, 0.51, 0.35], 'amr-cart': [-0.51, -0.35, 0.51, 0.35], 'amr-tote': [-0.51, -0.35, 0.51, 0.35], 'amr-pallet': [-0.64, -0.43, 0.64, 0.43],
  humanoid: [-0.41, -0.19, 0.41, 0.15], 'humanoid-bench': [-0.8, -0.49, 0.8, 0.67], 'humanoid-tote': [-0.38, -0.28, 0.38, 0.56],
  rack: [-2, -0.54, 2, 0.54], 'rack-side': [-0.54, -2, 0.54, 2], charger: [-0.43, -0.54, 0.4, 0.86], workbench: [-1, -0.35, 1, 0.35],
  'pallet-cartons': [-0.6, -0.4, 0.6, 0.4], 'pallet-bars': [-0.77, -0.4, 0.77, 0.4], 'pallet-totes': [-0.6, -0.4, 0.6, 0.4], 'pallet-steel': [-0.75, -0.4, 0.75, 0.4],
};
export const RUN = 2.72;                   // one length of conveyor, metres
const GAP = 0.45;                          // between things that stand side by side

// ---- Which picture -------------------------------------------------------------------------------------------------
const ARM = [[/deburr|polish|\bsand(ing|er|s)?\b|grind/i, 'arm-deburr'], [/weld/i, 'arm-weld'], [/pallet/i, 'arm-pallet'],
  [/pack|\bcase|carton|\bbox/i, 'arm-pack'], [/tend|lathe|mill|cnc|turning|machin|loading/i, 'arm-tend']];
export function pictureOf(a) {
  const words = `${a.name || ''} ${a.model || ''}`;
  if (a.kind === 'arm') return (ARM.find(([re]) => re.test(a.name || '')) || ARM.find(([re]) => re.test(a.area || '')) || [0, 'arm'])[1];
  if (a.kind === 'machine') {
    if (a.type === 'conveyor') return /roller/i.test(words) ? 'rollers' : 'belt';
    if (a.type === 'palletiser' || a.type === 'welder') return a.type;
    if (a.type === 'cnc') return /mill|machining cent|[345]-axis/i.test(words) ? 'mill' : /lathe|turn/i.test(words) ? 'lathe' : 'machine';
    return 'machine';
  }
  const job = `${a.taskName || a.task || ''}`;
  if (a.kind === 'amr') return a.status === 'Charging' ? 'amr' : /pallet/i.test(words) ? 'amr-pallet' : /cart/i.test(words) ? 'amr-cart' : /tote|bin/i.test(words) ? 'amr-tote' : 'amr';
  if (a.status === 'Charging') return 'humanoid';
  return /tote|carry|carries|move/i.test(`${job} ${words}`) ? 'humanoid-tote' : /fit|fasten|assembl|screw|bench/i.test(job) ? 'humanoid-bench' : 'humanoid';
}
// How many lengths of conveyor to draw: one to three, by the length in its model name ("Roller conveyor, 12 m").
export function runOf(a) {
  if (a.type !== 'conveyor') return 1;
  const m = /(\d+(?:[.,]\d+)?)\s*m\b/.exec(`${a.model || ''} ${a.name || ''}`);
  return m ? Math.max(1, Math.min(3, Math.round(+m[1].replace(',', '.') / 4))) : 1;
}
export function roomOf(pic, run = 1) {
  const [l, b, r, f] = ROOM[pic] || ROOM.machine, e = (run - 1) * RUN / 2;
  return [l - e, b, r + e, f];
}

// ---- How things stand together -------------------------------------------------------------------------------------
// A station: { parts: [{ it, dx, dy }], props: [{ pic, dx, dy }], box: [left, back, right, front], rank }. items carry
// pic and run. Props are there to make the drawing read as a factory; the app says so wherever the floor is shown.
const boxOf = (parts, props) => [...parts.map(p => [roomOf(p.it.pic, p.it.run), p]), ...props.map(p => [roomOf(p.pic), p])]
  .reduce((o, [r, p]) => [Math.min(o[0], r[0] + p.dx), Math.min(o[1], r[1] + p.dy), Math.max(o[2], r[2] + p.dx), Math.max(o[3], r[3] + p.dy)], [Infinity, Infinity, -Infinity, -Infinity]);
const station = (rank, parts, props = []) => ({ rank, parts, props, box: boxOf(parts, props) });
const words = s => new Set(String(s || '').toLowerCase().match(/[a-z]{3,}|\d+/g) || []);
const shared = (a, b) => { const p = words(a.asset?.name), q = words(b.asset?.name); let n = 0; for (const w of p) if (q.has(w)) n++; return n; };
// Takes the best partner for `one` out of `list`: the one whose name shares most words with it, else the first.
function partner(one, list) {
  if (!list.length) return null;
  const best = list.reduce((a, b) => (shared(one, b) > shared(one, a) ? b : a));
  return list.splice(list.indexOf(best), 1)[0];
}

// Where the tending arm stands from the middle of its machine, and what waits beside it.
const TEND = { lathe: { arm: [-1, 1.9], prop: ['pallet-bars', 1.5, 2.05] }, mill: { arm: [-0.5, 1.9], prop: ['pallet-totes', 1.45, 2] }, machine: { arm: [-0.3, 1.75], prop: ['pallet-totes', 1.6, 1.8] } };

export function stationsOf(items) {
  const of = f => items.filter(f), out = [];
  const arms = of(i => i.kind === 'arm'), tend = arms.filter(i => i.pic === 'arm-tend'), weld = arms.filter(i => i.pic === 'arm-weld'), hands = arms.filter(i => i.pic !== 'arm-tend' && i.pic !== 'arm-weld');
  const mach = of(i => i.kind === 'machine'), conv = mach.filter(i => i.pic === 'belt' || i.pic === 'rollers'), pal = mach.filter(i => i.pic === 'palletiser'), power = mach.filter(i => i.pic === 'welder');
  // A machine and the arm that tends it. A machine without one stands alone.
  for (const m of mach.filter(i => TEND[i.pic])) {
    const a = partner(m, tend), T = TEND[m.pic];
    out.push(a ? station(1, [{ it: m, dx: 0, dy: 0 }, { it: a, dx: T.arm[0], dy: T.arm[1] }], [{ pic: T.prop[0], dx: T.prop[1], dy: T.prop[2] }]) : station(1.5, [{ it: m, dx: 0, dy: 0 }]));
  }
  // A welding arm, its power source behind it and steel waiting in front.
  for (const a of weld) {
    const p = partner(a, power);
    out.push(station(2, [{ it: a, dx: 0, dy: 0 }, ...(p ? [{ it: p, dx: -1.55, dy: -0.5 }] : [])], [{ pic: 'pallet-steel', dx: -1.35, dy: 0.85 }]));
  }
  // A conveyor with its robots in front of it, in the order the parts reach them, and the palletiser at its end.
  const FLOW = { 'arm-deburr': 0, arm: 1, 'arm-pack': 2, 'arm-pallet': 3 };
  conv.forEach((c, k) => {
    const mine = k ? [] : hands.splice(0).sort((p, q) => FLOW[p.pic] - FLOW[q.pic]), end = partner(c, pal), parts = [{ it: c, dx: 0, dy: 0 }];
    const [l, , r, f] = roomOf(c.pic, c.run), wide = mine.reduce((n, i) => n + roomOf(i.pic)[2] - roomOf(i.pic)[0], 0), spare = Math.max(0.25, (r - l - wide) / (mine.length + 1));
    let x = Math.max(l, (l + r - wide - spare * (mine.length - 1)) / 2);
    for (const i of mine) { const b = roomOf(i.pic); parts.push({ it: i, dx: x - b[0], dy: f + 0.1 - b[1] }); x += b[2] - b[0] + spare; }
    if (end) parts.push({ it: end, dx: r - ROOM.palletiser[0] + 0.03, dy: 0 });
    // Finished cases waiting, where a packing robot leaves room beside it.
    const props = mine.some(i => i.pic === 'arm-pack') && !mine.some(i => i.pic === 'arm-pallet') && r - x > 1 ? [{ pic: 'pallet-cartons', dx: Math.min(x + 0.75, r - 0.6), dy: f + 1.15 }] : [];
    out.push(station(3, parts, props));
  });
  for (const i of [...tend, ...hands]) out.push(station(4, [{ it: i, dx: 0, dy: 0 }]));
  for (const i of [...pal, ...power]) out.push(station(5, [{ it: i, dx: 0, dy: 0 }]));
  // People-sized robots and the mobile ones stand in front, where the aisle is.
  const walk = of(i => i.kind === 'humanoid' || i.kind === 'amr');
  for (const i of walk.filter(i => i.pic === 'humanoid-bench')) out.push(station(6, [{ it: i, dx: 0, dy: 0 }]));
  for (const i of walk.filter(i => i.pic !== 'humanoid-bench')) out.push(station(7, [{ it: i, dx: 0, dy: 0 }]));
  return out.sort((a, b) => a.rank - b.rank);
}

// Stations on rows no wider than `wide`, in order, each row's backs in line. Returns the rows with the size they need.
export function rowsOf(stations, wide = Infinity) {
  const rows = []; let row = null;
  for (const s of stations) {
    const w = s.box[2] - s.box[0], h = s.box[3] - s.box[1];
    if (!row || row.w + GAP + w > wide + 1e-6) rows.push(row = { w, h, list: [s] });
    else { row.w += GAP + w; row.h = Math.max(row.h, h); row.list.push(s); }
  }
  return { rows, w: Math.max(0, ...rows.map(r => r.w)), h: rows.reduce((n, r) => n + r.h, 0) + GAP * Math.max(0, rows.length - 1) };
}
export { GAP };
