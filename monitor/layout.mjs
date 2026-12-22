// The factory floor as a model: areas with a position and size in floor metres (x across, y down), and every robot
// and machine placed in one of them. Shared by the plan, the floor renderer and the planning model.
//
// A site's own floor plan (settings.areas and settings.place) wins. Without one, Halberd draws a tidy plan: one cell
// for each arm in line order with the machine it works at, the areas that robots report (humanoids and mobile robots
// know their area), and a machines area for the rest. In each area the equipment stands in stations (stations.mjs):
// this is where it belongs, not a live position.
import { GAP, ROOM, RUN, pictureOf, roomOf, rowsOf, runOf, stationsOf } from './stations.mjs';

export const AREA_KINDS = [['work', 'Work area'], ['charging', 'Charging'], ['restricted', 'Restricted']];
export const areaKind = a => a.kind || (/charg/i.test(a.id) ? 'charging' : 'work');
const isStore = a => areaKind(a) !== 'charging' && /store|stock|warehouse/i.test(a.id);
const isBench = a => areaKind(a) === 'work' && /assembl|bench|\bbuild/i.test(a.id);

// Room kept clear inside an area, in metres at the pictures' scale: at the sides, at the back, and in front for the
// area's name. AISLE is the way between two areas of a generated plan.
const SIDE = 0.45, BACK = 0.4, FRONT = 0.95, AISLE = 2.2;
const RACK = ROOM.rack[2] - ROOM.rack[0] + 0.15, PAD = 1.4, BENCH = ROOM.workbench[2] - ROOM.workbench[0] + 0.5;   // how far apart racks, chargers and benches stand
const DEEP = { dock: 1.45, store: 1.25, bench: 0.8 };            // how far the row along an area's back reaches into it
const half = v => Math.ceil(v * 2 - 1e-6) / 2;

// The front part of a machine's name says which cell it is in ("Cell 1: CNC lathe").
const cellOf = r => String(r.name || r.id).replace(/:.*/, '');
const at = r => ({ id: r.id, kind: r.kind, pic: pictureOf(r), run: runOf(r), asset: r });

// What one area holds: racks along the back of a store (or along its left side, where they would hide the area behind),
// chargers along the back of a charging area with the charging robots on their pads, workbenches along the back of an
// assembly area where there is room to spare, and the stations. need() is the room it takes when its rows are at most
// `wide`, with the racks along the side or not.
function contents(a, items, side = false) {
  const dock = areaKind(a) === 'charging', on = dock ? items.filter(i => i.kind === 'amr' || i.kind === 'humanoid') : [];
  const stations = stationsOf(items.filter(i => !on.includes(i))), store = isStore(a);
  const need = (wide, left = false) => {
    const strip = left ? DEEP.store + GAP : 0, R = rowsOf(stations, wide - strip), deep = dock ? DEEP.dock : store && !left ? DEEP.store : 0;
    return { rows: R.rows, w: Math.max(R.w + strip, dock ? Math.max(2, on.length) * PAD : store && !left ? RACK : 0), h: Math.max(R.h + deep + (deep && R.rows.length ? GAP : 0), left ? RACK : 0) };
  };
  return { a, on, stations, dock, store, side: store && side, bench: isBench(a), need };
}
// Whether what stands along an area's back would hide another area, and its left side is free.
const screened = (a, areas) => areas.some(b => b !== a && b.y + b.h <= a.y + 0.01 && b.x < a.x + a.w && b.x + b.w > a.x) && !areas.some(b => b !== a && b.x + b.w <= a.x + 0.01 && b.y < a.y + a.h && b.y + b.h > a.y);
// The room for everything in an area with its rows as wide as wanted: the shape with the shortest way round it.
function roomFor(c) {
  const widths = c.stations.map(s => s.box[2] - s.box[0]), tries = [];
  let sum = -GAP; for (const w of widths) tries.push(sum += w + GAP);
  const top = Math.max(0, ...widths);
  return [top, ...tries.filter(w => w >= top)].map(w => c.need(w)).map(n => ({ w: n.w + 2 * SIDE, h: n.h + BACK + FRONT }))
    .reduce((p, q) => (q.w + q.h + Math.max(0, q.w - 2.4 * q.h) < p.w + p.h + Math.max(0, p.w - 2.4 * p.h) - 1e-6 ? q : p));
}

