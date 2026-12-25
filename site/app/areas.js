// What the newer areas' pages need a person for, for the site's one inbox (command.js siteInbox, engine/inbox.js). Loaded by
// app.js once the first page is drawn and the browser has nothing to do, never as a part of start-up. Each area's items come from
// the same small file its own page works from (needs-*.js), so the two can't say different things.
import { state } from './app.js';
import { modulesFor } from './modules.js';
import { loadRecords } from './records.js';
import { inbox, askAreas } from './engine/inbox.js';

// In the order that wins where two say the same (engine/inbox.js `same`): a robot that sends nothing is Readers' to name, and a
// cell that stopped with orders on it is Orders' before it is Flow's.
const AREAS = [
  ['readers', () => import('./needs-readers.js')], ['orders', () => import('./needs-orders.js')], ['flow', () => import('./needs-flow.js')],
  ['stock', () => import('./needs-stock.js')], ['approvals', () => import('./needs-approvals.js')], ['people', () => import('./needs-people.js')],
  ['profit', () => import('./needs-profit.js')], ['quality', () => import('./needs-quality.js')],
];
let here = { data: null, areas: [], kinds: [] }, kept = { key: [], value: null };

// The areas this site has, with the records they read. One whose code or records can't be had is left out, and its page says why.
// A site whose database can't hold records is never asked for them: its areas say what the readings alone show.
export async function loadAreas(data) {
  const on = new Set(modulesFor(data).map(m => m.key)), can = data.demo || data.keeps, failed = () => null;
  const found = (await Promise.all(AREAS.filter(([k]) => on.has(k)).map(([key, load]) => load().then(m => ({ key, ...m }), failed)))).filter(Boolean);
  const kinds = [...new Set(found.flatMap(a => a.KINDS))];
  // One request for them all; if it is refused, each area asks for its own, so that one kind doesn't take the rest with it.
  let areas = found; if (can) try { await loadRecords(data, kinds); } catch { areas = (await Promise.all(found.map(a => loadRecords(data, a.KINDS).then(() => a, failed)))).filter(Boolean); }
  here = { data, areas, kinds };
}

// Their items now: { areas, read } for the inbox. input: the rest of what the inbox is made from. Worked out again only when
// something it reads has changed: a save (settings and each list of records are new ones then), the readings, a simulated stop,
// what is suggested, or the hour.
export function areaItems(input) {
  const data = state.data; if (here.data !== data) return {};
  const key = [data, data.settings, state.robots, state.machines, state.site, state.sim, Math.floor(Date.now() / 3600e3), ...here.kinds.map(k => data.records?.[k]),
    [...input.suggestions.map(s => s.key), '', ...input.skip].join('|')];
  if (kept.value && key.length === kept.key.length && key.every((v, i) => v === kept.key[i])) return kept.value;
  return (kept = { key, value: askAreas(here.areas, () => inbox(input)) }).value;
}
