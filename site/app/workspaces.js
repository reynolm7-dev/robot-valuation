// The four workspaces (docs: UI-00 sections 2 to 4): what each is for, its menu, and which one every address belongs to. Left out of a build
// with HALBERD_WORKSPACES=0 (tools/build-site.mjs). A menu lists only pages that work on this site. workspace-bar.js draws it.
import { modulesFor, moduleOf } from './modules.js';

// pages: [address, label, the pages under it]. The first page is the one marked first, or else the first of the menu.
// groups: the menu's sections, in the same order: [name, its pages]. A short menu has none.
export const WORKSPACES = [
  { key: 'command', label: 'Command', say: 'How the business is doing, and what needs your decision.', eg: 'Approvals, financials, intelligence, reports',
    groups: [['Today', ['business', 'approvals']], ['The numbers', ['financials', 'intelligence', 'reports']]],
    pages: [['business', 'Business overview'], ['approvals', 'Approvals'], ['financials', 'Financials', [['financials', 'Cost and saving'], ['profit', 'Order profit'], ['money', 'Prices']]], ['intelligence', 'Intelligence'],
      ['reports', 'Reports', [['reports', 'Reports'], ['dashboards', 'Dashboards'], ['scorecard', 'Scorecard']]]] },
  { key: 'work', label: 'Work', say: 'What you have promised, and whether you can make it on time.', eg: 'Orders, jobs, materials, people, quality',
    groups: [['Selling', ['orders', 'customers', 'orders/quotes']], ['Making it', ['orders/plan', 'stock', 'people', 'quality']]],
    pages: [['orders', 'Orders and jobs', [['orders', 'Orders'], ['jobs', 'Jobs']]], ['customers', 'Customers'], ['orders/quotes', 'Quotes'], ['orders/plan', 'Planning'], ['stock', 'Materials'], ['people', 'People'], ['quality', 'Quality', [['quality', 'Checks and holds'], ['parts', 'Trace parts']]]] },
  { key: 'site', label: 'Site', say: 'What is happening on the factory floor.', eg: 'Cells, map, fleet, production, maintenance',
    groups: [['The floor', ['cell', 'overview', 'map', 'fleet']], ['Keeping it running', ['production', 'maintenance', 'safety', 'shifts']]],
    pages: [['cell', 'Cell'], ['overview', 'Overview'], ['map', 'Map'], ['fleet', 'Fleet', [['fleet', 'Fleet'], ['line', 'Line']]], ['production', 'Production', [['production', 'Production'], ['flow', 'Flow']]], ['maintenance', 'Maintenance', [['maintenance', 'Maintenance'], ['findings', 'Findings']]], ['safety', 'Safety'], ['shifts', 'Shifts']] },
  { key: 'infra', label: 'Infrastructure', say: 'What the factory is made of and how it is connected.', eg: 'Connections, data health, factory design',
    pages: [['connections', 'Connections', [['connections', 'Connections'], ['readers', 'Data health']]], ['factories', 'Factory design']] },
];
// Whose workspaces are whose (UI-00 section 8). This sorts the menu and is no permission: a page of another workspace still opens from a
// link or Jump to, and the database decides what may be read and changed. A role not named here, a demo or a site without roles has all four.
const FOR = { manager: ['command', 'work', 'site'], technician: ['site'] };
export const spacesFor = role => FOR[role] ? WORKSPACES.filter(w => FOR[role].includes(w.key)) : WORKSPACES;
export const spaceOf = key => WORKSPACES.find(w => w.key === key) || null;
// Whether a page works on this site: the newer ones do where the site can hold their records.
const works = (key, data) => { if (key === 'profit' && ['technician', 'viewer'].includes(data.own?.role)) return false;   // who sees costs: limit.js
  const m = moduleOf(key.split('/')[0]); return key.includes('/') ? !!(data.demo || data.keeps) : !m || modulesFor(data).includes(m); };
// A workspace's menu on this site: [{ key, label, under: [[key, label]], home, group }], its pages that work. home: the address it has in
// the list above, whatever it opens here. A page that does not is left out, and
// one whose own page does not but has another under it opens that.
export const menuOf = (space, data) => space.pages.flatMap(([key, label, under = [[key, label]]]) => { const on = under.filter(([k]) => works(k, data)); return on.length ? [{ key: on[0][0], label, under: on.length > 1 ? on : [], home: key, group: space.groups?.find(([, keys]) => keys.includes(key))?.[0] || '' }] : []; });
export const firstOf = (space, data) => `#/${menuOf(space, data)[0].key}`;

// Pages that sit under one of a menu's: their address, and the page they are marked as.
const UNDER = { home: 'overview', today: 'overview', tv: 'overview', timeline: 'overview', robots: 'fleet', compare: 'scorecard', plan: 'line', notes: 'maintenance', why: 'maintenance', handover: 'shifts', explore: 'scorecard', periods: 'scorecard',
  weeks: 'reports', journal: 'reports', history: 'reports', month: 'reports', trial: 'reports', dayone: 'reports', report: 'reports', factory: 'factories', connect: 'connections', apps: 'connections' };
// One record that every workspace opens: it stays open when the workspace is switched.
export const isRecord = hash => /^#\/(robot|machine|job|finding)\/[^/]/.test(hash);
const HOME = { robot: 'site', machine: 'site', finding: 'site', job: 'work' };
// Where an address is: the workspace, the page of its menu and the page under that. now: the workspace open, kept by a record and by
// the pages that belong to none (Inbox, George, Settings, the account).
export function placeOf(hash, now, data, mine = WORKSPACES) {
  const parts = hash.replace(/^#\//, '').split('?')[0].split('/'), name = UNDER[parts[0]] || parts[0], full = `${parts[0]}/${parts[1]}`;
  for (const at of [full, name]) for (const space of mine) for (const item of menuOf(space, data)) if (item.key === at || item.under.some(([k]) => k === at)) return { space, item, at, own: true };
  const has = key => mine.find(w => w.key === key), home = has(HOME[parts[0]]);
  return { space: has(now) || home || has('site') || mine[0], item: null, at: null, own: !!home };
}
