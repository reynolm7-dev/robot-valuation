// The design system, live, at #/system: the Halberd kit (brand-check/halberd/brand.md) as the app uses it. Every colour,
// part and picture here is drawn with the app's own styles and helpers, so the page can't drift from the pages it
// describes. The values are examples and say so; none come from a factory.
import { kpi, kpis } from './kpi.js';
import { lineChart, spark } from './charts.js';
import { MARKS, doing, mark } from './marks.js';
import { pictureSvg } from './floor-view.js';

const GROUND = [['Parchment', '--ground', 'Every page'], ['Vellum', '--surface', 'What floats, and quiet notes'], ['Sunken', '--surface-sunken', 'Wells and empty bars'],
  ['Hairline', '--hairline', 'Between rows and groups'], ['Rule', '--rule-strong', 'Under headings and table heads'], ['Iron-gall ink', '--ink', 'Text'], ['Muted ink', '--ink-muted', 'Captions, labels, units']];
const ROLES = [['Lapis', '--accent', 'What you can act on: links, buttons, focus, the current page'], ['Terre verte', '--st-ok', 'OK, and good news'],
  ['Ochre', '--st-watch', 'Watch'], ['Vermilion', '--st-act', 'Act now and faults, nothing else'], ['Slate', '--st-info', 'For information'], ['Stone', '--st-off', 'Off, or still learning']];
const DOING = [['Working', '--do-work'], ['Idle', '--do-idle'], ['Charging', '--do-charge'], ['Blocked', '--do-blocked'], ['Waiting for parts', '--do-starved'], ['In maintenance', '--do-maint'], ['Fault', '--do-fault']];
const FLOOR = [['arm-tend', 'Robot arms are ochre'], ['amr', 'Mobile robots are olive'], ['humanoid', 'Humanoids are blue'], ['lathe', 'Machines are cream, on terracotta'], ['rack', 'Stores are bare timber and steel']];
const TYPE = [['Page title', 'Cormorant Garamond 600, 41 px', '<span style="font:600 var(--fs-display)/1.1 var(--font-display)">Overview</span>'],
  ['Section title', 'Cormorant Garamond 600, 26 px', '<span style="font:600 var(--fs-h2)/1.15 var(--font-display)">Needs you</span>'],
  ['Figure', 'Cormorant Garamond 600, 28 px, lining figures', '<span style="font:600 var(--fs-metric-s)/1 var(--font-display);font-variant-numeric:lining-nums tabular-nums">15,494</span>'],
  ['Lead', 'Source Sans 3 400, 17 px', '<span style="font-size:var(--fs-lead)">What each robot did this week, and what it needs next.</span>'],
  ['Body', 'Source Sans 3 400, 15 px', '<span style="font-size:var(--fs-body)">Left knee reached 75 °C, against 56 °C in its first days.</span>'],
  ['Table', 'Source Sans 3 400, 14 px, figures in columns', '<span style="font-size:var(--fs-table);font-variant-numeric:lining-nums tabular-nums">1,184 parts</span>'],
  ['Caption', 'Source Sans 3 400, 13 px', '<span class="small muted">Counted to the end of the data.</span>'],
  ['Smallest', 'Source Sans 3, 12 px: nothing is set smaller', '<span class="prov simulated">Simulated</span>'],
  ['Code', 'The system’s own monospace', '<code>palletiser_B.urp</code>']];
const SPACE = [1, 2, 3, 4, 6, 8, 12];
const HALBERD = '<svg class="v-mark" viewBox="19 2 33 68" aria-hidden="true"><g class="b"><path d="M32 3L35 13H29Z"/><path d="M30.8 12H33.2V69H30.8Z"/><path d="M33.2 15L40.5 12.8C47.5 15.5 51.5 20.5 51.5 26C51.5 31.5 47.5 36.5 40.5 39.2L33.2 37Z"/><path d="M30.8 19L19.5 15.2L23.5 22.5L30.8 26Z"/></g><path class="g" d="M29.4 40H34.6V42.6H29.4ZM29.4 66H34.6V69H29.4Z"/></svg>';

