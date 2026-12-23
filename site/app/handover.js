// The shift handover sheet: one printable page for the next shift. What needs looking at, every stop in the shift with
// what came just before it and any cause found, what each robot did, and which robot holds the line up. Pure: it takes
// what the app already worked out and returns a standalone HTML page.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LEVEL = { act: 'Act now', watch: 'Watch', ok: 'OK', learning: 'Learning' };

// h: { site, shift, day (its date, when no shifts are set and it covers a whole day), from, to, timezone, learn (a sentence
//      about robots whose normal is still being learned), attention: [{ name, level, findings: [{ check, level, detail }] }],
//      robots: [{ name, cycles, producingMinutes, poweredMinutes }], stops: [{ name, at, kind, summary, cause }],
//      bottleneck: name | null, demo }
export function renderHandover(h) {
  const t = s => new Date(s * 1000).toLocaleString('en-IE', { timeZone: h.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  const hm = s => new Date(s * 1000).toLocaleTimeString('en-IE', { timeZone: h.timezone, hour: '2-digit', minute: '2-digit' });
  const pc = (a, b) => (b ? `${Math.round(a / b * 100)}%` : 'n/a');
  return `<!doctype html><html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Shift handover, ${esc(h.site)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Grenze:wght@600;700&display=swap">
<style>body{margin:0;background:#fff;color:#000;font:14px/1.45 Barlow,Arial,sans-serif}main{max-width:820px;margin:0 auto;padding:24px 16px}
h1{font:700 30px/1.1 Grenze,Georgia,serif;margin:0 0 6px}h2{font:700 19px/1.2 Grenze,Georgia,serif;border-bottom:2px solid #000;margin:22px 0 8px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #c4c6c3;padding:5px 8px;text-align:left;vertical-align:top;font-variant-numeric:tabular-nums}
th{font:500 12px Barlow,Arial,sans-serif;color:#4f5256}.n{text-align:right}.wrap{overflow-x:auto}.act{color:#b3261e;font-weight:600}.watch{color:#8a5a00;font-weight:600}
ul{margin:0;padding-left:18px}li{margin:4px 0}.lines div{border-bottom:1px solid #9a9c99;height:30px}.muted{color:#4f5256}
footer{margin-top:22px;font-size:11px;color:#4f5256}tr,li{break-inside:avoid}@page{size:A4;margin:12mm}@media print{main{padding:0}}</style></head><body><main>
<h1>Shift handover</h1>
<p>${esc(h.site)}. ${h.day ? `${esc(h.day)}${h.soFar ? ' so far' : ', the whole day'}, ` : h.shift ? `${esc(h.shift)} shift${h.soFar ? ' so far' : ''}, ` : 'The 8 hours to the latest reading, '}${esc(t(h.from))} to ${esc(hm(h.to))}.${h.demo ? ' Simulated data from the demo factory.' : ''}</p>
<h2>Needs looking at</h2>
${h.attention.length ? `<ul>${h.attention.map(r => `<li><b>${esc(r.name)}</b>, <span class="${r.level}">${LEVEL[r.level]}</span>: ${r.findings.map(f => `${esc(f.check)}: ${esc(String(f.detail).replace(/[.\s]*$/, '.'))}`).join(' ')}</li>`).join('')}</ul>` : h.learn ? '' : '<p>Nothing. Every robot is within its normal this week.</p>'}${h.learn ? `<p>${h.learn}</p>` : ''}
<h2>Stops ${h.day ? 'that day' : 'in the shift'}</h2>
${h.stops.length ? `<div class="wrap"><table><tr><th>When</th><th>Robot</th><th>What</th><th>Just before it</th><th>Cause found</th></tr>
${h.stops.map(s => `<tr><td>${esc(hm(s.at))}</td><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${esc(s.summary)}</td><td>${esc(s.cause || 'Not yet')}</td></tr>`).join('')}</table></div>` : `<p>No stops ${h.day ? 'that day' : 'in the shift'}.</p>`}
<h2>What each robot did</h2>
<div class="wrap"><table><tr><th>Robot</th><th class="n">Cycles</th><th class="n">Time producing</th></tr>
${h.robots.map(r => `<tr><td>${esc(r.name)}${r.name === h.bottleneck ? ' (holds the line up)' : ''}</td><td class="n">${r.cycles.toLocaleString('en-IE')}</td><td class="n">${pc(r.producingMinutes, r.poweredMinutes)}</td></tr>`).join('')}</table></div>
${h.bottleneck ? `<p class="muted">${esc(h.bottleneck)} holds the line up this week: a stop there costs the whole line.</p>` : ''}
<h2>Notes for the next shift</h2>
<div class="lines"><div></div><div></div><div></div><div></div><div></div></div>
<footer>Made by Halberd from the robots' own readings. Monitoring only: nothing here changes how a robot runs.</footer>
</main></body></html>`;
}
