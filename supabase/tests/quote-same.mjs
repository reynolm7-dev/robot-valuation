// The same requests put to the demo's rules (monitor/quote.mjs) and to the database (quotes.sql): both must keep, refuse and accept the
// same, in the same words, and end with the same quotes and orders.  sql: prints the SQL.  check: reads what it answered.
import { save, move, accept, stateOf } from '../../monitor/quote.mjs';
import * as D from '../../monitor/drawing.mjs';
const L = (kind, cents, more = {}) => ({ kind, what: '', cents, basis: 'estimated', source: 'Typed', date: '2026-12-31', drawing: 'BR-12 rev C', ...more });
const full = { customer: ' Acme ', name: 'Bracket', part: 'p1', qty: 200, drawing: 'BR-12 rev C', delivery: '2999-02-01', valid: '2999-01-20', each: 450, notes: '', lines: [L('material', 30000, { what: 'Bar ' }), L('machine', 0), L('labour', 10000)] };
const S = (id, was, more = {}) => ({ save: { id, was, body: { ...full, ...more } } }), M = (id, version, to, note = null) => ({ move: { id, version, to, note } }), A = (id, version, robot = 'r1', start = '2027-01-04T06:00Z') => ({ accept: { id, version, robot, start } });
// Drawings beside them: { draw: { save } } or { draw: { move } }, as in drawing-same.mjs.
const DS = (was, rev) => ({ draw: { save: { was, body: { number: 'AX-7', rev, name: 'Bracket' } } } }), DM = (version, n, to, note = null) => ({ draw: { move: { version, n, to, note } } });
const on = (n, rev) => ({ drawing: 'typed over', revision: { drawing: 'd', n }, lines: full.lines.map(l => ({ ...l, drawing: `AX-7, revision ${rev}` })) });
const STEPS = [
  S('a', 0, { customer: ' ' }), S('a', 0, { name: null }), S('a', 0, { qty: 1.5 }), S('a', 0, { qty: '5' }), S('a', 0, { qty: 0 }), S('a', 0, { currency: 'USD' }), S('a', 0, { each: 1.5 }), S('a', 0, { each: 0 }), S('a', 1),
  S('a', 0, { lines: [L('gold', 1)] }), S('a', 0, { lines: [L('material', 1.5)] }), S('a', 0, { lines: [L('material', -1, { what: 'Bar' })] }), S('a', 0, { lines: [L('material', 1, { source: ' ' })] }), S('a', 0, { lines: [L('machine', 1, { basis: 'guessed' })] }),
  S('a', 0, { lines: [L('labour', 1, { date: '2026-02-30' })] }), S('a', 0, { lines: Array.from({ length: 101 }, () => L('other', 1)) }),
  S('a', 0, { lines: [], each: null, drawing: '', delivery: '31/12', valid: null }), M('a', 1, 'awaiting'), S('a', 1, { lines: [L('material', null, { source: 'No price' })], each: null }), S('a', 2, { lines: [L('material', 5)] }), M('a', 3, 'awaiting'),
  S('a', 3), S('a', 3), S('a', 3, { qty: 7 }), M('a', 3, 'awaiting'), M('zz', 1, 'awaiting'), M('a', 4, 'sent'), M('a', 4, 'approved'), M('a', 4, 'accepted'), M('a', 4, 'awaiting'), M('a', 4, 'awaiting'), M('a', 4, 'costed', ' '), M('a', 4, 'costed', 'Margin too thin'),
  M('a', 4, 'awaiting'), M('a', 4, 'approved'), A('a', 4), M('a', 4, 'sent'), M('a', 4, 'declined'), S('b', 0, { customer: 'Beta' }), M('b', 1, 'declined'), S('b', 1), A('a', 3), A('a', 4, '', 'x'), A('a', 4, 'r1', ''), A('a', 4), A('a', 4), S('a', 4, { qty: 9 }), M('a', 4, 'lost'),
  S('c', 0, { valid: '2020-01-01' }), M('c', 1, 'awaiting'), M('c', 1, 'approved'), M('c', 1, 'sent'), S('c', 1), M('c', 2, 'awaiting'), M('c', 2, 'approved'), M('c', 2, 'sent'), M('c', 2, 'lost', 'Too dear'), S('c', 2, { each: 400 }), A('c', 3), A('zz', 1),
  // A cost for another revision does not count, and a quote on one that is not approved, or no longer, goes no further.
  S('d', 0, { lines: [L('material', 1), L('machine', 1, { drawing: 'BR-12 rev B' }), L('labour', 1)] }), M('d', 1, 'awaiting'), S('d', 1, { lines: [L('material', 1), L('machine', 1, { drawing: null }), L('labour', 1)] }), S('d', 2, on(1, 'A')), S('d', 2, { revision: { drawing: 'd', n: '1' } }),
  DS(0, 'A'), S('d', 3, on(1, 'A')), S('d', 3, on(1, 'A')), M('d', 4, 'awaiting'), DM(1, 1, 'review'), M('d', 4, 'awaiting'), DM(2, 1, 'approved'), M('d', 4, 'awaiting'), DS(3, 'B'), DM(4, 2, 'review'), M('d', 4, 'approved'), DM(5, 2, 'approved'), M('d', 4, 'sent'), S('d', 4, on(2, 'A')), S('d', 5, on(2, 'B')),
  M('d', 6, 'awaiting'), M('d', 6, 'approved'), M('d', 6, 'sent'), DM(6, 2, 'withdrawn', 'Wrong'), A('d', 6), DS(7, 'C'), DM(8, 3, 'review'), DM(9, 3, 'approved'), A('d', 6), S('d', 6, on(3, 'C')), M('d', 7, 'awaiting'), M('d', 7, 'approved'), M('d', 7, 'sent'), A('d', 7),
];
const MARK = '~~', q = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Same quote', repeat('c', 64), '{"jobs":[{"id":"old","name":"Old"}]}');
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same quote';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same quote' $$;
create function pg_temp.step(p_n int, p text, a jsonb) returns void language plpgsql as $$
declare r jsonb; begin
  if p = 'save' then r := public.monitor_save_quote(pg_temp.s(), a ->> 'id', (a ->> 'was')::int, a -> 'body');
  elsif p = 'draw' and a ? 'save' then r := public.monitor_save_drawing(pg_temp.s(), 'd', (a #>> '{save,was}')::int, a #> '{save,body}');
  elsif p = 'draw' then r := public.monitor_move_drawing(pg_temp.s(), 'd', (a #>> '{move,version}')::int, (a #>> '{move,n}')::int, a #>> '{move,to}', a #>> '{move,note}');
  elsif p = 'move' then r := public.monitor_move_quote(pg_temp.s(), a ->> 'id', (a ->> 'version')::int, a ->> 'to', a ->> 'note');
  else r := public.monitor_accept_quote(pg_temp.s(), a ->> 'id', (a ->> 'version')::int, a ->> 'robot', a ->> 'start'); end if;
  insert into said values (p_n, r);
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;`);
  STEPS.forEach((step, n) => { const [[k, v]] = Object.entries(step); console.log(`select pg_temp.step(${n}, ${q(k)}, ${q(JSON.stringify(v))});`); });
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'jobs', (select settings -> 'jobs' from public.monitor_sites where id = pg_temp.s()), 'list', public.monitor_list_quotes(pg_temp.s()),
  'each', (select jsonb_agg(public.monitor_list_quotes(pg_temp.s(), i) -> 0) from unnest(array['d', 'c', 'b', 'a']) i))::text;
delete from public.monitor_sites where name = 'Same quote';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), by = db.each[0].versions[0].by; let drawings = [], quotes = [], jobs = [{ id: 'old', name: 'Old' }];
  const said = STEPS.map((step, n) => { const who = { by, at: n, today: '2027-01-02', drawings }, v = step.save || step.move || step.accept, of = () => quotes.find(x => x.id === v.id); try {
    if (step.draw) { const { save: x, move: m } = step.draw; drawings = x ? D.save(drawings, 'd', x.was, x.body, who) : D.move(drawings, 'd', m.version, m.n, m.to, m.note, who); const d = drawings[0]; return x ? { version: d.version, n: d.revisions[0].n } : { version: d.version, state: d.revisions.find(r => r.n === m.n).state }; }
    if (step.save) { quotes = save(quotes, v.id, v.was, v.body, who); const { number, version, state } = of(); return { number, version, state }; }
    if (step.move) { quotes = move(quotes, v.id, v.version, v.to, v.note, who); return { state: stateOf(of(), who.today) }; }
    const out = accept(quotes, jobs, v.id, v.version, v, who); quotes = out.quotes; if (out.order) jobs = [out.order, ...jobs]; return { job: out.job };
  } catch (e) { return e.message; } });
  const flat = v => v && typeof v === 'object' ? Array.isArray(v) ? v.map(flat) : Object.fromEntries(Object.keys(v).filter(k => k !== 'at').sort().map(k => [k, flat(v[k])])) : v;
  let bad = 0; const same = (a, b, what) => { a = JSON.stringify(flat(a)); b = JSON.stringify(flat(b)); if (a !== b) { bad++; console.error(`differs, ${what}:\n  demo      ${a}\n  database  ${b}`); } };
  said.forEach((x, n) => same(x, db.said[n], `step ${n} ${JSON.stringify(STEPS[n]).slice(0, 100)}`));
  same(quotes, db.each, 'the quotes'); same(jobs, db.jobs, 'the orders'); same(quotes.map(x => ({ ...x, versions: x.versions.slice(0, 1), events: [] })), db.list, 'the list');
  const no = said.filter(x => typeof x === 'string').length; if (no < 20 || said.length - no < 20) bad++;
  if (bad) process.exit(1); console.log(` quotes: demo and database agree on ${said.length} requests, ${no} of them refused`);
}
