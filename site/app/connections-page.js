// Connections (#/connections): Halberd Connect's front door. What the site reads from and sends to, each connection's
// state, what Halberd may do, data quality for each asset, and the equipment list import. The working-out is in
// engine/connections.js (monitor/connections.mjs); this file only draws it. docs/platform/15-agent-first-redesign.md 4.6, 4.7.
import { freshHours, freshAt, freshHtml } from './fresh.js';
import { siteFresh } from './engine/freshness.js';
import { connections, filterConnections, parseEquipmentCsv, equipmentSummary, QUALITY, CHECKS } from './engine/connections.js';
import { mark } from './marks.js';
import { esc, when } from './api.js';

// State: shape, colour class and what it means (shown as a tooltip on the word).
const STATE = {
  Live: { sig: 'ok', cls: 'ok', tip: 'Data arriving now. The last reading time is shown.' },
  Simulated: { sig: 'info', cls: 'info', tip: 'Demo data made in the browser. Not from a real machine.' },
  Delayed: { sig: 'watch', cls: 'watch', tip: 'Readings are late, counting only the hours the site plans to run.' },
  'Site closed': { sig: 'none', cls: 'off', tip: 'Nothing is expected outside the hours the site plans to run.' },
  'Not known': { sig: 'none', cls: 'off', tip: 'No reading can be placed in time.' },
  Disconnected: { sig: 'act', cls: 'act', tip: 'Was live, then stopped. Check the factory PC and the network.' },
  'Needs setup': { word: 'Not set up', sig: 'none', cls: 'off', tip: 'A connector Halberd has, not set up for this site yet.' },
  Planned: { sig: 'none', cls: 'off plan', tip: 'A connector Halberd does not have yet. Shown so the list is complete, never as available.' },
};
const SUPPORT = {
  supported: { sig: 'ok', cls: 'ok' },
  planned: { sig: 'none', cls: 'off plan' },
  none: { sig: 'none', cls: 'off' },
};
const FILTERS = [['all', 'All'], ['live', 'Live'], ['attention', 'Needs attention'], ['setup', 'Not set up'], ['planned', 'Planned']];
const view = { filter: 'all', preview: null, text: '' };

const stateHtml = s => { const x = STATE[s]; return `<span class="status ${x.cls}" tabindex="0" data-tip="${esc(x.tip)}">${mark(x.sig)}${esc(x.word || s)}</span>`; };
const supportHtml = sp => { const x = SUPPORT[sp.level]; return `<span class="status ${x.cls}">${mark(x.sig)}${esc(sp.label)}</span><span class="small muted cxnote">${esc(sp.note)}</span>`; };
const list = (names, n = 6) => names.length <= n ? names.join(', ') : `${names.slice(0, n).join(', ')} and ${names.length - n} more`;

// The equipment list, kept in this browser for each site.
const eqKey = data => `halberd.equipment.${data.id || 'site'}`;
function loadEquipment(data) {
  try { const v = JSON.parse(localStorage.getItem(eqKey(data))); return v && Array.isArray(v.rows) ? v : null; } catch { return null; }
}
function keepEquipment(data, rows) {
  try { localStorage.setItem(eqKey(data), JSON.stringify({ at: Date.now(), rows })); return true; } catch { return false; }
}
function dropEquipment(data) { try { localStorage.removeItem(eqKey(data)); } catch { /* private window */ } }

const SAMPLE = `name,kind,maker,model,line,area,protocol
Case packer A,Robot arm,Universal Robots,UR10e,Line A,Packing,RTDE
Palletiser A,Robot arm,Universal Robots,UR20,Line A,End of line,RTDE
Carton erector,Packaging machine,Example Pack,CE-200,Line A,Packing,OPC UA
Outfeed conveyor,Conveyor,Example Conveyors,RC-10,Line A,Dispatch,MQTT
Shrink wrapper,Packaging machine,Example Wrap,SW-5,Line B,End of line,Profinet
Stores runner,Mobile robot,Example Mobile,MR-1,,Stores,`;

