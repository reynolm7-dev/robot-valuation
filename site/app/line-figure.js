// The line as a drawn figure (Anatomy iso kit): the robot cells in line order on one shop-floor plate, each with the
// machine its cobot tends, a guard at the back and a stack light whose lit segment is the cell's status this week. A
// conveyor runs along the front and carries parts left to right. The cell the simulation names as the bottleneck has
// its arm drawn lit. Nothing in the drawing is invented: the status, the bottleneck and the readout all come from the
// same analysis and simulation the page prints beside it.
import * as k from './vendor/iso-kit.js';
import { esc } from './api.js';
import { artKit } from './machine-art.js';
import { mark } from './marks.js';

const SP = 150;                                    // cell pitch along the line
const PLATE_H = 10, FOOT_H = 5;
const CONV = { y: 40, d: 18, z: 14 };              // conveyor: front of the cells, rails 14 to 19 up
const PART = 8, PARTS_GAP = 46;

const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const cap = s => s[0].toUpperCase() + s.slice(1);

// made: what the line made, in words, for the plate's readout. A cell's bottleneck is what it does: 'holds the line up'.
export function lineFigure(cells, { made = '', W = 760, H = 300, fig = 'Fig 2', title = 'The line', hint = cells.length > 1 ? 'Select a cell to open it' : 'Select it to open its page', list: withList = true, keys: withKeys = true, caption } = {}) {
  const n = cells.length;
  const cxOf = i => (i - (n - 1) / 2) * SP;
  const PLATE = { x: -n * SP / 2 - 12, y: -68, w: n * SP + 24, d: 150, r: 8 };
  const P = k.fitProjection(
    [...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0), ...cells.map((_, i) => [cxOf(i) - 64, -58, 80]), [cxOf(n - 1) + 66, -58, 52]],
    W, H, { pad: 22, azimuth: 66 });
  const at = p => k.iso(p, P);
  const D = (pts, style) => k.dotsSvg(pts.map(at), style);
  const byDepth = (list, key) => [...list].sort((a, b) => k.depthOf(key(a), P) - k.depthOf(key(b), P));
  const art = artKit(P);

  function plate() {
    const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
    const feet = [...k.corners(PLATE, 24), ...Array.from({ length: n - 1 }, (_, i) => [cxOf(i) + SP / 2, PLATE.y + 24]), ...Array.from({ length: n - 1 }, (_, i) => [cxOf(i) + SP / 2, PLATE.y + PLATE.d - 24])];
    for (const [x, y] of byDepth(feet, ([x, y]) => [x, y, 0])) {
      out.push(S(k.cylinder(x, y, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: 'lo' }));
      out.push(S(k.cylinder(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: 'mid' }));
    }
    out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: 'mid' }));
    const groove = k.insetPlan(PLATE, 5);
    out.push(L(k.planOutline(groove, 0, P), { tone: 'lo' }));
    // walkway lines either side of the conveyor, groove to groove
    for (const y of [CONV.y - 6, CONV.y + CONV.d + 6]) out.push(L(k.lineOnTop([groove.x, y], [groove.x + groove.w, y], 0, P), { tone: 'faint' }));
    const screws = k.corners(PLATE, 11);
    out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(''), { tone: 'lo' }));
    out.push(D(screws.map(([x, y]) => [x, y, 0]), { size: 0.5 }));
    // ruler strip along the front edge: one major tick per 50 units
    const strip = { x: PLATE.x + 24, y: PLATE.y + PLATE.d - 13, w: PLATE.w - 48, d: 6, r: 1 };
    out.push(S(k.slabOf(strip, 0, 0.6, P, 3), { tone: 'lo', crease: 'none' }));
    const ticks = k.topTicks(strip.x + 5, strip.x + strip.w - 5, 5, 10, strip.y + 0.8, 0.6, [1.8, 3.4], P);
    out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
    out.push(D([[strip.x + 2, strip.y + 3, 0.6], [strip.x + strip.w - 2, strip.y + 3, 0.6]], { size: 0.45 }));
    return out.join('');
  }

  function pallet(cx, i, name) {
    const pal = { x: cx - 66, y: -60, w: 132, d: 90, r: 3 };
    const out = [S(k.slabOf(pal, 0, 3, P, 4, 0.6), { tone: 'mid', className: 'lf-pallet' })];
    out.push(L(k.planOutline(k.insetPlan(pal, 3.5), 3, P), { tone: 'faint' }));
    out.push(D(k.corners(pal, 6).map(([x, y]) => [x, y, 3]), { size: 0.45 }));
    const tag = { x: cx - 60, y: 16, w: 34, d: 9, r: 1 };
    out.push(S(k.slabOf(tag, 3, 0.8, P, 3, 0.3), { tone: 'mid', crease: 'none' }));
    out.push(D([[tag.x + 2.2, tag.y + 4.5, 3.8], [tag.x + tag.w - 2.2, tag.y + 4.5, 3.8]], { size: 0.38 }));
    const short = (name.split(':')[0] || `Cell ${i + 1}`).slice(0, 10);
    out.push(k.faceTextSvg(k.topMatrix([tag.x + tag.w / 2, tag.y + 5.8], 3.8, P, 'x'), short, { size: 3.6, tone: 'hi', anchor: 'middle' }));
    return out.join('');
  }

  function guard(cx) {
    const out = [];
    const x0 = cx - 60, x1 = cx + 60, y = -57;
    out.push(S(k.slabOf({ x: x0, y: y + 0.5, w: x1 - x0, d: 1.4, r: 0 }, 6, 37, P, 1), { tone: 'lo', crease: 'none' }));
    // mesh wires on the panel's front face, rail to rail
    const face = y + 1.9, mesh = [];
    for (let x = x0 + 5; x < x1 - 2; x += 5) mesh.push(k.segment([x, face, 6], [x, face, 43], P));
    out.push(L(mesh.join(''), { tone: 'faint' }));
    for (const z of [3, 43]) out.push(S(k.slabOf({ x: x0, y, w: x1 - x0, d: 2.4, r: 0.4 }, z, 3, P, 2, 0.3), { tone: 'mid' }));
    for (const x of [x0 - 4, x1]) {
      out.push(S(k.slabOf({ x, y: y - 0.8, w: 4, d: 4, r: 0.6 }, 3, 47, P, 2, 0.4), { tone: 'mid' }));
      out.push(D([[x + 2, y + 1.2, 50]], { size: 0.4 }));
    }
    return out.join('');
  }







  function bench(cx) {
    const out = [];
    const top = { x: cx - 56, y: -48, w: 62, d: 32, r: 1.5 };
    const legs = byDepth(k.corners(top, 3), ([x, y]) => [x, y, 0]);
    for (const [x, y] of legs) out.push(S(k.cylinder(x, y, 1.6, 3, 21, P, 14), { tone: 'mid', crease: 'none' }));
    out.push(S(k.slabOf(k.insetPlan(top, 1), 9, 2, P, 2), { tone: 'lo' }));
    out.push(S(k.slabOf({ x: cx - 46, y: -42, w: 20, d: 16, r: 1 }, 11, 9, P, 2, 0.5), { tone: 'mid' }));   // tote on the shelf
    out.push(S(k.slabOf(top, 24, 3, P, 2, 0.5), { tone: 'mid' }));
    // part trays, two parts in each
    for (const [tx, ty] of byDepth([[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], ([a, b]) => [cx - 52 + a * 18, top.y + 4 + b * 13, 27])) {
      const x = cx - 52 + tx * 18, y = top.y + 4 + ty * 13;
      out.push(S(k.slabOf({ x, y, w: 15, d: 10, r: 1 }, 27, 2.4, P, 2, 0.3), { tone: 'lo' }));
      for (const px of [x + 4.5, x + 10.5]) out.push(S(k.cylinder(px, y + 5, 2, 29.4, 1.4, P, 16), { tone: 'mid', crease: 'none' }));
    }
    // deburr spindle on a post at the back right of the top
    out.push(S(k.cylinder(cx - 2, -42, 2, 27, 12, P, 16), { tone: 'mid', crease: 'none' }));
    out.push(S(k.cylinder(cx - 2, -42, 4.4, 39, 6, P, 24, 0.5), { tone: 'mid' }));
    out.push(L(k.knurl(cx - 2, -42, 4.4, 40, 44, 16, P), { tone: 'faint' }));
    return out.join('');
  }

  function table(cx) {
    const out = [];
    const body = { x: cx - 56, y: -48, w: 58, d: 32, r: 2 };
    out.push(S(k.slabOf(body, 3, 26, P, 3, 0.8), { tone: 'mid', inner: L(k.sideSeam(body, 20, P), { tone: 'faint' }) }));
    out.push(L(k.planOutline(k.insetPlan(body, 5), 29, P), { tone: 'lo' }));
    return out.join('');
  }

  // The tool on the robot's wrist: fingers for machine tending, a vacuum head for packing, a foam pad for palletising,
  // a swan-neck MIG torch for welding.
  function tool(wx, ry, kind) {
    if (kind === 'vacuum') return S(k.cylinder(wx, ry, 3, 45, 3, P, 24), { tone: 'mid' })
      + S(k.slabOf({ x: wx - 6, y: ry - 4, w: 12, d: 8, r: 1 }, 42, 3, P, 2, 0.3), { tone: 'mid' })
      + [[-3.6, -1.8], [0, -1.8], [3.6, -1.8], [-3.6, 1.8], [0, 1.8], [3.6, 1.8]].map(([dx, dy]) => [wx + dx, ry + dy]).sort((a, b) => k.depthOf([...a, 0], P) - k.depthOf([...b, 0], P))
        .map(([x, y]) => S(k.cylinder(x, y, 1.3, 39.4, 2.6, P, 16), { tone: 'lo', crease: 'none' })).join('');
    if (kind === 'pad') return S(k.cylinder(wx, ry, 3, 45, 3, P, 24), { tone: 'mid' })
      + S(k.slabOf({ x: wx - 8, y: ry - 6, w: 16, d: 12, r: 1 }, 40, 5, P, 2, 0.4), { tone: 'mid', inner: L(k.sideSeam({ x: wx - 8, y: ry - 6, w: 16, d: 12, r: 1 }, 41.4, P), { tone: 'faint' }) })
      + S(k.slabOf({ x: wx - 7.4, y: ry - 5.4, w: 14.8, d: 10.8, r: 0.6 }, 38.4, 1.6, P, 1), { tone: 'lo', crease: 'none' });
    if (kind === 'torch') {
      const neck = [[wx, ry, 48], [wx, ry, 44], [wx - 0.6, ry, 41], [wx - 2.6, ry, 37.6], [wx - 4.2, ry, 35.4]];
      return S(k.cylinder(wx, ry, 2.2, 43.6, 4.4, P, 20), { tone: 'mid' })
        + art.hose(neck, 0.9, 'mid')
        + art.turned([wx - 4.2, ry, 35.4], [-0.55, 0, -0.84], [[0, 1.3], [2.8, 1.3], [3.6, 0.9]], 'mid', { steps: 16 })
        + `<circle class="lf-arc" cx="${at([wx - 6.3, ry, 32.4])[0].toFixed(1)}" cy="${at([wx - 6.3, ry, 32.4])[1].toFixed(1)}" r="1.6"/>`;
    }
    return S(k.cylinder(wx, ry, 3, 48, 3, P, 24), { tone: 'mid' })
      + [wx - 3.2, wx + 1.6].map(fx => S(k.slabOf({ x: fx, y: ry - 2.6, w: 1.6, d: 5.2, r: 0.3 }, 41, 7, P, 1), { tone: 'mid', crease: 'none' })).join('');
  }

  function cobot(cx, lit, kind = 'fingers', socket = null) {
    const rx = cx + 30, ry = -6, out = [];
    const ped = { x: rx - 10, y: ry - 10, w: 20, d: 20, r: 2 };
    out.push(`<path class="iso-halo" d="${k.haloOf(ped, 3, 0.1, P)}" style="filter:blur(3px)"/>`);
    out.push(S(k.slabOf(ped, 3, 11, P, 3, 0.6), { tone: 'mid' }));
    out.push(D(k.corners(ped, 3).map(([x, y]) => [x, y, 14]), { size: 0.45 }));
    out.push(S(k.cylinder(rx, ry, 8, 14, 6, P, 32, 0.6), { tone: 'mid' }));
    out.push(S(k.cylinder(rx, ry, 6.5, 20, 8, P, 32, 0.6), { tone: 'hi', lit }));
    out.push(S(k.slabOf({ x: rx - 3.5, y: ry - 3.5, w: 7, d: 7, r: 2 }, 28, 30, P, 3, 0.4), { tone: 'hi', lit, crease: 'none' }));
    // wrist, flange and gripper hang below the forearm's far end
    const wx = rx - 36;
    out.push(S(k.cylinder(wx, ry, 3.4, 51, 8, P, 24, 0.4), { tone: 'hi', lit }));
    out.push(tool(wx, ry, kind));
    // the torch hose runs from the feeder's socket, up over the cell, down the forearm to the torch body
    if (socket) out.push(art.hose([socket, [socket[0], socket[1] + 3, socket[2] + 6], [cx - 20, -14, 62], [wx + 8, ry - 4, 60], [wx + 2.6, ry - 2.6, 46]], 1.1, 'lo'));
    out.push(S(k.slabOf({ x: wx - 2, y: ry - 3, w: rx - wx + 5, d: 6, r: 2.4 }, 59, 5.5, P, 3, 0.4), { tone: 'hi', lit, crease: 'none' }));
    out.push(S(k.cylinder(rx, ry, 4.8, 58, 7.5, P, 28, 0.4), { tone: 'hi', lit }));
    out.push(D([[rx, ry, 65.5]], { size: 0.55, tone: 'hi' }));
    return out.join('');
  }

  function andon(cx, level) {
    const x = cx + 56, y = 18, out = [];
    out.push(S(k.cylinder(x, y, 2.6, 3, 2, P, 20), { tone: 'mid' }));
    out.push(S(k.cylinder(x, y, 1, 5, 29, P, 12), { tone: 'mid', crease: 'none' }));
    const segs = [['ok', 34], ['watch', 38.2], ['act', 42.4]];
    for (const [name, z] of segs) out.push(S(k.cylinder(x, y, 2.7, z, 4, P, 24), { tone: 'mid', className: `lf-seg${name === level ? ` lf-on lf-${name}` : ''}` }));
    out.push(S(k.cylinder(x, y, 2.3, 46.6, 1.4, P, 24), { tone: 'mid' }));
    return out.join('');
  }

  function conveyor() {
    const x0 = PLATE.x + 10, x1 = PLATE.x + PLATE.w - 26, out = [], legs = [];
    for (let x = x0 + 8; x <= x1 - 4; x += (x1 - x0 - 12) / Math.max(1, Math.round((x1 - x0) / 90))) legs.push(x);
    for (const x of legs) for (const y of [CONV.y + 1.5, CONV.y + CONV.d - 1.5]) out.push(S(k.cylinder(x, y, 1.5, 0, CONV.z, P, 12), { tone: 'mid', crease: 'none' }));
    out.push(S(k.slabOf({ x: x0, y: CONV.y + 3, w: x1 - x0, d: CONV.d - 6, r: 0 }, CONV.z, 2.6, P, 1), { tone: 'lo', crease: 'none' }));
    out.push(S(k.slabOf({ x: x0, y: CONV.y, w: x1 - x0, d: 3, r: 0.5 }, CONV.z, 5, P, 2, 0.3), { tone: 'mid' }));
    const rollers = [];
    for (let x = x0 + 4; x < x1 - 2; x += 7) rollers.push(k.lineOnTop([x, CONV.y + 3], [x, CONV.y + CONV.d - 3], CONV.z + 2.6, P));
    out.push(L(rollers.join(''), { tone: 'lo' }));
    // the parts: built at the start of the belt and moved along x by the page
    const part = { x: x0 + 2, y: CONV.y + CONV.d / 2 - PART / 2, w: PART, d: PART, r: 1 };
    const count = Math.ceil((x1 - x0) / PARTS_GAP);
    for (let i = 0; i < count; i++) out.push(`<g class="lf-part" data-i="${i}" transform="${k.translateAlong(P, [i * PARTS_GAP, 0, 0])}">${S(k.slabOf(part, CONV.z + 2.6, 5, P, 2, 0.4), { tone: 'hi' })}</g>`);
    const front = { x: x0, y: CONV.y + CONV.d - 3, w: x1 - x0, d: 3, r: 0.5 };
    out.push(S(k.slabOf(front, CONV.z, 5, P, 2, 0.3), { tone: 'mid' }));
    out.push(D(legs.map(x => [x, front.y + 3, CONV.z + 2.5]).map(([x, y, z]) => [x, y, z]), { size: 0.45 }));
    // drive at the outfeed end: gearbox and motor
    out.push(S(k.slabOf({ x: x1, y: CONV.y - 1, w: 10, d: CONV.d + 2, r: 1 }, 6, 14, P, 2, 0.5), { tone: 'mid' }));
    out.push(S(k.cylinder(x1 + 5, CONV.y + CONV.d + 5, 4, 8, 9, P, 24, 0.5), { tone: 'mid' }));
    out.push(L(k.knurl(x1 + 5, CONV.y + CONV.d + 5, 4, 9, 16, 14, P), { tone: 'faint' }));
    return { svg: out.join(''), x0, x1, span: count * PARTS_GAP };
  }

  const draw = { lathe: cx => art.lathe(cx), mill: cx => art.mill(cx), bench, table,
    casepacker: cx => art.casePacker(cx), palletcell: cx => art.palletCell(cx), weldcell: cx => (weld = art.weldCell(cx)).svg };
  const TOOL = { casepacker: 'vacuum', palletcell: 'pad', weldcell: 'torch' };
  let weld = null;
  const order = byDepth(cells.map((c, i) => ({ c, i })), ({ i }) => [cxOf(i), 0, 0]);
  const body = [`<g class="lf-step">${plate()}</g>`];
  for (const { c, i } of order) {
    const cx = cxOf(i);
    // each piece in its own group, in painter's order, so a page can assemble the cell piece by piece
    const step = svg => `<g class="lf-step">${svg}</g>`;
    body.push(`<a class="lf-cell lv-${c.level}${c.lens !== undefined ? ` ln ln-${c.lens ?? 'none'}` : ''}" href="${esc(c.href)}" aria-label="${esc(`${c.name}. ${c.note}${c.bottleneck ? `. ${cap(c.bottleneck)}` : ''}`)}">`
      + step(pallet(cx, i, c.name)) + step(guard(cx)) + step((draw[c.kind] || table)(cx)) + step(cobot(cx, !!(c.bottleneck || c.lit), TOOL[c.kind], c.kind === 'weldcell' ? weld?.socket : null)) + step(andon(cx, c.level)) + '</a>');
  }
  const belt = conveyor();
  body.push(`<g class="lf-step">${belt.svg}</g>`);

  const bn = cells.find(c => c.bottleneck);
  const label = `The line drawn as ${n} robot cells on one floor plate, in line order, with a conveyor carrying parts left to right in front. `
    + cells.map(c => `${c.name}: ${c.note}${c.bottleneck ? `, ${c.bottleneck}` : ''}.`).join(' ');
  const svg = k.figureSvg({ width: W, height: H, label, body }).replace('role="img"', 'role="group"');   // its stations are links
  const readout = made;
  const keys = !withKeys ? [] : [
    ...(bn ? [{ mark: 'lit', label: `Lit arm: ${bn.say || bn.name} ${bn.bottleneck}` }] : []),
    { mark: 'watch', label: 'Stack light middle: watch' },
    { mark: 'act', label: 'Stack light top: act now' },
  ];
  const list = `<ol class="lf-list">${cells.map(c => `<li><a class="lv-${c.level}" href="${esc(c.href)}">${mark(c.level)}<b>${esc(c.name)}</b><span class="muted">${esc(c.note)}</span>${c.bottleneck ? `<span class="lf-bn">${cap(c.bottleneck)}</span>` : ''}</a></li>`).join('')}</ol>`;
  const html = k.plateHtml({ fig, title, hint, readout, keys, caption, body: `<div class="iso-stage lf-stage">${svg}</div>` });
  return { html: `<div class="iso lf">${html}${withList ? list : ''}</div>`, mount: root => mountLine(root, P, belt) };
}

function mountLine(root, P, belt) {
  const svg = root?.querySelector('.lf-stage svg'); if (!svg) return;
  const parts = [...svg.querySelectorAll('.lf-part')];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const speed = 9;                                  // units a second: calm, for showing direction only
  let frame = 0, last = 0, shift = 0, visible = false;
  function tick(t) {
    if (!svg.isConnected) return;
    const dt = last ? Math.min((t - last) / 1000, 1 / 20) : 0; last = t;
    shift = (shift + dt * speed) % PARTS_GAP;
    parts.forEach((el, i) => {
      const along = (i * PARTS_GAP + shift) % belt.span;
      const room = belt.x1 - belt.x0 - PART - 4;
      el.setAttribute('transform', k.translateAlong(P, [Math.min(along, room), 0, 0]));
      el.style.opacity = along > room ? '0' : along < 6 ? String(along / 6) : along > room - 6 ? String((room - along) / 6) : '1';
    });
    frame = visible ? requestAnimationFrame(tick) : 0;
  }
  new IntersectionObserver(e => { visible = e[e.length - 1].isIntersecting; if (visible && !frame) { last = 0; frame = requestAnimationFrame(tick); } }).observe(svg);
}
