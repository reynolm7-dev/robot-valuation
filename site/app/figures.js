// Drawn figures for the app, made with the Anatomy iso kit (vendor/iso-kit.js).
//
// comparator(): the Health tab's joint-current gauge. A dial indicator on a stand, zeroed on a master block whose height
// is the joint's baseline current, reads a second block whose height is this week's current. The needle turns by the
// rise against the baseline, one division per 1%, and the bezel is marked where the monitor's own watch and act limits
// sit. Every number on it comes from the analysis: the block heights are the two currents to scale, and the readout
// prints them.
import * as k from './vendor/iso-kit.js';
import { esc } from './api.js';

const W = 600, H = 380;
const PLATE = { x: -128, y: -64, w: 262, d: 128, r: 8 }, PLATE_H = 12, FOOT_H = 5;
const MAG = { x: -112, y: -20, w: 44, d: 40, r: 3 }, MAG_H = 24;
const POST = [-98, 0], POST_TOP = 122, CLAMP_Z = 100;
const DIAL = [58, 0], DIAL_R = 20, DIAL_Z = 82, DIAL_H = 10, DIAL_TOP = DIAL_Z + DIAL_H;
const RAIL_FROM = 2, RAIL_TO = 124;
const CARRIAGE = { x: -28, y: -24, w: 56, d: 48, r: 3 }, CARRIAGE_Z = 3, CARRIAGE_TOP = 8;
const MASTER = 18;                       // the baseline block's height; this week's block is MASTER × now / base
const BLOCK_W = 17, STEP = 22, FIRST = -22, TIP_R = 2.6;
const PER_TURN = MASTER * 0.5;           // one turn of the needle = a 50% rise = 100 divisions of 1%

const P = k.fitProjection(
  [...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0), [POST[0], POST[1], POST_TOP + 2], [DIAL[0] + DIAL_R, 0, DIAL_TOP]],
  W, H, { pad: 30, azimuth: 42 });
const at = p => k.iso(p, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (pts, style) => k.dotsSvg(pts, style);
const byDepth = pts => [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
const centreOf = i => FIRST + STEP * i + BLOCK_W / 2;
const stopFor = i => DIAL[0] - centreOf(i);   // carriage x that puts block i under the plunger
const onDial = (turn, r) => { const a = turn * Math.PI * 2; return [DIAL[0] + Math.sin(a) * r, DIAL[1] - Math.cos(a) * r]; };

function plate(label) {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
  for (const [x, y] of byDepth(k.corners(PLATE, 22))) {
    out.push(S(k.cylinder(x, y, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: 'lo' }));
    out.push(S(k.cylinder(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: 'mid' }));
  }
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: 'mid' }));
  out.push(L(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: 'lo' }));
  const screws = k.corners(PLATE, 10);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(''), { tone: 'lo' }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
  // ruler strip along the front edge
  const strip = { x: -110, y: PLATE.y + PLATE.d - 15, w: 230, d: 7, r: 1 };
  out.push(S(k.slabOf(strip, 0, 0.6, P, 3), { tone: 'lo', crease: 'none' }));
  const ticks = k.topTicks(strip.x + 4, strip.x + strip.w - 4, 4, 5, strip.y + 0.8, 0.6, [2, 3.6], P);
  out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
  out.push(D([at([strip.x + 2, strip.y + 3.5, 0.6]), at([strip.x + strip.w - 2, strip.y + 3.5, 0.6])], { size: 0.45 }));
  // label plate at the back left, engraved with the joint's name
  const tag = { x: -60, y: PLATE.y + 8, w: 48, d: 14, r: 1.2 };
  out.push(S(k.slabOf(tag, 0, 0.8, P, 3, 0.3), { tone: 'mid', crease: 'none' }));
  out.push(D([at([tag.x + 2.4, tag.y + 7, 0.8]), at([tag.x + tag.w - 2.4, tag.y + 7, 0.8])], { size: 0.4 }));
  out.push(k.faceTextSvg(k.topMatrix([tag.x + tag.w / 2, tag.y + 8.6], 0.8, P, 'x'), label.toUpperCase(), { size: 3.4, tone: 'hi', anchor: 'middle' }));
  return out.join('');
}

