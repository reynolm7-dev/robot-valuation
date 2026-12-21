// A humanoid and a mobile robot, drawn with the same Anatomy iso kit as the UR cobot on the home page, for the fleet
// profiles and the website. Neither is any maker's robot: each is built the way robots of its kind are built.
// The lit parts are what the command centre follows: on the humanoid the hip, knee and shoulder joints (their
// temperature), on the mobile robot the battery gauge and the charging contacts (its battery and docking).
// World units are about 5 mm. x and y on the floor, z up; the camera looks from +x and +y.
import * as k from './vendor/iso-kit.js';
import * as G from './vendor/lathe.js';
import { artKit } from './machine-art.js';

// Outline and fill of a flat face given by its corners, on whatever side it lies.
const faceOf = (art, pts, style) => art.L(k.pathOf(pts.map(art.at), true), style);
const fillOf = (art, pts, cls) => `<path class="${cls}" d="${k.pathOf(pts.map(art.at), true)}"/>`;
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], NZ = [0, 0, -1], NX = [-1, 0, 0];

// The floor plate both figures stand on: feet, a groove, corner screws and a ruler strip along the front edge.
function plateOf(art, P, plate) {
  const { S, L, D, vcyl } = art, out = [], depth = p => k.depthOf(p, P);
  out.push(`<path class="iso-halo" d="${k.haloOf(plate, -14, 9, P)}"/>`);
  for (const [x, y] of [...k.corners(plate, 22)].sort((a, b) => depth([...a, 0]) - depth([...b, 0]))) out.push(vcyl(x, y, 8, -14, 2, 'lo'), vcyl(x, y, 6, -12, 4, 'mid'));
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
  return out.join('');
}

