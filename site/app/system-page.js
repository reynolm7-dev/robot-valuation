// The design system, live: every token and shared component rendered with the app's own CSS and helpers, so this
// page cannot drift from what the pages use. Example values are labelled as examples; none come from a factory.
import { sigIcon, kpi } from './command.js';
import { lineChart, spark } from './charts.js';

const TOKENS = [
  ['Ground', '--ground', 'Page background (L0)'], ['Surface', '--surface', 'Panels, tables, tiles (L1)'],
  ['Raised', '--surface-raised', 'Table heads, menus, dialogs (L2)'], ['Sunken', '--surface-sunken', 'Inputs, the rail'],
  ['Hairline', '--hairline', 'Row and cell dividers'], ['Rule', '--rule-strong', 'Panel frames, table heads, totals'],
  ['Ink', '--ink', 'Text, selection, focus'], ['Ink muted', '--ink-muted', 'Captions, units, labels'],
  ['Accent', '--accent', 'Brand mark and the primary action only'],
  ['OK', '--st-ok', 'Healthy, operational, completed'], ['Watch', '--st-watch', 'Warning, needs attention'],
  ['Act now', '--st-act', 'Critical, fault, unsafe'], ['Info', '--st-info', 'Informational, charging, suggestions'],
  ['Inactive', '--st-off', 'Offline, no data, learning, pending'],
  ['Series 1', '--series-1', 'First chart series'], ['Series 2', '--series-2', 'Second series, comparison'], ['Series 3', '--series-3', 'Third series']];
const TYPE = [['Page title', 'display', '<span style="font:700 var(--fs-display)/1.15 var(--font-head)">Overview</span>'],
  ['Panel title', 'h2', '<span style="font:600 var(--fs-h2)/1.2 var(--font-head)">Priority issues</span>'],
  ['Card title', 'lead', '<span style="font:600 var(--fs-lead)/1.3 var(--font-sans)">Joint temperature</span>'],
  ['Metric value', 'metric', '<span style="font:700 var(--fs-metric)/1 var(--font-head);font-variant-numeric:tabular-nums">30,046</span>'],
  ['Body', 'body', '<span style="font-size:var(--fs-body)">Left knee reached 75 °C, against 56 °C in its first days.</span>'],
  ['Table cell', 'table', '<span style="font-size:var(--fs-table);font-variant-numeric:tabular-nums">1,184 parts</span>'],
  ['Caption', 'small', '<span class="small muted">Counted to the end of the data.</span>'],
  ['Badge, axis', 'micro', '<span style="font-size:var(--fs-micro)" class="muted">Mon 14</span>'],
  ['Technical value', 'mono', '<code>palletiser_B.urp</code>']];
const SPACE = [1, 2, 3, 4, 6, 8, 12];