function rails() {
  const out = [];
  for (const y of [-20, 15]) {
    out.push(S(k.slabOf({ x: RAIL_FROM, y, w: RAIL_TO - RAIL_FROM, d: 5, r: 1 }, 0, 3, P, 3, 0.4), { tone: 'mid' }));
    out.push(D([RAIL_FROM + 6, RAIL_TO - 6].map(x => at([x, y + 2.5, 3])), { size: 0.4 }));
  }
  for (const x of [RAIL_FROM - 5, RAIL_TO]) {
    out.push(S(k.slabOf({ x, y: -23, w: 5, d: 46, r: 1.2 }, 0, 7, P, 3, 0.5), { tone: 'mid' }));
    out.push(D([at([x + 2.5, -18, 7]), at([x + 2.5, 18, 7])], { size: 0.45 }));
  }
  return out.join('');
}

function stand() {
  const out = [];
  out.push(S(k.slabOf(MAG, 0, 11, P, 6, 0.8), { tone: 'mid' }));
  out.push(S(k.slabOf(k.insetPlan(MAG, 0.8), 11, MAG_H - 11, P, 6, 0.8), { tone: 'mid' }));
  out.push(L(k.planOutline(k.insetPlan(MAG, 3), MAG_H, P), { tone: 'faint' }));
  out.push(D([at([MAG.x + 5, MAG.y + 5, MAG_H]), at([MAG.x + 5, MAG.y + MAG.d - 5, MAG_H]), at([MAG.x + MAG.w - 5, MAG.y + 5, MAG_H])], { size: 0.45 }));
  const knob = [MAG.x + 32, MAG.y + 28];
  out.push(S(k.cylinder(knob[0], knob[1], 6, MAG_H, 4, P, 32), { tone: 'mid' }));
  out.push(L(k.knurl(knob[0], knob[1], 6, MAG_H, MAG_H + 4, 36, P), { tone: 'lo' }));
  out.push(L(k.lineOnTop([knob[0], knob[1]], [knob[0] + 6, knob[1]], MAG_H + 4, P), { tone: 'hi' }));
  out.push(D([at([knob[0], knob[1], MAG_H + 4])], { size: 0.5, tone: 'hi' }));
  out.push(S(k.cylinder(POST[0], POST[1], 5, MAG_H, 4, P, 28), { tone: 'mid' }));
  const clamp = { x: POST[0] - 7, y: POST[1] - 7, w: 14, d: 14, r: 2.5 };
  out.push(S(k.cylinder(POST[0], POST[1], 3.2, MAG_H + 4, CLAMP_Z - 4 - MAG_H - 4, P, 28), { tone: 'mid', crease: 'none' }));
  out.push(L([60, 80].map(z => k.sideArc(POST[0], POST[1], 3.2, z, P, 16)).join(''), { tone: 'faint' }));
  out.push(S(k.slabOf(clamp, CLAMP_Z - 4, 12, P, 4, 0.6), { tone: 'mid' }));
  out.push(S(k.cylinder(POST[0], POST[1], 3.2, CLAMP_Z + 8, POST_TOP - CLAMP_Z - 8, P, 28), { tone: 'mid', crease: 'none' }));
  out.push(S(k.cylinder(POST[0], POST[1], 3.8, POST_TOP, 2, P, 28), { tone: 'mid' }));
  const arm = { x: POST[0] + 7, y: -3, w: DIAL[0] - DIAL_R - POST[0] - 7 + 2, d: 6, r: 2 };
  out.push(S(k.slabOf(arm, CLAMP_Z, 4, P, 4, 0.5), { tone: 'mid' }));
  out.push(D([at([arm.x + 4, 0, CLAMP_Z + 4]), at([arm.x + arm.w - 5, 0, CLAMP_Z + 4])], { size: 0.45 }));
  const thumb = [clamp.x + 7, clamp.y + clamp.d + 3];
  out.push(S(k.slabOf({ x: thumb[0] - 1.4, y: clamp.y + clamp.d, w: 2.8, d: 3, r: 0.8 }, CLAMP_Z + 1, 4, P, 2), { tone: 'mid', crease: 'none' }));
  out.push(S(k.cylinder(thumb[0], thumb[1] + 1.4, 2.6, CLAMP_Z, 6, P, 20), { tone: 'mid' }));
  out.push(L(k.knurl(thumb[0], thumb[1] + 1.4, 2.6, CLAMP_Z, CLAMP_Z + 6, 18, P), { tone: 'lo' }));
  return out.join('');
}

