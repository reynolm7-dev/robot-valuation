// F11: a stop replayed in 3D. The arm's pose at each moment comes from the joint angles in the stop recording, through
// the robot's published geometry (Denavit-Hartenberg parameters). Drawn on a canvas, no libraries.
// replay.html?stop=<id> replays a stop from your site (signed in); replay.html?demo=1 replays a simulator recording;
// replay.html?demo=1&event=<id> replays a stop from the demo factory.
import { rest, when } from './api.js';

// Universal Robots e-Series geometry in metres: d1, a2, a3, d4, d5, d6 (from Universal Robots' published DH tables).
const DH = {
  UR3e: [0.15185, -0.24355, -0.2132, 0.13105, 0.08535, 0.0921],
  UR5e: [0.1625, -0.425, -0.3922, 0.1333, 0.0997, 0.0996],
  UR10e: [0.1807, -0.6127, -0.57155, 0.17415, 0.11985, 0.11655],
  UR16e: [0.1807, -0.4784, -0.36, 0.17415, 0.11985, 0.11655],
};
const JOINTS = ['Base', 'Shoulder', 'Elbow', 'Wrist 1', 'Wrist 2', 'Wrist 3'];

// Positions of the base and each joint for joint angles q (radians).
export function jointPositions(q, model = 'UR5e') {
  const key = Object.keys(DH).find(k => (model || '').toUpperCase().replace(/\s/g, '').startsWith(k.toUpperCase())) || 'UR5e';
  const [d1, a2, a3, d4, d5, d6] = DH[key];
  const d = [d1, 0, 0, d4, d5, d6], a = [0, a2, a3, 0, 0, 0], alpha = [Math.PI / 2, 0, 0, Math.PI / 2, -Math.PI / 2, 0];
  let T = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  const pts = [[0, 0, 0]];
  for (let i = 0; i < 6; i++) {
    const ct = Math.cos(q[i]), st = Math.sin(q[i]), ca = Math.cos(alpha[i]), sa = Math.sin(alpha[i]);
    const A = [[ct, -st * ca, st * sa, a[i] * ct], [st, ct * ca, -ct * sa, a[i] * st], [0, sa, ca, d[i]], [0, 0, 0, 1]];
    T = T.map(r => [0, 1, 2, 3].map(c => r.reduce((t, v, k) => t + v * A[k][c], 0)));
    pts.push([T[0][3], T[1][3], T[2][3]]);
  }
  return { model: key, pts };
}

const canvas = document.getElementById('view'), ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);
let samples = [], stopAt = 0, model = 'UR5e', frame = 0, playing = false, yaw = -0.8, pitch = 0.45, zoom = 1.6;

function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888'; }
function project([x, y, z]) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const X = x * cy - y * sy, Y = x * sy + y * cy;
  const depth = Y * cp + z * sp, up = z * cp - Y * sp;
  const s = canvas.width / 2.6 * zoom, f = 4 / (4 + depth);
  return [canvas.width / 2 + X * s * f, canvas.height * 0.72 - up * s * f, depth];
}

// Colours for the solid arm: a light grey casting, darker joint caps, an ink outline. The arm goes --flagged from the stop on.
const ARM = { body: '#c3c8cd', hi: '#eef0f2', lo: '#8e959c', cap: '#4f575f', capHi: '#7d868f', line: '#16181a' };
// Link radius in metres for each segment (base to shoulder, upper arm, forearm, wrists): a UR5e-sized arm.
const RAD = [0.075, 0.055, 0.045, 0.04, 0.038, 0.034];

