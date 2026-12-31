// The factory floor: the robots in line order, drawn in isometric line art with the machine each one tends,
// and the week as a timeline (producing share by shift, stops as marks). Plain SVG, coloured by app.css tokens.
import { esc } from './api.js';

const C = 0.8660254, S = 0.5;
const iso = (x, y, z = 0) => [(x - y) * C, (x + y) * S - z];
const pt = p => p.map(v => v.toFixed(1)).join(',');
const poly = (pts, cls) => `<polygon class="${cls}" points="${pts.map(p => pt(iso(...p))).join(' ')}"/>`;
const line = (a, b, cls) => { const [x1, y1] = iso(...a), [x2, y2] = iso(...b); return `<line class="${cls}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`; };

// A box from (x0,y0,0) to (x1,y1,h): the three faces a viewer from the front-right sees.
function box(x0, y0, x1, y1, h, z0 = 0) {
  const z1 = z0 + h;
  return poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 'fl-face-l')
    + poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], 'fl-face-r')
    + poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 'fl-face-t');
}

export const machineOf = name => /lathe/i.test(name) ? 'lathe' : /mill/i.test(name) ? 'mill' : /case pack/i.test(name) ? 'casepacker'
  : /palletis/i.test(name) ? 'palletcell' : /weld/i.test(name) ? 'weldcell' : /deburr|pack|pallet/i.test(name) ? 'bench' : 'table';

function machine(kind, ox, oy) {
  if (kind === 'lathe') {
    const [cx, cy] = iso(ox + 72, oy + 52, 24);
    return box(ox + 8, oy + 34, ox + 72, oy + 70, 34) + box(ox + 14, oy + 40, ox + 40, oy + 64, 8, 34)
      + `<ellipse class="fl-face-r" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="6" ry="10" transform="rotate(-30 ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`;
  }
  if (kind === 'mill') {
    const w = [[ox + 62, oy + 34, 18], [ox + 62, oy + 74, 18], [ox + 62, oy + 74, 46], [ox + 62, oy + 34, 46]];
    return box(ox + 10, oy + 24, ox + 62, oy + 92, 62) + poly(w, 'fl-window');
  }
  if (kind === 'bench') {
    let parts = '';
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) parts += box(ox + 18 + i * 14, oy + 40 + j * 16, ox + 28 + i * 14, oy + 50 + j * 16, 8, 22);
    return box(ox + 12, oy + 30, ox + 66, oy + 80, 2, 20) + box(ox + 12, oy + 30, ox + 16, oy + 34, 20) + box(ox + 62, oy + 76, ox + 66, oy + 80, 20)
      + box(ox + 12, oy + 76, ox + 16, oy + 80, 20) + parts;
  }
  return box(ox + 14, oy + 30, ox + 60, oy + 80, 26);
}

// A six-axis arm on a pedestal, reaching towards its machine: base, shoulder, elbow, wrist, flange, tool.
function arm(ox, oy, reach) {
  const bx = ox + 94, by = oy + 60;
  const P = [[bx, by, 10], [bx, by, 26], [bx - 14, by - 8, 66], [bx - 36 - reach, by - 4, 62], [bx - 42 - reach, by - 2, 52], [bx - 42 - reach, by - 2, 42]];
  const Q = P.map(p => pt(iso(...p))).join(' ');
  const J = P.slice(1, 5).map(p => iso(...p));
  return box(bx - 8, by - 8, bx + 8, by + 8, 10)
    + `<polyline class="fl-arm-o" points="${Q}"/><polyline class="fl-arm" points="${Q}"/>`
    + J.map(([x, y], k) => `<circle class="fl-joint" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${k < 2 ? 5.2 : 4.2}"/>`).join('');
}