function carriage(heights) {
  const out = [`<path class="iso-halo" d="${k.haloOf(k.insetPlan(CARRIAGE, 3), CARRIAGE_Z, 0.1, P)}" style="filter:blur(4px)"/>`];
  out.push(S(k.slabOf(CARRIAGE, CARRIAGE_Z, CARRIAGE_TOP - CARRIAGE_Z, P, 5, 0.6), { tone: 'mid' }));
  out.push(D([-22, -8, 8, 22].map(x => at([x, CARRIAGE.y + CARRIAGE.d - 2.6, CARRIAGE_TOP])), { size: 0.4, tone: 'lo' }));
  out.push(L(k.lineOnTop([CARRIAGE.x, -15.5], [CARRIAGE.x + CARRIAGE.w, -15.5], CARRIAGE_TOP, P), { tone: 'faint' }));
  out.push(L(k.lineOnTop([CARRIAGE.x, 15.5], [CARRIAGE.x + CARRIAGE.w, 15.5], CARRIAGE_TOP, P), { tone: 'faint' }));
  heights.forEach((h, i) => {
    const plan = { x: FIRST + STEP * i, y: -12, w: BLOCK_W, d: 24, r: 1 };
    out.push(S(k.slabOf(plan, CARRIAGE_TOP, h, P, 3, 0.5), { tone: 'hi', crease: 'lo' }));
    out.push(L(k.planOutline(k.insetPlan(plan, 2), CARRIAGE_TOP + h, P, 3), { tone: 'faint' }));
  });
  const handle = [CARRIAGE.x + CARRIAGE.w - 8, CARRIAGE.y + CARRIAGE.d + 3];
  out.push(S(k.slabOf({ x: handle[0] - 2, y: CARRIAGE.y + CARRIAGE.d - 1, w: 4, d: 4, r: 1 }, CARRIAGE_Z + 1, 3, P, 2), { tone: 'mid', crease: 'none' }));
  out.push(S(k.cylinder(handle[0], handle[1] + 1, 3, CARRIAGE_Z, 5, P, 20), { tone: 'mid' }));
  out.push(L(k.knurl(handle[0], handle[1] + 1, 3, CARRIAGE_Z, CARRIAGE_Z + 5, 18, P), { tone: 'lo' }));
  return out.join('');
}

const plunger = () => S(k.cylinder(DIAL[0], DIAL[1], TIP_R, 0, 2.4, P, 20), { tone: 'hi', lit: true })
  + S(k.cylinder(DIAL[0], DIAL[1], 1.4, 2.4, 50, P, 16), { tone: 'hi', crease: 'none', lit: true });

// an arc on the dial face, from one turn fraction to another
const arc = (from, to, r) => { const pts = []; for (let i = 0; i <= 24; i++) pts.push(onDial(from + (to - from) * i / 24, r)); return k.onTop(pts, DIAL_TOP, P); };

