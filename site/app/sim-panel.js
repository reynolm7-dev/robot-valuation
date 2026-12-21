// The context panel and the demo's simulated controls. Selecting a robot anywhere (Overview, Fleet, the map) opens
// this panel beside the page instead of leaving it: what the robot is doing, how it is, and, in a demo factory, the
// controls. Every control writes to a log kept in this browser (engine/sim.js folds it into state); no command leaves
// the page. On a real site the panel shows the robot and says that Halberd does not command machines.
import { simState, describeAction, controlAdapter, SPEEDS } from './engine/sim.js';
import { allRows, simSummary } from './command.js';

let S = null, H = null, openId = null, lastNote = '', host = null, pending = null;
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
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && openId && !host) closePanel(); });
}
export const simActions = () => S?.actions || [];
// The floor's panel (F3) carries the same controls: mountSim draws them into the element with id hostId, and every
// change redraws the page and then the controls again, so what moved shows on the floor beside them.
export function mountSim(hostId, id) { if (openId !== id || host !== hostId) { lastNote = ''; pending = null; } host = hostId; openId = id; render(); }
export function unmountSim() { if (host) { host = null; openId = null; lastNote = ''; pending = null; } }
// What one more action would change, from the same figures the pages show, without keeping it.
function preview(a) {
  const keep = H.state.sim, before = simSummary();
  H.state.sim = simState([...S.actions, a]); const after = simSummary(); H.state.sim = keep;
  return consequence(before, after, a, true) || 'Nothing else on the plan would change.';
}
// Stopping a robot or taking it out of service changes the plan: say what would change first, then apply on a second press.
const WEIGHTY = new Set(['stop', 'unavailable']);

function ask(action) {
  if (WEIGHTY.has(action.type) && !(pending && pending.type === action.type && pending.asset === action.asset)) {
    pending = action; lastNote = ''; render(true); return;
  }
  pending = null; dispatch(action);
}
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
// For pages that record a demo action themselves (Move to the front on Production): applies it like the panel does
// and returns the sentence saying what changed.
export function simDo(action) { if (!S || !H.state.sim) return ''; const before = simSummary(); dispatch(action); return consequence(before, simSummary(), action); }
export function resetSim() { S.actions = []; save([]); H.state.sim = simState([]); H.rerender(); if (openId) render(); }

