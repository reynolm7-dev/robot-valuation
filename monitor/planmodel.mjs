import { footprint } from './layout.mjs';

// What Try works out when someone draws a plan on the floor: each area's rate as what its robots can do against what
// it needs. Simulated, always: it never mixes with readings, and its results are shown dashed and labelled.
//
// items: [{ id, area, rate? (1 = full speed), charging? }]   needs: { [area]: robots needed } (an area without a need
// counts what stands in it now, so moving a robot out shows as a loss and into a full area as no change)

export function areaRates(items, needs = {}) {
  const cap = {}, count = {};
  for (const it of items) {
    if (!it.area) continue;
    count[it.area] = (count[it.area] || 0) + 1;
    if (!it.charging) cap[it.area] = (cap[it.area] || 0) + (it.rate ?? 1);
  }
  const out = {};
  for (const area of new Set([...Object.keys(count), ...Object.keys(needs)])) {
    const need = needs[area] ?? count[area] ?? 0;
    if (!need) continue;
    out[area] = Math.min(1, (cap[area] || 0) / need);
  }
  return out;
}

// moves: { [id]: area }. Returns the rates before and after, and the areas that change.
export function tryPlan(items, moves = {}, needs = {}) {
  const base = {};
  for (const it of items) if (it.area) base[it.area] = (base[it.area] || 0) + 1;
  const need = { ...base, ...needs };
  const before = areaRates(items, need);
  const after = areaRates(items.map(it => (moves[it.id] ? { ...it, area: moves[it.id], charging: false } : it)), need);
  const changes = Object.keys({ ...before, ...after })
    .filter(a => Math.abs((after[a] ?? 0) - (before[a] ?? 0)) > 1e-9)
    .map(a => ({ area: a, from: before[a] ?? 0, to: after[a] ?? 0 }))
    .sort((p, q) => (q.to - q.from) - (p.to - p.from));
  return { before, after, changes, simulated: true };
}

// Where moved robots stand in a proposal: each moved item goes to a spot in its new area clear of what already stands
// there, the nearest to the middle; when there is none, to the one it covers least from. Items with a picture take its
// room (layout.mjs), others 2.4 m round them. Returns a new layout (items copied) and, for each moved item, the spot it
// came from, so the floor can draw the move as a dashed line from the old place to the new one.
// layout: { areas, items: [{ id, area, x, y, kind, pic?, run? }], props?, k? }   moves: { [id]: areaId }
export function moveLayout(layout, moves = {}) {
  const k = layout.k || 1, byArea = Object.fromEntries((layout.areas || []).map(a => [a.id, a]));
  const room = (it, x = it.x, y = it.y) => (it.pic ? footprint({ ...it, x, y }, k) : { x0: x - 1.2, y0: y - 1.2, x1: x + 1.2, y1: y + 1.2 });
  const from = {}, items = layout.items.map(it => ({ ...it }));
  const taken = [...items.filter(it => it.x != null && (!byArea[moves[it.id]] || moves[it.id] === it.area)), ...(layout.props || [])].map(it => room(it));
  for (const it of items) {
    const to = moves[it.id], a = byArea[to];
    if (!a || to === it.area) continue;
    const r = room(it, 0, 0), step = 0.4 * k, edge = 0.3 * k;
    const lo = [a.x + edge - r.x0, a.y + edge - r.y0], hi = [a.x + a.w - edge - r.x1, a.y + a.h - edge - r.y1], mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    const line = i => (hi[i] <= lo[i] ? [mid[i]] : Array.from({ length: Math.floor((hi[i] - lo[i]) / step) + 1 }, (_, n) => lo[i] + n * step));
    let best = null;
    for (const y of line(1)) for (const x of line(0)) {
      const b = room(it, x, y), hit = taken.reduce((n, t) => n + Math.max(0, Math.min(b.x1, t.x1) - Math.max(b.x0, t.x0)) * Math.max(0, Math.min(b.y1, t.y1) - Math.max(b.y0, t.y0)), 0);
      const cost = hit * 1000 + Math.hypot(x - mid[0], y - mid[1]);
      if (!best || cost < best.cost - 1e-9) best = { cost, x, y };
    }
    from[it.id] = { x: it.x, y: it.y, area: it.area };
    Object.assign(it, { area: to, x: best.x, y: best.y });
    taken.push(room(it));
  }
  return { layout: { ...layout, items }, from };
}
