// The factory floor as a model: areas with a position and size in floor metres (x across, y down), and every robot
// and machine placed in one of them. Shared by the plan, the floor renderer and the planning model.
//
// A site's own floor plan (settings.areas and settings.place) wins. Without one, Halberd draws a tidy plan: the areas
// that robots report (humanoids and mobile robots know their area), one cell for each arm in line order, and a
// machines area. Robots stand in fixed slots in their area: this is where they belong, not a live position.

export const AREA_KINDS = [['work', 'Work area'], ['charging', 'Charging'], ['restricted', 'Restricted']];
export const areaKind = a => a.kind || (/charg/i.test(a.id) ? 'charging' : 'work');

const armCell = r => String(r.name || r.id).replace(/:.*/, '');

// A plan for a site that has not drawn its own: rows of cells, at most four across.
export function generatedAreas(assets) {
  const named = [...new Set(assets.filter(r => r.kind !== 'arm' && r.kind !== 'machine' && r.area).map(r => r.area))];
  const arms = assets.filter(r => r.kind === 'arm'), cells = [], place = {};
  for (const r of arms) { const id = armCell(r); if (!cells.includes(id)) cells.push(id); place[r.id] = id; }
  const ids = [...cells, ...named.filter(a => !cells.includes(a))];
  const machines = assets.filter(r => r.kind === 'machine');
  if (machines.length) { ids.push('Machines'); for (const m of machines) place[m.id] = 'Machines'; }
  const W = 12, H = 10, GAP = 3, across = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(ids.length))));
  const areas = ids.map((id, k) => ({ id, x: (k % across) * (W + GAP), y: Math.floor(k / across) * (H + GAP), w: W, h: H }));
  return { areas, place };
}

// assets: [{ id, kind: 'arm'|'humanoid'|'amr'|'machine', name?, area?, status? }]
// Returns { areas, items: [{ id, kind, area, x, y, asset }], own }.
export function floorLayout({ areas = [], place = {}, assets = [] } = {}) {
  const own = areas.length > 0;
  const plan = own ? { areas, place } : generatedAreas(assets);
  const A = Object.fromEntries(plan.areas.map(a => [a.id, a]));
  const dock = plan.areas.find(a => areaKind(a) === 'charging')?.id;
  const items = assets.map(r => {
    const fixed = r.kind === 'arm' || r.kind === 'machine';
    const at = fixed ? plan.place[String(r.id).replace(/^m:/, '')] ?? plan.place[r.id] : (r.status === 'Charging' && dock ? dock : r.area);
    return { id: r.id, kind: r.kind, area: A[at] ? at : plan.areas[0]?.id ?? null, asset: r };
  });
  const byArea = {};
  for (const it of items) if (it.area) (byArea[it.area] ||= []).push(it);
  for (const [id, list] of Object.entries(byArea)) {
    const a = A[id], n = list.length, cols = Math.ceil(Math.sqrt(n * a.w / a.h)), rows = Math.ceil(n / cols);
    list.forEach((it, k) => { it.x = a.x + a.w * ((k % cols) + 0.5) / cols; it.y = a.y + a.h * (Math.floor(k / cols) + 0.5) / rows; });
  }
  return { areas: plan.areas.map(a => ({ ...a, kind: areaKind(a) })), items, own };
}

// The area a floor point (metres) falls in, or null.
export const areaAt = (areas, x, y) => areas.find(a => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) || null;
