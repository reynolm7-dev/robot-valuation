// The factory floor as the interface: an isometric model of the site's own plan in a cut-away hall, every robot and
// machine a picture of its own kind standing where it belongs, and a mark over each one that needs someone. In plan mode
// the same floor turns into a drawing in lapis line on paper.
//
// Pure: takes a layout (monitor/layout.mjs) and the ranked issues (monitor/issues.mjs) and returns an SVG string, so
// it renders in the page and in a Node test alike. The pictures are modelled and rendered from code (tools/floor-art/);
// the floor, the areas, the names and the marks are drawn here. Colours are classes in app.css. Selection is a class on
// the item (.sel), so the page can change it without drawing the floor again.

import { ART, BAY, PPM, SHEETS } from './floor-art.js';
import { MARKS } from './marks.js';
export { MARKS };

// The makers of the models some pictures are made from (tools/floor-art/simready.py), named as their licence asks: only
// the ones on this floor.
const REAL = [['rack', 'racks', ['rack']], ['rollers', 'roller conveyors', ['rollers']], ['charger', 'chargers', ['charger']], ['welder', 'welding sets', ['welder']],
  ['bench', 'benches', ['workbench', 'humanoid-bench', 'arm', 'arm-deburr']], ['load', 'pallets, cartons and totes', ['pallet-cartons', 'pallet-totes', 'pallet-bars', 'pallet-steel', 'amr-pallet', 'amr-cart', 'amr-tote', 'arm-pack', 'arm-pallet', 'humanoid-tote', 'belt', 'rollers', 'rack', 'palletiser']]];
