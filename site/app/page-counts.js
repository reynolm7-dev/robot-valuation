// Which page of a menu has an item of the Inbox (engine/inbox.js), so the numbers beside the pages add up to the one beside Inbox.
// It comes with areas.js, as the numbers are only shown once every area is in.
const AREA = { approvals: 'approvals', drawings: 'orders', flow: 'production', orders: 'orders', people: 'people', profit: 'financials', quality: 'quality', quotes: 'orders/quotes', readers: 'connections', stepwork: 'orders', stock: 'stock' };
const SOURCE = { order: 'orders', line: 'production' };
const pageOf = i => AREA[/^(?:fixed:)?([a-z]+):/.exec(i.id)?.[1]] || SOURCE[i.source] || 'maintenance';
export function countsByPage(B) {
  const n = {}, add = k => { n[k] = (n[k] || 0) + 1; };
  B.approval.forEach(() => add('approvals')); [...B.action, ...B.review].forEach(i => add(pageOf(i)));
  return n;
}
