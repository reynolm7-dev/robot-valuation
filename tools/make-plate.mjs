// Draws the brand plate: a modern autonomous works drawn as a plate from a Renaissance machine book, in lapis ink on
// parchment. An arm, a mobile robot and a humanoid stand on one floor, inside a Vitruvian circle and square, with a
// mazzocchio (the faceted ring Uccello drew to study perspective) as the emblem. All the geometry is our own: no
// reproduction of any artwork. Text stays out of the drawing (an image cannot load the page's fonts); the page sets the
// title.
// Run from the repo root: node tools/make-plate.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { ISO_CSS } from '../site/app/vendor/iso-kit.js';
import { urArm } from '../site/app/ur-arm.js';
import { humanoid, amr } from '../site/app/fleet-art.js';

const W = 1200, H = 1500, L = '#243a86', GOLD = '#a8843a', VERM = '#c8242b', PAPER = '#f2e8d2';
const f = (n) => Math.round(n * 10) / 10;
const INK = `.iso{--anatomy-page:${PAPER};--anatomy-paper:${PAPER};--anatomy-card:${PAPER};--anatomy-face:${PAPER};--anatomy-top:#f7f0e0;
--anatomy-shade-0:#efe5cf;--anatomy-shade-1:#ebe0c7;--anatomy-shade-2:#e7dbc0;--anatomy-shade-3:#e2d5b8;--anatomy-weight:1px;
--anatomy-lit-top:#dfe4f1;--anatomy-lit-shade:#ccd4ea;--anatomy-hi:${L};--anatomy-mid:#4b5fa2;--anatomy-lo:#8290c0;--anatomy-faint:#bcc3dc;
--anatomy-lit:${L};--anatomy-dot:${L};--anatomy-halo:#2f251e;--anatomy-halo-opacity:.11;--anatomy-text:#2f251e;--anatomy-strong:${L}}
.ur-body,.hm-body{--anatomy-top:#f7f0e0;--anatomy-shade-0:#efe5cf;--anatomy-shade-1:#ebe0c7;--anatomy-shade-2:#e7dbc0;--anatomy-shade-3:#e2d5b8;--anatomy-paper:${PAPER}}
.lf-glass{fill:#e3e2e6;stroke:none}.ur-led circle,.hm-led circle,.hm-eye circle{fill:${VERM}}
.pl-c{fill:none;stroke:${L};stroke-width:.7;opacity:.42}.pl-cc{fill:none;stroke:${L};stroke-width:.5;opacity:.28;stroke-dasharray:2 5}
.pl-r{fill:none;stroke:${L};stroke-width:2.2}.pl-r2{fill:none;stroke:${L};stroke-width:.8}.pl-g{fill:none;stroke:${GOLD};stroke-width:1}
.pl-fl{stroke:${L};stroke-width:.5;opacity:.3}.pl-l{font:italic 30px Georgia,'Times New Roman',serif;fill:${L}}
.pl-m{fill:none;stroke:${L};stroke-linejoin:round}`;

