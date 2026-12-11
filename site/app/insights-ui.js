// HTML for the analysis in engine/insights.js: downtime by cause, OEE, week on week, and the journal of goals.
// Plain functions of their data; app.js works the data out and places the HTML.
import { esc } from './api.js';

const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
const mins = s => s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;

// Downtime by cause as a ranked bar table. rows: { robot?, label, kind, stops, seconds, unmeasured, noted }.
// Stop causes in brass; the catch-all "program not running" rows in grey, after them, so the stop causes stay readable.
export function paretoHtml(rows, { lostS, showRobot = false } = {}) {
  const stopRows = rows.filter(r => r.kind === 'stop').sort((a, b) => b.seconds - a.seconds);
  const other = [...rows.filter(r => r.kind === 'reason').sort((a, b) => b.seconds - a.seconds), ...rows.filter(r => r.kind === 'other')];
  const all = [...stopRows, ...other], max = Math.max(1, ...all.map(r => r.seconds));
  let run = 0;
  const tr = r => { run += r.seconds;
    const what = `${esc(r.label)}${r.noted ? ` <span class="muted small">(${r.kind === 'reason' ? 'reason given at the cell' : 'cause noted'})</span>` : ''}`;
    const n = r.kind === 'stop' ? `${r.stops} stop${r.stops === 1 ? '' : 's'}${r.unmeasured ? `, ${r.unmeasured} at least a minute` : ''}`
      : r.stops ? `${r.stops} stop${r.stops === 1 ? '' : 's'} with no recording` : '';
    return `<tr class="${r.kind}">${showRobot ? `<td data-label="Robot">${esc(r.robot)}</td>` : ''}<td data-label="Cause">${what}${n ? `<span class="small muted">${n}</span>` : ''}</td>
<td class="barcell" data-label="Time lost"><span class="pbar" style="width:${Math.max(0.6, r.seconds / max * 100).toFixed(1)}%"></span><span class="num">${mins(r.seconds)}</span></td>
<td class="num" data-label="Running total">${lostS ? pc(run / lostS) : ''}</td></tr>`; };
  return `<div class="tablewrap"><table class="pareto stack-sm"><tr>${showRobot ? '<th>Robot</th>' : ''}<th>Cause</th><th>Time lost</th><th>Running total</th></tr>
${all.map(tr).join('')}</table></div>`;
}

// The sentence over the downtime table: how much was lost, and how much of it the safety stops explain.
export function downtimeLead(lostS, rows, who = 'The line') {
  const stopS = rows.filter(r => r.kind === 'stop').reduce((n, r) => n + r.seconds, 0), reasonS = rows.filter(r => r.kind === 'reason').reduce((n, r) => n + r.seconds, 0);
  if (!lostS) return `<p>${esc(who)} lost no switched-on time this week.</p>`;
  return `<p>${esc(who)} lost <b>${mins(lostS)}</b> of switched-on time this week. Safety stops explain ${stopS ? `<b>${mins(stopS)}</b> of it (${pc(stopS / lostS)})` : 'none of it'}.
${reasonS ? ` Reasons given at the cell explain <b>${mins(reasonS)}</b> (${pc(reasonS / lostS)}).` : ''}
The rest is time the program wasn't running ${reasonS ? 'with no reason given yet' : 'for other reasons: breaks, waiting for parts, changeovers'}. The monitor sees that the program stopped, not why, so give those reasons at the cell to split it further.</p>`;
}

// OEE for each robot. list: { name, o } with o from oee(). Quality only where inspection results were linked.
export function oeeHtml(list, { partsLink = '#/parts' } = {}) {
  const rows = list.filter(x => x.o);
  if (!rows.length) return '<p class="muted">No week of data yet.</p>';
  return `<div class="tablewrap"><table class="oee stack-sm"><tr><th>Robot</th><th>Availability</th><th>Speed</th><th>Quality</th><th>OEE</th></tr>
${rows.map(({ name, o }) => `<tr><td data-label="Robot">${esc(name)}</td>
<td class="num" data-label="Availability">${pc(o.availability)}</td>
<td class="num" data-label="Speed">${pc(o.speed)}${o.faster ? ' <span class="small muted">faster than ideal</span>' : ''}</td>
<td class="num" data-label="Quality">${o.quality == null ? '<span class="muted small">Not linked</span>' : `${(o.quality * 100).toFixed(1)}% <span class="small muted">of ${o.inspected.toLocaleString('en-IE')}</span>`}</td>
<td class="num" data-label="OEE">${o.oee != null ? `<b>${pc(o.oee)}</b>` : `<span class="muted">${pc(o.withoutQuality)} before quality</span>`}</td></tr>`).join('')}</table></div>
<p class="muted small">Availability: share of switched-on time the program ran. Speed: cycles made against the time they'd take at the ideal cycle, which is ${rows.some(x => x.o.idealFrom === 'target') ? 'the target cycle in Settings' : 'each robot\'s own normal from its first days (set a target cycle in Settings to use that instead)'}. Quality: good parts over parts inspected this week${rows.some(x => x.o.quality == null) ? `. <a href="${partsLink}">Link inspection results on the Parts page</a> to add it` : ', from the inspection results linked on the Parts page'}. OEE multiplies the three; without quality it isn't a full OEE.</p>`;
}