// Choosing a to-do shows its context, the records it touches and the one action.
const TODO = [
  { id: 'a', level: 'act', title: 'Example arm A: protective stops', why: '4 stops in 2 hours, each after the same move', prov: 'observed',
    rec: [['Robot', 'Example arm A'], ['Area', 'Assembly 1'], ['Last stop', 'Today, 10:42'], ['Output lost', '96 parts, example']],
    links: [['Program', 'pick_place_B.urp'], ['Line', 'Assembly 1, upstream of the packer'], ['Open task', 'Check the gripper path']], act: 'Make it a task' },
  { id: 'b', level: 'watch', title: 'Example mobile robot: battery wearing', why: 'Charge held drops 3% a week', prov: 'predicted',
    rec: [['Robot', 'Example mobile robot'], ['Area', 'Stores'], ['Charge held', '81%, falling'], ['Below 70%', 'In about 4 weeks, example']],
    links: [['Charging', 'Bay 2'], ['Routes', 'Stores to Assembly 1 and 2'], ['Similar', 'One other robot of this kind']], act: 'Plan a battery swap' },
  { id: 'c', level: 'info', title: 'Move one job to the night shift', why: 'The night shift runs at 41%; the day shift at 92%', prov: 'suggestion',
    rec: [['From', 'Day shift'], ['To', 'Night shift'], ['Gain', 'About 2 hours a day, example'], ['Needs', 'Your approval']],
    links: [['Schedule', 'Next week'], ['Robots', 'Example arms A and B'], ['Based on', '6 weeks of shift data']], act: 'Review the change' }];
const PROV = { observed: 'Observed', simulated: 'Simulated', predicted: 'Predicted', suggestion: __WORKSPACES__ ? 'Recommended' : 'Suggestion' };

const swatch = ([n, t, u = '']) => `<li><i style="background:var(${t})"></i><span><b>${n}</b> <code>${t}</code>${u && `<br>${u}`}</span></li>`;
const swatches = list => `<ul class="swatches">${list.map(swatch).join('')}</ul>`;
const part = (id, title, text, body) => `<section aria-labelledby="ds${id}"><div class="v-sec"><h2 id="ds${id}">${title}</h2><p>${text}</p></div>
${body}</section>`;
const side = t => `<header><div><span class="prov ${t.prov}">${PROV[t.prov]}</span><h3>${t.title}</h3></div></header>
<dl class="v-record">${t.rec.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
<h4>Connected</h4><ul class="v-links">${t.links.map(([k, v]) => `<li><a href="#/system"><b>${k}</b><span>${v}</span></a></li>`).join('')}</ul>
<div class="v-acts"><button type="button" class="small">${t.act}</button><button type="button" class="small quiet">Dismiss</button></div>
<p class="small muted">Example values. Nothing changes until a person approves it.</p>`;

