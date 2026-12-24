// The demo's log of simulated actions, read at start so every page shows what was done. The panel and its controls
// (sim-panel.js) load the first time a robot is picked.
import { simState, controlAdapter } from './engine/sim.js';

// H: what app.js gives (state, rerender, nameOf). redraw: the panel's own, once it has loaded.
export const sim = { H: null, key: '', actions: [], adapter: null, from: null, redraw: null };
const KEY = () => `halberd-sim-${sim.key}`;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY()) || '[]'); } catch { return []; } };
export const save = a => { try { localStorage.setItem(KEY(), JSON.stringify(a)); } catch { /* private window: the demo still works for this visit */ } };

// helpers: { state, demo, key, rerender, nameOf }
export function initSim(helpers) {
  Object.assign(sim, { H: helpers, key: helpers.key, actions: helpers.demo ? load() : [], adapter: controlAdapter(helpers.demo ? 'simulated' : 'live') });
  helpers.state.sim = helpers.demo ? simState(sim.actions) : null;
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-asset]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); import('./sim-panel.js').then(m => m.openAsset(a.dataset.asset, a)).catch(() => { if (a.href) location.href = a.href; });
  });
}
export const simActions = () => sim.actions;
export function resetSim() { sim.actions = []; save([]); sim.H.state.sim = simState([]); sim.H.rerender(); sim.redraw?.(); }