function lastData(c) {
  if (c.state === 'Planned') return 'Not available yet';
  if (c.state === 'Needs setup') return 'None';
  if (c.kind.startsWith('webhook')) return 'Set up, sends when an alert or report goes out';
  if (c.state === 'Simulated') return c.last ? `Generated up to ${esc(when(c.last * 1000))}` : 'Sample files';
  if (__WORKSPACES__ && c.fresh) return freshHtml(c.fresh);
  return c.last ? esc(when(c.last * 1000)) : 'None';
}
function qualityCell(c) {
  if (!c.quality.length) return '<span class="muted">Nothing to check</span>';
  const bad = c.quality.filter(x => x.issues.length).length;
  return bad ? `<span class="status watch">${mark('watch')}${bad} of ${c.quality.length} ${c.quality.length === 1 ? 'asset' : 'assets'} with problems</span>`
    : `<span class="status ok">${mark('ok')}${c.quality.length === 1 ? 'No problems' : `All ${c.quality.length} clean`}</span>`;
}
function rowHtml(c) {
  const assets = c.assets.length ? `<span class="small">${c.assetsFrom === 'equipment list' ? 'From your equipment list: ' : ''}${esc(list(c.assets))}</span>` : '';
  return `<tr><td data-label="Connection"><b>${esc(c.name)}</b><span class="small muted cxnote">${esc(c.gives)}</span>${assets ? `<span class="cxnote">${assets}</span>` : ''}${c.note ? `<span class="small muted cxnote">${esc(c.note)}</span>` : ''}</td>
<td data-label="State">${stateHtml(c.state)}</td><td data-label="Last data">${lastData(c)}</td>
<td data-label="Halberd may">${esc(c.state === 'Planned' ? `${c.may.join(', ')}, when built` : c.may.join(', '))}</td><td data-label="Data quality">${qualityCell(c)}</td></tr>`;
}

function previewHtml(p) {
  if (!p) return '';
  if (p.errors.length) return `<div class="banner act" role="alert">${mark('act')}<div><p><b>This list can't be imported.</b></p><ul class="cxerr">${p.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div></div>`;
  const s = equipmentSummary(p.rows);
  return `<p class="cxsum" role="status">${s.total} ${s.total === 1 ? 'row' : 'rows'}: ${s.ok} ready${s.errors ? `, ${s.errors} to fix` : ''}. Of those ready, ${s.supported} supported, ${s.planned} planned, ${s.none} not yet supported.</p>
<div class="tablewrap"><table class="ftable stack-sm cxtable"><thead><tr><th scope="col">Row</th><th scope="col">Name</th><th scope="col">Kind</th><th scope="col">Maker and model</th><th scope="col">Line and area</th><th scope="col">Protocol</th><th scope="col">Halberd connection</th></tr></thead>
<tbody>${p.rows.map(r => `<tr${r.errors.length ? ' class="cxbad"' : ''}><td data-label="Row" class="n">${r.line}</td><td data-label="Name">${r.name ? esc(r.name) : '<span class="muted">None</span>'}</td><td data-label="Kind">${esc(r.kind)}</td>
<td data-label="Maker and model">${esc([r.maker, r.model].filter(Boolean).join(' '))}</td><td data-label="Line and area">${esc([r.lineName, r.area].filter(Boolean).join(', '))}</td><td data-label="Protocol">${esc(r.protocol)}</td>
<td data-label="Halberd connection">${r.errors.length ? `<span class="status act">${mark('act')}Fix this row</span><span class="small cxnote">${esc(r.errors.join('. '))}.</span>` : supportHtml(r.support)}</td></tr>`).join('')}</tbody></table></div>
<div class="row cxacts"><button type="button" id="eqKeep"${s.ok ? '' : ' disabled'}>Keep ${s.ok} ${s.ok === 1 ? 'machine' : 'machines'}</button><button type="button" class="secondary" id="eqCancel">Discard preview</button>${s.errors ? `<span class="small muted">Rows to fix are left out. Fix them in the spreadsheet and import again.</span>` : ''}</div>`;
}