const fig = (d, x, y, w, h) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="visible">${d.svg}</svg>`;
const arm = urArm({ width: 760, height: 700, pad: 40, azimuth: 52 });
const bot = amr({ width: 470, height: 352, pad: 16, azimuth: 34, label: '' });
const man = humanoid({ width: 300, height: 380, pad: 10, azimuth: 40, label: '' });

// Vitruvian construction: one circle and one square sharing a base, ticks round the circle, diagonals and a compass arc.
const cx = 600, cy = 735, R = 450, S = R * 1.62, base = cy + R;
const ticks = [];
for (let a = 0; a < 360; a += 5) {
  const t = a * Math.PI / 180, r2 = R - (a % 45 === 0 ? 22 : a % 15 === 0 ? 13 : 7);
  ticks.push(`M${f(cx + R * Math.cos(t))} ${f(cy + R * Math.sin(t))}L${f(cx + r2 * Math.cos(t))} ${f(cy + r2 * Math.sin(t))}`);
}
const sq = { x: cx - S / 2, y: base - S };
const construction = `<g><circle class="pl-c" cx="${cx}" cy="${cy}" r="${R}"/><circle class="pl-cc" cx="${cx}" cy="${cy}" r="${R - 34}"/>
<rect class="pl-c" x="${f(sq.x)}" y="${f(sq.y)}" width="${f(S)}" height="${f(S)}"/>
<path class="pl-cc" d="M${f(sq.x)} ${f(sq.y)}L${f(sq.x + S)} ${f(base)}M${f(sq.x + S)} ${f(sq.y)}L${f(sq.x)} ${f(base)}M${cx} ${f(cy - R - 30)}L${cx} ${f(base + 26)}M${f(cx - R - 30)} ${cy}L${f(cx + R + 30)} ${cy}"/>
<path class="pl-c" d="${ticks.join('')}"/>
<path class="pl-cc" d="M${f(cx - R * .92)} ${f(cy - R * .39)}A${R * 1.25} ${R * 1.25} 0 0 1 ${f(cx + R * .92)} ${f(cy - R * .39)}"/></g>`;

// The floor: an isometric lattice inside a rhombus, as if ruled on the plate before the machines were drawn on it.
const fx = 600, fy = 1090, hw = 520, hh = 285, gap = 26, k30 = hh / hw;
const floorLines = [];
for (let s = -hw * 2; s <= hw * 2; s += gap) {
  floorLines.push(`M${f(fx + s - hw)} ${f(fy - k30 * hw)}l${f(hw * 2)} ${f(k30 * hw * 2)}`);
  floorLines.push(`M${f(fx + s - hw)} ${f(fy + k30 * hw)}l${f(hw * 2)} ${f(-k30 * hw * 2)}`);
}
const floor = `<clipPath id="plFloor"><path d="M${fx - hw} ${fy}L${fx} ${fy - hh}L${fx + hw} ${fy}L${fx} ${fy + hh}Z"/></clipPath>
<g clip-path="url(#plFloor)"><path class="pl-fl" d="${floorLines.join('')}"/></g>
<path class="pl-r2" opacity=".55" d="M${fx - hw} ${fy}L${fx} ${fy - hh}L${fx + hw} ${fy}L${fx} ${fy + hh}Z"/>`;

// Mazzocchio: a ring of 24 by 8 facets, tilted and drawn in outline, the far facets lighter.
function mazzocchio(ox, oy, Rr, rr, tilt) {
  const N = 24, M = 8, ct = Math.cos(tilt), st = Math.sin(tilt), pts = [];
  for (let i = 0; i < N; i++) {
    const u = i / N * Math.PI * 2, row = [];
    for (let j = 0; j < M; j++) {
      const v = j / M * Math.PI * 2, x = (Rr + rr * Math.cos(v)) * Math.cos(u), y = (Rr + rr * Math.cos(v)) * Math.sin(u), z = rr * Math.sin(v);
      row.push([x, y * ct - z * st, y * st + z * ct]);
    }
    pts.push(row);
  }
  const quads = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = pts[i][j], b = pts[(i + 1) % N][j], c = pts[(i + 1) % N][(j + 1) % M], d = pts[i][(j + 1) % M];
    const nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    quads.push({ q: [a, b, c, d], back: nz > 0, z: (a[2] + c[2]) / 2 });
  }
  quads.sort((p, q) => p.z - q.z);
  return `<g>${quads.map(({ q, back }) => `<path class="pl-m" d="M${q.map(([x, y]) => `${f(ox + x)} ${f(oy + y)}`).join('L')}Z" fill="${back ? 'none' : PAPER}" stroke-width="${back ? .5 : 1.15}" opacity="${back ? .45 : 1}"/>`).join('')}</g>`;
}

// A compass rose for the other corner, and hatched shadows under each machine.
function rose(ox, oy, r) {
  const p = [];
  for (let i = 0; i < 8; i++) {
    const t = i * Math.PI / 4 - Math.PI / 2, len = i % 2 ? r * .55 : r, w = r * .13;
    const tip = [ox + len * Math.cos(t), oy + len * Math.sin(t)], l = [ox + w * Math.cos(t - Math.PI / 2), oy + w * Math.sin(t - Math.PI / 2)], rr = [ox + w * Math.cos(t + Math.PI / 2), oy + w * Math.sin(t + Math.PI / 2)];
    p.push(`<path d="M${f(l[0])} ${f(l[1])}L${f(tip[0])} ${f(tip[1])}L${f(rr[0])} ${f(rr[1])}Z" fill="${i % 2 ? PAPER : L}" stroke="${L}" stroke-width=".8"/>`);
  }
  return `<g><circle class="pl-r2" cx="${ox}" cy="${oy}" r="${r * 1.12}"/><circle class="pl-g" cx="${ox}" cy="${oy}" r="${r * 1.2}"/>${p.join('')}<circle cx="${ox}" cy="${oy}" r="3" fill="${VERM}"/></g>`;
}
function scale(x0, y0, w, n) {
  const seg = w / n, out = [`<rect x="${x0}" y="${y0}" width="${w}" height="9" class="pl-r2"/>`];
  for (let i = 0; i < n; i++) if (i % 2 === 0) out.push(`<rect x="${f(x0 + i * seg)}" y="${y0}" width="${f(seg)}" height="9" fill="${L}"/>`);
  for (let i = 0; i <= n * 2; i++) out.push(`<path d="M${f(x0 + i * seg / 2)} ${y0}v${i % 2 ? -5 : -10}" stroke="${L}" stroke-width=".7"/>`);
  return `<g>${out.join('')}</g>`;
}
const shadow = (x, y, rx, ry) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#plHatch)" opacity=".7"/>`;