function seg(ctx, a, b, w, col, stopped, flag) {
  // A link as a shaded tube: outline, body, a lit stripe toward the top left, a shadow stripe below.
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const side = nx + ny > 0 ? -1 : 1;                    // which normal points up and left, toward the light
  const line = (o, width, colour) => { ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.beginPath();
    ctx.moveTo(a[0] + nx * o, a[1] + ny * o); ctx.lineTo(b[0] + nx * o, b[1] + ny * o); ctx.stroke(); };
  ctx.lineCap = 'round';
  line(0, w + 3, stopped ? flag : ARM.line);
  line(0, w, col.body);
  line(-side * w * 0.22, w * 0.42, col.lo);
  line(side * w * 0.2, w * 0.22, col.hi);
}
function cap(ctx, p, r, stopped, flag) {
  ctx.fillStyle = ARM.cap; ctx.strokeStyle = stopped ? flag : ARM.line; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ARM.capHi; ctx.beginPath(); ctx.arc(p[0] - r * 0.25, p[1] - r * 0.25, r * 0.45, 0, Math.PI * 2); ctx.fill();
}
const shade = document.createElement('canvas');
function scaleAt(p) { return canvas.width / 2.6 * zoom * 4 / (4 + p[2]); }   // pixels per metre at that depth

