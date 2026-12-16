// One tooltip for the whole app. Any element with data-tip shows it on hover
// and on keyboard focus; Escape hides it. The tip is linked to its element with
// aria-describedby while it shows, so screen readers read it too.
const tip = document.createElement('div');
tip.id = 'hbTip'; tip.className = 'tip hbtip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
let owner = null, timer = 0;

function place(el) {
  const r = el.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = innerHeight;
  tip.style.left = '0px'; tip.style.top = '0px'; tip.hidden = false;
  const t = tip.getBoundingClientRect();
  let x = r.left + r.width / 2 - t.width / 2; x = Math.max(8, Math.min(x, vw - t.width - 8));
  let y = r.bottom + 6; if (y + t.height > vh - 8 && r.top - t.height - 6 > 8) y = r.top - t.height - 6;
  tip.style.left = `${Math.round(x + scrollX)}px`; tip.style.top = `${Math.round(y + scrollY)}px`;
}
function show(el, now) {
  clearTimeout(timer);
  const run = () => {
    if (!el.isConnected || !el.dataset.tip) return;
    hide(); owner = el; tip.textContent = el.dataset.tip;
    if (!tip.isConnected) document.body.append(tip);
    const ids = (el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
    if (!ids.includes(tip.id)) el.setAttribute('aria-describedby', [...ids, tip.id].join(' '));
    place(el);
  };
  now ? run() : (timer = setTimeout(run, 250));
}
function hide() {
  clearTimeout(timer);
  if (owner) {
    const ids = (owner.getAttribute('aria-describedby') || '').split(' ').filter(i => i && i !== tip.id);
    ids.length ? owner.setAttribute('aria-describedby', ids.join(' ')) : owner.removeAttribute('aria-describedby');
  }
  owner = null; tip.hidden = true;
}
const tipOf = e => e.target instanceof Element ? e.target.closest('[data-tip]') : null;

addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const el = tipOf(e); if (el && el !== owner) show(el); else if (!el && owner) hide(); });
addEventListener('focusin', e => { const el = tipOf(e); if (el) show(el, true); else hide(); });
addEventListener('focusout', e => { if (owner && e.target === owner) hide(); });
// A "?" button (class qtip) toggles its tip on click, so it works by touch as well.
addEventListener('click', e => {
  const q = e.target instanceof Element ? e.target.closest('.qtip[data-tip]') : null;
  if (q) { e.preventDefault(); owner === q && !tip.hidden ? hide() : show(q, true); return; }
  if (owner && !owner.contains(e.target)) hide();
});
addEventListener('keydown', e => { if (e.key === 'Escape' && owner) hide(); });
addEventListener('hashchange', hide);
addEventListener('scroll', () => { if (owner) place(owner); }, { passive: true });