// ---- Humanoid ------------------------------------------------------------------------------------------------------
export function humanoid({ width = 760, height = 900, pad = 28, azimuth = 40, label = 'H-014' } = {}) {
  const plate = { x: -86, y: -64, w: 172, d: 128, r: 6 };
  const pts = [...k.boxCorners(plate, -14, 0), [0, 0, 330], [-60, 0, 290], [60, 0, 290]];
  const P = k.fitProjection(pts, width, height, { pad, azimuth });
  const art = artKit(P), { box, turned, rod, hose, S, L, D } = art;
  const out = [plateOf(art, P, plate)];
  // A joint drum across the body on x: rounded rims, and a lit cap with a rib on the end that faces the viewer (+x).
  const drum = (c, r, len, { lit = false, capR = r * 0.78 } = {}) => {
    const o = [c[0] - len / 2, c[1], c[2]], e = [c[0] + len / 2, c[1], c[2]];
    return turned(o, X, [[0, r - 1.4, 1], [0.6, r - 0.3, 1], [1.4, r], [len - 1.4, r], [len - 0.6, r - 0.3, 1], [len, r - 1.4, 1]], 'hi')
      + turned(e, X, [[0, capR], [1, capR], [1.4, capR - 0.6, 1], [1.6, capR - 1.6, 1], [1.6, 0]], 'hi', { lit })
      + L(G.ribsOf(G.frameAlong([e[0] + 1.6, e[1], e[2]], X), 0, 0, capR * 0.45, 1, P, {}), { tone: 'lo' });
  };
  // A limb segment hanging down z from top to bottom: a tube that narrows to a neck at each end, a seam a third down.
  const limb = (x, y, zTop, zBot, r0, r1) => { const len = zTop - zBot;
    return turned([x, y, zTop], NZ, [[0, r0 - 2.4, 1], [3, r0, 1], [len * 0.4, r0], [len - 4, r1], [len, r1 - 2.2, 1]], 'hi')
      + L(G.ribsOf(G.frameAlong([x, y, zTop], NZ), len * 0.34, len * 0.34, r0 - 0.4, 1, P, {}), { tone: 'faint' }); };

  // Feet: a sole plate with a toe seam and a heel block, the ankle drum on top.
  const foot = sx => {
    const f = [];
    f.push(box(sx - 12, -24, 24, 50, 0, 3, 'lo', { r: 2, bevel: 0.6 }));
    f.push(box(sx - 11, -22, 22, 44, 3, 9, 'mid', { r: 2.4, bevel: 1, inner: L(k.lineOnTop([sx - 11, 10], [sx + 11, 10], 12, P), { tone: 'lo' }) }));
    f.push(D([[sx - 8, 18, 12], [sx + 8, 18, 12], [sx - 8, -18, 12], [sx + 8, -18, 12]], { size: 0.45 }));
    f.push(box(sx - 7, -8, 14, 16, 12, 6, 'mid', { r: 1.2, bevel: 0.5 }));
    f.push(drum([sx, 0, 24], 6.5, 20));
    return f.join('');
  };
  // One leg: shin, knee drum (lit), thigh, a cable from the thigh into the knee.
  const leg = sx => [foot(sx), limb(sx, 0, 92, 26, 10.5, 8), drum([sx, 0, 98], 11.5, 26, { lit: true }),
    limb(sx, 0, 166, 104, 12.5, 10.5),
    hose([[sx - 9, -8, 150], [sx - 10, -11, 120], [sx - 9, -10, 104]], 0.9, 'lo')].join('');
  // One arm hanging down: shoulder drum (lit), upper arm, elbow, forearm, wrist and a three-finger hand.
  const arm = (sx, side) => {
    const a = [], ex = sx + side * 4;
    a.push(drum([sx, 0, 262], 12, 22, { lit: true }));
    a.push(limb(ex, 0, 252, 204, 9.5, 8));
    a.push(drum([ex, 0, 198], 8.4, 18));
    a.push(limb(ex, 3, 190, 146, 8, 6.4));
    a.push(turned([ex, 3, 146], NZ, [[0, 5.6], [5, 5.6], [5.6, 5, 1]], 'mid'));
    a.push(box(ex - 4.5, -4, 9, 14, 120, 20, 'mid', { r: 1.6, bevel: 0.6 }));
    for (const [fy, len] of [[-2.5, 16], [2.5, 18], [7.5, 16]]) a.push(box(ex - 2, fy - 1.6, 4, 3.2, 120 - len, len, 'hi', { r: 0.8, bevel: 0.3 }), box(ex - 2.4, fy - 2, 4.8, 4, 120 - len * 0.5 - 2, 3, 'lo', { r: 0.6, bevel: 0.2 }));
    a.push(box(ex - 2, 7.5, 4, 3, 126, 12, 'hi', { r: 0.8, bevel: 0.3 }));
    return a.join('');
  };
  // Pelvis: a short block with the hip drums along it (both lit), a seam round it.
  const pelvis = () => [box(-28, -16, 56, 32, 162, 22, 'mid', { r: 4, bevel: 1.2, inner: L(k.sideSeam({ x: -28, y: -16, w: 56, d: 32, r: 4 }, 172, P), { tone: 'faint' }) }),
    drum([-20, 0, 170], 12.5, 18, { lit: true }), drum([20, 0, 170], 12.5, 18, { lit: true })].join('');
  // Torso: a waist joint, the chest shell with a front panel, a status bar, a battery pack on the back, the neck.
  const torso = () => {
    const t = [];
    t.push(turned([0, 0, 184], Z, [[0, 15], [6, 15], [7, 14, 1]], 'mid'));
    t.push(L(G.ribsOf(G.frameAlong([0, 0, 184], Z), 3, 3, 15, 1, P, { seams: true }), { tone: 'faint' }));
    // abdomen: narrower, with a seam; the chest shell over it, wider at the shoulders
    const ab = { x: -23, y: -16, w: 46, d: 32, r: 6 };
    t.push(S(k.slabOf(ab, 190, 28, P, 6, 1.2), { tone: 'mid', inner: L(k.sideSeam(ab, 204, P), { tone: 'faint' }) }));
    const ch = { x: -32, y: -20, w: 64, d: 40, r: 8 };
    t.push(box(-26, -25, 52, 10, 222, 46, 'lo', { r: 3, bevel: 1 }));                                   // battery pack behind
    t.push(box(-40, -10, 9, 20, 252, 20, 'mid', { r: 2, bevel: 0.6 }));                                 // far shoulder yoke
    t.push(S(k.slabOf(ch, 218, 55, P, 8, 2.4), { tone: 'hi', inner: L(k.sideSeam(ch, 262, P), { tone: 'faint' }) }));
    const fy = ch.y + ch.d;
    t.push(faceOf(art, [[-20, fy, 224], [20, fy, 224], [20, fy, 258], [-20, fy, 258]], { tone: 'lo' }));      // chest panel
    t.push(D([[-17, fy, 227], [17, fy, 227], [-17, fy, 255], [17, fy, 255]], { size: 0.4 }));
    const vents = []; for (let z = 229; z <= 240; z += 2.8) vents.push(k.segment([-12, fy, z], [12, fy, z], P));
    t.push(L(vents.join(''), { tone: 'lo' }));
    t.push(fillOf(art, [[-14, fy, 246], [14, fy, 246], [14, fy, 250], [-14, fy, 250]], 'lf-glass'));         // status bar
    t.push(D([[-9, fy, 248], [-3, fy, 248], [3, fy, 248]], { size: 0.7, tone: 'hi', className: 'hm-led' }));
    t.push(k.faceTextSvg(k.sideMatrix([-17, fy], 211, P, 'left'), label, { size: 3, tone: 'mid' }));
    // shoulder yokes either side, which the shoulder drums turn in
    t.push(box(31, -10, 9, 20, 252, 20, 'mid', { r: 2, bevel: 0.6 }));
    t.push(rod([0, 0, 273], Z, 6.5, 12, 'mid'));
    t.push(L(G.ribsOf(G.frameAlong([0, 0, 273], Z), 4, 8, 6.5, 2, P, {}), { tone: 'faint' }));
    return t.join('');
  };
  // Head: a rounded shell with a visor across the front, two sensor windows and a seam over the crown.
  const head = () => {
    const hd = { x: -16, y: -16, w: 32, d: 34, r: 11 };
    const h = [S(k.slabOf(hd, 284, 36, P, 10, 5), { tone: 'hi', inner: L(k.sideSeam(hd, 312, P), { tone: 'faint' }) })];
    const fy = hd.y + hd.d;
    h.push(fillOf(art, [[-12, fy, 294], [12, fy, 294], [12, fy, 306], [-12, fy, 306]], 'lf-glass'));
    h.push(faceOf(art, [[-12, fy, 294], [12, fy, 294], [12, fy, 306], [-12, fy, 306]], { tone: 'mid' }));
    h.push(L(k.segment([-9, fy, 295], [-6, fy, 305], P) + k.segment([-5, fy, 295], [-2, fy, 305], P), { tone: 'faint' }));
    h.push(D([[-5, fy, 300], [5, fy, 300]], { size: 1.1, tone: 'hi', className: 'hm-eye' }));
    h.push(L(k.lineOnTop([-13, 0], [13, 0], 320, P), { tone: 'lo' }));
    h.push(turned([16, 1, 302], X, [[0, 6], [2, 6], [2.6, 5, 1], [2.8, 0]], 'mid'));                      // ear sensor
    return h.join('');
  };
  // Far to near: the far arm and leg (x -), the pelvis and torso, then the near leg and arm (x +).
  out.push('<g class="hm-body">', arm(-46, -1), leg(-20), pelvis(), leg(20), torso(), head(), arm(46, 1), '</g>');
  // Callout points, in the order of HUMANOID_JOINTS (it faces +y, so its left is -x), then the battery behind the chest.
  const anchors = [[-29, 0, 170], [29, 0, 170], [-33, 0, 98], [33, 0, 98], [-57, 0, 262], [57, 0, 262], [0, 20, 240]];
  return { svg: out.join(''), P, anchors };
}
export function humanoidFigure(opts = {}) {
  const { width = 760, height = 900 } = opts;
  return k.figureSvg({ width, height, label: 'A humanoid robot standing on a plate. Its hip, knee and shoulder joints are picked out: those are the joints whose temperature the command centre follows.', body: humanoid(opts).svg, ...opts.figure });
}

