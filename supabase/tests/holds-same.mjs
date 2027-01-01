// The same requests put to the demo's rules (monitor/holds.mjs, and those that ask it) and to the database (holds.sql, stepwork.sql, plan.sql):
// both must keep and refuse the same, in the same words, and end with the same.  sql: prints the SQL.  check: reads what it answered.
import { refusal } from '../../monitor/records.mjs';
import { checkRefusal, clearHold, newHold, stopping, stopText } from '../../monitor/holds.mjs';
import { report } from '../../monitor/stepwork.mjs';
import { hold as promise, freeClosed, release, stockFree } from '../../monitor/reserve.mjs';
const JOBS = ['a', 'b', 'c'].map(id => ({ id, name: `Order ${id}` })), items = [{ id: 'bar', name: 'Bar', unit: 'kg' }, { id: 'rod', name: 'Rod', unit: 'm' }];
const on = (id, about, why = 'Burrs on the last tray.', more = {}) => ({ save: { kind: 'hold', id, rev: 0, body: { about, why, open: true, clearedBy: null, ...more } } });
const off = (id, rev = 1, more = {}) => ({ save: { kind: 'hold', id, rev, body: { open: false, clearedWhy: ' Deburred', evidence: 'Tray 4 checked again ', ...more } } });
const chk = (id, order, batch, rev = 0, good = 1) => ({ save: { kind: 'inspection', id, rev, body: { order, batch, good } } }), gone = (kind, id, rev = 1) => ({ gone: { kind, id, rev } });
const move = (id, item, why, qty, batch) => ({ save: { kind: 'stock-move', id, rev: 0, body: { item, why, qty, order: null, ...(batch && { batch }) } } });
const ask = (id, job, item, qty) => ({ ask: { id, job, item, qty, unit: items.find(i => i.id === item).unit } }), step = (id, job, what, n, more = {}) => ({ step: { id, job, step: 1, version: 1, n, what, ...more } });
const jobs = (...sent) => ({ jobs: JOBS.map(j => sent.includes(j.id) ? { ...j, finished: { at: 1 }, sent: { at: 1 } } : j) }), long = n => 'x'.repeat(n);
const STEPS = [
  { release: { version: 1, key: 'k', orders: JOBS.map(j => ({ job: j.id, name: j.name, steps: [{ station: 'l' }] })), out: [], asks: [] } },
  // Putting one on.
  on('h0', 'order: '), on('h0', 'robot:a'), on('h0', 'order:a', ' \n '), on('h0', 'order:a', long(201)), on('h0', 'order:a', 5), on('h0', 'order:a', 'x', { qty: 5 }), on('h0', 'item:bar', 'x', { qty: 0 }), on('h0', 'item:bar', 'x', { qty: '5' }), on('h0', 'order:a', 'x', { open: false }), off('h0', 0),
  // An order's own hold stops its steps and its sending, and no other order's.
  step('s1', 'a', 'start', 0), on('h1', 'order:a', ' Burrs on the last tray. '), step('s2', 'a', 'count', 1, { good: 5, scrap: 0 }), step('s2', 'a', 'done', 1), step('s2', 'a', 'dance', 1), step('s2', 'b', 'start', 0), jobs('a'), jobs('b'), jobs(),
  step('s3', 'a', 'block', 1, { why: 'Waiting for quality' }), step('s4', 'a', 'clear', 2), step('s4', 'a', 'reopen', 2),
  // Changed, removed, cleared badly, cleared, cleared again.
  gone('hold', 'h1'), on('h1', 'order:a', 'Never mind'), { save: { ...on('h1', 'order:a', 'Never mind').save, rev: 1 } }, off('h1', 1, { evidence: ' ' }), off('h1', 1, { evidence: long(301) }), off('h1', 1, { clearedWhy: '' }), off('h1', 1, { clearedWhy: long(201) }), off('h1', 7), off('h1'),
  off('h1', 2, { clearedWhy: 'Other' }), { save: { ...on('h1', 'order:a').save, rev: 2 } }, gone('hold', 'h1', 2), step('s5', 'a', 'clear', 2), step('s6', 'a', 'count', 3, { good: 5, scrap: 0 }), jobs('a'), jobs(),
  // A batch: every order with a check that names it, however it is typed.
  chk('c1', 'b', 'Lot 7'), chk('c2', 'c', ''), on('h2', 'batch: LOT 7 ', 'Hard spots'), step('s7', 'b', 'count', 1, { good: 1, scrap: 0 }), step('s7', 'c', 'start', 0), jobs('b'), jobs('c'), jobs(), chk('c3', 'c', 'lot 7'), step('s8', 'c', 'count', 1, { good: 1, scrap: 0 }),
  // The check that ties them stays while it is open.
  gone('inspection', 'c1'), chk('c1', 'b', 'Lot 8', 1), chk('c1', 'a', 'Lot 7', 1), chk('c1', 'b', 'LOT 7', 1, 2), gone('inspection', 'c2'), on('h3', 'order:b', 'Its own'), step('s9', 'b', 'count', 1, { good: 1, scrap: 0 }), on('h20', 'order:b', 'Earlier by its ID'), step('s9', 'b', 'count', 1, { good: 1, scrap: 0 }), off('h3'), off('h20'),
  // Stock: what came of the batch, never more than is there; an amount; all of it; not counted.
  move('m1', 'bar', 'received', 60, 'Lot 7'), ask('p0', 'a', 'bar', 1), move('m2', 'bar', 'count', 100), ask('p1', 'a', 'bar', 41), ask('p1', 'a', 'bar', 25.5), move('m3', 'bar', 'received', 20, ' lot 7'), ask('p2', 'b', 'bar', 15), on('h4', 'item:bar', 'Wrong grade', { qty: 4.5 }), ask('p2', 'b', 'bar', 15), ask('p2', 'b', 'bar', 10),
  on('h5', 'item:bar', 'All of it'), ask('p3', 'c', 'bar', 1), on('h6', 'item:rod', 'Rust'), ask('p4', 'c', 'rod', 1), move('m4', 'rod', 'count', 0), ask('p4', 'c', 'rod', 1), move('m5', 'rod', 'received', 12), ask('p4', 'c', 'rod', 1), off('h6'), ask('p4', 'c', 'rod', 12),
  off('h2'), gone('inspection', 'c1', 2), jobs('b'), off('h5'), ask('p5', 'c', 'bar', 70), jobs('b', 'c'),
];
const MARK = '~~', q = x => `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Same holds', repeat('9', 64), ${q({ jobs: JOBS })});
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same holds';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same holds' $$;
create function pg_temp.step(p_n int, p text, a jsonb) returns void language plpgsql as $$
declare s uuid := pg_temp.s(); r jsonb := 'null'; begin
  if p = 'save' then perform public.monitor_save_record(s, a ->> 'kind', a ->> 'id', a -> 'body', (a ->> 'rev')::int);
  elsif p = 'gone' then perform public.monitor_remove_record(s, a ->> 'kind', a ->> 'id', (a ->> 'rev')::int);
  elsif p = 'step' then perform public.monitor_report_step(s, a);
  elsif p = 'ask' then r := public.monitor_reserve(s, a);
  elsif p = 'jobs' then perform public.monitor_save_settings(s, jsonb_build_object('jobs', a));
  else perform public.monitor_release_plan(s, (a ->> 'version')::int, a ->> 'key', a, a -> 'asks'); end if;
  insert into said values (p_n, r);
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;`);
  for (const { id, ...body } of items) console.log(`select public.monitor_save_record(pg_temp.s(), 'item', ${q(id)}, ${q(body)});`);
  STEPS.forEach((x, n) => { const [[k, v]] = Object.entries(x); console.log(`select pg_temp.step(${n}, ${q(k)}, ${q(JSON.stringify(k === 'save' && v.kind === 'stock-move' ? { ...v, body: { ...v.body, seq: n } } : v))});`); });
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'kept', (select jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body) order by r.id collate "C") from public.monitor_records r where r.site_id = pg_temp.s() and r.kind in ('hold', 'inspection')),
  'me', (select r.who from public.monitor_records r where r.site_id = pg_temp.s() limit 1), 'free', (select jsonb_object_agg(i, public.monitor_stock_free(pg_temp.s(), i)) from unnest(array['bar', 'rod']) i),
  'log', (select count(*) from public.monitor_record_log l where l.site_id = pg_temp.s() and l.kind = 'hold' and l.body ->> 'heldBy' is distinct from l.who and l.rev = 1))::text;
