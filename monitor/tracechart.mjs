// The drawing behind a finding: what its check read over time (trace.mjs works the values out). A line against the
// robot's own normal and the check's two limits, or columns by day for stops and alarms, with the time it was flagged
// shaded and each repair marked. Drawn at its column's own width, so its words are never shrunk. Pure strings: colours come
// from app.css classes. The same numbers are always there as a table.
import { dayStart } from './business.mjs';

const DAY = 86400, HOUR = 3600;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = v => v.toFixed(1), median = a => { const s = [...a].sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const NAME = { watch: 'Watch', act: 'Act now', normal: 'Normal' };

// height: for a card with little room. t: traceFor(). f: the finding { from, last, open, level, worst }. Returns { svg, legend, table, note } as HTML.
export function traceChart(t, f, { width = 640, height = 0, timezone = 'UTC' } = {}) {
  const W = Math.round(Math.max(300, Math.min(920, width))), small = W < 520, tz = { timeZone: timezone };
  const dayName = at => new Date(at * 1000).toLocaleDateString('en-IE', { ...tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''), dayShort = at => new Date(at * 1000).toLocaleDateString('en-IE', { ...tz, day: 'numeric', month: 'short' });
  const val = v => `${v.toLocaleString('en-IE', { minimumFractionDigits: t.digits, maximumFractionDigits: t.digits })}${t.unit === '%' ? '%' : t.unit ? ` ${t.unit}` : ''}`;
  const line = t.form === 'line', limits = line ? ['normal', 'watch', 'act'].filter(k => t[k] != null).map(k => ({ k, v: t[k] })) : [], R = 14, T = 40, B = 26, H = height || (small ? 236 : 264);
  // The days in view, in the factory's own time: the ticks, the areas that show a day's values and the table's rows.
  const days = []; for (let at = dayStart(t.from, timezone); at < t.to; at = dayStart(at + 36 * HOUR, timezone)) days.push({ at, end: dayStart(at + 36 * HOUR, timezone) });
  // The limits' names stand to the left of the drawing, in as much room as the longest of them needs.
  const L = line ? Math.max(0, ...limits.map(l => `${NAME[l.k]} ${val(l.v)}`.length)) * 6.1 + 6 : 26;
  const x0 = line ? t.from : days[0].at, x1 = line ? t.to : days.at(-1).end, x = at => L + Math.max(0, Math.min(1, (at - x0) / (x1 - x0))) * (W - L - R);

  let lo = 0, hi, body = '', marks = '', rows, head, legend = '', aria;
  if (line) {
    const v = t.points.map(p => p.v), far = t.worse === 'low' ? Math.min(...v) : Math.max(...v);
    // The Act now limit is drawn when the readings come near it; far off, it is only named under the drawing.
    const near = l => l.k !== 'act' || (t.worse === 'low' ? l.v >= far - Math.abs(t.normal - far) * 0.4 : l.v <= far + Math.abs(far - t.normal) * 0.4), drawn = limits.filter(near);
    const all = [...v, ...drawn.map(l => l.v)], pad = (Math.max(...all) - Math.min(...all)) * 0.08 || 1; lo = Math.min(...all) - pad; hi = Math.max(...all) + pad;
    if (t.unit === '%') { lo = Math.max(0, lo); hi = Math.min(100, hi); }
    const y = q => T + (hi - q) / (hi - lo) * (H - T - B), at = drawn.map(l => ({ ...l, y: y(l.v), ty: y(l.v) + 4 })).sort((p, q) => p.y - q.y);
    for (let i = 1; i < at.length; i++) at[i].ty = Math.max(at[i].ty, at[i - 1].ty + 15);
    body += at.map(l => `<line class="tlim ${l.k}" x1="${L}" x2="${W - R}" y1="${n1(l.y)}" y2="${n1(l.y)}"/><text class="tlimt" x="0" y="${n1(l.ty)}"><tspan class="b">${NAME[l.k]}</tspan> ${esc(val(l.v))}</text>`).join('');
    // Three hours or more without a reading (or two days) break the line, so it never shows what nobody read.
    const gap = t.step === 'hour' ? 3 * HOUR : 2 * DAY; let d = '', prev = null; const lone = [], mid = t.step === 'hour' ? HOUR / 2 : DAY / 2;
    t.points.forEach((p, i) => { const on = prev != null && p.at - prev <= gap, next = t.points[i + 1], alone = !on && !(next && next.at - p.at <= gap); if (alone) lone.push(p); else d += `${on ? 'L' : 'M'}${n1(x(p.at + mid))} ${n1(y(p.v))}`; prev = p.at; });
    const e = t.points.at(-1), ex = x(e.at + mid), ey = y(e.v), up = ey > T + 26;
    marks += `<path class="lline c-a" d="${d}"/>${lone.map(p => `<circle class="tdot1" cx="${n1(x(p.at + mid))}" cy="${n1(y(p.v))}" r="1.6"/>`).join('')}<circle class="tend" cx="${n1(ex)}" cy="${n1(ey)}" r="4.5"/><text class="tendt" x="${n1(Math.min(W - R, ex + 4))}" y="${n1(up ? ey - 11 : ey + 20)}" text-anchor="end">${esc(val(e.v))}</text>`;
    const of = q => t.points.filter(p => p.at + mid >= q.at && p.at + mid < q.end);
    rows = days.map(q => ({ q, p: of(q) })).filter(r => r.p.length).map(r => { const u = r.p.map(p => p.v), hit = r.p.filter(p => p.hit).length; return { ...r, cells: t.step === 'day' ? [val(u[0])] : [val(median(u)), val(Math.min(...u)), val(Math.max(...u)), hit ? `${hit} of ${u.length}` : 'None'], tip: t.step === 'day' ? val(u[0]) : `${val(median(u))} in the middle, ${val(Math.min(...u))} to ${val(Math.max(...u))}${hit ? `, flagged in ${hit} of ${u.length} running hours` : ''}` }; });
    head = t.step === 'day' ? ['Day', t.what] : ['Day', 'Middle', 'Lowest', 'Highest', 'Hours flagged'];
    aria = `${t.what}, from ${dayName(t.from)} to ${dayName(t.to)}: ${val(t.points[0].v)} at the start and ${val(e.v)} at the end${t.normal != null ? `, against a normal of ${val(t.normal)}` : ''}.`;
    const off = limits.find(l => !drawn.includes(l));
    legend = `<p class="tcap small muted">${esc(t.what)}. Each point is ${esc(t.each)}.${off ? ` Act now starts at ${esc(val(off.v))}.` : ''}</p>`;
  } else {
    hi = Math.max(3, ...t.days.map(d => d.same + d.other)); const y = q => T + (hi - q) / hi * (H - T - B), step = hi > 12 ? 5 : hi > 6 ? 2 : 1;
    for (let q = 0; q <= hi; q += step) body += `<line class="g" x1="${L}" x2="${W - R}" y1="${n1(y(q))}" y2="${n1(y(q))}"/><text class="ax" x="${L - 8}" y="${n1(y(q) + 4)}" text-anchor="end">${q}</text>`;
    // A column from a to b, its top corners rounded when nothing stands on it.
    const col = (cx, w, a, b, cls, round) => { const top = y(b), bot = y(a), r = round ? Math.min(4, (bot - top) / 2, w / 2) : 0; return `<path class="${cls}" d="M${n1(cx - w / 2)} ${n1(bot)}V${n1(top + r)}q0 ${n1(-r)} ${n1(r)} ${n1(-r)}H${n1(cx + w / 2 - r)}q${n1(r)} 0 ${n1(r)} ${n1(r)}V${n1(bot)}z"/>`; };
    marks += t.days.map(d => { const end = days.find(q => q.at === d.at)?.end ?? d.at + DAY, w = Math.min(24, (x(end) - x(d.at)) * 0.62), cx = (x(d.at) + x(end)) / 2, gap = d.same && d.other ? 2 / ((H - T - B) / hi) : 0;
      return `${d.same ? col(cx, w, 0, d.same, 'tc-same', !d.other) : ''}${d.other ? col(cx, w, d.same + gap, d.same + d.other, 'tc-other', true) : ''}`; }).join('');
    const sum = k => t.days.reduce((n, d) => n + d[k], 0);
    rows = t.days.map(d => ({ q: days.find(q => q.at === d.at) || { at: d.at, end: d.at + DAY }, cells: [String(d.same), String(d.other)], tip: d.same + d.other ? [d.same && `${d.same}: ${t.names.same}`, d.other && `${d.other}: ${t.names.other}`].filter(Boolean).join('. ') : 'None' }));
    head = ['Day', t.names.same, t.names.other]; aria = `${t.names.same}, by day from ${dayName(t.from)} to ${dayName(t.to)}: ${sum('same')} in all. ${t.names.other}: ${sum('other')}.`;
    legend = `<p class="lkey legend"><span><i class="k-same"></i>${esc(t.names.same)}</span><span><i class="k-other"></i>${esc(t.names.other)}</span></p>`;
  }
  // The time it was flagged, behind everything, named at its start; then each repair, across the drawing.
  const whole = (at, k) => line ? at : days.find(q => at >= q.at && at < q.end)?.[k] ?? at;   // columns are whole days, so their shading is too
  // One the readings no longer show (f.waits) was flagged until it was last seen; before the days drawn there is nothing to shade.
  const on = f.open && !f.waits, past = !on && f.last <= t.from;
  const a = x(whole(Math.max(t.from, f.from), 'at')), b = past ? a : x(on ? (line ? t.to : x1) : whole(Math.min(t.to, f.last - 1), 'end')), room = W - R - a > 150;
  const band = `${past ? '' : `<rect class="tflag ${f.worst === 'act' ? 'act' : 'watch'}" x="${n1(a)}" y="${T - 8}" width="${n1(Math.max(2, b - a))}" height="${H - T - B + 8}"/>`}<text class="tflagt" x="${n1(room ? a : Math.max(b, L + 150))}" y="13" text-anchor="${room ? 'start' : 'end'}">Flagged ${on ? `since ${esc(dayName(f.from))}` : `${esc(dayName(f.from))} to ${esc(dayName(f.last - 1))}`}</text>`;
  const fixed = t.repairs.map(r => { const c = x(r.at), end = W - R - c < 130; return `<g class="trep"><line x1="${n1(c)}" x2="${n1(c)}" y1="${T - 14}" y2="${H - B}"/><path d="M${n1(c)} ${T - 19}l4.5 5-4.5 5-4.5-5z"/><text x="${n1(end ? c - 9 : c + 9)}" y="${T - 10}" text-anchor="${end ? 'end' : 'start'}">Repaired ${esc(dayName(r.at))}</text></g>`; }).join('');
  // Every so many days are named, counted back from the last one whose name still fits before the edge.
  const every = Math.max(1, Math.ceil(days.length / ((W - L - R) / (small ? 58 : 66)))), tick = q => line ? Math.max(L, x(q.at)) : (x(q.at) + x(q.end)) / 2, fits = days.filter(q => tick(q) + dayShort(q.at).length * (line ? 6.4 : 3.2) <= W);
  const ticks = fits.map((q, i) => (fits.length - 1 - i) % every ? '' : `<text class="ax" x="${n1(tick(q))}" y="${H - 7}" text-anchor="${line ? 'start' : 'middle'}">${esc(dayShort(q.at))}</text>`).join('');
  const hits = rows.map(r => { const p = x(Math.max(x0, r.q.at)), q = x(Math.min(x1, r.q.end)); return `<rect class="lhit" x="${n1(p)}" y="${T - 8}" width="${n1(Math.max(1, q - p))}" height="${H - T - B + 8}" data-tip="${esc(`${dayName(r.q.at)}. ${r.tip}`)}"/>`; }).join('');
  return { legend, svg: `<div class="tline fits"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(aria)}">${band}${body}${ticks}${marks}${fixed}${hits}</svg></div>`,
    table: `<table class="fdnum"><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td>${esc(dayName(r.q.at))}</td>${r.cells.map(c => `<td class="n">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` };
}
