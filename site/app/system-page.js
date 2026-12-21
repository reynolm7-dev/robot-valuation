// The design system, live: Uccello tempera over the Venetian components (docs 25 and 26). Every token and component is rendered with the app's
// own CSS and helpers, so this page cannot drift from what the pages use. It always shows the new look, whether or not
// the rest of the app is in preview. Example values are labelled as examples; none come from a factory.
import { sigIcon, kpi } from './command.js';
import { lineChart, spark } from './charts.js';
import { MARKS } from './floor-view.js';

const STONE = [['Parchment', '--ground', 'The page'], ['Surface', '--surface', 'What floats: menus, dialogs, the side panel'],
  ['Sunken', '--surface-sunken', 'Wells, bars at rest, totals'], ['Separator', '--hairline', 'The fine line between groups and rows'],
  ['Rule', '--rule-strong', 'Under a section title and a table head'], ['Iron-gall ink', '--ink', 'Text'], ['Ink muted', '--ink-muted', 'Captions, labels, units']];
const ROLES = [['Lapis', '--accent', 'Actions, links, focus, the current page'], ['Terre verte', '--support', 'Suggestions and gains'],
  ['Gold', '--gold-mark', 'The crest and one highlight a screen'], ['Terracotta', '--terracotta', 'Charts and drawings only, never a status']];
const STATUS = [['OK', '--st-ok', 'Square'], ['Watch', '--st-watch', 'Triangle'], ['Act now', '--st-act', 'Octagon'], ['Info', '--st-info', 'Diamond'], ['Off', '--st-off', 'Open circle']];
const SERIES = [['Ultramarine', '--series-1'], ['Lead-tin gold', '--series-2'], ['Verdigris', '--series-3'], ['Terracotta', '--series-4']];
const TYPE = [['Page title', 'Cormorant Garamond 600, 41', '<span style="font:600 var(--fs-display)/1.1 var(--font-head)">Overview</span>'],
  ['Section title', 'Cormorant Garamond 600, 26', '<span style="font:600 var(--fs-h2)/1.15 var(--font-head)">Needs attention</span>'],
  ['Big figure', 'Cormorant Garamond 600, 33, lining figures', '<span style="font:600 var(--fs-metric)/1 var(--font-head);font-variant-numeric:lining-nums tabular-nums">15,494</span>'],
  ['Card title', 'Source Sans 3 600, 17', '<span style="font:600 var(--fs-lead)/1.3 var(--font-sans)">Joint temperature</span>'],
  ['Body', 'Source Sans 3 400, 15', '<span style="font-size:var(--fs-body)">Left knee reached 75 °C, against 56 °C in its first days.</span>'],
  ['Table', 'Source Sans 3 400, 14, tabular', '<span style="font-size:var(--fs-table);font-variant-numeric:tabular-nums">1,184 parts</span>'],
  ['Caption', 'Source Sans 3 400, 13', '<span class="small muted">Counted to the end of the data.</span>'],
  ['Code', 'IBM Plex Mono', '<code>palletiser_B.urp</code>']];
const SPACE = [1, 2, 3, 4, 6, 8, 12];
const MARK = `<svg class="v-mark" viewBox="0 0 64 72" aria-hidden="true"><g class="b"><path d="M32 3L35 13H29Z"/><rect x="30.8" y="12" width="2.4" height="57"/><path d="M33.2 15L40.5 12.8C47.5 15.5 51.5 20.5 51.5 26C51.5 31.5 47.5 36.5 40.5 39.2L33.2 37Z"/><path d="M30.8 19L19.5 15.2L23.5 22.5L30.8 26Z"/></g><g class="g"><rect x="29.4" y="40" width="5.2" height="2.6"/><rect x="29.4" y="66" width="5.2" height="3"/></g></svg>`;

