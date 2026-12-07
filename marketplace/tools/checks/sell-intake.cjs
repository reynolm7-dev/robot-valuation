// Browser check: the "Sell a robot" form (STA-42). Run against a served site: node tools/checks/sell-intake.cjs http://localhost:3000/ [shots-dir]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:3000/', SHOTS = process.argv[3];
const EP = 'https://script.google.com/macros/s/TEST/exec';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
async function open(browser, mode, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1280, height: 900 } }); const p = await ctx.newPage();
  const errs = [], posts = [];
  // Playwright doesn't always intercept sendBeacon, so use the page's fetch fallback for the log row
  await p.addInitScript(() => { navigator.sendBeacon = () => false; });
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.route('**/assets/config.js', async r => { const res = await r.fetch(); let t = await res.text();
    if (mode !== 'off') t = t.replace('sheetEndpoint: ""', `sheetEndpoint: "${EP}"`); r.fulfill({ response: res, body: t }); });
  await p.route('https://script.google.com/**', r => { if (mode === 'down') return r.abort(); posts.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 200, body: 'ok' }); });
  await p.goto(BASE + 'resources/sell.html'); await p.waitForSelector('#sellForm');
  return { p, ctx, errs, posts };
}
async function fill(p) {
  for (const [n, v] of Object.entries({ make: 'FANUC', model: 'M-20iA', year: '2019', hours: '21000', location: 'Navan, Meath', qty: '2', price: '24000',
    name: 'Pat Murphy', company: 'Acme Plastics', email: 'pat@example.ie', notes: 'Call me on 087 123 4567' })) await p.fill(`#sellForm [name=${n}]`, v);
  await p.selectOption('#sellForm [name=reason]', 'End of lease'); await p.uncheck('#sellForm [name=pendant]');
}
(async () => {
  const browser = await chromium.launch();
  // 1. sheet on
  let t = await open(browser, 'on');
  await t.p.click('#sellForm button[type=submit]');
  ok(/make/i.test(await t.p.textContent('#sellMsg')), 'empty form: asks for the make');
  await fill(t.p); await t.p.fill('#sellForm [name=email]', 'not-an-email'); await t.p.click('#sellForm button[type=submit]');
  ok(/valid email/.test(await t.p.textContent('#sellMsg')), 'bad email caught');
  await t.p.fill('#sellForm [name=email]', 'pat@example.ie');
  if (SHOTS) await t.p.locator('#form').screenshot({ path: SHOTS + '/sell-form.png' });
  await t.p.click('#sellForm button[type=submit]'); await t.p.waitForSelector('#sellDone');
  await t.p.waitForFunction(() => true); for (let i = 0; i < 20 && !t.posts.some(x => x.kind === 'sell'); i++) await t.p.waitForTimeout(100);
  const intake = t.posts.find(x => x.kind === 'intake'), log = t.posts.find(x => x.kind === 'sell');
  ok(intake && intake.email === 'pat@example.ie' && intake.name === 'Pat Murphy' && intake.reason === 'End of lease' && intake.includes === 'Controller' && /^SL-\d{8}-/.test(intake.ref), 'intake row sent with details');
  if (!log || log.ref !== intake.ref || JSON.stringify(log).includes('Pat')) console.log('posts seen:', JSON.stringify(t.posts));
  ok(log && !JSON.stringify(log).includes('pat@') && !JSON.stringify(log).includes('Pat') && log.ref === intake.ref, 'demand log row anonymous, same ref');
  const done = await t.p.textContent('#sellDone');
  ok(done.includes(intake.ref) && /three photos/.test(done) && /Health Check/.test(done), 'confirmation shows ref and next steps');
  const href = await t.p.getAttribute('#sellDone a.btn', 'href');
  ok(/^mailto:/.test(href) && decodeURIComponent(href).includes(intake.ref), 'photo email link quotes the ref');
  if (SHOTS) await t.p.locator('#form').screenshot({ path: SHOTS + '/sell-done.png' });
  ok(t.errs.length === 0, 'no errors ' + t.errs.join(' | '));
  await t.ctx.close();
  // 2. honeypot
  t = await open(browser, 'on'); await fill(t.p);
  await t.p.evaluate(() => { document.querySelector('[name=website]').value = 'spam'; });
  await t.p.click('#sellForm button[type=submit]'); await t.p.waitForTimeout(500);
  ok(t.posts.length === 0 && !(await t.p.$('#sellDone')), 'honeypot: nothing sent');
  await t.ctx.close();
  // 3. sheet down and 4. no sheet: fall back to email
  for (const mode of ['down', 'off']) {
    t = await open(browser, mode); await fill(t.p);
    await t.p.click('#sellForm button[type=submit]'); await t.p.waitForSelector('#sellDone');
    const a = await t.p.getAttribute('#sellDone a.btn', 'href');
    ok(/Open email again/.test(await t.p.textContent('#sellDone')) && decodeURIComponent(a).includes('Pat Murphy') && decodeURIComponent(a).includes('End of lease'), `${mode}: email fallback with full details`);
    ok(t.errs.length === 0, `${mode}: no errors ` + t.errs.join(' | '));
    await t.ctx.close();
  }
  // 5. phone width: no horizontal scroll
  t = await open(browser, 'on', { width: 375, height: 800 });
  ok(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: no horizontal scroll');
  if (SHOTS) await t.p.locator('#form').screenshot({ path: SHOTS + '/sell-phone.png' });
  await t.ctx.close();
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
