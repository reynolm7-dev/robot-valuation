// The same requests put to the demo's rules (monitor/reserve.mjs) and to the database (plan.sql): both must promise, refuse and release
// the same, in the same words, and end with the same list.  sql: prints the SQL.  check: reads what it answered.
import { hold, takeBack, freeClosed, release, stockFree } from '../../monitor/reserve.mjs';
const items = [{ id: 'bar', name: 'Bar', unit: 'kg' }, { id: 'cap', name: 'Cap', unit: 'pc' }, { id: 'rod', name: 'Rod', unit: 'm' }];
const JOBS = ['a', 'b', 'c', 'd'].map(id => ({ id, name: `Order ${id}` }));
const ask = (id, job, item, qty, unit = items.find(i => i.id === item)?.unit || 'x') => ({ id, job, item, qty, unit });
const o = (job, more = {}) => ({ job, name: `Order ${job}`, cell: 'c1', place: 'Cell 1', from: 1000, begun: false, was: [], ...more });
const move = (item, why, qty, order = null) => ({ move: { item, why, qty, order } }), rel = (version, key, orders, asks = []) => ({ release: { version, key, orders, asks, out: ['d'] } });
const DRAWINGS = [{ id: 'd', revisions: [{ n: 2, state: 'approved' }, { n: 1, state: 'replaced' }] }];
const STEPS = [
  { ask: ask('1', 'a', 'bar', 5) }, move('bar', 'count', 100), move('rod', 'count', 0), { ask: ask('2', 'a', 'cap', 1) }, { ask: ask('3', 'a', 'rod', 1) }, { ask: ask('4', 'a', 'none', 1) }, { ask: ask('5', 'a', 'bar', 1, 't') },
  { ask: ask('6', 'a', 'bar', 0) }, { ask: ask('7', 'a', 'bar', '5') }, { ask: ask('8', 'zz', 'bar', 5) }, { ask: ask('9', 'a', 'bar', 60.5) }, { ask: ask('9', 'a', 'bar', 60.5) }, { ask: ask('9', 'b', 'bar', 60.5) }, { ask: ask('10', 'a', 'bar', 1) },
  { ask: ask('11', 'b', 'bar', 50) }, move('bar', 'used', 20.25, 'a'), move('bar', 'waste', 1.5, 'a'), { ask: ask('12', 'b', 'bar', 50) }, { ask: ask('13', 'b', 'bar', 38) }, { ask: ask('14', 'c', 'bar', 1) },
  { back: '9' }, { back: '9' }, { back: 'none' }, { ask: ask('9', 'a', 'bar', 60.5) }, { ask: ask('15', 'c', 'bar', 100) }, move('cap', 'count', 40), move('cap', 'received', 10),
  rel(2, 'k0', [o('a')]), rel(1, 'k0', []), rel(1, 'k0', [o('a'), o('a')]), rel(1, 'k0', [o('zz')]), rel(1, 'k0', [o('a')], [ask('p1', 'b', 'cap', 1)]), rel(1, 'k0', [o('a'), o('c')], [ask('p1', 'a', 'cap', 40), ask('p2', 'c', 'cap', 40)]),
  rel(1, 'k1', [o('a', { begun: true }), o('c')], [ask('p1', 'a', 'cap', 30), ask('p2', 'c', 'cap', 20)]), rel(1, 'k1', [o('a')]), rel(1, 'k9', [o('a')]), rel(3, 'k9', [o('a')]),
  { ask: ask('16', 'd', 'cap', 1) }, move('cap', 'used', 5, 'c'), { ask: ask('17', 'd', 'cap', 1) },
  rel(2, 'k2', [o('c')]), rel(2, 'k2', [o('a', { begun: true, from: 5 }), o('c')]), rel(2, 'k2', [o('a', { cell: 'c2' })]), rel(2, 'k2', [o('a', { cell: 'c2', was: [{ cell: 'c1', from: 1000 }] }), o('b')], [ask('q1', 'b', 'bar', 78.25), ask('q2', 'a', 'cap', 45)]),
  rel(3, 'k3', [o('a', { cell: 'c2', was: [{ cell: 'c1', from: 1000 }], drawings: [{ drawing: 'd', n: 1, label: 'D, revision A' }] })]), rel(3, 'k3', [o('a', { cell: 'c2', was: [{ cell: 'c1', from: 1000 }], drawings: [{ drawing: 'd', n: 2, label: 'D, revision B' }] }), o('b')], [ask('r1', 'b', 'bar', 78.25)]),
  { jobs: JOBS.filter(j => j.id !== 'b').map(j => j.id === 'c' ? { ...j, sent: { at: 1 } } : j) }, { ask: ask('18', 'c', 'bar', 1) }, rel(4, 'k4', [o('c')]), rel(4, 'k4', [o('d')], [ask('s1', 'd', 'bar', 78.25)]), { jobs: [{ ...JOBS[3], finished: { at: 1 } }] }, { jobs: JOBS },
];
const MARK = '~~', q = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Same plan', repeat('b', 64), ${q({ jobs: JOBS })});
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same plan';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same plan' $$;
create function pg_temp.step(p_n int, p text, a jsonb) returns void language plpgsql as $$
declare s uuid := pg_temp.s(); r jsonb := 'null'; begin
  if p = 'ask' then r := public.monitor_reserve(s, a);
  elsif p = 'back' then perform public.monitor_end_reservation(s, a #>> '{}');
  elsif p = 'move' then perform public.monitor_save_record(s, 'stock-move', 'm' || p_n, a);
  elsif p = 'jobs' then update public.monitor_sites set settings = jsonb_build_object('jobs', a) where id = s;
  else perform public.monitor_release_plan(s, (a ->> 'version')::int, a ->> 'key', a, a -> 'asks'); end if;
  insert into said values (p_n, r);
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;`);
  for (const { id, ...body } of items) console.log(`select public.monitor_save_record(pg_temp.s(), 'item', ${q(id)}, ${q(body)});`);
  console.log(`select public.monitor_save_drawing(pg_temp.s(), 'd', 0, '{"number":"D","rev":"A","name":"x"}'), public.monitor_move_drawing(pg_temp.s(), 'd', 1, 1, 'review'), public.monitor_move_drawing(pg_temp.s(), 'd', 2, 1, 'approved');
select public.monitor_save_drawing(pg_temp.s(), 'd', 3, '{"number":"D","rev":"B","name":"x"}'), public.monitor_move_drawing(pg_temp.s(), 'd', 4, 2, 'review'), public.monitor_move_drawing(pg_temp.s(), 'd', 5, 2, 'approved');`);
  // Each its own transaction, as on the site: the order of moves and promises is then real.
  STEPS.forEach((step, n) => { const [[k, v]] = Object.entries(step); console.log(`select pg_temp.step(${n}, ${q(k)}, ${q(JSON.stringify(k === 'move' ? { ...v, seq: n } : v))});`); });
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'list', public.monitor_list_plan(pg_temp.s()),
  'free', (select jsonb_object_agg(i, public.monitor_stock_free(pg_temp.s(), i)) from unnest(array['bar', 'cap', 'rod']) i))::text;
delete from public.monitor_sites where name = 'Same plan';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), by = db.list.plans[0].by; let s = { items, moves: [], jobs: JOBS, promises: [], plans: [], drawings: DRAWINGS };
  const said = STEPS.map((step, n) => { const who = { by, at: 1e6 + n, seq: n }; try {
    if (step.move) s.moves.push({ ...step.move, at: who.at, seq: n });
    else if (step.back) s.promises = takeBack(s.promises, step.back, who);
    else if (step.jobs) { s.jobs = step.jobs; s.promises = freeClosed(s.promises, s.jobs, who); }
    else if (step.ask) { const out = hold(s, step.ask, who); s.promises = out.promises; return out.said; }
    else s = { ...s, ...release(s, step.release, who) };
    return null; } catch (e) { return e.message; } });
  // Key order differs in what a database gives back.
  const flat = v => v && typeof v === 'object' ? Array.isArray(v) ? v.map(flat) : Object.fromEntries(Object.keys(v).sort().map(k => [k, flat(v[k])])) : v;
  let bad = 0; const same = (a, b, what) => { a = JSON.stringify(flat(a)); b = JSON.stringify(flat(b)); if (a !== b) { bad++; console.error(`differs, ${what}:\n  demo      ${a}\n  database  ${b}`); } };
  said.forEach((x, n) => same(x, db.said[n], `step ${n} ${JSON.stringify(STEPS[n]).slice(0, 100)}`));
  const plain = l => [...l].sort((a, b) => a.id < b.id ? -1 : 1).map(({ id, item, job, qty, unit, plan, state, why, by, endedBy }) => ({ id, item, job, qty, unit, plan, state, why, by, endedBy }));
  same(plain(s.promises), plain(db.list.reservations), 'the promises'); same(s.plans.map(p => [p.version, p.orders, p.out, p.by]), db.list.plans.map(p => [p.version, p.orders, p.out, p.by]), 'the plans');
  same(Object.fromEntries([...stockFree(items, s.moves, s.promises)].map(([id, f]) => [id, f.free])), db.free, 'what is free');
  const no = said.filter(x => typeof x === 'string' || x?.state === 'refused').length; if (no < 15 || said.length - no < 15) bad++;
  if (bad) process.exit(1); console.log(` plan: demo and database agree on ${said.length} requests, ${no} of them refused`);
}