function dial(limits) {
  const out = [];
  const [x, y] = DIAL;
  out.push(S(k.cylinder(x, y, 2.9, 54, DIAL_Z - 54, P, 20), { tone: 'mid' }));
  out.push(L(k.sideArc(x, y, 2.9, 60, P, 12), { tone: 'lo' }));
  out.push(S(k.slabOf({ x: x - DIAL_R - 6, y: -4, w: 8, d: 8, r: 1.5 }, DIAL_Z + 2, CLAMP_Z - DIAL_Z - 2, P, 3, 0.4), { tone: 'mid' }));
  out.push(S(k.cylinder(x, y, DIAL_R, DIAL_Z, DIAL_H, P, 64, 0.8), { tone: 'hi', crease: 'lo' }));
  out.push(L(k.knurl(x, y, DIAL_R, DIAL_TOP - 3.4, DIAL_TOP, 84, P, 0.3), { tone: 'lo' }));
  out.push(L(k.sideArc(x, y, DIAL_R, DIAL_TOP - 3.4, P, 40), { tone: 'faint' }));
  out.push(L(k.ring(x, y, DIAL_R - 2.2, DIAL_TOP, P, 64), { tone: 'lo' }));
  // the monitor's limits on the bezel: watch from the first limit, act from the second, as turns of the needle
  const turn = rise => rise * MASTER / PER_TURN;
  out.push(L(arc(turn(limits[0]), turn(limits[1]), DIAL_R - 1.1), { tone: 'watch' }));
  out.push(L(arc(turn(limits[1]), 0.97, DIAL_R - 1.1), { tone: 'act' }));
  const ticks = k.radialTicks(x, y, DIAL_R - 3, 100, 10, DIAL_TOP, [1.1, 2.6], P);
  out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
  out.push(S(k.slabOf({ x: x + DIAL_R - 1, y: -2.4, w: 5, d: 4.8, r: 1.2 }, DIAL_Z + 2, 5, P, 3), { tone: 'mid' }));
  out.push(S(k.slabOf({ x: x + DIAL_R + 3.6, y: -3.2, w: 2.6, d: 6.4, r: 1.2 }, DIAL_Z + 1.2, 6.6, P, 3), { tone: 'mid' }));
  out.push(L(k.ring(x, y, 1.6, DIAL_TOP, P, 16), { tone: 'mid' }));
  out.push(k.faceTextSvg(k.topMatrix([x, y + 9], DIAL_TOP, P, 'x'), '1 %', { size: 2.4, tone: 'lo', anchor: 'middle' }));
  return out.join('');
}

const needleAt = turn => { const a = turn * Math.PI * 2; return k.lineOnTop([DIAL[0] - Math.sin(a) * 3.4, DIAL[1] + Math.cos(a) * 3.4], onDial(turn, DIAL_R - 4), DIAL_TOP + 0.2, P); };

// joint: its name; base and now: mean current while moving, amps; limits: [watch, act] rises
export function comparator({ joint, base, now, limits }) {
  const rise = now / base - 1;
  const h = Math.max(6, Math.min(34, MASTER * now / base));   // the drawn block, held to what fits under the plunger
  const pct = r => { const n = Math.round(r * 100); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`; };
  const label = `A dial indicator on a stand, zeroed on a master block as tall as the ${joint.toLowerCase()} joint's baseline current, ${base.toFixed(2)} A. Beside it on the carriage, a second block as tall as this week's current, ${now.toFixed(2)} A. Under the second block the needle reads ${pct(rise)}.`;
  const svg = k.figureSvg({ width: W, height: H, label, body: [
    plate(joint), rails(), stand(),
    `<g data-part="carriage" transform="${k.translateAlong(P, [stopFor(1), 0, 0])}">${carriage([MASTER, h])}</g>`,
    `<g data-part="plunger" transform="${k.translateAlong(P, [0, 0, CARRIAGE_TOP + h])}">${plunger()}</g>`,
    dial(limits),
    `<path data-part="needle" class="iso-line" data-tone="lit" data-free="start" d="${needleAt((h - MASTER) / PER_TURN)}" style="stroke-width:1.2"/>`,
  ] });
  const readNow = `This week ${now.toFixed(2)} A, ${pct(rise)}`;
  const html = k.plateHtml({
    fig: 'Fig 1', title: `${joint} current`, hint: 'Hover or use arrow keys', readout: readNow,
    keys: [
      { mark: 'lit', label: 'Plunger and needle: the reading' },
      { mark: 'raised', label: `Blocks to scale: baseline ${base.toFixed(2)} A, this week ${now.toFixed(2)} A` },
      { mark: 'watch', label: `Watch from ${Math.round(limits[0] * 100)}%` },
      { mark: 'act', label: `Act from ${Math.round(limits[1] * 100)}%` },
    ],
    caption: `The ${joint.toLowerCase()} joint's mean current while moving, this week against its own first days. The gauge is zeroed on the baseline block; one division is a 1% rise.`,
    body: `<div class="iso-stage" tabindex="0" role="slider" aria-label="Move the carriage between the baseline block and this week's block" aria-valuemin="0" aria-valuemax="1" aria-valuenow="1" aria-valuetext="${esc(readNow)}">${svg}</div>`,
  });
  return { html: `<div class="iso">${html}</div>`, mount: root => mountComparator(root, { h, base, now, rise, pct }) };
}

