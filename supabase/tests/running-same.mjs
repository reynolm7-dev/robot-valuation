// The same instructions, handovers and reports put to the demo's rules (monitor/methods.mjs, handover.mjs, stepwork.mjs) and to the database
// (running.sql, stepwork.sql): both must keep and refuse the same, in the same words, and end with the same lists.  sql: prints the SQL.  check: reads what it answered.
import { methodRefusal, keepMethod } from '../../monitor/methods.mjs';
import { handoverRefusal, keepHandover } from '../../monitor/handover.mjs';
import { report } from '../../monitor/stepwork.mjs';
const JOBS = [{ id: 'a', name: 'Order a' }], PLAN = { version: 1, key: 'k', orders: [{ job: 'a', name: 'Order a', part: 'p', steps: [{ station: 'l' }, { station: 'm' }] }], asks: [], out: [] };
const checks = [{ what: ' Bore ', unit: ' mm ', low: 19.9, high: 20.1 }, { what: 'No burrs', unit: '', low: null, high: null }];
const base = { part: 'p', step: 1, station: 'l', n: 1, title: ' Turn ', lines: [' Load ', 'Turn'], checks, note: null, state: 'draft' };
const add = (id, more = {}) => ['method', id, { ...base, ...more }], set = (id, more) => ['set', id, more], gone = id => ['gone', id, null];
const give = { shift: ' Early ', from: 1000, to: 2000, giver: ' Ann ', note: ' Watch it ', open: [{ text: ' Step 1 ', href: '#/x' }], state: 'given' }, hand = (id, more = {}) => ['handover', id, { ...give, ...more }];
let k = 0, seen = {}; const r = (step, what, more = {}) => { const n = seen[step] || 0; seen[step] = n + 1; return ['report', `r${++k}`, { job: 'a', step, version: 1, n, what, ...more }, true]; };
const no = (step, what, more = {}) => ['report', `r${++k}`, { job: 'a', step, version: 1, n: seen[step] || 0, what, ...more }, false], c = (good, scrap, rework) => ({ good, scrap, ...(rework !== undefined && { rework }) });
const M1 = { method: 'p.1.1' }, M2 = { method: 'p.1.2' };
const STEPS = [
  ...[{ part: '' }, { part: 5 }, { part: 'x'.repeat(71) }, { step: 0 }, { step: 1.5 }, { step: '1' }, { step: 101 }, { station: ' ' }, { state: 'approved' }, { state: undefined }, { n: 2 }, { n: '1' }, { title: ' ' }, { title: 'x'.repeat(81) }, { lines: [] }, { lines: 'a' }, { lines: ['a', ' '] }, { lines: [5] }, { lines: Array(31).fill('a') }, { lines: ['x'.repeat(301)] },
    { checks: undefined }, { checks: [{}] }, { checks: [{ what: 'a', unit: '', low: 1 }] }, { checks: [{ what: 'a', unit: null, low: 1, high: 2 }] }, { checks: [{ what: 'a', unit: '', low: 3, high: 2 }] }, { checks: [{ what: 'a', unit: '', low: '1', high: 2 }] }, { checks: [{ what: 'a', unit: 'x'.repeat(13), low: 1, high: 2 }] }, { checks: Array(11).fill(checks[0]) }, { checks: ['a'] }, { note: 'x'.repeat(301) }].map(x => add('p.1.1', x)),
  add('other'), r(1, 'block', { why: 'No bar' }), r(1, 'clear'), r(1, 'start'), add('p.1.1', { extra: 1, approvedBy: 'X' }), add('p.1.2', { n: 2, note: 'x' }), set('p.1.1', { part: 'q' }), set('p.1.1', { n: 2 }), set('p.1.1', { state: 'approved' }), set('p.1.1', { title: '' }), set('p.1.1', { title: 'Turn it', writtenBy: 'X' }),
  r(1, 'count', c(3, 0)), set('p.1.1', { state: 'review' }), set('p.1.1', { title: 'Other', state: 'approved' }), set('p.1.1', { state: 'review' }), set('p.1.1', { state: 'withdrawn', why: 'x' }), set('p.1.1', { state: 'draft' }), set('p.1.1', { state: 'draft', why: ' Wrong size ' }), set('p.1.1', { lines: ['Load', 'Turn to 20'] }), gone('p.1.1'), add('p.1.1'), set('p.1.1', { state: 'review' }), gone('p.1.1'), set('p.1.1', { state: 'approved' }),
  no(1, 'count', c(4, 0)), no(1, 'count', { ...c(4, 0), method: 'p.1.9' }), no(1, 'done'), r(1, 'count', { ...c(20, 1, 4), ...M1 }), no(1, 'count', { ...c(20, 1, 4), ...M1 }), no(1, 'count', { ...c(20, 1, -1), ...M1 }), no(1, 'count', { ...c(20, 1, 1.5), ...M1 }), r(1, 'count', { ...c(21, 1, null), ...M1 }), no(1, 'done', M1), no(1, 'mend', { ...c(0, 0), ...M1 }), no(1, 'mend', { ...c(4, 1), ...M1 }), no(1, 'mend', { good: 1, ...M1 }), no(1, 'mend', { good: 1 }), r(1, 'mend', { ...c(2, 1), ...M1 }), no(1, 'count', { ...c(1, 1), ...M1 }), no(1, 'done', M1), no(1, 'mend', { ...c(2, 0), ...M1 }), r(1, 'mend', { ...c(1, 0), ...M1 }), no(1, 'mend', { ...c(1, 0), ...M1 }),
  r(2, 'start'), no(2, 'count', c(20, 2, 3)), r(2, 'count', c(20, 1, 3)), no(1, 'count', { ...c(23, 2), ...M1 }), no(1, 'pass', { found: [20, true], ...M1 }), no(1, 'fail', { why: 'x', ...M1 }), r(1, 'done', M1), no(2, 'done'), ...['start', 'count', 'mend', 'done', 'clear', 'block', 'reopen'].map(w => no(1, w, { ...c(1, 1), why: 'x', ...M1 })),
  ...[undefined, null, 'x', [], [20], [20, true, 1], ['20', true], [20, 1], [true, true], [null, true], [19.8, true], [20.2, false], [20, false]].map(found => no(1, 'pass', { found, ...M1 })), no(1, 'pass', { found: [20, true] }), no(1, 'fail', M1), no(1, 'fail', { why: 'x'.repeat(201), ...M1 }), r(1, 'fail', { why: ' Bore too big ', ...M1 }), r(1, 'count', { ...c(25, 2), ...M1 }),
  set('p.1.1', { title: 'New' }), set('p.1.1', { state: 'draft', why: 'x' }), set('p.1.1', {}), gone('p.1.1'), add('p.1.2', { n: 2 }), add('p.1.2', { n: 2, note: ' ' }), add('p.1.3', { n: 3, note: 'x' }), add('p.1.2', { n: 2, note: ' New insert ', checks: [{ what: 'Length', unit: 'mm', low: 5, high: null }] }), r(1, 'done', M1), set('p.1.2', { state: 'review' }), set('p.1.2', { state: 'approved' }),
  no(1, 'pass', { found: [20, true], ...M1 }), no(1, 'pass', { found: [4.9], ...M2 }), r(1, 'pass', { found: [5], ...M2 }), no(1, 'pass', { found: [5], ...M2 }), no(1, 'start', M2), r(1, 'reopen', M2), r(1, 'block', { why: 'Stop', made: 5e10 }), set('p.1.2', { state: 'withdrawn' }), set('p.1.2', { state: 'withdrawn', why: ' Unsafe ' }), no(1, 'clear', M2), no(1, 'clear'), set('p.1.2', { state: 'approved' }),
  add('p.1.3', { n: 3, note: 'Safe again', station: 'z', checks: [] }), set('p.1.3', { state: 'review' }), set('p.1.3', { state: 'approved' }), no(1, 'clear', { method: 'p.1.3' }), add('p.2.1', { step: 2, station: 'm', checks: [] }), set('p.2.1', { state: 'review' }), set('p.2.1', { state: 'approved' }), no(2, 'mend', c(3, 0)), r(2, 'mend', { ...c(3, 0), method: 'p.2.1' }), no(2, 'start', { made: 5, method: 'p.2.1' }),
  ...[{ from: 'x' }, { from: 1.5 }, { from: 2000 }, { giver: ' ' }, { giver: 'x'.repeat(61) }, { note: 'x'.repeat(1001) }, { open: null }, { open: [{ text: 'a' }] }, { open: [{ text: ' ', href: '' }] }, { open: Array(61).fill({ text: 'a', href: '' }) }, { state: 'taken', taker: 'Ben' }, { state: undefined }].map(x => hand('h1', x)),
  hand('h1', { gaveAccount: 'X', taker: 'X' }), set('h1', { note: 'More', open: [] }), set('h1', { to: 3000 }), set('h1', { state: 'taken' }), set('h1', { state: 'taken', taker: ' ANN' }), set('h1', { state: 'taken', taker: 'Ben', takerNote: 'x'.repeat(1001) }), gone('h1'), set('h1', { state: 'taken', taker: ' Ben ', takerNote: ' Seen ', note: 'changed', giver: 'X' }), set('h1', { note: 'x' }), set('h1', { state: 'taken', taker: 'Cat' }), gone('h1'), hand('h2', { shift: 5, note: 5 }),
];
const MARK = '~~', q = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Same running', repeat('6', 64), ${q({ jobs: JOBS })});
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same running';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same running' $$;
create function pg_temp.step(p_n int, k text, p_id text, a jsonb) returns void language plpgsql as $$
declare s uuid := pg_temp.s(); o public.monitor_records; begin
  if k = 'report' then perform public.monitor_report_step(s, a || jsonb_build_object('id', p_id));
  elsif k in ('gone', 'set') then select * into o from public.monitor_records where site_id = s and id = p_id;
    if k = 'gone' then perform public.monitor_remove_record(s, o.kind, p_id, o.rev); else perform public.monitor_save_record(s, o.kind, p_id, o.body || a, o.rev); end if;
  else perform public.monitor_save_record(s, k, p_id, a); end if;
  insert into said values (p_n, 'null');
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;
select public.monitor_release_plan(pg_temp.s(), 1, 'k', ${q(PLAN)}, '[]');`);
  STEPS.forEach(([what, id, a], n) => console.log(`select pg_temp.step(${n}, ${q(what)}, ${q(id)}, ${q(JSON.stringify(a))});`));
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'work', public.monitor_list_steps(pg_temp.s()),
  'all', (select jsonb_object_agg(id, body) from public.monitor_records where site_id = pg_temp.s()))::text;
delete from public.monitor_sites where name = 'Same running';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), all = {}, kind = {}, clean = o => JSON.parse(JSON.stringify(o)), at = Math.floor(Date.now() / 1000), me = { by: db.work[0].by, at }; let work = [];
  const list = () => Object.entries(all).filter(([id]) => kind[id] === 'method').map(([id, b]) => ({ ...b, id }));
  const said = STEPS.map(([what, id, a]) => { try {
    if (what === 'report') { work = report({ jobs: JOBS, plans: [PLAN], work, holds: [], inspections: [], methods: list() }, { id, ...clean(a) }, me); return null; }
    const was = all[id] ? { ...all[id], id } : null, now = what === 'gone' ? null : { ...(what === 'set' ? was : {}), ...clean(a), id }, K = was ? kind[id] : what, M = K === 'method', why = M ? methodRefusal(was, now, list()) : handoverRefusal(was, now);
    if (why) throw new Error(why); if (now) { const { id: _, ...body } = M ? keepMethod(was, now, me) : keepHandover(was, now, me); all[id] = clean(body); kind[id] = K; } else delete all[id];
    return null; } catch (e) { return e.message; } });
  const flat = (v, k) => /(At|^at|^began)$/.test(k || '') && v != null ? 'then' : v && typeof v === 'object' ? Array.isArray(v) ? v.map(x => flat(x)) : Object.fromEntries(Object.keys(v).sort().map(f => [f, flat(v[f], f)])) : v;
  let bad = 0; const same = (x, y, what) => { x = JSON.stringify(flat(x)); y = JSON.stringify(flat(y)); if (x !== y) { bad++; console.error(`differs, ${what}:\n  demo      ${x}\n  database  ${y}`); } };
  said.forEach((x, n) => { same(x, db.said[n], `request ${n} ${JSON.stringify(STEPS[n]).slice(0, 140)}`); const want = STEPS[n][3]; if (want !== undefined && want !== !x) { bad++; console.error(`request ${n} was ${x ? `refused: ${x}` : 'kept'}`, JSON.stringify(STEPS[n])); } });
  for (const id of new Set([...Object.keys(all), ...Object.keys(db.all)])) same(all[id], db.all[id], id);
  same(work, db.work, 'the reports');
  const refused = said.filter(Boolean).length; if (refused < 90 || said.length - refused < 40) { bad++; console.error(`${refused} refused of ${said.length}`); }
  if (bad) process.exit(1); console.log(` running the work: demo and database agree on ${said.length} requests, ${refused} of them refused`);
}