function savedHtml(saved) {
  if (!saved?.rows.length) return '';
  const s = equipmentSummary(saved.rows);
  return `<p class="fsec">Your equipment list</p><p class="small muted">${s.ok} ${s.ok === 1 ? 'machine' : 'machines'}, kept ${esc(when(saved.at))}: ${s.supported} supported, ${s.planned} planned, ${s.none} not yet supported.</p>
<div class="tablewrap"><table class="ftable stack-sm cxtable"><thead><tr><th scope="col">Name</th><th scope="col">Kind</th><th scope="col">Maker and model</th><th scope="col">Line and area</th><th scope="col">Protocol</th><th scope="col">Halberd connection</th></tr></thead>
<tbody>${saved.rows.map(r => `<tr><td data-label="Name">${esc(r.name)}</td><td data-label="Kind">${esc(r.kind)}</td><td data-label="Maker and model">${esc([r.maker, r.model].filter(Boolean).join(' '))}</td>
<td data-label="Line and area">${esc([r.lineName, r.area].filter(Boolean).join(', '))}</td><td data-label="Protocol">${esc(r.protocol)}</td><td data-label="Halberd connection">${supportHtml(r.support)}</td></tr>`).join('')}</tbody></table></div>
<p class="row cxacts"><button type="button" class="secondary danger" id="eqDrop">Remove the list</button></p>`;
}

