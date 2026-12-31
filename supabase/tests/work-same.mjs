// The same presses put to monitor/acts.mjs and to the database (work.sql, with the roles of team.sql), by each of the four roles: both must keep
// and refuse the same, in the same words, and end with the same.  sql: prints the SQL.  check: reads what it answered.
import { play } from '../../monitor/acts.mjs';
import { findingId } from '../../monitor/steps.mjs';
const T = 1_790_000_000, R = 'R1', CK = 'Grip time', ISSUE = `${R}:${CK}`;
const PEOPLE = { own: ['owner', null], man: ['manager', 250], big: ['manager', null], tec: ['technician', null], vie: ['viewer', null] };
const w = (id, d, more = {}) => ({ in: 'work', id, do: d, ...more }), add = (id, more = {}) => w(id, 'add', { title: `Task ${id}`, href: null, source: 'person', owner: '', due: '', ...more });
const fid = (from, check = CK) => findingId(R, check, from), f = (from, d, more = {}, check = CK) => ({ in: 'findings', id: fid(from, check), do: d, ...more }), about = (from, check = CK) => ({ problem: { robot: R, check, from }, snap: { state: 'new', last: from + 3600 } });
const fix = (at, more = {}) => ({ in: 'fixes', id: `${R}-${at}`, do: 'repair', serial: R, checks: [CK], what: 'New valve', note: '', at, ...more });
const STEPS = [
  // To-dos: anyone but a viewer.
  ['vie', add('a')], ['tec', add('a')], ['tec', add('a')], ['tec', w('a', 'set', { set: { steps: [{ t: 'One' }, { t: 'Two' }], inOrder: true, waits: true, pri: 1, owner: 'Bo' } })], ['vie', w('a', 'start')], ['tec', w('a', 'start')], ['tec', w('a', 'approve')], ['tec', w('a', 'done')],
  ['man', w('a', 'approve')], ['man', w('a', 'approve')], ['tec', w('a', 'tick', { k: 1, on: true })], ['tec', w('a', 'tick', { k: 0, on: true })], ['tec', w('a', 'tick', { k: 1, on: true })], ['tec', w('a', 'tick', { k: 0, on: false })], ['tec', w('a', 'tick', { k: 7, on: true })], ['tec', w('a', 'start')],
  ['tec', w('a', 'done')], ['tec', w('a', 'done')], ['tec', w('a', 'check')], ['tec', w('a', 'reopen')], ['tec', w('a', 'set', { set: { check: true, steps: null, inOrder: null } })], ['tec', w('a', 'done')], ['tec', w('a', 'reopen')], ['tec', w('a', 'done')], ['tec', w('a', 'check')], ['tec', w('a', 'check')], ['tec', w('a', 'trim')], ['tec', w('a', 'set', { set: { pri: 3 } })],
  ['tec', w('a', 'remove')], ['own', w('a', 'remove')], ['own', w('a', 'remove')], ['tec', w('a', 'dance')], ['tec', add('b')], ['tec', w('b', 'dance')], ['tec', w('b', 'set', { set: { title: 'x' } })], ['tec', w('b', 'set', { set: { by: 'own' } })], ['tec', w('b', 'remove')], ['tec', add('b2'), w('b2', 'done')],
  // A repair: a yes for someone else, or taken on.
  ['tec', add('c', { issue: ISSUE, owner: 'Bo' })], ['tec', add('c', { issue: ISSUE })], ['tec', add('c', { issue: ISSUE, owner: 'Bo', waits: true })], ['tec', add('c', { source: 'halberd', key: 'k1' })], ['tec', add('c', { approval: true })], ['tec', add('c', { issue: ISSUE, owner: ' TEC ' })], ['tec', w('c', 'set', { set: { due: '2027-01-02' } })], ['tec', w('c', 'set', { set: { owner: 'Bo' } })], ['tec', w('c', 'remove')],
  ['man', add('d', { issue: ISSUE, owner: 'Bo' })], ['man', add('d', { issue: ISSUE, owner: 'Bo', eur: 250.5 })], ['man', add('d', { issue: ISSUE, owner: 'man', eur: 900 })], ['man', add('d', { issue: ISSUE, eur: 250 })], ['tec', w('d', 'set', { set: { owner: 'tec' } })], ['tec', w('d', 'set', { set: { owner: 'Bo' } })], ['tec', w('d', 'remove')],
  ['big', add('e', { issue: 'R2:Safety stops', owner: 'Bo' })], ['tec', w('e', 'set', { set: { owner: 'tec' } })], ['tec', w('e', 'set', { set: { due: '2027-01-02' } })], ['tec', w('e', 'remove')], ['tec', w('e', 'done')], ['tec', w('e', 'remove')], ['tec', w('e', 'verdict', { v: 'fixed', at: T })], ['tec', w('e', 'verdict', { v: 'still' })], ['tec', w('e', 'verdict', { v: 'still' })], ['tec', w('e', 'reopen')], ['tec', w('e', 'reopen')],
  ['tec', w('g', 'dismiss', { key: 'k', title: 'Slow', source: 'halberd', reason: 'Not now' })], ['tec', w('g', 'remove')], ['own', w('g', 'dismiss', { key: 'k', title: 'Slow', source: 'halberd' })], ['tec', w('g', 'remove')],
  ['tec', add('i', { issue: 'order:j1' })], ['tec', add('i2', { issue: 'R1:service' })], ['tec', add('i3', { issue: 'profit:R1:x' })], ['tec', add('i4', { issue: 'R1:Safety' })], ['tec', add('i5', { issue: 'RULE:x' })], ['tec', add('i6', { issue: 'h:x' })],
  // Answers.
  ['vie', f(T, 'answer', { answer: 'right', cause: '', ...about(T) })], ['tec', f(T, 'answer', { answer: 'wrong', cause: 'Test', ...about(T) })], ['tec', f(T, 'leave', { why: 'Later', ...about(T) })], ['tec', f(T, 'answer', { answer: 'yes', cause: '', ...about(T) })], ['tec', f(T, 'answer', { answer: 'right', cause: '' })], ['tec', f(T, 'answer', { answer: 'right', cause: '', ...about(T - 9e5) })],
  ['tec', f(T, 'answer', { answer: 'partly', cause: 'Jaw', ...about(T) })], ['tec', f(T, 'worth', { eur: 90, how: 'Hours' })], ['tec', f(T, 'credit', { share: 0.5 })], ['tec', f(T, 'same', { other: 'x' })], ['tec', f(T, 'same', { other: null })], ['tec', f(T, 'snap', { snap: { state: 'approved', last: T + 9, approved: { at: 1, by: 'Mick' } } })], ['man', f(T, 'leave', { why: 'Later' })],
  ['tec', f(T, 'worth', { eur: 1, how: 'x' })], ['tec', f(T, 'answer', { answer: 'right', cause: '' })], ['tec', f(T, 'open')], ['tec', f(T, 'unsay')], ['tec', f(T, 'snap', { snap: { state: 'new', last: T + 9e8 } })], ['tec', f(T + 86400, 'answer', { answer: 'right', cause: '', ...about(T + 86400) })], ['tec', f(T + 9e5, 'answer', { answer: 'right', cause: '', ...about(T + 9e5) })],
  ['tec', f(T + 9e5, 'unsay')], ['own', f(T, 'open')], ['big', f(T, 'answer', { answer: 'wrong', cause: 'Test cell' })], ['tec', f(T, 'same', { other: 'y' })], ['man', f(T, 'open')], ['tec', f(T, 'dance')], ['own', f(T, 'answer', { answer: 'right', cause: '' })], ['tec', f(T, 'unsay')], ['own', f(T, 'unsay')], ['own', f(T, 'unsay')],
  // One press, all or nothing.
  ['tec', f(T, 'answer', { answer: 'right', cause: '', ...about(T) }), add('z', { issue: 'R1:Reach', owner: 'Bo' })], ['tec', f(T, 'answer', { answer: 'right', cause: '', ...about(T) }), add('z', { issue: 'R1:Reach', owner: 'tec' })],
  // Repairs.
  ['vie', fix(T)], ['tec', fix(T, { what: ' ' })], ['tec', fix(T, { labourH: -1 })], ['tec', fix(T, { partsEur: 2e6 })], ['tec', fix(4e9)], ['tec', add('q', { issue: ISSUE, owner: 'tec' })], ['tec', fix(T, { labourH: 2, tested: true, l: 'crit', key: 'k9', checks: ['Reach', CK], note: 'Held on the bench' })], ['tec', fix(T)], ['man', fix(T + 60, { checks: ['None'] })], ['tec', { in: 'fixes', id: `${R}-${T + 60}`, do: 'remove' }], ['own', { in: 'fixes', id: `${R}-${T + 60}`, do: 'remove' }], ['tec', { in: 'fixes', id: `${R}-${T}`, do: 'dance' }],
];
const MARK = '~~', q = x => `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`, uid = n => `00000000-0000-0000-0000-0000000000e${n}`, names = Object.keys(PEOPLE);
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into auth.users (id, email) values ${names.map((n, i) => `('${uid(i)}', '${n}@example.com')`).join(', ')};
insert into public.monitor_sites (name, token_sha256) values ('Same work', repeat('5', 64));
insert into public.monitor_site_members (site_id, user_id, role, approve_limit) select s.id, x.u::uuid, x.r, x.l from public.monitor_sites s, (values ${names.map((n, i) => `('${uid(i)}', '${PEOPLE[n][0]}', ${PEOPLE[n][1] ?? 'null'}::numeric)`).join(', ')}) x(u, r, l) where s.name = 'Same work';
create temp table said (n int, x jsonb);
create function pg_temp.go(p_n int, p_acts jsonb) returns void language plpgsql as $$
declare s uuid := (select id from public.monitor_sites where name = 'Same work'); v jsonb;
begin
  select jsonb_agg(a || coalesce((select jsonb_build_object('rev', w.rev) from public.monitor_work w where w.site_id = s and w.list = a ->> 'in' and w.id = a ->> 'id'), '{}')) into v from jsonb_array_elements(p_acts) a;
  begin v := public.monitor_do_work(s, v, (select max(n) from public.monitor_work_log)) - array['revs', 'seen', 'role', 'limit']; exception when others then v := jsonb_build_object('no', sqlerrm); end;
  insert into said values (p_n, v);
