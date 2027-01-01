// A short guided tour of the demo factory. Each step opens a page, waits for
// one element, outlines it and explains it in a card. Esc or Skip ends it.
const S = '20225300417';
const STEPS = [
  { hash: '#/overview', sel: '.floorhome', title: 'Start with the floor',
    text: 'The factory as a drawing: every robot and machine where it stands. A mark over one means it needs someone; select it for the details. The key figures sit above.' },
  { hash: '#/today', sel: '#hout .cards>div', title: 'Then today',
    text: 'Parts made so far today and what they are worth, against the same day last week. Counted from the robots\' own cycles.' },
  { hash: '#/today', sel: '.todo', title: 'Then what to do',
    text: 'Each item says what it pays. Cell 3 is first because its safety stops keep coming back, and an order would finish late.' },
  { hash: '#/jobs', sel: '.jobtable', title: 'Track customer jobs',
    text: 'Add an order and Halberd tracks it from the robot\'s count: how far along it is, when it will be done and whether it would be late.' },
  { hash: `#/robot/${S}`, sel: '#page .phead:has(.badge)', title: 'Why it was flagged',
    text: 'The robot\'s page says what changed, by how much, and what to look at first. Every number comes from the robot\'s own data.' },
  { hash: `#/robot/${S}/faults`, sel: '.stopstable a[href*="replay"]', title: 'Watch a stop in 3D',
    text: 'Each stop can be replayed: the arm\'s joints in the seconds before it stopped, so you can see what it was doing.' },
  { hash: `#/robot/${S}/faults`, sel: '.stopstable [data-cause]', title: 'Note what caused it',
    text: 'When someone finds the cause, note it here. The next stops with the same sign show whether the fix held.' },
  { hash: '#/reports', sel: 'a[href="#/handover"]', title: 'Hand over the shift',
    text: 'A one-page sheet for the next shift: what needs looking at, the stops and what each robot did.' },
  ...(__WORKSPACES__ ? [{ hash: '#/overview', sel: '#wsSwitch', title: 'Four parts, one factory',
    text: 'Command is the business, Work is what you have promised, Site is the floor and Infrastructure is what connects it. Switch between them here. On a computer, press / to jump to any page by name.' }]
  : [{ hash: null, sel: '#jumpBtn', title: 'Jump anywhere',
    text: 'Press / to jump to a robot or a page by typing its name.' }])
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
