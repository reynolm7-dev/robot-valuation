// The same requests put to the demo's rules (monitor/drawing.mjs) and to the database (drawings.sql): both must keep and refuse the same,
// in the same words, and end with the same drawings.  sql: prints the SQL.  check: reads what it answered.
import { save, move } from '../../monitor/drawing.mjs';
const S = (id, was, more = {}) => ({ save: { id, was, body: { number: 'BR-12', rev: 'A', name: 'Bracket', part: 'p1', note: ' First ', link: '', ...more } } }), M = (id, version, n, to, note = null) => ({ move: { id, version, n, to, note } });
const STEPS = [
  S('a', 0, { number: ' ' }), S('a', 0, { rev: null }), S('a', 0, { name: '' }), S('a', 1), M('a', 1, 1, 'review'), S('a', 0), S('a', 0), S('a', 0, { note: 'Other' }), S('b', 0, { number: 'br-12' }), S('b', 0, { number: 'AX-1', part: '' }),
  S('a', 1, { note: 'x'.repeat(600), number: 'BR-13' }), S('a', 2), M('a', 3, 2, 'review'), M('a', 3, 1, 'approved'), M('a', 2, 1, 'review'), M('a', 3, 1, 'gone'), M('a', 3, 1, 'review'), M('a', 3, 1, 'review'), S('a', 4, { note: 'Slipped in' }),
  M('a', 4, 1, 'draft', ' '), M('a', 4, 1, 'draft', 'Hole missing'), M('a', 5, 1, 'review'), M('a', 6, 1, 'approved'), M('a', 7, 1, 'draft', 'x'), S('a', 7, { rev: 'a' }), S('a', 7, { rev: 'B', number: 'BR-14' }), S('a', 7, { rev: 'B' }), S('a', 7, { rev: 'B' }), S('a', 8, { rev: 'a' }),
  M('a', 8, 2, 'review'), M('a', 9, 2, 'approved'), M('a', 10, 1, 'approved'), M('a', 10, 1, 'withdrawn', 'x'), S('a', 10, { rev: 'C' }), M('a', 11, 2, 'withdrawn'), M('a', 11, 2, 'withdrawn', 'Wrong scale'), M('a', 12, 3, 'review'), M('a', 13, 3, 'approved'), M('zz', 1, 1, 'review'),
  M('b', 1, 1, 'withdrawn', 'Not needed'), S('b', 2, { number: 'AX-1', rev: 'B' }),
];
const MARK = '~~', q = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256) values ('Same drawing', repeat('d', 64));
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same drawing';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same drawing' $$;
create function pg_temp.step(p_n int, p text, a jsonb) returns void language plpgsql as $$
declare r jsonb; begin
  if p = 'save' then r := public.monitor_save_drawing(pg_temp.s(), a ->> 'id', (a ->> 'was')::int, a -> 'body');
  else r := public.monitor_move_drawing(pg_temp.s(), a ->> 'id', (a ->> 'version')::int, (a ->> 'n')::int, a ->> 'to', a ->> 'note'); end if;
  insert into said values (p_n, r);
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;`);
  STEPS.forEach((step, n) => { const [[k, v]] = Object.entries(step); console.log(`select pg_temp.step(${n}, ${q(k)}, ${q(JSON.stringify(v))});`); });
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'list', public.monitor_list_drawings(pg_temp.s()))::text;
delete from public.monitor_sites where name = 'Same drawing';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), by = db.list[0].events[0].by; let list = [];
  const said = STEPS.map((step, n) => { const who = { by, at: n }, v = step.save || step.move, of = () => list.find(d => d.id === v.id); try {
    if (step.save) { list = save(list, v.id, v.was, v.body, who); return { version: of().version, n: of().revisions[0].n }; }
    list = move(list, v.id, v.version, v.n, v.to, v.note, who); return { version: of().version, state: of().revisions.find(r => r.n === v.n).state };
  } catch (e) { return e.message; } });
  const flat = v => v && typeof v === 'object' ? Array.isArray(v) ? v.map(flat) : Object.fromEntries(Object.keys(v).filter(k => k !== 'at').sort().map(k => [k, flat(v[k])])) : v;
  let bad = 0; const same = (a, b, what) => { a = JSON.stringify(flat(a)); b = JSON.stringify(flat(b)); if (a !== b) { bad++; console.error(`differs, ${what}:\n  demo      ${a}\n  database  ${b}`); } };
  said.forEach((x, n) => same(x, db.said[n], `step ${n} ${JSON.stringify(STEPS[n]).slice(0, 100)}`)); same(list, db.list, 'the drawings');
  const no = said.filter(x => typeof x === 'string').length; if (no < 15 || said.length - no < 15) { bad++; console.error(`only ${no} of ${said.length} refused`); }
  if (bad) process.exit(1); console.log(` drawings: demo and database agree on ${said.length} requests, ${no} of them refused`);
}
