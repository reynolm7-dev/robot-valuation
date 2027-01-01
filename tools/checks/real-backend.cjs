// The app's database, for real: a throwaway Postgres made from the files in supabase/, answering the app's own requests the way
// Supabase's REST service does, as whoever is signed in. Nothing leaves this computer. Used by real-db.cjs.
//   const db = await makeDb();  const site = await db.site({...});  await db.signIn(context, 'pat');  ...  await db.drop();
// PGHOST/PGPORT/PGUSER/PGPASSWORD choose the server, as for supabase/tests/run.sh; as root with none set, it is the local one.
const { spawn } = require('node:child_process'), { readFileSync } = require('node:fs'), { randomUUID, randomBytes, createHash } = require('node:crypto'), path = require('node:path');
const SQL = path.resolve(__dirname, '../../supabase'), MOST = 1000;   // the most rows Supabase gives one request, unless the project says otherwise
const AS = !process.env.PGHOST && process.getuid?.() === 0 ? ['runuser', '-u', 'postgres', '--'] : [];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS', 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer' };

// One run of psql. Its answer is what the last statement printed; an error keeps the database's own code and words.
function run(program, args, input = '') {
  return new Promise((done, fail) => {
    const [cmd, ...rest] = [...AS, program, ...args], p = spawn(cmd, rest, { cwd: '/' }), out = [], err = [];
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => err.push(d)); p.on('error', fail); p.stdin.on('error', () => {});
    p.on('close', code => { const said = Buffer.concat(err).toString(), m = /ERROR:\s+(\w{5}): (.*)/.exec(said);
      code ? fail(Object.assign(new Error(m ? m[2] : said.trim() || `${program} stopped with ${code}`), { code: m?.[1] })) : done(Buffer.concat(out).toString().replace(/\n$/, '')); });
    p.stdin.end(input);
  });
}
const psql = (name, sql) => run('psql', ['-XtAq', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-d', name], sql);
const lit = v => { if (v == null) return 'null'; const tag = `$q${randomBytes(6).toString('hex')}$`; return `${tag}${typeof v === 'string' ? v : JSON.stringify(v)}${tag}`; };
const word = s => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error(`not a name: ${s}`), { code: '42601' }); return s; };

// The files in the order supabase/tests/run.sh runs them, read from it, so the two can't drift apart. A line that expects a refusal doesn't start with psql or grep.
function order() {
  const files = []; for (const line of readFileSync(`${SQL}/tests/run.sh`, 'utf8').split('\n')) { const m = /^(?:psql|grep) .*?\.\.\/([a-z-]+\.sql)/.exec(line); if (m && !/^undo|^drop/.test(m[1]) && !files.includes(m[1])) files.push(m[1]); }
  return files;
}
// What a plain Postgres has no use for: Supabase's own extensions, and the timetable. run.sh leaves the same out.
const text = f => { const s = readFileSync(`${SQL}/${f}`, 'utf8'); return ['alerts.sql', 'rules.sql'].includes(f) ? s.split('\n').filter(l => !/create extension|cron/.test(l)).join('\n') : s; };

// Everything a restore has to bring back: each table's rows and their fingerprint, the next number of each counter, and the rules
// (functions, policies, triggers, and who may use what).
const PRINT = `select json_object_agg(what, print) from (
  select format('%s.%s', schemaname, tablename) what, (xpath('/row/p/text()', query_to_xml(format('select count(*) || '' rows '' || coalesce(md5(string_agg(md5(t::text), '''' order by md5(t::text))), '''') p from %I.%I t', schemaname, tablename), false, true, '')))[1]::text print from pg_tables where schemaname in ('public', 'auth')
  union all select 'counter ' || sequencename, coalesce(last_value::text, 'not used') from pg_sequences where schemaname = 'public'
  union all select 'functions', count(*) || ' ' || md5(string_agg(pg_get_functiondef(oid) || coalesce((select string_agg(a::text, ',' order by a::text) from unnest(coalesce(proacl, acldefault('f', proowner))) a), ''), '' order by oid::regprocedure::text)) from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f'
  union all select 'policies', count(*) || ' ' || coalesce(md5(string_agg(p::text, '' order by p::text)), '') from pg_policies p
  union all select 'triggers', count(*) || ' ' || md5(string_agg(pg_get_triggerdef(oid), '' order by pg_get_triggerdef(oid))) from pg_trigger where not tgisinternal
  union all select 'tables', count(*) || ' ' || md5(string_agg(relname || relrowsecurity || coalesce((select string_agg(a::text, ',' order by a::text) from unnest(coalesce(relacl, acldefault('r', relowner))) a), ''), '' order by relname)) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') all_of_it`;