export function systemPage({ page, pageHead }) {
  const pts = [['Mon', .82, .74], ['Tue', .85, .76], ['Wed', .79, .71], ['Thu', .88, .8], ['Fri', .86, .78], ['Sat', .84, .77], ['Sun', .87, .79]].map(([day, a, b]) => ({ day, label: day, a, b }));
  page(`<div class="ds">
${pageHead({ title: 'Design system', sub: 'The colours, type and parts Halberd is built from, drawn with the app’s own styles. Every value on this page is an example, not from any factory.' })}

${part('Rules', 'Rules', 'The factory is the interface: a measured floor in perspective, solid figures on it, and one mark where a person is needed. The rest of the page stays quiet.', `<dl class="v-record dsrules">
<dt>The ground is parchment</dt><dd>Dark is the same palette after dark, never a different brand.</dd>
<dt>Red means a fault</dt><dd>Vermilion is for faults and Act now. Never a button, a logo or decoration.</dd>
<dt>Lapis is for what you can act on</dt><dd>Links, buttons, focus and the current page. Under a tenth of any screen, and never a ground.</dd>
<dt>Lines before boxes</dt><dd>Hairlines and space separate things. Only what floats gets a surface, and a note gets one quiet box.</dd>
<dt>Things line up</dt><dd>Rows start where their heading starts. Figures sit on the right with their heading over them.</dd>
<dt>A shape and a word</dt><dd>Status is never colour alone: a square for OK, a triangle for Watch, an octagon for Act now.</dd>
<dt>Dashed means not real, or not yet</dt><dd>Simulated, planned and estimated things carry a dashed mark and say so.</dd>
<dt>Lead with what went well</dt><dd>Output and wins first, then what needs someone and what it pays.</dd>
<dt>People approve</dt><dd>George suggests; a person decides, and nothing is sent to a machine.</dd>
</dl>`)}

${part('Colour', 'Colour', 'Named after the painters’ pigments. Text is at least 4.5 to 1 against its ground, and ink on parchment is 12.7 to 1.', `<h3>Grounds, lines and ink</h3>${swatches(GROUND)}
<h3>Jobs</h3>${swatches(ROLES)}
<h3>What a robot was doing, in timelines and bars, always with a key</h3>${swatches(DOING)}
<h3>After dark</h3><div class="dsnight" data-theme="vault">${swatches([...GROUND.slice(0, 2), GROUND[5], ...ROLES.slice(0, 4)])}</div>`)}

${part('Type', 'Type', 'Cormorant Garamond for titles and large figures; Source Sans 3 for everything read and compared. Sentence case everywhere.', TYPE.map(([n, t, x]) => `<div class="typerow"><p>${n}<small>${t}</small></p><div>${x}</div></div>`).join(''))}

${part('Mark', 'The mark', 'The halberd in lapis with an ochre collar, and the name in ink. The crest is for reports and the seal.', `<div class="dsmarks"><span class="dsm1">${HALBERD}</span><span class="dsm2">${HALBERD}<b>Halberd</b></span><span class="dsm3">${HALBERD}</span></div>`)}

${part('Floor', 'The floor', 'Made from code: modelled in 3D, lit and rendered by the scripts in tools/floor-art. A robot is told apart by its shape and its body colour. These are all to one scale.', `<ul class="dsfloor">${FLOOR.map(([pic, w]) => `<li>${pictureSvg(pic, 0, 0.45)}<span>${w}</span></li>`).join('')}</ul>
<h3>Marks on it</h3><dl class="v-record dsfloormarks">${[['crit', 'Act now', 'A fault, or a reading past its limit.'], ['warn', 'Watch', 'Drifting, or due soon.'], ['attn', 'Worth a look', 'A service coming up, spare time or an opportunity.']].map(([k, w, d]) => `<dt><svg class="dsmk" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${MARKS[k](12, k === 'warn' ? 13.5 : 12)}</svg> ${w}</dt><dd>${d}</dd>`).join('')}</dl>
<p class="small muted">Only what needs a person carries a mark, and its name is read out with the robot’s. Racks, benches and loads are models from <a href="https://huggingface.co/datasets/nvidia/simready-assets">NVIDIA SimReady Assets</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), repainted; Halberd modelled the rest.</p>`)}

${part('Status', 'Status', 'One set of marks on every page. Health has a shape; what a robot is doing has a dot. The word is always there.', `<p class="row"><span class="status ok">${mark('ok')}OK</span><span class="status watch">${mark('watch')}Watch</span><span class="status act">${mark('act')}Act now</span><span class="status info">${mark('info')}Info</span><span class="status off">${mark('learning')}Learning</span></p>
<p class="row">${['Working', 'Idle', 'Charging', 'Fault', 'Offline'].map(doing).join('')}</p>`)}

${part('Prov', 'Where a figure comes from', 'Said beside the figure, each kind with its own mark.', `<dl class="v-record"><dt><span class="prov observed">Observed</span></dt><dd>Read from a robot, machine or system the site connected.</dd>
<dt><span class="prov simulated">Simulated</span></dt><dd>Made by the demo or a what-if. Never mixed with observed data.</dd>
<dt><span class="prov predicted">Predicted</span></dt><dd>Worked out from the trend. Shows its basis and how sure it is.</dd>
<dt><span class="prov suggestion">${PROV.suggestion}</span></dt><dd>Something Halberd’s rules propose. Gives its reasons and waits for a person.</dd></dl>`)}

${part('Fig', 'Figures', 'One row at the top of a page, four or five of them: the number, what it is, then how it stands. Hairlines between, no boxes.', kpis([
    kpi({ id: 'dsK1', k: 'Parts made', v: '30,046', sub: '4% more than the week before', how: 'Example value.' }), kpi({ id: 'dsK2', k: 'Uptime, 7 days', v: '91%', sub: 'Same as the week before', sig: 'ok', how: 'Example value.' }),
    kpi({ id: 'dsK3', k: 'Against target', v: '78%', sub: 'Target 85%', sig: 'watch', how: 'Example value.' }), kpi({ id: 'dsK4', k: 'To act on now', v: '1', flag: 'act', sub: 'Example arm A', how: 'Example value.' })]))}

${part('Table', 'Table', 'A rule under the head and hairlines between rows. The first column starts where the heading above it starts.', `<div class="tablewrap"><table class="stack-sm"><thead><tr><th>Robot</th><th>Doing</th><th>Health</th><th class="n">Utilisation, %</th><th class="n">Parts</th><th>Source</th></tr></thead>
<tbody><tr><td><b>Example arm A</b></td><td>${doing('Working')}</td><td><span class="lvl ok">${mark('ok')} OK</span></td><td class="n">82</td><td class="n">1,184</td><td><span class="prov observed">Observed</span></td></tr>
<tr><td><b>Example arm B</b></td><td>${doing('Idle')}</td><td><span class="lvl watch">${mark('watch')} Watch</span></td><td class="n">41</td><td class="n">602</td><td><span class="prov observed">Observed</span></td></tr>
<tr><td><b>Example humanoid</b></td><td>${doing('Fault')}</td><td><span class="lvl act">${mark('act')} Act now</span></td><td class="n">12</td><td class="n">88</td><td><span class="prov simulated">Simulated</span></td></tr></tbody>
<tfoot><tr><th scope="row" colspan="3">All three</th><td class="n">45</td><td class="n">1,874</td><td></td></tr></tfoot></table></div>`)}

${part('Link', 'What needs someone, and what it touches', 'Choose one: its context, the records it touches and the one action open beside it.', `<div class="dslink"><ul class="v-todo" id="dsTodo">${TODO.map((t, i) => `<li data-id="${t.id}"${i ? '' : ' aria-current="true"'}>${mark(t.level)}<div><b>${t.title}</b><span>${t.why}</span></div><button type="button" class="small secondary" data-pick="${t.id}" aria-controls="dsSide">Open</button></li>`).join('')}</ul>
<div class="v-side" id="dsSide" role="region" aria-label="What it touches" aria-live="polite">${side(TODO[0])}</div></div>`)}

${part('Chart', 'Charts', 'Drawn on the page itself with fine lines, never in a card. Lapis is the reading, the paler line the period before; status colours only for status.', `${lineChart({ points: pts, series: [{ key: 'a', label: 'This week', cls: 'c-a' }, { key: 'b', label: 'Week before', cls: 'c-b' }], fmt: v => `${Math.round(v * 100)}%`, yMin: .6, yMax: 1, aria: 'Example availability by day, this week and the week before', caption: 'Example values.' })}
<p class="row">${spark([3, 5, 4, 6, 7, 6, 8])} <span class="small muted">The trend of one figure, with its last value as a dot.</span></p>
<div class="dsbar"><span>Output against target, example</span><div class="v-bar"><i style="width:72%"></i><s style="left:80%"></s></div></div>`)}

${part('Btn', 'Controls', 'One main action a page. 40 px tall and 44 under a finger; 32 for the small ones. Focus is a 2 px lapis outline.', `<div class="row"><button type="button">Save changes</button><button type="button" class="secondary">Download as CSV</button><button type="button" class="quiet">Clear filters</button><button type="button" class="danger">Delete rule</button><button type="button" disabled>Not ready</button>
<button type="button" class="iconbtn" aria-label="Download as CSV" data-tip="Download as CSV"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></button></div>
<h3>Pages of one thing</h3><nav class="subnav" aria-label="Example tabs"><a href="#/system" aria-current="page">Health</a><a href="#/system">Performance</a><a href="#/system">Maintenance</a></nav>
<h3>Ways to see the same thing</h3><div class="seg" role="group" aria-label="Kind"><button type="button" aria-pressed="true">All <span class="n">14</span></button><button type="button" aria-pressed="false">Robot arms <span class="n">3</span></button><button type="button" aria-pressed="false">Machines <span class="n">4</span></button></div>
<h3>Fields</h3><div class="scenform"><label>Search <input type="search" placeholder="Robot, serial or page"></label><label>Shift <select><option>Day</option><option>Night</option></select></label>
<label class="chk"><input type="checkbox" checked> Email me</label></div>`)}

${part('Notes', 'Notes', 'One quiet box, with a mark when it has a level.', `<div class="banner">${mark('info')}<p><b>Simulated data.</b> Shown inside the part of the page it concerns.</p></div>
<p class="empty"><b>No safety stops in the last 7 days.</b> Nothing to do here.</p>`)}

${part('Space', 'Space, shape and movement', 'A 4 px base. Corners are 4 px on controls and 8 px on what floats. Lines are 1 px.', `${SPACE.map(n => `<div class="spacer"><i style="width:var(--space-${n})"></i><code>--space-${n}</code></div>`).join('')}
<p class="small muted">Movement answers something a person did or shows what changed: 140 ms for controls, 220 ms for panels, none when the device asks for less.</p>`)}
</div>`, 'settings');
  const todo = document.getElementById('dsTodo'), aside = document.getElementById('dsSide');
  todo?.addEventListener('click', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    todo.querySelectorAll('li').forEach(x => x.removeAttribute('aria-current')); li.setAttribute('aria-current', 'true');
    aside.innerHTML = side(TODO.find(t => t.id === li.dataset.id)); aside.removeAttribute('data-enter'); void aside.offsetWidth; aside.setAttribute('data-enter', '');
  });
}