const madeFrom = layout => {
  const on = new Set([...layout.items, ...(layout.props || [])].map(i => i.pic)), used = REAL.filter(([, , pics]) => pics.some(p => on.has(p))).map(([, w]) => w);
  if (!used.length) return '';
  const list = used.length > 1 ? `${used.slice(0, -1).join(', ')} and ${used.at(-1)}` : used[0];
  return ` The ${list} are models from <a href="https://huggingface.co/datasets/nvidia/simready-assets">NVIDIA SimReady Assets</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), repainted; Halberd modelled the rest.`;
};
// What the drawing is, said wherever it is shown: that nothing on it is a live position, and behind a click where the
// drawing comes from, what in it is illustration, `more` (the plan's scale) and whose models it uses.
export const floorAbout = (layout, more = '') => `<details class="fvabout small muted"><summary><span>Robots and machines stand in the area they belong to, not where they are this minute.</span> <span class="fvlk">About this drawing</span></summary><p>${layout.own ? 'Drawn from your floor plan and your equipment list.' : 'Halberd drew this floor from your equipment list.'} The hall, racks, benches and pallets are illustration.${more ? ` ${more}` : ''}${madeFrom(layout)}</p></details>`;
const SRC = '../img/floor/';
const C = Math.cos(Math.PI / 6);
export const W = 1200, EDGE = 22;        // the drawing's width in viewBox units, and the paper kept clear at each side
export const RUN = 2.72;                 // one length of conveyor (monitor/stations.mjs)
export const SMALL = 560;                // under this width on the page the labels stay off and area names stand upright, over the pictures
export const PLAIN = { arm: 'arm', amr: 'amr', humanoid: 'humanoid', machine: 'machine' };
export const KIND_WORD = { machine: 'machine', arm: 'robot arm', amr: 'mobile robot', humanoid: 'humanoid' };
export const SEV_WORD = { crit: 'Act now', warn: 'Watch', attn: 'Service due' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const f1 = v => (Math.round(v * 10) / 10).toString(), f2 = v => (Math.round(v * 100) / 100).toString();
// Letter widths of Source Sans 3 at 600, in fortieths of an em, from the space to the tilde: enough to size a label.
const GLYPHS = '8djllyqbddilbdbellllllllllbblllizmonpmkprbkokuqrnrommqlwmkmdedlkmlninkdlmablbymmnnfhemkujkidadl';
export const wideOf = text => [...text].reduce((n, c) => n + parseInt(GLYPHS[c.charCodeAt(0) - 32] || 'm', 36), 0) / 40;

// The hall round the areas: whole bays of arcade along the two far sides, at a scale close to the equipment's that
// leaves least empty floor. Room for the wall's shadow on the left and at the back, a walkway on the open sides.
export function hallOf({ areas, k = 1 }) {
  const minX = Math.min(...areas.map(a => a.x)), minY = Math.min(...areas.map(a => a.y));
  const needW = Math.max(...areas.map(a => a.x + a.w)) - minX + 2.5 * k, needH = Math.max(...areas.map(a => a.y + a.h)) - minY + 2.5 * k;
  let best = null;
  for (let q = 0.84; q <= 1.16; q += 0.02) {
    const bay = BAY * k * q, nx = Math.max(5, Math.ceil(needW / bay - 1e-6)), ny = Math.max(4, Math.ceil(needH / bay - 1e-6)), cost = (nx + ny) * bay * (1 + 0.12 * Math.abs(q - 1));
    if (!best || cost < best.cost - 1e-6) best = { cost, q: k * q, bay, nx, ny };
  }
  const { q, bay, nx, ny } = best, hw = nx * bay, hh = ny * bay, x0 = minX - 1.4 * k - (hw - needW) / 2, y0 = minY - 1.4 * k - (hh - needH) / 2;
  return { q, bay, nx, ny, hw, hh, x0, y0, x1: x0 + hw, y1: y0 + hh };
}
export const sheet = (s, ink = false, big = false) => `${SRC}${s}${ink ? '-ink' : ''}${big ? '' : '-s'}.webp?v=${SHEETS[s][2]}`;
// One picture on its own, for the key: the first of its kind on the floor, so its sheet is already loaded.
// With scale instead of a height, pictures drawn together keep their true sizes against each other.
export function pictureSvg(key, h = 30, scale = 0) {
  const A = ART[key]; if (!A) return '';
  const [x, y, w, hh] = A.at, [sw, sh] = SHEETS[A.s];
  return `<svg class="fv-key" viewBox="${x} ${y} ${w} ${hh}" ${scale ? `style="width:${Math.round(w * scale)}px"` : `height="${h}" width="${Math.round(h * w / hh)}"`} aria-hidden="true"><image href="${sheet(A.s, false, !!scale)}" width="${sw}" height="${sh}"/></svg>`;
}

// The floor's tiles, one bay of the hall by one: slabs five by five, every other one in the darker clay, and a band of
// stone round them in line with the columns. matrix: from the pattern's 100 by 100 to the drawing.
const TILES = Array.from({ length: 25 }, (_, i) => [i % 5, Math.floor(i / 5)]).filter(([a, b]) => (a + b) % 2).map(([a, b]) => `M${a * 20} ${b * 20}h20v20h-20z`).join('');
export const tiles = (id, matrix) => `<pattern id="${id}" width="100" height="100" patternUnits="userSpaceOnUse" patternTransform="matrix(${matrix})"><rect class="fv-t0" width="100" height="100"/><path class="fv-t1" d="${TILES}"/><path class="fv-tj" d="M20 0V100M40 0V100M60 0V100M80 0V100M0 20H100M0 40H100M0 60H100M0 80H100"/><path class="fv-tb" d="M0 0H100V4H0zM0 96H100V100H0zM0 0H4V100H0zM96 0H100V100H96z"/></pattern>`;
// Hatching for ground people keep off, and a filter that takes most of the colour out of a picture: for a robot that is
// switched off. The filter covers just the picture, or it would be worked out for the whole sheet it is cut from.
export const hatch = id => `<pattern id="${id}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="9" class="fv-hl"/></pattern>`;
export const paler = (id, x, y, w, h) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".33 .34 .12 0 .2 .14 .53 .12 0 .19 .14 .34 .31 0 .17 0 0 0 .86 0"/></filter>`;
export const isOff = status => status === 'Offline' || status === 'Stopped';
// The lengths of a conveyor, laid end to end: where the middle of each one stands. Every other one carries something
// else, where there is a picture of it.
export const lengthsOf = (it, k) => Array.from({ length: it.run || 1 }, (_, i) => it.x + (i - ((it.run || 1) - 1) / 2) * RUN * k);
export const nth = (key, i) => (i % 2 && ART[`${key}-2`] ? `${key}-2` : key);
export const pictureFor = it => (ART[it.pic] ? it.pic : PLAIN[it.kind] || 'machine');

// Whether a point is inside a polygon of points.
const inside = (x, y, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };

// Back to front: a is behind b when it lies wholly to the back or the left of b on the floor. Two things that overlap a
// little (a gripper inside its machine) are told apart by the side they overlap least on. Pairs that don't meet on the
// sheet need no order. Returns the list sorted.
function backToFront(list) {
  const n = list.length, after = list.map(() => []), wait = new Array(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = list[i], b = list[j];
    if (a.sx1 <= b.sx0 || b.sx1 <= a.sx0 || a.sy1 <= b.sy0 || b.sy1 <= a.sy0) continue;
    const ab = Math.max(b.x0 - a.x1, b.y0 - a.y1), ba = Math.max(a.x0 - b.x1, a.y0 - b.y1);
    if (Math.abs(ab - ba) < 1e-6) continue;
    const [p, q] = ab > ba ? [i, j] : [j, i];
    after[p].push(q); wait[q]++;
  }
  const deep = i => list[i].x0 + list[i].x1 + list[i].y0 + list[i].y1, left = new Set(list.keys()), out = [];
  while (left.size) {
    let best = -1;
    for (const i of left) if (!wait[i] && (best < 0 || deep(i) < deep(best))) best = i;
    if (best < 0) for (const i of left) if (best < 0 || deep(i) < deep(best)) best = i;      // a ring of three: take the furthest
    left.delete(best); out.push(list[best]);
    for (const j of after[best]) wait[j]--;
  }
  return out;
}

// layout: { areas: [{ id, x, y, w, h, kind }], items: [{ id, kind, area, x, y, pic, run, asset? }], props, k }
// opts: { issues, sel, mode: 'live' | 'plan', names: { id: label }, label,
//   notes: { areaId: { text, tone: 'act'|'watch'|'ok'|'' } } a line beside each area's name (a lens's figure for it),
//   zones: draw each arm's restricted reach on the floor (the Safety lens), dim: ids a lens leaves in the background,
//   from: { id: { x, y } } in plan mode, robots a proposal moves: a dashed outline where each stood and a dashed line to
//   where it would go,
//   wide: how wide the drawing is on the page in CSS pixels, so words and marks keep one size on any screen, and
//   dpr: the screen's pixels for each of those, to choose the size of the pictures }
export function floorView(layout, { issues = [], sel = null, mode = 'live', names = {}, label = 'Factory floor', notes = {}, zones = false, dim = [], from = {}, wide = W, dpr = 1 } = {}) {
  const { areas, items } = layout;
  if (!areas.length) return '';
  const plan = mode === 'plan', k = layout.k || 1, u = W / wide, small = wide < SMALL;
  const { q, bay, nx, ny, hw, hh, x0, y0, x1, y1 } = hallOf(layout);
  // The slab reaches under the walls at the back and shows a kerb on the open sides.
  const T = 0.36 * q, K = 0.3 * q, slab = 0.3 * q;
  const S = (W - 2 * EDGE) / ((hw + hh + 2 * (T + K)) * C);
  const OX = EDGE + (hh + K + T) * C * S, OY = 8 + (2.72 * q + T) * S;
  const P = (x, y, z = 0) => [OX + ((x - x0) - (y - y0)) * C * S, OY + ((x - x0) + (y - y0)) * 0.5 * S - z * S];
  const pts = a => a.map(p => `${f1(p[0])},${f1(p[1])}`).join(' ');
  const quad = (a, b, c, d, z = 0) => pts([P(a, b, z), P(c, b, z), P(c, d, z), P(a, d, z)]);
  // The areas in the front row, whose widths plan mode marks on a line clear of the floor, and the sheet's depth.
  const ahead = a => areas.some(b => b !== a && b.y >= a.y + a.h - 0.01 && b.x < a.x + a.w && b.x + b.w > a.x), dimY = y1 + K + 0.9 * k, rows1 = areas.filter(a => !ahead(a));
  const H = Math.max(P(x1 + K, y1 + K)[1] + slab * S + 16, plan ? Math.max(...rows1.map(a => P(a.x + a.w, dimY)[1])) + 14 * u : 0);

  // ---- Pictures
  const big = S * k * dpr / u > PPM * 0.56;
  const place = (at, s, x, y, m, ppm, cls, more = '') => {
    const [sx, sy, w, h, ax, ay] = at, r = S * m / ppm, p = P(x, y), Z = SHEETS[s];
    return `<svg class="${cls}"${more} x="${f2(p[0] - ax * r)}" y="${f2(p[1] - ay * r)}" width="${f2(w * r)}" height="${f2(h * r)}" viewBox="${sx} ${sy} ${w} ${h}"><image href="${sheet(s, plan, big)}" width="${Z[0]}" height="${Z[1]}"/></svg>`;
  };
  const pic = (key, x, y) => place(ART[key].at, ART[key].s, x, y, k, PPM, 'fv-pic');
  const shade = (key, x, y, area) => (ART[key].sh && !plan ? place(ART[key].sh, ART[key].s, x, y, k, PPM / 2, 'fv-sh', ` data-in="${esc(area)}"`) : '');
  // What a thing takes on the floor and on the sheet, and its outline there.
  const body = (key, xs, y) => {
    const b = ART[key].box, r = S * k / PPM, [, , , , ax, ay] = ART[key].at;
    const hulls = xs.map(x => { const p = P(x, y); return ART[key].hull.map(([a, c]) => [p[0] + (a - ax) * r, p[1] + (c - ay) * r]); }), all = hulls.flat();
    // Where the pole of a mark can stand: a conveyor has a place for it on each of its lengths, the middle one first.
    const [tx, ty] = ART[key].top, mid = Math.floor(xs.length / 2), peaks = [xs[mid], ...xs.filter((_, i) => i !== mid)].map(x => { const at = P(x, y); return [at[0] + (tx - ax) * r, at[1] + (ty - ay) * r]; });
    return { peaks, x0: xs[0] + b[0] * k, y0: y + b[1] * k, x1: xs.at(-1) + b[2] * k, y1: y + b[3] * k, h: b[4] * k, hulls,
      sx0: Math.min(...all.map(p => p[0])), sx1: Math.max(...all.map(p => p[0])), sy0: Math.min(...all.map(p => p[1])), sy1: Math.max(...all.map(p => p[1])) };
  };

  // ---- The hall
  const wall = [], put = (key, x, y) => wall.push(place(ART[key].at, 'hall', x, y, q, PPM, 'fv-wall'));
  for (let j = 0; j < ny; j++) put('y-bay', x0, y0 + j * bay);
  put('y-end', x0, y1);
  for (let i = 0; i < nx; i++) put('x-bay', x0 + i * bay, y0);
  put('x-end', x1, y0); put('corner', x0, y0);
  // The left wall's shadow: a piece for each bay, from beyond the corner, and one for the open end.
  const wallShade = plan ? '' : Array.from({ length: ny }, (_, j) => place(ART['y-bay'].sh, 'hall', x0, y0 + (j - 1.5) * bay, q, PPM / 2, 'fv-sh')).join('') + place(ART['y-end'].sh, 'hall', x0, y1, q, PPM / 2, 'fv-sh');
  const back = P(x0, y0), far = P(x1, y0), lit = [back, far, [far[0], H], [0, H], [0, P(x0, y1)[1]]];
  const front = [P(x0 - T, y1 + K), P(x1 + K, y1 + K), P(x1 + K, y1 + K, -slab), P(x0 - T, y1 + K, -slab)], side = [P(x1 + K, y1 + K), P(x1 + K, y0 - T), P(x1 + K, y0 - T, -slab), P(x1 + K, y1 + K, -slab)];
  const cast = plan ? '' : `<polygon class="fv-cast" points="${pts([front[3], [front[2][0], front[2][1] + 6], [Math.min(W, side[2][0] + 14), side[2][1] + 3], side[1]])}"/>`;
  const ground = `${cast}<polygon class="fv-kerb0" points="${quad(x0 - T, y0 - T, x1 + K, y1 + K)}"/><polygon class="fv-kerb1" points="${pts(front)}"/><polygon class="fv-kerb2" points="${pts(side)}"/><polygon class="fv-floor" points="${quad(x0, y0, x1, y1)}"/>${plan ? '' : `<polygon class="fv-light" points="${quad(x0, y0, x1, y1)}"/>`}`;

  // ---- What stands on the floor
  const issueOf = Object.fromEntries([...issues].reverse().map(i => [i.subject, i])), dimmed = new Set(dim);
  const things = [], byId = new Map();
  for (const p of layout.props || []) if (ART[p.pic]) things.push({ ...body(p.pic, [p.x], p.y), key: p.pic, xs: [p.x], y: p.y, area: p.area });
  for (const it of items) if (it.x != null) { const key = pictureFor(it), xs = lengthsOf(it, k), b = { ...body(key, xs, it.y), key, xs, y: it.y, it, area: it.area }; things.push(b); byId.set(it.id, b); }
  const order = backToFront(things), g = 0.14 * k;
  const line = (p1, p2, cls = '') => `<line${cls} x1="${f1(p1[0])}" y1="${f1(p1[1])}" x2="${f1(p2[0])}" y2="${f1(p2[1])}"/>`;
  // Each item is its outline (what the pointer and the keyboard reach) followed by its picture, which lets the pointer
  // through: a picture is cut from a sheet, so its own box would be the whole sheet's.
  const lances = [], pales = [];
  const drawn = order.map(b => {
    const shown = b.xs.map((x, i) => pic(nth(b.key, i), x, b.y)).join('');
    if (!b.it) return `<g class="fv-prop" data-in="${esc(b.area)}" aria-hidden="true">${shown}</g>`;
    const { it } = b, is = issueOf[it.id], a = it.asset || {}, name = names[it.id] || it.id, on = sel === it.id;
    const pale = isOff(a.status) || dimmed.has(it.id);       // switched off, or left in the background by a lens
    if (pale) pales.push(paler(`fvPale${pales.length}`, b.sx0 - 4, b.sy0 - 4, b.sx1 - b.sx0 + 8, b.sy1 - b.sy0 + 8));
    const say = `${name}, ${KIND_WORD[it.kind] || it.kind}${a.status ? `, ${a.status}` : ''}${is ? `, ${SEV_WORD[is.sev]}: ${is.title}` : ''}`;
    // The lances: two dotted lines through the selected robot along the floor's axes, as Uccello drew to his focus.
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, c = P(cx, cy, Math.min(b.h, 1.7 * k) * 0.45);
    lances.push(`<g class="fv-lance${on ? ' sel' : ''}" data-for="${esc(it.id)}">${line(P(x0, cy), P(x1, cy))}${line(P(cx, y0), P(cx, y1))}</g>`);
    return `<g class="fv-item passet${on ? ' sel' : ''}${from[it.id] ? ' moved' : ''}" data-id="${esc(it.id)}" data-in="${esc(it.area)}" data-tip="${esc(name)}${a.status ? `: ${esc(a.status.toLowerCase())}` : ''}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${esc(say)}"><polygon class="fv-ring" points="${quad(b.x0 - g, b.y0 - g, b.x1 + g, b.y1 + g)}"/>${b.hulls.map(h => `<polygon class="fv-hull" points="${pts(h)}"/>`).join('')}<circle class="fv-hit" cx="${f1(c[0])}" cy="${f1(c[1])}" r="18" data-half="${f1(Math.min(90, (b.sx1 - b.sx0) / 2))}"/></g><g class="fv-body" data-in="${esc(it.area)}"${pale ? ` filter="url(#fvPale${pales.length - 1})"` : ''} aria-hidden="true">${shown}</g>`;
  }).join('');
  const shadows = plan ? '' : order.flatMap(b => b.xs.map((x, i) => shade(nth(b.key, i), x, b.y, b.area))).join('');

  // ---- Areas: a lighter inlaid panel with a gold border, named in letters lying on its front edge
  const panels = areas.map(a => `<g class="fv-area${a.kind === 'charging' ? ' chg' : a.kind === 'restricted' ? ' rst' : ''}" data-area="${esc(a.id)}"><polygon class="fv-panel" points="${quad(a.x, a.y, a.x + a.w, a.y + a.h)}"/>${a.kind === 'restricted' ? `<polygon class="fv-hatch" points="${quad(a.x, a.y, a.x + a.w, a.y + a.h)}"/>` : ''}<polygon class="fv-inlay" points="${quad(a.x + 0.13 * k, a.y + 0.13 * k, a.x + a.w - 0.13 * k, a.y + a.h - 0.13 * k)}"/></g>`).join('');
  // ---- Marks, over everything: a pole from the machine, the mark at its head and a paper label flying from it with the
  // name and what is wrong. Inside a flag the sizes are the page's own pixels. The most serious few get a label, each on
  // the side and at the height where it covers least; the rest show their mark, and their name when pointed at.
  const over = (p, r) => Math.max(0, Math.min(p[2], r[2]) - Math.max(p[0], r[0])) * Math.max(0, Math.min(p[3], r[3]) - Math.max(p[1], r[1]));
  const seen = new Set(), ranked = issues.filter(i => byId.has(i.subject) && !seen.has(i.subject) && seen.add(i.subject)), labelled = small ? 0 : 6;
  const above = top => Math.max((small ? 12 : 24) * u, top - (small ? 16 : 30) * u);
  const poles = ranked.map(i => { const b = byId.get(i.subject), [x, top] = b.peaks[0]; return { i, b, x, top, y: above(top) }; });
  // How much of a line of letters lying from x, y is out of sight behind what stands on the floor, or under a label.
  const NAME = 23, NOTE = 14, tags = [], hidden = (x, y, w, size) => { let n = 0;
    for (let j = 0; j <= 8; j++) for (const v of [0.1, 0.55]) { const p = P(x + w * j / 8, y - v * size / S);
      if (order.some(b => p[0] > b.sx0 && p[0] < b.sx1 && p[1] > b.sy0 && p[1] < b.sy1 && b.hulls.some(h => inside(p[0], p[1], h)))) n++;
      if (tags.some(r => p[0] > r[0] && p[0] < r[2] && p[1] > r[1] && p[1] < r[3])) n++; }
    return n; };
  // The best start for letters w long along an area's front, from its left end; near wins a tie.
  const clear = (a, y, w, size, near = a.x) => {
    const lo = a.x + 0.38 * k, hi = Math.max(lo, a.x + a.w - 0.38 * k - w); let best = null;
    for (let i = 0; i <= 8; i++) { const x = lo + (hi - lo) * i / 8, hit = hidden(x, y, w, size), far = Math.abs(x - near); if (!best || hit < best.hit || (hit === best.hit && far < best.far - 1e-9)) best = { hit, x, far }; }
    return best;
  };
  // A lens's figure for an area lies on the walkway in front of it or, where the next area leaves no room there or its
  // machines hide it, on the front edge with the name moved up a line.
  const noteH = NOTE * 1.35 * u / S, noteOf = Object.fromEntries(areas.filter(a => !small && notes[a.id]?.text).map(a => {
    const foot = a.y + a.h, w = wideOf(notes[a.id].text) * NOTE * u / S, room = Math.min(y1 - foot, ...areas.filter(b => b !== a && b.x < a.x + a.w && b.x + b.w > a.x && b.y + b.h > foot + 0.01).map(b => b.y - foot));
    const at = [{ y: foot - 0.33 * k, up: noteH }]; if (room >= noteH) at.unshift({ y: foot + noteH * 0.92, up: 0 });
    const best = at.map(o => ({ ...o, hit: clear(a, o.y, w, NOTE * u).hit + (o.up ? 0.5 : 0) })).sort((p, q) => p.hit - q.hit)[0];
    return [a.id, { ...notes[a.id], w, ...best }];
  }));
  const fronts = areas.flatMap(a => { const n = noteOf[a.id]; return [...[0.05, 0.2, 0.35, 0.5].map(t => P(a.x + a.w * t, a.y + a.h - 0.5 * k)), ...(n ? [0.1, 0.4, 0.7, 1].map(t => P(a.x + 0.38 * k + n.w * t, n.y)) : [])]; });
  // Whether the pole at x, from its mark at y down to what it stands on, passes behind a label.
  const crossed = (r, x, y, foot) => (x > r[0] && x < r[2] && Math.max(y, r[1]) < Math.min(foot, r[3]) ? 1 : 0);
  // How much of a box is over things that stand on the floor, by eighteen points in it. Its own machine counts double.
  const covers = (r, own) => { let n = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const x = r[0] + (r[2] - r[0]) * (i + 0.5) / 6, y = r[1] + (r[3] - r[1]) * (j + 0.5) / 3;
    for (const b of order) if (x > b.sx0 && x < b.sx1 && y > b.sy0 && y < b.sy1 && b.hulls.some(h => inside(x, y, h))) { n += b === own ? 2 : b.it ? 1 : 0.5; break; } } return n / 18; };
  // How much of the other machines and robots a box hides, each counted by the share of it: a small robot counts whole,
  // and one with a mark of its own three times, since that is what the reader is looking for.
  const marked = new Set(poles.map(m => m.b));
  const hides = (r, own) => order.reduce((n, b) => n + (b.it && b !== own ? (marked.has(b) ? 3 : 1) * over(r, [b.sx0, b.sy0, b.sx1, b.sy1]) / ((b.sx1 - b.sx0) * (b.sy1 - b.sy0)) : 0), 0);
  poles.slice(0, labelled).forEach((m, n) => {
    m.name = names[m.b.it.id] || m.b.it.id;
    const w = (Math.max(wideOf(m.name), wideOf(m.i.title)) * 13 + 26) * u, h = 40 * u; let best = null;
    for (const [at, [x, top]] of m.b.peaks.entries()) for (const s of [1, -1]) for (const lift of [0, 1, 2, 3, 4]) {
      const yy = above(top) - lift * 18 * u, box = [s > 0 ? x : x - w, yy - h / 2, s > 0 ? x + w : x, yy + h / 2];
      if (box[0] < 2 || box[2] > W - 2 || box[1] < 2) continue;
      const share = r => over(box, r) / (w * h);
      const cost = (at ? 0.1 : 0) + (s < 0 ? 0.03 : 0) + lift * 0.05 + tags.reduce((c, r) => c + (share(r) ? 0.3 + 9 * share(r) : 0), 0) + poles.reduce((c, q, j) => c + (j === n ? 0 : 6 * share([q.x - 12 * u, q.y - 12 * u, q.x + 12 * u, q.y + 12 * u])), 0)
        + covers(box, m.b) + 0.45 * hides(box, m.b) + poles.reduce((c, q, j) => c + (j === n ? 0 : 0.45 * crossed(box, q.x, q.y, q.top)), 0) + tags.reduce((c, r) => c + 0.45 * crossed(r, x, yy, top), 0)
        + fronts.reduce((c, p) => c + (p[0] > box[0] && p[0] < box[2] && p[1] > box[1] && p[1] < box[3] ? 0.12 : 0), 0);
      if (!best || cost < best.cost - 1e-9) best = { cost, s, x, top, y: yy, box, w };
    }
    // With no good place left (it would hide a marked machine or run into another label), the mark stands alone.
    if (best && best.cost < 0.9) { Object.assign(m, { s: best.s, x: best.x, top: best.top, y: best.y, w: best.w }); tags.push(best.box); }
  });
  const flags = poles.sort((p, r) => p.y - r.y).map(({ i, b, x, top, y, s, w, name }) => {
    const text = (cls, t, dy) => `<text class="${cls}" x="${s * 17}" y="${dy}"${s > 0 ? '' : ' text-anchor="end"'}>${esc(t)}</text>`;
    return `<g class="fv-flag${sel === b.it.id ? ' sel' : ''}" data-for="${esc(b.it.id)}" aria-hidden="true" transform="translate(${f1(x)} ${f1(y)})"><line class="fv-stem" x1="0" y1="0" x2="0" y2="${f1(top - y)}"/><g class="fv-sc">${s ? `<g class="fv-tag"><path class="fv-paper" d="M0 -20H${f1(s * w / u)}V20H0z"/>${text('fv-who', name, -4)}${text('fv-why', i.title, 12)}</g>` : ''}${MARKS[i.sev](0, 0)}</g></g>`;
  }).join('');

  // An area's name in letters lying on its front edge, as large as the edge allows, begun where fewest pictures stand
  // over it, and smaller where that brings all of it into sight; its figure begins under it where that is in sight too.
  const lying = (cls, text, x, y, style = '') => { const p = P(x, y); return `<g transform="translate(${f1(p[0])} ${f1(p[1])})"><text class="${cls}"${style}>${esc(text)}</text></g>`; };
  // On a phone the names stand upright, over the pictures: each somewhere along its area's two front edges, where it
  // covers least and keeps clear of the marks and of the other names.
  const upright = () => { const put = []; return areas.map(a => {
    const size = 12 * u, w = wideOf(a.id) * size, L = P(a.x, a.y + a.h), F = P(a.x + a.w, a.y + a.h), R = P(a.x + a.w, a.y); let best = null;
    for (let i = 0; i <= 16; i++) {
      const t = i / 8, [p, q, v] = t <= 1 ? [L, F, t] : [F, R, t - 1], mx = p[0] + (q[0] - p[0]) * v, my = p[1] + (q[1] - p[1]) * v, x = Math.max(3, Math.min(W - 3 - w, mx - w / 2)), box = [x, my - size * 0.9, x + w, my + size * 0.35];
      const share = r => over(box, r) / (w * size * 1.25), cost = 0.25 * Math.abs(t - 1) + 1.2 * covers(box, null) + 6 * poles.reduce((c, m) => c + share([m.x - 12 * u, m.y - 12 * u, m.x + 12 * u, m.y + 12 * u]), 0) + 9 * put.reduce((c, r) => c + share(r), 0);
      if (!best || cost < best.cost - 1e-9) best = { cost, box, x, y: my };
    }
    put.push(best.box);
    return `<text class="fv-name up" x="${f1(best.x)}" y="${f1(best.y)}">${esc(a.id)}</text>`; }).join(''); };
  const labels = small ? upright() : areas.map(a => {
    const n = noteOf[a.id], em = wideOf(a.id) * 0.95, room = (a.w - 0.76 * k) * S / em;
    const most = Math.min(NAME * u, Math.max(13 * u, room)), y = a.y + a.h - 0.33 * k - (n?.up || 0); let pick = null;
    for (const t of [1, 0.88, 0.76, 0.64]) { const size = Math.max(13 * u, most * t), { hit, x } = clear(a, y, em * size / S, size); if (!pick || hit < pick.hit) pick = { hit, x, size }; if (!hit) break; }
    return lying('fv-name', a.id, pick.x, y, ` style="--fit:${f1(pick.size)}px"`) + (n ? lying(`fv-note${n.tone ? ` ${n.tone}` : ''}`, n.text, clear(a, n.y, n.w, NOTE * u, pick.x).x, n.y) : '');
  }).join('');

  // The Safety lens: each arm's restricted zone, about its reach and a margin, hatched on the floor.
  const zoneSvg = zones ? items.filter(it => it.kind === 'arm' && it.x != null).map(it => { const c = P(it.x, it.y), r = 1.75 * k;
    return `<ellipse class="fv-zone" cx="${f1(c[0])}" cy="${f1(c[1])}" rx="${f1(r * S * C * Math.SQRT2)}" ry="${f1(r * S * 0.5 * Math.SQRT2)}"/>`; }).join('') : '';

  // ---- Plan mode: the width of each area in the front row, on lapis dimension lines clear of the floor, and the
  // proposal's moves: where each robot stood, in dashes, and a dashed line to its new place
  const dims = plan ? rows1.map(a => {
    const y = dimY, p = P(a.x, y), r = P(a.x + a.w, y), m = P(a.x + a.w / 2, y), tick = d => line([d[0] - 4, d[1] + 5], [d[0] + 4, d[1] - 5]);
    const drop = x => line(P(x, a.y + a.h), P(x, y + 0.25 * k), ' class="fv-drop"');
    return `<g class="fv-dim">${drop(a.x)}${drop(a.x + a.w)}${line(p, r)}${tick(p)}${tick(r)}<text x="${f1(m[0] - 6 * u)}" y="${f1(m[1] + 17 * u)}" text-anchor="end">${+a.w.toFixed(1)} m</text></g>`;
  }).join('') : '';
  const ghosts = plan ? Object.entries(from).map(([id, o]) => {
    const b = byId.get(id); if (!b || o.x == null) return '';
    const dx = o.x - b.it.x, dy = o.y - b.it.y, r = P(b.it.x, b.it.y);
    return `<g class="fv-move"><polygon points="${quad(b.x0 + dx, b.y0 + dy, b.x1 + dx, b.y1 + dy)}"/>${line(P(o.x, o.y), r)}<circle cx="${f1(r[0])}" cy="${f1(r[1])}" r="3.5"/></g>`;
  }).join('') : '';

  const n = items.length, t = bay * S / 100, o = P(x0, y0);
  return `<svg class="fv${plan ? ' plan' : ''}${small ? ' small' : ''}" style="--u:${f2(u)}" viewBox="0 0 ${W} ${f1(H)}" role="group" aria-label="${esc(label)}: ${n} robot${n === 1 ? '' : 's'} and machine${n === 1 ? '' : 's'} in ${areas.length} area${areas.length === 1 ? '' : 's'}${issues.length ? `, ${issues.length} need${issues.length === 1 ? 's' : ''} someone` : ''}. Select one for its details.">
<defs>${tiles('fvTile', [...[C * t, 0.5 * t, -C * t, 0.5 * t].map(v => v.toFixed(5)), f2(o[0]), f2(o[1])].join(' '))}${hatch('fvHatch')}<linearGradient id="fvLight" x1="0" y1="0" x2="1" y2=".35"><stop offset="0" class="fv-l0"/><stop offset=".55" class="fv-l1"/><stop offset="1" class="fv-l2"/></linearGradient><clipPath id="fvLit"><polygon points="${pts(lit)}"/></clipPath>${pales.join('')}</defs>
<g class="fv-base"><g class="fv-ground">${ground}</g><g class="fv-scene">${panels}${small ? '' : `<g class="fv-names">${labels}</g>`}${plan ? `<g class="fv-lances">${lances.join('')}</g>` : ''}${ghosts ? `<g class="fv-moves">${ghosts}</g>` : ''}${zoneSvg ? `<g class="fv-zones">${zoneSvg}</g>` : ''}${plan ? '' : `<g class="fv-shadows"><g clip-path="url(#fvLit)">${wallShade}</g>${shadows}</g>`}<g class="fv-walls" aria-hidden="true">${wall.join('')}</g>${drawn}</g>${small ? `<g class="fv-names">${labels}</g>` : ''}</g>${plan ? '' : `<g class="fv-lances">${lances.join('')}</g><g class="fv-lift" aria-hidden="true"></g>`}<g class="fv-over">${dims}${flags}</g></svg>`;
}

// Where an item stands in the drawing, as a share of the drawing's width and height, and half its width: for placing an
// HTML card beside it.
export function anchorOf(svg, id) {
  const m = new RegExp(`data-id="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^]*?class="fv-hit" cx="([\\d.]+)" cy="([\\d.]+)" r="[\\d.]+"(?: data-half="([\\d.]+)")?`).exec(svg);
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  return m && vb ? { x: +m[1] / +vb[1], y: +m[2] / +vb[2], half: (+m[3] || 0) / +vb[1] } : null;
}

