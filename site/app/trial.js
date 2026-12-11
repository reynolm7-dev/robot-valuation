// The trial scorecard as one printable page: what Halberd found since it started, what was explained, and how the last
// week compares with the first. Pure: it takes trialScore()'s result (monitor/business.mjs) and returns a standalone page.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n0 = v => Math.round(v).toLocaleString('en-IE');
const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
const LEVEL = { act: 'Act now', watch: 'Watch' };

// What the scorecard says in a few lines, shared by the Home card and the page.
export function trialLines(s) {
  const out = [];
  out.push(`${s.found.length} problem${s.found.length === 1 ? '' : 's'} found${s.found.length ? `, ${s.found.filter(f => f.level === 'act').length} of them Act now` : ''}`);
  if (s.stops.recorded) out.push(`${s.stops.explained} of ${s.stops.recorded} stop records explained`);
  if (s.reasons.lost) out.push(`Reasons given for ${s.reasons.given} of ${s.reasons.lost} lost hours`);
  if (s.parts) out.push(`${n0(s.parts.last)} parts in the last 7 days against ${n0(s.parts.first)} in the first${s.parts.change != null ? ` (${s.parts.change >= 0 ? '+' : '−'}${Math.abs(Math.round(s.parts.change * 100))}%)` : ''}`);
  return out;
}

// m: { site, timezone, demo, eurPerPart, score }
export function renderTrial(m) {
  const s = m.score, day = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: m.timezone, day: 'numeric', month: 'short', year: 'numeric' });
  const dp = (a, b) => { if (a == null || b == null) return 'n/a'; const d = Math.round(b * 100) - Math.round(a * 100); return d ? `${d > 0 ? '+' : '−'}${Math.abs(d)} points` : 'no change'; };
  return `<!doctype html><html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Trial scorecard, ${esc(m.site)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Grenze:wght@600;700&display=swap">
<style>body{margin:0;background:#fff;color:#000;font:14px/1.45 Barlow,Arial,sans-serif}main{max-width:820px;margin:0 auto;padding:24px 16px}
h1{font:700 30px/1.1 Grenze,Georgia,serif;margin:0 0 6px}h2{font:700 19px/1.2 Grenze,Georgia,serif;border-bottom:2px solid #000;margin:22px 0 8px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #c4c6c3;padding:5px 8px;text-align:left;vertical-align:top;font-variant-numeric:tabular-nums}
th{font:500 12px Barlow,Arial,sans-serif;color:#4f5256}.n{text-align:right}.wrap{overflow-x:auto}.act{color:#b3261e;font-weight:600}.watch{color:#8a5a00;font-weight:600}
.big{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));border:1px solid #c4c6c3;margin:12px 0}.big div{padding:10px 12px;border-right:1px solid #c4c6c3}
.big div:last-child{border-right:0}.big b{display:block;font:700 26px/1.1 Grenze,Georgia,serif}.big span{font-size:12px;color:#4f5256}
.muted{color:#4f5256}footer{margin-top:22px;font-size:11px;color:#4f5256}tr{break-inside:avoid}@page{size:A4;margin:12mm}@media print{main{padding:0}}</style></head><body><main>
<h1>Trial scorecard</h1>
<p>${esc(m.site)}. Week ${s.week} since the first data on ${esc(day(s.start))}.${m.demo && !/simulated/i.test(m.site) ? ' Simulated data from the demo factory.' : ''}</p>
<div class="big"><div><b>${s.found.length}</b><span>problems found</span></div><div><b>${s.stops.safety}</b><span>safety stops recorded</span></div>
<div><b>${s.stops.explained} of ${s.stops.recorded}</b><span>stop records explained</span></div>
${s.reasons.lost ? `<div><b>${s.reasons.given} of ${s.reasons.lost}</b><span>lost hours given a reason</span></div>` : ''}</div>

<h2>What Halberd found</h2>
${s.found.length ? `<div class="wrap"><table><thead><tr><th>Robot</th><th>Check</th><th>Reached</th><th>First seen</th><th class="n">Hours flagged</th></tr></thead><tbody>
${s.found.map(f => `<tr><td>${esc(f.robot)}</td><td>${esc(f.check)}</td><td class="${f.level}">${LEVEL[f.level]}</td><td>${esc(day(f.first))}</td><td class="n">${f.hours}</td></tr>`).join('')}
</tbody></table></div>` : '<p>No check has reached Watch or Act now for more than an hour. Every robot has stayed within its own normal.</p>'}
<p class="muted">A check counts once it is flagged in at least two hourly summaries, so a one-hour blip is left out. Time not producing is counted as lost hours instead.</p>

<h2>First week against last week</h2>
${s.parts ? `<div class="wrap"><table><thead><tr><th></th><th class="n">First 7 days</th><th class="n">Last 7 days</th><th class="n">Change</th></tr></thead><tbody>
<tr><td>Parts made</td><td class="n">${n0(s.parts.first)}</td><td class="n">${n0(s.parts.last)}</td><td class="n">${s.parts.change == null ? 'n/a' : `${s.parts.change >= 0 ? '+' : '−'}${Math.abs(Math.round(s.parts.change * 100))}%`}</td></tr>
${s.parts.eur != null ? `<tr><td>Output, at €${m.eurPerPart.toFixed(2)} a part</td><td class="n">€${n0(s.parts.first * m.eurPerPart)}</td><td class="n">€${n0(s.parts.last * m.eurPerPart)}</td><td class="n">${s.parts.eur >= 0 ? '+' : '−'}€${n0(Math.abs(s.parts.eur))}</td></tr>` : ''}
<tr><td>Switched-on time spent producing</td><td class="n">${pc(s.producing.first)}</td><td class="n">${pc(s.producing.last)}</td><td class="n">${dp(s.producing.first, s.producing.last)}</td></tr>
</tbody></table></div>
<p class="muted">This is what moved since the first week. Orders, staffing and product mix change too, so Halberd can't prove every change is its doing.</p>`
    : `<p>The comparison starts once there are 14 days of data, so the first and last weeks don't overlap. ${Math.max(0, Math.ceil(14 - s.days))} days to go.</p>`}
<footer>Made by Halberd from the robots' own data: hourly summaries, stop records and the reasons your team gave.</footer>
</main></body></html>`;
}
