// The example records a demo factory starts with. Every page that reads a kind gets the same ones, whichever page is opened first.
// records.js loads this file in a demo only, so none of it reaches a real site. What a person saves in the demo goes on top.
import { state, dataEnd, nameOf } from './app.js';
import { orderRows } from './order-rows.js';
import { allRows, fleetEnd } from './command.js';

const end = data => dataEnd() || fleetEnd(data.fleet) || Date.now() / 1000;
const SETS = [
  [['part', 'instruction'], async d => { const m = await import('./engine/demo-parts.js'); return { part: m.demoParts(d), instruction: m.demoInstructions(d, end(d)) }; }],
  [['method'], async d => ({ method: (await import('./engine/demo-parts.js')).demoMethods(d, end(d)) })],
  [['item', 'stock-move', 'supplier', 'purchase', 'receipt', 'offer'], async d => (await import('./engine/stock-demo.js')).demoStock({ factory: d.factory, orders: orderRows(), now: end(d), spares: d.settings.spares || [] })],
  [['inspection', 'hold', 'certificate', 'inspection-plan', 'measure'], async d => (await import('./engine/quality-demo.js')).demoRecords({ factory: d.factory, jobs: d.settings.jobs || [], hours: d.hours, partsCsv: d.partsCsv, qualityCsv: d.qualityCsv, end: end(d) })],
  [['closure'], async d => { const { demoClosures, demoParts } = await import('./engine/demo-parts.js'), { todayOf } = await import('./needs-people.js');
    return { closure: demoClosures({ station: demoParts(d)[1].route[0].station, today: todayOf() }) }; }],
  [['customer', 'contact', 'sent'], async d => (await import('./engine/customers.js')).demoCustomers({ now: Date.now() / 1000 })],
  [['cost', 'agreement', 'case'], async d => (await import('./engine/profit.js')).demoCosting({ factory: d.factory, end: end(d), robots: state.robots.map(r => ({ serial: r.serial, name: nameOf(r) })) })],
  [['budget', 'invoice'], async d => {
    const [{ demoMoney }, { demoStock }, { demoCosting }, { demoParts }] = await Promise.all([import('./engine/money-demo.js'), import('./engine/stock-demo.js'), import('./engine/profit.js'), import('./engine/demo-parts.js')]), orders = orderRows(), now = end(d);
    return demoMoney({ jobs: d.settings.jobs || [], orders, parts: demoParts(d), purchases: demoStock({ factory: d.factory, orders, now, spares: d.settings.spares || [] }).purchase, months: demoCosting({ factory: d.factory, end: now }).cost, now }); }],
  [['approval'], async d => ({ approval: (await import('./engine/approvals-demo.js')).demoApprovals({ factory: d.factory, robots: [...new Set(d.hours.map(h => h.robot.serial))].map(serial => ({ serial, name: d.settings.robots?.[serial]?.name || serial })), jobs: d.settings.jobs || [], end: end(d) }) })],
  [['limit', 'escalation', 'routine', 'equipment'], async d => (await import('./engine/readers-demo.js')).demoRecords(d, end(d))],
  [['person', 'incident', 'assessment', 'tooling', 'life', 'acceptance'], async d => { const a = allRows(); return (await import('./engine/people.js')).demoRecords(d.factory, [...a.rows, ...a.machines].map(r => ({ id: r.id, name: r.name, kind: r.kind, href: r.href })), end(d)); }],
];
export async function examples(data, kinds) {
  const sets = await Promise.all(SETS.filter(([ks]) => ks.some(k => kinds.includes(k))).map(([, make]) => make(data)));
  return Object.assign({}, ...sets);
}