function mountComparator(root, { h, base, now, rise, pct }) {
  const stage = root.querySelector('.iso-stage'); if (!stage) return;
  const svg = stage.querySelector('svg');
  const carriageEl = svg.querySelector('[data-part="carriage"]'), plungerEl = svg.querySelector('[data-part="plunger"]'), needle = svg.querySelector('[data-part="needle"]');
  const readout = root.querySelector('[data-readout]');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const heights = [MASTER, h], stops = [stopFor(0), stopFor(1)];
  const reach = [stops[1] - 6, stops[0] + 6];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const under = cx => heights.findIndex((_, i) => { const from = cx + FIRST + STEP * i; return DIAL[0] >= from && DIAL[0] <= from + BLOCK_W; });
  const heightUnder = cx => { let top = 0; heights.forEach((hh, i) => { const from = cx + FIRST + STEP * i; if (from + BLOCK_W > DIAL[0] - TIP_R && from < DIAL[0] + TIP_R) top = Math.max(top, hh); }); return CARRIAGE_TOP + top; };
  let x = still ? stops[1] : stops[0], target = stops[1], tip = { at: heightUnder(x), rate: 0 };
  let frame = 0, last = 0, clock = 0, touring = !still, visible = false, idle = 0;
  const texts = [`Baseline ${base.toFixed(2)} A, the zero`, `This week ${now.toFixed(2)} A, ${pct(rise)}`];
  function draw() {
    carriageEl.setAttribute('transform', k.translateAlong(P, [x, 0, 0]));
    plungerEl.setAttribute('transform', k.translateAlong(P, [0, 0, tip.at]));
    needle.setAttribute('d', needleAt((tip.at - CARRIAGE_TOP - MASTER) / PER_TURN));
    const i = under(x), text = i < 0 ? 'Between blocks' : texts[i];
    if (readout.textContent !== text) readout.textContent = text;
    stage.setAttribute('aria-valuenow', String(Math.max(0, i))); stage.setAttribute('aria-valuetext', text);
  }
  function tick(t) {
    if (!root.isConnected) return;
    const dt = last ? Math.min((t - last) / 1000, 1 / 30) : 1 / 60; last = t;
    if (touring) { clock += dt; target = stops[Math.floor(clock / 3) % 2 ? 0 : 1]; }
    x = still ? target : x + (target - x) * (1 - Math.exp(-dt / 0.28));
    if (Math.abs(target - x) < 0.01) x = target;
    const want = heightUnder(x);
    for (let s = 0; s < 4; s++) { tip.rate += ((want - tip.at) * 420 - tip.rate * 26) * dt / 4; tip.at += tip.rate * dt / 4; }
    if (still || (Math.abs(want - tip.at) < 0.005 && Math.abs(tip.rate) < 0.005)) { tip.at = want; tip.rate = 0; }
    draw();
    const settled = !touring && x === target && tip.rate === 0;
    frame = visible && !settled ? requestAnimationFrame(tick) : 0;
  }
  const run = () => { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } };
  const steer = to => { touring = false; target = clamp(to, reach[0], reach[1]); clearTimeout(idle); idle = setTimeout(() => { touring = !still; clock = 0; run(); }, 4000); run(); };
  new IntersectionObserver(e => { visible = e[e.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: '120px 0px' }).observe(stage);
  stage.addEventListener('pointermove', e => { const b = svg.getBoundingClientRect(); const share = clamp(((e.clientX - b.left) / b.width - 0.25) / 0.5, 0, 1); steer(reach[0] + share * (reach[1] - reach[0])); });
  stage.addEventListener('keydown', e => {
    const to = { ArrowLeft: 1, ArrowDown: 1, End: 1, ArrowRight: 0, ArrowUp: 0, Home: 0 }[e.key];
    if (to == null) return; e.preventDefault(); steer(stops[to]);
  });
  draw();
}
