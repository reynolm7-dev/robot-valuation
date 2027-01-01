// The same requests put to the demo's rules (monitor/customers.mjs) and to the database (customers.sql): both must keep and refuse the
// same, in the same words.  sql: prints the SQL.  check: reads what it answered.
import { refusal } from '../../monitor/records.mjs';
import { allSent, contactRefusal, customerRefusal, resolve, sentRecord } from '../../monitor/customers.mjs';
const c = (id, rev, name, more = {}) => ({ save: { kind: 'customer', id, rev, body: { name, names: [name], terms: '', joined: [], ...more } } });
const k = (id, rev, customer, name, more = {}) => ({ save: { kind: 'contact', id, rev, body: { customer, name, role: '', email: '', phone: '', ...more } } });
const gone = (kind, id, rev) => ({ gone: { kind, id, rev } }), long = n => 'x'.repeat(n), many = n => Array.from({ length: n }, (_, i) => `N${i}`);
const jobs = (...l) => ({ jobs: l.map(([id, at, due = '2026-12-10', customer = 'Murphy Ltd']) => ({ id, name: `Order ${id}`, customer, qty: 10, due, ...(at && { sent: { at, by: 'Ann' } }) })) });
const STEPS = [
  // A name, its spellings and terms.
  c('a', 0, ''), c('a', 0, ' Murphy'), c('a', 0, long(61)), c('a', 0, 5), c('a', 0, 'Murphy Ltd', { names: ['Other'] }), c('a', 0, 'Murphy Ltd', { names: [] }), c('a', 0, 'Murphy Ltd', { names: 'Murphy Ltd' }), c('a', 0, 'Murphy Ltd', { names: ['Murphy Ltd', 'Murphy Ltd'] }),
  c('a', 0, 'Murphy Ltd', { names: ['Murphy Ltd', ''] }), c('a', 0, 'N0', { names: many(21) }), c('a', 0, 'Murphy Ltd', { terms: long(201) }), c('a', 0, 'Murphy Ltd', { names: ['Murphy Ltd', 'murphy ltd'], terms: ' 30 days ' }),
  c('b', 0, 'murphy ltd'), c('b', 0, 'Murphy LTD'), c('d', 0, 'Byrne', { names: ['Byrne', 'murphy ltd'] }), c('d', 0, 'Byrne'), c('a', 0, 'Murphy Ltd'), c('a', 1, 'Byrne'), c('a', 1, 'Murphy Limited', { names: ['Murphy Ltd', 'murphy ltd', 'Murphy Limited'] }),
  // Joined, kept apart from a second, taken apart.
  c('a', 2, 'Murphy Ltd', { joined: ['a'] }), c('a', 2, 'Murphy Ltd', { joined: ['zz'] }), c('a', 2, 'Murphy Ltd', { joined: ['b', 'b'] }), c('a', 2, 'Murphy Ltd', { joined: 'b' }), c('a', 2, 'Murphy Ltd', { joined: [5] }), c('a', 2, 'Murphy Ltd', { joined: ['b'] }),
  c('d', 1, 'Byrne', { joined: ['b'] }), c('b', 1, 'Murphy LTD', { joined: ['a'] }), c('b', 1, 'Murphys'), gone('customer', 'b', 1), gone('customer', 'a', 3), c('d', 1, 'Byrne', { joined: ['a'] }), c('a', 3, 'Murphy Ltd'), c('d', 2, 'Byrne'), c('e', 0, 'Murphy LTD'),
  c('a', 3, 'Murphy Ltd'), c('b', 1, 'Murphys'),
  // Contacts, and removing.
  k('p', 0, 'zz', 'Pat'), k('p', 0, 'a', ' '), k('p', 0, 'a', long(81)), k('p', 0, 'a', 'Pat', { role: long(61) }), k('p', 0, 'a', 'Pat', { email: 'pat' }), k('p', 0, 'a', 'Pat', { email: 'pat @x.ie' }), k('p', 0, 'a', 'Pat', { phone: long(41) }), k('p', 0, 'a', ' Pat ', { email: ' pat@x.ie ' }),
  k('p', 1, 'd', 'Pat'), gone('customer', 'd', 3), gone('contact', 'p', 1), gone('contact', 'p', 2), gone('customer', 'd', 3), gone('customer', 'b', 2), gone('customer', 'e', 1), k('p', 0, 'a', 'Pat'),
  // Sent: kept when marked, taken back, kept after the list drops it, never written by hand.
  { save: { kind: 'sent', id: 'x', rev: 0, body: { name: 'x' } } }, jobs(['1', null], ['2', 50]), jobs(['1', 60.7], ['2', 50, '']), gone('sent', '1', 1), jobs(['1', 60.7]), jobs(['1', null], ['3', 70, null, ' Byrne ']), jobs(),
];
const MARK = '~~', q = x => `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256) values ('Same customers', repeat('7', 64));
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same customers';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x text);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same customers' $$;
create function pg_temp.step(p_n int, p text, a jsonb) returns void language plpgsql as $$
declare s uuid := pg_temp.s(); begin
  if p = 'save' then perform public.monitor_save_record(s, a ->> 'kind', a ->> 'id', a -> 'body', (a ->> 'rev')::int);
  elsif p = 'gone' then perform public.monitor_remove_record(s, a ->> 'kind', a ->> 'id', (a ->> 'rev')::int);
  else perform public.monitor_save_settings(s, jsonb_build_object('jobs', a)); end if;
  insert into said values (p_n, null);
exception when others then insert into said values (p_n, sqlerrm); end $$;`);
  STEPS.forEach((x, n) => { const [[p, v]] = Object.entries(x); console.log(`select pg_temp.step(${n}, ${q(p)}, ${q(v)});`); });
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'me', (select r.who from public.monitor_records r where r.site_id = pg_temp.s() limit 1),
  'kept', (select jsonb_agg(jsonb_build_object('kind', r.kind, 'id', r.id, 'body', r.body) order by r.kind, r.id) from public.monitor_records r where r.site_id = pg_temp.s()))::text;
