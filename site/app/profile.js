// One asset's full record, from the unified model: the figures on every record page, the chart of its days (also in the
// Overview's panel) and the links to each figure's definition. Loaded with the pages that draw it, never at start.
import { factsOf, historyOf, maintenanceSpend } from './engine/model.js';
import { METRIC_DEFS, fmtMetric } from './engine/metrics.js';
import { known } from './engine/measures.js';
import { economics } from './engine/economics.js';
import { KINDS } from './engine/fleetview.js';
import { KINDS as MKINDS } from './engine/machines.js';
import { lineChart } from './charts.js';
import { H, DAY, LEVEL, allRows, anomOf, ptag, basis, dShort, dayStartOf, econOpts, econRows, esc, labourRate, modelOf, num, tooNew } from './command.js';

export const defLink = k => `<a class="mdef" href="#/definitions#m-${k}" data-tip="${esc(METRIC_DEFS[k].how)}">${esc(METRIC_DEFS[k].name)}</a>`;
const mrow = (k, v, b) => `<tr><th scope="row">${defLink(k)}</th><td class="n">${esc(fmtMetric(k, v))}</td><td>${basis(b || METRIC_DEFS[k].basis)}</td></tr>`;
// A machine's status word from its own checks (machines.mjs), as on the factory page.
const machineStatus = id => { const x = H.machineRows().find(y => `m:${y.m.id}` === id); return x ? (x.a ? `${LEVEL[H.machineLevel(x.a)]}: ${H.machineNote(x.a)}` : 'Learning its normal') : 'n/a'; };
// Availability and utilisation each day for 28 days, from the same model hours as the figures above. A day with no
// planned time has no availability, so the line breaks there rather than dropping to zero.
export function historyChart(M, id, end, days = 28) {
  const tz = H.state.site.timezone, pts = [];
  for (let k = days - 1; k >= 0; k--) { const a = dayStartOf(end - 1 - k * DAY), f = factsOf(M, { asset: id }, { from: a, to: Math.min(a + DAY, end) }), d = new Date(a * 1000);
    pts.push({ label: d.toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'short' }), long: d.toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'short' }), av: f.sums.plannedHours ? f.availability : null, ut: f.sums.clockHours ? f.utilisation : null }); }
  return lineChart({ points: pts, series: [{ key: 'av', label: 'Availability', cls: 'c-a' }, { key: 'ut', label: METRIC_DEFS.utilisation.name, cls: 'c-b' }], fmt: v => `${Math.round(v * 100)}%`, yMin: 0, yMax: 1,
    aria: `Availability and utilisation each day, last ${days} days`, caption: 'Availability is of planned (shift) time; utilisation is of every hour. Hover a day for its figures.' });
}
const EV_LABEL = { maintenance: 'Maintenance', fault: 'Fault', safety: 'Safety', program: 'Program' };
// One asset's identity, performance, maintenance, money and intelligence, all from the unified model and the same
// economics as Financials. Shown on every asset page.
export function profileHtml(id) {
  const M = modelOf(), a = M.assets.find(x => x.id === id);
  if (!a) return '';
  const all = allRows(), end = M.site.end, wk = { from: end - 7 * DAY, to: end }, mo = { from: end - 28 * DAY, to: end };
  const f = factsOf(M, { asset: id }, wk), f28 = known(factsOf(M, { asset: id }, mo), [M.assets.find(x => x.id === id)?.feed]);
  const labour = labourRate(), sp = maintenanceSpend(M, { asset: id }, mo, { labour });
  const ev = historyOf(M, id, { types: ['maintenance', 'fault', 'safety'], ...mo });
  const E = economics(econRows(all), econOpts(all)), x = E.per.find(p => p.row.id === id);
  const an = anomOf(all).list.filter(z => z.asset.id === id), row = all.rows.find(r => r.id === id);
  const line = M.lines.find(L => L.id === a.line), first = M.hours.get(id)?.[0]?.t;
  const dl = [['Asset ID', id], ['Type', a.kind === 'arm' ? 'Robot arm' : a.feed === 'machine' ? (MKINDS[a.machineKind]?.label || 'Machine') : KINDS[a.kind] || a.kind], ['Maker and model', [a.maker, a.model].filter(Boolean).join(' ') || 'n/a'],
    ['Line', `${a.line}${line?.last === id ? ', sets its output' : ''}`], ['Area', a.area || 'n/a'], ['First record', first ? dShort(first) : 'n/a'],
    ['Status', row?.status || (a.feed === 'machine' ? machineStatus(a.id) : 'n/a')], ['Data', a.source === 'simulated' ? 'Simulated demo data' : a.feed === 'machine' ? 'Connected machine' : 'Connected robot']];
  const mtbf = f28.mtbf ?? f28.mtbfAtLeast;
  return `<section class="aprofile" aria-labelledby="apHead"><p class="sechead" id="apHead" role="heading" aria-level="2">Asset profile</p>
<p class="small muted">One record for this asset: every figure below comes from the same hours and events as Overview, Production, Intelligence and Financials. Hover a name for how it is worked out, or open <a href="#/definitions">every definition</a>.</p>
<div class="cards c3"><div><h2>Identity</h2><dl class="apdl">${dl.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>
<div><h2>Performance, 7 days</h2><table class="mini aptable"><tbody>
${mrow('availability', f.availability)}${mrow('utilisation', f.utilisation)}${mrow('oee', f.oee)}${mrow('runtime', f.runtime)}${mrow('downtime', f.downtime)}${mrow('throughput', f.throughput)}${mrow('cycleTime', f.cycleTime)}${mrow('energy', f.energy)}
</tbody></table>${H.unreadNote(f.sums)}</div>
<div><h2>Maintenance, 28 days</h2><table class="mini aptable"><tbody>
${mrow('failures', f28.failures)}<tr><th scope="row">${defLink('mtbf')}</th><td class="n">${f28.mtbf == null ? `at least ${esc(fmtMetric('mtbf', mtbf))}` : esc(fmtMetric('mtbf', mtbf))}</td><td>${basis('calculated')}</td></tr>
${mrow('mttr', f28.mttr)}${mrow('maintenanceTime', f28.maintenanceTime)}${mrow('maintenanceCost', sp.priced || sp.partsEur ? sp.total : null)}
</tbody></table><p class="small muted cardfoot">${sp.events} maintenance event${sp.events === 1 ? '' : 's'}${sp.events > sp.priced ? `, ${sp.events - sp.priced} without recorded hours, so not priced` : ''}. Labour at €${labour} an hour.</p></div></div>
<div class="cards c1"><div><h2>Performance history, 28 days</h2>${historyChart(M, id, end)}</div></div>
<div class="cards c2"><div><h2>Money, a year</h2>${x ? `<table class="mini aptable"><tbody>${mrow('capex', x.capital)}${mrow('costPerHour', x.perHour)}${mrow('costPerUnit', x.perUnit)}${mrow('labourSavings', x.labour)}${mrow('roi', x.roi)}<tr><th scope="row">${defLink('payback')}</th><td class="n">${x.payback ? `${x.payback.toFixed(1)} years` : 'not within its life'}</td><td>${basis('projected')}</td></tr></tbody></table>
<p class="small muted cardfoot">The same figures as <a href="#/financials">Financials</a>, from the last 7 days scaled to a year. ${x.typical.price ? 'The price is typical until you enter your own on' : 'The price is the one entered on'} <a href="#/money">Money</a>.</p>` : `<p class="small muted">${tooNew(E) || 'No cost profile for this kind of asset.'}</p>`}</div>
<div><h2>Intelligence</h2>${an.length ? `<ul class="ablocks">${an.map(z => `<li>${ptag('calculated')}<span>${esc(z.text)}</span></li>`).join('')}</ul>` : '<p class="small">Nothing unusual in the last 7 days against its own last 14 working days.</p>'}
${(row?.findings || []).length ? `<p class="small">${row.findings.length} finding${row.findings.length > 1 ? 's' : ''} from its health checks: see Health above.</p>` : ''}<p class="small muted cardfoot">${a.feed === 'machine' ? 'This machine\'s own checks are in Findings above. ' : ''}<a href="#/agent?q=asset&id=${encodeURIComponent(id)}">Ask George about this ${a.feed === 'machine' ? 'machine' : 'robot'}</a></p></div></div>
<div class="cards c1"><div><h2>Events, 28 days</h2>${ev.length ? `<div class="tablewrap"><table class="ftable stack-sm"><thead><tr><th>When</th><th>Type</th><th>What</th><th class="n">Length</th><th>Source</th></tr></thead><tbody>
${ev.slice(0, 12).map(e => `<tr><td data-label="When">${esc(dShort(e.t))}</td><td data-label="Type">${esc(EV_LABEL[e.type] || e.type)}</td><td data-label="What">${esc(e.kind)}${e.partsEur ? `<span class="small muted"> Parts €${num(e.partsEur)}</span>` : ''}</td><td class="n" data-label="Length">${e.dur != null ? `${Math.round(e.dur)} min` : 'not recorded'}</td><td data-label="Source">${esc(e.source)}</td></tr>`).join('')}
</tbody></table></div>${ev.length > 12 ? `<p class="small muted">The 12 newest of ${ev.length}.</p>` : ''}` : '<p class="small muted">No faults, safety events or maintenance in the last 28 days.</p>'}</div></div></section>`;
}
