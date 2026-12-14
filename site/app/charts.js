// Shared charts for the app: one look and one set of rules (units on the axis, a legend for two or more series, a
// tooltip on every point, a table behind every chart for screen readers and exact values). Pure string builders; the
// pages pass the numbers in. Colours come from app.css classes, never from here.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// A tiny trend line for a figure: no axes; the last value is a dot.
export function spark(vals) {
  const v = vals.filter(x => x != null); if (v.length < 2) return '';
  const W = 120, Hh = 30, lo = Math.min(...v), hi = Math.max(...v), rg = hi - lo || 1;
  const pts = vals.map((x, i) => x == null ? null : [2 + i / (vals.length - 1) * (W - 4), 3 + (1 - (x - lo) / rg) * (Hh - 6)]).filter(Boolean);
  const [lx, ly] = pts.at(-1);
  return `<svg class="spark" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ')}"/><circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.6"/></svg>`;
}

// Bars for a ranked list. Signed values draw from a middle line, losses to the left and gains to the right.
export function hbars(rows, { unit = '', signed = false, decimals = 0 } = {}) {
  if (!rows.length) return '';
  const max = Math.max(1e-9, ...rows.map(r => Math.abs(r.value))), f = v => `${signed && v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-IE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
  const lab = r => r.href ? `<a href="${r.href}">${esc(r.label)}</a>` : esc(r.label);
  if (!signed) return `<ul class="pareto2 hbars">${rows.map(r => `<li><span>${lab(r)}</span><span class="pbar"><i class="t-neutral" style="width:${(Math.abs(r.value) / max * 100).toFixed(1)}%"></i></span><b>${f(r.value)}${unit ? ` <small>${esc(unit)}</small>` : ''}</b></li>`).join('')}</ul>`;
  return `<ul class="dbars">${rows.map(r => { const w = (Math.abs(r.value) / max * 100).toFixed(1); return `<li><span>${lab(r)}</span><span class="dneg">${r.value < 0 ? `<i style="width:${w}%"></i>` : ''}</span><span class="dpos">${r.value > 0 ? `<i style="width:${w}%"></i>` : ''}</span><b>${f(r.value)}${unit ? ` <small>${esc(unit)}</small>` : ''}</b></li>`; }).join('')}</ul>`;
}

// A line chart over days (or any ordered points), one or more series. points: [{ label, long, <key>: number|null }].
// series: [{ key, label, cls }] where cls is a line class in app.css (c-a, c-b, c-t for a target). A null value leaves
// a gap. fmt formats a value for the axis and the tooltip. yMin/yMax fix the axis (0 and 1 for shares).
export function lineChart({ points, series, fmt = v => String(v), yMin = null, yMax = null, aria, caption = '' }) {
  const vals = points.flatMap(p => series.map(s => p[s.key])).filter(v => v != null && Number.isFinite(v));
  if (points.length < 2 || !vals.length) return '<p class="small muted">Not enough days recorded yet to draw a trend.</p>';
  const W = 640, Hh = 200, L = 52, R = 12, T = 12, B = 30;
  const lo = yMin ?? Math.min(...vals), hi0 = yMax ?? Math.max(...vals), hi = hi0 > lo ? hi0 : lo + 1;
  const x = i => L + i / (points.length - 1) * (W - L - R), y = v => T + (1 - (v - lo) / (hi - lo)) * (Hh - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(k => lo + k * (hi - lo));
  const every = Math.max(1, Math.ceil(points.length / 8));
  const path = key => { let d = '', on = false; points.forEach((p, i) => { const v = p[key]; if (v == null) { on = false; return; } d += `${on ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; on = true; }); return d; };
  const tip = p => `${p.long || p.label}: ${series.map(s => `${s.label} ${p[s.key] == null ? 'no planned time' : fmt(p[s.key])}`).join(', ')}`;
  const svg = `<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(aria)}">
<g class="lgrid">${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(fmt(v))}</text>`).join('')}</g>
<g class="lxl">${points.map((p, i) => (points.length - 1 - i) % every === 0 ? `<text x="${x(i).toFixed(1)}" y="${Hh - 10}" text-anchor="${i === points.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}">${esc(p.label)}</text>` : '').join('')}</g>
${series.map(s => `<path class="lline ${s.cls}" d="${path(s.key)}"/>`).join('')}
${points.map((p, i) => series.map(s => p[s.key] == null ? '' : `<circle class="ldot ${s.cls}" cx="${x(i).toFixed(1)}" cy="${y(p[s.key]).toFixed(1)}" r="3"/>`).join('')).join('')}
${points.map((p, i) => `<rect class="lhit" x="${(x(i) - (W - L - R) / (points.length - 1) / 2).toFixed(1)}" y="${T}" width="${((W - L - R) / (points.length - 1)).toFixed(1)}" height="${Hh - T - B}"><title>${esc(tip(p))}</title></rect>`).join('')}
</svg>`;
  const key = series.length > 1 ? `<figcaption class="lkey">${series.map(s => `<span><i class="${s.cls}"></i>${esc(s.label)}</span>`).join('')}${caption ? `<span class="small muted">${esc(caption)}</span>` : ''}</figcaption>` : caption ? `<figcaption class="lkey"><span class="small muted">${esc(caption)}</span></figcaption>` : '';
  const table = `<table class="vh"><caption>${esc(aria)}</caption><tr><th>Day</th>${series.map(s => `<th>${esc(s.label)}</th>`).join('')}</tr>${points.map(p => `<tr><td>${esc(p.long || p.label)}</td>${series.map(s => `<td>${p[s.key] == null ? 'none' : esc(fmt(p[s.key]))}</td>`).join('')}</tr>`).join('')}</table>`;
  return `<figure class="lchart">${svg}${key}</figure>${table}`;
}
