// Orders (#/orders): the list agrees with Jobs about what is late, a trial order changes nothing until saved, a saved one
// survives a reload, an order can be moved to another cell and marked finished and sent, at 1440 and 390.
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) for (const demo of width === 1440 ? ['1', 'packing', 'welding', 'mixed'] : ['1']) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [], at = `${width} ${demo}`;
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 8000 }); };
    const fits = async what => { const w = await p.evaluate(() => document.documentElement.scrollWidth); ok(w <= width, `${at}: ${what} fits`, `${w}`); };
    const stored = () => p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /halberd\.demo\.(jobs|activity)/.test(k))));

    await p.goto(`${BASE}app/?demo=${demo}#/jobs`); await p.waitForSelector('#jobRows tr');
    await p.click('[data-jview="all"]');
    const jobs = await p.$$eval('#jobRows tr', rs => rs.map(r => [r.querySelector('.reclink b').textContent, r.querySelector('.jst').textContent]));
    await go('#/orders', '.od-table');
    const orders = await p.$$eval('[data-order]', rs => rs.map(r => [r.querySelector('.reclink b').textContent, r.querySelector('.jst').textContent.trim()]));
    ok(orders.length === 3 && orders.every(([n, s]) => jobs.some(j => j[0] === n && j[1] === s)), `${at}: the same orders are late as on Jobs`, JSON.stringify({ jobs, orders }));
    ok(/open orders? will be late|on time/.test(await p.textContent('.plead')), `${at}: the page opens with one plain sentence`);
    await fits('the list');
    const before = await stored();
    await p.click('[data-odsort="pay"]'); await p.waitForSelector('.od-say');
    ok(/comparison only/.test(await p.textContent('.od-say')), `${at}: best paying first says it changes nothing`); await fits('best paying');
    await p.click('[data-odsort="due"]');

    await go('#/orders/try', '#odForm');
    await p.fill('#odForm [name=name]', 'Rush brackets'); await p.fill('#odForm [name=qty]', '900');
    await p.click('#odForm [type=submit]'); await p.waitForSelector('.od-promise');
    const promised = await p.textContent('.od-promise b');
    ok(/\d/.test(promised), `${at}: a date to promise is given`, promised);
    ok(/minutes a part/.test(await p.textContent('.od-result .od-basis')), `${at}: it says what it is worked out from`);
    await p.fill('#odForm [name=due]', '2026-01-01'); await p.fill('#odForm [name=due]', await p.evaluate(() => new Date(Date.now()).toISOString().slice(0, 10)));
    await p.click('#odForm [type=submit]'); await p.waitForSelector('.od-result h3 >> text=For');
    ok(await stored() === before, `${at}: trying an order saves nothing`); await fits('a tried order');
    await p.click('#odSave'); await p.waitForSelector('.od-facts');
    await p.reload(); await p.waitForSelector('.od-facts');
    ok((await p.textContent('#page h1')) === 'Rush brackets', `${at}: a saved order survives a reload`);
    await fits('an order');

    const was = await p.textContent('.phsub');
    await p.locator('.od-more summary').click();
    await p.locator('[data-odmove]').first().click(); await p.locator('dialog[open] button').filter({ hasText: 'Move the order' }).click();
    await p.waitForFunction(w => document.querySelector('.phsub')?.textContent !== w, was);
    const now = await p.textContent('.phsub');
    await p.reload(); await p.waitForSelector('.phsub');
    ok((await p.textContent('.phsub')) === now && now !== was, `${at}: a move survives a reload`, now);
    ok(/Moved Rush brackets/.test(await stored()), `${at}: the move is in the activity log`);

    await go('#/orders', '.od-done');
    await p.click('[data-odact="finish"]'); await p.waitForSelector('[data-odact="send"]'); await p.click('[data-odact="send"]'); await p.waitForSelector('.od-sent');
    await p.reload(); await p.waitForSelector('.od-sent');
    ok(/1|one/i.test(await p.textContent('.od-sent summary')), `${at}: finished and sent survive a reload`);

    await go('#/orders/cells', '.od-cell');
    ok(await p.locator('.od-cell').count() >= 3 && /Measured from finished orders/.test(await p.textContent('#page')), `${at}: cells show their rate and what was measured`);
    await fits('the cells');
    ok(!errs.length, `${at}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  await b.close(); console.log(bad ? `orders: ${bad} FAILED` : 'orders: all fine'); process.exit(bad ? 1 : 0);
})();
