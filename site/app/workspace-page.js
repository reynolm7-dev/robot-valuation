// The choice of workspace (#/workspaces): a wide row for each workspace the person has, one press each, and nothing that counts or
// warns. Number keys work too. Someone with one workspace goes straight to it.
import { page, state } from './app.js';
import { openSpace, mySpaces, landing } from './workspace-bar.js';

addEventListener('keydown', e => { const w = mySpaces(state.data)[e.key - 1]; if (w && document.querySelector('.ws-rows') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, select, textarea, dialog')) openSpace(w.key); });
export function spacesPage() {
  const mine = mySpaces(state.data); if (mine.length === 1) return location.replace(landing(state.data));
  page(`<div class="ws-pick"><h1>Where do you want to work?</h1><p class="muted">Every workspace opens the same records.</p>
<ul class="ws-rows">${mine.map((w, i) => `<li><button type="button" class="ws-row" data-space="${w.key}"><span class="ws-art"><img src="../img/spaces/${w.key}.webp" alt="" decoding="async"></span><span class="ws-words"><b>${w.label}</b><span>${w.say}</span><small>${w.eg}</small></span><kbd aria-hidden="true">${i + 1}</kbd></button></li>`).join('')}</ul></div>`, '');
  document.querySelectorAll('.ws-row').forEach(b => { b.onclick = () => openSpace(b.dataset.space); });
}
