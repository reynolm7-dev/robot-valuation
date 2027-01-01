// Quality holds that stop work (UX-QA-2, UX-MT-3): an order on hold can only have a stop reported, and can't be sent, until it is cleared with a
// reason and what shows it; a batch on hold leaves what is free to use at once, and lists the orders it stops; part of a stock item can be held; and
// a check that ties an order to a held batch stays. In every demo, at 375, 768 and 1440, light and dark. Then a customer's site that keeps records,
// against a pretend database: the hold is sent with its evidence, and holds that can't be read stop the work and say so. A folder as the second argument is for pictures.
const { chromium } = require('playwright'), { spawnSync } = require('child_process'), { createServer } = require('http'), { readFileSync, rmSync, existsSync } = require('fs'), path = require('path');
const { signIn, STAGES } = require('../trial-backend.cjs');
const BASE = process.argv[2], SHOTS = process.argv[3], ROOT = path.resolve(__dirname, '../../..'), DIR = 'dist-check-holds';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
async function open(b, width, dark, at) {
  const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/status of 5/.test(m.text())) errs.push(m.text()); });
  await c.addInitScript(d => { localStorage.setItem('halberd-tour', 'done'); if (d) localStorage.setItem('assay-theme', 'vault'); }, dark);
  return { c, p, errs, text: sel => p.locator(sel).first().innerText(),
    go: async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); },
    looks: async what => { const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, w: document.documentElement.scrollWidth, odd: /undefined|NaN|\[object/.test(document.querySelector('#page').innerText),
      solid: [...document.querySelectorAll('#page button:not(.secondary):not(.quiet):not(.linkbtn):not(.qtip):not([aria-pressed]), #page a.btn:not(.secondary)')].filter(x => x.checkVisibility()).length }));
      ok(s.h === 1 && s.w <= width && !s.odd && s.solid <= 1, `${at}: ${what} has one heading, fits, and has one main button at most`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${at.replace(/\W+/g, '-')}.png`, fullPage: true }); } };
}
async function demo(b, width, name, dark) {
  const at = `${width} ${name}${dark ? ' dark' : ''}`, { c, p, errs, text, go, looks } = await open(b, width, dark, at);
  const clear = async (scope, why, shown) => { const f = p.locator(`${scope} [data-clear]`).first(); await f.locator('[name=why]').fill(why); await f.locator('[name=evidence]').fill(shown); await f.locator('button').click(); };
  try {
    await p.goto(`${BASE}app/?demo=${name}#/orders/plan`); await p.waitForSelector('#plRelease', { timeout: 30000 });
    const job = 'j2', box = `[data-plpick="${job}"]`;
    ok(/On quality hold/i.test(await p.locator('tr', { has: p.locator(box) }).innerText()), `${at}: the plan says an order is on hold, and why`);
    await looks('the plan with an order on hold'); await p.check(box); await p.click('#plRelease'); await p.click('dialog.askdlg button[value="yes"]'); await p.waitForSelector('#plNow');

    // Its steps: a stop can be reported, and nothing else.
    await go('#/orders/work', '.sw-row'); const row = p.locator('.sw-row', { has: p.locator(`a[href="#/quality/order/${job}"]`) }).first();
    ok(/On hold/.test(await row.innerText()) && /Only a stop can be reported/.test(await row.innerText()) && (await row.locator('button').allInnerTexts()).join() === 'Report a stop', `${at}: its step offers a stop and nothing else`, await row.innerText());
    ok(/on hold\./.test(await text('.plead')) && !/, no that/.test(await text('.plead')), `${at}: and the top of the page counts it`, await text('.plead')); await looks('work on hold');
    await row.locator('button').click(); await p.fill('#swForm [name=why]', 'Tool broke'); await p.click('#swForm [type=submit]'); await p.waitForFunction(() => /Tool broke/.test(document.querySelector('#page').innerText));
    ok(!await p.locator(`[data-sw="clear"][data-swat="${job}|1"]`).count(), `${at}: the stop is kept, and can't be cleared while the order is on hold`);

    // Its own page and Quality say what is stopped. Clearing needs a reason and what shows it.
    await go(`#/quality/order/${job}`, '.ql-hold'); ok(/no work but a stop can be reported on/.test(await text('.ql-hold')) && /(can't|neither can|none of them can) be marked sent/.test(await text('.ql-hold')), `${at}: Quality says what the hold stops`, await text('.ql-hold')); await looks('an order on hold');
    await p.fill('.ql-hold [name=why]', 'Deburred'); await p.click('.ql-hold [data-clear] button'); await p.waitForFunction(() => /what shows it/i.test(document.querySelector('.ql-hold .fderr').textContent)); ok(true, `${at}: a hold isn't cleared without what shows it`);
    await clear('.ql-hold', 'Deburred', '20 of 20 <b>checked</b> again'); await p.waitForSelector('.ql-hold', { state: 'detached' });
    ok(/Shown by: 20 of 20 <b>checked<\/b> again/.test(await text('#page')), `${at}: once cleared, what showed it is kept, as typed`); await looks('a cleared hold');
    await go('#/orders/work', '.sw-row'); await p.locator(`[data-sw="clear"][data-swat="${job}|1"]`).click(); await p.waitForSelector(`[data-swat="${job}|1"][data-sw]:not([data-sw="clear"])`); ok(true, `${at}: and its steps go on`);

    // An order on hold can't be sent; cleared, it can.
    await go('#/orders', '.od-tabs'); await p.locator('.od-done').first().waitFor(); const fin = await p.locator('[data-odact="finish"]').first().getAttribute('data-id'); await p.click(`[data-odact="finish"][data-id="${fin}"]`); await p.waitForSelector(`[data-odact="unfinish"][data-id="${fin}"]`);
    if (await p.locator(`[data-odact="send"][data-id="${fin}"]`).count()) {
      await go(`#/quality/order/${fin}`, '#page h1:visible'); await p.waitForSelector('[data-hold]', { state: 'attached' }); await p.click('.ql-more:has([data-hold]) summary'); await p.fill('[data-hold] [name=why]', 'Label wrong'); await p.click('[data-hold] button'); await p.waitForSelector('.ql-hold');
      await go('#/orders', `[data-odact="unfinish"][data-id="${fin}"]`); ok(!await p.locator(`[data-odact="send"][data-id="${fin}"]`).count() && /On quality hold: Label wrong/.test(await text('.od-done')), `${at}: a finished order on hold can't be marked sent`, await text('.od-done')); await looks('orders with one on hold');
      await go(`#/quality/order/${fin}`, '.ql-hold'); await clear('.ql-hold', 'Relabelled', 'Photo of the box'); await p.waitForSelector('.ql-hold', { state: 'detached' });
      await go('#/orders', `[data-odact="send"][data-id="${fin}"]`); await p.click(`[data-odact="send"][data-id="${fin}"]`); await p.waitForSelector('.od-sent'); ok(true, `${at}: cleared, it is sent`);
    } else ok(/On quality hold, batch /.test(await text('.od-done')), `${at}: a finished order whose batch is on hold can't be marked sent`);

    // A batch that came in and nobody has checked: what is free to use falls at once.
    await go('#/quality/trace', '.ql-batch'); await p.fill('#qlQ', '2304'); const batch = p.locator('.ql-batch:visible').first(); await batch.locator('summary').click(); await batch.locator('[name=why]').fill('Supplier recall'); await batch.locator('button:text("Put on hold")').click(); await p.waitForSelector('.ql-batch .ql-hold:has-text("Supplier recall")');
    const held = p.locator('.ql-hold', { hasText: 'Supplier recall' }); ok(/Kept back from every order: /.test(await held.innerText()), `${at}: the batch names the stock it keeps back`, await held.innerText()); await looks('a batch on hold');
    const item = await held.locator('a[href^="#/stock/item/"]').first().getAttribute('href');
    await go('#/stock', '.st table'); ok(/on hold, /.test(await text('.st table')), `${at}: the stock list says how much is on hold`); await looks('stock with a batch on hold');
    await go(item, '#stHold'); const free = await text('#page'); ok(/is on quality hold\.|On hold/.test(free) && /Batch Lot 2304/.test(free), `${at}: the item says so, and its moves name the batch`); await looks('an item with a batch on hold');

    // Part of an item, on the item's own page.
    const f = p.locator('form[data-hold]'); await p.click('.ql-more:has([data-hold]) summary'); await f.locator('[name=qty]').fill('-1'); await f.locator('[name=why]').fill('Rust'); await f.locator('button').click(); await p.waitForFunction(() => /above 0/.test(document.querySelector('form[data-hold] .fderr').textContent)); ok(true, `${at}: an amount below 0 is refused`);
    await f.locator('[name=qty]').fill('1'); await f.locator('button').click(); await p.waitForSelector('.ql-hold:has-text("Rust")'); ok(/1 \S+ of /.test(await p.locator('.ql-hold', { hasText: 'Rust' }).innerText()), `${at}: part of an item can be put on hold`);
    await clear('.ql-hold:has-text("Rust")', 'Wiped clean', 'Looked at each one'); await p.waitForSelector('.ql-hold:has-text("Rust")', { state: 'detached' });
    await go('#/tasks', '#page h1'); await p.waitForFunction(() => /Supplier recall/.test(document.querySelector('#page').innerText), null, { timeout: 15000 }); ok(true, `${at}: the hold on the batch is in the inbox`);

    // A check that ties an order to a held batch stays while the hold is open.
    await go('#/quality/order/j2', 'summary:text("Add a check by hand")'); await p.click('summary:text("Add a check by hand")'); await p.fill('#qlAdd [name=good]', '5'); await p.fill('#qlAdd [name=batch]', 'lot 2304'); await p.click('#qlAdd button'); await p.waitForSelector('.ql-hold:has-text("Supplier recall")');
    await p.locator('tr', { hasText: 'lot 2304' }).locator('[data-drop]').click(); const yes = p.locator('dialog[open] button[value="yes"]'); if (await yes.isVisible().catch(() => false)) await yes.click();
    await p.waitForSelector('#msg.bad'); ok(/hold/.test(await text('#msg')) && await p.locator('td:text("lot 2304")').count() === 1, `${at}: a check that names a held batch can't be removed`, await text('#msg'));
  } catch (e) { ok(false, `${at}: went to the end`, `${e.message.split('\n').slice(0, 4).join(' ')} | ${p.url().split('#')[1]} | ${(await p.locator('#page').innerText().catch(() => '')).slice(0, 400).replace(/\s+/g, ' ')}`); }
  ok(!errs.length, `${at}: nothing went wrong in the page`, errs.join(' | ')); await c.close();
}
// A customer's site built to keep records. The database's own rules are tried in supabase/tests; here, what the pages send and what they do without an answer.
async function customer(b, base, width) {
  const at = `${width} customer`, { c, p, errs, text, go, looks } = await open(b, width, false, at), site = await STAGES.settled(), robot = site.hours[0].robot.serial, now = Math.floor(Date.now() / 1000), sent = []; let down = false;
  site.settings.jobs = [{ id: 'a', name: 'Brackets', customer: 'Acme', robot, qty: 500, start: new Date(Date.now() - 864e5).toISOString().slice(0, 16), due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) }];
  const recs = [{ kind: 'hold', id: 'h1', by: 'lead@example.com', at: now, rev: 1, body: { about: 'order:a', why: 'Burrs found', open: true, heldBy: 'lead@example.com', heldAt: now } }];
  const plan = { plans: [{ id: 'p1', version: 1, by: 'lead@example.com', at: now, orders: [{ job: 'a', name: 'Brackets', qty: 500, place: 'Cell 3', from: now, to: now + 86400, material: [], steps: [{ station: robot, place: 'Cell 3', note: 'Deburr', minutes: 300 }] }] }], reservations: [] };
  await signIn(c, site); const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer' };
  const rpc = (name, fn) => c.route(`**/rpc/${name}`, r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); const [status, body] = fn(r.request().postDataJSON() || {}); return r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }); });
  await rpc('monitor_read_records', q => down && q.p_kinds.includes('hold') ? [500, { message: 'down' }] : [200, recs.filter(r => q.p_kinds.includes(r.kind))]);
  await rpc('monitor_save_record', q => { sent.push(q); const r = { kind: q.p_kind, id: q.p_id, body: q.p_body, by: 'customer@example.com', at: now, rev: q.p_rev + 1 }, i = recs.findIndex(x => x.id === r.id); if (i < 0) recs.push(r); else recs[i] = r; return [200, r]; });
  await rpc('monitor_list_plan', () => [200, plan]); await rpc('monitor_list_steps', () => [200, []]); await rpc('monitor_list_quotes', () => [200, []]); await rpc('monitor_list_drawings', () => [200, []]);
  try {
    await p.goto(`${base}app/#/orders/work`); await p.waitForSelector('.sw-row', { timeout: 30000 });
    ok((await p.locator('.sw-row button').allInnerTexts()).join() === 'Report a stop' && /Burrs found/.test(await text('.sw-row')), `${at}: a held order's step offers a stop only`, await text('.sw-row')); await looks('a customer site on hold');
    down = true; await go('#/orders', '.od-tabs'); await go('#/orders/work', '.sw-row'); ok((await p.locator('.sw-row button').allInnerTexts()).join() === 'Report a stop' && /Hold not known/.test(await text('.sw-row')) && !/On hold/.test(await text('.sw-row')) && !/on hold/.test(await text('.plead')), `${at}: when holds can't be read it says so, and offers a stop only`, await text('.sw-row')); await looks('holds not read');
    down = false; await go('#/quality/order/a', '.ql-hold'); await p.fill('.ql-hold [name=why]', 'Deburred'); await p.fill('.ql-hold [name=evidence]', 'All 40 looked at'); await p.click('.ql-hold [data-clear] button'); await p.waitForSelector('.ql-hold', { state: 'detached' });
    const s = sent.at(-1); ok(s?.p_kind === 'hold' && s.p_rev === 1 && s.p_body.open === false && s.p_body.evidence === 'All 40 looked at' && s.p_body.clearedWhy === 'Deburred', `${at}: clearing sends why and what shows it, on the hold as it was read`, JSON.stringify(s));
    await go('#/orders/work', '.sw-row'); ok(/Start/.test((await p.locator('.sw-row button').allInnerTexts()).join()), `${at}: then the step can start`);
  } catch (e) { ok(false, `${at}: went to the end`, `${e.message.split('\n').slice(0, 4).join(' ')} | ${p.url().split('#')[1]} | ${(await p.locator('#page').innerText().catch(() => '')).slice(0, 400).replace(/\s+/g, ' ')}`); }
  ok(!errs.length, `${at}: nothing went wrong in the page`, errs.join(' | ')); await c.close();
}
(async () => {
  const b = await chromium.launch(), only = process.env.HOLDS_ONLY;
  if (only !== 'customer') { const list = [[1440, '1'], [375, '1', true], [768, 'packing'], [1440, 'welding', true], [375, 'mixed'], [768, 'welding']]; for (let i = 0; i < list.length; i += 3) await Promise.all(list.slice(i, i + 3).map(x => demo(b, ...x))); }
  if (only !== 'demo') {
    const built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: DIR, HALBERD_KEEPS: '1' }, encoding: 'utf8' }); ok(built.status === 0, 'it builds with records kept', built.stderr);
    const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
    const s = createServer((q, r) => { let f = path.join(ROOT, DIR, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!f.startsWith(path.join(ROOT, DIR)) || !existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }).end(readFileSync(f)); });
    await new Promise(r => s.listen(0, r)); const base = `http://localhost:${s.address().port}/`; await Promise.all([customer(b, base, 1440), customer(b, base, 375)]); s.close(); rmSync(path.join(ROOT, DIR), { recursive: true, force: true });
  }
  await b.close(); console.log(bad ? `holds: ${bad} failed` : 'holds: all fine'); process.exit(bad ? 1 : 0);
})();