// cells: [{ name, href, level: 'ok'|'watch'|'act'|'learning', kind, note, bottleneck: what it does, 'holds the line up' }]
export function floorSvg(cells, { motion = true } = {}) {
  const STEP = 170, W = 116;
  const out = [], marks = [];
  const n = cells.length, cols = Math.min(n, 4);
  const at = i => [(i % cols) * STEP, Math.floor(i / cols) * STEP];
  // The floor: a hairline grid under every cell.
  const fx1 = (cols - 1) * STEP + W + 40, fy1 = Math.floor((n - 1) / cols) * STEP + W + 40;
  for (let x = -40; x <= fx1; x += 34) out.push(line([x, -40], [x, fy1], 'fl-grid'));
  for (let y = -40; y <= fy1; y += 34) out.push(line([-40, y], [fx1, y], 'fl-grid'));
  // The flow of parts, centre to centre.
  const centres = cells.map((_, i) => { const [ox, oy] = at(i); return iso(ox + W / 2, oy + W / 2 + 34, 0); });
  if (n > 1) {
    const d = 'M' + centres.map(pt).join(' L');
    out.push(`<path id="flFlow" class="fl-flow" d="${d}"/>`);
    for (let i = 1; i < n; i++) {
      const [x0, y0] = centres[i - 1], [x1, y1] = centres[i], a = Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      out.push(`<path class="fl-arrow" d="M-6,-5 L4,0 L-6,5 Z" transform="translate(${mx.toFixed(1)} ${my.toFixed(1)}) rotate(${a.toFixed(1)})"/>`);
    }
    if (motion) for (let k = 0; k < 3; k++) out.push(`<rect class="fl-part" x="-3.5" y="-3.5" width="7" height="7" transform="rotate(45)"><animateMotion dur="${4 * (n - 1)}s" begin="${-k * 4 * (n - 1) / 3}s" repeatCount="indefinite" path="M${centres.map(pt).join(' L')}"/></rect>`);
  }
  cells.forEach((c, i) => {
    const [ox, oy] = at(i);
    const plate = [[ox, oy, 0], [ox + W, oy, 0], [ox + W, oy + W, 0], [ox, oy + W, 0]];
    out.push(`<a class="fl-cell lv-${c.level}${c.lens !== undefined ? ` ln ln-${c.lens ?? 'none'}` : ''}" href="${esc(c.href)}" aria-label="${esc(`${c.name}: ${c.note}`)}">`
      + poly([[ox, oy + W, 0], [ox + W, oy + W, 0], [ox + W, oy + W, -7], [ox, oy + W, -7]], 'fl-edge')
      + poly([[ox + W, oy, 0], [ox + W, oy + W, 0], [ox + W, oy + W, -7], [ox + W, oy, -7]], 'fl-edge')
      + poly(plate, 'fl-plate') + machine(c.kind, ox, oy) + arm(ox, oy, c.kind === 'mill' ? 10 : c.kind === 'bench' ? 22 : 16) + '</a>');
    // The label stands above the cell's back corner, on a leader line.
    const [lx, ly] = iso(ox, oy, 0), top = ly - 92;
    marks.push(`<g class="fl-tag lv-${c.level}"><line x1="${lx.toFixed(1)}" y1="${(ly - 4).toFixed(1)}" x2="${lx.toFixed(1)}" y2="${(top + 8).toFixed(1)}"/>
<circle cx="${lx.toFixed(1)}" cy="${(ly - 4).toFixed(1)}" r="2.5"/>
<text x="${(lx + 8).toFixed(1)}" y="${(top - 14).toFixed(1)}" class="fl-name">${esc(c.name)}</text>
<text x="${(lx + 8).toFixed(1)}" y="${(top + 4).toFixed(1)}" class="fl-note">${esc(c.note)}</text>
${c.bottleneck ? `<text x="${(lx + 8).toFixed(1)}" y="${(top + 21).toFixed(1)}" class="fl-bn">${esc(c.bottleneck[0].toUpperCase() + c.bottleneck.slice(1))}</text>` : ''}</g>`);
  });
  // Fit the view to everything drawn, labels included.
  const corners = [];
  cells.forEach((_, i) => { const [ox, oy] = at(i); [[ox, oy, 0], [ox + W, oy, 0], [ox + W, oy + W, -7], [ox, oy + W, -7]].forEach(p => corners.push(iso(...p))); const [lx, ly] = iso(ox, oy, 0); corners.push([lx + 190, ly - 120]); });
  const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
  const x0 = Math.min(...xs) - 24, y0 = Math.min(...ys) - 10, w = Math.max(...xs) - x0 + 24, h = Math.max(...ys) - y0 + 30;
  return `<svg class="floor" viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}" role="group" aria-label="The line, in the order parts pass through it">
<defs><clipPath id="flClip"><rect x="${x0.toFixed(0)}" y="${y0.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"/></clipPath></defs>
<g clip-path="url(#flClip)">${out.join('')}${marks.join('')}</g></svg>`;
}

