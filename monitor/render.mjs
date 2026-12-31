// The health report's page and its charts. Pure functions, no I/O, so the website's app can use them too.
import { findings, JOINTS } from './rules.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LEVEL = { ok: ['OK', '✓'], watch: ['Watch', '!'], act: ['Act now', '✕'] };

// Single-series line chart of one value per cycle. Phases after the baseline get a light band so the change is visible.
// The drawing stretches to its box (100 x 100 units, strokes keep their width) and the words are HTML beside it, so the
// labels stay the same size on a phone as on paper. Styles: CHART_CSS below, and .cplot in the app's stylesheet.
export function chart(title, unit, points, baselineEnd, { fromZero = false, span } = {}) {
  if (points.length < 2) return '';
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  // A range of at least a fifth of the level, so day-to-day noise of a few thousandths draws as the flat line it is
  // instead of being stretched into spikes.
  const minSpan = Math.max(Math.abs((y0 + y1) / 2) * 0.2, 1e-6);
  if (y1 - y0 < minSpan) { const mid = (y0 + y1) / 2; y0 = mid - minSpan / 2; y1 = mid + minSpan / 2; }
  const pad = (y1 - y0) * 0.15; y0 = fromZero ? 0 : Math.max(0, y0 - pad); y1 += pad;
  const X = x => +((x - x0) / (x1 - x0 || 1) * 100).toFixed(2), Y = y => +((1 - (y - y0) / (y1 - y0)) * 100).toFixed(2);
  const ticks = [y0, (y0 + y1) / 2, y1];
  // Enough decimals that the three labels differ, and no more.
  const dp = Math.min(4, Math.max(0, Math.ceil(-Math.log10((y1 - y0) / 2))));
  const from = baselineEnd != null && baselineEnd < x1 ? X(Math.max(baselineEnd, x0)) : null;
  const dots = points.length > 80 ? [] : points;
  return `<figure><figcaption>${esc(title)}</figcaption>
  <div class="cplot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${esc(title)}">
    ${from == null ? '' : `<rect x="${from}" y="0" width="${+(100 - from).toFixed(2)}" height="100" class="band"/>`}
    ${ticks.map(t => `<path d="M0 ${Y(t)}H100" class="grid"/>`).join('')}
    <polyline points="${points.map(p => `${X(p.x)},${Y(p.y)}`).join(' ')}" class="line"/>
    ${dots.length ? `<path d="${dots.map(p => `M${X(p.x)} ${Y(p.y)}h.001`).join('')}" class="ring"/>` : ''}${dots.map(p => `<path d="M${X(p.x)} ${Y(p.y)}h.001" class="dot"><title>${p.y.toFixed(2)} ${unit}</title></path>`).join('')}
  </svg>${ticks.map(t => `<span class="tick" style="top:${Y(t)}%">${t.toFixed(dp)}</span>`).join('')}${from == null ? '' : `<span class="lab" style="left:${from}%">After baseline</span>`}</div>
  <p class="axis">${span ?? `${Math.round((x1 - x0) / 60)} min of cycles`}, ${unit}</p></figure>`;
}
export const CHART_CSS = `.cplot { position:relative; height:132px; margin:26px 4px 8px 46px }
  .cplot svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible }
  .cplot path, .cplot polyline { fill:none; vector-effect:non-scaling-stroke; stroke-linecap:round; stroke-linejoin:round }
  .cplot .grid { stroke:var(--rule); stroke-width:1; stroke-linecap:butt } .cplot .band { fill:var(--band) }
  .cplot .line { stroke:var(--ink); stroke-width:2 } .cplot .ring { stroke:var(--surface); stroke-width:12 } .cplot .dot { stroke:var(--ink); stroke-width:8 }
  .cplot .tick, .cplot .lab, .axis { font:13px/1.2 "Source Sans 3", Arial, sans-serif; color:var(--muted); font-variant-numeric:tabular-nums; white-space:nowrap }
  .cplot .tick { position:absolute; right:100%; margin-right:10px; transform:translateY(-50%) } .cplot .lab { position:absolute; bottom:100%; margin:0 0 6px 6px }
  .axis { margin:0 0 0 46px }
  @media (max-width:560px) { .cplot .ring { display:none } .cplot .dot { stroke-width:5 } }`;

