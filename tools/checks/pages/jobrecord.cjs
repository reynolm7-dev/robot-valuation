// One job on one page (#/job/<id>): UX-JB-1 to 5, in the demos and on a pretend real site that keeps records, and how each tab looks and fits.
//   node tools/checks/pages/jobrecord.cjs <site url> [picture folder]
const { chromium } = require('playwright'), { spawnSync } = require('node:child_process'), { createServer } = require('node:http'), { readFileSync, existsSync, rmSync } = require('node:fs'), path = require('node:path');
const { signIn, STAGES } = require('../trial-backend.cjs');
const BASE = process.argv[2], SHOTS = process.argv[3], ROOT = path.resolve(__dirname, '../../..'), DIR = 'dist-check-jobrecord';
const TABS = ['', 'commercial', 'engineering', 'planning', 'materials', 'execution', 'quality', 'costs', 'history'];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
async function open(b, width, dark, ready) {
  const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = []; if (ready) await ready(c);
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/status of [45]/.test(m.text())) errs.push(m.text()); });
  await c.addInitScript(d => { localStorage.setItem('halberd-tour', 'done'); if (d) localStorage.setItem('assay-theme', 'vault'); }, !!dark);
  const text = () => p.locator('#page').innerText(), go = async (id, tab = '') => { const h = `#/job/${id}${tab && `/${tab}`}`; await p.evaluate(h => { location.hash = h; }, h); await p.waitForFunction(h => document.querySelector(`.jb-tabs a[href="${h}"][aria-current]`), h, { timeout: 15000 }); await p.waitForTimeout(300); return text(); };
  const looks = async (at, what) => { const s = await p.evaluate(() => ({ h: [...document.querySelectorAll('#page h1')].filter(x => x.checkVisibility()).length, w: document.documentElement.scrollWidth, odd: document.querySelector('#page').innerText.match(/.{0,30}(undefined|NaN|\[object|null).{0,20}/)?.[0] || '', solid: [...document.querySelectorAll('#page button, #page a.btn')].filter(x => x.checkVisibility() && !x.matches('.secondary, .linkbtn, .danger, [aria-pressed]')).map(x => x.innerText) }));
    ok(s.h === 1 && s.w <= width && !s.odd && s.solid.length <= 1, `${at}: ${what} has one heading, fits, and at most one solid button`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}${dark ? '-dark' : ''}.png`, fullPage: true }); };
  return { c, p, errs, text, go, looks };
}
async function demo(b, factory, width, dark) {
  const at = `${factory} ${width}`, x = await open(b, width, dark), { p, go, looks } = x;
  await p.goto(`${BASE}app/?demo=${factory}#/job/j1`); await p.waitForSelector('.jb-stages', { timeout: 30000 }); await p.waitForTimeout(400);
  for (const t of TABS) { await go('j1', t); await looks(at, `finished ${t || 'overview'}`); }
  // UX-JB-1: from a finished job, each is one press away and the press lands on it.
  const made = await go('j1'); ok(/Made/.test(await p.locator('[data-stage]').innerText()) && /waits for someone to mark it finished/.test(made), `${at}: counted in full, it reads Made`);
  for (const [dt, to, sees] of [['Drawing', /^#\/orders\/drawings\/./, /revision|Revision/], ['Material batch', /^#\/quality\/trace/, /Lot 2284/], ['Checks', /^#\/quality\/order\/j1/, /checked/]]) {
    const a = p.locator(`dt:text-is("${dt}") + dd a`).first(), href = await a.getAttribute('href').catch(() => ''); ok(to.test(href), `${at}: ${dt.toLowerCase()} is a link on the overview`, href);
    await a.click(); await p.waitForFunction(h => location.hash === h && !document.querySelector('.jb-stages') && document.querySelector('#page h1'), href, { timeout: 15000 }); await p.waitForTimeout(500); ok(sees.test(await x.text()), `${at}: and it opens there`); await go('j1'); }
  // UX-JB-3: dated ahead of its work or behind it, a job nobody counted is not made.
  const last = await go('j4'); ok(!/^(Made|Closed)$/.test(await p.locator('[data-stage]').innerText()) && /0 of/.test(last), `${at}: a job with nothing counted is not Made`);
  const held = await go('j2'); ok(/On hold/.test(await p.locator('[data-stage]').innerText()) && /On quality hold/.test(held) && (await p.locator('.jb-stages [aria-current]').innerText()) === 'In production', `${at}: on hold, and what it was`); await looks(at, 'on hold');
  ok(/There is no final|not made yet|no price/i.test(await go('j1', 'costs')) && /Labour[\s\S]*(In overhead|Not recorded)/.test(await x.text()), `${at}: labour has no amount of its own, so there is no final margin`);
  // UX-JB-5: every way in ends at the one address.
  for (const from of ['#/orders/j2', '#/job/j2']) { await p.evaluate(h => { location.hash = h; }, from); await p.waitForFunction(() => location.hash === '#/job/j2' && document.querySelector('.jb-stages')); } ok(true, `${at}: its old address opens the one address`);
  for (const [page, sel] of [['orders', '.od-table'], ['jobs', '#jobRows']]) { await p.evaluate(h => { location.hash = `#/${h}`; }, page); await p.waitForSelector(sel); const a = p.locator(`${sel} a[href$="/j2"]`).first(); await a.click(); await p.waitForFunction(() => location.hash === '#/job/j2' && document.querySelector('.jb-stages'), null, { timeout: 15000 }); ok(true, `${at}: from ${page} too`); }
  // Phone: the tabs are a list under the overview, and each has a way back.
  if (width <= 720) { ok(await p.locator('.jb-list a:visible').count() === 8 && !await p.locator('.jb-tabs').isVisible(), `${at}: the tabs are a list under the overview`); await p.click('.jb-list a[href="#/job/j2/quality"]'); await p.waitForSelector('.jb-back a:visible'); await p.click('.jb-back a'); await p.waitForSelector('.jb-stages'); }
  // The press that is due is the one solid button, and it moves the stage on.
  await go('j1'); await p.click('.phead [data-odact=finish]'); await p.waitForSelector('.phead [data-odact=send]'); await p.click('.phead [data-odact=send]'); await p.waitForFunction(() => document.querySelector('[data-stage]')?.innerText.trim() === 'Closed'); ok(true, `${at}: marked finished, then sent, it is Closed`);
  await p.click('[data-odact=unsend]'); await p.waitForFunction(() => document.querySelector('[data-stage]')?.innerText.trim() === 'Made'); ok(true, `${at}: and that can be undone`);
  ok(!x.errs.length, `${at}: no errors`, x.errs.join(' | ')); await x.c.close();
}
async function real(b, base, width, role, set = {}) {
  const at = `real ${width} ${role}${set.noRead ? ' unread' : set.noQuotes ? ' no quotes' : ''}`, site = await STAGES.trial(), robot = site.hours[0].robot.serial, now = Math.floor(Date.now() / 1000), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer' };
  const iso = n => new Date(Date.now() + n * 864e5).toISOString(), L = (kind, cents) => ({ kind, what: '', cents, currency: 'EUR', basis: 'estimated', source: 'Typed', date: iso(-20).slice(0, 10), drawing: 'BR-1, revision B' });
  site.settings.jobs = [{ id: 'q1', name: 'Brackets', customer: 'Murphy Ltd', qty: 20, robot, start: iso(-3).slice(0, 16), due: iso(2).slice(0, 10), finished: { at: now - 3600, by: 'Bo' }, quote: { id: 'x', number: 1, version: 1, drawing: 'BR-1, revision B' } }, { id: 'old', name: 'Brackets', customer: 'Murphy Ltd', qty: 9000000, robot, start: iso(3).slice(0, 16), due: iso(-9).slice(0, 10) }];
  const body = { customer: 'Murphy Ltd', name: 'Brackets', part: 'part-b', qty: 20, drawing: 'BR-1, revision B', each: 98765, valid: iso(9).slice(0, 10), lines: [L('material', 400000), L('machine', 300000), L('labour', 250000)] };
  const recs = [{ kind: 'part', id: 'part-b', body: { name: 'Brackets', route: [{ station: robot, minutes: 1 }], material: [{ item: 'bar', qty: 2 }], price: 5 }, at: now, rev: 1 }, { kind: 'item', id: 'bar', body: { name: 'Bar', unit: 'm', cost: 3 }, at: now, rev: 1 },
    { kind: 'inspection', id: 'i1', body: { order: 'q1', good: 9, scrap: 1, batch: 'Lot 5' }, by: 'Bo', at: now, rev: 1 }, { kind: 'customer', id: 'm', body: { name: 'Murphy Ltd', names: ['Murphy Ltd'], terms: '30 days' }, at: now, rev: 1 }];
  const x = await open(b, width, false, async c => { const row = await signIn(c, site, { team: { role } });
    const rpc = (name, fn) => c.route(`**/rpc/${name}`, r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); const [status, out] = fn(r.request().postDataJSON() || {}); return r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(out) }); });
    await rpc('monitor_read_records', q => set.noRead ? [500, { message: 'no' }] : [200, recs.filter(r => q.p_kinds.includes(r.kind))]);
    await rpc('monitor_list_quotes', () => ['owner', 'manager'].includes(role) && !set.noRead && !set.noQuotes ? [200, [{ id: 'x', number: 1, version: 2, state: 'accepted', job: 'q1', versions: [{ version: 2, body: { ...body, each: 1 } }, { version: 1, body }] }]] : [403, { message: 'no' }]);
    await rpc('monitor_list_plan', () => set.noRead ? [500, {}] : [200, { plans: [], reservations: [] }]); await rpc('monitor_list_steps', () => [200, []]);
    await rpc('monitor_list_drawings', () => set.noRead ? [500, {}] : [200, [{ id: 'd1', number: 'BR-1', version: 2, revisions: [{ n: 2, rev: 'B', name: 'Bracket', part: 'part-b', state: 'approved' }], events: [] }]]); return row; });
  const { p, go, looks } = x; await p.goto(`${base}app/#/job/q1`); await p.waitForSelector('.jb-stages', { timeout: 30000 }); await p.waitForTimeout(400);
  const all = {}; for (const t of TABS) { await go('q1', t); all[t] = await p.locator('#page').innerHTML(); all[`${t}!`] = await x.text(); await looks(at, `${role}${set.noRead ? ' unread' : set.noQuotes ? ' no quotes' : ''} ${t || 'overview'}`); }
  // The agreed price everywhere Profit uses it. The part has a price of its own, €5, which must never stand in for it.
  for (const h of set.noRead ? [] : ['#/profit', '#/profit/order/q1', '#/profit/parts', '#/business']) {
    await p.evaluate(h => { location.hash = h; }, h); await p.waitForFunction(h => location.hash === h && /Profit|Business overview/.test(document.querySelector('#page h1')?.textContent || '') && !document.querySelector('#page [aria-busy=true]'), h); await p.waitForTimeout(500);
    const t = all[`${h}!`] = (await x.text()).replace(/\s+/g, ' '); await looks(at, `${role}${set.noQuotes ? ' no quotes' : ''} ${h.slice(2).replace(/\//g, ' ')}`);
    const cut = await p.evaluate(() => [...document.querySelectorAll('#page .tablewrap')].filter(w => w.scrollWidth > w.clientWidth + 1).map(w => `${w.scrollWidth} in ${w.clientWidth}`)); ok(!cut.length, `${at}: ${h} shows every column`, cut.join());
    if (set.noQuotes) ok(/could not be read/i.test(t) && !/No price|no price/.test(t) && !/€5\.00/.test(t), `${at}: ${h} says the price could not be read`, t.slice(0, 700));
    else if (['owner', 'manager'].includes(role)) ok(/987\.65|€\d{1,3},\d{3}/.test(t) && !/No price|sees this|could not be read/i.test(t), `${at}: ${h} has the price on the quote`, t.slice(0, 700));
    else ok(/An owner or a manager of this site sees prices and costs/.test(t) && !/No price|no price/.test(t) && !/€5\.00/.test(t), `${at}: ${h} says who sees the price`, t.slice(0, 700));
  }
  if (set.noQuotes) { ok(/could not be read/.test(all['costs!']) && /could not be read/i.test(all['commercial!']) && !/No quote|It has no price/.test(all['costs!']), `${at}: the job says so too`, all['costs!'].slice(0, 600)); await x.c.close(); return; }
  const said = Object.values(all).join('\n'), price = /987[.,]65|98765|19,753|4,000\.00/, boss = role !== 'technician' && role !== 'viewer';
  if (set.noRead) { ok(/could not be read/i.test(all['quality!']) && /could not be read/i.test(all['materials!']) && /could not be read/i.test(all['!']) && /could not be read/i.test(all['costs!']), `${at}: what can't be read says so, and is not called none`); return x.c.close(); }
  ok(price.test(said) === boss, `${at}: ${boss ? 'sees prices and costs' : 'sees no price on any tab'}`);
  ok(/#\/orders\/drawings\/d1/.test(all['']) && /Lot 5/.test(all['!']), `${at}: the quoted revision and the batch are on the overview`);
  if (boss) { ok(/no final margin[^.]*labour/i.test(all['costs!']) && /€4,000\.00/.test(all['costs!']) && !/is left of its price/.test(all['costs!']), `${at}: labour not recorded, so no final figure`, all['costs!'].slice(0, 500)); ok(/987\.65/.test(all['commercial!']) && !/€0\.01/.test(all['commercial!']), `${at}: the price is the accepted version's`); }
  const late = await go('old'); ok(!/^(Made|Closed)$/.test(await p.locator('[data-stage]').innerText()), `${at}: past its date with nothing counted, it is not Made`, late.slice(0, 200));
  if (role === 'viewer') ok(!await p.locator('.phead button:visible').count(), `${at}: is offered no change`);
  ok(!x.errs.length, `${at}: no errors`, x.errs.join(' | ')); await x.c.close();
}
(async () => {
  const b = await chromium.launch(), built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: DIR, HALBERD_KEEPS: '1' }, encoding: 'utf8' }); ok(built.status === 0, 'it builds with records', built.stderr?.slice(-300));
  const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
  const srv = createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!f.startsWith(path.join(ROOT, DIR) + path.sep) || !existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }).end(readFileSync(f)); });
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/${DIR}/`;
  const runs = [() => demo(b, '1', 1440), () => demo(b, 'packing', 375), () => demo(b, 'mixed', 768, true), () => real(b, base, 1440, 'owner'), () => real(b, base, 375, 'technician'), () => real(b, base, 768, 'viewer'), () => real(b, base, 768, 'owner', { noRead: true }), () => real(b, base, 1440, 'manager'), () => real(b, base, 390, 'owner', { noQuotes: true })];
  for (let i = 0; i < runs.length; i += 3) await Promise.all(runs.slice(i, i + 3).map(f => f().catch(e => ok(false, 'went to the end', e.stack.split('\n').filter(l => /Error|jobrecord/.test(l)).slice(0, 3).join(' ')))));
  await b.close(); srv.close(); for (const d of [DIR, `${DIR}-brand-kit`]) rmSync(path.join(ROOT, d), { recursive: true, force: true }); console.log(bad ? `job record: ${bad} failed` : 'job record: all fine'); process.exit(bad ? 1 : 0);
})();
