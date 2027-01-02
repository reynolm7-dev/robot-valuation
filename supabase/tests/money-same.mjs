// The same budgets, invoices and hours put to the demo's rules (monitor/budget.mjs, invoice.mjs, stepwork.mjs) and to the database (money.sql, stepwork.sql): both must
// keep and refuse the same, in the same words, and end with the same lists.  sql: prints the SQL.  check: reads what it answered.
import { budgetRefusal, keepBudget } from '../../monitor/budget.mjs';
import { invoiceRefusal, keepInvoice } from '../../monitor/invoice.mjs';
import { report } from '../../monitor/stepwork.mjs';
const JOBS = [{ id: 'a', name: 'Order a' }], PLAN = { version: 1, key: 'k', orders: [{ job: 'a', name: 'Order a', part: 'p', steps: [{ station: 'l' }] }], asks: [], out: [] };
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Dublin' }), day = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10), P = { id: 'p1', item: 'bar', name: 'Bar', unit: 'm', qty: 5, cost: 2, supplier: 'S', state: 'draft' };
const L = (...x) => x.map(([kind, cents]) => ({ kind, cents })), B = { about: 'job', ref: 'a', n: 1, state: 'draft', lines: L(['material', 30000], ['labour', 0]) };
const I = { way: 'in', number: ' S-1 ', party: ' Steel Ltd ', job: null, purchase: 'p1', kind: null, date: day(-10), due: day(20), net: 5800, vat: 1334, cur: 'EUR', rate: 2, rateOn: 'x', paid: null, why: null, extra: 1 };
const b = (id, more = {}) => ['budget', id, { ...B, ...more }], i = (id, more = {}) => ['invoice', id, { ...I, ...more }], set = (id, more) => ['set', id, more], gone = id => ['gone', id, null], M = { about: 'month', ref: '2027-01', lines: L(['wages', 100]) };
let k = 0, n = 0; const r = (what, more, good) => { const at = n; if (good) n++; return ['report', `r${++k}`, { job: 'a', step: 1, version: 1, n: at, what, ...more }, good]; };
const STEPS = [
  ...[{ about: 'x' }, { ref: ' ' }, { ref: 5 }, { ref: 'x'.repeat(71) }, { ref: 'b' }, { state: 'approved' }, { state: undefined }, { n: 2 }, { n: '1' }, { lines: [] }, { lines: 'a' }, { lines: undefined }, { lines: L(['wages', 5]) }, { lines: L([5, 5]) }, { lines: [5] }, { lines: L(['material', 5], ['material', 6]) }, { lines: L(['material', 1.5]) }, { lines: L(['material', -1]) }, { lines: L(['material', '5']) }, { lines: L(['material', 1e12]) }, { lines: L(['material', 0]) }, { lines: [{ kind: 'material' }] }].map(x => b('job.a', x)),
  b('month.2027-13', { ...M, ref: '2027-13' }), b('month.2027-01', { ...M, lines: L(['material', 5]) }), b('month.2027-01', M), gone('month.2027-01'), b('month.2027-01', { ...M, approvedBy: 'X', versions: [1], next: { lines: [] } }), set('month.2027-01', { lines: L(['wages', 200], ['rent', 5]) }), set('month.2027-01', { ref: '2027-02' }),
  b('job.a'), set('job.a', { state: 'x' }), set('job.a', { n: 2 }), set('job.a', { state: 'approved', lines: L(['material', 1]) }), set('job.a', { state: 'approved' }), gone('job.a'), set('job.a', { lines: L(['material', 1]) }), set('job.a', { state: 'draft' }), set('job.a', { n: 2 }), set('job.a', { n: 2, lines: L(['material', 5]) }),
  ...[{ lines: L(['material', 40000]) }, { lines: B.lines, why: 'x' }, { lines: L(['x', 1]), why: 'x' }, { lines: L(['material', 40000]), why: ' ' }, { lines: L(['material', 40000]), why: 'x'.repeat(301) }, { lines: L(['material', 40000]), why: 5 }, {}].map(next => set('job.a', { next })),
  set('job.a', { next: { lines: L(['material', 40000]), why: ' Bar went up ', by: 'X' } }), set('job.a', { next: { lines: L(['material', 40000]), why: 'Bar went up' } }), set('job.a', { n: 2, lines: L(['material', 41000]) }), set('job.a', { n: 3, lines: L(['material', 40000]) }), set('job.a', { n: 2, lines: L(['material', 40000]) }),
  set('job.a', { next: { lines: L(['material', 1]), why: 'y' } }), set('job.a', { next: null }), set('job.a', { n: 3, lines: L(['material', 1]) }), set('job.a', { next: { lines: L(['tooling', 9]), why: 'z' } }), set('job.a', { n: 3, lines: L(['tooling', 9]) }),
  ['purchase', 'p1', P],
  ...[{ way: 'x' }, { way: null }, { number: ' ' }, { number: 5 }, { number: 'x'.repeat(41) }, { party: '' }, { party: 'x'.repeat(61) }, { way: 'out' }, { way: 'out', purchase: null, kind: 'outside' }, { purchase: 'zz' }, { purchase: 5 }, { kind: 'outside' }, { purchase: null, job: 'a' }, { purchase: null, job: 'a', kind: 'material' }, { purchase: null, kind: 'outside' },
    { date: day(1) }, { date: 'x' }, { date: '2026-02-30' }, { date: 5 }, { due: day(-11) }, { due: 'x' }, { net: 0 }, { net: 1.5 }, { net: '5' }, { net: undefined }, { vat: -1 }, { vat: 'x' }, { cur: 'eur' }, { cur: null }, { cur: 'USD', rate: null }, { cur: 'USD', rate: 0 }, { cur: 'USD', rate: '1' }, { cur: 'USD', rate: 1 }, { cur: 'USD', rate: 1, rateOn: day(1) }, { paid: day(1) }, { paid: 'x' }, { paid: 5 }, { why: 'x'.repeat(201) }].map(x => i('i1', x)),
  i('i1'), i('i2'), i('i2', { number: 's-1', party: 'STEEL LTD' }), i('i2', { party: 'Other', cur: 'USD', rate: 0.91, rateOn: today, vat: null, due: '' }), i('i3', { way: 'out', purchase: null, job: 'a', paid: today }), i('i4', { purchase: '', job: 'a', kind: 'outside', number: 'T' }), i('i5', { purchase: null, number: 'U' }),
  set('i1', { why: ' Paid ahead ' }), set('i1', { why: 'Paid ahead', whyBy: 'X' }), set('i1', { net: 5900 }), set('i1', { why: 'Again' }), set('i1', { paid: today }), set('i1', { net: 1 }), gone('i1'), set('i1', { why: null }), set('i1', { paid: null, net: 1 }), set('i1', { paid: null }), set('i1', { net: 1, number: 's-1' }), set('i2', { number: 'T', party: 'Steel Ltd' }), gone('i1'), gone('i3'), gone('i5'),
  r('hours', { hours: 2 }, false), r('start', {}, true), ...[0, -1, '2', null, 1.234, 100001].map(hours => r('hours', { hours }, false)), r('hours', { hours: 2.25 }, true), r('hours', { hours: 2.25 }, false), r('count', { good: 3, scrap: 0 }, true), r('block', { why: 'x' }, true), r('hours', { hours: 1.1 }, true), r('clear', {}, true), r('done', {}, true), r('hours', { hours: 3 }, false), r('reopen', {}, true), r('hours', { hours: 100000 }, true),
];
const MARK = '~~', q = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Same money', repeat('5', 64), ${q({ jobs: JOBS })});
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same money';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same money' $$;
create function pg_temp.step(p_n int, k text, p_id text, a jsonb) returns void language plpgsql as $$
declare s uuid := pg_temp.s(); o public.monitor_records; begin
  if k = 'report' then perform public.monitor_report_step(s, a || jsonb_build_object('id', p_id));
  elsif k in ('gone', 'set') then select * into o from public.monitor_records where site_id = s and id = p_id;
    if k = 'gone' then perform public.monitor_remove_record(s, o.kind, p_id, o.rev); else perform public.monitor_save_record(s, o.kind, p_id, o.body || a, o.rev); end if;
  else perform public.monitor_save_record(s, k, p_id, a); end if;
  insert into said values (p_n, 'null');
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;
select public.monitor_release_plan(pg_temp.s(), 1, 'k', ${q(PLAN)}, '[]');`);
  STEPS.forEach(([what, id, a], j) => console.log(`select pg_temp.step(${j}, ${q(what)}, ${q(id)}, ${q(JSON.stringify(a))});`));
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'work', public.monitor_list_steps(pg_temp.s()),
  'all', (select jsonb_object_agg(id, body) from public.monitor_records where site_id = pg_temp.s() and kind <> 'purchase'))::text;
delete from public.monitor_sites where name = 'Same money';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), all = {}, kind = {}, clean = o => JSON.parse(JSON.stringify(o)), me = { by: db.work[0].by, at: Math.floor(Date.now() / 1000) }; let work = [], orders = [];
  const list = () => Object.entries(all).filter(([id]) => kind[id] === 'invoice').map(([id, x]) => ({ ...x, id }));
  const said = STEPS.map(([what, id, a]) => { try {
    if (what === 'purchase') { orders = [P]; return null; }
    if (what === 'report') { work = report({ jobs: JOBS, plans: [PLAN], work, holds: [], inspections: [], methods: [] }, { id, ...clean(a) }, me); return null; }
    const was = all[id] ? { ...all[id], id } : null, now = what === 'gone' ? null : { ...(what === 'set' ? was : {}), ...clean(a), id }, K = was ? kind[id] : what, bud = K === 'budget', why = bud ? budgetRefusal(was, now) : invoiceRefusal(was, now, { invoices: list(), purchases: orders, today });
    if (why) throw new Error(why); if (now) { all[id] = clean((bud ? keepBudget : keepInvoice)(was, now, me)); kind[id] = K; } else delete all[id];
    return null; } catch (e) { return e.message; } });
  const flat = (v, f) => /(At|^at|^began)$/.test(f || '') && v != null ? 'then' : v && typeof v === 'object' ? Array.isArray(v) ? v.map(x => flat(x)) : Object.fromEntries(Object.keys(v).sort().map(g => [g, flat(v[g], g)])) : v;
  let bad = 0; const same = (x, y, what) => { x = JSON.stringify(flat(x)); y = JSON.stringify(flat(y)); if (x !== y) { bad++; console.error(`differs, ${what}:\n  demo      ${x}\n  database  ${y}`); } };
  said.forEach((x, j) => { same(x, db.said[j], `request ${j} ${JSON.stringify(STEPS[j]).slice(0, 200)}`); const want = STEPS[j][3]; if (want !== undefined && want !== !x) { bad++; console.error(`request ${j} was ${x ? `refused: ${x}` : 'kept'}`, JSON.stringify(STEPS[j])); } });
  for (const id of new Set([...Object.keys(all), ...Object.keys(db.all)])) same(all[id], db.all[id], id);
  same(work, db.work, 'the reports');
  const refused = said.filter(Boolean).length; if (refused < 85 || said.length - refused < 30) { bad++; console.error(`${refused} refused of ${said.length}`); }
  if (bad) process.exit(1); console.log(` money: demo and database agree on ${said.length} requests, ${refused} of them refused`);
}