// This week against last week and the weeks before. w: weekOnWeek(). Arrows say better or worse, not up or down.
export function wowHtml(w) {
  if (!w) return '<p class="muted">Week on week starts after the second week of data.</p>';
  const arrow = r => r.better == null ? '<span class="trend flat" aria-hidden="true">–</span>'
    : `<svg class="trend ${r.better ? 'good' : 'bad'}" viewBox="0 0 12 12" aria-hidden="true"><path d="${(r.diff > 0) ? 'M6 2l4 6H2z' : 'M6 10l4-6H2z'}"/></svg>`;
  const ch = r => r.diff == null ? 'n/a' : r.better == null ? 'Steady' : r.points ? `${r.diff > 0 ? '+' : ''}${Math.round(r.diff * 100)} points`
    : r.count || r.abs ? `${r.diff > 0 ? '+' : ''}${r.fmt(r.diff)}` : r.last ? `${r.diff > 0 ? '+' : ''}${Math.round(r.diff / r.last * 100)}%` : 'n/a';
  const m = w.moved;
  return `<p>${m ? `Moved most: <b>${esc(m.label.toLowerCase())}</b>, ${esc(m.fmt(m.now))} against ${esc(m.fmt(m.last))} last week, ${m.better ? 'better' : 'worse'}.` : 'Nothing moved much against last week.'}</p>
<div class="tablewrap"><table class="wow stack-sm"><tr><th>Figure</th><th>This week</th><th>Last week</th><th>Average before${w.weeksBefore ? `, ${w.weeksBefore} week${w.weeksBefore === 1 ? '' : 's'}` : ''}</th><th>Against last week</th></tr>
${w.rows.map(r => `<tr${m && r.key === m.key ? ' class="moved"' : ''}><td data-label="Figure">${esc(r.label)}</td><td class="num" data-label="This week">${esc(r.fmt(r.now))}</td>
<td class="num" data-label="Last week">${r.last == null ? 'n/a' : esc(r.fmt(r.last))}</td><td class="num" data-label="Average before">${r.avg == null ? 'n/a' : esc(r.fmt(r.avg))}</td>
<td class="num" data-label="Against last week">${arrow(r)} ${esc(ch(r))}<span class="vh">${r.better == null ? '' : r.better ? ', better' : ', worse'}</span></td></tr>`).join('')}</table></div>
<p class="muted small">Weeks are the 7 days back from the latest data, so this week is the same window as the findings. The first weeks include the days Halberd learned each robot's normal.</p>`;
}

// The journal: every robot's goals with a progress bar. entries: { name, href, goals }.
export function journalHtml(entries) {
  const all = entries.flatMap(e => e.goals), met = all.filter(g => g.met).length;
  if (!all.length) return '<p>No goals this week. Every check is OK on every robot. Goals appear here when a check reaches Watch or Act now.</p>';
  return `<p class="lead">Goals set from this week's findings, one for each check that isn't OK. Each is checked against the latest day of data and ticked off when it's met. <b>${met} of ${all.length}</b> met.</p>
${entries.filter(e => e.goals.length).map(e => `<section class="jentry"><h2><a href="${e.href}">${esc(e.name)}</a></h2>
<ul class="goals">${e.goals.map(g => `<li class="${g.met ? 'met' : ''}">
<svg class="mark ${g.met ? 'ok' : 'open'}" viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="2" width="16" height="16"/>${g.met ? '<path d="M6 10l3 3 5-6"/>' : ''}</svg>
<div><b>${esc(g.title)}</b><span class="vh">${g.met ? ', met' : ', not met yet'}</span>
<div class="gbar" role="progressbar" aria-label="${esc(g.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(g.progress * 100)}"><span style="width:${(g.progress * 100).toFixed(1)}%"></span></div>
<p class="small">${esc(g.detail)}</p></div></li>`).join('')}</ul></section>`).join('')}`;
}