end $$;`);
  STEPS.forEach(([who, ...acts], i) => console.log(`select set_config('request.jwt.claim.sub', '${uid(names.indexOf(who))}', false); select pg_temp.go(${i}, ${q(acts)});`));
  console.log(`select '${MARK}' || jsonb_agg(x order by n)::text from said;\ndelete from public.monitor_sites where name = 'Same work'; delete from auth.users where email in (${names.map(n => `'${n}@example.com'`).join(', ')});`);
} else {
  const got = JSON.parse((await new Response(process.stdin).text()).split('\n').find(l => l.startsWith(MARK)).slice(MARK.length)), now = Math.floor(Date.now() / 1000);
  const sort = x => Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sort(x[k])])) : typeof x === 'number' && Math.abs(x - now) < 3600 ? 'now' : x, say = x => JSON.stringify(sort(x));
  let lists = { work: [], findings: [], fixes: [] }, bad = 0, no = 0;
  STEPS.forEach(([who, ...acts], i) => {
    const [role, limit] = PEOPLE[who]; let want;
    try { lists = play(lists, acts, { me: who, role, limit, now }); want = lists; } catch (e) { want = { no: e.message }; no++; }
    if (say(want) !== say(got[i])) { bad++; if (bad < 9) console.log(`work: step ${i}, ${who} ${JSON.stringify(acts)}\n  acts.mjs ${say(want).slice(0, 900)}\n  database ${say(got[i]).slice(0, 900)}`); }
  });
  if (bad || got.length !== STEPS.length) { console.log(`work: ${bad} of ${STEPS.length} presses differ`); process.exit(1); }
  console.log(` work: the app's rules and the database's agree on ${STEPS.length} presses by four roles, ${no} of them refused`);
}
