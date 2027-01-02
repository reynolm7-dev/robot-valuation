// The same people, needs, proof, permissions, steps given, hours and reports put to the demo's rules (monitor/eligible.mjs, worktime.mjs, stepwork.mjs) and to the database
// (people.sql, stepwork.sql): both must keep and refuse the same, in the same words, and end with the same lists.  sql: prints the SQL.  check: reads what it answered.
import { crewRefusal, keepCrew, answer, WORK } from '../../monitor/eligible.mjs';
import { timeRefusal, keepTime } from '../../monitor/worktime.mjs';
import { report } from '../../monitor/stepwork.mjs';
const JOBS = [{ id: 'a', name: 'Order a' }, { id: 'z', name: 'Order z', sent: 5 }], ME = '00000000-0000-0000-0000-0000000000a1';
const PLAN = { version: 1, key: 'k', orders: [{ job: 'a', name: 'Order a', part: 'p', steps: [{ station: 'lathe', setup: 20 }, { station: 'mill' }, { station: 'free' }] }, { job: 'z', name: 'Order z', part: 'p', steps: [{ station: 'lathe' }] }], asks: [], out: [] };
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Dublin' }), day = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10), long = 'x'.repeat(300), now = Math.floor(Date.now() / 1000);
const BASE = {
  person: { name: ' Ann ', skills: [], extra: 1 }, need: { station: 'lathe', work: 'run', proof: true, permit: true, certs: [' Lifting '], extra: 1 },
  proof: { person: 'ann', what: 'run', station: 'lathe', cert: 'x', ref: ' Folder 3 ', from: day(-400), until: day(300), state: 'waiting', addedBy: 'X', extra: 1 },
  permit: { person: 'ann', work: 'run', station: 'lathe', from: day(-30), until: '', state: 'given', givenBy: 'X', extra: 1 }, turn: { job: 'a', step: 1, person: 'ann', on: day(1), station: 'x', givenBy: 'X', extra: 1 },
  time: { person: 'ann', job: 'a', step: 1, on: today, hours: 2, what: 'work', note: ' Ok ', state: 'sent', sentBy: 'X', extra: 1 },
};
const add = kind => (id, more = {}) => [kind, id, { ...BASE[kind], ...more }], [person, need, proof, permit, turn, time] = Object.keys(BASE).map(add), set = (id, more) => ['set', id, more], gone = id => ['gone', id, null];
let k = 0; const at = { 1: 0, 2: 0, 3: 0 }, r = (step, what, more, good) => { const n = at[step]; if (good) at[step]++; return ['report', `r${++k}`, { job: 'a', step, version: 1, n, what, ...more }, good]; };
const bad = (f, id, list) => list.map(x => [...f(id, x), false]), ok = x => [...x, true], no = x => [...x, false];
const cert = (id, who, more) => proof(id, { person: who, what: 'certificate', cert: 'lifting', ...more }), yes = { state: 'confirmed' }, why = { why: ' Wrong person ' };
const STEPS = [
  ...bad(person, 'ann', [{ name: ' ' }, { name: 5 }, { name: long }, { type: 'x' }, { company: long }, { last: 'x' }, { last: '2026-02-30' }, { shifts: 'x' }, { shifts: [' '] }, { shifts: ['Early', ' early'] }, { shifts: Array.from({ length: 11 }, (_, i) => `s${i}`) }, { shifts: [5] },
    { away: 'x' }, { away: [{}] }, { away: [{ from: today }] }, { away: [{ from: today, to: day(-1) }] }, { away: [null] }, { account: 'nobody' }]),
  ok(person('ann', { account: ME, away: [{ from: day(5), to: day(6), why: 'x' }], shifts: [' Early '] })), no(person('bo', { name: 'ANN' })), no(person('bo', { name: 'Bo', account: ME })), ok(person('bo', { name: 'Bo', type: 'contractor', company: ' Agency ', last: day(20), shifts: ['Late'] })),
  ok(person('cy', { name: 'Cy', account: '', last: day(-3) })), ok(person('cy2', { name: 'cy' })), ok(gone('cy2')), ok(person('di', { name: 'Di' })), ok(person('ed', { name: 'Ed', shifts: ['early', 'Late'] })), ok(set('ann', { name: 'Ann B' })), ok(set('ann', { name: 'Ann' })),
  ...bad(need, 'run.lathe', [{ station: '' }, { station: 5 }, { work: 'x' }, { work: null }, { station: 'mill' }, { work: 'set up' }, { certs: 'x' }, { certs: [' '] }, { certs: ['a', 'A '] }, { proof: false, permit: 'yes', certs: [] }]),
  ok(person('fay', { name: 'Fay' })), no(proof('q0', { person: 'zz' })),
  ok(need('run.lathe')), ok(need('set-up.lathe', { work: 'set up', permit: false, certs: null })), ok(need('run.mill', { station: 'mill', proof: false, certs: [] })), ok(need('repair.mill', { station: 'mill', work: 'repair' })), ok(gone('repair.mill')),
  ...bad(proof, 'q1', [{ what: 'x' }, { what: null }, { station: ' ' }, { what: 'certificate', cert: '' }, { ref: '' }, { ref: long }, { from: null }, { from: 'x' }, { from: day(1), until: null }, { until: day(-401) }, { until: 'x' }, { state: 'confirmed' }, { state: null }]),
  ok(proof('q1')), no(set('q1', { person: 'bo' })), no(set('q1', { ...yes, ref: 'Other' })), no(set('q1', { state: 'x' })), no(set('q1', { state: 'withdrawn' })), ok(set('q1', { ref: 'Folder 4' })), ok(set('q1', { ...yes, confirmedBy: 'X' })), no(set('q1', { until: day(900) })), no(set('q1', { state: 'waiting' })), no(gone('q1')), no(set('q1', { state: 'withdrawn', why: long })),
  ok(proof('q2', { until: '' })), ok(gone('q2')), ok(proof('q3')), ok(set('q3', { state: 'withdrawn', ...why })), no(set('q3', yes)), no(gone('q3')), ok(cert('q4', 'ann')), ok(cert('q5', 'bo', { until: day(3) })), ok(set('q5', yes)),
  ...bad(permit, 'm1', [{ person: 'zz' }, { work: 'x' }, { station: '' }, { from: 'x' }, { until: day(-31) }, { state: 'taken', why: 'x' }, { state: null }]), r(1, 'start', {}, false),
  ok(permit('m1')), no(set('m1', { until: day(3) })), no(set('m1', { state: 'taken' })), no(set('m1', { state: 'given' })), no(gone('m1')), ok(permit('m2', { person: 'bo', other: true })), ok(permit('m3', { person: 'di', until: day(-1) })), ok(permit('m4', { person: 'ed', from: day(4) })), ok(permit('m5', { person: 'fay' })), ok(set('m5', { state: 'taken', ...why })), no(set('m5', { state: 'given' })), no(permit('m6', { person: null })),
  ...bad(turn, 'a.1', [{}, { step: 2 }, { step: 'x' }, { job: 5 }, { person: 'zz' }, { on: day(-1) }, { on: 'x' }, { shift: long }, { person: 'bo' }, { person: 'di' }, { person: 'cy' }]), no(turn('a.9', { step: 9 })), no(turn('z.1', { job: 'z' })), no(turn('b.1', { job: 'b' })), ok(turn('a.3', { step: 3, person: 'di' })), no(turn('a.3', { step: 3, person: 'cy' })),
  r(1, 'start', { person: 'ann' }, false), ok(set('q4', yes)), ok(turn('a.1', { shift: ' early ' })), no(turn('a.1', { shift: 'Late' })), no(turn('a.1', { on: day(5) })), no(turn('a.1', { shift: 'Late', person: 'di' })), no(turn('a.1', { person: 'bo', on: day(21) })),
  r(1, 'take', { person: 'ann' }, false), r(1, 'start', { person: 'zz' }, false), r(1, 'start', { person: 'ann', setter: 'zz' }, false), r(1, 'start', { person: 'ann' }, false), ok(proof('s1', { what: 'set up' })), r(1, 'start', { person: 'ann' }, false), ok(set('s1', yes)), r(1, 'start', { person: 'ann', setter: 'bo' }, false), r(1, 'start', { person: 'bo' }, false),
  ok(proof('b1', { person: 'bo' })), ok(set('b1', yes)), r(1, 'start', { person: 'bo', setter: 'ann' }, false), r(1, 'start', { person: 'bo', setter: 'ann', beside: 'bo' }, false), r(1, 'start', { person: 'bo', setter: 'ann', beside: 'di' }, false), no(time('t1')), r(1, 'start', { person: 'bo', setter: 'ann', beside: 'ann', made: now - 3600 }, true), no(turn('a.1', { person: 'bo' })), ok(turn('a.1', { person: 'bo', beside: 'ann', on: today })),
  r(1, 'hours', { hours: 3 }, true), r(1, 'take', {}, false), r(1, 'take', { person: 'bo', beside: 'ann' }, false), r(1, 'take', { person: 'di' }, false), r(1, 'take', { person: 'ann' }, true), r(1, 'count', { good: 4, scrap: 0, person: 'bo' }, true), r(1, 'block', { why: 'Jam' }, true), ok(set('m1', { state: 'taken', ...why })), r(1, 'clear', {}, false), r(1, 'take', { person: 'fay' }, false),
  ok(permit('m7', { until: day(-2) })), r(1, 'clear', {}, false), r(1, 'clear', { made: now - 3 * 86400 }, true), r(1, 'done', {}, true), r(1, 'reopen', {}, false), ok(permit('m8')), r(1, 'reopen', {}, true), r(2, 'start', {}, false), r(2, 'start', { person: 'bo' }, false), r(3, 'block', { why: 'x' }, true), r(3, 'clear', {}, true),
  ...bad(time, 't1', [{ person: 'zz' }, { step: 9 }, { step: 1.5 }, { step: 2 }, { job: 'x' }, { what: 'x' }, { what: null }, { on: day(1) }, { on: 'x' }, { hours: 0 }, { hours: -1 }, { hours: 25 }, { hours: 1.234 }, { hours: '2' }, { hours: null }, { note: long }, { state: 'approved' }, { state: null }, { instead: 'zz' }]),
  ok(time('t1')), no(set('t1', { person: 'bo' })), no(set('t1', { state: 'approved', hours: 9 })), no(set('t1', { state: 'x' })), no(set('t1', { state: 'back' })), ok(set('t1', { hours: 2.25, what: 'rework' })), ok(set('t1', { state: 'approved', decidedBy: 'X' })), no(set('t1', { hours: 3 })), no(gone('t1')), r(1, 'hours', { hours: 4 }, false),
  no(time('t2', { hours: 21.76 })), ok(time('t2', { hours: 21.75 })), ok(set('t2', { state: 'back', ...why })), no(set('t2', { state: 'approved' })), ok(set('t2', { state: 'sent', hours: 1 })), ok(gone('t2')), no(time('t3', { instead: 't1', note: '' })), no(time('t3', { instead: 't1', person: 'bo' })), ok(time('t3', { instead: 't1', hours: 24, note: ' Typed wrong ' })), no(time('t4', { instead: 't1' })), ok(set('t3', { hours: 0 })), ok(set('t3', { state: 'approved' })), ok(time('t4', { hours: 24 })), ok(time('t5', { person: 'bo', what: 'set-up', note: null })),
  no(gone('ann')), no(gone('bo')), no(gone('fay')), ok(person('gus', { name: 'Gus' })), ok(gone('gus')), ok(gone('a.1')), ok(gone('run.mill')), r(3, 'block', { why: 'y' }, true),
];
// Everyone, at every machine, for every kind of work, on four days and three shifts: the one answer, asked on both sides.
const ASKED = ['ann', 'bo', 'cy', 'di', 'ed', 'fay', 'zz'].flatMap(person => ['lathe', 'mill', 'free'].flatMap(station => WORK.flatMap(work => [today, day(-1), day(5), day(40)].flatMap(on => [null, 'Early', 'Late'].map(shift => ({ person, station, work, on, shift }))))));
const MARK = '~~', q = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
if (process.argv[2] === 'sql') {
  console.log(`set client_min_messages = warning;
insert into public.monitor_sites (name, token_sha256, settings) values ('Same people', repeat('6', 64), ${q({ jobs: JOBS.map(({ sent, ...j }) => j) })});
insert into public.monitor_site_members (site_id, user_id) select id, '${ME}' from public.monitor_sites where name = 'Same people';
select set_config('request.jwt.claim.sub', '${ME}', false);
create temp table said (n int, x jsonb);
create function pg_temp.s() returns uuid language sql as $$ select id from public.monitor_sites where name = 'Same people' $$;
create function pg_temp.step(p_n int, k text, p_id text, a jsonb) returns void language plpgsql as $$
declare s uuid := pg_temp.s(); o public.monitor_records; begin
  if k = 'report' then perform public.monitor_report_step(s, a || jsonb_build_object('id', p_id));
  else select * into o from public.monitor_records where site_id = s and id = p_id;
    if k = 'gone' then perform public.monitor_remove_record(s, o.kind, p_id, o.rev); elsif k = 'set' then perform public.monitor_save_record(s, o.kind, p_id, o.body || a, o.rev); else perform public.monitor_save_record(s, k, p_id, a, coalesce(o.rev, 0)); end if; end if;
  insert into said values (p_n, 'null');
exception when others then insert into said values (p_n, to_jsonb(sqlerrm)); end $$;
select public.monitor_release_plan(pg_temp.s(), 1, 'k', ${q(PLAN)}, '[]');
update public.monitor_sites set settings = ${q({ jobs: JOBS })} where name = 'Same people';`);
  STEPS.forEach(([what, id, a], j) => console.log(`select pg_temp.step(${j}, ${q(what)}, ${q(id)}, ${q(JSON.stringify(a))});`));
  console.log(`select '${MARK}'::text || jsonb_build_object('said', (select jsonb_agg(x order by n) from said), 'work', public.monitor_list_steps(pg_temp.s()), 'all', (select jsonb_object_agg(id, body) from public.monitor_records where site_id = pg_temp.s()),
  'can', (select jsonb_agg(public.monitor_can(pg_temp.s(), x ->> 'person', x ->> 'station', x ->> 'work', x ->> 'on', x ->> 'shift') order by k) from jsonb_array_elements(${q(ASKED)}::jsonb) with ordinality t (x, k)))::text;
delete from public.monitor_sites where name = 'Same people';`);
} else {
  let input = ''; for await (const x of process.stdin) input += x;
  const line = input.split('\n').find(x => x.startsWith(MARK)); if (!line) { console.error(input); throw new Error('no answer from the database'); }
  const db = JSON.parse(line.slice(MARK.length)), all = {}, kind = {}, clean = o => JSON.parse(JSON.stringify(o)), me = { by: db.work[0].by, at: now }; let work = [];
  const of = K => Object.entries(all).filter(([id]) => kind[id] === K).map(([id, x]) => ({ ...x, id }));
  const ctx = () => ({ people: of('person'), needs: of('need'), proofs: of('proof'), permits: of('permit'), turns: of('turn'), times: of('time'), plans: [PLAN], jobs: JOBS, work, members: [ME], today, dayAt: t => new Date(t * 1000).toLocaleDateString('en-CA', { timeZone: 'Europe/Dublin' }) });
  const said = STEPS.map(([what, id, a]) => { try {
    if (what === 'report') { work = report({ jobs: JOBS, plans: [PLAN], work, holds: [], inspections: [], methods: [], crew: ctx(), times: of('time') }, { id, ...clean(a) }, me); return null; }
    const was = all[id] ? { ...all[id], id } : null, next = what === 'gone' ? null : { ...(what === 'set' ? was : {}), ...clean(a), id }, K = was ? kind[id] : what, c = ctx(), no = K === 'time' ? timeRefusal(was, next, c) : crewRefusal(K, was, next, c);
    if (no) throw new Error(no); if (next) { const { id: _, ...body } = K === 'time' ? keepTime(was, next, me) : keepCrew(K, was, next, me, c); all[id] = clean(body); kind[id] = K; } else delete all[id];
    return null; } catch (e) { return e.message; } });
  const flat = (v, f) => /(At|^at|^began)$/.test(f || '') && v != null ? 'then' : v && typeof v === 'object' ? Array.isArray(v) ? v.map(x => flat(x)) : Object.fromEntries(Object.keys(v).sort().map(g => [g, flat(v[g], g)])) : v;
  let wrong = 0; const same = (x, y, what) => { x = JSON.stringify(flat(x)); y = JSON.stringify(flat(y)); if (x !== y) { wrong++; console.error(`differs, ${what}:\n  demo      ${x}\n  database  ${y}`); } };
  said.forEach((x, j) => { same(x, db.said[j], `request ${j} ${JSON.stringify(STEPS[j]).slice(0, 200)}`); const want = STEPS[j][3]; if (want !== undefined && want !== !x) { wrong++; console.error(`request ${j} was ${x ? `refused: ${x}` : 'kept'}`, JSON.stringify(STEPS[j]).slice(0, 220)); } });
  for (const id of new Set([...Object.keys(all), ...Object.keys(db.all)])) same(all[id], db.all[id], id);
  same(work, db.work, 'the reports'); const c = ctx(), seen = new Set(); ASKED.forEach((x, j) => { const a = answer(c, x); seen.add(a.can); same(a, db.can[j], JSON.stringify(x)); });
  const refused = said.filter(Boolean).length; if (refused < 120 || said.length - refused < 60 || seen.size < 4) { wrong++; console.error(`${refused} refused of ${said.length}; answers ${[...seen]}`); }
  if (wrong) process.exit(1); console.log(` people: demo and database agree on ${said.length} requests, ${refused} of them refused, and on ${ASKED.length} questions of who can do what`);
}