// ---- Mobile robot --------------------------------------------------------------------------------------------------
export function amr({ width = 960, height = 720, pad = 28, azimuth = 34, label = 'AMR-008' } = {}) {
  const plate = { x: -150, y: -96, w: 300, d: 192, r: 6 };
  const pts = [...k.boxCorners(plate, -14, 0), [-20, -26, 130], [96, 60, 110]];
  const P = k.fitProjection(pts, width, height, { pad, azimuth });
  const art = artKit(P), { box, vcyl, turned, rod, hose, S, L, D } = art;
  const out = [plateOf(art, P, plate), '<g class="hm-body">'];
  // The charging dock at the back: a floor plate, a column with its contact plate (lit), a cable to the wall socket.
  const dk = { x: -146, y: -12, w: 40, d: 48, r: 2 };
  out.push(hose([[-140, 2, 8], [-140, -8, 4], [-140, -40, 1.6], [-140, -80, 1.6]], 1.4, 'lo'));
  out.push(S(k.slabOf(dk, 0, 3, P, 3, 0.6), { tone: 'lo' }));
  out.push(D(k.corners(dk, 3.5).map(([x, y]) => [x, y, 3]), { size: 0.45 }));
  out.push(box(-146, -2, 18, 30, 3, 58, 'mid', { r: 2, bevel: 0.8, inner: L(k.sideSeam({ x: -146, y: -2, w: 18, d: 30, r: 2 }, 46, P), { tone: 'faint' }) }));
  out.push(box(-128, 4, 3, 18, 14, 14, 'hi', { r: 0.6, bevel: 0.3, lit: true }));                      // charging contacts
  out.push(D([[-125, 8, 21], [-125, 18, 21]], { size: 0.7, tone: 'hi' }));
  out.push(fillOf(art, [[-146, 28, 40], [-132, 28, 40], [-132, 28, 50], [-146, 28, 50]], 'lf-glass'));      // dock status window
  out.push(D([[-139, 28, 45]], { size: 0.8, tone: 'hi', className: 'hm-led' }));

  // Chassis: a low body with rounded corners, a black bumper band round its foot and a seam under the deck.
  const ch = { x: -84, y: -54, w: 180, d: 116, r: 10 };
  const z0 = 12;
  // Drive wheels in the side pockets and casters at the corners, under the chassis: drawn first.
  for (const [x, y] of [[-64, -44], [76, -44], [-64, 52], [76, 52]]) out.push(vcyl(x, y, 4.5, 2, 6, 'lo'), vcyl(x, y, 2, 8, 4, 'mid'));
  out.push(turned([6, -56, 13], Y, [[0, 11], [5, 11], [5.4, 10, 1]], 'lo'));
  out.push(box(ch.x, ch.y, ch.w, ch.d, z0, 6, 'lo', { r: ch.r, bevel: 1 }));                         // bumper band
  out.push(S(k.slabOf(ch, z0 + 6, 46, P, 8, 2), { tone: 'hi', inner: L(k.sideSeam(ch, z0 + 40, P), { tone: 'faint' }) }));
  const fy = ch.y + ch.d, fx = ch.x + ch.w, zt = z0 + 52;
  // The near drive wheel shows through a pocket in the +y side, with its hub and five bolts.
  out.push(fillOf(art, [[-8, fy, z0 + 2], [20, fy, z0 + 2], [20, fy, z0 + 26], [-8, fy, z0 + 26]], 'lf-glass'));
  out.push(turned([6, fy - 4, 13], Y, [[0, 11], [4, 11], [4.4, 10, 1], [4.6, 5]], 'lo'));
  out.push(turned([6, fy + 0.6, 13], Y, [[0, 5], [1.2, 5], [1.6, 4, 1]], 'mid'));
  out.push(k.dotsSvg(G.dotsOf(G.frameAlong([6, fy + 0.6, 13], Y), 1.6, 3, 5, P), { size: 0.35 }));
  out.push(faceOf(art, [[-8, fy, z0 + 2], [20, fy, z0 + 2], [20, fy, z0 + 26], [-8, fy, z0 + 26]], { tone: 'mid' }));
  // Side panel: the battery gauge (lit), a rating plate, the maker's plate left blank, screws at the panel corners.
  out.push(fillOf(art, [[34, fy, z0 + 22], [74, fy, z0 + 22], [74, fy, z0 + 30], [34, fy, z0 + 30]], 'lf-glass'));
  const cells = []; for (let i = 0; i < 6; i++) cells.push(box(36 + i * 6.4, fy, 5, 0.6, z0 + 23.5, 5, 'hi', { r: 0.2, bevel: 0.1, lit: i < 4 }));
  out.push(cells.join(''));
  out.push(faceOf(art, [[-70, fy, z0 + 16], [-30, fy, z0 + 16], [-30, fy, z0 + 32], [-70, fy, z0 + 32]], { tone: 'mid' }));
  out.push(L([z0 + 27.5, z0 + 24, z0 + 20.5].map(z => k.segment([-66, fy, z], [z === z0 + 20.5 ? -44 : -34, fy, z], P)).join(''), { tone: 'lo', free: true }));
  out.push(D([[-80, fy, z0 + 10], [92, fy, z0 + 10], [-80, fy, z0 + 42], [92, fy, z0 + 42]], { size: 0.45 }));
  out.push(k.faceTextSvg(k.sideMatrix([-66, fy], z0 + 34.5, P, 'left'), label, { size: 3.2, tone: 'mid' }));
  // Front (+x) face: the safety scanner in a cut-out at the corner, an e-stop, two headlight windows.
  out.push(fillOf(art, [[fx, -30, z0 + 22], [fx, 30, z0 + 22], [fx, 30, z0 + 32], [fx, -30, z0 + 32]], 'lf-glass'));
  out.push(faceOf(art, [[fx, -30, z0 + 22], [fx, 30, z0 + 22], [fx, 30, z0 + 32], [fx, -30, z0 + 32]], { tone: 'mid' }));
  out.push(L(k.segment([fx, -26, z0 + 22], [fx, -22, z0 + 32], P) + k.segment([fx, -21, z0 + 22], [fx, -17, z0 + 32], P), { tone: 'faint' }));
  out.push(D([[fx, -42, z0 + 30], [fx, 42, z0 + 30]], { size: 1.2, tone: 'hi' }));
  // Scanner heads on the front-right and back-left corners: a turned cap with a dark window band.
  for (const [x, y] of [[fx - 8, fy - 8], [ch.x + 8, ch.y + 8]]) {
    out.push(turned([x, y, zt], Z, [[0, 8], [3, 8], [3.2, 7.6, 1]], 'mid'));
    out.push(turned([x, y, zt + 3.2], Z, [[0, 7], [6, 7]], 'lo'));
    out.push(turned([x, y, zt + 9.2], Z, [[0, 7.6], [2, 7.6], [2.6, 6.4, 1], [2.8, 0]], 'mid'));
  }
  // Top deck: an inset tread plate, and the lift module with a tote of parts on it.
  const deck = k.insetPlan(ch, 8);
  out.push(L(k.planOutline(deck, zt, P), { tone: 'lo' }));
  const tread = []; for (let x = deck.x + 6; x < deck.x + deck.w - 4; x += 7) tread.push(k.lineOnTop([x, deck.y + 4], [x + 3, deck.y + deck.d - 4], zt, P));
  out.push(L(tread.join(''), { tone: 'faint' }));
  out.push(box(-50, -34, 110, 76, zt, 8, 'mid', { r: 3, bevel: 0.8 }));
  for (const [x, y] of [[-42, -26], [52, -26], [-42, 34], [52, 34]]) out.push(rod([x, y, zt + 8], Z, 3.2, 10, 'hi'));
  out.push(box(-48, -32, 106, 72, zt + 18, 4, 'mid', { r: 2.4, bevel: 0.6 }));
  // The tote: walls with hand holes and ribs, a seam under the rim.
  const tz = zt + 22, tote = { x: -40, y: -26, w: 90, d: 60, r: 3 };
  out.push(S(k.slabOf(tote, tz, 40, P, 6, 1.2), { tone: 'lo', inner: L(k.sideSeam(tote, tz + 34, P), { tone: 'mid' }) }));
  const ty = tote.y + tote.d, tx = tote.x + tote.w;
  out.push(fillOf(art, [[-10, ty, tz + 26], [20, ty, tz + 26], [20, ty, tz + 31], [-10, ty, tz + 31]], 'lf-glass'));
  out.push(L([[-30, ty], [40, ty]].map(([x, y]) => k.segment([x, y, tz + 4], [x, y, tz + 32], P)).join('') + [-14, 14].map(y => k.segment([tx, y, tz + 4], [tx, y, tz + 32], P)).join(''), { tone: 'mid' }));
  // Parts inside the tote: three turned blanks standing in a row, their tops showing over the rim.
  for (const x of [-22, 4, 30]) out.push(turned([x, 4, tz + 24], Z, [[0, 9], [14, 9], [14.6, 8.2, 1], [15, 4], [21, 4], [21.4, 3.4, 1]], 'hi'));
  out.push(L(k.planOutline(k.insetPlan(tote, 1.4), tz + 40, P), { tone: 'mid' }));
  out.push('</g>');
  // Callout points, in the order of the workspace's mobile robot parts: battery gauge, front scanner, drive wheel, dock contacts.
  const anchors = [[54, fy, z0 + 26], [fx - 8, fy - 8, zt + 6], [6, fy, 13], [-128, 13, 21]];
  return { svg: out.join(''), P, anchors };
}
export function amrFigure(opts = {}) {
  const { width = 960, height = 720 } = opts;
  return k.figureSvg({ width, height, label: 'A mobile robot carrying a tote of parts, beside its charging dock. Its battery gauge and the dock\'s contacts are picked out: the command centre follows its battery and its docking.', body: amr(opts).svg, ...opts.figure });
}
