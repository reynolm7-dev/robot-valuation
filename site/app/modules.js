// Pages added after the first release, one line each. Every one loads when it is first opened, so the start stays small.
//   key    the address: #/<key>, with what follows it handed to the page as (arg, sub)
//   group  the section of the menu it sits in (app.js RAIL_GROUPS)
//   load   the module, whose modulePage(arg, sub) draws it
//   real   true when it works on a real site from data Halberd already has. The rest keep records of their own, so on a real
//          site they are listed only once the database can hold them (records.js, supabase/records.sql).
export const MODULES = [
  { key: 'cell', label: 'Cell', group: 'factory', real: true, load: () => import('./cell-page.js') },
  { key: 'approvals', label: 'Approvals', group: 'tasks', real: true, load: () => import('./approvals-page.js') },
  { key: 'orders', label: 'Orders', group: 'factory', real: true, load: () => import('./orders-page.js') },
  { key: 'customers', label: 'Customers', group: 'records', load: () => import('./customers-page.js') },
  { key: 'flow', label: 'Flow', group: 'factory', load: () => import('./flow-page.js'), real: true },
  { key: 'stock', label: 'Stock', group: 'records', load: () => import('./stock-page.js') },
  { key: 'quality', label: 'Quality', group: 'records', load: () => import('./quality-page.js') },
  { key: 'profit', label: 'Profit', group: 'records', load: () => import('./profit-page.js'), real: true },
  { key: 'people', label: 'People', group: 'records', load: () => import('./people-page.js') },
  { key: 'dashboards', label: 'Dashboards', group: 'agent', load: () => import('./dashboards-page.js'), real: true },
  { key: 'readers', label: 'Readers', group: 'setup', real: true, load: () => import('./readers-page.js') },
];
export const moduleOf = key => MODULES.find(m => m.key === key);
// Which of them this site can use. records: whether its database can hold their records (data.keeps, set when the site loads).
export const modulesFor = data => MODULES.filter(m => data && (data.demo || m.real || data.keeps));
