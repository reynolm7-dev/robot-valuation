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

// Where moved robots stand in a proposal: each moved item goes to a free spot in its new area, on a grid of about
// 2.4 m, away from what already stands there. Returns a new layout (items copied) and, for each moved item, the spot it
// came from, so the floor can draw the move as a dashed line from the old place to the new one.
// layout: { areas, items: [{ id, area, x, y, kind }] }   moves: { [id]: areaId }
export function moveLayout(layout, moves = {}) {
  const areas = layout.areas || [], byArea = Object.fromEntries(areas.map(a => [a.id, a]));
  const from = {}, items = layout.items.map(it => ({ ...it }));
  const taken = items.filter(it => !moves[it.id] || moves[it.id] === it.area).map(it => [it.x, it.y]);
  for (const it of items) {
    const to = moves[it.id], a = byArea[to];
    if (!a || to === it.area) continue;
    const gap = 2.4, cols = Math.max(1, Math.floor((a.w - 1) / gap)), rows = Math.max(1, Math.floor((a.h - 1) / gap));
    let spot = null;
    for (let r = 0; r < rows && !spot; r++) for (let c = 0; c < cols && !spot; c++) {
      const x = a.x + (a.w - (cols - 1) * gap) / 2 + c * gap, y = a.y + (a.h - (rows - 1) * gap) / 2 + r * gap;
      if (taken.every(([tx, ty]) => tx == null || Math.hypot(tx - x, ty - y) > gap * 0.8)) spot = [x, y];
    }
    spot ||= [a.x + a.w / 2, a.y + a.h / 2];
    from[it.id] = { x: it.x, y: it.y, area: it.area };
    Object.assign(it, { area: to, x: spot[0], y: spot[1] });
    taken.push(spot);
  }
  return { layout: { ...layout, items }, from };
}
