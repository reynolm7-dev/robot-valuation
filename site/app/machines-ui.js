// HTML for the machines beside the robots: CNC machines, conveyors, palletisers and welding power sources.
// Plain functions of what engine/machines.js worked out; app.js places them.
import { esc } from './api.js';
import { KINDS, SIGNALS } from './engine/machines.js';
import { chart } from './engine/render.js';
import { art } from './art.js';   // machineFigure: the machine page loads the art first

const LEVEL = { act: 'Act now', watch: 'Watch', ok: 'OK', learning: 'Learning' };
const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
export const machineLevel = a => !a?.now ? 'learning' : a.findings.some(f => f.level === 'act') ? 'act' : a.findings.some(f => f.level === 'watch') ? 'watch' : 'ok';
export const machineNote = a => {
  if (!a?.now) return 'Learning its normal';
  const f = a.findings.filter(x => x.level !== 'ok');
  const say = c => c === 'Blocked' ? 'blocked by the next machine' : c.toLowerCase();
  return f.length ? f.map(x => say(x.check)).slice(0, 2).join(', ') : `running ${pc(a.now.share('running'))} of the time it was on`;
};
export const machineHref = id => `#/machine/${encodeURIComponent(id)}`;

const STATE_ROWS = [['running', 'Running'], ['idle', 'Idle'], ['blocked', 'Blocked by the next machine'], ['starved', 'Waiting for parts'], ['alarm', 'In alarm']];

// One table of every machine: status, what it is, running, blocked, waiting and alarms this week.
export function machinesTable(list, mark) {
  if (!list.length) return '';
  return `<div class="tablewrap"><table class="machtable stack-sm"><tr><th>Machine</th><th>Status</th><th>Running</th><th>Blocked</th><th>Waiting for parts</th><th>Alarms</th></tr>
${list.map(({ m, a }) => { const l = machineLevel(a), n = a?.now;
  return `<tr><td data-label="Machine"><a href="${machineHref(m.id)}"><b>${esc(m.machine.name)}</b></a><span class="small muted">${esc(KINDS[m.machine.kind]?.label || m.machine.kind)}, ${esc(m.machine.model || '')}</span></td>
<td class="lvl ${l}" data-label="Status">${mark(l)} ${LEVEL[l]}</td><td class="num" data-label="Running">${n ? pc(n.share('running')) : 'n/a'}</td>
<td class="num" data-label="Blocked">${n ? pc(n.share('blocked')) : 'n/a'}</td><td class="num" data-label="Waiting for parts">${n ? pc(n.share('starved')) : 'n/a'}</td>
<td class="num" data-label="Alarms">${n ? n.alarms.length : 'n/a'}</td></tr>`; }).join('')}</table></div>`;
}

// The same page in pieces, for the robot workspace: findings, where its time went, alarms and signal charts.
export function machineSections(m, a, mark) {
  if (!a?.now) return { learning: true, findings: '<p>Still learning this machine\'s normal. Its findings appear once it has 3 days of data.</p>', time: '', alarms: '', signals: '' };
  const html = machinePage(m, a, mark);
  const cut = (from, to) => { const i = html.indexOf(from); if (i < 0) return ''; const j = to ? html.indexOf(to, i + from.length) : -1; return html.slice(i, j < 0 ? undefined : j); };
  return { findings: cut('<h2>Findings this week</h2>', '<h2>Where its time went</h2>'), time: cut('<h2>Where its time went</h2>', '<h2>Alarms this week</h2>'),
    alarms: cut('<h2>Alarms this week</h2>', '<h2>Signals against its normal</h2>'), signals: cut('<h2>Signals against its normal</h2>') };
}
// A machine's own page: findings, where its time went, its alarms and a chart for each signal against its normal.
export function machinePage(m, a, mark) {
  const k = KINDS[m.machine.kind] || { label: m.machine.kind, cycleWord: 'cycle' };
  const head = `<p><a href="#/robots">Back to the factory</a></p><h1>${esc(m.machine.name)}</h1>
<p class="lead">${esc(k.label)}${m.machine.model ? `, ${esc(m.machine.model)}` : ''}. Halberd reads its state, cycles, alarms and signals.</p>`;
  const fig = art.machineFigure(m.machine, { readout: a?.now ? `${Math.round((a.now.states.running || 0) / Math.max(1, a.now.onMinutes) * 100)}% of switched-on time running this week` : 'Learning its normal' });
  if (!a?.now) return `${head}${fig}<p>Still learning this machine's normal. Its findings appear once it has 3 days of data.</p>`;
  const n = a.now, max = Math.max(1, ...STATE_ROWS.map(([s]) => n.states[s]));
  const sigs = SIGNALS[m.machine.kind] || [];
  return `${head}${fig}
<h2>Findings this week</h2>
<div class="tablewrap"><table><tr><th>Check</th><th>Status</th><th>Detail</th></tr>
${a.findings.map(f => `<tr><td>${esc(f.check)}</td><td class="lvl ${f.level}">${mark(f.level)} ${LEVEL[f.level]}</td><td>${esc(f.detail)}</td></tr>`).join('')}</table></div>
<h2>Where its time went</h2>
<p>${n.cycles.toLocaleString('en-IE')} ${esc(k.cycleWord)}${n.cycles === 1 ? '' : 's'} this week${n.cycleSeconds ? `, ${n.cycleSeconds.toFixed(0)} s each while running` : ''}. Shares are of the ${Math.round(n.onMinutes / 60)} hours it was switched on.</p>
<div class="tablewrap"><table class="pareto"><tr><th>State</th><th>Time</th><th>Share</th></tr>
${STATE_ROWS.map(([s, label]) => `<tr class="${s === 'running' ? 'stop' : 'other'}"><td>${label}</td><td class="barcell"><span class="pbar" style="width:${Math.max(0.6, n.states[s] / max * 100).toFixed(1)}%"></span><span class="num">${(n.states[s] / 60).toFixed(1)} h</span></td><td class="num">${pc(n.share(s))}</td></tr>`).join('')}</table></div>
<p class="muted small">Blocked: ready, but the next machine wasn't taking parts, so look downstream. Waiting for parts: the one before it didn't keep up, so look upstream.</p>
<h2>Alarms this week</h2>
${n.byCode.length ? `<div class="tablewrap"><table><tr><th>Code</th><th>Alarm</th><th>Times</th><th>Time in alarm</th></tr>
${n.byCode.map(c => `<tr><td>${esc(c.code)}</td><td>${esc(c.text)}</td><td class="num">${c.n}</td><td class="num">${Math.round(c.seconds / 60)} min</td></tr>`).join('')}</table></div>` : '<p class="muted">None this week.</p>'}
${sigs.length ? `<h2>Signals against its normal</h2><div class="charts">${sigs.filter(s => a.daily[s.key]?.length).map(s => chart(`${s.label}, ${s.unit} (median each day)`, s.unit, a.daily[s.key], a.baseEnd, { span: 'One point a day' })).join('')}</div>` : ''}`;
}
