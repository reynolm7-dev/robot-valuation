// The context panel and the demo's simulated controls. Selecting a robot anywhere (Overview, Fleet, the map) opens
// this panel beside the page instead of leaving it: what the robot is doing, how it is, and, in a demo factory, the
// controls. Every control writes to a log kept in this browser (engine/sim.js folds it into state); no command leaves
// the page. On a real site the panel shows the robot and says that Halberd does not command machines.
import { simState, describeAction, controlAdapter, SPEEDS } from './engine/sim.js';
import { allRows, simSummary } from './command.js';

let S = null, H = null, openId = null, lastNote = '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = () => `halberd-sim-${S.key}`;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY()) || '[]'); } catch { return []; } };
const save = a => { try { localStorage.setItem(KEY(), JSON.stringify(a)); } catch { /* private window: the demo still works for this visit */ } };
const ago = t => { const s = Math.max(0, Date.now() / 1000 - t); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(t * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }); };

// helpers: { state, demo, key, rerender, nameOf }
export function initSim(helpers) {
  H = helpers;
  S = { key: helpers.key, actions: [], adapter: controlAdapter(helpers.demo ? 'simulated' : 'live') };
  if (helpers.demo) { S.actions = load(); H.state.sim = simState(S.actions); } else H.state.sim = null;
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-asset]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); openAsset(a.dataset.asset, a);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && openId) closePanel(); });
}
export const simActions = () => S?.actions || [];

function dispatch(action) {
  const a = { ...action, at: Math.round(Date.now() / 1000), by: 'You' };
  const res = S.adapter.send(a);
  if (!res.ok) { lastNote = res.reason; render(); return; }
  const before = simSummary();
  S.actions = [...S.actions, a]; save(S.actions); H.state.sim = simState(S.actions);
  H.rerender();
  const after = simSummary();
  lastNote = consequence(before, after, a);
  render(true);
}
function undo() {
  if (!S.actions.length) return;
  const before = simSummary();
  S.actions = S.actions.slice(0, -1); save(S.actions); H.state.sim = simState(S.actions); H.rerender();
  lastNote = `Undone. ${consequence(before, simSummary(), null)}`.trim(); render(true);
}
export function resetSim() { S.actions = []; save([]); H.state.sim = simState([]); H.rerender(); if (openId) render(); }

// What the action changed elsewhere in the demo, in one or two sentences, from the same figures the pages show.
function consequence(b, a, act) {
  const out = [];
  if (a.working !== b.working) out.push(`${a.working} of ${a.total} robots now working (was ${b.working}).`);
  if (a.factor !== b.factor) out.push(`The line runs at ${Math.round(a.factor * 100)}% of its normal rate.`);
  if (a.late != null && a.late !== b.late) out.push(`${a.late} of ${a.orders} orders would now finish late (was ${b.late}).`);
  if (act?.type === 'maintenance') out.push('The request is on Maintenance and the map.');
  if (act?.type === 'assign') out.push('Fleet and the map show the new task.');
  return out.join(' ') || (act ? 'Nothing else changes on the plan.' : '');
}

function closePanel() {
  const p = document.getElementById('ctxPanel'); if (p) p.remove();
  const from = S.from; openId = null; S.from = null; lastNote = '';
  if (from && document.contains(from)) from.focus();
}
export function openAsset(id, from) { openId = id; S.from = from || document.activeElement; lastNote = ''; render(false, true); }

const TASKS = { humanoid: ['Fit brackets', 'Fasten covers', 'Move totes', 'Kit parts for Assembly 1'], amr: ['Deliver parts to Assembly 1', 'Deliver parts to Assembly 2', 'Move pallets to Dispatch', 'Return empty totes to Stores'], arm: [] };

