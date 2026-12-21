// The factory floor as the interface: an isometric tempera drawing of the site's own plan, every robot and machine a
// small solid standing where it belongs, and a mark over each one that needs someone. In plan mode the same floor
// turns into a drawing in lapis line on paper.
//
// Pure: takes a layout (monitor/layout.mjs) and the ranked issues (monitor/issues.mjs) and returns an SVG string, so
// it renders in the page and in a Node test alike. Colours come from classes in tempera.css. Selection is a class on
// the item (.sel), so the page can change it without drawing the floor again.

import { FLOOR_ART, FLOOR_ART_SRC } from './floor-art.js';

const C = Math.cos(Math.PI / 6), SN = 0.5;
// Traced equipment drawings (floor-art.js) replace the block solid for machines whose type has one, and the racks in
// stores. Each is drawn larger than life like the robots: this many times its real size in the floor's units.
const ART_SCALE = { conveyor: 1.4, welder: 2.7, rack: 0.6 };
const W = 1200;                          // the drawing's width in viewBox units
const KIND = { machine: 'mach', arm: 'arm', amr: 'amr', humanoid: 'hum' };
const KIND_WORD = { machine: 'machine', arm: 'robot arm', amr: 'mobile robot', humanoid: 'humanoid' };
const SEV_WORD = { crit: 'Act now', warn: 'Watch', attn: 'Service due' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const f1 = v => v.toFixed(1);

// The three marks, each its own shape as well as colour: a diamond for act now, a triangle for watch, a ring for a
// service coming up.
export const MARKS = {
  crit: (x, y, r = 8) => `<path class="fv-mk crit" d="M${f1(x)} ${f1(y - r)}l${r} ${r}-${r} ${r}-${r}-${r}z"/>`,
  warn: (x, y, r = 8) => `<path class="fv-mk warn" d="M${f1(x)} ${f1(y - r)}l${r} ${f1(r * 1.6)}h-${r * 2}z"/>`,
  attn: (x, y, r = 6) => `<circle class="fv-mk attn" cx="${f1(x)}" cy="${f1(y)}" r="${r}"/>`,
};

// layout: { areas: [{ id, x, y, w, h, kind }], items: [{ id, kind, area, x, y, asset? }] }
// opts: { issues, sel, mode: 'live' | 'plan', names: { id: label }, label,
//   notes: { areaId: { text, tone: 'act'|'watch'|'ok'|'' } } a line under each area's name (a lens's figure for it),
//   zones: draw each arm's restricted reach on the floor (the Safety lens), dim: ids a lens leaves in the background,
//   from: { id: { x, y } } in plan mode, robots a proposal moves: a dashed ring where each stood and a dashed line to
//   where it would go }
export function floorView(layout, { issues = [], sel = null, mode = 'live', names = {}, label = 'Factory floor', notes = {}, zones = false, dim = [], from = {} } = {}) {
  const { areas, items } = layout;
  if (!areas.length) return '';
  const minX = Math.min(...areas.map(a => a.x)), minY = Math.min(...areas.map(a => a.y));
  const maxX = Math.max(...areas.map(a => a.x + a.w)), maxY = Math.max(...areas.map(a => a.y + a.h));
  // Fit: the floor's isometric width (x + y extents times cos 30) fills the drawing with a margin either side.
  const S = (W - 120) / (((maxX - minX) + (maxY - minY)) * C);
  const OX = 60 + (maxY - minY) * C * S, OY = 70;
  const P = (x, y, z = 0) => [OX + ((x - minX) - (y - minY)) * C * S, OY + ((x - minX) + (y - minY)) * SN * S - z * S];
  const pts = a => a.map(p => `${f1(p[0])},${f1(p[1])}`).join(' ');
  // Robots are drawn larger than life so each reads on a floor tens of metres across: u metres per drawing unit.
  const u = Math.min(4, Math.max(0.5, 38 / S));
  const H = Math.max(...areas.map(a => P(a.x + a.w, a.y + a.h)[1])) + 60;

  const box = (m, x, y, w, d, h, z = 0) => `<polygon class="f ${m}1" points="${pts([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)])}"/><polygon class="f ${m}2" points="${pts([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)])}"/><polygon class="f ${m}0" points="${pts([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)])}"/>`;
  const FL = 0.22 * u;      // the height of an area's floor slab
  // A traced drawing: its footprint centre placed on the floor at (x, y, z). True isometric like the floor, so only a
  // scale: a ground axis is ppm units long in the drawing and S floor units per metre here, foreshortened by sqrt(2/3).
  const artK = key => u * S * (ART_SCALE[key] || 1) / (Math.sqrt(2 / 3) * FLOOR_ART[key].ppm);
  const artAt = (key, x, y, z) => { const A = FLOOR_ART[key], k = artK(key), p = P(x, y, z);
    return `<use href="${FLOOR_ART_SRC}#fa-${key}" class="fva fva-${key}" transform="translate(${f1(p[0] - A.ax * k)} ${f1(p[1] - A.ay * k)}) scale(${k.toFixed(4)})"/>`; };
  const artOf = it => it.kind === 'machine' && FLOOR_ART[it.asset?.type] && it.asset.type !== 'rack' ? it.asset.type : null;
  // Each kind from a few blocks, in drawing units scaled by u and centred on the item's spot.
  const solid = (kind, cx, cy, art) => {
    if (art) return artAt(art, cx, cy, FL);
    const k = KIND[kind] || 'mach', s = v => v * u, x = cx - s(0.45), y = cy - s(0.35), z = FL;
    const bx = (m, dx, dy, w, d, h, dz = 0) => box(m, x + s(dx), y + s(dy), s(w), s(d), s(h), z + s(dz));
    if (k === 'mach') { const a = P(x + s(1.5), y + s(0.25), z + s(0.85)), c = P(x + s(1.5), y + s(0.8), z + s(0.4));
      return bx('mach', 0, 0, 1.5, 1.05, 1.05) + bx('mach', 0.15, 1.05, 0.5, 0.18, 0.55) + `<polygon class="f wall0" points="${pts([a, P(x + s(1.5), y + s(0.8), z + s(0.85)), c, P(x + s(1.5), y + s(0.25), z + s(0.4))])}"/>`; }
    if (k === 'amr') { const l = P(x + s(0.2), y + s(0.31), z + s(0.34)); return bx('amr', 0, 0, 0.95, 0.62, 0.34) + `<circle class="f wall2" cx="${f1(l[0])}" cy="${f1(l[1])}" r="1.6"/>`; }
    if (k === 'arm') { const a = P(x + s(0.31), y + s(0.31), z + s(0.3)), e = P(x + s(0.31), y + s(0.31), z + s(1.25)), w = P(x + s(0.95), y + s(0.05), z + s(1.05)), t = P(x + s(1.05), y, z + s(0.8));
      return bx('arm', 0, 0, 0.62, 0.62, 0.3) + `<polyline class="f arml" points="${pts([a, e, w, t])}"/><polyline class="arm0s" points="${pts([a, e, w, t])}"/>` + [e, w].map(p => `<circle class="f arm1" cx="${f1(p[0])}" cy="${f1(p[1])}" r="3"/>`).join(''); }
    const f = P(cx, cy, z), hip = P(cx, cy, z + s(0.62)), sh = P(cx, cy, z + s(1.05)), hd = P(cx, cy, z + s(1.3));
    return `<polygon class="f hum1" points="${pts([[f[0] - 4, f[1]], [f[0] + 4, f[1]], [hip[0] + 4, hip[1]], [hip[0] - 4, hip[1]]])}"/><polygon class="f hum0" points="${pts([[hip[0] - 6, hip[1]], [hip[0] + 6, hip[1]], [sh[0] + 7, sh[1]], [sh[0] - 7, sh[1]]])}"/><circle class="f hum0" cx="${f1(hd[0])}" cy="${f1(hd[1])}" r="5.2"/>`;
  };
  const topOf = it => artOf(it) ? (p => [p[0], p[1] - FLOOR_ART[artOf(it)].ay * artK(artOf(it))])(P(it.x, it.y, FL)) : P(it.x, it.y, FL + u * ({ humanoid: 1.3, machine: 1.05, arm: 1.25, amr: 0.34 }[it.kind] ?? 1));

  // Ground: Uccello's long orthogonals, running past the floor to the edges of the sheet, every 5 m a stronger line.
  const step = S * u < 18 ? 5 : 1;
  let ground = '';
  for (let k = Math.floor(minX - 40); k <= maxX + 40; k += step) { const a = P(k, minY - 40), b = P(k, maxY + 40); ground += `<line class="${k % 5 ? 'g1' : 'g5'}" x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}"/>`; }
  for (let k = Math.floor(minY - 40); k <= maxY + 40; k += step) { const a = P(minX - 40, k), b = P(maxX + 40, k); ground += `<line class="${k % 5 ? 'g1' : 'g5'}" x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}"/>`; }

  // Areas: a floor slab with a low back wall on the two far edges.
  const wallH = 0.45 * u;
  const slabs = areas.map(a => `<g class="fv-area${a.kind === 'charging' ? ' chg' : a.kind === 'restricted' ? ' rst' : ''}" data-area="${esc(a.id)}"><polygon class="f wall0" points="${pts([P(a.x, a.y, FL), P(a.x + a.w, a.y, FL), P(a.x + a.w, a.y, FL + wallH), P(a.x, a.y, FL + wallH)])}"/><polygon class="f wall1" points="${pts([P(a.x, a.y, FL), P(a.x, a.y + a.h, FL), P(a.x, a.y + a.h, FL + wallH), P(a.x, a.y, FL + wallH)])}"/>${box('floor', a.x, a.y, a.w, a.h, FL)}${a.kind === 'restricted' ? `<polygon class="fv-hatch" points="${pts([P(a.x, a.y, FL), P(a.x + a.w, a.y, FL), P(a.x + a.w, a.y + a.h, FL), P(a.x, a.y + a.h, FL)])}"/>` : ''}</g>`).join('');
  // Fixtures that say what an area is for: charging pads along a charging area's back, racks in stores.
  const fixtures = [];
  for (const a of areas) {
    if (a.kind === 'charging') { const n = Math.max(2, Math.min(6, Math.floor(a.w / (1.25 * u)))); for (let k = 0; k < n; k++) fixtures.push({ d: a.x + a.y, svg: box('chg', a.x + (k + 0.5) * a.w / n - 0.4 * u, a.y + 0.3 * u, 0.8 * u, 0.4 * u, FL + 0.15 * u) }); }
    else if (/store|stock|warehouse/i.test(a.id)) { const n = Math.max(1, Math.min(4, Math.floor(a.w / (1.9 * u)))); for (let k = 0; k < n; k++) fixtures.push({ d: a.x + a.y, svg: artAt('rack', a.x + (k + 0.5) * a.w / n, a.y + 0.75 * u, FL) }); }
  }

  const issueOf = Object.fromEntries([...issues].reverse().map(i => [i.subject, i]));
  const dimmed = new Set(dim);
  // The Safety lens: each arm's restricted zone, about its reach (2.2 m), hatched on the floor under everything standing.
  const zoneSvg = zones ? items.filter(it => it.kind === 'arm' && it.x != null).map(it => { const c = P(it.x, it.y, FL), r = 2.2;
    return `<ellipse class="fv-zone" cx="${f1(c[0])}" cy="${f1(c[1])}" rx="${f1(r * S * C * Math.SQRT2)}" ry="${f1(r * S * SN * Math.SQRT2)}"/>`; }).join('') : '';
  const sorted = items.filter(it => it.x != null).map(it => ({ it, d: it.x + it.y })).sort((p, q) => p.d - q.d);
  const things = [...fixtures.map(f => ({ ...f, svg: `<g class="fv-fix">${f.svg}</g>` })), ...sorted.map(({ it, d }) => {
    const is = issueOf[it.id], c = P(it.x, it.y, FL + 0.4 * u), t = topOf(it), name = names[it.id] || it.id;
    const a = it.asset || {}, off = a.status === 'Offline' || a.status === 'Stopped';
    const say = `${name}, ${KIND_WORD[it.kind] || it.kind}${a.status ? `, ${a.status}` : ''}${is ? `, ${SEV_WORD[is.sev]}: ${is.title}` : ''}`;
    // The lances: two dotted lines through the selected robot along the floor's axes, as Uccello drew to his focus.
    const lances = [[1, 0], [0, 1]].map(([dx, dy]) => { const p1 = P(it.x - dx * 60, it.y - dy * 60, FL), p2 = P(it.x + dx * 60, it.y + dy * 60, FL); return `<line x1="${f1(p1[0])}" y1="${f1(p1[1])}" x2="${f1(p2[0])}" y2="${f1(p2[1])}"/>`; }).join('');
    const ring = P(it.x, it.y, FL);
    return { d: d + 0.01, svg: `<g class="fv-item passet${sel === it.id ? ' sel' : ''}${from[it.id] ? ' moved' : ''}${off ? ' off' : ''}${dimmed.has(it.id) ? ' bg' : ''}" data-id="${esc(it.id)}" data-in="${esc(it.area)}" tabindex="0" role="button" aria-pressed="${sel === it.id}" aria-label="${esc(say)}"><title>${esc(say)}</title><g class="fv-lance">${lances}</g><ellipse class="fv-ring" cx="${f1(ring[0])}" cy="${f1(ring[1])}" rx="${f1(1.1 * u * S * C)}" ry="${f1(1.1 * u * S * SN)}"/>${solid(it.kind, it.x, it.y, artOf(it))}${is ? `<line class="fv-stem" x1="${f1(t[0])}" y1="${f1(t[1] - 4)}" x2="${f1(t[0])}" y2="${f1(t[1] - 15)}"/>${MARKS[is.sev](t[0], t[1] - 22)}` : ''}<circle class="fv-hit" cx="${f1(c[0])}" cy="${f1(c[1] - 6)}" r="18"/></g>` };
  })].sort((p, q) => p.d - q.d).map(x => x.svg).join('');

  // Area names, after everything so nothing covers them: an area with nothing in front of it is named under its left front
  // edge, clear of the corner where neighbours meet; any other along its back wall. In plan mode every name
  // goes on the back wall, so the front edges are free for the dimension lines.
  const inFront = a => areas.some(b => b !== a && b.y >= a.y + a.h - 0.01 && b.x < a.x + a.w && b.x + b.w > a.x);
  // A lens's note for the area: under the name in front, above it on the back wall.
  const note = (a, x, y, anchor = '') => { const n = notes[a.id]; return n?.text ? `<text class="fv-note${n.tone ? ` ${n.tone}` : ''}"${anchor} x="${f1(x)}" y="${f1(y)}">${esc(n.text)}</text>` : ''; };
  const labels = areas.map(a => { if (inFront(a) || mode === 'plan') { const l = P(a.x + 0.3 * u, a.y, FL + wallH); return `<text class="fv-name" x="${f1(l[0])}" y="${f1(l[1] - 6)}">${esc(a.id)}</text>${note(a, l[0], l[1] - 32)}`; }
    const l = P(a.x + a.w * 0.3, a.y + a.h, 0); return `<text class="fv-name" text-anchor="end" x="${f1(l[0] - 4)}" y="${f1(l[1] + 22)}">${esc(a.id)}</text>${note(a, l[0] - 4, l[1] + 42, ' text-anchor="end"')}`; }).join('');

  // Plan mode: dimension lines in lapis under the front row, with the width in metres.
  let dims = '';
  if (mode === 'plan') for (const a of areas.filter(a => !inFront(a))) {
    const off = 1.6 * u, p1 = P(a.x, a.y + a.h + off), p2 = P(a.x + a.w, a.y + a.h + off), m = P(a.x + a.w / 2, a.y + a.h + off);
    dims += `<g class="fv-dim"><line x1="${f1(p1[0])}" y1="${f1(p1[1])}" x2="${f1(p2[0])}" y2="${f1(p2[1])}"/>${[p1, p2].map(p => `<line x1="${f1(p[0])}" y1="${f1(p[1] - 5)}" x2="${f1(p[0])}" y2="${f1(p[1] + 5)}"/>`).join('')}<text x="${f1(m[0])}" y="${f1(m[1] + 26)}" text-anchor="middle">${+a.w.toFixed(1)} m</text></g>`;
  }

  // A proposal's moves: where each robot stood, as a dashed ring, and a dashed lapis line to its new place.
  const ghosts = mode === 'plan' ? Object.entries(from).map(([id, o]) => { const it = items.find(x => x.id === id); if (!it || o.x == null) return '';
    const a = P(o.x, o.y, FL), b = P(it.x, it.y, FL);
    return `<g class="fv-move"><ellipse cx="${f1(a[0])}" cy="${f1(a[1])}" rx="${f1(1.1 * u * S * C)}" ry="${f1(1.1 * u * S * SN)}"/><line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}"/><circle cx="${f1(b[0])}" cy="${f1(b[1])}" r="3"/></g>`; }).join('') : '';
  const n = items.length;
  return `<svg class="fv${mode === 'plan' ? ' plan' : ''}" viewBox="0 0 ${W} ${f1(H + (mode === 'plan' ? 30 : 0))}" role="group" aria-label="${esc(label)}: ${n} robot${n === 1 ? '' : 's'} and machine${n === 1 ? '' : 's'} in ${areas.length} area${areas.length === 1 ? '' : 's'}${issues.length ? `, ${issues.length} need${issues.length === 1 ? 's' : ''} someone` : ''}. Select one for its details.">
<defs><pattern id="fvHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" class="fv-hl"/></pattern></defs>
<g class="fv-ground">${ground}</g><g class="fv-scene">${slabs}${ghosts ? `<g class="fv-moves">${ghosts}</g>` : ''}${zoneSvg ? `<g class="fv-zones">${zoneSvg}</g>` : ''}${things}</g><g class="fv-over">${labels}${dims}</g></svg>`;
}

// Where an item's mark sits in the drawing, as a share of the drawing's width and height: for placing an HTML card
// beside it.
export function anchorOf(svg, id) {
  const m = new RegExp(`data-id="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^]*?class="fv-hit" cx="([\\d.]+)" cy="([\\d.]+)"`).exec(svg);
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  return m && vb ? { x: +m[1] / +vb[1], y: +m[2] / +vb[2] } : null;
}