// The interconnection example: choosing a to-do shows its context, related records and the one action.
const TODO = [
  { id: 'a', level: 'act', title: 'Example arm A: protective stops', why: '4 stops in 2 hours, each after the same move', prov: 'observed',
    rec: [['Asset', 'Example arm A'], ['Area', 'Assembly 1'], ['Last stop', 'Today, 10:42'], ['Output lost', '96 parts, example']],
    links: [['Program', 'pick_place_B.urp'], ['Line', 'Assembly 1, upstream of the packer'], ['Open task', 'Check the gripper path']],
    act: 'Create a maintenance task' },
  { id: 'b', level: 'watch', title: 'Example mobile robot: battery wearing', why: 'Charge held drops 3% a week', prov: 'predicted',
    rec: [['Asset', 'Example mobile robot'], ['Area', 'Stores'], ['Charge held', '81%, falling'], ['Below 70%', 'In about 4 weeks, example']],
    links: [['Charging', 'Bay 2'], ['Routes', 'Stores to Assembly 1 and 2'], ['Similar', 'One other robot of this kind']],
    act: 'Plan a battery swap' },
  { id: 'c', level: 'info', title: 'Move one job to the night shift', why: 'The night shift runs at 41%; the day shift at 92%', prov: 'suggestion',
    rec: [['From', 'Day shift'], ['To', 'Night shift'], ['Gain', 'About 2 hours a day, example'], ['Needs', 'Your approval']],
    links: [['Schedule', 'Next week'], ['Assets', 'Example arm A and B'], ['Based on', '6 weeks of shift data']],
    act: 'Review the change' }];
const PROV = { observed: 'Observed', simulated: 'Simulated', predicted: 'Predicted', suggestion: 'Suggestion' };

const swatch = ([n, t, u]) => `<li><i style="background:var(${t})"></i><span><b>${n}</b> <code>${t}</code><br>${u}</span></li>`;
const side = t => `<header><div><span class="prov ${t.prov}">${PROV[t.prov]}</span><h3>${t.title}</h3></div></header>
<dl class="v-record">${t.rec.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
<h4>Connected</h4><ul class="v-links">${t.links.map(([k, v]) => `<li><a href="#/system"><b>${k}</b><span>${v}</span></a></li>`).join('')}</ul>
<div class="v-acts"><button type="button" class="small">${t.act}</button><button type="button" class="small secondary">Not now</button></div>
<p class="small muted">Example values. Nothing changes until a person approves it.</p>`;

