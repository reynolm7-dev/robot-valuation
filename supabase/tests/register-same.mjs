// The same changes put to the demo's rules (monitor/register-change.mjs) and to the database (register.sql): both must allow and refuse
// the same ones, in the same words, and end with the same register.  sql: prints the SQL.  check: reads what it answered.
import { resolve } from '../../monitor/register.mjs';
import { change } from '../../monitor/register-change.mjs';
const H = 3600, now = Math.floor(Date.now() / 1000), t = n => now - n * H, c = (name, more = {}) => ({ do: 'link', source: 'controller', name, ...more });
const add = (...machines) => ({ do: 'add', machines }), w = (name, link, more = {}) => ({ name, link: link && { source: 'controller', name: link }, ...more });
// m: which machine, by the order they were added.
const STEPS = [
  add(w('One', 'A'), w('Two', 'B', { place: 'Hall A' }), w('Three', null)), add(w('Copy', 'A')), add(w(' ', 'Z')), add(w('Long', null, { model: 'x'.repeat(20) })),
  { m: 0, ...c('N') }, { m: 0, ...c('N', { instead: true, at: t(30) }) }, { m: 0, ...c('N2', { instead: true, at: t(90) }) }, { m: 1, ...c('N', { instead: true }) },
  { m: 2, ...c('A') }, { m: 2, ...c('gw', { source: 'mill-1' }) }, { m: 2, ...c('A', { source: 'mill-1' }) }, { m: 2, do: 'unlink', source: 'controller', name: 'A', at: t(40) }, { m: 2, do: 'unlink', source: 'controller', name: 'A', at: t(10) },
  { m: 1, do: 'move', place: 'Hall A' }, { m: 1, do: 'move', place: 'Hall C', at: t(5) }, { m: 1, do: 'move', place: ' ' }, { m: 1, do: 'edit', state: 'commissioned', maker: 'Maker' }, { m: 1, do: 'edit', state: 'retired' }, { m: 1, do: 'edit', state: 'odd' },
  { m: 1, do: 'retire', at: t(-9) }, { m: 1, do: 'unlink', source: 'controller', name: 'B', wrong: true }, { m: 1, do: 'unlink', source: 'controller', name: 'B' }, add(w('Right', 'B')), { m: 0, do: 'retire', at: t(50) }, { m: 0, do: 'retire', at: t(3) }, { m: 0, do: 'retire' }, { m: 0, ...c('Q') },
  { m: 4, ...c('N', { instead: true, at: t(2) }) }, { m: 1, do: 'nonsense' }, { m: 3, do: 'edit', name: '' }, { m: 3, do: 'edit', name: 'Renamed', serial: 'S1' }, { m: 4, rev: 99, do: 'retire' },
];
const MARK = '~~', q = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning; begin;
insert into public.monitor_sites (name, token_sha256) values ('Same site', repeat('a', 64));
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same site';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
create temp table said (n int, why text);
create function pg_temp.step(p_n int, p_m int, p_rev int, p jsonb) returns void language plpgsql as $$
declare s uuid := (select id from public.monitor_sites where name = 'Same site'); r public.monitor_machines; begin
  if p_m is null then perform public.monitor_add_machines(s, p); else
    select * into r from public.monitor_machines where site_id = s order by n offset p_m limit 1; perform public.monitor_change_machine(s, r.id, coalesce(p_rev, r.rev), p); end if;
  insert into said values (p_n, '');
exception when others then insert into said values (p_n, sqlerrm); end $$;`);
  STEPS.forEach(({ m, rev, machines, ...op }, n) => console.log(`select pg_temp.step(${n}, ${m ?? 'null'}, ${rev ?? 'null'}, ${q(machines || op)});`));
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(why order by n) from said), 'list', public.monitor_list_machines((select id from public.monitor_sites where name = 'Same site')))::text; rollback;`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), who = db.list[0].by; let list = [];
  const said = STEPS.map(({ m, rev, ...op }) => { try { list = change(list, m == null ? op : { ...op, id: list[m].id, rev: rev ?? list[m].rev }, { now, by: who }); return ''; } catch (e) { return e.message; } });
  let bad = 0; const same = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.error(`differs, ${what}:\n  demo      ${JSON.stringify(a)}\n  database  ${JSON.stringify(b)}`); } };
  said.forEach((x, n) => same(x, db.said[n], `step ${n} ${JSON.stringify(STEPS[n]).slice(0, 90)}`));
  // IDs differ by nature, and "now" by a moment.
  const near = v => v == null ? null : Math.abs(v - now) < 60 ? 'now' : v, plain = ms => ms.map(m => ({ name: m.name, maker: m.maker, model: m.model, serial: m.serial, alias: m.alias === m.id ? 'own' : m.alias, state: m.state, rev: m.rev,
    links: m.links.map(l => [l.source, l.name, near(l.from), near(l.to), l.wrong]), places: m.places.map(p => [p.place, near(p.from), near(p.to)]) }));
  const a = plain(list), b = plain(db.list); a.forEach((m, n) => same(m, b[n], m.name)); same(a.length, b.length, 'how many');
  for (const name of ['A', 'B', 'N', 'gw']) for (const h of [100, 41, 31, 30, 29, 9, 4, 1]) same(resolve(list, 'controller', name, t(h))?.name, resolve(db.list, 'controller', name, t(h))?.name, `${name} ${h} h ago`);
  const refused = said.filter(Boolean).length; if (!refused || refused === said.length) bad++;
  if (bad) process.exit(1); console.log(` register: demo and database agree on ${said.length} changes, ${refused} of them refused`);
}