delete from public.monitor_sites where name = 'Same customers';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), by = db.me, kept = { customer: [], contact: [], sent: [] }, no = why => { if (why) throw new Error(why); }; let list = [];
  const trimmed = o => Object.fromEntries(Object.entries(o).map(([key, v]) => [key, typeof v === 'string' ? v.trim() : v]));
  const said = STEPS.map(x => { const [[p, v]] = Object.entries(x); try {
    if (p === 'jobs') { kept.sent = allSent(v, kept.sent).map(s => ({ ...s, sentAt: Math.floor(s.sentAt) })); list = v; return null; }
    const was = kept[v.kind].find(r => r.id === v.id); if (p === 'gone' && !was) return null;
    if (p === 'gone') no(was.rev !== v.rev && v.kind !== 'sent' && `changed by ${by}`); else no(refusal(was && { ...was, by }, v));
    no(v.kind === 'sent' ? 'an order is kept as sent when it is marked sent, not by hand' : v.kind === 'customer' ? customerRefusal(kept.customer, v.id, p === 'gone' ? null : v.body, kept.contact) : p === 'save' && contactRefusal(kept.customer, v.body));
    kept[v.kind] = [...kept[v.kind].filter(r => r.id !== v.id), ...(p === 'gone' ? [] : [{ ...trimmed(v.body), id: v.id, rev: v.rev + 1 }])]; return null; } catch (e) { return e.message; } });
  const flat = v => v && typeof v === 'object' ? Array.isArray(v) ? v.map(flat) : Object.fromEntries(Object.keys(v).sort().map(key => [key, flat(v[key])])) : v;
  let bad = 0; const same = (a, b, what) => { a = JSON.stringify(flat(a)); b = JSON.stringify(flat(b)); if (a !== b) { bad++; console.error(`differs, ${what}:\n  demo      ${a}\n  database  ${b}`); } };
  said.forEach((x, n) => same(x, db.said[n], `request ${n} ${JSON.stringify(STEPS[n]).slice(0, 120)}`));
  same(Object.entries(kept).flatMap(([kind, l]) => l.map(({ id, rev, ...body }) => ({ kind, id, body }))).sort((a, b) => `${a.kind} ${a.id}` < `${b.kind} ${b.id}` ? -1 : 1), db.kept, 'what is kept');
  const refused = said.filter(Boolean).length; if (refused < 25 || said.length - refused < 15) { bad++; console.error(`only ${refused} of ${said.length} refused`); }
  if (bad) process.exit(1); console.log(` customers: demo and database agree on ${said.length} requests, ${refused} of them refused`);
}