export function systemPage({ page, pageHead }) {
  window.halberdFonts?.();
  const on = document.documentElement.dataset.look === 'venetian';
  const pts = [['Mon', .82, .74], ['Tue', .85, .76], ['Wed', .79, .71], ['Thu', .88, .8], ['Fri', .86, .78], ['Sat', .84, .77], ['Sun', .87, .79]].map(([day, a, b]) => ({ day, label: day, a, b }));
  page(`<div class="ds" data-look="venetian">
${pageHead({ title: 'Design system', sub: 'Uccello tempera: the tokens and components Halberd is built with. Every value on this page is an example, not from any factory.' })}
<p class="dspreview">${on ? 'This is the look of the whole app. The classic charcoal and brass look is still available on this device for a while.' : 'This device is using the classic look. This page shows the current one.'}
<button type="button" class="small secondary" id="dsLook">${on ? 'Use the classic look' : 'Use the current look'}</button></p>

<section aria-labelledby="dsRules"><div class="v-sec"><h2 id="dsRules">Rules</h2><p>The factory is the interface. The floor is drawn the way Uccello drew perspective: a ruled floor, solid figures, and one mark where a person is needed. The paintings set the restraint and the palette, never the content.</p></div>
<dl class="v-record dsrules">
<dt>Light first</dt><dd>Parchment grounds. Night is the same palette after dark, never a different brand.</dd>
<dt>Separators before boxes</dt><dd>Groups sit on the page, divided by a fine line and space. Only what floats gets a surface and a soft shadow.</dd>
<dt>Blue means act</dt><dd>Lapis is for actions, links, focus and the current page. Vermilion is kept for faults and act now alone. Gold is the crest and the attention ring.</dd>
<dt>Every screen answers three questions</dt><dd>What is happening, what needs attention, and what can I do about it.</dd>
<dt>Every figure says where it comes from</dt><dd>Measured facts in plain type, inferred and predicted in italic with their basis, simulated with a dashed mark.</dd>
<dt>Lead with what went well</dt><dd>Output and wins first; then what needs someone.</dd>
<dt>People approve</dt><dd>Anything with consequences waits for a person. Halberd never moves a machine.</dd>
</dl></section>

<section aria-labelledby="dsColour"><div class="v-sec"><h2 id="dsColour">Colour</h2><p>About 60% ground and surface, 30% stone neutrals, 10% blue and status. Every text colour passes WCAG AA on every surface, ink passes AAA.</p></div>
<h3>Grounds and ink</h3><ul class="swatches">${STONE.map(swatch).join('')}</ul>
<h3>Roles</h3><ul class="swatches">${ROLES.map(swatch).join('')}</ul>
<h3>Status</h3><ul class="swatches">${STATUS.map(swatch).join('')}</ul>
<h3>Chart series, in this order</h3><ul class="swatches">${SERIES.map(([n, t]) => swatch([n, t, 'Series'])).join('')}</ul>
<h3>After dark</h3>
<div class="dsnight" data-look="venetian" data-theme="vault"><ul class="swatches">${[...STONE.slice(0, 2), STONE[5], ROLES[0], ROLES[2], STATUS[0], STATUS[1], STATUS[2]].map(swatch).join('')}</ul></div></section>

<section aria-labelledby="dsType"><div class="v-sec"><h2 id="dsType">Type</h2><p>Cormorant Garamond for titles and the big figures; Source Sans 3 for everything read and compared. Sentence case everywhere.</p></div>
${TYPE.map(([n, t, x]) => `<div class="typerow"><code>${n}<br><span>${t}</span></code><div>${x}</div></div>`).join('')}
<p class="small muted">A scale on a 1.25 ratio: 13, 15, 17, 21, 26, 33, 41. Numbers that are compared use tabular figures.</p></section>

<section aria-labelledby="dsMark"><div class="v-sec"><h2 id="dsMark">The mark</h2><p>The halberd drawn alone: a crescent blade, a back fluke and a gold collar. The crest shield stays for reports and the seal.</p></div>
<div class="dsmarks"><span class="dsm1">${MARK}</span><span class="dsm2">${MARK}<b>Halberd</b></span><span class="dsm3">${MARK}</span></div></section>

<section aria-labelledby="dsSpace"><div class="v-sec"><h2 id="dsSpace">Space and shape</h2><p>A 4 px base. Controls have a 4 px radius, floating surfaces 8 px. Lines are 1 px.</p></div>
${SPACE.map(n => `<div class="spacer"><i style="width:var(--space-${n})"></i><code>--space-${n}</code></div>`).join('')}
<h3>Motion</h3><p class="small muted">140 ms for controls, 220 ms for panels, easing in on arrival and out on leaving. Motion only answers something a person did or shows what changed; it stops under reduced motion.</p></section>

<section aria-labelledby="dsProv"><div class="v-sec"><h2 id="dsProv">Where a figure comes from</h2><p>Four kinds, each with its own mark, so it never relies on colour alone.</p></div>
<dl class="v-record"><dt><span class="prov observed">Observed</span></dt><dd>Read from a robot, machine or system the site connected.</dd>
<dt><span class="prov simulated">Simulated</span></dt><dd>Made by the demo or a what-if. Never mixed with observed data.</dd>
<dt><span class="prov predicted">Predicted</span></dt><dd>Worked out from the trend. Shows its basis and how sure it is.</dd>
<dt><span class="prov suggestion">Suggestion</span></dt><dd>Something Halberd's rules propose. Cites its data and waits for a person.</dd></dl></section>

<section aria-labelledby="dsMarks"><div class="v-sec"><h2 id="dsMarks">Marks on the floor</h2><p>Only what needs a person carries a mark. Each has its own shape and an ink edge, so it reads without colour, and its name is read out with the robot's.</p></div>
<dl class="v-record dsfloormarks">${[['crit', 'Act now', 'A vermilion diamond: a fault, or a reading past its limit.'], ['warn', 'Watch', 'A terracotta triangle: drifting, or due soon.'], ['attn', 'Worth a look', 'A gold ring: spare time or an opportunity.']].map(([k, w, d]) => `<dt><svg class="dsmk" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${MARKS[k](12, k === 'warn' ? 13.5 : 12)}</svg> ${w}</dt><dd>${d}</dd>`).join('')}</dl>
<p class="small muted">On a phone, Needs you comes first and the floor below it; a robot's card opens as a sheet above the tab bar.</p></section>

<section aria-labelledby="dsFig"><div class="v-sec"><h2 id="dsFig">Figure strip</h2><p>Four to six figures that answer what is happening. No boxes; a short mark above a figure gives its status.</p></div>
<dl class="v-figures">
<div data-st="ok"><dt>Output today</dt><dd>1,184<small>parts</small></dd><p class="v-ch"><b class="up">+4%</b> on last Tuesday <span class="prov observed">Observed</span></p></div>
<div><dt>Uptime, 7 days</dt><dd>86%</dd><p class="v-ch"><b>Same</b> as the week before</p></div>
<div data-st="watch"><dt>Late orders</dt><dd>2</dd><p class="v-ch">Both due Thursday <span class="prov predicted">Predicted</span></p></div>
<div><dt>Saved this month</dt><dd>€3,420</dd><p class="v-ch">Labour hours, example</p></div>
</dl>
<h3>The current strip in this look</h3>
<div class="kpis k4">${kpi({ id: 'dsK1', k: 'Utilisation, 7 days', v: '39%', sub: 'Same as the week before', sig: 'ok', how: 'Example value.' })}${kpi({ id: 'dsK2', k: 'Emergency stops, 7 days', v: '3', sub: '', sig: 'act', how: 'Example value.' })}${kpi({ id: 'dsK3', k: 'Service due', v: '2', sub: 'in the next 14 days', sig: 'watch', how: 'Example value.' })}${kpi({ word: false, id: 'dsK4', k: 'Tasks completed', v: '30,046', sub: '', sig: 'none', how: 'Example value.' })}</div></section>

<section aria-labelledby="dsLink"><div class="v-sec"><h2 id="dsLink">Needs attention, and what is connected</h2><p>Choose an item: its context, the records it touches and the one action open beside it.</p></div>
<div class="dslink"><ul class="v-todo" id="dsTodo">${TODO.map((t, i) => `<li data-id="${t.id}"${i ? '' : ' aria-selected="true"'}>${sigIcon(t.level === 'info' ? 'info' : t.level)}<div><b>${t.title}</b><span>${t.why}</span></div><button type="button" class="small secondary" data-pick="${t.id}" aria-controls="dsSide">Open</button></li>`).join('')}</ul>
<aside class="v-side" id="dsSide" aria-live="polite">${side(TODO[0])}</aside></div></section>

<section aria-labelledby="dsTable"><div class="v-sec"><h2 id="dsTable">Table</h2><p>Open: no frame and no column lines. A rule under the head, fine lines between rows, numbers right-aligned.</p></div>
<div class="tablewrap"><table><thead><tr><th>Asset</th><th>Status</th><th class="n">Utilisation, %</th><th class="n">Parts</th><th>Source</th></tr></thead>
<tbody><tr><td><b>Example arm A</b></td><td><span class="status ok">${sigIcon('ok')}Working</span></td><td class="n">82</td><td class="n">1,184</td><td><span class="prov observed">Observed</span></td></tr>
<tr><td><b>Example arm B</b></td><td><span class="status watch">${sigIcon('watch')}Idle</span></td><td class="n">41</td><td class="n">602</td><td><span class="prov observed">Observed</span></td></tr>
<tr><td><b>Example humanoid</b></td><td><span class="status act">${sigIcon('act')}Fault</span></td><td class="n">12</td><td class="n">88</td><td><span class="prov simulated">Simulated</span></td></tr></tbody>
<tfoot><tr><th scope="row" colspan="2">Total</th><td class="n">45</td><td class="n">1,874</td><td></td></tr></tfoot></table></div></section>

<section aria-labelledby="dsChart"><div class="v-sec"><h2 id="dsChart">Charts</h2><p>The title asks the question the chart answers. Ultramarine first, gold second; status colours only for status.</p></div>
${lineChart({ points: pts, series: [{ key: 'a', label: 'This week', cls: 'c-a' }, { key: 'b', label: 'Week before', cls: 'c-b' }], fmt: v => `${Math.round(v * 100)}%`, yMin: .6, yMax: 1, aria: 'Example availability by day, this week and the week before', caption: 'Example values.' })}
<p class="row">${spark([3, 5, 4, 6, 7, 6, 8])} <span class="small muted">Sparkline: the trend of one figure, last value as a dot.</span></p>
<div class="dsbar"><span>Output against target, example</span><div class="v-bar"><i style="width:72%"></i><s style="left:80%"></s></div></div></section>

<section aria-labelledby="dsBtn"><div class="v-sec"><h2 id="dsBtn">Controls</h2><p>One primary action a view. 40 px tall, 44 on touch. Focus is a 2 px blue outline.</p></div>
<div class="row"><button type="button">Save changes</button><button type="button" class="secondary">Export CSV</button><button type="button" class="quiet">Clear filters</button><button type="button" class="danger">Delete rule</button><button type="button" disabled>Disabled</button>
<button type="button" class="iconbtn" aria-label="Export CSV" data-tip="Export CSV"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></button></div>
<nav class="subnav" aria-label="Example tabs"><a href="#/system" aria-current="page">Health</a><a href="#/system">Performance</a><a href="#/system">Maintenance</a></nav>
<div class="row ktabs"><button type="button" class="ktab" aria-pressed="true">All <b>14</b></button><button type="button" class="ktab" aria-pressed="false">Arms <b>3</b></button><button type="button" class="ktab" aria-pressed="false">Machines <b>4</b></button></div>
<div class="scenform"><label>Search <input type="search" placeholder="Robot, serial or page"></label><label>Shift <select><option>Day</option><option>Night</option></select></label>
<label class="chk"><input type="checkbox" checked> Email me</label></div></section>

<section aria-labelledby="dsStatus"><div class="v-sec"><h2 id="dsStatus">Status and messages</h2><p>Status always comes with a shape and a word.</p></div>
<p class="row"><span class="status ok">${sigIcon('ok')}OK</span> &nbsp; <span class="status watch">${sigIcon('watch')}Watch</span> &nbsp; <span class="status act">${sigIcon('act')}Act now</span> &nbsp; <span class="status info">${sigIcon('info')}Charging</span> &nbsp; <span class="status off">${sigIcon('none')}Offline</span></p>
<div class="banner info">${sigIcon('info')}<p><b>Simulated data.</b> Shown inside the panel it concerns.</p></div>
<p class="empty"><b>No safety stops in the last 7 days.</b> Nothing to do here.</p></section>
</div>`, 'settings');
  document.getElementById('dsLook')?.addEventListener('click', () => {
    try { if (on) localStorage.setItem('halberd-look', 'classic'); else localStorage.removeItem('halberd-look'); } catch (x) {}
    location.reload();
  });
  const todo = document.getElementById('dsTodo'), aside = document.getElementById('dsSide');
  todo?.addEventListener('click', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    todo.querySelectorAll('li').forEach(x => x.removeAttribute('aria-selected')); li.setAttribute('aria-selected', 'true');
    aside.innerHTML = side(TODO.find(t => t.id === li.dataset.id)); aside.removeAttribute('data-enter'); void aside.offsetWidth; aside.setAttribute('data-enter', '');
  });
}