function render(keepFocus = false, focusIn = false) {
  if (!openId) return;
  const all = allRows(), r = all.rows.find(x => x.id === openId);
  let p = document.getElementById('ctxPanel');
  if (!r) { if (p) p.remove(); openId = null; return; }
  if (!p) { p = document.createElement('aside'); p.id = 'ctxPanel'; p.className = 'ctxp'; p.setAttribute('aria-label', 'Selected robot'); document.body.appendChild(p); }
  const demo = !!H.state.sim, a = H.state.sim?.assets[r.id] || { running: true, available: true, task: null, speed: 1 };
  const reqs = (H.state.sim?.requests || []).filter(q => q.asset === r.id && q.open);
  const hist = S.actions.filter(x => x.asset === r.id).slice().reverse();
  const f = (r.findings || []).filter(x => x.level === 'act' || x.level === 'watch').slice(0, 3);
  const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
  const own = r.taskName || r.task || '', tasks = [...new Set([own, ...(TASKS[r.kind] || [])].filter(Boolean))];
  const lvlWord = { ok: 'At its normal', watch: 'Watch', act: 'Act now', learning: 'Learning' }[r.level] || '';
  p.innerHTML = `<div class="ctxhead"><div><p class="ctxkind">${esc(r.kind === 'amr' ? 'Mobile robot' : r.kind === 'humanoid' ? 'Humanoid' : 'Robot arm')}${r.area ? `, ${esc(r.area)}` : ''}</p><h2 id="ctxTitle">${esc(r.name)}</h2></div>
<button type="button" class="ctxclose" id="ctxClose" aria-label="Close the panel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
<dl class="ctxfacts"><div><dt>Now</dt><dd><span class="ctxst st-${esc((r.status || 'Offline').toLowerCase())}">${esc(r.status || 'Offline')}</span>${r.task ? `<span class="small muted">${esc(r.task)}</span>` : ''}</dd></div>
<div><dt>Health</dt><dd>${esc(lvlWord)}</dd></div><div><dt>Utilisation, 7 days</dt><dd>${pc(r.utilisation)}</dd></div>${r.battery != null ? `<div><dt>Battery</dt><dd>${Math.round(r.battery)}%</dd></div>` : ''}</dl>
${f.length ? `<ul class="ctxfind">${f.map(x => `<li class="${x.level}"><b>${esc(x.check)}</b><span class="small muted">${esc(x.detail || '')}</span></li>`).join('')}</ul>` : ''}
${demo ? `<section class="ctxctl" aria-labelledby="ctxCtlH"><h3 id="ctxCtlH">Controls <span class="prov simulated">Simulated</span></h3>
<p class="small muted">A demo: these change what this demo shows, in this browser. Nothing is sent to a machine.</p>
<div class="ctxrow"><button type="button" class="${a.running ? 'secondary' : ''} ctxbig" data-do="${a.running ? 'stop' : 'start'}">${a.running ? 'Stop' : 'Start'}</button>
<button type="button" class="quiet" data-do="${a.available ? 'unavailable' : 'available'}">${a.available ? 'Take out of service' : 'Return to service'}</button></div>
${tasks.length > 1 ? `<label class="ctxfield">Task<select id="ctxTask">${tasks.map(t => `<option value="${esc(t)}"${(a.task || own) === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
<fieldset class="ctxfield ctxspeed"><legend>Speed</legend><div class="ktabs">${SPEEDS.map(v => `<button type="button" class="ktab${a.speed === v ? ' on' : ''}" aria-pressed="${a.speed === v}" data-speed="${v}">${Math.round(v * 100)}%</button>`).join('')}</div></fieldset>
<form class="ctxfield ctxreq" id="ctxReq"><label for="ctxReqNote">Request maintenance</label><div class="ctxrow"><input id="ctxReqNote" maxlength="120" placeholder="What needs a look, for example: gripper loose"><button type="submit" class="secondary">Request</button></div></form>
${reqs.length ? `<ul class="ctxreqs">${reqs.map(q => `<li><span>${esc(q.note || 'Maintenance requested')} <span class="small muted">${esc(ago(q.at))}</span></span><button type="button" class="linkbtn" data-close="${esc(q.id)}">Close</button></li>`).join('')}</ul>` : ''}
<p class="ctxnote" role="status" aria-live="polite">${esc(lastNote)}${lastNote && S.actions.length ? ' <button type="button" class="linkbtn" id="ctxUndo">Undo</button>' : ''}</p>
${hist.length ? `<h3 class="ctxh">What you did</h3><ol class="ctxlog">${hist.slice(0, 8).map(x => `<li><span>${esc(describeAction(x, () => r.name))}</span><span class="small muted">${esc(ago(x.at))}</span></li>`).join('')}</ol>` : ''}
</section>` : `<p class="small muted ctxro">Halberd reads from this robot. It does not send it commands.</p>`}
<p class="ctxfoot"><a class="btn secondary" href="${esc(r.href)}">Open its record</a></p>`;
  p.querySelector('#ctxClose').onclick = closePanel;
  p.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => dispatch({ type: b.dataset.do, asset: r.id }); });
  p.querySelectorAll('[data-speed]').forEach(b => { b.onclick = () => dispatch({ type: 'speed', asset: r.id, speed: +b.dataset.speed }); });
  p.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => dispatch({ type: 'closeRequest', id: b.dataset.close, asset: r.id }); });
  const sel = p.querySelector('#ctxTask'); if (sel) sel.onchange = () => dispatch({ type: 'assign', asset: r.id, task: sel.value === own ? null : sel.value });
  const fm = p.querySelector('#ctxReq'); if (fm) fm.onsubmit = e => { e.preventDefault(); const note = p.querySelector('#ctxReqNote').value.trim(); dispatch({ type: 'maintenance', asset: r.id, note, id: `mr-${Date.now()}` }); };
  const u = p.querySelector('#ctxUndo'); if (u) u.onclick = undo;
  p.querySelector('.ctxfoot a').onclick = () => closePanel();
  if (focusIn) p.querySelector('#ctxClose').focus();
  else if (keepFocus) { const n = p.querySelector('.ctxnote'); if (n) n.setAttribute('tabindex', '-1'); }
}