const defs = `<defs><pattern id="plHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><path d="M0 0V7" stroke="${L}" stroke-width=".8"/></pattern>
<filter id="plGrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .36  0 0 0 0 .22  0 0 0 .16 0"/></filter>
<radialGradient id="plVig" cx="50%" cy="48%" r="70%"><stop offset="60%" stop-color="#d9c79e" stop-opacity="0"/><stop offset="100%" stop-color="#c9b083" stop-opacity=".55"/></radialGradient></defs>`;

const body = [
  `<rect width="${W}" height="${H}" fill="${PAPER}"/>`,
  `<rect x="40" y="40" width="${W - 80}" height="${H - 80}" class="pl-r"/><rect x="54" y="54" width="${W - 108}" height="${H - 108}" class="pl-r2"/>`,
  `<rect x="62" y="62" width="${W - 124}" height="${H - 124}" class="pl-g" opacity=".7"/>`,
  construction, floor,
  fig(arm, 262, 420, 760, 700),
  fig(man, 852, 870, 300, 380),
  fig(bot, 70, 1000, 470, 352),
  mazzocchio(236, 214, 100, 28, 1.0), rose(W - 196, 200, 78),
  scale(300, 1408, 600, 10),
  `<rect width="${W}" height="${H}" fill="url(#plVig)"/><rect width="${W}" height="${H}" filter="url(#plGrain)"/>`,
];
const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="iso iso-svg" role="img" aria-label="An engraved plate in blue ink on parchment: a robot arm at its station, a mobile robot and a humanoid on one ruled floor, inside a Vitruvian circle and square, with a faceted perspective ring and a compass rose in the corners."><style>${ISO_CSS}${INK}</style>${defs}${body.join('\n')}</svg>`;
mkdirSync('site/img/drawn', { recursive: true });
// The ground: the same drawing with no paper, frame or corner ornaments, for use as a faint background in empty space.
const ground = [construction, floor, fig(arm, 262, 420, 760, 700), fig(man, 852, 870, 300, 380), fig(bot, 70, 1000, 470, 352)];
const gsvg = `<svg width="${W}" height="1160" viewBox="40 260 ${W - 40} 1160" xmlns="http://www.w3.org/2000/svg" class="iso iso-svg" aria-hidden="true"><style>${ISO_CSS}${INK}</style>${defs}${ground.join('\n')}</svg>`;
writeFileSync('site/img/drawn/plate-ground.svg', gsvg + '\n');
console.log('site/img/drawn/plate-ground.svg', (gsvg.length / 1024).toFixed(0), 'KB');
// The arm alone in the same ink, for the public site's robot types.
const asvg = `<svg width="760" height="700" viewBox="0 0 760 700" xmlns="http://www.w3.org/2000/svg" class="iso iso-svg" aria-hidden="true"><style>${ISO_CSS}${INK}</style>${fig(arm, 0, 0, 760, 700)}</svg>`;
writeFileSync('site/img/drawn/plate-arm.svg', asvg + '\n');
console.log('site/img/drawn/plate-arm.svg', (asvg.length / 1024).toFixed(0), 'KB');
writeFileSync('site/img/drawn/plate.svg', svg + '\n');
console.log('site/img/drawn/plate.svg', (svg.length / 1024).toFixed(0), 'KB');
// The mobile robot and the humanoid alone in the same ink, for the public site's robot types (brand kit R9).
for (const [name, d, w, h] of [['amr', amr({ width: 960, height: 720, pad: 28, azimuth: 34, label: '' }), 960, 720], ['humanoid', humanoid({ width: 760, height: 900, pad: 28, azimuth: 40, label: '' }), 760, 900]]) {
  const s = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" class="iso iso-svg" aria-hidden="true"><style>${ISO_CSS}${INK}</style>${fig(d, 0, 0, w, h)}</svg>`;
  writeFileSync(`site/img/drawn/plate-${name}.svg`, s + '\n');
  console.log(`site/img/drawn/plate-${name}.svg`, (s.length / 1024).toFixed(0), 'KB');
}
