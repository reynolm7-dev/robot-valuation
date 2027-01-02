// How a step of a released order reads, the same on Work, on the plan and on the order's own page. What a person reported is always called reported:
// the parts a cell counts by itself are another figure.
import { state, num, words, nameOf } from './app.js';
import { stepsOf } from './engine/stepwork.js';
import { mark } from './marks.js';
import { handMachines } from './hand-machines.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many;
export const nameAt = id => { const r = state.robots.find(x => x.serial === id); return r ? nameOf(r) : (state.machines || []).find(x => x.m.id === id)?.m.machine.name || handMachines().find(m => m.id === id)?.name || id; };
export const stateText = x => ({ blocked: `${mark('act')}Stopped`, done: `${mark('ok')}Reported finished`, checking: `${mark('watch')}Waits for its check`, going: 'In progress', waiting: x.held ? `${mark('watch')}${x.held.unread ? 'Hold not known' : 'On hold'}` : x.ready ? 'Can start' : `Waits for step ${x.n - 1}` })[x.state];
export const madeText = x => x.good == null ? '' : `${num(x.good)} good${x.scrap ? `, ${num(x.scrap)} scrap` : ''}${x.rework ? `, ${num(x.rework)} waiting for rework` : ''}`;
export const workText = x => x.minutes == null ? 'How long it takes is not known' : `About ${x.minutes < 60 ? `${Math.max(1, Math.round(x.minutes))} min` : `${num(Math.floor(Math.round(x.minutes) / 60))} h${Math.round(x.minutes) % 60 ? ` ${Math.round(x.minutes) % 60} min` : ''}`} of work`;

export function orderSteps(o, work, held = false) {
  const all = stepsOf(o, work || [], held); if (!all.length) return '<p class="small muted">Its part has no route, so the plan has no steps for it. <a href="#/flow/parts">Add the route in Flow</a></p>';
  const done = all.filter(x => x.state === 'done').length, stop = all.some(x => x.state === 'blocked');
  return `<details class="od-more"${stop ? ' open' : ''}><summary>${words(all.length, true)} ${s(all.length, 'step')}${done ? `, ${words(done)} reported finished` : ''}${stop ? ', one or more stopped' : ''}</summary><ol class="od-basis">${all.map(x => `<li><a href="#/orders/work/${encodeURIComponent(x.station)}">${esc(x.place || nameAt(x.station))}</a>: ${esc(x.note || 'no note')}<span class="small muted od-sub">${stateText(x)}${madeText(x) && `. ${madeText(x)} reported`}${x.state === 'blocked' ? `. ${esc(x.now.why)}` : ''}</span></li>`).join('')}</ol></details>`;
}
