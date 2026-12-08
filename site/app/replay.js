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

function draw() {
  const W = canvas.width, H = canvas.height, ink = css('--ink'), muted = css('--ink-muted'), flag = css('--flagged');
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = css('--hairline'); ctx.lineWidth = 1;
  for (let i = -5; i <= 5; i++) {                       // floor grid, 10 cm squares, 1 m across
    const a = project([i / 10, -0.5, 0]), b = project([i / 10, 0.5, 0]), c = project([-0.5, i / 10, 0]), d = project([0.5, i / 10, 0]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.stroke();
  }
  const s = samples[frame];
  if (!s?.actual_q) return;
  const { pts } = jointPositions(s.actual_q, model);
  const P = pts.map(project);
  const stopped = s.timestamp >= stopAt;
  ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
  ctx.strokeStyle = stopped ? flag : ink; ctx.lineWidth = Math.max(6, W / 70);
  ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
  ctx.fillStyle = css('--surface'); ctx.strokeStyle = stopped ? flag : ink; ctx.lineWidth = 2;
  P.slice(1).forEach(([x, y]) => { ctx.beginPath(); ctx.rect(x - 6, y - 6, 12, 12); ctx.fill(); ctx.stroke(); });
  ctx.fillStyle = muted; ctx.font = `12px ${css('--font-mono')}`;
  const t = s.timestamp - stopAt;
  ctx.fillText(`${t >= 0 ? '+' : ''}${t.toFixed(1)} s ${t >= 0 ? 'after' : 'before'} the stop`, 12, 20);
  $('readings').innerHTML = JOINTS.map((n, j) => `<tr><td>${n}</td><td class="num">${(s.actual_current?.[j] ?? 0).toFixed(2)} A</td><td class="num">${(s.actual_qd?.[j] ?? 0).toFixed(2)} rad/s</td><td class="num">${(s.joint_temperatures?.[j] ?? 0).toFixed(1)} °C</td></tr>`).join('');
  $('scrub').value = frame;
}

function size() { const w = canvas.clientWidth; canvas.width = w * devicePixelRatio; canvas.height = w * 0.62 * devicePixelRatio; draw(); }
function tick() { if (!playing) return; frame = (frame + 1) % samples.length; draw(); setTimeout(() => requestAnimationFrame(tick), 200 / +$('speed').value); }

let drag = null;
canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!drag) return; yaw += (e.clientX - drag[0]) / 150; pitch = Math.max(-0.2, Math.min(1.4, pitch + (e.clientY - drag[1]) / 150)); drag = [e.clientX, e.clientY]; draw(); });
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(0.5, Math.min(3, zoom * (e.deltaY < 0 ? 1.1 : 0.9))); draw(); }, { passive: false });
$('scrub').oninput = e => { frame = +e.target.value; draw(); };
$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; if (playing) tick(); };
$('toStop').onclick = () => { frame = Math.max(0, samples.findIndex(s => s.timestamp >= stopAt)); draw(); };
addEventListener('resize', size);

async function load() {
  const p = new URLSearchParams(location.search);
  let e;
  if (p.get('demo')) $('backLink').href = './?demo=1#/robots';
  if (p.get('event')) {
    const { demoData } = await import('./data.js');
    e = demoData().events.find(x => x.id === p.get('event'));
    if (!e) throw new Error('That demo stop isn\'t in this demo. Open one from the demo factory.');
  } else if (p.get('demo')) e = await (await fetch('demo-stop.json')).json();
  else if (p.get('stop')) {
    const [row] = await rest(`monitor_uploads?id=eq.${+p.get('stop')}&kind=eq.event&select=body`);
    if (!row) throw new Error('That stop isn\'t available to your account. Sign in on the robots page first.');
    e = row.body;
  } else throw new Error('Open a stop from your robots page to replay it.');
  samples = (e.samples || []).filter(s => s.actual_q);
  if (!samples.length) throw new Error('This stop was recorded before the monitor kept joint angles, so it can\'t be replayed. Stops from now on can.');
  stopAt = e.at; model = e.robot?.model || 'UR5e';
  $('title').textContent = `${e.kind}, ${[e.robot?.model, e.robot?.serial].filter(Boolean).join(' ') || 'robot'}`;
  $('when').textContent = `${when(e.at * 1000)}. ${p.get('event') ? 'Simulated data from the demo factory. ' : p.get('demo') ? 'A recording from Universal Robots\' simulator. ' : ''}Drag to turn the view; the arm turns red from the moment it stopped.`;
  $('scrub').max = samples.length - 1;
  frame = Math.max(0, samples.findIndex(s => s.timestamp >= stopAt - 5));
  $('controls').hidden = false;
  size();
}
load().catch(err => { $('when').textContent = err.message; $('when').classList.add('bad'); });
