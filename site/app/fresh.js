// How fresh each machine's readings are, as every page says it with the four workspaces on (UI-01 section 6). The rule is
// engine/freshness.js; here it is given the site's clock and shifts, and drawn. Imported only behind the workspaces switch.
import { H } from './command.js';
import { esc } from './api.js';
import { freshOf, lastHeard, siteFresh, freshSays } from './engine/freshness.js';
import { shiftsFor } from './engine/shifts.js';

const clock = () => H.state.data.demo ? H.dataEnd() || Infinity : Date.now() / 1000;
// hours: a machine's hourly files. A robot that only the demo has gives the time of its last hour instead.
export const freshHours = hours => freshOf({ ...lastHeard(hours), now: clock(), cfg: shiftsFor(hours, H.state.site) || H.state.site, demo: !!H.state.data.demo });
export const freshAt = last => freshOf({ last: last || null, now: clock(), cfg: H.state.site, demo: !!H.state.data.demo });
export const freshSite = all => siteFresh([...all.rows, ...all.machines]);
export { freshSays };

// A line on the floor beside an area's name, where something in it has stopped sending. items: the layout's, each with its area.
export function quietNotes(all, items) {
  const by = new Map([...all.rows, ...all.machines].map(r => [r.id, r])), out = {};
  for (const area of new Set(items.map(i => i.area))) {
    const here = items.filter(i => i.area === area).map(i => by.get(i.id)).filter(Boolean), quiet = here.filter(r => r.fresh?.old);
    if (quiet.length) out[area] = { text: here.length === 1 ? quiet[0].fresh.text : quiet.length === 1 ? `${quiet[0].name}: ${quiet[0].fresh.word.toLowerCase()}` : `${quiet.length} of ${here.length} not sending`, tone: '' };
  }
  return out;
}

const MARKS = { live: 'on', simulated: 'on', closed: 'off', historical: 'off', delayed: 'late', disconnected: 'gone', unknown: 'gone' };
// top: for the line under a page's title. When the readings are old it turns the page's figures soft and takes off their change.
export const freshHtml = (f, { top = false } = {}) => f ? `<span class="fr fr-${MARKS[f.state]}${top ? ' fr-top' : ''}${f.old ? ' fr-old' : ''}" data-fresh="${f.state}">${esc(f.text)}</span>` : '';
// What a robot is doing, or that it is not known: the word for its status cell, its card and its key figure.
export const statusWord = r => r.fresh && (r.fresh.old || r.fresh.state === 'closed') ? r.fresh.word : r.status || 'Offline';
// Its health can't be called fine from readings that stopped coming. A problem already found still stands.
export const healthKnown = r => !r.fresh?.old || r.fresh.state === 'delayed' || r.level === 'act' || r.level === 'watch';
