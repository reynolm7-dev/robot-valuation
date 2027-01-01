// A short guided tour of the demo factory: one problem, from the mark on the floor to the person who decides. It follows
// the same path as the walkthrough in offer/demo-script.md, so keep the two together. Each step opens a page, waits for
// one element, outlines it and explains it in a card. Esc or Skip ends it.
const S = '20225300417', FINDING = `#/finding/${encodeURIComponent(`${S}:Safety stops`)}`;
const STEPS = [
  { hash: '#/overview', sel: '.floorhome', title: 'Start with the floor',
    text: 'Every robot and machine, drawn where it stands. A mark over one means it needs someone. Cell 3 is red.' },
  { hash: '#/overview', sel: '#ovMargin .nyi', title: 'What needs you, worst first',
    text: 'The marks in words, each with the reading behind it. Pick one to see it on the floor. This tour follows Cell 3.' },
  { hash: FINDING, sel: '#fdTrace', title: 'What the readings show',
    text: 'The stops, day by day, from the robot\'s own data. Halberd says what it saw and what it can\'t tell.' },
  { hash: `#/robot/${S}/faults`, sel: '.stopstable a[href*="replay"]', title: 'Watch a stop in 3D',
    text: 'Each stop can be replayed: the arm\'s joints in the seconds before it stopped, so you can see what it was doing.' },
  { hash: FINDING, sel: '#fdSteps', title: 'A person decides',
    text: 'Halberd suggests; someone who knows the robot says whether it is real and approves the repair. Halberd then checks whether the repair held.' },
  { hash: '#/dashboards/pilot', sel: '#page .phead', title: 'What a trial leaves you with',
    text: 'Four weeks on one robot, written up: what was found, what was done about it and whether it held. That is the free trial.' }
];

let i = 0, card = null, lit = null, onKey = null, watch = null;

const wait = (sel, ms = 5000) => new Promise(res => {
  const t0 = performance.now();
  (function poll() {
    const el = [...document.querySelectorAll(sel)].find(e => e.offsetParent !== null);
    if (el || performance.now() - t0 > ms) return res(el || null);
    setTimeout(poll, 100);
  })();
});

function unlight() { if (lit) { lit.classList.remove('tourlit'); lit = null; } }

async function show(n) {
  i = n; const st = STEPS[i];
  unlight();
  card.querySelector('.tourbody').innerHTML = '<p class="muted">Opening…</p>';
  if (st.hash && location.hash !== st.hash) location.hash = st.hash;
  const el = await wait(st.sel);
  if (!card || i !== n) return;
  if (el) {
    lit = el; el.classList.add('tourlit');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  }
  card.querySelector('.tourbody').innerHTML = `<p class="tourstep">Step ${i + 1} of ${STEPS.length}</p><h2 id="tourTitle">${st.title}</h2><p>${st.text}</p>`;
  card.querySelector('[data-t="back"]').disabled = i === 0;
  const next = card.querySelector('[data-t="next"]');
  next.textContent = i === STEPS.length - 1 ? 'Done' : 'Next';
  next.focus({ preventScroll: true });
}

export function endTour() {
  unlight();
  if (card) { card.remove(); card = null; }
  watch?.disconnect(); watch = null;
  if (onKey) { removeEventListener('keydown', onKey, true); onKey = null; }
  document.getElementById('tourLink')?.focus({ preventScroll: true });
}

export function startTour() {
  if (card) return;
  card = document.createElement('section');
  card.className = 'tourcard';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'tourTitle');
  card.innerHTML = `<div class="tourbody" aria-live="polite"></div>
<div class="tourbtns"><button type="button" class="linkbtn" data-t="skip">End the tour</button><span></span>
<button type="button" class="secondary" data-t="back">Back</button><button type="button" data-t="next">Next</button></div>`;
  document.body.append(card);
  card.onclick = e => {
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (t === 'skip') endTour();
    else if (t === 'back' && i > 0) show(i - 1);
    else if (t === 'next') i === STEPS.length - 1 ? endTour() : show(i + 1);
  };
  onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); endTour(); } };
  addEventListener('keydown', onKey, true);
  // A page is drawn again when more of the site has loaded: the outline goes onto the same thing in the new drawing.
  watch = new MutationObserver(() => { if (!lit || lit.isConnected) return; const el = [...document.querySelectorAll(STEPS[i].sel)].find(e => e.offsetParent !== null); if (el) { lit = el; el.classList.add('tourlit'); } });
  watch.observe(document.getElementById('page'), { childList: true, subtree: true });
  show(0);
}
