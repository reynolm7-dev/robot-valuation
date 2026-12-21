// A UR-style six-joint cobot on its pedestal, drawn with the Anatomy iso kit for the home page hero: the arm with its
// tool, the control box with the teach pendant, and the small Halberd PC that reads the controller over a network cable.
// The six joint caps are the lit parts: they are what Halberd reads. Nothing is installed on the robot; the only new
// thing in the picture is the PC, and its one cable goes into the control box.
// World units are about 5 mm. x and y on the floor, z up; the camera looks from +x and +y.
import * as k from './vendor/iso-kit.js';
import * as G from './vendor/lathe.js';
import { artKit } from './machine-art.js';

const add = (a, b, s = 1) => a.map((v, i) => v + b[i] * s);
const norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); };

export function urArm({ width = 960, height = 900, pad = 28, azimuth = 52 } = {}) {
  // ---- Pose: the arm works in a vertical plane through the base axis, along u; n is the lateral (joint) axis.
  const th = (-38 * Math.PI) / 180;
  const u = [Math.cos(th), Math.sin(th), 0], n = [-Math.sin(th), Math.cos(th), 0], up = [0, 0, 1];
  const Z0 = 66;                                   // pedestal top
  const B = [0, 0, Z0];                            // base axis on the mounting plate
  const zs = Z0 + 33;                              // shoulder axis height
  const a2 = (70 * Math.PI) / 180, a3 = (-44 * Math.PI) / 180;
  const d2 = norm(add(u.map(v => v * Math.cos(a2)), up, Math.sin(a2)));
  const d3 = norm(add(u.map(v => v * Math.cos(a3)), up, Math.sin(a3)));
  const J2 = [0, 0, zs];                           // on the base axis, lateral 0
  const J3 = add(J2, d2, 86);
  const J4 = add(J3, d3, 76);
  const L2 = 13, L3a = 14, L3b = 7;                // lateral offsets of the upper arm and the forearm
  const at3 = (p, l) => add(p, n, l);

  const plate = { x: -108, y: -72, w: 218, d: 136, r: 6 };
  const pts = [...k.boxCorners(plate, -14, 0), [0, 0, J3[2] + 16], add(J4, [0, 0, 18])];
  const P = k.fitProjection(pts, width, height, { pad, azimuth });
  const art = artKit(P);
  const { box, vcyl, turned, rod, bar, hose, S, L, D } = art;
  const depth = p => k.depthOf(p, P);
  const near = (a, b) => depth(a) > depth(b);     // a is nearer the viewer than b
  const out = [];

  // ---- Floor plate on feet, with groove, corner screws and a ruler strip along the front edge
  out.push(`<path class="iso-halo" d="${k.haloOf(plate, -14, 9, P)}"/>`);
  const feet = k.corners(plate, 22);
  for (const [x, y] of [...feet].sort((a, b) => depth([...a, 0]) - depth([...b, 0]))) {
    out.push(vcyl(x, y, 8, -14, 2, 'lo'), vcyl(x, y, 6, -12, 4, 'mid'));
  }
  out.push(S(k.slabOf(plate, -8, 8, P, 8, 1.6), { tone: 'mid' }));
  const groove = k.insetPlan(plate, 6);
  out.push(L(k.planOutline(groove, 0, P), { tone: 'lo' }));
  const screws = k.corners(plate, 12);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.4, 0, P, 16)).join(''), { tone: 'lo' }));
  out.push(D(screws.map(([x, y]) => [x, y, 0]), { size: 0.55 }));
  const strip = { x: plate.x + 30, y: plate.y + plate.d - 14, w: plate.w - 60, d: 6.5, r: 1 };
  out.push(S(k.slabOf(strip, 0, 0.6, P, 3), { tone: 'lo', crease: 'none' }));
  const ticks = k.topTicks(strip.x + 5, strip.x + strip.w - 5, 5, 10, strip.y + 0.8, 0.6, [1.8, 3.6], P);
  out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
  out.push(D([[strip.x + 2, strip.y + 3.2, 0.6], [strip.x + strip.w - 2, strip.y + 3.2, 0.6]], { size: 0.45 }));
  // walkway line round the pedestal, groove to groove
  out.push(L(k.lineOnTop([groove.x, 34], [groove.x + groove.w, 34], 0, P), { tone: 'faint' }));

  // ---- Control box at the back left, on four feet, with the teach pendant hung on its right side
  const cb = { x: -96, y: -8, w: 42, d: 28, r: 1.2 };
  for (const [x, y] of k.corners(cb, 4)) out.push(vcyl(x, y, 2, 0, 3, 'lo'));
  out.push(S(k.slabOf(cb, 3, 58, P, 3, 0.8), { tone: 'mid', inner: L(k.sideSeam(cb, 52, P), { tone: 'faint' }) }));
  const fy = cb.y + cb.d, fx = cb.x + cb.w;
  // door: frame line, handle, louvres in its lower part, and a cable gland block on the right face
  out.push(art.L(k.pathOf([[cb.x + 3, fy, 7], [fx - 3, fy, 7], [fx - 3, fy, 49], [cb.x + 3, fy, 49]].map(art.at), true), { tone: 'lo' }));
  out.push(box(fx - 8, fy, 2, 1.2, 24, 10, 'hi', { r: 0.4, bevel: 0.2 }));
  const louvres = [];
  for (let z = 10; z <= 20; z += 2.5) louvres.push(k.segment([cb.x + 8, fy, z], [cb.x + 26, fy, z], P));
  out.push(L(louvres.join(''), { tone: 'lo' }));
  out.push(D([[cb.x + 6, fy, 46], [fx - 6, fy, 46], [cb.x + 6, fy, 10], [fx - 6, fy, 10]], { size: 0.45 }));
  out.push(box(fx, cb.y + 6, 3, 10, 8, 6, 'mid', { r: 0.4 }));                  // gland block for the robot cable
  // pendant holder and the pendant itself, its cable looping down to the gland block
  out.push(box(fx, cb.y + 14, 2, 12, 36, 2, 'lo', { r: 0.3 }));
  const pd = { x: fx + 2, y: cb.y + 13, w: 2.6, d: 14, r: 0.8 };
  out.push(S(G.prismOf(G.frameOf([pd.x, pd.y, 34], [1, 0, 0], [0, 1, 0], [0, 0, 1]), [[0, 0], [pd.d, 0], [pd.d, 20], [0, 20]], 0, pd.w, P), { tone: 'mid' }));
  const sx = pd.x + pd.w;
  out.push(`<path class="lf-glass" d="${k.pathOf([[sx, pd.y + 2, 39], [sx, pd.y + 12, 39], [sx, pd.y + 12, 51], [sx, pd.y + 2, 51]].map(art.at), true)}"/>`);
  out.push(L(k.pathOf([[sx, pd.y + 2, 39], [sx, pd.y + 12, 39], [sx, pd.y + 12, 51], [sx, pd.y + 2, 51]].map(art.at), true), { tone: 'lo' }));
  out.push(L(k.segment([sx, pd.y + 3.5, 49], [sx, pd.y + 9, 49], P) + k.segment([sx, pd.y + 3.5, 47.2], [sx, pd.y + 7.5, 47.2], P), { tone: 'faint', free: true }));
  out.push(D([[sx, pd.y + 7, 36.6]], { size: 0.9, tone: 'hi' }));               // the e-stop
  out.push(hose([[pd.x + 1.3, pd.y + 7, 34], [pd.x + 1.3, pd.y + 7, 26], [fx + 3, cb.y + 11, 15], [fx + 3, cb.y + 11, 14]], 0.8, 'lo'));

  // ---- The Halberd PC: a small finned box on the control box, its one network cable into the controller's side
  const pc = { x: cb.x + 8, y: cb.y + 6, w: 22, d: 15, r: 0.8 };
  out.push(S(k.slabOf(pc, 58, 6, P, 3, 0.5), { tone: 'mid' }));
  const fins = [];
  for (let x = pc.x + 2.5; x < pc.x + pc.w - 2; x += 2.2) fins.push(k.lineOnTop([x, pc.y + 1.5], [x, pc.y + pc.d - 1.5], 64, P));
  out.push(L(fins.join(''), { tone: 'lo' }));
  out.push(D([[pc.x + pc.w - 3, pc.y + pc.d, 61.5]], { size: 0.8, tone: 'hi', className: 'ur-led' }));
  out.push(k.faceTextSvg(k.sideMatrix([pc.x + 3, pc.y + pc.d], 60.6, P, 'left'), 'HALBERD', { size: 2.2, tone: 'mid' }));
  out.push(hose([[pc.x + pc.w, pc.y + 6, 61], [pc.x + pc.w + 3, pc.y + 6, 61], [fx + 1, pc.y + 6, 56], [fx + 1, cb.y + 4, 50], [fx, cb.y + 4, 50]], 0.6, 'mid'));

  // ---- Pedestal: base flange with anchor bolts, square column with a seam, top flange with bolts
  const fl = { x: -21, y: -21, w: 42, d: 42, r: 2 };
  out.push(S(k.slabOf(fl, 0, 3, P, 3, 0.6), { tone: 'lo' }));
  const anchors = k.corners(fl, 5);
  for (const [x, y] of anchors) out.push(vcyl(x, y, 2.2, 3, 1.6, 'mid'), vcyl(x, y, 1.1, 4.6, 1.6, 'mid'));
  out.push(hose([[-10, 0, 14], [-22, 0, 14], [-28, 0, 1.6], [fx + 10, cb.y + 11, 1.6], [fx + 5, cb.y + 11, 1.6], [fx + 3, cb.y + 11, 11]], 1.5, 'lo'));
  const col = { x: -14, y: -14, w: 28, d: 28, r: 1.6 };
  out.push(S(k.slabOf(col, 3, Z0 - 6, P, 4, 0.6), { tone: 'mid', inner: L(k.sideSeam(col, 10, P) + k.sideSeam(col, Z0 - 12, P), { tone: 'faint' }) }));
  // the robot cable leaves the pedestal through a gland low on its left face and runs back to the control box
  // a rating plate on the column's front face: four screws and three rule lines
  const cy = col.y + col.d, lp = [col.x + 7, col.x + 21, 34, 44];
  out.push(art.L(k.pathOf([[lp[0], cy, lp[2]], [lp[1], cy, lp[2]], [lp[1], cy, lp[3]], [lp[0], cy, lp[3]]].map(art.at), true), { tone: 'mid' }));
  out.push(L([41, 38.5, 36].map(z => k.segment([lp[0] + 2.5, cy, z], [lp[1] - (z === 36 ? 6 : 2.5), cy, z], P)).join(''), { tone: 'lo', free: true }));
  out.push(D([[lp[0] + 1, cy, lp[2] + 1], [lp[1] - 1, cy, lp[2] + 1], [lp[0] + 1, cy, lp[3] - 1], [lp[1] - 1, cy, lp[3] - 1]], { size: 0.35 }));
  const tf = { x: -20, y: -20, w: 40, d: 40, r: 2 };
  out.push(S(k.slabOf(tf, Z0 - 3, 3, P, 3, 0.6), { tone: 'lo' }));
  out.push(D(k.corners(tf, 4).map(([x, y]) => [x, y, Z0]), { size: 0.6 }));

  const standAt = out.length;
  // ---- The arm, far to near, bottom to top
  const joint = (c, axis, r, len, capR, { capEnd = 'near' } = {}) => {
    // a joint housing: a drum on its axis with rounded rims, the cap on the end that faces the viewer
    const o = add(c, axis, -len / 2);
    const e1 = add(c, axis, len / 2);
    const capAtEnd = capEnd === 'near' ? near(e1, o) : capEnd === 'far';
    const body = turned(o, axis, [[0, r - 1.6, 1], [0.6, r - 0.4, 1], [1.6, r], [len - 1.6, r], [len - 0.6, r - 0.4, 1], [len, r - 1.6, 1]], 'hi');
    const capO = capAtEnd ? e1 : o, dir = capAtEnd ? axis : axis.map(v => -v);
    const cap = turned(capO, dir, [[0, capR], [1.2, capR], [1.6, capR - 0.7, 1], [1.8, capR - 1.8, 1], [1.8, 0]], 'hi', { lit: true })
      + L(G.ribsOf(G.frameAlong(add(capO, dir, 1.8), dir), 0, 0, capR * 0.45, 1, P, {}), { tone: 'lo' });
    return body + cap;
  };

  const parts = [];                                 // [depth key, svg]
  // base: mounting flange, bolt circle, the base joint drum standing on it
  out.push('<g class="ur-body">');
  out.push(turned(B, up, [[0, 17], [3.2, 17], [3.6, 16.4, 1]], 'mid'));
  out.push(k.dotsSvg(G.dotsOf(G.frameAlong(B, up), 3.6, 14.6, 8, P, { phase: 0.2 }), { size: 0.55 }));
  out.push(turned(add(B, up, 3.6), up, [[0, 13], [20, 13], [21, 12.6, 1], [22.2, 11.2, 1]], 'hi'));
  out.push(L(G.ribsOf(G.frameAlong(add(B, up, 3.6), up), 3, 3, 13, 1, P, { seams: true }), { tone: 'faint' }));
  out.push(turned(add(B, up, 25.8), up, [[0, 10.6], [1.2, 10.6], [1.6, 9.6, 1]], 'hi', { lit: true }));   // J1 cap ring
  out.push('</g>');

  // shoulder drum across the top of the base joint
  const j2 = joint(at3(J2, 10), n, 12.5, 27, 10.4);
  // upper arm: a tube from the shoulder drum to the elbow drum, with a collar at each end
  const ua0 = at3(J2, L2), ua1 = at3(J3, L2), uaLen = Math.hypot(...ua1.map((v, i) => v - ua0[i]));
  // the tube with a neck where it leaves each drum and a seam line a third of the way along
  const upper = turned(ua0, d2, [[0, 9.6], [15, 9.6], [17, 8.4, 1], [uaLen - 16, 8.4], [uaLen - 14, 9.4, 1], [uaLen, 9.4]], 'hi')
    + L(G.ribsOf(G.frameAlong(ua0, d2), uaLen * 0.36, uaLen * 0.36, 8.4, 1, P, {}), { tone: 'faint' });
  const j3 = joint(at3(J3, 11), n, 10.6, 22, 8.8);
  const fa0 = at3(J3, L3b), fa1 = at3(J4, L3b), faLen = Math.hypot(...fa1.map((v, i) => v - fa0[i]));
  const fore = turned(fa0, d3, [[0, 8.4], [13, 8.4], [15, 7, 1], [faLen - 14, 7], [faLen - 12, 8, 1], [faLen, 8]], 'hi');
  // wrist: wrist 1 on the lateral axis, wrist 2 hanging under it on the arm's axis, wrist 3 pointing down
  const j4c = at3(J4, 7);
  const j4 = joint(j4c, n, 8.6, 17, 7);
  const j5c = add(j4c, up, -15.5);
  const j5 = joint(j5c, u, 8.4, 16, 6.8);
  const j6c = add(j5c, up, -10);
  const j6 = turned(add(j6c, up, -8), up, [[0, 7.2, 1], [0.6, 8, 1], [1.4, 8.2], [9, 8.2]], 'hi')
    + turned(add(j6c, up, -8), up.map(v => -v), [[0, 7], [1.4, 7], [1.8, 6.2, 1]], 'hi', { lit: true });
  // tool flange with its bolt circle, then a two-finger gripper
  const tf0 = add(j6c, up, -9.8);
  const tool = turned(tf0, up.map(v => -v), [[0, 4.8], [2, 4.8]], 'mid')
    + k.dotsSvg(G.dotsOf(G.frameAlong(add(tf0, up, -2), up.map(v => -v)), 0, 3.6, 6, P), { size: 0.35 })
    + box(tf0[0] - 7, tf0[1] - 3.5, 14, 7, tf0[2] - 9, 7, 'mid', { r: 0.8, bevel: 0.4 })
    + box(tf0[0] - 6, tf0[1] - 2, 3, 4, tf0[2] - 17, 8, 'hi', { r: 0.3, bevel: 0.2 })
    + box(tf0[0] + 3, tf0[1] - 2, 3, 4, tf0[2] - 17, 8, 'hi', { r: 0.3, bevel: 0.2 });

  parts.push([depth(J2) - 0.01, j2], [depth(add(J2, d2, 43)), upper], [depth(J3), j3], [depth(add(J3, d3, 38)), fore],
    [depth(j4c), j4], [depth(j6c), j6 + tool], [depth(j5c), j5]);
  // tool below everything else of the wrist: wrist 3 and the gripper first, wrist 2 over them, wrist 1 on top
  const order = [upper, fore, j2, j3, j6 + tool, j5, j4];
  out.push(`<g class="ur-body">${order.join('')}</g>`);

  // ---- The work: a stand under the gripper with a fixture plate, two locating pins and a turned part waiting
  const [wx, wy] = [tf0[0], tf0[1]], st = { x: wx - 14, y: wy - 12, w: 28, d: 24, r: 1 }, top = tf0[2] - 34;
  const stand = [];
  for (const [x, y] of k.corners(st, 2.5)) stand.push(vcyl(x, y, 2.4, 0, 1, 'lo'), box(x - 1.8, y - 1.8, 3.6, 3.6, 1, top - 4, 'mid', { r: 0.4, bevel: 0.25 }));
  stand.push(S(k.slabOf(k.insetPlan(st, 1), 10, 1.6, P, 2, 0.3), { tone: 'lo' }));
  stand.push(S(k.slabOf(st, top - 3, 3, P, 3, 0.5), { tone: 'mid' }));
  const fp = { x: wx - 9, y: wy - 8, w: 18, d: 16, r: 0.6 };
  stand.push(S(k.slabOf(fp, top, 1.6, P, 3, 0.3), { tone: 'mid' }));
  stand.push(D(k.corners(fp, 1.6).map(([x, y]) => [x, y, top + 1.6]), { size: 0.4 }));
  for (const [x, y] of [[fp.x + 3, fp.y + 3], [fp.x + fp.w - 3, fp.y + fp.d - 3]]) stand.push(vcyl(x, y, 0.8, top + 1.6, 2.4, 'hi', { crease: 'none' }));
  stand.push(turned([wx, wy, top + 1.6], up, [[0, 4.4], [3, 4.4], [3.4, 3.8, 1], [3.6, 2.6], [7.6, 2.6], [8, 2.2, 1]], 'hi'));
  out.splice(standAt, 0, stand.join(''));
  // Where each joint sits, in world units, for callouts drawn over the figure (the robot workspace): base to wrist 3.
  const jointAt = [add(B, up, 14), at3(J2, 10), at3(J3, 11), j4c, j5c, add(j6c, up, -4)];
  return { svg: out.join(''), P, tool: [wx, wy], tfz: tf0[2], anchors: jointAt };
}

export function urArmFigure(opts = {}) {
  const { svg } = urArm(opts);
  const { width = 960, height = 900 } = opts;
  return k.figureSvg({ width, height, label: 'A UR cobot on its pedestal with its control box. A small Halberd PC sits on the control box and reads it over one network cable; nothing is installed on the robot.', body: svg, ...opts.figure });
}
