// Profit (#/profit): an order's cost and its working, a month of factory costs and a lease that survive a reload, the next
// robot following what is typed, a plan kept, the setup answers reaching Settings, in all four demo factories, at 1440 and 390.
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const text = () => p.locator('#page').innerText();
    const go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel); };
    const fits = async what => ok(await p.evaluate(() => document.documentElement.scrollWidth) <= width, `${width}: ${what} fits`);

    await p.goto(`${BASE}app/?demo=1#/profit`); await p.waitForSelector('.pf-orders');
    ok(await p.locator('#page h1').count() === 1, `${width}: one heading`);
    ok((await p.locator('.pf-orders tbody tr').count()) >= 2, `${width}: the finished and the running order are costed`);
    await fits('orders');
    ok((await p.locator('.pf-needs a').allInnerTexts()).every(t => /^(Look at the (price|lease|loan)|Enter the month)$/.test(t)), `${width}: each need has a short next step`);
    await p.click('.pf-orders tbody a'); await p.waitForSelector('.pf-lines');
    const lines = await text();
    ok(/a planned hour, the Financials figure/.test(lines) && /Material/.test(lines) && /factory costs/.test(lines) && /Left over/.test(lines), `${width}: an order shows its working`);
    const perHour = (await text()).match(/× €([\d.]+) a planned hour/)[1];
    await fits('an order');
    await p.evaluate(() => { location.hash = '#/financials'; }); await p.waitForSelector('#fRun');
    ok((await text()).includes(`€${perHour}`), `${width}: the robot's hour is the figure Financials shows`, perHour);

    await go('#/profit/parts', '#page.pfpage'); await p.waitForFunction(() => /Least to charge/.test(document.querySelector('#page').textContent));
    await fits('parts');

    await go('#/profit/costs', '.pf-add summary');
    await p.click('.pf-add summary >> nth=0');
    // The sample keeps the two months before this one.
    const ago = n => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1)); }, ym = n => ago(n).toISOString().slice(0, 7), was = ago(1).toLocaleDateString('en-IE', { month: 'long', timeZone: 'UTC' });
    ok(await p.inputValue('#pfMonth [name=month]') === ym(0) && await p.inputValue('#pfMonth [name=wages]') === '', `${width}: Add a month starts at the first one not entered`);
    await p.fill('#pfMonth [name=outside]', '77'); await p.fill('#pfMonth [name=month]', ym(1));
    ok(await p.inputValue('#pfMonth [name=outside]') === '77', `${width}: choosing a kept month keeps what was typed`);
    ok(await p.inputValue('#pfMonth [name=wages]') === '13800' && new RegExp(`Change ${was}`).test(await p.locator('.pf-add summary >> nth=0').innerText()), `${width}: a month that exists loads its figures`);
    ok(new RegExp(`^${was}( \\d{4})? already has figures, and saving replaces them with yours: Outside work is €1,300 now\\.$`).test(await p.innerText('#pfOver')), `${width}: it says which kept figure the typed one replaces`);
    await p.fill('#pfMonth [name=other]', '950'); await p.click('#pfMonth button'); await p.waitForFunction(() => /€950/.test(document.querySelector('.pf-months').innerText));
    ok(/€13,800/.test(await text()) && /€2,600/.test(await text()), `${width}: saving it keeps what was not touched`);
    await p.click('.pf-add summary >> nth=0');
    await p.fill('#pfMonth [name=month]', '2026-09'); await p.fill('#pfMonth [name=wages]', '12345'); await p.click('#pfMonth button');
    await p.waitForFunction(() => /€12,345/.test(document.querySelector('#page').innerText));
    await p.click('.pf-add summary >> nth=1');
    await p.fill('#pfAgreement [name=name]', 'Compressor lease'); await p.fill('#pfAgreement [name=first]', '2026-01-10'); await p.fill('#pfAgreement [name=months]', '24'); await p.fill('#pfAgreement [name=monthly]', '210');
    await p.click('#pfAgreement button'); await p.waitForFunction(() => /Compressor lease/.test(document.querySelector('.pf-agreements')?.innerText || ''));
    await p.reload(); await p.waitForSelector('.pf-agreements');
    ok(/€12,345/.test(await text()) && /Compressor lease/.test(await text()), `${width}: a month and a lease survive a reload`);
    await fits('costs');

    await go('#/profit/next', '#pfNext');
    const before = await p.locator('#pfOut').innerText();
    ok(await p.inputValue('#pfNext [name=price]') === '' && !/Pays for itself/.test(before) && (await p.locator('#pfLead').textContent()) === '' && await p.locator('#pfKeep').isHidden(), `${width}: no payback or headline before the person's own quote`);
    await p.fill('#pfNext [name=price]', '90000');
    ok(before !== await p.locator('#pfOut').innerText() && /years/.test(await p.locator('#pfLead').innerText()), `${width}: the next robot follows what is typed`);
    await p.fill('#pfKeep [name=name]', 'Cell four'); await p.click('#pfKeep button');
    await p.waitForFunction(() => /Cell four/.test(document.querySelector('.pf-caselist')?.innerText || ''));
    await p.reload(); await p.waitForSelector('.pf-caselist');
    ok(/Cell four/.test(await text()) && /price of €90,000/.test(await text()) && /case\./.test(await text()), `${width}: a plan survives a reload, beside one with its result`);
    await fits('next robot');

    await go('#/profit/setup', '#pfSetup');
    await p.fill('#pfSetup [name=eurPerStoppedHour]', '140'); await p.fill('#pfSetup [name^=p_] >> nth=0', '1'); await p.click('#pfSetup button');
    await p.waitForFunction(() => /have what they need/.test(document.querySelector('#page').innerText));
    await fits('setup');
    await go('#/money', '#moneyForm');
    ok(/made up for the demo/.test(await text()), `${width}: Money still says its other figures are made up after a share is saved`);
    await go('#/settings', '#settingsForm');
    ok(await p.inputValue('#settingsForm [name=eurPerStoppedHour]') === '140' && await p.inputValue('#settingsForm [name=sname0]') === 'Early' && await p.inputValue('#settingsForm [name=eurPerPart]') === '3.5', `${width}: the answers are in Settings and the rest is kept`);
    ok(await p.locator('#page a[href="#/profit/setup"]').count() === 1, `${width}: Settings links to the short form`);

    for (const f of ['packing', 'welding', 'mixed']) {
      await p.goto(`${BASE}app/?demo=${f}#/profit`); await p.waitForSelector('.pf-orders', { timeout: 20000 });
      ok((await p.locator('.pf-orders tbody tr').count()) >= 2, `${width}: ${f} has costed orders`); await fits(f);
    }
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  await b.close(); console.log(bad ? `profit: ${bad} FAILED` : 'profit: all fine'); process.exit(bad ? 1 : 0);
})();
