// The floor plan on the Map page: the same hall, areas, robots and machines as the floor (floor-view.js), seen from
// straight above, with what a plan adds: the way parts go from one station to the next, the mobile robots' routes along
// the aisles, each arm's reach, and a name beside everything. Each robot and machine stands on a plate in the colour of
// its state.
//
// Pure, like the floor: a layout and options in, an SVG string out. The pictures are the floor's own models rendered
// from above (tools/floor-art/), on a sheet that only this page loads. Layers are classes on the drawing (off-robots and
// so on), so switching one on or off doesn't draw it again.
import { ART, PPM } from './floor-art.js';
import { TOP, TOP_SHEET } from './floor-top.js';
import { KIND_WORD, SEV_WORD, SMALL, W, esc, f1, f2, hallOf, hatch, isOff, lengthsOf, nth, paler, pictureFor, tiles, wideOf } from './floor-view.js';
import { MARKS } from './marks.js';

const over = (p, r) => Math.max(0, Math.min(p[2], r[2]) - Math.max(p[0], r[0])) * Math.max(0, Math.min(p[3], r[3]) - Math.max(p[1], r[1]));
const within = (r, x, y) => x > r[0] && x < r[2] && y > r[1] && y < r[3];
const grow = (r, m) => [r[0] - m, r[1] - m, r[2] + m, r[3] + m];

// The way over the floor from one point into a rectangle: a search over squares of floor that keeps out of what stands
// there, prefers the aisles to areas it has no business in, and turns as seldom as it can. price[square]: what it costs
// to cross. Returns the corners of the way in metres, or null when there is none.
const STEP = [[1, 0], [-1, 0], [0, 1], [0, -1]], TURN = 3;
function wayOver(G, from, into, blocks, price) {
  const { x0, y0, c, nx, ny } = G, n = nx * ny, col = x => Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / c))), row = y => Math.min(ny - 1, Math.max(0, Math.floor((y - y0) / c)));
  const shut = new Uint8Array(n);
  for (const b of blocks) for (let j = row(b[1] + c / 2); j <= row(b[3] - c / 2); j++) for (let i = col(b[0] + c / 2); i <= col(b[2] - c / 2); i++) shut[j * nx + i] = 1;
  const far = i => { const x = x0 + (i % nx + 0.5) * c, y = y0 + (Math.floor(i / nx) + 0.5) * c; return (Math.max(into[0] - x, 0, x - into[2]) + Math.max(into[1] - y, 0, y - into[3])) / c; };
  // Squares to look at next, cheapest first (a binary heap of [cost so far and still to go, square and heading]).
  const heap = [], put = e => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const take = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[m][0] >= e[0]) break; heap[i] = heap[m]; i = m; } heap[i] = e; } return top; };
  const cost = new Float64Array(n * 4).fill(Infinity), came = new Int32Array(n * 4).fill(-1), start = row(from[1]) * nx + col(from[0]);
  for (let d = 0; d < 4; d++) { cost[start * 4 + d] = 0; put([far(start), start * 4 + d]); }
  let end = -1;
  while (heap.length) {
    const [f, s] = take(), i = s >> 2, d = s & 3; if (f > cost[s] + far(i) + 1e-6) continue;
    if (far(i) < 1e-9) { end = s; break; }
    for (let e = 0; e < 4; e++) {
      if (e === (d ^ 1)) continue;
      const a = i % nx + STEP[e][0], b = Math.floor(i / nx) + STEP[e][1]; if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const j = b * nx + a; if (shut[j]) continue;
      const g = cost[s] + price[j] + (e === d ? 0 : TURN), t = j * 4 + e;
      if (g < cost[t] - 1e-9) { cost[t] = g; came[t] = s; put([g + far(j), t]); }
    }
  }
  if (end < 0) return null;
  const cells = []; for (let s = end; s >= 0; s = came[s]) if (cells[0] !== s >> 2) cells.unshift(s >> 2);
  return cells;
}
// The corners of a line through points, without the ones it runs straight through.
const corners = pts => pts.filter((p, i) => !i || i === pts.length - 1 || Math.abs((p[0] - pts[i - 1][0]) * (pts[i + 1][1] - p[1]) - (p[1] - pts[i - 1][1]) * (pts[i + 1][0] - p[0])) > 1e-9);
// Cuts the start of a line off where it leaves a rectangle.
function leave(pts, r) {
  let i = pts.length - 1; while (i >= 0 && !within(r, ...pts[i])) i--;
  if (i < 0) return pts;
  if (i === pts.length - 1) return [];
  const [x, y] = pts[i], [a, b] = pts[i + 1], t = Math.min(...[[x, a, r[0], r[2]], [y, b, r[1], r[3]]].map(([p, q, lo, hi]) => (Math.abs(q - p) < 1e-9 ? Infinity : ((q > p ? hi : lo) - p) / (q - p))));
  return [[x + (a - x) * t, y + (b - y) * t], ...pts.slice(i + 1)];
}
const both = (pts, a, b) => leave(leave(pts, a).reverse(), b).reverse();

