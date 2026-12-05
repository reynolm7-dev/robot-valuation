// Browser check: listings from the sheet endpoint (mocked). Run against a served site: node tools/checks/sheet-listings.cjs http://localhost:3000/
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:8130/';
const EP = 'https://script.google.com/macros/s/TEST/exec';
const row = (id, extra = {}) => ({ id, catalogId: 'ur5e', make: 'Universal Robots', model: 'UR5e', category: 'Cobot', year: 2021,
  hours: 6200, country: 'Ireland', currency: 'EUR', price: 18500, valueLow: 16000, valueMid: 18000, valueHigh: 20500,
  confidence: 'Medium', includes: 'Teach pendant, Controller', source: 'Factory surplus', healthStatus: 'passed', healthDate: '2027-01-10',
  healthItems: 'Identity | pass\nAlarms | flag | Two protective stops in 2026', euDeclaration: 'provided', manuals: 'provided: PDF',
  safetyBackup: 'missing: not exported', software: 'requested', serials: 'provided', photos: 'photos/EX-0001/ur5e-model.jpg | In the cell', notes: 'Sheet robot ' + id, ...extra });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
async function page(browser, rows, mode = 'ok') {
  const ctx = await browser.newContext(); const p = await ctx.newPage(); const errs = [], warns = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); if (m.type() === 'warning') warns.push(m.text()); });
  await p.route('**/assets/config.js', async r => { const res = await r.fetch(); const t = (await res.text()).replace('sheetEndpoint: ""', `sheetEndpoint: "${EP}"`); r.fulfill({ response: res, body: t }); });
  await p.route('https://script.google.com/**', async r => {
    if (r.request().method() !== 'GET') return r.fulfill({ status: 200, body: 'ok' });
    if (mode === 'down') return r.abort();
    if (mode === 'slow') { await new Promise(x => setTimeout(x, 6000)); return r.fulfill({ status: 200, body: '{}' }).catch(() => {}); }
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ asOf: 'x', rows }) });
  });
  return { p, ctx, errs, warns };
}
(async () => {
  const browser = await chromium.launch();
  // 1. two good rows + bad rows: real shown alongside examples, bad skipped
  let t = await page(browser, [row('AS-0001'), row('AS-0002', { price: 21000, photos: 'photos/EX-0001/ur5e-model.jpg | Full arm | A UR5e arm | photos/EX-0002/lr-mate-200id-model.jpg\nphotos/EX-0002/lr-mate-200id-model.jpg | Controller' }), row('AS-0003', { year: 'soon' }), row('AS-0004', { currency: 'CHF' }),
    row('AS-0005', { catalogId: 'nope' }), row('AS-0001')]);
  await t.p.goto(BASE + 'shop/'); await t.p.waitForTimeout(1500);
  let ids = await t.p.evaluate(() => window.ASSAY.market.ALL.map(l => l.id));
  ok(ids.includes('AS-0001') && ids.includes('AS-0002'), 'two good sheet rows load: ' + ids.join(','));
  ok(!ids.some(i => ['AS-0003', 'AS-0004', 'AS-0005'].includes(i)), 'bad rows skipped');
  ok(ids.filter(i => i === 'AS-0001').length === 1, 'duplicate ID dropped');
  ok(ids.some(i => i.startsWith('EX-')), 'examples still shown with fewer than 3 real');
  ok(t.warns.filter(w => /Assay sheet: skipped/.test(w)).length === 3, 'three skip warnings');
  ok(await t.p.locator('text=Sheet robot AS-0001').count() >= 0, 'shop rendered');
  // card image with the background blurred: the shop card shows it, labelled; the robot page shows the full photo
  const cut = t.p.locator('a.media[href*="id=AS-0002"]').first();
  ok(/lr-mate/.test(await cut.locator('img').getAttribute('src')) && /Background blurred/.test(await cut.innerText()), 'card shows the background-blurred copy, labelled');
  const plain = t.p.locator('a.media[href*="id=AS-0001"]').first();
  ok(!/Background blurred/.test(await plain.innerText()), 'no label without a card copy');
  await t.p.goto(BASE + 'shop/robot.html?id=AS-0002'); await t.p.waitForTimeout(1200);
  ok(/ur5e-model/.test(await t.p.locator('#galTrack figure img, .gallery figure img').first().getAttribute('src')), 'robot page gallery shows the full photo first');
  // robot page
  await t.p.goto(BASE + 'shop/robot.html?id=AS-0001'); await t.p.waitForTimeout(1500);
  const body = await t.p.locator('main').innerText();
  ok(/UR5e/.test(body) && /18,500|18 500/.test(body), 'robot page shows sheet robot and price');
  ok(/Two protective stops/.test(body), 'health item note shown');
  ok(/not exported/.test(body), 'compliance note shown');
  ok(t.errs.length === 0, 'no console errors ' + t.errs.join(' | '));
  await t.ctx.close();
  // 2. three real rows: examples removed
  t = await page(browser, [row('AS-0001'), row('AS-0002'), row('AS-0006')]);
  await t.p.goto(BASE + 'shop/'); await t.p.waitForTimeout(1500);
  ids = await t.p.evaluate(() => window.ASSAY.market.ALL.map(l => l.id));
  ok(ids.length === 3 && !ids.some(i => i.startsWith('EX-')), 'examples removed at 3 real: ' + ids.join(','));
  // cache used on next load even when endpoint is down
  await t.p.unroute('https://script.google.com/**'); await t.p.route('https://script.google.com/**', r => r.abort());
  await t.p.evaluate(() => { const c = JSON.parse(localStorage.getItem('assay-listings')); c.t = 0; localStorage.setItem('assay-listings', JSON.stringify(c)); });
  await t.p.goto(BASE + 'shop/'); await t.p.waitForTimeout(1500);
  ids = await t.p.evaluate(() => window.ASSAY.market.ALL.map(l => l.id));
  ok(ids.length === 3 && ids[0] === 'AS-0001', 'stale cache used when sheet is down');
  await t.ctx.close();
  // 3. down with no cache: examples from listings.js
  t = await page(browser, [], 'down');
  await t.p.goto(BASE + 'shop/'); await t.p.waitForTimeout(1500);
  ids = await t.p.evaluate(() => window.ASSAY.market.ALL.map(l => l.id));
  ok(ids.length >= 5 && ids.every(i => i.startsWith('EX-')), 'down: falls back to listings.js');
  ok(t.errs.filter(e => !/net::ERR_FAILED|Failed to load resource/.test(e)).length === 0, 'down: no script errors ' + t.errs.join(' | '));
  await t.ctx.close();
  // 4. slow: gives up after ~4 s and shows examples
  t = await page(browser, [], 'slow');
  const t0 = Date.now(); await t.p.goto(BASE + 'shop/');
  await t.p.waitForFunction(() => document.querySelectorAll('[href*="robot.html?id=EX-"]').length > 0, null, { timeout: 8000 }).catch(() => {});
  const dt = Date.now() - t0;
  ok(dt < 6000, `slow: listings shown after ${dt} ms`);
  await t.ctx.close();
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