export function connectionsPage(H, keep = null) {
  const { state, page, pageHead } = H, data = state.data, demo = !!data.demo;
  const saved = loadEquipment(data);
  const r = connections({ data, now: Date.now() / 1000, equipment: saved?.rows || [], ...(__WORKSPACES__ && { fresh: { hours: freshHours, at: freshAt, site: siteFresh } }) });
  const shown = filterConnections(r.list, view.filter);
  const count = f => filterConnections(r.list, f).length;
  const fleet = (data.fleet?.robots || []).length > 0;
  const issues = r.problems.flatMap(a => a.issues.map(i => ({ a, i })));
  const connOf = a => r.list.find(c => c.quality.includes(a))?.name || '';
  const hooks = data.settings.hooks || {};

  const W = H.words || (n => String(n)), live = count('live'), plan = count('planned'), nI = count('attention'), nS = count('setup'), pl = (n, a, b) => n === 1 ? a : b;
  const need = nI ? `${W(nI, demo)} ${pl(nI, 'needs', 'need')} attention` : `${demo ? 'Nothing' : 'nothing'} needs attention`;
  const rest = [nS && `${W(nS, true)}${live ? ' more' : ''} can be set up`, plan && `${W(plan, !nS)} ${pl(plan, 'is', 'are')} planned`].filter(Boolean).join(', and ');
  const cLead = `${demo ? `Everything here is simulated in your browser. ${need}` : `${W(live, true)} ${pl(live, 'connection is', 'connections are')} live${live || nI ? ` and ${need}` : ''}`}.${rest ? ` ${rest}.` : ''}`;
  page(`${pageHead({ title: 'Connections', lead: cLead, sub: 'What Halberd reads from, what it may do, and whether it is real.',
    status: demo ? '<span class="prov simulated">Simulated</span>' : '', actions: '<a class="btn" href="#/connect">Add connection</a>' })}
${demo ? `<div class="banner info">${mark('info')}<p>This is a demo. Robot and machine data is simulated in your browser, so no connection here is Live.${fleet ? ' Humanoids and mobile robots are shown for illustration: Halberd reads Universal Robots arms only today.' : ''}</p></div>` : ''}
<div class="cards c1"><div><h2>Connections</h2>
<div class="seg cxfilter" role="group" aria-label="Show connections">${FILTERS.map(([k, l]) => `<button type="button" data-cxf="${k}" aria-pressed="${view.filter === k}">${l}<span class="tcount">${count(k)}</span></button>`).join('')}</div>
${shown.length ? `<div class="tablewrap"><table class="ftable stack-sm cxtable"><thead><tr><th scope="col">Connection</th><th scope="col">State</th><th scope="col">Last data</th><th scope="col">Halberd may</th><th scope="col">Data quality</th></tr></thead>
<tbody>${shown.map(rowHtml).join('')}</tbody></table></div>`
    : `<div class="empty"><b>${view.filter === 'live' ? 'No live connections.' : view.filter === 'planned' ? 'Nothing planned.' : view.filter === 'setup' ? 'Every connector Halberd has is set up.' : 'Nothing needs attention.'}</b> ${view.filter === 'live' && demo ? 'This is a demo: its data is simulated, never live.' : view.filter === 'live' ? 'Connect a robot to see data arrive here.' : ''} <button type="button" class="linkbtn" data-cxf="all">Show all connections</button></div>`}
</div></div>
<div class="cards c2"><div><h2>Data quality</h2>
<p class="small muted">Checked for every asset: <b>${CHECKS.missing}</b>, ${__WORKSPACES__ ? 'disconnected for more than a day, or no reading yet' : `no readings in the last ${QUALITY.windowHours} hours`}; <b>${CHECKS.stale}</b>, ${__WORKSPACES__ ? 'more than two planned hours late' : `the last reading is older than ${QUALITY.staleHours} hours`}; <b>${CHECKS.range}</b>, values no machine can give in the last ${QUALITY.rangeDays} days; <b>${CHECKS.duplicate}</b>, two assets with one id or name, or two readings for one hour.${demo ? ' On a demo, freshness is judged against the end of the simulated data, and cells that are off between shifts are not counted as stale.' : ''}</p>
${issues.length ? `<div class="tablewrap"><table class="ftable stack-sm cxtable"><thead><tr><th scope="col">Asset</th><th scope="col">Connection</th><th scope="col">Check</th><th scope="col">What Halberd sees</th></tr></thead>
<tbody>${issues.map(({ a, i }) => `<tr><td data-label="Asset"><b>${esc(a.name)}</b></td><td data-label="Connection">${esc(connOf(a))}</td><td data-label="Check"><span class="status ${i.check === 'missing' ? 'act' : 'watch'}">${mark(i.check === 'missing' ? 'act' : 'watch')}${esc(CHECKS[i.check])}</span></td><td data-label="What Halberd sees">${esc(i.text)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty"><b>No data problems${r.quality.length ? ` across ${r.quality.length} ${r.quality.length === 1 ? 'asset' : 'assets'}` : ''}.</b> ${r.quality.length ? `Every asset sent readings in the last ${QUALITY.windowHours} hours, none is stale, and no values are out of range or repeated.${demo ? ' The data checked is simulated.' : ''}` : 'No asset has sent data yet, so there is nothing to check. <a href="#/connect">Connect a robot</a>.'}</div>`}
</div>
<div><h2>Permissions</h2>
<ul class="cxperm">
<li>${mark('ok')}<span><b>Read data</b><span class="small muted">Robot states, cycle times, stops, faults and joint data</span></span><span class="cxtag">On</span></li>
<li>${mark('ok')}<span><b>Record</b><span class="small muted">Notes, tasks and findings inside Halberd</span></span><span class="cxtag">On</span></li>
<li>${mark(!demo && (hooks.chat || hooks.workorder) ? 'ok' : 'none')}<span><b>Tell people</b><span class="small muted">Alerts, work orders and reports to channels you set up${demo ? '. Not in the demo' : hooks.chat || hooks.workorder ? '' : '. No channel set up yet'}</span></span><span class="cxtag">${!demo && (hooks.chat || hooks.workorder) ? 'On' : 'No channel'}</span></li>
<li>${mark('none')}<span><b>Control equipment</b><span class="small muted">Not available. Needs a separate, explicitly authorised and safety-validated control system.</span></span><span class="cxtag">Not available</span></li>
</ul>
<p class="small muted">Halberd's connectors only read. Every action that leaves Halberd is in the <a href="#/timeline">activity log</a>.</p>
</div></div>
<div class="cards c1"><div><h2>Equipment list</h2>
<p class="small muted">Bring in your factory's machines from a spreadsheet saved as CSV, with a header row: name, kind, maker, model, line, area, protocol. Halberd checks each row and says whether it has a connector for that machine. ${demo ? '<b>Demo: the list is kept in this browser only.</b>' : '<b>The list is kept in this browser only</b>, on this device, until it can be saved with your site.'}</p>
<div class="cxin">
<label class="cxfile">Choose a CSV file <input type="file" id="eqFile" accept=".csv,text/csv,text/plain"></label>
<label class="cxpaste">Or paste the rows<textarea id="eqText" rows="5" spellcheck="false" placeholder="name,kind,maker,model,line,area,protocol">${esc(view.text)}</textarea></label>
<div class="row cxacts"><button type="button" class="secondary" id="eqCheck">Check the list</button><button type="button" class="quiet" id="eqSample">Fill in a sample list</button></div>
</div>
<div id="eqOut" aria-live="polite">${previewHtml(view.preview)}</div>
${savedHtml(saved)}
</div></div>
<div class="cards c1"><div><h2>Set up</h2>
<ul class="cxlinks"><li><a href="#/connect">Connect a robot</a><span class="small muted">The monitor on a factory PC reads a Universal Robots arm and sends one summary an hour.</span></li>
<li><a href="#/readers">Readers</a><span class="small muted">What has arrived from each robot and machine, and the gaps.</span></li>
<li><a href="#/settings/setHooks">Chat and work order webhooks</a><span class="small muted">In Settings: where alerts and approved tasks go.</span></li>
<li><a href="#/apps">Apps</a><span class="small muted">Rules, API keys, the TV board, exports and the other tools.</span></li></ul>
</div></div>
<p class="small muted cxfoot">Universal Robots is a trademark of its owner. Halberd is not affiliated with or endorsed by Universal Robots.</p>`, 'connections', '', keep);

  const redraw = (focusSel, at = '.cxin') => { connectionsPage(H, at); if (focusSel) document.querySelector(focusSel)?.focus(); };
  document.querySelectorAll('[data-cxf]').forEach(b => b.onclick = () => { view.filter = b.dataset.cxf; redraw(`[data-cxf="${view.filter}"]`, '.cxfilter'); });
  const check = text => { view.text = text; view.preview = parseEquipmentCsv(text); redraw('#eqOut .cxsum, #eqOut .banner'); };
  document.getElementById('eqCheck').onclick = () => check(document.getElementById('eqText').value);
  document.getElementById('eqSample').onclick = () => { document.getElementById('eqText').value = SAMPLE; check(SAMPLE); };
  document.getElementById('eqFile').onchange = async e => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 1e6) { view.preview = { rows: [], errors: ['The file is larger than 1 MB. Save only the equipment columns and try again.'] }; return redraw('#eqOut .banner'); }
    check(await f.text());
  };
  const keepBtn = document.getElementById('eqKeep');
  if (keepBtn) keepBtn.onclick = () => {
    const rows = view.preview.rows.filter(x => !x.errors.length);
    if (!keepEquipment(data, rows)) return H.say('This browser would not keep the list. A private window may block it.', true);
    view.preview = null; view.text = ''; H.say(`Kept ${rows.length} ${rows.length === 1 ? 'machine' : 'machines'} in this browser.`); redraw('#eqDrop');
  };
  const cancel = document.getElementById('eqCancel');
  if (cancel) cancel.onclick = () => { view.preview = null; redraw('#eqCheck'); };
  const drop = document.getElementById('eqDrop');
  if (drop) drop.onclick = async () => {
    if (!await H.ask('Remove the equipment list from this browser?', 'Remove list')) return;
    dropEquipment(data); H.say('Removed the equipment list.'); redraw('#eqCheck');
  };
}