// The playback position is fractional: between two readings the joint angles are interpolated, so motion is smooth
// even though the monitor records about five readings a second. Readings and the chart cursor use the nearest reading.
const near = () => Math.min(samples.length - 1, Math.round(frame));
function qAt(f) {
  const i = Math.floor(f), k = f - i, a = samples[i].actual_q, b = samples[Math.min(samples.length - 1, i + 1)].actual_q;
  if (!k) return a;
  return a.map((v, j) => { let d = b[j] - v; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return v + d * k; });
}
function draw() {
  const W = canvas.width, H = canvas.height, flag = css('--flagged'), brass = css('--brass');
  ctx.clearRect(0, 0, W, H);
  // Floor plate: 1 m square with 10 cm lines, the edge drawn heavier.
  const corner = [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]].map(project);
  ctx.fillStyle = css('--rule-strong'); ctx.globalAlpha = 0.3; ctx.beginPath(); corner.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = css('--hairline'); ctx.lineWidth = 1;
  for (let i = -4; i <= 4; i++) {
    const a = project([i / 10, -0.5, 0]), b = project([i / 10, 0.5, 0]), c = project([-0.5, i / 10, 0]), d = project([0.5, i / 10, 0]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.stroke();
  }
  ctx.strokeStyle = css('--rule-strong'); ctx.lineWidth = 1.5; ctx.beginPath(); corner.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke();
  const s = samples[near()];
  if (!s?.actual_q) return;
  const { pts } = jointPositions(qAt(frame), model);
  const tNow = tAt(frame), stopped = tNow >= stopAt;
  const col = stopped ? { body: ARM.body, hi: ARM.hi, lo: ARM.lo } : ARM;
  // Shadow: the arm flattened onto the floor, straight down.
  // Drawn solid on a scratch canvas, then laid down once at low opacity, so overlapping links don't stack darker.
  if (shade.width !== W || shade.height !== H) { shade.width = W; shade.height = H; }
  const sc = shade.getContext('2d'); sc.clearRect(0, 0, W, H); sc.strokeStyle = '#000'; sc.lineCap = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    const a = project([pts[i][0], pts[i][1], 0]), b = project([pts[i + 1][0], pts[i + 1][1], 0]);
    sc.lineWidth = RAD[i] * 2 * scaleAt(a); sc.beginPath(); sc.moveTo(a[0], a[1]); sc.lineTo(b[0], b[1]); sc.stroke();
  }
  ctx.globalAlpha = 0.45; ctx.drawImage(shade, 0, 0); ctx.globalAlpha = 1;
  // Pedestal: a short drum under the base joint.
  const b0 = project([0, 0, 0]), r0 = 0.095 * scaleAt(b0), squash = Math.max(0.2, Math.sin(pitch));
  ctx.fillStyle = ARM.lo; ctx.strokeStyle = ARM.line; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(b0[0], b0[1], r0, r0 * squash, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ARM.cap; ctx.beginPath(); ctx.ellipse(b0[0], b0[1] - r0 * 0.15, r0 * 0.7, r0 * 0.7 * squash, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // Trail: where the tool tip has been over the last few seconds.
  const from = Math.max(0, Math.floor(frame) - 25);
  ctx.strokeStyle = brass; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
  for (let k = from; k <= Math.floor(frame); k++) { const tip = project(jointPositions(samples[k].actual_q, model).pts[6]); k === from ? ctx.moveTo(tip[0], tip[1]) : ctx.lineTo(tip[0], tip[1]); }
  { const tip = project(pts[6]); ctx.lineTo(tip[0], tip[1]); }
  ctx.globalAlpha = 0.85; ctx.stroke(); ctx.globalAlpha = 1;
  // Links far to near, each with the cap at its far end, so nearer parts cover farther ones.
  const P = pts.map(project);
  const order = [...Array(6).keys()].sort((i, j) => (P[j][2] + P[j + 1][2]) - (P[i][2] + P[i + 1][2]));
  for (const i of order) {
    const w = RAD[i] * 2 * scaleAt(P[i]);
    seg(ctx, P[i], P[i + 1], w, col, stopped, flag);
    cap(ctx, P[i + 1], Math.max(4, RAD[Math.min(5, i + 1)] * 1.15 * scaleAt(P[i + 1])), stopped, flag);
  }
  const t = tNow - stopAt;
  ctx.fillStyle = stopped ? flag : css('--ink-muted'); ctx.font = `${13 * devicePixelRatio}px "Source Sans 3", system-ui, sans-serif`;
  ctx.fillText(`${Math.abs(t).toFixed(1)} s ${t >= 0 ? 'after' : 'before'} the stop`, 12 * devicePixelRatio, 22 * devicePixelRatio);
  $('readings').innerHTML = JOINTS.map((n, j) => `<tr${j === chartJ ? ' class="hl"' : ''}><td>${n}</td><td class="num">${(s.actual_current?.[j] ?? 0).toFixed(2)} A</td><td class="num">${(s.actual_qd?.[j] ?? 0).toFixed(2)} rad/s</td><td class="num">${(s.joint_temperatures?.[j] ?? 0).toFixed(1)} °C</td></tr>`).join('');
  $('scrub').value = near();
  drawChart();
}

// One joint's current, speed or temperature over the recording, with the stop and this moment marked. It opens on the
// joint whose current moved most; the two pickers above it change the joint and the measure.
const chart = document.getElementById('chart'), cx = chart.getContext('2d');
const MEASURES = { current: { key: 'actual_current', unit: 'A', name: 'motor current', dp: 1 }, speed: { key: 'actual_qd', unit: 'rad/s', name: 'speed', dp: 2 }, temp: { key: 'joint_temperatures', unit: '°C', name: 'temperature', dp: 1 } };
let peakJ = 0, chartJ = 0, measure = 'current';
// The robot's other stops, lined up on the moment each one stopped, drawn faintly behind this one: the same sign
// before every stop (a current jump on one joint) points to one cause that keeps happening.
let others = [], showOthers = true;
function lineUp(evts) {
  // For each other stop, the fractional reading index in this recording at the same time from the stop (two pointers,
  // both clocks run forward). Readings outside this recording's window are dropped.
  const t0 = samples[0].timestamp, t1 = samples[samples.length - 1].timestamp;
  others = evts.slice(0, 8).map(o => {
    const pts = []; let i = 0;
    for (const r of (o.samples || []).filter(x => x.actual_q)) {
      const t = stopAt + (r.timestamp - o.at);
      if (t < t0 || t > t1) continue;
      while (i < samples.length - 2 && samples[i + 1].timestamp <= t) i++;
      const a = samples[i].timestamp, b = samples[i + 1]?.timestamp ?? a;
      pts.push([i + (b > a ? Math.min(1, (t - a) / (b - a)) : 0), r]);
    }
    return pts;
  }).filter(p => p.length > 1);
}
const tAt = f => { const i = Math.floor(f), k = f - i, a = samples[i].timestamp, b = samples[Math.min(samples.length - 1, i + 1)].timestamp; return a + (b - a) * k; };
function pickPeak() {
  let best = -1;
  for (let j = 0; j < 6; j++) {
    const v = samples.map(s => s.actual_current?.[j] ?? 0), span = Math.max(...v) - Math.min(...v);
    if (span > best) { best = span; peakJ = j; }
  }
}
function chartX(i) { return 40 * devicePixelRatio + (chart.width - 52 * devicePixelRatio) * (i / Math.max(1, samples.length - 1)); }
function chartLabels() {
  const M = MEASURES[measure];
  $('chartTitle').textContent = `${JOINTS[chartJ]} ${M.name}`;
  const v = samples.map(s => s[M.key]?.[chartJ] ?? 0), flat = Math.max(...v) - Math.min(...v) < 1e-9;
  const n = others.length, also = n && showOthers ? `The faint ${n === 1 ? 'line is this robot\'s other stop' : `lines are this robot's ${n} other stops`}, lined up on the moment each one stopped. ` : '';
  $('chartNote').textContent = `${flat ? `The ${JOINTS[chartJ].toLowerCase()} ${M.name} stayed at ${v[0].toFixed(M.dp)} ${M.unit} through this recording. ` : chartJ === peakJ && measure === 'current' ? `The ${JOINTS[chartJ].toLowerCase()} is the joint whose current moved most in this recording. ` : ''}${also}Click or drag along the chart to move the arm to that moment.`;
}
$('chartJoint').onchange = e => { chartJ = +e.target.value; chartLabels(); draw(); syncURL(); };
$('chartOthers').onchange = e => { showOthers = e.target.checked; chartLabels(); draw(); };
$('chartMeasure').onchange = e => { measure = e.target.value; chartLabels(); draw(); syncURL(); };
function drawChart() {
  const W = chart.width, H = chart.height, dpr = devicePixelRatio, top = 10 * dpr, bot = H - 22 * dpr;
  const M = MEASURES[measure], v = samples.map(s => s[M.key]?.[chartJ] ?? 0);
  const ov = showOthers ? others.map(o => o.map(([f, r]) => [f, r[M.key]?.[chartJ] ?? 0])) : [];
  const all = v.concat(...ov.map(o => o.map(p => p[1]))), vlo = Math.min(...all), vhi = Math.max(...all);
  // Pad the range so the line never sits on the frame; a flat reading gets a band around it rather than a zero range.
  const pad = vhi - vlo > 1e-9 ? (vhi - vlo) * 0.08 : Math.max(Math.abs(vlo) * 0.05, 0.5), lo = vlo - pad, hi = vhi + pad, rng = hi - lo;
  const y = c => bot - (c - lo) / rng * (bot - top);
  cx.clearRect(0, 0, W, H);
  cx.font = `${11 * dpr}px "Source Sans 3", system-ui, sans-serif`; cx.fillStyle = css('--ink-muted'); cx.strokeStyle = css('--hairline'); cx.lineWidth = 1;
  for (const c of [lo, (lo + hi) / 2, hi]) { cx.beginPath(); cx.moveTo(40 * dpr, y(c)); cx.lineTo(W - 12 * dpr, y(c)); cx.stroke(); cx.fillText(`${c.toFixed(M.dp)} ${M.unit}`, 2 * dpr, y(c) + 4 * dpr); }
  const si = Math.max(0, samples.findIndex(s => s.timestamp >= stopAt));
  cx.strokeStyle = css('--flagged'); cx.setLineDash([4 * dpr, 3 * dpr]); cx.beginPath(); cx.moveTo(chartX(si), top); cx.lineTo(chartX(si), bot); cx.stroke(); cx.setLineDash([]);
  cx.fillStyle = css('--flagged'); cx.fillText('Stop', chartX(si) + 4 * dpr, H - 6 * dpr);
  cx.strokeStyle = css('--ink-muted'); cx.lineWidth = 1.2 * dpr; cx.lineJoin = 'round'; cx.globalAlpha = 0.45;
  for (const o of ov) { cx.beginPath(); o.forEach(([f, c], i) => i ? cx.lineTo(chartX(f), y(c)) : cx.moveTo(chartX(f), y(c))); cx.stroke(); }
  cx.globalAlpha = 1;
  cx.strokeStyle = css('--ink'); cx.lineWidth = 2 * dpr / 1.5; cx.lineJoin = 'round'; cx.beginPath();
  v.forEach((c, i) => i ? cx.lineTo(chartX(i), y(c)) : cx.moveTo(chartX(i), y(c))); cx.stroke();
  cx.strokeStyle = css('--brass'); cx.lineWidth = 2 * dpr; cx.beginPath(); cx.moveTo(chartX(frame), top); cx.lineTo(chartX(frame), bot); cx.stroke();
  cx.fillStyle = css('--brass'); cx.beginPath(); cx.arc(chartX(frame), y(v[near()]), 4 * dpr, 0, Math.PI * 2); cx.fill();
}
chart.addEventListener('pointerdown', e => { const scrubTo = ev => { const r = chart.getBoundingClientRect();
  const f = ((ev.clientX - r.left) * devicePixelRatio - 40 * devicePixelRatio) / (chart.width - 52 * devicePixelRatio);
  frame = Math.max(0, Math.min(1, f)) * (samples.length - 1); draw(); };
  scrubTo(e); chart.setPointerCapture(e.pointerId); chart.onpointermove = scrubTo; chart.onpointerup = () => { chart.onpointermove = null; syncURL(); }; });

let zoomSet = false;
function size() { const w = canvas.clientWidth; if (!zoomSet) { zoomSet = true; if (w < 560) zoom = 1.9; } canvas.width = w * devicePixelRatio; canvas.height = Math.min(w * 0.62, 560) * devicePixelRatio;
  chart.width = chart.clientWidth * devicePixelRatio; chart.height = 160 * devicePixelRatio; draw(); }
// Playback runs on the recording's own clock: each animation frame moves on by the real time passed times the speed.
let lastT = 0;
function tick(now) {
  if (!playing) return;
  const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0; lastT = now;
  let t = tAt(frame) + dt * +$('speed').value, i = Math.floor(frame);
  while (i < samples.length - 1 && samples[i + 1].timestamp <= t) i++;
  if (i >= samples.length - 1) { frame = samples.length - 1; setPlaying(false); draw(); return; }
  const a = samples[i].timestamp, b = samples[i + 1].timestamp;
  frame = i + Math.min(1, Math.max(0, (t - a) / ((b - a) || 1)));
  draw(); requestAnimationFrame(tick);
}
function setPlaying(on) {
  if (on && frame >= samples.length - 1) frame = 0;
  playing = on; $('play').textContent = on ? 'Pause' : 'Play'; lastT = 0;
  if (on) requestAnimationFrame(tick); else syncURL();
}
// The address keeps the moment (seconds from the stop), joint and measure, so a link opens on exactly what you see.
function syncURL() {
  if (!samples.length) return;
  const u = new URL(location.href);
  u.searchParams.set('t', (tAt(frame) - stopAt).toFixed(1)); u.searchParams.set('j', chartJ); u.searchParams.set('m', measure);
  history.replaceState(null, '', u);
}
const step = n => { setPlaying(false); frame = Math.max(0, Math.min(samples.length - 1, Math.round(frame) + n)); draw(); syncURL(); };
const toStop = () => { setPlaying(false); frame = Math.max(0, samples.findIndex(s => s.timestamp >= stopAt)); draw(); syncURL(); };
$('copyLink').onclick = async () => {
  setPlaying(false); syncURL();
  try { await navigator.clipboard.writeText(location.href); $('copied').textContent = 'Link copied. It opens on this moment.'; }
  catch { $('copied').textContent = 'Copy the address from the address bar: it opens on this moment.'; }
};
addEventListener('keydown', e => {
  if (!samples.length || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, select, textarea, button')) return;
  if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step((e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1)); }
  else if (e.key === 's' || e.key === 'S') toStop();
});

let drag = null;
canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!drag) return; yaw += (e.clientX - drag[0]) / 150; pitch = Math.max(-0.2, Math.min(1.4, pitch + (e.clientY - drag[1]) / 150)); drag = [e.clientX, e.clientY]; draw(); });
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(0.5, Math.min(3, zoom * (e.deltaY < 0 ? 1.1 : 0.9))); draw(); }, { passive: false });
$('scrub').oninput = e => { setPlaying(false); frame = +e.target.value; draw(); };
$('scrub').onchange = syncURL;
$('play').onclick = () => setPlaying(!playing);
$('toStop').onclick = toStop;
addEventListener('resize', size);

