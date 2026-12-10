// The monthly owner summary: one printable page for whoever pays for the robots. Four weeks of output, how well each
// robot used its time, what the lost time cost, what went wrong and what was put right. Pure: it takes what the app
// worked out and returns a standalone HTML page.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LEVEL = { act: 'Act now', watch: 'Watch', ok: 'OK', learning: 'Learning' };
const n0 = v => Math.round(v).toLocaleString('en-IE');
const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
const hrs = s => s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`;
const eur = v => `€${v >= 100 || Number.isInteger(v) ? n0(v) : v.toFixed(2)}`;

// m: { site, from, to, timezone, demo, eurPerPart, weeks: [{ to, parts, stops }],
//      robots: [{ name, level, oee: { availability, speed, quality, oee, withoutQuality } | null, lostS, lostParts,
//                 findings: [{ check, level, detail }] }],
//      causes: [{ label, stops, seconds, noted }], alarms: [{ machine, code, text, n }],
//      fixes: [{ name, at, cause, after, same }], repairs: [{ name, date, what, by }], goals: { met, total, list: [{ name, title, met }] } }
export function renderMonthly(m) {
  const day = s => new Date(s * 1000).toLocaleDateString('en-IE', { timeZone: m.timezone, day: 'numeric', month: 'short' });
  const lostS = m.robots.reduce((n, r) => n + r.lostS, 0), lostParts = m.robots.reduce((n, r) => n + (r.lostParts || 0), 0);
  const parts = m.weeks.reduce((n, w) => n + w.parts, 0), stops = m.weeks.reduce((n, w) => n + w.stops, 0);
  const bad = m.robots.filter(r => r.level === 'act' || r.level === 'watch');
  return `<!doctype html><html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Monthly summary, ${esc(m.site)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Grenze:wght@600;700&display=swap">
<style>body{margin:0;background:#fff;color:#000;font:14px/1.45 Barlow,Arial,sans-serif}main{max-width:820px;margin:0 auto;padding:24px 16px}
h1{font:700 30px/1.1 Grenze,Georgia,serif;margin:0 0 6px}h2{font:700 19px/1.2 Grenze,Georgia,serif;border-bottom:2px solid #000;margin:22px 0 8px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #c4c6c3;padding:5px 8px;text-align:left;vertical-align:top;font-variant-numeric:tabular-nums}
th{font:500 12px Barlow,Arial,sans-serif;color:#4f5256}.n{text-align:right}.wrap{overflow-x:auto}.act{color:#b3261e;font-weight:600}.watch{color:#8a5a00;font-weight:600}
.big{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:0;border:1px solid #c4c6c3;margin:12px 0}.big div{padding:10px 12px;border-right:1px solid #c4c6c3}
.big div:last-child{border-right:0}.big b{display:block;font:700 26px/1.1 Grenze,Georgia,serif}.big span{font-size:12px;color:#4f5256}
ul{margin:0;padding-left:18px}li{margin:4px 0}.muted{color:#4f5256}footer{margin-top:22px;font-size:11px;color:#4f5256}
tr,li{break-inside:avoid}@page{size:A4;margin:12mm}@media print{main{padding:0}}</style></head><body><main>
<h1>Monthly summary</h1>
<p>${esc(m.site)}. The four weeks from ${esc(day(m.from))} to ${esc(day(m.to))}.${m.demo && !/simulated/i.test(m.site) ? ' Simulated data from the demo factory.' : ''}</p>
<div class="big"><div><b>${n0(parts)}</b><span>parts through the robots</span></div><div><b>${stops}</b><span>safety stops</span></div>
<div><b>${hrs(lostS)}</b><span>switched on but not producing</span></div>
${m.eurPerPart != null && lostParts ? `<div><b>${eur(lostParts * m.eurPerPart)}</b><span>that time in parts, an estimate</span></div>` : ''}</div>
<p>${bad.length ? `${bad.length} of ${m.robots.length} robot${m.robots.length === 1 ? '' : 's'} need${bad.length === 1 ? 's' : ''} someone: ${bad.map(r => `${esc(r.name)} (<span class="${r.level}">${LEVEL[r.level]}</span>)`).join(', ')}.` : 'Every robot ends the month within its own normal.'}
${m.goals.total ? ` ${m.goals.met} of ${m.goals.total} goals in the journal met.` : ''}</p>

<h2>Output each week</h2>
<div class="wrap"><table><tr><th>Week to</th><th class="n">Parts through the robots</th><th class="n">Safety stops</th></tr>
${m.weeks.map(w => `<tr><td>${esc(day(w.to))}</td><td class="n">${n0(w.parts)}</td><td class="n">${w.stops}</td></tr>`).join('')}</table></div>
<p class="muted">A part that passes through two robots counts at each.</p>

<h2>How each robot used its time</h2>
<div class="wrap"><table><tr><th>Robot</th><th>Status</th><th class="n">Availability</th><th class="n">Speed</th><th class="n">Quality</th><th class="n">OEE</th><th class="n">Not producing</th>${m.eurPerPart != null ? '<th class="n">In parts, estimate</th>' : ''}</tr>
${m.robots.map(r => `<tr><td>${esc(r.name)}</td><td><span class="${r.level}">${LEVEL[r.level]}</span></td><td class="n">${pc(r.oee?.availability)}</td><td class="n">${pc(r.oee?.speed)}</td><td class="n">${r.oee?.quality == null ? 'Not linked' : pc(r.oee.quality)}</td><td class="n">${r.oee ? pc(r.oee.oee ?? r.oee.withoutQuality) : 'n/a'}</td><td class="n">${hrs(r.lostS)}</td>${m.eurPerPart != null ? `<td class="n">${r.lostParts ? eur(r.lostParts * m.eurPerPart) : 'n/a'}</td>` : ''}</tr>`).join('')}</table></div>
<p class="muted">OEE is from the latest week. Not producing is the four weeks' switched-on time the program wasn't running. ${m.eurPerPart != null ? `The euro figure is that time at each robot's normal cycle, times ${eur(m.eurPerPart)} a part: what it could have made had it kept running. Some of that time it was waiting on the line, so it is not all money lost.` : 'Set the value of a part in Settings to see what this time costs.'}</p>

<h2>What went wrong</h2>
${bad.length ? `<ul>${bad.map(r => `<li><b>${esc(r.name)}</b>, <span class="${r.level}">${LEVEL[r.level]}</span>: ${r.findings.filter(f => f.level !== 'ok').map(f => `${esc(f.check)}: ${esc(String(f.detail).replace(/[.\s]*$/, '.'))}`).join(' ')}</li>`).join('')}</ul>` : '<p>No robot drifted from its normal.</p>'}
${m.causes.length ? `<div class="wrap"><table><tr><th>Stops by cause</th><th class="n">Stops</th><th class="n">Time lost</th></tr>
${m.causes.map(c => `<tr><td>${esc(c.label)}${c.noted ? '' : ' <span class="muted">(no cause noted yet)</span>'}</td><td class="n">${c.stops}</td><td class="n">${hrs(c.seconds)}</td></tr>`).join('')}</table></div>` : '<p>No safety stops.</p>'}
${m.alarms.length ? `<h3>Machine alarms</h3><div class="wrap"><table><tr><th>Machine</th><th>Alarm</th><th class="n">Times</th></tr>
${m.alarms.map(a => `<tr><td>${esc(a.machine)}</td><td>${esc(a.code)} ${esc(a.text)}</td><td class="n">${a.n}</td></tr>`).join('')}</table></div>` : ''}

<h2>What was put right</h2>
${m.fixes.length || m.repairs.length ? `<ul>${m.repairs.map(x => `<li><b>${esc(x.name)}</b>, ${esc(day(Date.parse(x.date) / 1000))}: ${esc(x.what)}${x.by ? `, by ${esc(x.by)}` : ''}.</li>`).join('')}
${m.fixes.map(f => `<li><b>${esc(f.name)}</b>, ${esc(day(f.at))}: cause noted, ${esc(f.cause)}. ${f.after ? (f.same ? `The same sign came back ${f.same} time${f.same === 1 ? '' : 's'} in ${f.after} stop${f.after === 1 ? '' : 's'} since.` : `${f.after} stop${f.after === 1 ? '' : 's'} since, none with the same sign.`) : 'No stops since.'}</li>`).join('')}</ul>` : '<p>No repairs logged and no causes noted this month. Note a stop\'s cause on its robot page to see here whether the fix held.</p>'}
${m.goals.total ? `<h3>Journal</h3><ul>${m.goals.list.map(g => `<li>${esc(g.name)}: ${esc(g.title)}, ${g.met ? 'met' : 'not yet'}.</li>`).join('')}</ul>` : ''}
<footer>Made by Halberd from the robots' and machines' own readings. Monitoring only: nothing here changes how a robot runs.</footer>
</main></body></html>`;
}
