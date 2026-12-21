// The machines beside the robots, drawn with the Anatomy iso kit so each one reads as the real thing: a case packer
// with its erector and product lanes, a robot palletising cell with an interlocked pallet load, a weld cell with its
// positioner, power source, wire feeder and gas bottle, a roller conveyor and a layer palletiser. Each drawing is one
// function of a cell's centre `cx` on the line figure's floor plate (x along the line, y toward the viewer, z up), so
// the same geometry draws the cell on the Line drawing and, fitted on its own, the large figure on a machine's page.
// The camera looks from +x and +y, so the front (+y) and right (+x) faces are the ones seen; parts are painted far
// to near, bottom to top.
import * as k from './vendor/iso-kit.js';
import * as G from './vendor/lathe.js';
import { tubePieces, tubeSvg } from './vendor/tube.js';

export function artKit(P) {
  const at = p => k.iso(p, P);
  const S = (paths, style) => k.solidSvg(paths, style);
  const L = (d, style) => k.lineSvg(d, style);
  const D = (pts, style) => k.dotsSvg(pts.map(at), style);
  const seg = (a, b) => k.segment(a, b, P);
  const box = (x, y, w, d, z, h, tone = 'mid', { r = 0.6, bevel = 0.3, steps = 2, ...style } = {}) =>
    S(k.slabOf({ x, y, w, d, r }, z, h, P, steps, bevel), { tone, ...style });
  const vcyl = (x, y, r, z, h, tone = 'mid', { bevel = 0, steps = Math.max(14, Math.round(r * 6)), ...style } = {}) =>
    S(k.cylinder(x, y, r, z, h, P, steps, bevel), { tone, ...style });
  // A round part on any axis: from o along a, a meridian of [s, r] knots (s along the axis).
  const turned = (o, a, meridian, tone = 'mid', { steps, ...style } = {}) =>
    S(G.lathe(meridian, G.frameAlong(o, a), P, steps ? { steps } : {}), { tone, ...style });
  const rod = (o, a, r, len, tone = 'mid', style) => turned(o, a, [[0, r], [len, r]], tone, style);
  // A bar of w by h section from o along a for len.
  const bar = (o, a, w, h, len, tone = 'mid', style = {}) =>
    S(G.prismOf(G.frameAlong(o, a), [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], 0, len, P), { tone, ...style });
  const hose = (pts, r, tone = 'mid', opts = {}) =>
    tubePieces(pts, r, P, { spacing: Math.max(0.5, Math.min(1.4, r)), ...opts }).map(p => tubeSvg(p, { tone })).join('');
  const face = (pts, style) => L(k.pathOf(pts.map(at), true), style);
  const fill = (pts, cls) => `<path class="${cls}" d="${k.pathOf(pts.map(at), true)}"/>`;
  const depth = p => k.depthOf(p, P);
  const byDepth = (list, key) => [...list].sort((a, b) => depth(key(a)) - depth(key(b)));
  // A window on a +y face: glass, frame, two glare strokes running frame to frame.
  const windowY = (fy, x0, x1, z0, z1) => fill([[x0, fy, z0], [x1, fy, z0], [x1, fy, z1], [x0, fy, z1]], 'lf-glass')
    + face([[x0, fy, z0], [x1, fy, z0], [x1, fy, z1], [x0, fy, z1]], { tone: 'mid' })
    + L(seg([x0 + 2, fy, z0], [x0 + 6, fy, z1]) + seg([x0 + 5, fy, z0], [x0 + 9, fy, z1]), { tone: 'faint' });
  // A window on a +x face.
  const windowX = (fx, y0, y1, z0, z1) => fill([[fx, y0, z0], [fx, y1, z0], [fx, y1, z1], [fx, y0, z1]], 'lf-glass')
    + face([[fx, y0, z0], [fx, y1, z0], [fx, y1, z1], [fx, y0, z1]], { tone: 'mid' })
    + L(seg([fx, y0 + 2, z0], [fx, y0 + 5, z1]) + seg([fx, y0 + 4.5, z0], [fx, y0 + 7.5, z1]), { tone: 'faint' });
  // An open cardboard case: walls, four flaps standing out from the top edges, a tape seam down the bottom.
  function openCase(x, y, w, d, z, h, { fill: items = '' } = {}) {
    const t = 0.6, out = [];
    out.push(box(x, y, w, d, z, h, 'hi', { r: 0.3, bevel: 0.2, inner: L(k.sideSeam({ x, y, w, d, r: 0.3 }, z + h - 0.8, P), { tone: 'faint' }) }));
    out.push(fill([[x + t, y + t, z + h], [x + w - t, y + t, z + h], [x + w - t, y + d - t, z + h], [x + t, y + d - t, z + h]], 'iso-fill'));
    out.push(S(k.slabOf({ x: x + t, y: y + t, w: w - 2 * t, d: d - 2 * t, r: 0 }, z + 1.5, 0.01, P, 1), { tone: 'lo', crease: 'none' }));
    out.push(items);
    // back and left flaps lean out behind, front and right flaps in front
    const fh = d * 0.45, fw = w * 0.45;
    out.push(S(G.prismOf(G.frameOf([x, y, z + h], [0, 0, 1], [1, 0, 0], [0, -0.6, 0.8]), [[0, 0], [w, 0], [w, 0.5], [0, 0.5]], 0, fh, P), { tone: 'hi', crease: 'none' }));
    out.push(S(G.prismOf(G.frameOf([x, y, z + h], [0, 0, 1], [0, 1, 0], [-0.6, 0, 0.8]), [[0, 0], [d, 0], [d, 0.5], [0, 0.5]], 0, fw, P), { tone: 'hi', crease: 'none' }));
    out.push(L(k.planOutline({ x: x + t, y: y + t, w: w - 2 * t, d: d - 2 * t, r: 0 }, z + h, P), { tone: 'lo' }));
    return { back: out.join(''), front: S(G.prismOf(G.frameOf([x, y + d, z + h], [0, 0, 1], [1, 0, 0], [0, 0.6, 0.8]), [[0, -0.5], [w, -0.5], [w, 0], [0, 0]], 0, fh, P), { tone: 'hi', crease: 'none' })
      + S(G.prismOf(G.frameOf([x + w, y, z + h], [0, 0, 1], [0, 1, 0], [0.6, 0, 0.8]), [[0, -0.5], [d, -0.5], [d, 0], [0, 0]], 0, fw, P), { tone: 'hi', crease: 'none' }) };
  }
  // A closed case: tape along the top, a seam round the sides.
  function closedCase(x, y, w, d, z, h, along = 'x') {
    const tape = along === 'x' ? k.lineOnTop([x + 0.6, y + d / 2], [x + w - 0.6, y + d / 2], z + h, P) : k.lineOnTop([x + w / 2, y + 0.6], [x + w / 2, y + d - 0.6], z + h, P);
    return box(x, y, w, d, z, h, 'hi', { r: 0.4, bevel: 0.25, inner: L(tape, { tone: 'lo' }) });
  }
  // A roller conveyor bed along x or y: side frames, rollers across, legs with feet, the drive at its far end.
  function rollerBed({ x, y, len, width, z, along = 'x', legs = 2, pitch = 4.2, drive = false }) {
    const out = [], ax = along === 'x' ? [1, 0, 0] : [0, 1, 0], acr = along === 'x' ? [0, 1, 0] : [1, 0, 0];
    const P0 = (s, c, zz) => along === 'x' ? [x + s, y + c, zz] : [x + c, y + s, zz];
    const legAt = Array.from({ length: legs }, (_, i) => 3 + i * (len - 6) / Math.max(1, legs - 1));
    // legs and their cross ties, far side first
    for (const c of [1.2, width - 1.2]) for (const s of legAt) {
      const [lx, ly] = P0(s, c, 0);
      out.push(vcyl(lx, ly, 1.5, 0, 1, 'lo'), box(lx - 0.9, ly - 0.9, 1.8, 1.8, 1, z - 3.4, 'mid', { r: 0.2, bevel: 0.15, crease: 'none' }));
    }
    for (const s of legAt) out.push(bar(P0(s, 1.2, z * 0.35), acr, 1.2, 1.2, width - 2.4, 'lo'));
    if (drive) {
      const [mx, my] = P0(len - 8, width + 0.2, 0);
      const bracket = along === 'x' ? [mx - 4, my - 0.8, 8, 1.2] : [mx - 0.8, my - 4, 1.2, 8];
      out.push(box(...bracket, z - 11, 7.6, 'lo', { r: 0.3 }));
      out.push(rod([mx, my, z - 6], acr, 2.8, 7, 'mid'), turned([mx, my, z - 6], acr, [[7, 3.4], [8.5, 3.4]], 'mid'));
      out.push(box(mx - 2, my + 7, 4, 3, z - 9, 3, 'mid', { r: 0.4 }));
      out.push(L(G.ribsOf(G.frameAlong([mx, my, z - 6], acr), 0.5, 6.5, 2.8, 14, P, { seams: true }), { tone: 'faint' }));
    }
    // rollers between the frames
    const rollers = [];
    for (let s = 2; s < len - 1; s += pitch) rollers.push(s);
    out.push(box(...(along === 'x' ? [x, y, len, 1.4] : [x, y, 1.4, len]), z - 3.4, 3.4, 'mid', { r: 0.2, bevel: 0.15 }));
    for (const s of byDepth(rollers, s => P0(s, width / 2, z))) out.push(rod(P0(s, 1.4, z - 1.4), acr, 1.2, width - 2.8, 'lo', { crease: 'none' }));
    const near = along === 'x' ? [x, y + width - 1.4, len, 1.4] : [x + width - 1.4, y, 1.4, len];
    out.push(box(...near, z - 3.4, 3.4, 'mid', { r: 0.2, bevel: 0.15, inner: L(rollers.map(s => k.segment(P0(s, width, z - 1.4), P0(s, width, z - 1.4), P)).join(''), { tone: 'faint' }) }));
    out.push(D(legAt.map(s => P0(s, width, z - 2.6)), { size: 0.4 }));
    out.push(D(rollers.map(s => P0(s, width, z - 1.4)), { size: 0.32, tone: 'lo' }));
    return out.join('');
  }
  // A swing-out operator panel on a post: screen, e-stop, two buttons.
  function hmi(x, y, z, faceY = true) {
    const out = [vcyl(x, y, 0.8, z - 10, 10, 'mid', { crease: 'none' })];
    if (faceY) {
      out.push(box(x - 4, y - 1.4, 8, 2.8, z, 7, 'mid', { r: 0.5, bevel: 0.3 }));
      out.push(fill([[x - 3, y + 1.4, z + 2.2], [x + 1.6, y + 1.4, z + 2.2], [x + 1.6, y + 1.4, z + 6], [x - 3, y + 1.4, z + 6]], 'lf-glass'));
      out.push(face([[x - 3, y + 1.4, z + 2.2], [x + 1.6, y + 1.4, z + 2.2], [x + 1.6, y + 1.4, z + 6], [x - 3, y + 1.4, z + 6]], { tone: 'lo' }));
      out.push(L(seg([x - 2.4, y + 1.4, z + 5], [x + 0.6, y + 1.4, z + 5]) + seg([x - 2.4, y + 1.4, z + 4], [x, y + 1.4, z + 4]), { tone: 'faint', free: true }));
      out.push(D([[x + 2.8, y + 1.4, z + 5.2], [x + 2.8, y + 1.4, z + 3.4]], { size: 0.45 }), D([[x + 2.8, y + 1.4, z + 1.4]], { size: 0.7, tone: 'hi', className: 'lf-estop' }));
    } else {
      out.push(box(x - 1.4, y - 4, 2.8, 8, z, 7, 'mid', { r: 0.5, bevel: 0.3 }));
      out.push(fill([[x + 1.4, y - 3, z + 2.2], [x + 1.4, y + 1.6, z + 2.2], [x + 1.4, y + 1.6, z + 6], [x + 1.4, y - 3, z + 6]], 'lf-glass'));
      out.push(face([[x + 1.4, y - 3, z + 2.2], [x + 1.4, y + 1.6, z + 2.2], [x + 1.4, y + 1.6, z + 6], [x + 1.4, y - 3, z + 6]], { tone: 'lo' }));
      out.push(D([[x + 1.4, y + 2.8, z + 5.2], [x + 1.4, y + 2.8, z + 3.4]], { size: 0.45 }), D([[x + 1.4, y + 2.8, z + 1.4]], { size: 0.7, tone: 'hi' }));
    }
    return out.join('');
  }

  // ---- Case packer: a case erector folds blanks off its magazine into cases that ride out on a roller bed under the
  // robot; bottles queue in two lanes on the left, against a stop, for the robot to pick and pack.
  function casePacker(cx) {
    const out = [];
    // product lanes: a belt bed along y with lane guides on posts, bottles queued to the front stop
    const lx = cx - 60, ly = -52, lw = 24, ll = 52, lz = 18;
    out.push(rollerBed({ x: lx, y: ly, len: ll, width: lw, z: lz, along: 'y', legs: 3, pitch: 3.2 }));
    const guides = [lx + 1.6, lx + lw / 2, lx + lw - 1.6];
    for (const gx of guides) for (const gy of [ly + 6, ly + ll - 6]) out.push(vcyl(gx, gy, 0.5, lz, 6, 'mid', { crease: 'none' }));
    const bottles = [];
    for (const lane of [0, 1]) for (let i = 0; i < 9; i++) bottles.push([lx + 1.6 + lw / 4 + lane * lw / 2, ly + ll - 4.2 - i * 5.3]);
    for (const [bx, by] of byDepth(bottles, ([bx, by]) => [bx, by, lz])) {
      out.push(turned([bx, by, lz], [0, 0, 1], [[0, 2.4], [5.4, 2.4], [6.6, 1.9, 1], [7.4, 1.0, 1], [9, 1.0], [9, 1.25], [10, 1.25]], 'hi', { steps: 22 }));
    }
    for (const gx of guides) out.push(bar([gx, ly + 2, lz + 4.6], [0, 1, 0], 0.7, 1.2, ll - 4, 'mid'));
    // front stop plate with its sensor
    out.push(box(lx, ly + ll - 1, lw, 1.2, lz, 8, 'mid', { r: 0.2, bevel: 0.15 }));
    out.push(D([[lx + lw - 3, ly + ll + 0.2, lz + 5.5]], { size: 0.55, tone: 'hi' }), L(k.ring(lx + lw - 3, ly + ll + 0.2, 1.2, lz + 5.5, P, 14), { tone: 'lo' }));

    // case erector at the back right: plinth, cabinet, blank magazine on top, outfeed opening in its front
    const ex = cx - 30, ey = -55, ew = 38, ed = 22;
    out.push(box(ex, ey, ew, ed, 3, 3, 'lo', { r: 1.2, steps: 3, bevel: 0.4 }));
    const cab = { x: ex + 1, y: ey + 1, w: ew - 2, d: ed - 2, r: 1 };
    out.push(S(k.slabOf(cab, 6, 34, P, 3, 0.6), { tone: 'mid', inner: L(k.sideSeam(cab, 24, P) + k.sideSeam(cab, 10, P), { tone: 'faint' }) }));
    const fy = cab.y + cab.d;
    // outfeed opening: a dark recess with its side walls
    out.push(fill([[cx - 18, fy, 16], [cx + 4, fy, 16], [cx + 4, fy, 32], [cx - 18, fy, 32]], 'lf-dark'));
    out.push(face([[cx - 18, fy, 16], [cx + 4, fy, 16], [cx + 4, fy, 32], [cx - 18, fy, 32]], { tone: 'mid' }));
    out.push(L(seg([cx - 18, fy, 32], [cx - 16, fy - 2, 30]) + seg([cx - 16, fy - 2, 30], [cx - 16, fy - 2, 16]), { tone: 'faint' }));
    out.push(windowY(fy, ex + 3, ex + 10, 14, 34));
    out.push(D([[ex + 2, fy, 12], [ex + 2, fy, 36], [cx + 6, fy, 12], [cx + 6, fy, 36]], { size: 0.4 }));
    // right face: louvre slots, one closed slot each
    const rx = cab.x + cab.w;
    for (let z = 14; z <= 22; z += 2.6) out.push(face([[rx, ey + 6, z], [rx, ey + 14, z], [rx, ey + 14, z + 1], [rx, ey + 6, z + 1]], { tone: 'lo' }));
    // roof: magazine rails and a stack of flat blanks
    out.push(box(ex + 3, ey + 3, ew - 14, ed - 6, 40, 1.2, 'lo', { r: 0.4 }));
    for (let i = 0; i < 9; i++) out.push(box(ex + 4, ey + 4, ew - 16, ed - 8, 41.2 + i * 0.85, 0.7, 'hi', { r: 0.2, bevel: 0, steps: 1, crease: 'none' }));
    for (const [px, py] of byDepth(k.corners({ x: ex + 3, y: ey + 3, w: ew - 14, d: ed - 6 }, 0.6), ([px, py]) => [px, py, 41])) out.push(vcyl(px, py, 0.6, 41.2, 10, 'mid', { crease: 'none' }));
    // vacuum pick arm on the roof beside the magazine
    out.push(box(ex + ew - 10, ey + 6, 7, 10, 40, 6, 'mid', { r: 0.6, bevel: 0.3 }));
    out.push(rod([ex + ew - 6.5, ey + 11, 46], [0, 0, 1], 1.1, 6, 'mid'));
    out.push(D(k.corners({ x: ex + ew - 10, y: ey + 6, w: 7, d: 10 }, 1.2).map(([a, b]) => [a, b, 46]), { size: 0.35 }));

    // case conveyor out of the erector, toward the robot, with an open case under the gripper and one behind it
    const bx = cx - 18, bw = 22, by = fy - 2, bl = 22, bz = 16;
    out.push(rollerBed({ x: bx, y: by, len: bl, width: bw, z: bz, along: 'y', legs: 2, pitch: 3.4 }));
    const back = openCase(bx + 3, by + 1.2, 16, 9, bz, 10);
    out.push(back.back, back.front);
    const prod = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) prod.push([bx + 6.2 + i * 4.6, by + 13.6 + j * 4.2]);
    const items = byDepth(prod, ([a, b]) => [a, b, bz + 1.5]).map(([a, b]) => turned([a, b, bz + 1.5], [0, 0, 1], [[0, 1.8], [7.5, 1.8], [8.5, 1.2, 1], [9.4, 0.8]], 'hi', { steps: 18 })).join('');
    const front = openCase(bx + 3, by + 11.2, 16, 9, bz, 10, { fill: items });
    out.push(front.back, front.front);
    // side guides along the bed
    for (const gx of [bx + 1.6, bx + bw - 1.6]) out.push(bar([gx, by, bz + 5], [0, 1, 0], 0.6, 1, bl, 'mid'));
    out.push(hmi(cx + 10, -24, 30, false));
    return out.join('');
  }

  // ---- Robot palletising cell: a pallet on the floor taking an interlocked load of cases, a slip sheet between
  // layers, light-curtain posts guarding the bay, a sheet magazine at the back and the case infeed under the gripper.
  function palletCell(cx) {
    const out = [];
    // slip sheet magazine against the guard
    const mx = cx - 14, my = -55;
    out.push(box(mx, my, 20, 15, 3, 2, 'lo'));
    for (let i = 0; i < 10; i++) out.push(box(mx + 1.5, my + 1.5, 17, 12, 5 + i * 0.6, 0.5, 'hi', { r: 0.2, bevel: 0, steps: 1, crease: 'none' }));
    for (const [px, py] of byDepth(k.corners({ x: mx, y: my, w: 20, d: 15 }, 0.8), ([px, py]) => [px, py, 5])) out.push(vcyl(px, py, 0.6, 5, 9, 'mid', { crease: 'none' }));
    // pallet bay floor marking
    const bay = { x: cx - 64, y: -54, w: 48, d: 42, r: 1 };
    out.push(L(k.planOutline(bay, 3.05, P), { tone: 'lo' }));
    // pallet: bottom boards, nine blocks, stringers, top deck
    const px = cx - 61, py = -50, pw = 42, pd = 34;
    for (const yy of [py, py + pd / 2 - 2.5, py + pd - 5]) out.push(box(px, yy, pw, 5, 3, 1, 'lo', { r: 0.2, bevel: 0, steps: 1 }));
    const blocks = [];
    for (const xx of [px, px + pw / 2 - 2.5, px + pw - 5]) for (const yy of [py, py + pd / 2 - 2.5, py + pd - 5]) blocks.push([xx, yy]);
    for (const [xx, yy] of byDepth(blocks, ([a, b]) => [a + 2.5, b + 2.5, 4])) out.push(box(xx, yy, 5, 5, 4, 3.4, 'mid', { r: 0.2, bevel: 0, steps: 1 }));
    for (const xx of [px, px + pw / 2 - 2.5, px + pw - 5]) out.push(box(xx, py, 5, pd, 7.4, 0.9, 'lo', { r: 0.2, bevel: 0, steps: 1 }));
    for (let i = 0; i < 7; i++) out.push(box(px, py + i * (pd - 4) / 6, pw, 4, 8.3, 0.9, 'mid', { r: 0.2, bevel: 0, steps: 1, crease: 'none' }));
    out.push(D(blocks.map(([a, b]) => [a + 2.5, b + 2.5, 9.2]), { size: 0.3 }));
    // load: layer A is 3 by 3 cases 14 by 11, layer B is 4 by 3 cases 10.5 by 11 turned; slip sheet over layer 2
    let z = 9.2;
    const layer = (cols, rows, w, d, along) => {
      const list = [];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) list.push([px + 0.5 + i * w, py + 0.5 + j * d]);
      return byDepth(list, ([a, b]) => [a + w / 2, b + d / 2, z]).map(([a, b]) => closedCase(a, b, w - 0.2, d - 0.2, z, 8, along)).join('');
    };
    out.push(layer(3, 3, 13.6, 11, 'x')); z += 8;
    out.push(layer(4, 3, 10.2, 11, 'y')); z += 8;
    out.push(box(px - 0.3, py - 0.3, pw + 0.6, pd + 0.6, z, 0.4, 'lo', { r: 0.2, bevel: 0, steps: 1, crease: 'none' })); z += 0.4;
    // top layer part-built: the back two rows placed
    {
      const list = [];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) list.push([px + 0.5 + i * 13.6, py + 0.5 + j * 11]);
      out.push(byDepth(list, ([a, b]) => [a, b, z]).map(([a, b]) => closedCase(a, b, 13.4, 10.8, z, 8, 'x')).join(''));
    }
    // infeed: a roller bed along y bringing cases back to a stop under the gripper
    const ix = cx - 15, iy = -20, iw = 16, il = 34, iz = 20;
    out.push(rollerBed({ x: ix, y: iy, len: il, width: iw, z: iz, along: 'y', legs: 2, pitch: 3.6 }));
    out.push(box(ix, iy - 1.2, iw, 1.2, iz, 6, 'mid', { r: 0.2, bevel: 0.15 }));
    out.push(closedCase(ix + 1.6, iy + 0.4, 12.8, 10.6, iz, 8, 'y'));
    out.push(closedCase(ix + 1.6, iy + 12, 12.8, 10.6, iz, 8, 'y'));
    for (const gx of [ix + 1, ix + iw - 1]) out.push(bar([gx, iy, iz + 4], [0, 1, 0], 0.6, 1, il, 'mid'));
    // light curtain posts at the bay's open front, lens strip on each
    for (const [lx, ly] of [[cx - 64, -12], [cx - 19, -12]]) {
      out.push(vcyl(lx, ly, 1.8, 3, 1, 'lo'), box(lx - 1, ly - 1, 2, 2, 4, 40, 'mid', { r: 0.4, bevel: 0.2 }));
      out.push(L(seg([lx + 1, ly + 1, 7], [lx + 1, ly + 1, 41]), { tone: 'hi' }));
      out.push(D([[lx + 1, ly + 1, 7], [lx + 1, ly + 1, 41]], { size: 0.45, tone: 'hi' }));
    }
    return out.join('');
  }

  // ---- Welding set: power source on castors with its front panel, wire feeder on top with the spool behind a window,
  // a shielding gas bottle chained to the cart with valve, regulator and two gauges. Returns parts in two slots so the
  // hose to the torch can be drawn between them.
  function weldingSet(ox, oy) {
    const out = [];
    const w = 20, d = 15;
    // castors
    for (const [wx, wy] of byDepth(k.corners({ x: ox, y: oy, w, d }, 2.2), ([a, b]) => [a, b, 2])) {
      out.push(vcyl(wx, wy, 0.8, 3.6, 1.6, 'mid', { crease: 'none' }));
      out.push(rod([wx - 1, wy, 3.6 - 1.6 + 0.6 + 1], [1, 0, 0], 1.6, 2, 'lo', { steps: 18 }));
    }
    // cart tray and the gas bottle bay behind
    out.push(box(ox, oy, w + 12, d, 5.2, 1.2, 'lo', { r: 0.6 }));
    // gas bottle on the right of the cart, chained
    const gx = ox + w + 6, gy = oy + d / 2 - 1;
    const bottle = [[0, 4.2], [36, 4.2], [39, 3.4, 1], [41, 2.0, 1], [42.2, 1.2], [44, 1.2]];
    out.push(turned([gx, gy, 6.4], [0, 0, 1], bottle, 'hi', { steps: 36, inner: L(G.arcOf(G.frameAlong([gx, gy, 6.4], [0, 0, 1]), 30, 4.2, P), { tone: 'faint' }) }));
    out.push(L(G.arcOf(G.frameAlong([gx, gy, 6.4], [0, 0, 1]), 26, 4.25, P) + G.arcOf(G.frameAlong([gx, gy, 6.4], [0, 0, 1]), 27, 4.25, P), { tone: 'lo' }));
    // valve, regulator body and two gauges facing the viewer
    const vz = 6.4 + 44;
    out.push(vcyl(gx, gy, 1.6, vz, 2.2, 'mid'), L(k.knurl(gx, gy, 1.6, vz + 0.3, vz + 1.9, 10, P), { tone: 'faint' }));
    out.push(rod([gx, gy, vz - 0.6], [0, 1, 0], 0.9, 3, 'mid'));
    out.push(box(gx - 1.6, gy + 2.6, 3.2, 3, vz - 2.4, 3.6, 'mid', { r: 0.5 }));
    for (const [dx, dz] of [[-2.2, 2.4], [2.2, 2.4]]) {
      const F = G.frameAlong([gx + dx, gy + 5.6, vz + dz - 1.2], [0, 1, 0]);
      out.push(turned([gx + dx, gy + 4.8, vz + dz - 1.2], [0, 1, 0], [[0, 2], [0.8, 2]], 'hi', { steps: 26 }));
      out.push(L(G.spokesOf(F, 0, 1.1, 1.6, 7, P, { from: Math.PI * 0.2, to: Math.PI * 1.8 }), { tone: 'lo' }));
      out.push(L(k.pathOf([[gx + dx, gy + 5.65, vz + dz - 1.2], [gx + dx + 0.9, gy + 5.65, vz + dz - 0.3]].map(at)), { tone: 'hi', free: true }));
    }
    // power source body
    const body = { x: ox + 1, y: oy + 1, w: w - 2, d: d - 2, r: 1 };
    out.push(S(k.slabOf(body, 6.4, 22, P, 3, 0.6), { tone: 'mid', inner: L(k.sideSeam(body, 26.6, P), { tone: 'faint' }) }));
    const fy = body.y + body.d, rx = body.x + body.w;
    // front panel: display window, two knurled knobs, torch and earth sockets
    out.push(fill([[ox + 3, fy, 21], [ox + 11, fy, 21], [ox + 11, fy, 25.6], [ox + 3, fy, 25.6]], 'lf-glass'));
    out.push(face([[ox + 3, fy, 21], [ox + 11, fy, 21], [ox + 11, fy, 25.6], [ox + 3, fy, 25.6]], { tone: 'mid' }));
    out.push(k.faceTextSvg(k.sideMatrix([ox + 7, fy], 22.2, P, 'left'), '235 A', { size: 2.4, tone: 'hi', anchor: 'middle' }));
    for (const kx of [ox + 14, ox + 17]) {
      out.push(turned([kx, fy, 23.2], [0, 1, 0], [[0, 1.3], [1.5, 1.3], [1.8, 1.0]], 'mid', { steps: 18 }));
      out.push(L(G.ribsOf(G.frameAlong([kx, fy, 23.2], [0, 1, 0]), 0.2, 1.4, 1.3, 12, P, { seams: true }), { tone: 'faint' }));
    }
    for (const [sx, sz] of [[ox + 5, 13], [ox + 10, 13], [ox + 15, 13]]) {
      out.push(L(k.pathOf(Array.from({ length: 17 }, (_, i) => [sx + 1.4 * Math.cos(i / 16 * Math.PI * 2), fy, sz + 1.4 * Math.sin(i / 16 * Math.PI * 2)]).map(at)), { tone: 'mid' }));
      out.push(D([[sx, fy, sz]], { size: 0.5 }));
    }
    out.push(L(seg([ox + 2, fy, 18.4], [ox + w - 2, fy, 18.4]), { tone: 'faint' }));
    out.push(D([[ox + 2, fy, 8], [ox + w - 2, fy, 8], [ox + 2, fy, 27], [ox + w - 2, fy, 27]], { size: 0.35 }));
    // right side: louvres, rating plate
    for (let z = 10; z <= 22; z += 2.4) out.push(face([[rx, body.y + 3, z], [rx, body.y + 8, z], [rx, body.y + 8, z + 0.9], [rx, body.y + 3, z + 0.9]], { tone: 'lo' }));
    out.push(face([[rx, body.y + 9.5, 12], [rx, body.y + 12, 12], [rx, body.y + 12, 18], [rx, body.y + 9.5, 18]], { tone: 'lo' }));
    // wire feeder on top: case, hinged lid, spool seen through the side window, carry handle
    const fz = 28.4, feeder = { x: ox + 2, y: oy + 1.5, w: 15, d: 12, r: 1 };
    out.push(box(feeder.x - 0.5, feeder.y - 0.5, feeder.w + 1, feeder.d + 1, fz, 1, 'lo', { r: 1 }));
    out.push(S(k.slabOf(feeder, fz + 1, 9, P, 3, 0.5), { tone: 'mid', inner: L(k.sideSeam(feeder, fz + 7.5, P), { tone: 'lo' }) }));
    const ffy = feeder.y + feeder.d;
    out.push(fill([[feeder.x + 1.6, ffy, fz + 2], [feeder.x + 10.8, ffy, fz + 2], [feeder.x + 10.8, ffy, fz + 7], [feeder.x + 1.6, ffy, fz + 7]], 'lf-glass'));
    const sp = G.frameAlong([feeder.x + 6.2, ffy, fz + 4.5], [0, 1, 0]);
    out.push(L(G.circleOf(sp, 0, 2.2, P, 24) + G.circleOf(sp, 0, 0.8, P, 16), { tone: 'mid' }));
    out.push(face([[feeder.x + 1.6, ffy, fz + 2], [feeder.x + 10.8, ffy, fz + 2], [feeder.x + 10.8, ffy, fz + 7], [feeder.x + 1.6, ffy, fz + 7]], { tone: 'mid' }));
    // euro torch socket on the feeder's front right, where the hose leaves
    const sock = [feeder.x + 13, ffy, fz + 4.4];
    out.push(turned(sock, [0, 1, 0], [[0, 1.5], [1.4, 1.5], [1.6, 1.1], [2.4, 1.1]], 'mid', { steps: 20 }));
    // handle
    for (const hx of [feeder.x + 3, feeder.x + 12]) out.push(box(hx - 0.6, feeder.y + 5, 1.2, 2, fz + 10, 2.4, 'mid', { r: 0.2, bevel: 0.1, crease: 'none' }));
    out.push(bar([feeder.x + 2.4, feeder.y + 6, fz + 12.6], [1, 0, 0], 1.2, 1.2, 10.2, 'mid'));
    // gas hose from regulator to the feeder's back
    const gasHose = hose([[gx - 1.6, gy + 4.1, vz - 1], [gx - 5, gy + 3, vz - 4], [feeder.x + feeder.w + 2, feeder.y + 4, fz + 6], [feeder.x + feeder.w, feeder.y + 4, fz + 5]], 0.45, 'lo');
    return { svg: out.join('') + gasHose, socket: [sock[0], sock[1] + 2.4, sock[2]], earth: [ox + 15, fy + 0.6, 13] };
  }

  // ---- Weld cell: a headstock and tailstock positioner turning a welded frame on its fixture, the robot's torch over
  // the seam, and the welding set at the back feeding wire and gas down the hose.
  function weldCell(cx) {
    const out = [];
    const set = weldingSet(cx - 60, -55);
    out.push(set.svg);
    const ay = -6, az = 27;                                  // positioner axis, along x
    const clampAt = [cx + 2, ay + 10.6, 4.6];
    out.push(hose(G.fillet([set.earth, [set.earth[0], set.earth[1] + 2, 7], [set.earth[0] + 2, set.earth[1] + 7, 3.7], [clampAt[0] - 4, clampAt[1] + 2.4, 3.7], [clampAt[0], clampAt[1] + 0.6, 3.9]], 2.4), 0.6, 'lo'));
    // headstock: base, housing, motor and gearbox behind, faceplate
    const hx = cx - 60;
    out.push(box(hx, ay - 10, 13, 20, 3, 4, 'lo', { r: 0.8 }));
    out.push(D(k.corners({ x: hx, y: ay - 10, w: 13, d: 20 }, 1.6).map(([a, b]) => [a, b, 7]), { size: 0.4 }));
    out.push(rod([hx + 3, ay - 12, az - 2], [0, -1, 0], 3.4, 7, 'mid'));
    out.push(L(G.ribsOf(G.frameAlong([hx + 3, ay - 12, az - 2], [0, -1, 0]), 0.6, 6.4, 3.4, 16, P, { seams: true }), { tone: 'faint' }));
    out.push(S(k.slabOf({ x: hx + 1, y: ay - 8, w: 10, d: 16, r: 1.2 }, 7, az - 2, P, 3, 0.6), { tone: 'mid', inner: L(k.sideSeam({ x: hx + 1, y: ay - 8, w: 10, d: 16, r: 1.2 }, az - 2, P), { tone: 'faint' }) }));
    out.push(face([[hx + 11, ay - 5, 11], [hx + 11, ay + 4, 11], [hx + 11, ay + 4, 18], [hx + 11, ay - 5, 18]], { tone: 'lo' }));
    out.push(D([[hx + 11, ay - 4, 12], [hx + 11, ay + 3, 12], [hx + 11, ay - 4, 17], [hx + 11, ay + 3, 17]], { size: 0.35 }));
    const faceX = hx + 11;
    out.push(turned([faceX, ay, az], [1, 0, 0], [[0, 4], [1, 4], [1, 11], [2.4, 11]], 'mid', { steps: 40 }));
    out.push(k.dotsSvg(G.dotsOf(G.frameAlong([faceX, ay, az], [1, 0, 0]), 2.4, 9, 8, P).map(([a, b]) => [a, b]), { size: 0.4 }));
    out.push(L(G.circleOf(G.frameAlong([faceX, ay, az], [1, 0, 0]), 2.4, 6.5, P, 32), { tone: 'faint' }));
    // tailstock
    const tx = cx - 2;
    out.push(box(tx, ay - 10, 12, 20, 3, 4, 'lo', { r: 0.8 }));
    out.push(box(clampAt[0] - 1.6, ay + 9.4, 3.2, 2.2, 3.2, 4.6, 'mid', { r: 0.3, bevel: 0.15 }), D([[clampAt[0], ay + 11.6, 7]], { size: 0.45 }));
    out.push(turned([tx - 2.4, ay, az], [1, 0, 0], [[0, 9], [2.4, 9], [2.4, 3]], 'mid', { steps: 36 }));
    out.push(S(k.slabOf({ x: tx + 1, y: ay - 7, w: 9, d: 14, r: 1.2 }, 7, az - 1, P, 3, 0.6), { tone: 'mid' }));
    out.push(D(k.corners({ x: tx, y: ay - 10, w: 12, d: 20 }, 1.6).map(([a, b]) => [a, b, 7]), { size: 0.4 }));
    // fixture rails between the plates, the frame being welded: two side tubes and three cross tubes
    const x0 = faceX + 2.4, x1 = tx - 2.4;
    for (const dy of [-8, 8]) out.push(bar([x0, ay + dy, az], [1, 0, 0], 1.6, 1.6, x1 - x0, 'lo'));
    const cross = [x0 + 3, (x0 + x1) / 2, x1 - 3];
    for (const xx of cross) out.push(bar([xx, ay - 5.5, az + 1.6], [0, 1, 0], 2.6, 2.6, 11, 'hi'));
    out.push(bar([x0 + 1, ay - 5.5, az + 1.6], [1, 0, 0], 2.6, 2.6, x1 - x0 - 2, 'hi'));
    out.push(bar([x0 + 1, ay + 5.5, az + 1.6], [1, 0, 0], 2.6, 2.6, x1 - x0 - 2, 'hi'));
    // toggle clamps on the near fixture rail, holding the near tube: body, lever and its knob
    for (const xx of [x0 + 7, x1 - 7]) {
      out.push(box(xx - 1, ay + 7.4, 2, 2.4, az + 0.8, 1.4, 'mid', { r: 0.2, bevel: 0.1 }));
      out.push(bar([xx, ay + 8.6, az + 2.2], [0, -0.45, 0.9], 0.7, 0.7, 4.4, 'mid'));
      out.push(D([[xx, ay + 6.6, az + 6.2]], { size: 0.5, tone: 'hi' }));
    }
    // weld beads already laid, at the cross-tube joints
    for (const xx of cross.slice(0, 2)) out.push(L(seg([xx - 1.3, ay + 6.8, az + 4.2], [xx + 1.3, ay + 6.8, az + 4.2]), { tone: 'hi' }));

    return { svg: out.join(''), socket: set.socket };
  }

  // ---- A roller conveyor on its own, for a conveyor's page: driven bed, guide rails on posts, a photo eye and its
  // reflector, cases riding it.
  function conveyorUnit(cx, { len = 110, width = 18, z = 18 } = {}) {
    const out = [], x = cx - len / 2, y = -9;
    // reflector post on the far side
    out.push(vcyl(x + len - 14, y - 2.5, 0.7, 3, z + 4, 'mid', { crease: 'none' }), box(x + len - 15, y - 3.2, 2, 1.2, z + 4, 2.6, 'hi', { r: 0.2, bevel: 0.1 }));
    out.push(rollerBed({ x, y, len, width, z, along: 'x', legs: 4, pitch: 3.6, drive: true }));
    for (const [i, cw] of [[0, 14], [1, 12], [2, 14]]) out.push(closedCase(x + 12 + i * 30, y + 2.5, cw, width - 5, z, 9, 'x'));
    for (const gy of [y + 1.2, y + width - 1.2]) {
      for (let s = 8; s < len; s += 34) out.push(vcyl(x + s, gy, 0.5, z, 5, 'mid', { crease: 'none' }));
      out.push(bar([x + 4, gy, z + 4.6], [1, 0, 0], 0.7, 1.2, len - 8, 'mid'));
    }
    // photo eye on the near side, beam to the reflector
    const ex = x + len - 14, ey = y + width + 2.5;
    out.push(vcyl(ex, ey, 0.7, 3, z + 4, 'mid', { crease: 'none' }), box(ex - 1.4, ey - 1.6, 2.8, 2, z + 4, 2.6, 'mid', { r: 0.3 }));
    out.push(D([[ex, ey - 1.6, z + 5.3]], { size: 0.5, tone: 'hi' }));
    out.push(L(seg([ex, ey - 1.6, z + 5.3], [ex, y - 2, z + 5.3]), { tone: 'faint', dashed: true }));
    return out.join('');
  }

  // ---- Layer palletiser: a gantry over the pallet, the layer head on its carriage, the layer-forming roller table
  // that feeds it, and a pallet half loaded.
  function layerPalletiser(cx) {
    const out = [], x0 = cx - 60, y0 = -40, W = 56, Dd = 44, H = 70;
    // pallet and load under the gantry
    const px = x0 + 6, py = y0 + 6, pw = 42, pd = 32;
    for (const yy of [py, py + pd / 2 - 2.5, py + pd - 5]) out.push(box(px, yy, pw, 5, 3, 1, 'lo', { r: 0.2, bevel: 0, steps: 1 }));
    for (const xx of [px, px + pw / 2 - 2.5, px + pw - 5]) out.push(box(xx, py, 5, pd, 4, 4.3, 'mid', { r: 0.2, bevel: 0, steps: 1 }));
    for (let i = 0; i < 7; i++) out.push(box(px, py + i * (pd - 4) / 6, pw, 4, 8.3, 0.9, 'mid', { r: 0.2, bevel: 0, steps: 1, crease: 'none' }));
    let z = 9.2;
    for (let l = 0; l < 3; l++) {
      const list = [];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) list.push([px + 0.5 + i * 13.6, py + 0.5 + j * 10.4]);
      out.push(byDepth(list, ([a, b]) => [a, b, z]).map(([a, b]) => closedCase(a, b, 13.4, 10.2, z, 8, l % 2 ? 'y' : 'x')).join(''));
      z += 8;
    }
    // gantry posts and beams: back posts first
    const posts = [[x0, y0], [x0 + W, y0], [x0, y0 + Dd], [x0 + W, y0 + Dd]];
    const postSvg = ([a, b]) => box(a - 1.6, b - 1.6, 3.2, 3.2, 3, H - 3, 'mid', { r: 0.4, bevel: 0.3 }) + vcyl(a, b, 2.6, 0, 3, 'lo');
    out.push(postSvg(posts[0]), postSvg(posts[1]));
    // layer head hanging from the carriage: clamp box, side clamps, chains up to the carriage
    const hz = z + 14;
    out.push(box(px - 1, py - 1, pw + 2, pd + 2, hz, 6, 'mid', { r: 1, bevel: 0.5, inner: L(k.sideSeam({ x: px - 1, y: py - 1, w: pw + 2, d: pd + 2, r: 1 }, hz + 3, P), { tone: 'faint' }) }));
    out.push(box(px - 1, py + pd + 1, pw + 2, 1.4, hz - 6, 7, 'hi', { r: 0.2, bevel: 0.1 }));
    out.push(box(px + pw + 1, py - 1, 1.4, pd + 2, hz - 6, 7, 'hi', { r: 0.2, bevel: 0.1 }));
    for (const [a, b] of [[px + 6, py + 6], [px + pw - 6, py + 6], [px + 6, py + pd - 6], [px + pw - 6, py + pd - 6]]) out.push(L(seg([a, b, hz + 6], [a, b, H - 6]), { tone: 'lo' }), D([[a, b, hz + 6]], { size: 0.45 }));
    out.push(box(px + 8, py + 4, pw - 16, pd - 8, H - 6, 4, 'mid', { r: 0.8, inner: L(k.sideSeam({ x: px + 8, y: py + 4, w: pw - 16, d: pd - 8, r: 0.8 }, H - 4, P), { tone: 'faint' }) }));
    out.push(D(k.corners({ x: px + 8, y: py + 4, w: pw - 16, d: pd - 8 }, 1.6).map(([a, b]) => [a, b, H - 2]), { size: 0.4 }));
    out.push(box(px + 12, py + 8, 10, 8, H - 2, 4, 'mid', { r: 0.6 }));
    out.push(rod([px + 22, py + 12, H], [1, 0, 0], 2.4, 7, 'mid'));
    out.push(L(G.ribsOf(G.frameAlong([px + 22, py + 12, H], [1, 0, 0]), 0.5, 6.5, 2.4, 12, P, { seams: true }), { tone: 'faint' }));
    // cable chain looping from the beam down to the carriage
    out.push(hose(G.fillet([[x0 + W - 4, y0 + 1.6, H + 1.6], [px + pw - 6, y0 + 1.6, H + 1.6], [px + pw - 6, py + 6, H + 6], [px + pw - 10, py + 8, H + 2]], 2.5), 1.1, 'lo', { rings: { pitch: 1.6 } }));
    // top beams
    out.push(bar([x0 - 1.6, y0, H], [1, 0, 0], 3.2, 3.2, W + 3.2, 'mid'));
    out.push(bar([x0, y0 - 1.6, H], [0, 1, 0], 3.2, 3.2, Dd + 3.2, 'mid'));
    out.push(bar([x0 + W, y0 - 1.6, H], [0, 1, 0], 3.2, 3.2, Dd + 3.2, 'mid'));
    out.push(bar([x0 - 1.6, y0 + Dd, H], [1, 0, 0], 3.2, 3.2, W + 3.2, 'mid'));
    out.push(D(posts.map(([a, b]) => [a, b, H + 1.6]), { size: 0.5 }));
    out.push(postSvg(posts[2]), postSvg(posts[3]));
    // layer-forming table on the right, at the head's height, with a layer of cases being pushed on
    const tx = x0 + W + 4, ty = y0 + 4;
    out.push(rollerBed({ x: tx, y: ty, len: 36, width: pd, z: hz - 2, along: 'x', legs: 2, pitch: 3.6 }));
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) out.push(closedCase(tx + 3 + i * 13.6, ty + 0.6 + j * 10.4, 13.4, 10.2, hz - 2, 8, 'x'));
    out.push(box(tx + 31, ty, 2, pd, hz - 2, 9, 'mid', { r: 0.3 }));
    out.push(hmi(tx + 18, ty + pd + 6, 32));
    return out.join('');
  }


  // A machine's own stack light on its roof: post, three lenses, cap.
  function stackLight(x, y, z) {
    return vcyl(x, y, 1.6, z, 1.2, 'mid') + vcyl(x, y, 0.5, z + 1.2, 5, 'mid', { crease: 'none' })
      + [0, 1, 2].map(i => vcyl(x, y, 1.5, z + 6.2 + i * 2.6, 2.6, i === 0 ? 'hi' : 'mid')).join('') + vcyl(x, y, 1.2, z + 14, 0.8, 'mid');
  }
  // A door handle on a +y face: two stand-offs and the grip between them.
  const handleY = (x, fy, z0, z1) => box(x - 0.5, fy, 1, 1, z0, 1, 'mid', { r: 0.2, bevel: 0 }) + box(x - 0.5, fy, 1, 1, z1 - 1, 1, 'mid', { r: 0.2, bevel: 0 }) + bar([x, fy + 1.4, z0], [0, 0, 1], 1, 1, z1 - z0, 'hi');
  // ---- The machine shop's CNC lathe and machining centre (moved here from the line figure, unchanged).
  function windowOn(fy, x0, x1, z0, z1) {
    const box = k.pathOf([[x0, fy, z0], [x1, fy, z0], [x1, fy, z1], [x0, fy, z1]].map(at), true);
    const mid = (x0 + x1) / 2;
    return `<path class="lf-glass" d="${box}"/>` + L(box, { tone: 'mid' })
      + L(k.segment([mid, fy, z0], [mid, fy, z1], P), { tone: 'lo' })
      + L(k.segment([x0 + 3, fy, z0], [x0 + 8, fy, z1], P) + k.segment([x0 + 7, fy, z0], [x0 + 12, fy, z1], P), { tone: 'faint' });
  }
  function lathe(cx) {
    const out = [];
    const plinth = { x: cx - 58, y: -50, w: 66, d: 34, r: 2 }, body = k.insetPlan(plinth, 2);
    out.push(S(k.slabOf(plinth, 3, 6, P, 3, 0.5), { tone: 'lo' }));
    out.push(S(k.slabOf(body, 9, 27, P, 3, 0.8), { tone: 'mid', inner: L(k.sideSeam(body, 30, P), { tone: 'faint' }) }));
    out.push(S(k.slabOf({ x: cx - 52, y: -44, w: 40, d: 22, r: 2 }, 36, 4, P, 3, 0.6), { tone: 'mid' }));
    out.push(D([[cx - 49, -41, 40], [cx - 15, -41, 40], [cx - 49, -25, 40], [cx - 15, -25, 40]], { size: 0.4 }));
    out.push(windowOn(body.y + body.d, cx - 50, cx - 22, 14, 31));
    // chuck and turret seen through the glass, the door's frame round the window, its handle
    const chuck = G.frameAlong([cx - 45, -30, 22], [1, 0, 0]);
    out.push(L(G.circleOf(chuck, 0, 6, P, 28) + G.circleOf(chuck, 0, 2.2, P, 18) + G.circleOf(G.frameAlong([cx - 30, -30, 22], [1, 0, 0]), 0, 4, P, 20), { tone: 'faint' }));
    out.push(face([[cx - 53, -18, 11.5], [cx - 19, -18, 11.5], [cx - 19, -18, 33.5], [cx - 53, -18, 33.5]], { tone: 'lo' }));
    out.push(handleY(cx - 20.5, -18, 17, 28));
    // louvres in the right side behind the pendant, levelling feet at the plinth corners
    for (let z = 14; z <= 30; z += 2.8) out.push(face([[cx + 6, -47, z], [cx + 6, -42, z], [cx + 6, -42, z + 1], [cx + 6, -47, z + 1]], { tone: 'lo' }));
    out.push(D(k.corners(plinth, 2.4).map(([x, y]) => [x, y, 9]), { size: 0.4 }));
    out.push(stackLight(cx + 1, -44, 36));
    // headstock nameplate beside the window
    out.push(L(k.pathOf([[cx - 16, -18, 24], [cx - 4, -18, 24], [cx - 4, -18, 29], [cx - 16, -18, 29]].map(at), true), { tone: 'lo' }));
    // chip tray at the foot of the door
    out.push(S(k.slabOf({ x: cx - 52, y: -16, w: 46, d: 6, r: 1 }, 3, 5, P, 2, 0.4), { tone: 'lo' }));
    // control pendant on the right side, buttons on its front
    out.push(S(k.slabOf({ x: cx + 6, y: -40, w: 7, d: 16, r: 1 }, 15, 20, P, 2, 0.5), { tone: 'mid' }));
    out.push(D([[cx + 8, -24, 30], [cx + 11, -24, 30], [cx + 8, -24, 26], [cx + 11, -24, 26]], { size: 0.5, tone: 'hi' }));
    return out.join('');
  }
  function mill(cx) {
    const out = [];
    const plinth = { x: cx - 58, y: -52, w: 58, d: 38, r: 2 }, body = k.insetPlan(plinth, 2);
    out.push(S(k.slabOf(plinth, 3, 5, P, 3, 0.5), { tone: 'lo' }));
    out.push(S(k.slabOf(body, 8, 50, P, 3, 0.8), { tone: 'mid', inner: L(k.sideSeam(body, 52, P) + k.sideSeam(body, 14, P), { tone: 'faint' }) }));
    out.push(windowOn(body.y + body.d, cx - 50, cx - 18, 20, 46));
    const mfy = body.y + body.d;
    // spindle and table seen through the glass, the door frame and handle, the operator panel beside the door
    out.push(L(k.segment([cx - 34, mfy - 14, 44], [cx - 34, mfy - 14, 34], P) + G.circleOf(G.frameAlong([cx - 34, mfy - 14, 34], [0, 0, 1]), 0, 2, P, 16)
      + k.segment([cx - 47, mfy - 14, 25], [cx - 21, mfy - 14, 25], P), { tone: 'faint' }));
    out.push(face([[cx - 52, mfy, 18], [cx - 16, mfy, 18], [cx - 16, mfy, 48], [cx - 52, mfy, 48]], { tone: 'lo' }));
    out.push(handleY(cx - 17.5, mfy, 26, 40));
    out.push(box(cx - 12, mfy, 9, 1.6, 26, 18, 'mid', { r: 0.4, bevel: 0.2 }));
    out.push(fill([[cx - 11, mfy + 1.6, 36], [cx - 4, mfy + 1.6, 36], [cx - 4, mfy + 1.6, 42.5], [cx - 11, mfy + 1.6, 42.5]], 'lf-glass'));
    out.push(face([[cx - 11, mfy + 1.6, 36], [cx - 4, mfy + 1.6, 36], [cx - 4, mfy + 1.6, 42.5], [cx - 11, mfy + 1.6, 42.5]], { tone: 'lo' }));
    out.push(D([[cx - 10, mfy + 1.6, 33], [cx - 7.5, mfy + 1.6, 33], [cx - 5, mfy + 1.6, 33], [cx - 10, mfy + 1.6, 30.5], [cx - 7.5, mfy + 1.6, 30.5], [cx - 5, mfy + 1.6, 30.5]], { size: 0.4 }));
    out.push(D([[cx - 7.5, mfy + 1.6, 28]], { size: 0.8, tone: 'hi' }));
    // tool changer drum on the right side: a turned magazine with its pockets
    const atc = G.frameAlong([cx - 2, -44, 38], [1, 0, 0]);
    out.push(turned([cx - 2, -44, 38], [1, 0, 0], [[0, 3], [1, 3], [1, 7.5], [3.4, 7.5], [3.4, 2]], 'mid', { steps: 36 }));
    out.push(k.dotsSvg(G.dotsOf(G.frameAlong([cx + 1.4, -44, 38], [1, 0, 0]), 0, 6, 12, P).map(([a, b]) => [a, b]), { size: 0.45 }));
    out.push(L(G.circleOf(G.frameAlong([cx + 1.4, -44, 38], [1, 0, 0]), 0, 4.2, P, 24), { tone: 'faint' }));
    out.push(D(k.corners(plinth, 2.4).map(([x, y]) => [x, y, 8]), { size: 0.4 }));
    out.push(stackLight(cx - 50, -46, 58));
    // spindle housing and motor on the roof
    const head = { x: cx - 44, y: -42, w: 22, d: 18, r: 2 };
    out.push(S(k.slabOf(head, 58, 10, P, 3, 0.6), { tone: 'mid' }));
    out.push(S(k.cylinder(cx - 33, -33, 6, 68, 8, P, 28, 0.6), { tone: 'mid' }));
    out.push(L(k.knurl(cx - 33, -33, 6, 69, 75, 20, P), { tone: 'faint' }));
    out.push(D([[cx - 33, -33, 76]], { size: 0.5, tone: 'hi' }));
    // chip conveyor rising out of the right side
    out.push(S(k.slabOf({ x: cx - 2, y: -34, w: 10, d: 12, r: 1 }, 3, 20, P, 2, 0.5), { tone: 'lo' }));
    out.push(D([[cx + 3, -22, 20], [cx + 3, -22, 8]], { size: 0.45 }));
    return out.join('');
  }
  return { lathe, mill, casePacker, palletCell, weldCell, weldingSet, conveyorUnit, layerPalletiser, hose, rod, turned, box, vcyl, bar, at, S, L, D };
}

