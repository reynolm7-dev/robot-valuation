// What is urgent on each page of a menu: the Inbox's "Act now" items (engine/inbox.js) and nothing else, so the numbers beside the pages
// add up to what the Inbox says there is to act on. What is only to review or approve is counted beside Inbox alone.
// It comes with areas.js, as the numbers are only shown once every area is in.
const AREA = { approvals: 'approvals', drawings: 'orders', flow: 'production', orders: 'orders', people: 'people', profit: 'financials', money: 'financials', quality: 'quality', quotes: 'orders/quotes', readers: 'connections', stepwork: 'orders', stock: 'stock' };
const SOURCE = { order: 'orders', line: 'production' };
const pageOf = i => AREA[/^(?:fixed:)?([a-z]+):/.exec(i.id)?.[1]] || SOURCE[i.source] || 'maintenance';
export function countsByPage(B) {
  const n = {}, add = k => { n[k] = (n[k] || 0) + 1; };
  B.action.forEach(i => add(pageOf(i)));
  return n;
}