delete from public.monitor_sites where name = 'Same holds';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), by = db.me, kept = { hold: [], inspection: [], 'stock-move': [] }; let s = { items, jobs: JOBS, promises: [], plans: [], work: [], drawings: [] };
  const rules = () => ({ ...s, moves: kept['stock-move'], holds: kept.hold, inspections: kept.inspection }), no = why => { if (why) throw new Error(why); };
  const said = STEPS.map((x, n) => { const [[k, v]] = Object.entries(x), at = 1e6 + n, who = { by, at, seq: n }; try {
    if (k === 'save' || k === 'gone') {
      const was = kept[v.kind].find(r => r.id === v.id), put = r => { kept[v.kind] = [...kept[v.kind].filter(o => o.id !== v.id), ...(r ? [r] : [])]; };
      if (k === 'gone') { no(was && was.rev !== v.rev && `changed by ${by}`); no(v.kind === 'hold' ? 'a hold can not be removed: clear it' : checkRefusal(was, null, kept.hold)); put(null); return null; }
      // This database has no buying.sql yet, which is what sends arrivals through Goods in.
      if (v.body.why !== 'received') no(refusal(was && { ...was, by }, v)); if (v.kind === 'inspection') no(checkRefusal(was, v.body, kept.hold));
      const body = v.kind !== 'hold' ? v.body : was ? clearHold(was, { why: v.body.clearedWhy, evidence: v.body.evidence, by, at }) : newHold({ ...v.body, by, at });
      put({ ...body, id: v.id, rev: v.rev + 1, at, ...(v.kind === 'stock-move' && { seq: n }) });
    } else if (k === 'step') s.work = report(rules(), v, who);
    else if (k === 'ask') { const out = promise(rules(), v, who); s.promises = out.promises; return out.said; }
    else if (k === 'jobs') {
      const j = v.find(j => j.sent && !s.jobs.find(o => o.id === j.id)?.sent && stopping(kept.hold, kept.inspection, j.id));
      no(j && `${j.name} is ${stopText(stopping(kept.hold, kept.inspection, j.id))}. It can not be marked as sent until the hold is cleared`); s.jobs = v; s.promises = freeClosed(s.promises, v, who);
    } else s = { ...s, ...release(rules(), v, who) };
    return null; } catch (e) { return e.message; } });
  const flat = v => v && typeof v === 'object' ? Array.isArray(v) ? v.map(flat) : Object.fromEntries(Object.keys(v).sort().map(k => [k, flat(v[k])])) : v;
  let bad = 0; const same = (a, b, what) => { a = JSON.stringify(flat(a)); b = JSON.stringify(flat(b)); if (a !== b) { bad++; console.error(`differs, ${what}:\n  demo      ${a}\n  database  ${b}`); } };
  said.forEach((x, n) => same(x, db.said[n], `request ${n} ${JSON.stringify(STEPS[n]).slice(0, 120)}`));
  const plain = l => [...l].sort((a, b) => a.id < b.id ? -1 : 1).map(({ id, rev, at, heldAt, clearedAt, ...x }) => [id, x, heldAt != null, clearedAt != null]);
  same(plain([...kept.hold, ...kept.inspection]), plain(db.kept.map(r => ({ ...r.body, id: r.id }))), 'what is kept');
  same(Object.fromEntries([...stockFree(items, kept['stock-move'], s.promises, kept.hold)].map(([id, f]) => [id, f.free])), db.free, 'what is free');
  same(0, db.log, 'the history names who was signed in');
  const refused = said.filter(x => typeof x === 'string' || x?.state === 'refused').length; if (refused < 30 || said.length - refused < 30) { bad++; console.error(`only ${refused} of ${said.length} refused`); }
  if (bad) process.exit(1); console.log(` holds: demo and database agree on ${said.length} requests, ${refused} of them refused`);
}
