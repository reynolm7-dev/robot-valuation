// The choice of workspace (#/workspaces): four wide rows, one press each, and nothing that counts or warns. Number keys 1 to 4 work too.
import { page } from './app.js';
import { WORKSPACES } from './workspaces.js';
import { openSpace } from './workspace-bar.js';

addEventListener('keydown', e => { const w = WORKSPACES[e.key - 1]; if (w && document.querySelector('.ws-rows') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, select, textarea, dialog')) openSpace(w.key); });
export function spacesPage() {
  page(`<div class="ws-pick"><h1>Where do you want to work?</h1><p class="muted">Every workspace opens the same records.</p>
<ul class="ws-rows">${WORKSPACES.map((w, i) => `<li><button type="button" class="ws-row" data-space="${w.key}"><span class="ws-art"><img src="../img/spaces/${w.key}.webp" alt="" decoding="async"></span><span class="ws-words"><b>${w.label}</b><span>${w.say}</span><small>${w.eg}</small></span><kbd aria-hidden="true">${i + 1}</kbd></button></li>`).join('')}</ul></div>`, '');
  document.querySelectorAll('.ws-row').forEach(b => { b.onclick = () => openSpace(b.dataset.space); });
}
