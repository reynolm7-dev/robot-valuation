// app engine
// Example budgets and invoices for the demo factories, made from the same orders, parts, purchases and months as their other examples, so that what is
// over, what matches and what does not is worked out on the page and not written here. Pure functions, no I/O.
const DAY = 86400, iso = t => new Date(t * 1000).toISOString().slice(0, 10), cents = v => Math.round(v * 100);
// months: demoCosting().cost. purchases: demoStock().purchase. parts: demoParts(). orders: [{ id, name, made }], jobs: the site's.
export function demoMoney({ jobs = [], orders = [], parts = [], purchases = [], months = [], now }) {
  const at = days => Math.floor(now - days * DAY), day = days => iso(now - days * DAY), rec = (id, days, body) => ({ id, ...body, by: 'You', at: at(days), rev: 1 });
  const yes = (about, ref, lines, days, more = {}) => rec(`${about}.${ref}`, days, { about, ref, n: 1, state: 'approved', lines, why: null, madeBy: 'You', madeAt: at(days + 1), approvedBy: 'You', approvedAt: at(days), next: null, versions: [], ...more });
  const budget = [], invoice = [], part = o => parts.find(p => p.name === o.name);
  // A job's budget is its price less a fifth, by kind as such a job usually splits.
  const split = (o, share) => { const all = (part(o)?.price || 0) * (+jobs.find(j => j.id === o.id)?.qty || 0) * 0.8; return all > 0 ? Object.entries(share).map(([kind, v]) => ({ kind, cents: Math.round(cents(all * v) / 500) * 500 })) : []; };
  const usual = { material: 0.52, machine: 0.14, overhead: 0.3, delivery: 0.04 }, [first, second] = orders.filter(o => o.made > 0);
  if (second && split(second, usual).length) budget.push(yes('job', second.id, split(second, usual), 20));
  if (first && split(first, usual).length) { const then = split(first, usual), was = then.map(l => l.kind === 'material' ? { ...l, cents: Math.round(l.cents * 0.009) * 100 } : l);
    budget.push(yes('job', first.id, then, 12, { n: 2, why: 'The supplier’s price went up after the first quote.', versions: [{ n: 1, lines: was, why: null, by: 'You', at: at(26) }] })); }
  // Last month: what was agreed for outside work, or for the rest where there was none, was less than what it came to.
  const m = months[0], low = m?.outside > 0 ? 'outside' : 'other'; if (m) budget.push(yes('month', m.month, ['wages', 'rent', 'materials', 'outside', 'other'].filter(k => m[k] != null).map(k => ({ kind: k, cents: cents(k === low ? Math.round(m[k] * 0.8 / 50) * 50 : Math.ceil(m[k] * 1.04 / 100) * 100) })), 40));
  const bill = (id, days, body) => invoice.push(rec(id, days, { way: 'in', job: null, purchase: null, kind: null, date: day(days), due: day(days - 30), vat: null, cur: 'EUR', rate: null, rateOn: null, paid: null, why: null, whyBy: null, whyAt: null, ...body, ...(body.net && body.vat === undefined && { vat: Math.round(body.net * 0.23) }) }));
  const of = id => purchases.find(p => p.id === id), some = of('st-po-part'), all = of('st-po-got');
  if (some) bill('iv-part', 1, { number: 'T-3307', party: some.supplier, purchase: some.id, net: cents(some.qty * some.cost) });   // billed for all of it, though part was set aside
  if (all) bill('iv-got', 8, { number: '20118', party: all.supplier, purchase: all.id, net: cents(all.qty * all.cost), paid: day(2) });
  if (first) { bill('iv-haul', 6, { number: 'H-552', party: 'Example Haulage', job: first.id, kind: 'delivery', net: 8500 });
    const price = part(first)?.price, job = jobs.find(j => j.id === first.id); if (price && job?.customer) bill('iv-out', 5, { way: 'out', number: '1042', party: job.customer, job: first.id, net: cents(price * first.made) }); }
  return { budget, invoice };
}
