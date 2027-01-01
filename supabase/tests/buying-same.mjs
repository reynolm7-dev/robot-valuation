// The same requests put to the demo's rules (monitor/buying.mjs, monitor/goods-in.mjs) and to the database (buying.sql): both must keep and
// refuse the same, in the same words, and end with the same records.  sql: prints the SQL.  check: reads what it answered.
import { supplierRefusal, keepSupplier, purchaseRefusal, keepPurchase, offerRefusal, addDays } from '../../monitor/buying.mjs';
import { goodsIn } from '../../monitor/goods-in.mjs';
const D = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Dublin' }), d = n => addDays(D, n);
const sup = (id, more) => ['supplier', id, more], buy = (id, more) => ['purchase', id, more], off = (id, more) => ['offer', id, more], go = (kind, id, more) => ['goods', id, { do: kind, id, ...more }], gone = (kind, id) => ['gone', id, kind];
const yes = { state: 'approved', why: ' Good work. ', evidence: 'Certificate seen', until: d(300) }, set = (id, more) => ['set', id, more];
const ask = { item: 'bar', name: 'Bar', unit: 'pc', qty: 100, cost: 2, costBasis: 'list', supplier: 'Alpha', state: 'draft', received: 0 }, quote = { item: 'bar', supplier: 'Alpha', each: 2, breaks: [], min: null, delivery: 0, cur: 'EUR', got: D };
const STEPS = [
  sup('a', { name: ' Alpha ', note: ' Phone ' }), sup('a2', { name: 'ALPHA' }), sup('x', { name: '  ' }), sup('x', { name: 'x'.repeat(61) }), sup('x', {}), sup('b', { name: 'Beta', state: 'great' }), ...['why', 'evidence', 'until'].map(k => sup('b', { name: 'Beta', ...yes, [k]: '' })), sup('b', { name: 'Beta', ...yes, until: d(-1) }), sup('b', { name: 'Beta', ...yes, until: '2027-02-30' }),
  sup('b', { name: 'Beta', ...yes, state: 'conditions' }), sup('b', { name: 'Beta', ...yes, state: 'conditions', conditions: 'Small orders', saidBy: 'The owner', saidAt: 1, extra: 1 }), sup('c', { name: 'Gamma', state: 'stopped', why: '' }), sup('c', { name: 'Gamma', state: 'stopped', why: 'Burrs.', evidence: 'dropped' }), set('b', { name: 'Other' }), set('b', { note: 'Mail' }), gone('supplier', 'b'), sup('e', { name: 'Eps', ...yes, until: D }),
  buy('p', { ...ask, state: 'approved' }), buy('p', { ...ask, qty: 0 }), buy('p', { ...ask, qty: '5' }), buy('p', { ...ask, cost: -1 }), buy('p', { ...ask, delivery: -1 }), buy('p', { ...ask, expected: 'soon' }), buy('p', { ...ask, received: 5 }), buy('p', { ...ask, state: 'gone' }), buy('p', { ...ask, askedBy: 'The owner', version: 7, versions: [1], approvedBy: 'X' }),
  set('p', { state: 'ordered' }), set('p', { state: 'approved' }), set('p', { state: 'approved', supplier: 'Nobody ' }), set('p', { state: 'approved', supplier: 'gamma' }), set('p', { state: 'approved', supplier: '' }), set('p', { item: 'rod' }), set('a', yes), set('p', { cost: 2.5, qty: 90 }), set('p', { cost: 2, qty: 100, offer: { id: 'o', total: 200 }, chose: { why: '', of: 3 } }),
  set('p', { state: 'approved', approvedBy: 'X', offer: undefined, chose: undefined }), set('p', { supplier: 'Beta' }), set('p', { supplier: 'Beta', state: 'ordered' }), set('p', { supplier: 'Beta', state: 'ordered', changed: 'x' }), set('p', { supplier: 'Gamma', changed: 'x' }), set('p', { state: 'draft' }), set('p', { state: 'rejected' }), set('p', { supplier: 'Beta', delivery: 10, changed: ' Alpha has none ' }), set('p', { expected: d(5) }),
  set('p', { state: 'ordered' }), set('p', { state: 'approved' }), set('p', { expected: d(9) }), set('p', { state: 'received' }), set('p', { waiting: 3 }), set('p', { receivedOn: D }), gone('purchase', 'p'), ['receipt', 'zz', { purchase: 'p' }], ['stock-move', 'zz', { item: 'bar', qty: 5, why: 'received' }], ['stock-move', 'm', { item: 'bar', qty: 1, why: 'count' }],
  go('dance', 'r1', {}), go('arrive', 'r1', { purchase: 'none', qty: 5, on: D }), go('arrive', 'r1', { purchase: 'p', qty: 0, on: D }), go('arrive', 'r1', { purchase: 'p', qty: '5', on: D }), go('arrive', 'r1', { purchase: 'p', qty: 5, on: d(1) }), go('arrive', 'r1', { purchase: 'p', qty: 5 }), go('arrive', 'r1', { purchase: 'p', qty: 60.1, on: d(-1), batch: ' Lot 1 ', doc: 'DN 5' }), go('arrive', 'r1', { purchase: 'p', qty: 60.1, on: d(-1), batch: 'Lot 1', doc: 'DN 5' }), go('arrive', 'r1', { purchase: 'p', qty: 61, on: D }),
  go('check', 'r9', { good: 1 }), go('check', 'r1', { good: 61, saw: 'x' }), go('check', 'r1', { saw: 'x' }), go('check', 'r1', { good: 60.1 }), go('check', 'r1', { good: 50, saw: 'x' }), go('check', 'r1', { good: 50, saw: 'x', why: 'Bent', paid: -1 }), go('settle', 'r1', { what: 'back', why: 'x' }), go('check', 'r1', { good: 50.05, saw: ' Measured five ', why: ' Bent. ', paid: 2.2 }), go('check', 'r1', { good: 50.05, saw: 'x' }), go('check', 'r1', { good: 1, saw: 'x' }),
  set('p', { qty: 60, changed: 'Less' }), set('p', { supplier: 'Alpha', changed: 'x' }), set('p', { qty: 110, changed: 'More' }), set('c', { ...yes }), set('b', { state: 'stopped', why: 'Late' }), set('p', { qty: 120, changed: 'More' }), set('p', { expected: d(20) }),
  go('settle', 'r1', { what: 'eat', why: 'x' }), go('settle', 'r1', { what: 'back' }), go('settle', 'r1', { what: 'back', why: 'x', again: true, expected: 'soon' }), go('settle', 'r1', { what: 'back', why: ' They send more ', again: true, expected: d(30) }), go('settle', 'r1', { what: 'back', why: 'x' }), go('settle', 'r1', { what: 'accept', why: 'x' }),
  go('arrive', 'r2', { purchase: 'p', qty: 9.95, on: D }), go('check', 'r2', { good: 0, saw: 'Looked', why: 'Rust' }), go('settle', 'r2', { what: 'accept', why: 'Only the skin' }), go('arrive', 'r3', { purchase: 'p', qty: 40, on: D, batch: 'Lot 2' }), go('arrive', 'r4', { purchase: 'p', qty: 10, on: D }), go('check', 'r4', { good: 9, saw: 'Counted', why: 'One short' }), go('settle', 'r4', { what: 'scrap', why: 'Bent' }), go('check', 'r3', { good: 40, saw: 'Counted' }), go('arrive', 'r5', { purchase: 'p', qty: 1, on: D }), set('p', { state: 'cancelled' }), set('p', { expected: d(1) }),
  buy('q', { ...ask, supplier: 'Gamma' }), set('q', { state: 'approved' }), set('q', { state: 'ordered', expected: '' }), go('arrive', 's1', { purchase: 'q', qty: 100, on: D }), set('q', { state: 'cancelled', said: ' Enough ', qty: 4 }), go('check', 's1', { good: 0, saw: 'Looked', why: 'Wrong' }), go('settle', 's1', { what: 'back', why: 'Wrong' }),
  buy('r', ask), set('r', { state: 'approved' }), set('a', { state: 'stopped', why: 'Shut.' }), set('r', { state: 'ordered' }), set('r', { state: 'cancelled' }), buy('t', { ...ask, supplier: 'Eps' }), set('t', { state: 'rejected', said: 'No' }), set('t', { state: 'draft' }), buy('u', ask), gone('purchase', 'u'),
  buy('w', { ...ask, supplier: 'Eps', qty: 10 }), set('w', { state: 'approved' }), set('w', { state: 'ordered' }), go('arrive', 'w1', { purchase: 'w', qty: 4, on: D }), go('check', 'w1', { good: 4, saw: 'x' }), set('w', { qty: 4, changed: 'Enough' }),
  off('o', quote), ...[{ supplier: '' }, { each: 0 }, { each: '2' }, { breaks: 5 }, { breaks: [{ from: 0, each: 1 }] }, { breaks: [{ from: 5 }] }, { breaks: Array(11).fill({ from: 1, each: 1 }) }, { min: 0 }, { delivery: -1 }, { cur: 'pounds' }, { cur: undefined }, { cur: 'GBP', rate: 0 }, { cur: 'GBP', rate: 1.2 }, { cur: 'GBP', rate: 1.2, rateOn: d(1) }, { days: 1.5 }, { days: 1001 }, { until: 'soon' }, { got: d(1) }, { got: '' }].map(x => off('bad', { ...quote, ...x })), off('o2', { ...quote, cur: 'GBP', rate: 1.2, rateOn: D, days: 0, until: d(1), breaks: [{ from: 5, each: 1 }] }), gone('offer', 'o2'),
];
const MARK = '~~', q = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Same buying', repeat('5', 64), '{"timezone":"Europe/Dublin"}');
insert into public.monitor_site_members (site_id, user_id, role) select id, '00000000-0000-0000-0000-0000000000a1', 'owner' from public.monitor_sites where name = 'Same buying';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same buying' $$;
create function pg_temp.step(p_n int, k text, p_id text, a jsonb) returns void language plpgsql as $$
declare s uuid := pg_temp.s(); r jsonb := 'null'; o public.monitor_records; begin
  if k = 'goods' then r := to_jsonb(jsonb_array_length(public.monitor_goods(s, a)));
  elsif k = 'gone' then perform public.monitor_remove_record(s, a #>> '{}', p_id, (select rev from public.monitor_records where site_id = s and kind = a #>> '{}' and id = p_id));
  elsif k = 'set' then select * into o from public.monitor_records where site_id = s and kind in ('supplier', 'purchase') and id = p_id;
    perform public.monitor_save_record(s, o.kind, p_id, (o.body || (a -> 'put')) - array(select jsonb_array_elements_text(a -> 'drop')), o.rev);
  else perform public.monitor_save_record(s, k, p_id, a); end if;
  insert into said values (p_n, r);
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;
select public.monitor_save_record(pg_temp.s(), 'item', 'bar', '{"name":"Bar","unit":"pc","cost":1,"costBasis":"list"}');`);
  // A page sends the whole record with the change on it: what is undefined here was not sent at all.
  STEPS.forEach(([k, id, a], n) => console.log(`select pg_temp.step(${n}, ${q(k)}, ${q(id)}, ${q(JSON.stringify(k === 'set' ? { put: a, drop: Object.keys(a).filter(f => a[f] === undefined) } : k === 'goods' ? { ...a, seq: n } : a))});`));
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'who', (select who from public.monitor_records where site_id = pg_temp.s() limit 1),
  'all', (select jsonb_object_agg(kind || ' ' || id, body) from public.monitor_records where site_id = pg_temp.s()))::text;
delete from public.monitor_sites where name = 'Same buying';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), all = { 'item bar': { name: 'Bar', unit: 'pc', cost: 1, costBasis: 'list' } }, me = { by: db.who, at: 'now' }, clean = o => JSON.parse(JSON.stringify(o));
  const list = kind => Object.entries(all).filter(([k]) => k.startsWith(`${kind} `)).map(([k, v]) => ({ ...v, id: k.slice(kind.length + 1) })), one = (kind, id) => list(kind).find(r => r.id === id) || null;
  const said = STEPS.map(([k, id, a], n) => { try {
    const S = { suppliers: list('supplier'), today: D }, no = w => { if (w) throw new Error(w); };
    if (k === 'goods') { const out = goodsIn({ items: list('item'), purchases: list('purchase'), receipts: list('receipt') }, clean(a), { ...me, seq: n, today: D, boss: true }); for (const r of out) all[`${r.kind} ${r.id}`] = clean(r.body); return out.length; }
    const kind = k === 'set' ? one('supplier', id) ? 'supplier' : 'purchase' : k === 'gone' ? a : k, was = one(kind, id), now = k === 'gone' ? null : k === 'set' ? clean({ ...was, ...a }) : clean(a); if (now) delete now.id;
    if (kind === 'supplier') no(supplierRefusal(was, now, S)); else if (kind === 'purchase') no(purchaseRefusal(was, now, S)); else if (kind === 'offer') now && no(offerRefusal(now, D)); else if (kind === 'receipt' || now.why === 'received') no('what came is written down at Goods in');
    if (!now) delete all[`${kind} ${id}`]; else { const { id: _, ...body } = kind === 'supplier' ? keepSupplier(was, now, me) : kind === 'purchase' ? keepPurchase(was, now, me) : now; all[`${kind} ${id}`] = clean(body); }
    return null; } catch (e) { return e.message; } });
  // Times are the database's own; key order differs in what it gives back.
  const flat = (v, k) => /^(.*At|at)$/.test(k) && v != null ? 'then' : v && typeof v === 'object' ? Array.isArray(v) ? v.map(x => flat(x)) : Object.fromEntries(Object.keys(v).sort().map(f => [f, flat(v[f], f)])) : v;
  let bad = 0; const same = (x, y, what) => { x = JSON.stringify(flat(x)); y = JSON.stringify(flat(y)); if (x !== y) { bad++; console.error(`differs, ${what}:\n  demo      ${x}\n  database  ${y}`); } };
  said.forEach((x, n) => same(x, db.said[n], `step ${n} ${JSON.stringify(STEPS[n]).slice(0, 120)}`));
  for (const k of new Set([...Object.keys(all), ...Object.keys(db.all)])) same(all[k], db.all[k], k);
  const no = said.filter(x => typeof x === 'string').length; if (no < 50 || said.length - no < 40) { bad++; console.error(`${no} refused of ${said.length}`); }
  if (bad) process.exit(1); console.log(` buying: demo and database agree on ${said.length} requests, ${no} of them refused`);
}