// layout: as for the floor (monitor/layout.mjs). opts:
//   issues, sel, names, label: as for the floor
//   tone: { id: 'ok' | 'watch' | 'act' | 'off' | 'work' | 'idle' | 'charge' | 'fault' | 'plain' } the colour of each plate
//   word: { id: text } what to write under a name in place of its issue: its state, where the plan is coloured by that
//   flow: [{ from, to, text }] parts going from one item to the next; routes: [{ id, to, text, bad }] a mobile robot's way
//   to an area; reach: { id: metres } how far each arm reaches, with room for what it holds
//   off: layers switched off; grid: a metre grid with its numbers, for the floor plan editor
//   wide, dpr: as for the floor
export function planView(layout, { issues = [], sel = null, names = {}, label = 'Floor plan', tone = {}, word = {}, flow = [], routes = [], reach = {}, off = [], grid = false, wide = W, dpr = 1 } = {}) {
  const { areas, items } = layout;
  if (!areas.length) return '';
  const k = layout.k || 1, u = W / wide, small = wide < SMALL, hall = hallOf(layout), { q, bay, nx, ny, hw, hh, x0, y0, x1, y1 } = hall;
  const T = 0.36 * q, K = 0.3 * q, left = grid ? 30 * u : 3, top = grid ? 20 * u : 3, S = (W - left - 8) / (hw + T + K);
  const X = x => left + (x - x0 + T) * S, Y = y => top + (y - y0 + T) * S, foot = Y(y1 + K), H = foot + 34 * u;
  const rect = (cls, a, b, c, d, more = '') => `<rect class="${cls}" x="${f1(X(a))}" y="${f1(Y(b))}" width="${f1((c - a) * S)}" height="${f1((d - b) * S)}"${more}/>`;
  const line = (a, b, c, d, cls = '') => `<line${cls} x1="${f1(a)}" y1="${f1(b)}" x2="${f1(c)}" y2="${f1(d)}"/>`;
  const range = (lo, hi, step) => { const out = []; for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(v); return out; };

  // ---- The hall, cut through at window height: solid piers in line with the bays on the two far sides, the windows
  // between them as thin lines, and the kerb of the open sides
  const piers = [], panes = [], P = 0.42 * q, D = 0.13 * q;
  for (let i = 1; i <= nx; i++) { const x = x0 + i * bay; piers.push(rect('pv-pier', x - P / 2, y0 - T, Math.min(x + P / 2, x1 + K), y0 + D)); }
  for (let j = 1; j <= ny; j++) { const y = y0 + j * bay; piers.push(rect('pv-pier', x0 - T, y - P / 2, x0 + D, Math.min(y + P / 2, y1 + K))); }
  piers.push(rect('pv-pier', x0 - T, y0 - T, x0 + D * 1.6, y0 + D * 1.6));
  for (const v of [0.36, 0.64]) panes.push(line(X(x0), Y(y0 - T * v), X(x1), Y(y0 - T * v)), line(X(x0 - T * v), Y(y0), X(x0 - T * v), Y(y1)));
  const shade = 1.5 * q;
  const ground = `<rect class="fv-cast" x="${f1(X(x0 - T) + 5)}" y="${f1(Y(y0 - T) + 5)}" width="${f1((hw + T + K) * S)}" height="${f1((hh + T + K) * S)}" rx="2"/>${rect('fv-kerb0', x0 - T, y0 - T, x1 + K, y1 + K)}${rect('pv-floor', x0, y0, x1, y1)}${rect('pv-light', x0, y0, x1, y1)}${rect('pv-shx', x0, y0, x0 + shade, y1)}${rect('pv-shy', x0, y0, x1, y0 + shade)}`;
  const walls = `<g class="pv-walls" aria-hidden="true">${rect('pv-wall', x0 - T, y0 - T, x1, y0)}${rect('pv-wall', x0 - T, y0 - T, x0, y1)}<g class="pv-pane">${panes.join('')}</g>${piers.join('')}</g>`;
  // The editor's grid: a line each metre (each five on a big floor) and their numbers, from the corner areas are measured from.
  const fine = S / u >= 11 ? 1 : 5, coarse = S / u * 5 >= 26 ? 5 : 10;
  const metres = !grid ? '' : `<g class="pv-grid" aria-hidden="true">${range(x0, x1, fine).map(v => line(X(v), Y(y0), X(v), Y(y1), v % 5 ? '' : ' class="g5"')).join('')}${range(y0, y1, fine).map(v => line(X(x0), Y(v), X(x1), Y(v), v % 5 ? '' : ' class="g5"')).join('')}${range(x0, x1, coarse).map(v => `<text x="${f1(X(v))}" y="${f1(top - 7 * u)}" text-anchor="middle">${v}</text>`).join('')}${range(y0, y1, coarse).map(v => `<text x="${f1(left - 7 * u)}" y="${f1(Y(v) + 4 * u)}" text-anchor="end">${v}</text>`).join('')}</g>`;

  // ---- What stands on the floor: its pictures from above, and the room it takes in metres
  const big = S * k * dpr / u > PPM * 0.56, src = `../img/floor/top${big ? '' : '-s'}.webp?v=${TOP_SHEET[2]}`;
  const picture = (key, x, y) => { const A = TOP[key]; if (!A) return ''; const [sx, sy, w, h, ax, ay] = A, r = S * k / PPM;
    return `<svg class="fv-pic" x="${f2(X(x) - ax * r)}" y="${f2(Y(y) - ay * r)}" width="${f2(w * r)}" height="${f2(h * r)}" viewBox="${sx} ${sy} ${w} ${h}"><image href="${src}" width="${TOP_SHEET[0]}" height="${TOP_SHEET[1]}"/></svg>`; };
  const things = [], byId = new Map(), stand = (key, xs, y, it) => { const b = ART[key].box, t = { key, xs, y, it, room: [xs[0] + b[0] * k, y + b[1] * k, xs.at(-1) + b[2] * k, y + b[3] * k] }; things.push(t); return t; };
  for (const p of layout.props || []) if (ART[p.pic]) stand(p.pic, [p.x], p.y);
  for (const it of items) if (it.x != null) byId.set(it.id, stand(pictureFor(it), lengthsOf(it, k), it.y, it));
  things.sort((a, b) => a.room[0] + a.room[1] - b.room[0] - b.room[1]);        // shadows fall to the right and the front
  const seen = new Set(), issueOf = new Map(issues.filter(i => byId.has(i.subject) && !seen.has(i.subject) && seen.add(i.subject)).map(i => [i.subject, i]));

  // ---- Areas: the floor's inlaid panels, their names at the front, and their sizes where the site drew them itself
  const panels = areas.map(a => `<g class="fv-area${a.kind === 'charging' ? ' chg' : a.kind === 'restricted' ? ' rst' : ''}" data-area="${esc(a.id)}">${rect('fv-panel', a.x, a.y, a.x + a.w, a.y + a.h)}${a.kind === 'restricted' ? rect('pv-hatch', a.x, a.y, a.x + a.w, a.y + a.h) : ''}${rect('fv-inlay', a.x + 0.13 * k, a.y + 0.13 * k, a.x + a.w - 0.13 * k, a.y + a.h - 0.13 * k)}</g>`).join('');
  const taken = [];                                                            // boxes on the drawing that labels keep off
  const titles = areas.map(a => { const em = wideOf(a.id) * 0.92, size = Math.max(13 * u, Math.min(Math.max(16, Math.min(22, wide / 50)) * u, (a.w - 0.7 * k) * S / em, 0.72 * k * S)), x = X(a.x + 0.35 * k), y = Y(a.y + a.h) - 0.34 * k * S;
    taken.push([x, y - size * 0.75, x + em * size, y + size * 0.2]);
    const dims = `${+a.w.toFixed(1)} × ${+a.h.toFixed(1)} m`, dw = wideOf(dims) * 12 * u, dx = X(a.x + a.w - 0.35 * k), show = (layout.own ? !small : grid) && dx - dw > x + em * size + 12 * u;
    if (show) taken.push([dx - dw, y - 10 * u, dx, y + 3 * u]);
    return `<text class="pv-name" x="${f1(x)}" y="${f1(y)}" style="font-size:${f1(size)}px">${esc(a.id)}</text>${show ? `<text class="pv-size" x="${f1(dx)}" y="${f1(y)}" text-anchor="end">${dims}</text>` : ''}`; }).join('');

  // ---- Lanes, painted on the floor under everything: found square by square, clear of the equipment
  const band = Math.max(0.34 * k * S, 7 * u), c = Math.max(0.3 * k, hw / 110), G = { x0, y0, c, nx: Math.ceil(hw / c), ny: Math.ceil(hh / c) }, mid = i => [x0 + (i % G.nx + 0.5) * c, y0 + (Math.floor(i / G.nx) + 0.5) * c];
  const areaBox = areas.map(a => [a.x, a.y, a.x + a.w, a.y + a.h]), tread = new Float64Array(G.nx * G.ny);
  let zone = null, tight = null;
  const words = taken.map(b => grow([x0 - T + (b[0] - left) / S, y0 - T + (b[1] - top) / S, x0 - T + (b[2] - left) / S, y0 - T + (b[3] - top) / S], 0.25 * k)), paved = [];
  const survey = () => { if (zone) return; zone = new Int16Array(G.nx * G.ny); tight = new Uint8Array(G.nx * G.ny); const wide = areaBox.map(b => grow(b, 0.35 * k)), close = areaBox.map(b => grow(b, -0.35 * k)), rooms = things.map(t => grow(t.room, 0.5 * k));
    for (let i = 0; i < zone.length; i++) { const [x, y] = mid(i); zone[i] = areaBox.findIndex(b => within(b, x, y)); tight[i] = rooms.some(r => within(r, x, y)) || wide.some((b, j) => within(b, x, y) && !within(close[j], x, y)) ? 1 : 0; if (words.some(r => within(r, x, y))) tight[i] = 7; } };
  // from and to: items, or for to a rectangle. Returns the line, trimmed where it leaves and where it arrives.
  const lane = (from, to, home) => {
    survey();
    const a = byId.get(from), b = Array.isArray(to) ? null : byId.get(to), into = b ? grow([(b.room[0] + b.room[2]) / 2, (b.room[1] + b.room[3]) / 2, (b.room[0] + b.room[2]) / 2, (b.room[1] + b.room[3]) / 2], c * 0.75) : to;
    const start = [(a.room[0] + a.room[2]) / 2, (a.room[1] + a.room[3]) / 2], blocks = things.filter(t => t !== a && t !== b).map(t => grow(t.room, 0.14 * k));
    const price = Float64Array.from(zone, (z, i) => 1 + (z >= 0 && !home.includes(areas[z].id) ? 2.5 : 0) + 0.6 * tight[i] + tread[i]);
    const way = wayOver(G, start, into, blocks, price);
    if (way) for (const i of way) tread[i] += 0.8;
    const pts = way ? corners(way.map(mid)) : [start, [(into[0] + into[2]) / 2, start[1]], [(into[0] + into[2]) / 2, (into[1] + into[3]) / 2]];
    const out = both(pts, grow(a.room, 0.2 * k), b ? grow(b.room, 0.2 * k) : [0, 0, 0, 0]);
    out.forEach(([x, y], i) => { if (i) { const [p, r] = out[i - 1]; paved.push(grow([X(Math.min(x, p)), Y(Math.min(y, r)), X(Math.max(x, p)), Y(Math.max(y, r))], band / 2)); } });
    return out;
  };
  const track = pts => { const q = pts.map(([x, y]) => [X(x), Y(y)]), R = 0.55 * k * S; let d = `M${f1(q[0][0])} ${f1(q[0][1])}`;
    for (let i = 1; i < q.length - 1; i++) { const [a, b, e] = [q[i - 1], q[i], q[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lb = Math.hypot(e[0] - b[0], e[1] - b[1]), t = Math.min(R, la / 2, lb / 2);
      d += `L${f1(b[0] + (a[0] - b[0]) * t / la)} ${f1(b[1] + (a[1] - b[1]) * t / la)}Q${f1(b[0])} ${f1(b[1])} ${f1(b[0] + (e[0] - b[0]) * t / lb)} ${f1(b[1] + (e[1] - b[1]) * t / lb)}`; }
    return `${d}L${f1(q.at(-1)[0])} ${f1(q.at(-1)[1])}`; };
  // Arrowheads along a line, pointing the way it goes: one at its end, or one every so often, clear of the corners.
  const heads = (pts, gap, s) => { const q = pts.map(([x, y]) => [X(x), Y(y)]), out = [];
    for (let i = 1; i < q.length; i++) { const [a, b] = [q[i - 1], q[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), deg = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI), n = gap ? Math.floor((l - s * 2) / gap) + (l > s * 3 ? 1 : 0) : i === q.length - 1 ? 1 : 0;
      for (let j = 0; j < n; j++) { const t = gap ? (j + 0.5) / n : 1; out.push(`<path d="M${f1(-s * 0.6)} ${f1(-s)}L${f1(s * 0.5)} 0L${f1(-s * 0.6)} ${f1(s)}" transform="translate(${f1(a[0] + (b[0] - a[0]) * t)} ${f1(a[1] + (b[1] - a[1]) * t)}) rotate(${deg})"/>`); } }
    return out.join(''); };
  const said = text => ` role="img" aria-label="${esc(text)}" data-tip="${esc(text)}"`;
  const homeOf = id => byId.get(id)?.it.area;
  const flows = flow.filter(f => byId.has(f.from) && byId.has(f.to)).map(f => { const p = lane(f.from, f.to, [homeOf(f.from), homeOf(f.to)]); return p.length > 1 ? `<g class="pv-flow"${said(f.text)}><path class="pv-band" d="${track(p)}" stroke-width="${f1(band)}"/>${heads(p, 1.5 * k * S + 14 * u, band * 0.3)}</g>` : ''; }).join('');
  const ways = routes.map(r => { const a = areas.findIndex(x => x.id === r.to); if (!byId.has(r.id) || a < 0) return ''; const m = Math.min(0.9 * k, areas[a].w / 3, areas[a].h / 3), p = lane(r.id, grow(areaBox[a], -m), [homeOf(r.id), r.to]);
    return p.length > 1 ? `<g class="pv-route${r.bad ? ' bad' : ''}"${said(r.text)}><path class="pv-band" d="${track(p)}" stroke-width="${f1(band)}"/><path class="pv-way" d="${track(p)}"/>${heads(p, 0, 6.5 * u)}</g>` : ''; }).join('');

  // ---- Robots and machines
  const pales = [], rim = 0.12 * k, layer = t => (t.it.kind === 'machine' ? 'lyr-machines' : 'lyr-robots');
  const drawn = things.map(t => {
    const shown = t.xs.map((x, i) => picture(nth(t.key, i), x, t.y)).join('');
    if (!t.it) return `<g class="fv-prop" aria-hidden="true">${shown}</g>`;
    const { it, room } = t, is = issueOf.get(it.id), a = it.asset || {}, name = names[it.id] || it.id, on = sel === it.id, state = is ? `${SEV_WORD[is.sev]}: ${is.title}` : '';
    const say = `${name}, ${KIND_WORD[it.kind] || it.kind}${a.status ? `, ${a.status}` : ''}${state ? `, ${state}` : ''}`, r = grow(room, rim), pale = isOff(a.status);
    if (pale) pales.push(paler(`pvPale${pales.length}`, X(r[0]), Y(r[1]), (r[2] - r[0]) * S * 1.3, (r[3] - r[1]) * S * 1.4));
    return `<g class="fv-item passet ${layer(t)} pv-${tone[it.id] || 'ok'}${on ? ' sel' : ''}" data-id="${esc(it.id)}" data-in="${esc(it.area)}" data-tip="${esc(name)}${state ? `. ${esc(state)}` : a.status ? `: ${esc(a.status.toLowerCase())}` : ''}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${esc(say)}">${rect('fv-ring', ...grow(r, 0.09 * k), ' rx="4"')}${rect('pv-plate', ...r, ' rx="3"')}<circle class="fv-hit" cx="${f1((X(r[0]) + X(r[2])) / 2)}" cy="${f1((Y(r[1]) + Y(r[3])) / 2)}" r="18"/></g><g class="fv-body ${layer(t)}"${pale ? ` filter="url(#pvPale${pales.length - 1})"` : ''} aria-hidden="true">${shown}</g>`;
  }).join('');
  const box = t => { const r = grow(t.room, rim); return [X(r[0]), Y(r[1]), X(r[2]), Y(r[3])]; };
  // Reach: hatched on the floor under the arm, and its edge again over the equipment.
  const arcs = items.filter(it => reach[it.id] && byId.has(it.id)).map(it => { const at = `cx="${f1(X(it.x))}" cy="${f1(Y(it.y))}" r="${f1(reach[it.id] * k * S)}"`; return [`<circle class="pv-reach" ${at}/>`, `<circle class="pv-edge" ${at}/>`]; });

  // ---- Marks at the corner of what needs someone, and a name for everything where it covers least
  const marked = [...issueOf.values()].map(i => { const t = byId.get(i.subject), b = box(t); return { i, t, x: b[2] - 2 * u, y: b[1] + 2 * u }; });
  const marks = marked.map(m => { taken.push([m.x - 12 * u, m.y - 12 * u, m.x + 12 * u, m.y + 12 * u]); return `<g class="${layer(m.t)}" aria-hidden="true" transform="translate(${f1(m.x)} ${f1(m.y)})"><g class="fv-sc">${MARKS[m.i.sev](0, 0, m.i.sev === 'attn' ? 7.5 : 9)}</g></g>`; }).join('');
  const plates = [...byId.values()].map(t => ({ t, b: box(t) })), others = things.filter(t => !t.it).map(t => [X(t.room[0]), Y(t.room[1]), X(t.room[2]), Y(t.room[3])]), inner = [X(x0), Y(y0), X(x1), Y(y1)];
  // Each name slides along the front or the back of its plate, or stands beside it. What a place costs: what it would
  // cover, and how far it strays from the middle. Names are then placed one after another in a few orders, and the order
  // that costs least in all is kept: the last ones placed get what the first ones left.
  const wants = plates.map(({ t, b }) => {
    const { it } = t, is = issueOf.get(it.id), says = word[it.id], full = String(names[it.id] || it.id).replace(/^[^:]*:\s*/, ''), name = full.charAt(0).toUpperCase() + full.slice(1), more = says ?? is?.title ?? '';
    const w = Math.max(wideOf(name) * 13, wideOf(more) * 12.5 * 0.94) * u + 6 * u, h = (more ? 31 : 17) * u, mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2, g = 2 * u, home = areaBox[areas.findIndex(a => a.id === it.area)];
    const mine = home && [X(home[0]), Y(home[1]), X(home[2]), Y(home[3])], slide = (b[2] - b[0]) / 2 + w * 0.2, share = (r, o) => over(r, o) / (w * h), sum = (r, list) => list.reduce((n, o) => n + share(r, o), 0);
    const spots = [0, -0.25, 0.25, -0.5, 0.5, -0.75, 0.75, -1, 1].flatMap(t => [[mx - w / 2 + t * slide, b[3] + g, 0.08 * Math.abs(t), 'middle'], [mx - w / 2 + t * slide, b[1] - g - h, 0.06 + 0.08 * Math.abs(t), 'middle']]).concat([[b[2] + 2 * g, my - h / 2, 0.1, 'start'], [b[0] - 2 * g - w, my - h / 2, 0.12, 'end']])
      .map(([x, y, base, side]) => { const r = [x, y, x + w, y + h]; return { r, side, cost: base + 3 * plates.reduce((n, p) => n + share(r, p.b), 0) + 2 * sum(r, others) + 9 * sum(r, taken) + 0.9 * sum(r, paved) + (mine ? 1.6 * (1 - share(r, mine)) : 0) + 20 * (1 - share(r, inner)) }; });
    return { t, b, is, says, name, more, area: w * h, spots };
  });
  const lay = order => { let total = 0; const put = new Map();
    for (const v of order) { let best = null; for (const s of v.spots) { let cost = s.cost; for (const o of put.values()) cost += 9 * over(s.r, o.r) / v.area; if (!best || cost < best.cost - 1e-9) best = { ...s, cost }; }
      total += best.cost; if (v.is || best.cost < 1.6) put.set(v, best); }                       // no room for it: its name shows when pointed at
    return { total, put }; };
  const from = [(p, r) => !!r.is - !!p.is || p.b[1] - r.b[1] || p.b[0] - r.b[0], (p, r) => p.b[0] - r.b[0] || p.b[1] - r.b[1], (p, r) => r.b[0] - p.b[0] || p.b[1] - r.b[1], (p, r) => Math.min(...r.spots.map(s => s.cost)) - Math.min(...p.spots.map(s => s.cost))];
  const best = from.map(by => lay([...wants].sort(by))).reduce((p, r) => (r.total < p.total - 1e-6 ? r : p));
  const tags = [...best.put].map(([v, { r, side }]) => { const x = side === 'middle' ? (r[0] + r[2]) / 2 : side === 'start' ? r[0] + 3 * u : r[2] - 3 * u, y = r[1] + 13 * u;
    return `<g class="pv-tag ${layer(v.t)}${v.is && v.says == null ? ` ${v.is.sev}` : ''}" aria-hidden="true" text-anchor="${side}"><text class="pv-who" x="${f1(x)}" y="${f1(y)}">${esc(v.name)}</text>${v.more ? `<text class="pv-why" x="${f1(x)}" y="${f1(y + 14.5 * u)}">${esc(v.more)}</text>` : ''}</g>`; }).join('');
  // Two dotted lines through the one selected, square across the floor, as on the floor in perspective.
  const lances = [...byId.values()].map(t => { const x = X((t.room[0] + t.room[2]) / 2), y = Y((t.room[1] + t.room[3]) / 2); return `<g class="fv-lance${sel === t.it.id ? ' sel' : ''}" data-for="${esc(t.it.id)}">${line(X(x0), y, X(x1), y)}${line(x, Y(y0), x, Y(y1))}</g>`; }).join('');

  // ---- The scale: a round number of metres, near a seventh of the drawing, a stroke for each fifth
  const long = [1, 2, 5, 10, 20, 50].reduce((p, m) => (Math.abs(m * S - W / 7) < Math.abs(p * S - W / 7) ? m : p)), bar = long * S, by = foot + 22 * u, n = items.length;
  const scale = `<g class="pv-scale" aria-hidden="true" transform="translate(${f1(X(x1 + K) - bar)} ${f1(by)})">${[0, 1, 2, 3, 4].map(i => `<rect class="${i % 2 ? 'b' : 'a'}" x="${f1(i * bar / 5)}" y="0" width="${f1(bar / 5)}" height="${f1(4 * u)}"/>`).join('')}<text x="${f1(-7 * u)}" y="${f1(6 * u)}" text-anchor="end">${long} m</text></g>`;
  const t = bay * S / 100;
  return `<svg class="fv planmap pv${small ? ' small' : ''}${grid ? ' gridded' : ''}${off.map(l => ` off-${l}`).join('')}" style="--u:${f2(u)}" viewBox="0 0 ${W} ${f1(H)}" role="group" aria-label="${esc(label)}: ${n} robot${n === 1 ? '' : 's'} and machine${n === 1 ? '' : 's'} in ${areas.length} area${areas.length === 1 ? '' : 's'}${issueOf.size ? `, ${issueOf.size} need${issueOf.size === 1 ? 's' : ''} someone` : ''}. Select one for its details.">
<defs>${tiles('pvTile', [t.toFixed(5), 0, 0, t.toFixed(5), f2(X(x0)), f2(Y(y0))].join(' '))}${hatch('pvHatch')}<linearGradient id="pvLight" x1="0" y1="0" x2="1" y2=".6"><stop offset="0" class="fv-l0"/><stop offset=".55" class="fv-l1"/><stop offset="1" class="fv-l2"/></linearGradient>${[['pvShx', 1, 0], ['pvShy', 0, 1]].map(([id, a, b]) => `<linearGradient id="${id}" x1="0" y1="0" x2="${a}" y2="${b}"><stop offset="0" class="pv-s0"/><stop offset="1" class="pv-s1"/></linearGradient>`).join('')}${pales.join('')}</defs>
<g class="fv-ground">${ground}</g>${metres}<g class="lyr-areas">${panels}</g><g class="lyr-reach">${arcs.map(a => a[0]).join('')}</g><g class="lyr-flow">${flows}</g><g class="lyr-routes">${ways}</g><g class="lyr-areas pv-names">${titles}</g><g class="fv-lances">${lances}</g>${walls}${drawn}<g class="lyr-reach">${arcs.map(a => a[1]).join('')}</g><g class="pv-tags">${tags}</g>${marks}${scale}</svg>`;
}