// A machine's own figure for its page: the drawing fitted on a small floor plate, in the line figure's camera.
const FIGS = {
  conveyor: { draw: a => a.conveyorUnit(0), box: [[-62, -16, 0], [62, 14, 30]], title: 'Roller conveyor', caption: 'A driven roller bed on legs, guide rails on posts, and a photo eye across the belt to a reflector: it counts the cases and sees a jam.' },
  palletiser: { draw: a => a.layerPalletiser(30), box: [[-34, -44, 0], [72, 14, 74]], title: 'Layer palletiser', caption: 'A layer of cases forms on the roller table, the head on the gantry clamps it and sets it on the pallet. A misaligned layer stops it with an alarm.' },
  welder: { draw: a => a.weldCell(30).svg, box: [[-32, -58, 0], [44, 12, 60]], title: 'Weld cell', caption: 'The power source and wire feeder on their cart, shielding gas from the bottle through the regulator, and the positioner turning the frame under the torch.' },
  lathe: { draw: a => a.lathe(30), box: [[-30, -52, 0], [46, -12, 42]], title: 'CNC lathe', caption: 'The turning centre the robot tends: door window, chip tray and the control pendant on its side.' },
  mill: { draw: a => a.mill(30), box: [[-30, -54, 0], [42, -12, 78]], title: 'Machining centre', caption: 'The milling centre the robot tends: spindle housing and motor on the roof, chip conveyor out of its side.' },
};
// The machine drawn on its plate, for the robot workspace: the SVG body, the projection and a point over the machine
// for its signal callouts.
export function machineDrawing(machine, { W = 640, H = 340 } = {}) {
  const key = machine.kind === 'cnc' ? (/lathe/i.test(machine.name) ? 'lathe' : 'mill') : machine.kind;
  const F = FIGS[key]; if (!F) return null;
  const [[x0, y0], [x1, y1, zt]] = F.box;
  const plate = { x: x0 - 8, y: y0 - 6, w: x1 - x0 + 16, d: y1 - y0 + 12, r: 4 };
  const P = k.fitProjection([...k.boxCorners(plate, -7, 0), [x0, y0, zt], [x1, y1, zt]], W, H, { pad: 26, azimuth: 66 });
  const a = artKit(P);
  const base = `<path class="iso-halo" d="${k.haloOf(plate, -7, 7, P)}"/>`
    + a.S(k.slabOf(plate, -4, 4, P, 6, 1.2), { tone: 'mid', className: 'lf-pallet' })
    + a.L(k.planOutline(k.insetPlan(plate, 3), 0, P), { tone: 'lo' })
    + a.D(k.corners(plate, 6).map(([x, y]) => [x, y, 0]), { size: 0.5 });
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { svg: base + F.draw(a), P, title: F.title, caption: F.caption, anchors: [[cx, cy, zt * 0.8], [cx + (x1 - x0) * 0.3, cy, zt * 0.5], [cx - (x1 - x0) * 0.3, cy, zt * 0.5]] };
}
export function machineFigure(machine, { readout = '' } = {}) {
  const key = machine.kind === 'cnc' ? (/lathe/i.test(machine.name) ? 'lathe' : 'mill') : machine.kind;
  const F = FIGS[key]; if (!F) return '';
  const [[x0, y0], [x1, y1, zt]] = F.box;
  const plate = { x: x0 - 8, y: y0 - 6, w: x1 - x0 + 16, d: y1 - y0 + 12, r: 4 };
  const W = 640, H = 340;
  const P = k.fitProjection([...k.boxCorners(plate, -7, 0), [x0, y0, zt], [x1, y1, zt]], W, H, { pad: 26, azimuth: 66 });
  const a = artKit(P);
  const base = `<path class="iso-halo" d="${k.haloOf(plate, -7, 7, P)}"/>`
    + a.S(k.slabOf(plate, -4, 4, P, 6, 1.2), { tone: 'mid', className: 'lf-pallet' })
    + a.L(k.planOutline(k.insetPlan(plate, 3), 0, P), { tone: 'lo' })
    + a.D(k.corners(plate, 6).map(([x, y]) => [x, y, 0]), { size: 0.5 });
  const svg = k.figureSvg({ width: W, height: H, label: `${F.title}, drawn: ${F.caption}`, body: [base, F.draw(a)] });
  return `<div class="iso lf mfig">${k.plateHtml({ fig: 'Fig 1', title: F.title, hint: 'Monitored by Halberd', readout, caption: F.caption, body: `<div class="iso-stage">${svg}</div>` })}</div>`;
}