async function load() {
  const p = new URLSearchParams(location.search);
  let e, rest2 = [];
  if (p.get('demo')) $('backLink').href = `./?demo=${encodeURIComponent(p.get('demo'))}#/robots`;
  if (p.get('event')) {
    const { demoData } = await import('./data.js');
    const evts = demoData(p.get('demo') === '1' ? 'shop' : p.get('demo')).events;
    e = evts.find(x => x.id === p.get('event'));
    if (e) rest2 = evts.filter(x => x.id !== e.id && x.robot?.serial && x.robot.serial === e.robot?.serial);
    if (!e) throw new Error('That demo stop isn\'t in this demo. Open one from the demo factory.');
  } else if (p.get('demo')) e = await (await fetch('demo-stop.json')).json();
  else if (p.get('stop')) {
    const [row] = await rest(`monitor_uploads?id=eq.${+p.get('stop')}&kind=eq.event&select=body`);
    if (!row) throw new Error('That stop isn\'t available to your account. Sign in on the robots page first.');
    e = row.body;
    try {
      const rows = await rest(`monitor_uploads?kind=eq.event&id=neq.${+p.get('stop')}&select=body&order=id.desc&limit=30`);
      rest2 = rows.map(x => x.body).filter(b => b?.robot?.serial && b.robot.serial === e.robot?.serial);
    } catch { rest2 = []; }
  } else throw new Error('Open a stop from your robots page to replay it.');
  samples = (e.samples || []).filter(s => s.actual_q);
  if (!samples.length) throw new Error('This stop was recorded before the monitor kept joint angles, so it can\'t be replayed. Stops from now on can.');
  stopAt = e.at; model = e.robot?.model || 'UR5e';
  $('title').textContent = `${e.kind}, ${[e.robot?.model, e.robot?.serial].filter(Boolean).join(' ') || 'robot'}`;
  $('when').textContent = `${when(e.at * 1000)}. ${p.get('event') ? 'Simulated data from the demo factory. ' : p.get('demo') ? 'A recording from Universal Robots\' simulator. ' : ''}Drag to turn the view; the arm turns red from the moment it stopped.`;
  $('scrub').max = samples.length - 1;
  frame = Math.max(0, samples.findIndex(s => s.timestamp >= stopAt - 5));
  $('controls').hidden = false; $('chartWin').hidden = false; $('readWin').hidden = false;
  pickPeak(); chartJ = peakJ;
  lineUp(rest2.sort((a, b) => b.at - a.at));
  $('othersWrap').hidden = !others.length;
  $('othersCount').textContent = others.length === 1 ? 'Show its other stop' : `Show its other ${others.length} stops`;
  for (const [k, M] of Object.entries(MEASURES)) if (!samples.some(s => Array.isArray(s[M.key]))) $('chartMeasure').querySelector(`[value=${k}]`).remove();
  // A shared link: t is seconds from the stop, j the joint, m the measure.
  const j = Number(p.get('j')), m = p.get('m'), t = Number(p.get('t'));
  if (Number.isInteger(j) && j >= 0 && j < 6 && p.get('j') !== null) chartJ = j;
  if (m && MEASURES[m] && $('chartMeasure').querySelector(`[value=${m}]`)) measure = m;
  if (p.get('t') !== null && Number.isFinite(t)) {
    const target = stopAt + t; let i = 0;
    while (i < samples.length - 1 && samples[i + 1].timestamp <= target) i++;
    const a = samples[i].timestamp, b = samples[Math.min(samples.length - 1, i + 1)].timestamp;
    frame = i + (b > a ? Math.min(1, Math.max(0, (target - a) / (b - a))) : 0);
  }
  $('chartJoint').value = String(chartJ); $('chartMeasure').value = measure;
  chartLabels();
  size();
}
load().catch(err => { $('when').textContent = err.message; $('when').classList.add('bad'); });