// What the action changed elsewhere in the demo, in one or two sentences, from the same figures the pages show.
// would: said before the action applies (the question before Stop), so in the conditional.
function consequence(b, a, act, would = false) {
  const out = [];
  if (a.working !== b.working) out.push(would ? `${a.working} of ${a.total} robots would be working, against ${b.working} now.` : `${a.working} of ${a.total} robots now working (was ${b.working}).`);
  if (a.factor !== b.factor) out.push(`The line ${would ? 'would run' : 'runs'} at ${Math.round(a.factor * 100)}% of its normal rate.`);
  if (a.late != null && a.late !== b.late) out.push(would ? `${a.late} of ${a.orders} orders would finish late, against ${b.late} now.` : `${a.late} of ${a.orders} orders would now finish late (was ${b.late}).`);
  if (act?.type === 'maintenance') out.push('The request is on Maintenance and the map.');
  if (act?.type === 'assign') out.push('Fleet and the map show the new task.');
  if (would) return out.filter(x => !x.startsWith('The request') && !x.startsWith('Fleet and')).join(' ');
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
  let p = document.getElementById(host || 'ctxPanel');
  if (host && !p) return;
  if (!r) { if (p && !host) p.remove(); if (p && host) p.innerHTML = ''; openId = null; return; }
  if (!p) { p = document.createElement('aside'); p.id = 'ctxPanel'; p.className = 'ctxp'; p.setAttribute('aria-label', 'Selected robot'); document.body.appendChild(p); }
  const demo = !!H.state.sim, a = H.state.sim?.assets[r.id] || { running: true, available: true, task: null, speed: 1 };
  const reqs = (H.state.sim?.requests || []).filter(q => q.asset === r.id && q.open);
  const hist = S.actions.filter(x => x.asset === r.id).slice().reverse();
  const f = (r.findings || []).filter(x => x.level === 'act' || x.level === 'watch').slice(0, 3);
  const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
  const own = r.taskName || r.task || '', tasks = [...new Set([own, ...(TASKS[r.kind] || [])].filter(Boolean))];
  const lvlWord = { ok: 'At its normal', watch: 'Watch', act: 'Act now', learning: 'Learning' }[r.level] || '';
  const verb = { stop: 'Stop it', unavailable: 'Take it out of service' };
  const confirmHtml = pending && pending.asset === r.id ? `<div class="ctxconfirm" role="alert"><p><b>${esc(pending.type === 'stop' ? `Stop ${r.name}?` : `Take ${r.name} out of service?`)}</b> ${esc(preview(pending))}</p>
<div class="ctxrow"><button type="button" class="ctxbig ctxyes" data-do="${pending.type}">${verb[pending.type]}</button><button type="button" class="quiet ctxno" id="ctxNo">Cancel</button></div></div>` : '';
  const head = host ? '' : `<div class="ctxhead"><div><p class="ctxkind">${esc(r.kind === 'amr' ? 'Mobile robot' : r.kind === 'humanoid' ? 'Humanoid' : 'Robot arm')}${r.area ? `, ${esc(r.area)}` : ''}</p><h2 id="ctxTitle">${esc(r.name)}</h2></div>
<button type="button" class="ctxclose" id="ctxClose" aria-label="Close the panel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
<dl class="ctxfacts"><div><dt>Now</dt><dd><span class="ctxst st-${esc((r.status || 'Offline').toLowerCase())}">${esc(r.status || 'Offline')}</span>${r.task ? `<span class="small muted">${esc(r.task)}</span>` : ''}</dd></div>
<div><dt>Health</dt><dd>${esc(lvlWord)}</dd></div><div><dt>Utilisation, 7 days</dt><dd>${pc(r.utilisation)}</dd></div>${r.battery != null ? `<div><dt>Battery</dt><dd>${Math.round(r.battery)}%</dd></div>` : ''}</dl>
${f.length ? `<ul class="ctxfind">${f.map(x => `<li class="${x.level}"><b>${esc(x.check)}</b><span class="small muted">${esc(x.detail || '')}</span></li>`).join('')}</ul>` : ''}`;
  p.innerHTML = `${head}
${demo ? `<section class="ctxctl" aria-labelledby="ctxCtlH"><h3 id="ctxCtlH">Controls <span class="prov simulated">Simulated</span></h3>
<p class="small muted">A demo: these change what this demo shows, in this browser. Nothing is sent to a machine.</p>
${confirmHtml}<div class="ctxrow"><button type="button" class="${a.running ? 'secondary' : ''} ctxbig" data-do="${a.running ? 'stop' : 'start'}">${a.running ? 'Stop' : 'Start'}</button>
<button type="button" class="quiet" data-do="${a.available ? 'unavailable' : 'available'}">${a.available ? 'Take out of service' : 'Return to service'}</button></div>
${tasks.length > 1 ? `<label class="ctxfield">Task<select id="ctxTask">${tasks.map(t => `<option value="${esc(t)}"${(a.task || own) === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
<fieldset class="ctxfield ctxspeed"><legend>Speed</legend><div class="ktabs">${SPEEDS.map(v => `<button type="button" class="ktab${a.speed === v ? ' on' : ''}" aria-pressed="${a.speed === v}" data-speed="${v}">${Math.round(v * 100)}%</button>`).join('')}</div></fieldset>
<form class="ctxfield ctxreq" id="ctxReq"><label for="ctxReqNote">Request maintenance</label><div class="ctxrow"><input id="ctxReqNote" maxlength="120" placeholder="What needs a look, for example: gripper loose"><button type="submit" class="secondary">Request</button></div></form>
${reqs.length ? `<ul class="ctxreqs">${reqs.map(q => `<li><span>${esc(q.note || 'Maintenance requested')} <span class="small muted">${esc(ago(q.at))}</span></span><button type="button" class="linkbtn" data-close="${esc(q.id)}">Close</button></li>`).join('')}</ul>` : ''}
<p class="ctxnote" role="status" aria-live="polite">${esc(lastNote)}${lastNote && S.actions.length ? ' <button type="button" class="linkbtn" id="ctxUndo">Undo</button>' : ''}</p>
${hist.length ? `<h3 class="ctxh">What you did</h3><ol class="ctxlog">${hist.slice(0, 8).map(x => `<li><span>${esc(describeAction(x, () => r.name))}</span><span class="small muted">${esc(ago(x.at))}</span></li>`).join('')}</ol>` : ''}
</section>` : `<p class="small muted ctxro">Halberd reads from this robot. It does not send it commands.</p>`}
${host ? '' : `<p class="ctxfoot"><a class="btn secondary" href="${esc(r.href)}">Open its record</a></p>`}`;
  const cl = p.querySelector('#ctxClose'); if (cl) cl.onclick = closePanel;
  p.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => ask({ type: b.dataset.do, asset: r.id }); });
  const no = p.querySelector('#ctxNo'); if (no) no.onclick = () => { pending = null; render(); p.querySelector(`[data-do]`)?.focus(); };
  p.querySelectorAll('[data-speed]').forEach(b => { b.onclick = () => dispatch({ type: 'speed', asset: r.id, speed: +b.dataset.speed }); });
  p.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => dispatch({ type: 'closeRequest', id: b.dataset.close, asset: r.id }); });
  const sel = p.querySelector('#ctxTask'); if (sel) sel.onchange = () => dispatch({ type: 'assign', asset: r.id, task: sel.value === own ? null : sel.value });
  const fm = p.querySelector('#ctxReq'); if (fm) fm.onsubmit = e => { e.preventDefault(); const note = p.querySelector('#ctxReqNote').value.trim(); dispatch({ type: 'maintenance', asset: r.id, note, id: `mr-${Date.now()}` }); };
  const u = p.querySelector('#ctxUndo'); if (u) u.onclick = undo;
  const ft = p.querySelector('.ctxfoot a'); if (ft) ft.onclick = () => closePanel();
  if (focusIn && cl) cl.focus();
  else if (keepFocus) {
    // In the floor's panel the page was redrawn under the controls, so focus goes to what changed: the question, or the note.
    const q = p.querySelector('.ctxyes'); if (q) { q.focus(); return; }
    const n = p.querySelector('.ctxnote'); if (n) { n.setAttribute('tabindex', '-1'); if (host) n.focus({ preventScroll: true }); }
  }
}
