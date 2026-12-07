// Browser check: accounts, saving, checkout, leads and phone layout, with a mocked Supabase. Run against a served site: node tools/checks/accounts.cjs http://localhost:8130/
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.argv[2] || 'http://localhost:8130/';
const MOCK = fs.readFileSync(__dirname + '/mock-supabase.js', 'utf8');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/assets/vendor/supabase-2.45.4/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: MOCK }));
  await ctx.route('**/assets/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.ASSAY_CONFIG={supabaseUrl:"https://test.supabase.co",supabaseAnonKey:"anon"};' }));
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/404|File not found/.test(m.text()) && errs.push(m.text()));
  const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('mockdb') || '{}'));

  // 1. Landing + dock
  await p.goto(BASE, { waitUntil: 'networkidle' });
  ok(await p.locator('#featured .card').count() === 5, 'landing shows 5 featured robots');
  ok(await p.locator('#heroCredit').innerText().then(t => t.includes('CC BY 2.0')), 'hero photo credited');
  ok(await p.locator('#dock').evaluate(d => d.classList.contains('away')), 'dock waits while the hero is on screen');
  await p.locator('#robots').scrollIntoViewIfNeeded(); await p.waitForFunction(() => !document.getElementById('dock').classList.contains('away'));
  await p.fill('#dockTask', 'Load 4 kg parts into a CNC lathe next to operators'); await p.click('#dock button[type=submit]');
  await p.waitForURL(/shop\/\?task=/); await p.waitForSelector('.match');
  ok(await p.locator('.match').count() === 3, 'dock prompt runs the finder in the shop (3 matches)');
  ok(await p.locator('.match h3').first().textContent().then(t => /UR10e|CRX-10/.test(t)), 'CNC 4 kg next to people → cobot best match');

  // 2. Save while signed out → login with next
  await p.goto(BASE + 'shop/robot.html?id=EX-0001', { waitUntil: 'networkidle' });
  await p.click('#saveBtn'); await p.waitForURL(/login\/\?next=/);
  ok(true, 'Save when signed out goes to sign-in');
  // 3. Sign up
  await p.click('#tabUp');
  await p.fill('#upForm [name=full_name]', 'Ann Buyer'); await p.fill('#upForm [name=company]', 'A Robotics Ltd');
  await p.fill('#upForm [name=country]', 'Ireland'); await p.fill('#upForm [name=email]', 'ann@example.com');
  await p.fill('#upForm [name=password]', 'short'); await p.click('#upForm button[type=submit]');
  ok(await p.locator('#authMsg').innerText().then(t => /10 characters/.test(t)), 'short password rejected with a clear message');
  await p.fill('#upForm [name=password]', 'correct horse battery'); await p.click('#upForm button[type=submit]');
  await p.waitForURL(/robot\.html\?id=EX-0001/);
  ok(true, 'sign-up returns to the robot page');
  await p.waitForSelector('.acctBtn .dot'); ok(true, 'header shows signed-in Account');
  await p.click('#saveBtn'); await p.waitForFunction(() => document.getElementById('saveBtn').textContent === 'Saved');
  ok((await db()).saved_robots.length === 1, 'robot saved to database');
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  ok(await p.locator('#saveBtn').textContent() === 'Saved', 'saved state persists on reload');

  // 4. Checkout prefilled → send
  await p.click('text=Buy this robot'); await p.waitForURL(/checkout\/\?listing=EX-0001/); await p.waitForTimeout(400);
  ok(await p.inputValue('[name=company]') === 'A Robotics Ltd' && await p.inputValue('[name=email]') === 'ann@example.com', 'checkout filled in from account');
  await p.check('[name=pay][value=monthly]'); await p.check('[name=integrator]');
  ok(await p.locator('#sumPay').innerText().then(t => t.includes('/mo')), 'summary updates with payment choice');
  await p.click('#sendBtn'); await p.waitForSelector('.done .ref');
  const ref = await p.locator('.done .ref').innerText();
  ok(/^ORD-\d{8}-[A-Z0-9]{4}$/.test(ref), 'request reference ' + ref);
  const d1 = await db(); const rq = d1.requests[0];
  ok(rq && rq.ref === ref && rq.user_id && rq.payment === 'monthly' && rq.extras.integrator === true && rq.status === 'new', 'request stored with user, payment and add-ons');

  // 5. Account
  await p.click('text=See it in your account'); await p.waitForURL(/account\//); await p.waitForSelector('#requests');
  ok(await p.locator('#requests').innerText().then(t => t.includes(ref) && t.includes('Received')), 'account lists the request and its status');
  ok(await p.locator('#saved .card').count() === 1, 'account shows the saved robot');
  ok(await p.locator('#hello').textContent() === 'Hello, Ann', 'account greets by name');
  await p.fill('#profForm [name=company]', 'Ann Robotics Ltd'); await p.click('#profForm button'); await p.waitForTimeout(200);
  ok((await db()).profiles[0].company === 'Ann Robotics Ltd', 'profile update saved');

  // 6. Leads
  await p.goto(BASE + 'shop/?notify=EX-0005#want', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.fill('#wantForm [name=email]', 'ann@example.com'); await p.click('#wantForm button[type=submit]'); await p.waitForTimeout(300);
  const lead = (await db()).leads[0];
  ok(lead && lead.kind === 'notify' && lead.details.listing === 'EX-0005', '"Tell me when ready" saved as a notify lead');
  await p.goto(BASE + 'resources/#sell', { waitUntil: 'networkidle' }); await p.waitForURL(/sell\.html/); await p.waitForSelector('#sellForm'); ok(p.url().includes('resources/sell.html'), 'old #sell link opens the sell guide');
  await p.fill('#sellForm [name=make]', 'FANUC'); await p.fill('#sellForm [name=model]', 'M-20iA'); await p.fill('#sellForm [name=location]', 'Meath'); await p.fill('#sellForm [name=name]', 'Pat'); await p.fill('#sellForm [name=email]', 'seller@example.com'); await p.click('#sellForm button'); await p.waitForTimeout(300);
  ok((await db()).leads.some(l => l.kind === 'sell' && l.details.model === 'M-20iA' && l.details.make === 'FANUC' && l.email === 'seller@example.com' && /^SL-/.test(l.details.ref)), 'Sell with us saved as a sell lead');

  // 7. Sign out / sign in
  await p.goto(BASE + 'account/', { waitUntil: 'networkidle' }); await p.click('#outBtn'); await p.waitForURL(u => !/account/.test(u.href));
  ok((await db()).session === null, 'signed out');
  await p.goto(BASE + 'account/'); await p.waitForURL(/login\/\?next=/); ok(true, 'account page needs sign-in');
  await p.fill('#inForm [name=email]', 'ann@example.com'); await p.fill('#inForm [name=password]', 'wrong password!!'); await p.click('#inForm button[type=submit]');
  await p.waitForFunction(() => document.getElementById('authMsg').textContent.length > 0);
  ok(await p.locator('#authMsg').innerText().then(t => /don't match/.test(t)), 'wrong password: plain-English error');
  await p.fill('#inForm [name=password]', 'correct horse battery'); await p.click('#inForm button[type=submit]'); await p.waitForURL(/account\//);
  ok(true, 'sign in returns to account');

  // 8. Delete account
  p.once('dialog', dl => dl.accept()); await p.waitForSelector('#delBtn'); await p.click('#delBtn'); await p.waitForURL(/\?deleted=1/);
  const d2 = await db();
  ok(d2.users.length === 0 && d2.profiles.length === 0 && d2.saved_robots.length === 0 && d2.requests[0].user_id === null, 'account deleted; request kept, unlinked');
  ok(await p.locator('.notice').innerText().then(t => /deleted/.test(t)), 'home confirms deletion');

  // 9. Guest checkout with backend on
  await p.goto(BASE + 'checkout/?listing=EX-0002', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  ok(await p.locator('#acctNote').innerText().then(t => /continue as a guest/.test(t)), 'guest is offered sign-in or guest checkout');
  await p.click('#sendBtn'); ok(await p.locator('#coMsg').innerText().then(t => /fill in your name/.test(t)), 'empty details: clear validation message');
  for (const [k, v] of [['name', 'Gus'], ['company', 'G Ltd'], ['email', 'gus@example.com'], ['country', 'Germany']]) await p.fill(`[name=${k}]`, v);
  await p.click('#sendBtn'); await p.waitForSelector('.done .ref');
  const g = (await db()).requests.find(r => r.email === 'gus@example.com');
  ok(g && g.user_id == null && g.listing_id === 'EX-0002', 'guest request stored without an account');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  // 10. Phone: every page, no sideways scroll, menu works
  const ph = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const q = await ph.newPage();
  for (const path of ['', 'shop/', 'shop/robot.html?id=EX-0002', 'checkout/?listing=EX-0001', 'resources/', 'resources/capabilities.html', 'resources/how-we-value.html', 'resources/health-checks.html', 'resources/compliance.html', 'resources/finance.html', 'resources/sell.html', 'resources/lenders.html', 'login/', 'account/', 'privacy.html', 'terms.html', 'resources/valuation/']) {
    await q.goto(BASE + path, { waitUntil: 'networkidle' }); await q.waitForTimeout(200);
    const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(over <= 0, `phone ${path || 'home'}: no sideways scroll` + (over > 0 ? ` (${over}px over)` : ''));
  }
  await q.goto(BASE, { waitUntil: 'networkidle' });
  ok(!(await q.locator('#siteNav').isVisible()), 'phone: nav hidden behind menu');
  await q.click('#menuBtn'); ok(await q.locator('#siteNav').isVisible(), 'phone: menu opens the nav');
  await ph.close(); await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
