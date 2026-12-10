// Home page: the three demo cells drawn with the app's own line figure, built piece by piece when they scroll into
// view, and the connect-to-report strip, whose status tags come up in order once. With reduced motion, or without
// IntersectionObserver, both show their finished state straight away.
import { lineFigure } from '../app/line-figure.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canPlay = !reduce && 'IntersectionObserver' in window;

function onceInView(el, play) {
  if (!canPlay) return;
  const r = el.getBoundingClientRect();
  if (r.top < innerHeight * 0.9) return;               // already on screen at load: leave it finished
  el.classList.add('armed');
  const io = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    io.disconnect();
    requestAnimationFrame(() => requestAnimationFrame(() => play(el)));
  }, { threshold: 0.35 });
  io.observe(el);
}

/* The cells */
const CELLS = [
  { demo: 'packing', kind: 'casepacker', name: 'Cell 1: case packing', note: 'A UR cobot loading cartons into a case packer', title: 'Case packing' },
  { demo: 'packing', kind: 'palletcell', name: 'Cell 2: palletising', note: 'A UR cobot stacking finished cases on a pallet', title: 'Palletising' },
  { demo: 'welding', kind: 'weldcell', name: 'Cell 1: welding', note: 'A UR cobot with a MIG torch, its power source, wire feeder and gas', title: 'Welding' },
];
const host = document.getElementById('cellFigs');
if (host) {
  const figs = CELLS.map((c, i) => lineFigure([{ name: c.name, note: c.note, href: `app/?demo=${c.demo}#/line`, level: 'ok', kind: c.kind, lit: true }],
    { W: 380, H: 250, fig: `Fig ${i + 1}`, title: c.title, hint: 'Open the demo', list: false, keys: false }));
  host.innerHTML = figs.map(f => `<div class="cellFig">${f.html}</div>`).join('');
  host.querySelectorAll('.cellFig').forEach((el, i) => {
    figs[i].mount(el);                                  // parts ride the conveyor while the figure is on screen
    const svg = el.querySelector('.lf-stage svg');      // frame the one cell closely: the line's fit leaves room for more
    try { const b = svg.getBBox(), m = 14; svg.setAttribute('viewBox', `${b.x - m} ${b.y - m} ${b.width + 2 * m} ${b.height + 2 * m}`); } catch (e) {}
    el.querySelectorAll('.lf-step').forEach((g, j) => g.style.setProperty('--d', `${i * 120 + j * 170}ms`));
  });
  onceInView(host, el => el.classList.add('play'));
}

/* Connect to report */
const strip = document.getElementById('c2r');
if (strip) onceInView(strip, el => el.classList.add('play'));