// ---- For the page: the only parts that touch the document
// Marks one item as selected in a floor already on the page (null for none): the item, its lances and its flag. On the
// painted floor its area then stands out: the rest fades as one, and everything in that area is copied above it at full
// strength (copied, not moved, so that the keyboard's place is kept).
export function selectOn(svg, id) {
  if (!svg) return;
  let item = null;
  for (const e of svg.querySelectorAll('[data-id], [data-for]')) {
    const on = (e.dataset.id ?? e.dataset.for) === id;
    e.classList.toggle('sel', on);
    if (e.dataset.id != null) { e.setAttribute('aria-pressed', on); if (on) item = e; }
  }
  const lift = svg.querySelector('.fv-lift'); if (!lift) return;
  svg.classList.toggle('picked', !!item);
  const near = item ? [...svg.querySelectorAll('.fv-scene [data-in]')].filter(e => e.dataset.in === item.dataset.in) : [];
  lift.replaceChildren(...near.flatMap(e => {
    if (!e.classList.contains('fv-item')) return [e.cloneNode(true)];
    if (e !== item) return [];
    const ring = e.querySelector('.fv-ring').cloneNode(); ring.classList.add('on'); return [ring];
  }));
}
let watching = null, seen = 0;
// How wide the floor will be drawn, and on what screen: from the box it goes in, else the width it last had, else a
// guess from the window's.
export const floorSize = box => ({ wide: Math.max(280, box?.clientWidth || seen || Math.min(1180, document.documentElement.clientWidth - 40)), dpr: Math.min(2, globalThis.devicePixelRatio || 1) });
// Fits a floor that has just been put in its box: when it comes out much wider or narrower than it was drawn for, it is
// drawn again (draw(size) returns the SVG), so that labels are placed for the room there is. Then keeps words and marks
// one size on the screen while the width changes (a panel opening, the window resized). Returns the floor's element.
export function fitFloor(box, draw, size) {
  watching?.disconnect();
  let svg = box?.querySelector('svg.fv'); if (!svg) return null;
  // The box is kept no wider than what leaves the whole drawing in sight on a low screen (.floorbox and .mapwrap).
  const shape = () => { const v = svg.viewBox.baseVal; if (v?.height) box.style.setProperty('--ar', (v.width / v.height).toFixed(3)); };
  shape();
  const wide = svg.getBoundingClientRect().width;
  if (wide && Math.abs(wide / size.wide - 1) > 0.08) { svg.outerHTML = draw({ ...size, wide }); svg = box.querySelector('svg.fv'); shape(); }
  const on = svg.querySelector('.fv-item.sel'); if (on) selectOn(svg, on.dataset.id);
  const fit = w => { if (!w) return; seen = w; svg.style.setProperty('--u', (W / w).toFixed(2)); svg.classList.toggle('small', w < SMALL); };
  if (typeof ResizeObserver !== 'undefined') { watching = new ResizeObserver(([e]) => fit(e.contentRect.width)); watching.observe(svg); }
  return svg;
}