// Stands an area's contents in it, at scale k. Returns false when they don't fit.
function settle(c, k, props) {
  const { a } = c, W = a.w / k, H = a.h / k, wide = W - 2 * SIDE, n = c.need(wide, c.side), tall = H - BACK - FRONT;
  if (n.w > wide + 1e-6 || n.h > tall + 1e-6) return false;
  const X = x => a.x + x * k, Y = y => a.y + y * k, put = (it, x, y) => Object.assign(it, { x: X(x), y: Y(y) });
  let top = BACK, left = SIDE;
  if (c.dock) {
    const pads = Math.max(1, Math.min(Math.floor((wide + 0.1) / PAD), Math.max(3, c.on.length + 1))), step = Math.min(wide / pads, 1.9), x0 = W / 2 - step * (pads - 1) / 2;
    for (let i = 0; i < pads; i++) props.push({ pic: 'charger', x: X(x0 + i * step), y: Y(BACK + 0.54), area: a.id });
    c.on.forEach((it, i) => put(it, x0 + i * step, BACK + 0.54 + 0.47));
    top += DEEP.dock + GAP;
  } else if (c.side) {
    const racks = Math.max(1, Math.min(4, Math.floor((tall + 0.15) / RACK)));
    for (let i = 0; i < racks; i++) props.push({ pic: 'rack-side', x: X(SIDE + 0.54), y: Y(BACK + RACK * (i + 0.5) - 0.07), area: a.id });
    left += DEEP.store + GAP;
  } else if (c.store) {
    const racks = Math.max(1, Math.min(4, Math.floor((wide + 0.15) / RACK)));
    for (let i = 0; i < racks; i++) props.push({ pic: 'rack', x: X(SIDE + RACK * (i + 0.5) - 0.07), y: Y(BACK + 0.54), area: a.id });
    top += DEEP.store + GAP;
  } else if (c.bench && c.stations.length && tall - n.h > DEEP.bench + 2 * GAP) {
    const benches = Math.min(2, Math.floor((wide + 0.5) / BENCH));
    for (let i = 0; i < benches; i++) props.push({ pic: 'workbench', x: X(W / 2 + (i - (benches - 1) / 2) * BENCH), y: Y(BACK + 0.35), area: a.id });
    if (benches) top += DEEP.bench + GAP;
  }
  // The rows share the room that is left, with no gap wider than looks natural.
  const room = W - SIDE - left, rh = n.rows.reduce((s, r) => s + r.h, 0), m = n.rows.length;
  const gy = m > 1 ? Math.min((H - FRONT - top - rh) / (m - 1), 1.6) : 0;
  let y = top + Math.max(0, (H - FRONT - top - rh - gy * (m - 1)) / 2);
  for (const r of n.rows) {
    const c0 = r.list.length, free = room - (r.w - GAP * (c0 - 1)), gx = Math.min(Math.max(GAP, free / (c0 + 1)), 2.6);
    let x = left + (free - gx * (c0 - 1)) / 2;
    for (const s of r.list) {
      const ox = x - s.box[0], oy = y - s.box[1];
      for (const p of s.parts) put(p.it, ox + p.dx, oy + p.dy);
      for (const p of s.props) props.push({ pic: p.pic, x: X(ox + p.dx), y: Y(oy + p.dy), area: a.id });
      x += s.box[2] - s.box[0] + gx;
    }
    y += r.h + gy;
  }
  return true;
}

// Which area each robot and machine belongs in, for a site that has not drawn its own plan, and those areas' names.
function cellsFor(assets) {
  const cells = [], place = {};
  for (const r of assets) if (r.kind === 'arm') { const id = cellOf(r); if (!cells.includes(id)) cells.push(id); place[r.id] = id; }
  const named = [...new Set(assets.filter(r => r.kind !== 'arm' && r.kind !== 'machine' && r.area).map(r => r.area))].filter(a => !cells.includes(a));
  const machines = assets.filter(r => r.kind === 'machine');
  for (const m of machines) { const id = cellOf(m); place[m.id] = m.name && cells.includes(id) ? id : 'Machines'; }
  return { ids: [...cells, ...named, ...(machines.some(m => place[m.id] === 'Machines') ? ['Machines'] : [])], place };
}
const areaOf = (r, place, dock) => (r.kind === 'arm' || r.kind === 'machine' ? place[String(r.id).replace(/^m:/, '')] ?? place[r.id] : r.status === 'Charging' && dock ? dock : r.area);