// The week, one row a robot: each shift shaded by how much of it was spent producing; stops marked on top.
// rows: [{ name, instances: [{day, shift, producingShare, monitoredHours}], stops: [{at, kind, href}] }]
export function weekTimeline(rows, site) {
  const days = [...new Set(rows.flatMap(r => r.instances.map(x => x.day)))].sort();
  if (!days.length) return '';
  const span = days.length * 24;
  const hh = t => typeof t === 'number' ? t : (([h, m]) => h + (m || 0) / 60)(String(t).split(':').map(Number));
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: site.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const localHour = s => { const p = Object.fromEntries(fmt.formatToParts(new Date(s * 1000)).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, h: +p.hour + +p.minute / 60 }; };
  const named = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const L = 150, R = 760, RH = 30, top = 26;
  const X = h => L + (R - L) * Math.max(0, Math.min(1, h / span));
  const head = days.map((d, i) => `<text class="tl-day" x="${(X(i * 24) + 4).toFixed(1)}" y="16">${new Date(d + 'T12:00:00Z').toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })}</text>
<line class="tl-rule" x1="${X(i * 24).toFixed(1)}" y1="20" x2="${X(i * 24).toFixed(1)}" y2="${top + rows.length * RH}"/>`).join('');
  const body = rows.map((r, k) => {
    const y = top + k * RH;
    const shades = r.instances.map(x => {
      const sh = site.shifts[x.shift]; if (!sh) return '';
      const from = hh(sh.from), len = ((hh(sh.to) - from + 24) % 24) || 24, s = days.indexOf(x.day) * 24 + from;
      const a = X(s), b = X(s + len); if (b - a < 0.5) return '';
      const v = x.monitoredHours ? x.producingShare ?? 0 : 0;
      return `<rect class="tl-shift" x="${a.toFixed(1)}" y="${y + 6}" width="${Math.max(0, b - a - 1).toFixed(1)}" height="${RH - 14}" style="--v:${v.toFixed(2)}"><title>${esc(sh.name)}, ${esc(named(x.day))}: ${x.monitoredHours ? `${Math.round(v * 100)}% producing` : 'no readings'}</title></rect>`;
    }).join('');
    const stops = r.stops.map(s => {
      const t = localHour(s.at), i = days.indexOf(t.day); if (i < 0) return '';
      const x = X(i * 24 + t.h).toFixed(1);
      const mark = `<path class="tl-stop" d="M${x},${y + 2} l6,${RH - 10} h-12 z"><title>${esc(s.kind)}, ${esc(named(t.day))} ${String(Math.floor(t.h)).padStart(2, '0')}:${String(Math.round((t.h % 1) * 60)).padStart(2, '0')}</title></path>`;
      return s.href ? `<a href="${esc(s.href)}" aria-label="${esc(`${s.kind} on ${named(t.day)}: watch in 3D`)}">${mark}</a>` : mark;
    }).join('');
    return `<text class="tl-name" x="0" y="${y + RH / 2 + 1}">${esc(r.name)}</text>${shades}${stops}`;
  }).join('');
  return `<svg class="timeline" viewBox="0 0 ${R} ${top + rows.length * RH + 4}" role="group" aria-label="The week by shift: darker is more time producing, triangles are stops">${head}${body}</svg>`;
}