// "Joint currents (4 joints) and time producing", rather than listing every joint.
function changed(f) {
  const bad = f.filter(x => x.level !== 'ok'), joints = bad.filter(x => x.check.endsWith('joint current'));
  const parts = [joints.length > 1 ? `Joint currents (${joints.length} joints)` : joints[0]?.check,
    ...bad.filter(x => !x.check.endsWith('joint current')).map(x => x.check)].filter(Boolean);
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1).toLowerCase()}` : parts[0];
  return text[0].toUpperCase() + text.slice(1);
}

// The joint whose current rose most in amps (small wrist joints give big ratios on tiny currents).
export function risingJoint(base, now) {
  const rise = now.meanCurrent.map((n, k) => (n ?? 0) - (base.meanCurrent[k] ?? 0));
  return rise.indexOf(Math.max(...rise));
}

// The findings as tiles: anything that needs attention gets a tile with its key number; the rest is one ticked line.
const KEY = d => (d.match(/[+-]\d+%/) || d.match(/^\d+(?:\.\d+)?\s?(?:ms|s|A|°C)?/) || [''])[0];
function tiles(f) {
  const order = { act: 0, watch: 1, ok: 2 }, bad = f.filter(x => x.level !== 'ok').sort((a, b) => order[a.level] - order[b.level]);
  const good = f.filter(x => x.level === 'ok');
  return (bad.length ? `<div class="tiles">${bad.map(x => `<div class="tile ${x.level}"><span class="k">${esc(x.check)}</span>`
    + `<span class="v">${esc(KEY(x.detail) || LEVEL[x.level][0])}</span><span class="lv">${LEVEL[x.level][0]}</span><p>${esc(x.detail)}</p></div>`).join('')}</div>` : '')
    + (good.length ? `<ul class="oks" aria-label="Checks that are fine">${good.map(x => `<li title="${esc(x.detail)}">${esc(x.check)}</li>`).join('')}</ul>` : '');
}

// robot: identity from the Dashboard Server. recorded: one line on what was measured. charts: chart() outputs.
// extra: HTML placed after the charts (the weekly report's stop list).
// A string safe inside a CSS content:"..." value.
const cssStr = v => String(v).replace(/[\\"]/g, '\\$&').replace(/[\n\r]+/g, ' ');

// list: findings already worked out by the caller (the weekly report passes the same ones the app shows, with the stop
// rule applied); without it the plain baseline comparison is used.
// verdict: an extra { level, text } from outside the findings (the weekly report's wear trend and spares), so the
// headline verdict covers everything in the report, not just this week's checks.
export function renderReport({ robot, base, now, recorded, note = '', charts = [], nowLabel = 'After', title = 'Robot health report', extra = '', list = null, verdict = null }) {
  const f = list || findings(base, now);
  const rank = { ok: 0, watch: 1, act: 2 };
  const fromFindings = f.some(x => x.level === 'act') ? 'act' : f.some(x => x.level === 'watch') ? 'watch' : 'ok';
  const worst = verdict && rank[verdict.level] > rank[fromFindings] ? verdict.level : fromFindings;
  const verdictText = worst === 'ok' ? 'Nothing needs attention.'
    : [fromFindings !== 'ok' ? `${changed(f)} changed against the baseline.` : '', verdict?.text ?? ''].filter(Boolean).join(' ');
  const r = robot || {};
  const robotName = [r.name, r.model, r.serial && `serial ${r.serial}`, r.sentAs && `now on controller ${r.sentAs}`].filter(Boolean).join(', ');
  const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
  return `<!doctype html><html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${r.serial ? `<meta name="halberd-robot" content="${esc(r.serial)}">` : ''}