const STATUS = code => code === '42501' || code?.startsWith('28') ? 403 : code === '42883' ? 404 : code?.startsWith('23') ? 409 : /^(40|53|54|55|57|58|XX)/.test(code || '') ? 500 : 400;

async function makeDb({ name = `halberd_check_${process.pid}` } = {}) {
  await psql('postgres', `drop database if exists ${word(name)}; `); await psql('postgres', `create database ${name};`);
  await psql('postgres', 'drop role if exists anon; drop role if exists authenticated; drop role if exists service_role;').catch(() => {});
  const stub = readFileSync(`${SQL}/tests/stub-supabase.sql`, 'utf8').replace(/^create role.*$/m, l => l.replace(/create role (\w+)([^;]*);/g, (all, r) => `do $do$ begin ${all} exception when duplicate_object then null; end $do$;`));
  await psql(name, stub);
  const files = order();
  for (const f of files) { if (f === 'alerts.sql') await psql(name, readFileSync(`${SQL}/tests/stub-net.sql`, 'utf8')); await psql(name, text(f)); }
  const sql = q => psql(name, q), json = async q => JSON.parse(await sql(q) || 'null');
  const fns = {}; for (const f of await json(`select json_agg(json_build_object('name', proname, 'set', proretset, 'void', prorettype = 'void'::regtype,
    'args', (select json_object_agg(n, t::regtype::text) from unnest(proargnames[1:pronargs], proargtypes::oid[]) a(n, t) where n is not null and t is not null))) from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f'`)) fns[f.name] = f;
  const people = {}, log = [];
  const as = (who, q) => `begin; set local role ${who ? 'authenticated' : 'anon'}; set local "request.jwt.claim.sub" = '${who ? people[who].id : ''}'; set local statement_timeout = '8s';\n${q};\ncommit;`;

  // The part of the REST service's own query language the app uses: select, order, limit, offset, and a column set against a value.
  const where = (k, v) => { const m = /^(eq|gt|gte|lt|lte)\.([\s\S]*)$/.exec(v); if (!m) throw Object.assign(new Error(`this bridge can't read ${k}=${v}`), { code: '42601' }); return `${word(k)} ${{ eq: '=', gt: '>', gte: '>=', lt: '<', lte: '<=' }[m[1]]} ${lit(m[2])}`; };
  function shape(from, p) {
    const cols = (p.get('select') || '*').split(',').map(c => c === '*' ? c : word(c)).join(', '), tests = [], order = (p.get('order') || '').split(',').filter(Boolean).map(o => { const [c, way] = o.split('.'); return `${word(c)} ${way === 'desc' ? 'desc' : 'asc'}`; });
    for (const [k, v] of p) if (!['select', 'order', 'limit', 'offset'].includes(k)) tests.push(where(k, v));
    return `select coalesce(json_agg(t), '[]') from (select ${cols} from ${from}${tests.length ? ` where ${tests.join(' and ')}` : ''}${order.length ? ` order by ${order}` : ''} limit ${Math.min(+(p.get('limit') || MOST), MOST)} offset ${+(p.get('offset') || 0)}) t`;
  }
  // One request as the service would answer it: { status, body }.
  async function ask(who, method, where_, p, body) {
    try {
      const m = /^rpc\/(\w+)$/.exec(where_); if (!m) return { status: 200, body: await sql(as(who, shape(`public.${word(where_)}`, p))) };
      const f = fns[m[1]], keys = Object.keys(body || {}), args = keys.map(k => f?.args?.[k] && `${k} ${f.args[k]}`);
      if (!f || args.includes(undefined)) return { status: 404, body: JSON.stringify({ message: `Could not find the function public.${m[1]}(${keys.join(', ')}) in the schema cache` }) };
      const call = `public.${f.name}(${keys.map(k => `${k} => (select x.${k} from jsonb_to_record(${lit(body)}::jsonb) as x(${args.join(', ')}))`).join(', ')})`;
      if (f.void) { await sql(as(who, `select ${call}`)); return { status: 204, body: '' }; }
      return { status: 200, body: await sql(as(who, f.set ? shape(`${call} q`, p) : `select to_json(${call})`)) || 'null' };
    } catch (e) { return { status: STATUS(e.code), body: JSON.stringify({ code: e.code, message: e.message }) }; }
  }
  return {
    name, sql, json, files, log, people, ask: (who, fn, body, p = '') => ask(who, 'POST', `rpc/${fn}`, new URLSearchParams(p), body),
    async person(who, email = `${who}@example.com`) { people[who] = { id: randomUUID(), email }; await sql(`insert into auth.users (id, email) values ('${people[who].id}', ${lit(email)})`); return people[who]; },
    // A site with an owner, what its monitor has sent, and its settings: { name, settings, hours, events } as trial-backend.cjs makes them.
    async site({ name: called, settings = {}, hours = [], events = [] }, owner) {
      const id = randomUUID(); await sql(`insert into public.monitor_sites (id, name, token_sha256) values ('${id}', ${lit(called)}, '${createHash('sha256').update(id).digest('hex')}'); insert into public.monitor_site_members (site_id, user_id, role) values ('${id}', '${people[owner].id}', 'owner');`);
      const rows = [...hours.map((b, i) => ({ kind: 'summary', name: `h-${i}.json`, body: b, at: b.periodTo })), ...events.map((b, i) => ({ kind: 'event', name: `e-${i}.json`, body: b, at: new Date(b.at * 1000).toISOString() }))];
      if (rows.length) await sql(`insert into public.monitor_uploads (site_id, kind, name, body, bytes, received_at) select '${id}', r.kind, r.name, r.body, 1, r.at from jsonb_to_recordset(${lit(rows)}::jsonb) as r(kind text, name text, body jsonb, at timestamptz)`);
      if (Object.keys(settings).length) { const r = await ask(owner, 'POST', 'rpc/monitor_save_settings', new URLSearchParams(), { p_site: id, p_settings: settings }); if (r.status >= 300) throw new Error(`settings: ${r.body}`); }
      return id;
    },
    // Adds someone to a site, as accepting an invite does.
    add: (site, who, role, limit = null) => sql(`insert into public.monitor_site_members (site_id, user_id, role, approve_limit) values ('${site}', '${people[who].id}', '${role}', ${limit ?? 'null'})`),
    // Signs a browser in. net.down: every request fails as it does with no connection. net.slow: milliseconds added to each.
    async signIn(context, who) {
      const net = { down: false, slow: 0, refused: [] };
      await context.addInitScript(email => { localStorage.setItem('assay-session', JSON.stringify({ access: 'test', refresh: 'test', expires: Date.now() + 36e5, email })); localStorage.setItem('halberd-tour', 'done'); }, people[who].email);
      await context.route('https://uwouctuodptedoccymea.supabase.co/**', async route => {
        const q = route.request(), url = new URL(q.url()); if (net.down) return route.abort('internetdisconnected');
        if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        if (net.slow) await new Promise(r => setTimeout(r, net.slow));
        const at = url.pathname.replace('/rest/v1/', ''), r = await ask(who, q.method(), at, url.searchParams, q.method() === 'POST' ? q.postDataJSON() : null);
        log.push({ who, at, status: r.status }); if (r.status >= 300) net.refused.push(`${at}: ${r.body}`);
        return route.fulfill({ status: r.status, contentType: 'application/json', headers: cors, body: r.body }).catch(() => {});   // the page may have gone
      });
      return net;
    },
    // A backup taken with pg_dump and put into an empty database: what both hold, what came back different, and how big the backup was. use: asks the restored one as a person.
    async restored(use) {
      const to = `${name}_restored`, t0 = Date.now(), before = JSON.parse(await sql(PRINT)), dump = await run('pg_dump', ['-d', name]), t1 = Date.now();
      await psql('postgres', `create database ${to};`);
      try {
        await run('psql', ['-Xq', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-d', to], dump);
        const t2 = Date.now(), after = JSON.parse(await psql(to, PRINT));
        await use((who, q) => psql(to, as(who, q)));
        return { before, differs: [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(k => before[k] !== after[k]), mb: dump.length / 1e6, took: [(t1 - t0) / 1000, (t2 - t1) / 1000] };
      } finally { await psql('postgres', `drop database if exists ${to} with (force);`); }
    },
    drop: () => psql('postgres', `drop database if exists ${name} with (force);`),
  };
}
module.exports = { makeDb, run, psql, lit, order, MOST };
