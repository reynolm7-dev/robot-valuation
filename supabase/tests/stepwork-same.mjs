// The same reports put to the demo's rules (monitor/stepwork.mjs, and release in reserve.mjs) and to the database (stepwork.sql, plan.sql):
// both must keep and refuse the same, in the same words, and end with the same list.  sql: prints the SQL.  check: reads what it answered.
import { report } from '../../monitor/stepwork.mjs';
import { release } from '../../monitor/reserve.mjs';
const JOBS = ['a', 'b'].map(id => ({ id, name: `Order ${id}` }));
const steps = [{ station: 'l', note: 'Turn', minutes: 1, place: 'Lathe' }, { station: 'm', note: 'Mill', minutes: null, place: 'Mill' }, { station: 'p', note: 'Pack', minutes: 0.5, place: 'Packer' }];
const o = (job, st = steps) => ({ job, name: `Order ${job}`, qty: 100, left: 100, steps: st }), rel = (version, orders) => ({ release: { version, key: `k${version}`, orders, asks: [], out: [] } });
let id = 0, seen = {}, v = 1;
// n is counted here as each report is expected to be kept; a refused one is marked with no().
const r = (step, what, more = {}) => { const key = `${more.job || 'a'}${step}`, n = seen[key] || 0; seen[key] = n + 1; return { report: { id: `r${++id}`, job: 'a', step, version: v, n, what, ...more }, kept: true }; };
const no = (step, what, more = {}) => { const key = `${more.job || 'a'}${step}`; return { report: { id: `r${++id}`, job: 'a', step, version: v, n: seen[key] || 0, what, ...more }, kept: false }; };
const c = (good, scrap = 0) => ({ good, scrap });
const STEPS = [
  no(1, 'start'), rel(1, [o('a'), o('b', [])]), no(1, 'start', { version: 2 }), no(1, 'start', { version: '1' }), no(1, 'start', { job: 'zz' }), no(4, 'start'), no(0, 'start'), no(1.5, 'start'), no('1', 'start'), no(1, 'start', { job: 'b' }), no(1, 'dance'), no(1, undefined),
  no(1, 'count', c(5)), no(1, 'done'), no(1, 'clear'), no(1, 'reopen'), no(2, 'start'), no(1, 'block'), no(1, 'block', { why: ' \n\t ' }), no(1, 'block', { why: 'x'.repeat(201) }), no(1, 'block', { why: 5 }),
  r(1, 'block', { why: '  No bar\t' }), no(1, 'start'), no(1, 'block', { why: 'again' }), no(1, 'count', c(1)), no(1, 'done'), r(1, 'clear'), r(1, 'start'), no(1, 'start'), no(1, 'done'),
  no(1, 'count', c('5')), no(1, 'count', c(-1)), no(1, 'count', c(1.5)), no(1, 'count', { good: 1 }), no(1, 'count', c(1000001)), no(1, 'count', c(0)), r(1, 'count', c(40, 1)), { report: { id: `r${id}`, job: 'a', step: 1, version: 1, n: 9, what: 'count' } }, { report: { id: `r${id}`, job: 'a', step: 2, version: 1, n: 0, what: 'count' } },
  no(1, 'count', c(40, 1)), no(1, 'count', { ...c(50), n: 0 }), no(1, 'count', { ...c(50), n: null }), r(2, 'start'), r(2, 'count', c(30, 2)), no(2, 'count', c(39, 2)), no(1, 'count', c(31)), no(2, 'done'), r(1, 'block', { why: 'Tool broke' }), r(1, 'count', c(41, 1)), no(1, 'done'), r(1, 'clear'), r(1, 'done'),
  ...['start', 'count', 'block', 'clear', 'done'].map(w => no(1, w, { ...c(1), why: 'x' })), no(2, 'done'), r(2, 'count', c(38, 2)), no(2, 'done'), r(2, 'count', c(39, 2)), r(2, 'done'), no(1, 'reopen'), r(2, 'reopen'), r(1, 'reopen'), no(1, 'count', c(39, 3)), r(2, 'count', c(37, 2)), r(1, 'count', c(39, 3)), no(1, 'count', c(39, 3)),
  rel(2, [o('b')]), rel(2, [o('a', [])]), rel(2, [o('a', [steps[0], { ...steps[1], note: 'Mill twice' }])]), rel(2, [o('a', steps.slice(0, 2)), o('b', [])]), (v = 2, no(3, 'start')), no(1, 'done', { version: 1 }), r(1, 'done'), rel(3, [o('a', [steps[0], steps[1], steps[2], steps[2]]), o('b')]), (v = 3, r(1, 'start', { job: 'b' })),
  { jobs: [{ ...JOBS[0], finished: { at: 1 } }, JOBS[1]] }, no(2, 'done'), rel(4, [o('b', steps.slice(1))]), rel(4, [o('b', steps.slice(0, 1))]),
];
const MARK = '~~', q = x => `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Same steps', repeat('d', 64), ${q({ jobs: JOBS })});
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Same steps';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same steps' $$;
create function pg_temp.step(p_n int, p text, a jsonb) returns void language plpgsql as $$
declare s uuid := pg_temp.s(); begin
  if p = 'report' then perform public.monitor_report_step(s, a);
  elsif p = 'jobs' then update public.monitor_sites set settings = jsonb_build_object('jobs', a) where id = s;
  else perform public.monitor_release_plan(s, (a ->> 'version')::int, a ->> 'key', a, a -> 'asks'); end if;
  insert into said values (p_n, 'null');
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;`);
  STEPS.forEach((step, n) => { const [[k, x]] = Object.entries(step); console.log(`select pg_temp.step(${n}, ${q(k)}, ${q(JSON.stringify(x))});`); });
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'list', public.monitor_list_steps(pg_temp.s()))::text;
delete from public.monitor_sites where name = 'Same steps';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), by = db.list[0].by; let s = { items: [], moves: [], promises: [], drawings: [], plans: [], jobs: JOBS, work: [] };
  const said = STEPS.map((step, n) => { const who = { by, at: 1e6 + n, seq: n }; try {
    if (step.report) s.work = report(s, step.report, who); else if (step.jobs) s.jobs = step.jobs; else s = { ...s, ...release(s, step.release, who) };
    return null; } catch (e) { return e.message; } });
  let bad = 0; const same = (a, b, what) => { a = JSON.stringify(a); b = JSON.stringify(b); if (a !== b) { bad++; console.error(`differs, ${what}:\n  demo      ${a}\n  database  ${b}`); } };
  said.forEach((x, n) => same(x, db.said[n], `request ${n} ${JSON.stringify(STEPS[n]).slice(0, 110)}`));
  const plain = l => l.map(w => [w.job, w.step, w.n, w.version, w.what, w.state, w.good, w.scrap, w.why, w.began != null, w.by]); same(plain(s.work), plain(db.list), 'the reports');
  // Nothing was refused by accident: each no() was refused, each r() kept.
  STEPS.forEach((x, n) => { if (x.kept !== undefined && x.kept !== !said[n]) { bad++; console.error(`request ${n} was ${said[n] ? `refused: ${said[n]}` : 'kept'}`, JSON.stringify(x)); } });
  const no = said.filter(Boolean).length;
  if (bad) process.exit(1); console.log(` steps: demo and database agree on ${said.length} requests, ${no} of them refused`);
}