// A plan for a site that has not drawn its own: every area as big as what stands in it needs, in the rows and columns
// that make the smallest floor.
export function generatedAreas(assets) {
  const { ids, place } = cellsFor(assets), dock = ids.find(id => areaKind({ id }) === 'charging');
  const size = ids.map(id => roomFor(contents({ id }, assets.filter(r => areaOf(r, place, dock) === id).map(at))));
  let best = null;
  for (let across = 1; across <= Math.max(1, ids.length); across++) {
    const cols = [], rows = [];
    size.forEach((s, k) => { const c = k % across, r = Math.floor(k / across); cols[c] = Math.max(cols[c] || 4, half(s.w)); rows[r] = Math.max(rows[r] || 3.5, half(s.h)); });
    const w = cols.reduce((a, b) => a + b, 0) + AISLE * (cols.length - 1), h = rows.reduce((a, b) => a + b, 0) + AISLE * (rows.length - 1);
    // A floor much longer than it is deep draws small: count the extra length against it.
    const cost = w + h + 0.35 * Math.max(0, Math.abs(w - h) - 6);
    if (!best || cost < best.cost - 1e-6) best = { cost, across, cols, rows };
  }
  if (!ids.length) return { areas: [], place };
  const X = best.cols.map((_, i) => best.cols.slice(0, i).reduce((a, b) => a + b + AISLE, 0)), Y = best.rows.map((_, i) => best.rows.slice(0, i).reduce((a, b) => a + b + AISLE, 0));
  // A last row with fewer areas stands in the middle.
  const odd = ids.length % best.across, last = best.rows.length - 1, wide = X.at(-1) + best.cols.at(-1), lack = odd ? half((wide - X[odd - 1] - best.cols[odd - 1]) / 2 - 0.25) : 0;
  const areas = ids.map((id, k) => { const c = k % best.across, r = Math.floor(k / best.across); return { id, x: +(X[c] + (r === last ? lack : 0)).toFixed(2), y: +Y[r].toFixed(2), w: best.cols[c], h: best.rows[r] }; });
  return { areas, place };
}

// assets: [{ id, kind: 'arm'|'humanoid'|'amr'|'machine', name?, area?, status?, type?, model?, taskName? }]
// Returns { areas, items: [{ id, kind, area, x, y, pic, run, asset }], props: [{ pic, x, y, area }], k, own }. pic is the
// picture an item is drawn with and k its scale: 1 is true size against the floor. On a big floor of its own the
// equipment is drawn larger than life, as large as every area allows, so it can be made out.
export function floorLayout({ areas = [], place = {}, assets = [] } = {}) {
  const own = areas.length > 0;
  const plan = own ? { areas, place } : generatedAreas(assets);
  const A = Object.fromEntries(plan.areas.map(a => [a.id, a]));
  const dock = plan.areas.find(a => areaKind(a) === 'charging')?.id;
  const items = assets.map(r => { const id = areaOf(r, plan.place, dock); return { ...at(r), area: A[id] ? id : plan.areas[0]?.id ?? null }; });
  let k = 1, props = [], held;
  const hold = () => { held = plan.areas.map(a => contents(a, items.filter(i => i.area === a.id), screened(a, plan.areas))); };
  const stand = (c, v, out) => settle(c, v, out) || (c.side && settle({ ...c, side: false }, v, out));
  if (own) {
    const span = Math.max(...areas.map(a => a.x + a.w)) - Math.min(...areas.map(a => a.x)) + Math.max(...areas.map(a => a.y + a.h)) - Math.min(...areas.map(a => a.y));
    // 42 and 22: drawing units a metre of equipment is meant to take, and the least it can take and still be read.
    const S = 1270 / span, most = Math.min(4, Math.max(1, 42 / S)), least = Math.min(most, Math.max(0.5, 22 / S));
    // As many lengths of conveyor as fit at that size; one says the same thing.
    for (const i of items) while (i.run > 1 && A[i.area].w < (RUN * i.run + 2 * SIDE) * most) i.run--;
    hold();
    const fits = v => held.every(c => stand(c, v, []));
    for (k = most; k > least && !fits(k);) k *= 0.96;
    k = +Math.max(k, least).toFixed(3);
  }
  if (!own) hold();
  for (const c of held) if (!stand(c, k, props)) spread(c, k);
  return { areas: plan.areas.map(a => ({ ...a, kind: areaKind(a) })), items, props, k, own };
}
// An area too small for what stands in it: everything evenly over it, each in a slot of its own.
function spread({ a, on, stations }) {
  const list = [...on, ...stations.flatMap(s => s.parts.map(p => p.it))], n = list.length; if (!n) return;
  const cols = Math.ceil(Math.sqrt(n * a.w / a.h)), rows = Math.ceil(n / cols);
  list.forEach((it, i) => { it.x = a.x + a.w * ((i % cols) + 0.5) / cols; it.y = a.y + a.h * (Math.floor(i / cols) + 0.5) / rows; });
}

// The room an item takes on the floor, in floor metres: { x0, y0, x1, y1 }.
export function footprint(it, k = 1) {
  const [l, b, r, f] = roomOf(it.pic, it.run);
  return { x0: it.x + l * k, y0: it.y + b * k, x1: it.x + r * k, y1: it.y + f * k };
}

// The area a floor point (metres) falls in, or null.
export const areaAt = (areas, x, y) => areas.find(a => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) || null;