<title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Source+Sans+3:wght@400;600;700&display=swap">
<style>
  :root { --ground:#f4ecdb; --surface:#fbf7ee; --ink:#2f251e; --muted:#6a5b4b; --rule:#ddd1b9; --strong:#b9aa8c; --flag:#c0262d; --watch:#8a5a12; --ok:#55683f; --band:#ece0c5; --track:#ece0c5 }
  * { box-sizing:border-box }
  body { margin:0; background:var(--ground); color:var(--ink); font:400 15px/1.45 "Source Sans 3", Arial, sans-serif }
  main { max-width:820px; margin:0 auto; padding:32px 16px 48px }
  h1 { font:700 38px/1.05 "Cormorant Garamond", Georgia, serif; font-variant-numeric:lining-nums; margin:0 0 8px }
  h2 { font:600 23px/1.2 "Cormorant Garamond", Georgia, serif; margin:32px 0 10px; border-bottom:1px solid var(--strong); padding-bottom:4px }
  p { margin:0 0 8px; max-width:68ch }
  .muted { color:var(--muted) }
  .note { border:1.5px solid var(--strong); padding:10px 12px; margin:16px 0 }
  .verdict { font:600 22px/1.25 "Source Sans 3", Arial, sans-serif; margin:16px 0 }
  table { width:100%; border-collapse:collapse; background:var(--surface) }
  th, td { border:1px solid var(--rule); padding:7px 10px; text-align:left; vertical-align:top }
  th { font:600 13px/1.3 "Source Sans 3", Arial, sans-serif; color:var(--muted) }
  td.num { font-variant-numeric:tabular-nums; text-align:right; white-space:nowrap }
  .lvl { font-weight:600; white-space:nowrap }
  .lvl.act { color:var(--flag) }
  .lvl i { font-style:normal; display:inline-block; width:1.2em }
  .tablewrap { overflow-x:auto }
  figure { margin:16px 0; background:var(--surface); border:1px solid var(--rule); padding:10px 12px }
  figcaption { font-weight:600; margin-bottom:4px }
  ${CHART_CSS}
  .lvl.watch { color:var(--watch) }
  .tiles { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:1px; background:var(--rule); border:1px solid var(--rule); margin:12px 0 }
  .tile { background:var(--surface); padding:14px 16px; border-top:4px solid var(--tone,var(--ok)); --tone:var(--ok) }
  .tile.watch { --tone:var(--watch) } .tile.act { --tone:var(--flag) }
  .tile .k { font-size:13px; color:var(--muted) }
  .tile .v { display:block; font:700 40px/1 "Cormorant Garamond", Georgia, serif; font-variant-numeric:lining-nums; margin:6px 0 4px }
  .tile .lv { font:600 14px/1 "Source Sans 3", Arial, sans-serif; color:var(--tone) }
  .tile p { font-size:14px; margin:6px 0 0; color:var(--muted) }
  .oks { list-style:none; padding:0; margin:8px 0 0; display:flex; flex-wrap:wrap; gap:6px 18px; font-size:14px }
  .oks li::before { content:"✓ "; color:var(--ok); font-weight:600 }
  .bars { list-style:none; margin:12px 0; padding:12px 16px; background:var(--surface); border:1px solid var(--rule); display:grid; gap:10px }
  .bars li { display:grid; grid-template-columns:minmax(110px,1.2fr) 3fr minmax(64px,auto); gap:12px; align-items:center; font-size:14px }
  .bars .bar { position:relative; height:14px; background:var(--track) }
  .bars .bar i { position:absolute; inset:0 auto 0 0; background:var(--tone,var(--ok)) }
  .bars .bar b { position:absolute; top:-3px; bottom:-3px; width:2px; background:var(--strong) }
  .bars li.watch { --tone:var(--watch) } .bars li.act { --tone:var(--flag) }
  .bars .val { font:500 14px/1.2 "Source Sans 3", Arial, sans-serif; font-variant-numeric:tabular-nums; text-align:right; white-space:nowrap }
  .bars .sub { display:block; font-size:12px; color:var(--muted) }
  .heat { display:grid; gap:2px; margin:12px 0; font:500 13px/1 "Source Sans 3", Arial, sans-serif; font-variant-numeric:tabular-nums }
  .heat div { padding:8px 6px; background:var(--surface); text-align:center; white-space:nowrap }
  .heat .hr { display:contents }
  .heat .h { white-space:normal; line-height:1.2; background:transparent; color:var(--muted); text-align:left; font-family:"Source Sans 3", Arial, sans-serif; font-size:13px }
  .heat .c { background:color-mix(in srgb, var(--ok) calc(var(--p) * 100%), var(--surface)); color:var(--ink) }
  .heat .c.hi { color:var(--surface) }
  .heat .none { color:var(--muted) }
  .big { font:700 34px/1 "Cormorant Garamond", Georgia, serif; font-variant-numeric:lining-nums }
  footer { margin-top:32px; border-top:1px solid var(--rule); padding-top:8px; font:13px/1.4 "Source Sans 3", Arial, sans-serif; color:var(--muted) }
  /* Paper: black on white; the robot and week run along the top of every page and the page number along the bottom; a
     heading never ends a page and charts and tables don't split. */
  @page { size:A4; margin:16mm 14mm 16mm;
    @top-left { content:"${cssStr(`Halberd. ${title}`)}"; font:11px "Source Sans 3", Arial, sans-serif; color:#4f5256 }
    @top-right { content:"${cssStr(robotName || 'Robot')}"; font:11px "Source Sans 3", Arial, sans-serif; color:#4f5256 }
    @bottom-right { content:"Page " counter(page) " of " counter(pages); font:11px "Source Sans 3", Arial, sans-serif; color:#4f5256 } }
  @media print {
    :root { --ground:#fff; --surface:#fff; --ink:#000; --muted:#4f5256; --rule:#c4c6c3; --strong:#74777b; --flag:#8f2a0a; --watch:#8a5d00; --ok:#4a5866; --band:#e9eae8; --track:#e6e7e5 }
    body { background:#fff; font-size:13px } main { max-width:none; padding:0 }
    h1 { font-size:30px } h2 { font-size:19px; margin-top:22px; break-after:avoid; page-break-after:avoid }
    p, li { orphans:3; widows:3 }
    h2 + p { break-after:avoid; page-break-after:avoid }
    figure, table, tr, .tiles, .bars, .heat, .verdict, .note { break-inside:avoid; -webkit-print-color-adjust:exact; print-color-adjust:exact }
    .tablewrap { overflow:visible }
  }
</style></head><body><main>
<h1>${esc(title)}</h1>
<p class="muted">${esc(robotName || 'Robot')}. ${esc(r.software || '')}. ${recorded}</p>
${note ? `<p class="note">${note}</p>` : ''}
<p class="verdict"><span class="lvl ${worst}"><i>${LEVEL[worst][1]}</i>${LEVEL[worst][0]}.</span> ${esc(verdictText)}</p>

<h2>Findings</h2>
${tiles(f)}

<h2>Cycles</h2>
${charts.join('\n')}
${extra}

<h2>The numbers</h2>
<div class="tablewrap"><table>
<tr><td></td><th>Baseline</th><th>${esc(nowLabel)}</th></tr>
<tr><td>Minutes recorded</td><td class="num">${base.minutes.toFixed(1)}</td><td class="num">${now.minutes.toFixed(1)}</td></tr>
<tr><td>Cycles</td><td class="num">${base.cycles.length}</td><td class="num">${now.cycles.length}</td></tr>
<tr><td>Median cycle time</td><td class="num">${base.cycleSeconds?.toFixed(2) ?? 'n/a'} s</td><td class="num">${now.cycleSeconds?.toFixed(2) ?? 'n/a'} s</td></tr>
<tr><td>Program running, share of powered time</td><td class="num">${pc(base.productiveShare)}</td><td class="num">${pc(now.productiveShare)}</td></tr>
<tr><td>Payload set in the program</td><td class="num">${base.payloadKg ?? 'n/a'} kg</td><td class="num">${now.payloadKg ?? 'n/a'} kg</td></tr>
${JOINTS.map((n, k) => `<tr><td>${n} joint, mean current while moving</td><td class="num">${base.meanCurrent[k]?.toFixed(2) ?? 'n/a'} A</td><td class="num">${now.meanCurrent[k]?.toFixed(2) ?? 'n/a'} A</td></tr>`).join('\n')}
</table></div>

<h2>How this was measured</h2>
<p>Measured over the robot's standard Real-Time Data Exchange interface (port 30004) and Dashboard Server (port 29999). Nothing was installed on the robot and its program wasn't changed. A cycle is counted each time the robot comes to rest at the pose where it first rested. Thresholds are starting values that will be calibrated on real robots: cycle time +10% watch, +25% act; joint current +15% watch, +30% act; joint temperature 60 °C watch, 70 °C act.</p>
<footer>Halberd robot monitoring, prototype. Not a manufacturer's service report.</footer>
</main></body></html>`;
}

