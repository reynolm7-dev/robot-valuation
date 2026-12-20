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