export function systemPage({ page, pageHead, mark }) {
  const sw = TOKENS.map(([n, t, u]) => `<li><i style="background:var(${t})"></i><span><b>${n}</b><br><code>${t}</code><br>${u}</span></li>`).join('');
  const pts = [['Mon', .82, .74], ['Tue', .85, .76], ['Wed', .79, .71], ['Thu', .88, .8], ['Fri', .86, .78], ['Sat', .84, .77], ['Sun', .87, .79]].map(([day, a, b]) => ({ day, label: day, a, b }));
  page(`${pageHead({ title: 'Design system', sub: 'The tokens and shared components every Halberd page is built from. All values on this page are examples for the reference, not from any factory.' })}
<div class="ds">
<section aria-labelledby="dsColour"><h2 id="dsColour">Colour</h2>
<p class="small muted">Grey by default, colour only for state. Brass is the brand and the primary action; selection and focus are ink. Status always comes with a shape and a word.</p>
<ul class="swatches">${sw}</ul></section>

<section aria-labelledby="dsType"><h2 id="dsType">Type</h2>
${TYPE.map(([n, t, x]) => `<div class="typerow"><code>${n}, ${t}</code><div>${x}</div></div>`).join('')}
<p class="small muted">Grenze for titles and metric values, Barlow for text and data, IBM Plex Mono for codes. Numbers use tabular figures. Sentence case everywhere.</p></section>

<section aria-labelledby="dsSpace"><h2 id="dsSpace">Space</h2>
${SPACE.map(n => `<div class="spacer"><i style="width:var(--space-${n})"></i><code>--space-${n}</code></div>`).join('')}
<p class="small muted">A 4 px base. Panels pad 16 px, page gutters are 24 px (16 on a phone), table cells 8 × 10 px (5 × 8 when dense).</p></section>

<section aria-labelledby="dsStatus"><h2 id="dsStatus">Status</h2>
<p class="row"><span class="status ok">${sigIcon('ok')}OK</span> &nbsp; <span class="status watch">${sigIcon('watch')}Watch</span> &nbsp; <span class="status act">${sigIcon('act')}Act now</span> &nbsp; <span class="status info">${sigIcon('info')}Charging</span> &nbsp; <span class="status off">${sigIcon('none')}Offline</span></p>
<p class="row"><span class="lvl ok">${mark('ok')} OK</span> &nbsp; <span class="lvl watch">${mark('watch')} Watch</span> &nbsp; <span class="lvl act">${mark('act')} Act now</span> &nbsp; <span class="lvl learning">${mark('learning')} Learning</span></p>
<p class="small muted">Square OK, triangle Watch, octagon Act now, diamond informational, open circle inactive.</p>
<h3>Where a figure comes from</h3>
<p class="row"><span class="basis b-measured">Measured</span> <span class="basis b-calculated">Calculated</span> <span class="basis b-estimated">Estimated</span> <span class="basis b-projected">Projected</span> <span class="basis b-rec">Recommended</span> <span class="basis b-note">Note</span></p>
<p class="small muted">Note marks a line quoted from the factory notes: what a person wrote, with who and when, never a figure.</p></section>

<section aria-labelledby="dsBtn"><h2 id="dsBtn">Buttons</h2>
<div class="row"><button type="button">Save changes</button><button type="button" class="secondary">Export CSV</button><button type="button" class="quiet">Clear filters</button><button type="button" class="danger">Delete rule</button><button type="button" disabled>Disabled</button><button type="button" aria-busy="true">Saving</button>
<button type="button" class="iconbtn" aria-label="Export CSV" data-tip="Export CSV"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></button></div>
<div class="row"><button type="button" class="small">Small</button><button type="button" class="small secondary">Small secondary</button></div>
<p class="small muted">One primary per view. 40 px tall, 44 on touch. Focus is a 2 px ink outline.</p></section>

<section aria-labelledby="dsTabs"><h2 id="dsTabs">Tabs and toggles</h2>
<nav class="subnav" aria-label="Example tabs"><a href="#/system" aria-current="page">Health</a><a href="#/system">Performance</a><a href="#/system">Maintenance</a><a href="#/system">Records</a></nav>
<div class="row ktabs"><button type="button" class="ktab" aria-pressed="true">All <b>14</b></button><button type="button" class="ktab" aria-pressed="false">Arms <b>3</b></button><button type="button" class="ktab" aria-pressed="false">Machines <b>4</b></button></div></section>

<section aria-labelledby="dsKpi"><h2 id="dsKpi">Metrics</h2>
<div class="kpis k4">${kpi({ id: 'dsK1', k: 'Utilisation, 7 days', v: '39%', sub: 'Same as the week before', sig: 'ok', how: 'Example value.' })}${kpi({ id: 'dsK2', k: 'Emergency stops, 7 days', v: '3', sub: '', sig: 'act', how: 'Example value.' })}${kpi({ id: 'dsK3', k: 'Service due', v: '2', sub: 'in the next 14 days', sig: 'watch', how: 'Example value.' })}${kpi({ word: false, id: 'dsK4', k: 'Tasks completed', v: '30,046', sub: '', sig: 'none', how: 'Example value.' })}</div></section>

<section aria-labelledby="dsTable"><h2 id="dsTable">Table</h2>
<div class="tablewrap"><table><thead><tr><th>Asset</th><th>Status</th><th class="n">Utilisation, %</th><th class="n">Parts</th></tr></thead>
<tbody><tr><td><b>Example arm A</b></td><td><span class="status ok">${sigIcon('ok')}Working</span></td><td class="n">82</td><td class="n">1,184</td></tr>
<tr><td><b>Example arm B</b></td><td><span class="status watch">${sigIcon('watch')}Idle</span></td><td class="n">41</td><td class="n">602</td></tr>
<tr><td><b>Example machine</b></td><td><span class="status act">${sigIcon('act')}Fault</span></td><td class="n">12</td><td class="n">88</td></tr></tbody>
<tfoot><tr><th scope="row" colspan="2">Total</th><td class="n">45</td><td class="n">1,874</td></tr></tfoot></table></div>
<p class="small muted">Identity first, then status with a reason, then numbers right-aligned with the unit in the head. Totals sit in the foot above a strong rule. Add <code>dense</code> for long lists and <code>sticky</code> on the wrapper to keep the head in view.</p></section>

<section aria-labelledby="dsChart"><h2 id="dsChart">Charts</h2>
${lineChart({ points: pts, series: [{ key: 'a', label: 'This week', cls: 'c-a' }, { key: 'b', label: 'Week before', cls: 'c-b' }], fmt: v => `${Math.round(v * 100)}%`, yMin: .6, yMax: 1, aria: 'Example availability by day, this week and the week before', caption: 'Example values.' })}
<p class="row">${spark([3, 5, 4, 6, 7, 6, 8])} <span class="small muted">Sparkline: the trend of one figure, last value as a dot.</span></p>
<p class="small muted">The title asks the question the chart answers. Units on the axis, a legend for two or more series, a tooltip on every point and a table behind every chart. Series are ink, steel and blue; status colours only for status; the last partial period is dashed and marked "so far".</p></section>

<section aria-labelledby="dsMsg"><h2 id="dsMsg">Banners, empty and loading</h2>
<div class="banner info">${sigIcon('info')}<p><b>Simulated data.</b> Shown inside the panel it concerns.</p></div>
<div class="banner watch">${sigIcon('watch')}<p>Service due on two arms in the next 14 days.</p></div>
<p class="empty"><b>No safety stops in the last 7 days.</b> Nothing to do here.</p>
<div class="skel" role="status" aria-label="Loading example"><i class="w40"></i><i class="h"></i><i></i><i class="w60"></i></div></section>

<section aria-labelledby="dsForm"><h2 id="dsForm">Fields</h2>
<div class="scenform"><label>Search <input type="search" placeholder="Robot, serial or page"></label><label>Shift <select><option>Day</option><option>Night</option></select></label>
<label class="chk"><input type="checkbox" checked> Email me</label></div></section>
</div>`, 'settings');
}
