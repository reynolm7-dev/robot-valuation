// What the newer areas' pages need a person for, for the site's one inbox (command.js siteInbox, engine/inbox.js). Loaded by
// app.js once the first page is drawn and the browser has nothing to do, never as a part of start-up. Each area's items come from
// the same small file its own page works from (needs-*.js), so the two can't say different things.
import { countsByPage } from './page-counts.js';
import { state } from './app.js';
import { modulesFor } from './modules.js';
import { loadRecords } from './records.js';
import { inbox, askAreas } from './engine/inbox.js';
import { AREAS as NAMES } from './engine/steps.js';

// In the order that wins where two say the same (engine/inbox.js `same`): a robot that sends nothing is Readers' to name, and a
// cell that stopped with orders on it is Orders' before it is Flow's.
// The third is the page it is a part of, when that has another name.
const AREAS = [
  ['readers', () => import('./needs-readers.js')], ['orders', () => import('./needs-orders.js')], ['flow', () => import('./needs-flow.js')],
  ['stock', () => import('./needs-stock.js')], ['approvals', () => import('./needs-approvals.js')], ['people', () => import('./needs-people.js')],
  ['profit', () => import('./needs-profit.js')], ['money', () => import('./needs-money.js'), 'profit'], ['quality', () => import('./needs-quality.js')], ['quotes', () => import('./needs-quotes.js'), 'orders'],
  ['drawings', () => import('./needs-drawings.js'), 'orders'], ['stepwork', () => import('./needs-stepwork.js'), 'orders'],
];
let here = { data: null, areas: [], asked: [] };
const CALLED = __WORKSPACES__ ? { ...NAMES, readers: 'Data health', stock: 'Materials', stepwork: 'Work at each step' } : NAMES;
// Kept for each area until something it reads has changed: { key, value }.
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const keeping = (area, key, work) => { if (!area.kept || !same(area.kept.key, key)) area.kept = { key, value: work() }; return area.kept.value; };

// The areas this site has, with the records they read. One whose code or records can't be had is left out, and its page says why.
// A site whose database can't hold records is never asked for them: its areas say what the readings alone show.
export async function loadAreas(data) {
  const on = new Set(modulesFor(data).map(m => m.key)), can = data.demo || data.keeps, failed = () => null;
  const mine = AREAS.filter(([k, , page = k]) => on.has(page)), found = (await Promise.all(mine.map(([key, load]) => load().then(m => ({ key, ...m }), failed)))).filter(Boolean);
  const kinds = [...new Set(found.flatMap(a => a.KINDS))];
  // One request for them all; if it is refused, each area asks for its own, so that one kind doesn't take the rest with it.
  let areas = found; if (can) try { await loadRecords(data, kinds); } catch { areas = (await Promise.all(found.map(a => loadRecords(data, a.KINDS).then(() => a, failed)))).filter(Boolean); }
  areas = (await Promise.all(areas.map(a => a.load ? a.load(data).then(() => a, failed) : a))).filter(Boolean);   // what isn't a record is the area's own to read
  here = { data, areas, asked: mine.map(([k]) => k) };
}

// Their items now: { areas, read } for the inbox, and the names of those that could not be read (missed). input: the rest of what the inbox is made from. Worked out again only when
// something they read has changed: a save (each list of records and of settings is a new one then), the readings, a simulated
// stop, or the hour. Tasks and what was said about a problem are read by Approvals alone, as is what is suggested, so the usual
// save, a task, leaves the others as they are. A failure is not kept.
export function areaItems(input) {
  const data = state.data; if (here.data !== data) return {};
  const { work, findings, ...rest } = data.settings, all = [state.robots, state.machines, state.site, state.sim, Math.floor(Date.now() / 3600e3), data.quotes, data.drawings, data.plan, ...Object.values(rest)];
  const said = [work, findings, [...input.suggestions.map(s => s.key), '', ...input.skip].join('|')];
  const got = askAreas(here.areas.map(a => ({ key: a.key, needs: () => keeping(a, [...all, ...a.KINDS.map(k => data.records?.[k]), ...(a.key === 'approvals' ? said : [])], () => a.needs(() => inbox(input))) })));
  return { ...got, countsByPage, missed: here.asked.filter(k => !got.read.includes(k)).map(k => CALLED[k]) };
}
