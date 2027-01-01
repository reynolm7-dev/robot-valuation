// Customers (#/customers): UX-CU-1 to 4, in a demo and on a pretend real site that keeps records, and how the pages look and fit.
//   node tools/checks/pages/customers.cjs <site url> [picture folder]
const { chromium } = require('playwright'), { spawnSync } = require('node:child_process'), { createServer } = require('node:http'), { readFileSync, existsSync, rmSync } = require('node:fs'), path = require('node:path');
const { signIn, STAGES } = require('../trial-backend.cjs');
const BASE = process.argv[2], SHOTS = process.argv[3], ROOT = path.resolve(__dirname, '../../..'), DIR = 'dist-check-customers';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const now = () => Math.floor(Date.now() / 1000);
async function open(b, width, dark, ready) {
  const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = [], extra = ready && await ready(c);
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/status of [45]/.test(m.text())) errs.push(m.text()); });
  await c.addInitScript(d => { localStorage.setItem('halberd-tour', 'done'); if (d) localStorage.setItem('assay-theme', 'vault'); }, !!dark);
  const text = () => p.locator('#page').innerText(), go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); await p.waitForTimeout(350); };
  const looks = async (at, what) => { const s = await p.evaluate(() => ({ h: [...document.querySelectorAll('#page h1')].filter(x => x.checkVisibility()).length, w: document.documentElement.scrollWidth, odd: /undefined|NaN|\[object|null/.test(document.querySelector('#page').innerText), solid: [...document.querySelectorAll('#page button, #page a.btn')].filter(x => x.checkVisibility() && !x.matches('.secondary, .linkbtn, .danger')).length }));
    ok(s.h === 1 && s.w <= width && !s.odd && s.solid <= 1, `${at}: ${what} has one heading, fits, and at most one solid button`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}${dark ? '-dark' : ''}.png`, fullPage: true }); };
  return { c, p, errs, text, go, looks, extra };
}
const until = async (p, re, what) => { await p.waitForFunction(([s, f]) => new RegExp(s, f).test(document.body.innerText), [re.source, re.flags], { timeout: 9000 }).catch(async () => ok(false, `waited for ${what}`, (await p.locator('#page').innerText()).slice(0, 300).replace(/\s+/g, ' '))); };
async function demo(b, width, dark) {
  const at = `demo ${width}`, x = await open(b, width, dark), { p, text, go, looks } = x;
  await p.goto(`${BASE}app/?demo=1#/customers`); await p.waitForSelector('#cuRows tr', { timeout: 30000 }); await looks(at, 'the list');
  ok(/Two customers\./.test(await text()) && /83%, 5 of 6/.test(await text()) && /Too few orders to say/.test(await text()), `${at}: a share with six sent, none with two`, (await text()).slice(0, 400));
  // UX-CU-2: the figure opens the orders behind it, and they add up to it.
  await p.locator('#cuRows a', { hasText: '83%' }).click(); await p.waitForSelector('#cuSent'); const rows = await p.locator('#cuSent tbody tr').allInnerTexts();
  ok(rows.length === 6 && rows.filter(r => /Late/.test(r)).length === 1, `${at}: pressing it lists the six, one late`, String(rows.length)); await looks(at, 'orders');
  await go('#/customers/valves/orders', '#cuSent'); ok(/too few orders to say how often/.test(await text()) && !/%/.test(await text()), `${at}: under five, no percentage`);
  // A name on an order that is nobody's yet.
  await go('#/customers/bring', '#cuBring'); ok(/Example Motors/.test(await text()), `${at}: the name that is no customer is offered`); await looks(at, 'bringing names in');
  await p.click('#cuBring [type=submit]'); await until(p, /Three customers\./, 'three customers');
  for (const [tab, sel] of [['', '.cu .od-facts'], ['contacts', '#cuPerson'], ['quotes', '.cu p'], ['history', '.cu-past li']]) { await go(`#/customers/pumps${tab && `/${tab}`}`, sel); await looks(at, tab || 'overview'); }
  // Joined and taken apart.
  await go('#/customers/pumps', '.cu .od-facts'); await p.locator('summary', { hasText: 'Join another' }).click(); await p.selectOption('#cuJoin select', { label: 'Example Valves' }); await p.click('#cuJoin [type=submit]'); await until(p, /Joined to it: Example Valves/, 'joined');
  await go('#/customers/valves', '.cu .od-facts'); ok(/Example Pumps/.test(await p.locator('h1:visible').innerText()) && /joined to this one/.test(await text()), `${at}: the old address opens the one it was joined to`);
  await go('#/customers/pumps/history', '.cu-past li'); ok(/Joined Example Valves to it/.test(await text()), `${at}: its history says so`);
  await go('#/customers/pumps', '[data-apart]'); await p.click('[data-apart]'); await until(p, /Join another customer/, 'apart'); await p.waitForFunction(() => !document.querySelector('[data-apart]')); await go('#/customers', '#cuRows tr'); ok(/Three customers/.test(await text()), `${at}: and apart again`);
  // A person, and their details gone once removed.
  await go('#/customers/pumps/contacts', '#cuPerson'); await p.fill('#cuPerson [name=name]', 'Pat Private'); await p.fill('#cuPerson [name=phone]', '01 234 5678'); await p.click('#cuPerson [type=submit]'); await until(p, /Pat Private/, 'the person');
  await p.click('[aria-label="Remove Pat Private"]'); await p.locator('dialog button[value=yes]').click(); await p.waitForFunction(() => !/Pat Private/.test(document.querySelector('#page').innerText)); ok(!/Pat Private/.test(await p.evaluate(() => JSON.stringify(localStorage))), `${at}: removed, nothing of them is left`);
  // A name that is another's is refused beside the button.
  await go('#/customers/pumps', '.cu .od-facts'); await p.locator('summary', { hasText: 'Change the details' }).click(); await p.fill('#cuEdit [name=also]', 'Example Valves'); await p.click('#cuEdit [type=submit]'); await until(p, /Example Valves is already a name of Example Valves\./, 'the refusal');
  // A quote starts with their name and terms.
  await p.click('#cuQuote'); await p.waitForSelector('#quForm'); ok(await p.inputValue('#quForm [name=customer]') === 'Example Pumps' && /30 days/.test(await p.inputValue('#quForm [name=notes]')), `${at}: a quote starts with their name and terms`);
  await go('#/customers/new', '#cuNew'); await looks(at, 'adding one'); await p.fill('#cuNew [name=name]', 'New Ones'); await p.click('#cuNew [type=submit]'); await until(p, /Nothing is open for them\./, 'the new one');
  ok(!x.errs.length, `${at}: no errors`, x.errs.join(' | ')); await x.c.close();
}
async function real(b, base, width, role, set = {}) {
  const at = `real ${width} ${role}`, site = await STAGES.trial(), robot = site.hours[0].robot.serial, t = now() - 86400, day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), recs = [], cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer' };
  const job = (id, customer, more = {}) => ({ id, name: `Brackets ${id}`, customer, robot, qty: 500, start: new Date(Date.now() - 864e5).toISOString().slice(0, 16), due: day(5), ...more }), gone = n => ({ finished: { at: t, by: 'Bo' }, sent: { at: t - n * 86400, by: 'Bo' } });
  site.settings.jobs = [job('a', 'Murphy Ltd', { quote: { id: 'q', number: 1, version: 1, each: 123456 } }), job('b', 'murphy ltd'), ...[1, 2, 3, 4].map(n => job(`s${n}`, 'Murphy Ltd', gone(n)))];
  const quote = { id: 'q1', number: 1, version: 1, state: 'sent', versions: [{ version: 1, body: { customer: 'Murphy Ltd', name: 'Brackets', qty: 10, each: 98765, lines: [], valid: day(9) } }] };
  const x = await open(b, width, false, async c => { const row = await signIn(c, site, { team: { role } });
    const rpc = (name, fn) => c.route(`**/rpc/${name}`, r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); const [status, body] = fn(r.request().postDataJSON() || {}); return r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }); });
    await rpc('monitor_list_records', q => set.noRead ? [500, { message: 'no' }] : [200, recs.filter(r => q.p_kinds.includes(r.kind))]);
    await rpc('monitor_save_record', q => { if (set.refuse) return [400, { message: 'Murphy Ltd is already a name of Murphy' }]; const i = recs.findIndex(r => r.kind === q.p_kind && r.id === q.p_id), r = { kind: q.p_kind, id: q.p_id, body: q.p_body, by: 'customer@example.com', at: now(), rev: (q.p_rev || 0) + 1 }; if (i >= 0) recs.splice(i, 1); recs.push(r); return [200, r]; });
    await rpc('monitor_list_quotes', () => ['owner', 'manager'].includes(role) ? set.noQuotes ? [500, { message: 'no' }] : [200, [quote]] : [403, { message: 'only an owner or a manager can open quotes' }]);
    for (const n of ['monitor_list_plan']) await rpc(n, () => [200, { plans: [], promises: [] }]); for (const n of ['monitor_list_steps', 'monitor_list_drawings', 'monitor_customer_history']) await rpc(n, () => [200, []]); return row; });
  const { p, text, go, looks } = x;
  await p.goto(`${base}app/#/customers`); await p.waitForSelector('#page h1:visible', { timeout: 30000 }); await p.waitForTimeout(700);
  if (set.noRead) { ok(/could not be read/.test(await text()) && !/No customers yet/.test(await text()), `${at}: a list that can't be read is not an empty one`, (await text()).slice(0, 200)); return x.c.close(); }
  ok(/No customers yet\./.test(await text()), `${at}: starts empty`); await looks(at, 'empty');
  if (role === 'viewer') { ok(!await p.locator('#page a.btn').count(), `${at}: is offered no change`); return x.c.close(); }
  // UX-CU-1: two spellings are a question, with no answer filled in, and one customer once a person says so.
  await p.click('a[href="#/customers/bring"]'); await p.waitForSelector('#cuBring'); ok(/Are these the same customer\?/.test(await text()) && await p.inputValue('#cuBring select') === '', `${at}: asks whether two spellings are one`);
  await p.click('#cuBring [type=submit]'); await p.waitForTimeout(300); ok(!recs.length, `${at}: and saves nothing until it is answered`);
  await p.selectOption('#cuBring select', 'one'); await p.click('#cuBring [type=submit]');
  if (set.refuse) { await until(p, /Murphy Ltd is already a name of Murphy\./, 'the database\'s refusal'); return x.c.close(); }
  await p.waitForSelector('#cuRows tr'); ok(recs.length === 1 && recs[0].body.names.join() === 'Murphy Ltd,murphy ltd', `${at}: then it is one customer with both names`, JSON.stringify(recs));
  // UX-CU-3: four sent is no percentage.
  ok(/Too few orders to say/.test(await text()) && !/%/.test(await text()), `${at}: four sent give no percentage`);
  // UX-CU-4: whoever may not see costs finds no price anywhere here.
  const boss = role !== 'technician', id = recs[0].id, all = [await text()];
  for (const [tab, sel] of [['', '.cu .od-facts'], ['quotes', '.cu'], ['orders', '#cuSent'], ['contacts', '#cuPerson'], ['history', '.cu']]) { await go(`#/customers/${id}${tab && `/${tab}`}`, sel); all.push(await p.locator('#page').innerHTML()); await looks(at, `${role} ${tab || 'overview'}`); }
  const said = all.join('\n'), price = /€|98[.,]?765|987\.65|123[.,]?456|1,?234\.56/;
  if (set.noQuotes) ok(/Quotes could not be read/.test(said) && /Not known/.test(said), `${at}: quotes that can't be read are not none`);
  else ok(price.test(said) === boss && /owner or a manager/.test(said) === !boss, `${at}: ${boss ? 'sees the price' : 'sees no price, and why'}`);
  ok(!x.errs.length, `${at}: no errors`, x.errs.join(' | ')); await x.c.close();
}
(async () => {
  const b = await chromium.launch(), built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: DIR, HALBERD_KEEPS: '1' }, encoding: 'utf8' }); ok(built.status === 0, 'it builds with records', built.stderr?.slice(-300));
  const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
  const srv = createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!f.startsWith(path.join(ROOT, DIR) + path.sep) || !existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }).end(readFileSync(f)); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/${DIR}/`;
  const runs = [() => demo(b, 1440), () => demo(b, 375), () => demo(b, 768, true), () => real(b, base, 1440, 'owner'), () => real(b, base, 375, 'technician'), () => real(b, base, 768, 'viewer'), () => real(b, base, 1440, 'manager', { noQuotes: true }), () => real(b, base, 768, 'owner', { refuse: true }), () => real(b, base, 768, 'owner', { noRead: true })];
  for (let i = 0; i < runs.length; i += 3) await Promise.all(runs.slice(i, i + 3).map(f => f().catch(e => ok(false, 'went to the end', e.message.split('\n').slice(0, 3).join(' ')))));
  await b.close(); srv.close(); for (const d of [DIR, `${DIR}-brand-kit`]) rmSync(path.join(ROOT, d), { recursive: true, force: true }); console.log(bad ? `customers: ${bad} failed` : 'customers: all fine'); process.exit(bad ? 1 : 0);
})();
