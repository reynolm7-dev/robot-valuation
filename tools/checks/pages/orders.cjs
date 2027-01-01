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
    // Quality's holds, on an order or on a batch its checks named, and its checks added up, read the same on both pages.
    const held = await p.$$eval('[data-order]', rs => rs.filter(r => /On quality hold/.test(r.textContent)).map(r => r.dataset.order));
    ok(held.length === 1, `${at}: the order on hold says so`, held.join());
    if (held.length) { await go(`#/job/${held[0]}`, '.od-facts'); ok(/On quality hold.*: /.test(await p.textContent('#page')), `${at}: its own page says why`);
      await go(`#/job/${held[0]}/quality`, '.od-body h2'); const line = await p.locator('.od-body p').first().textContent();
      await go(`#/quality/order/${held[0]}`, '.ql-figs'); const lead = (await p.textContent('.plead')).trim().replace(/\.$/, ''); ok(line.includes(lead), `${at}: its checks read as on Quality`, `${line} / ${lead}`);
      await go('#/orders', '.od-table'); }
    const before = await stored();
    const pressed = () => p.$$eval('[data-odsort]', bs => bs.map(b => b.getAttribute('aria-pressed')).join());
    ok(await pressed() === 'true,false', `${at}: the list says it is by due date`, await pressed());
    await p.click('[data-odsort="pay"]'); await p.waitForSelector('.od-say');
    ok(await pressed() === 'false,true', `${at}: and then best paying`, await pressed());
    ok(/what-if/.test(await p.textContent('.od-say')), `${at}: best paying first says it is a what-if`); await fits('best paying');
    await p.click('[data-odsort="due"]');

    await go('#/production', 'h2:has-text("Suggested schedule")');
    ok(!/A moved order/.test(await p.textContent('#page')), `${at}: nothing is said of moved orders before one is moved`);

    await go('#/orders/try', '#odForm');
    await p.fill('#odForm [name=name]', 'Rush brackets'); await p.fill('#odForm [name=qty]', '900');
    await p.click('#odForm [type=submit]'); await p.waitForSelector('.od-promise');
    const promised = await p.textContent('.od-promise b');
    ok(/\d/.test(promised), `${at}: a date to promise is given`, promised);
    ok(/minutes a part/.test(await p.textContent('.od-result .od-basis')), `${at}: it says what it is worked out from`);
    // The shop has one order late already. One promised before it on its cell makes it later, and with no date typed that is still
    // said. How many parts can be promised that soon depends on the day of the week, so a few sizes are tried.
    if (demo === '1') { await p.selectOption('#odForm [name=robot]', '20225300417'); let said = '', named = false;
      for (const qty of [1500, 700, 300, 100, 20]) { await p.fill('#odForm [name=qty]', String(qty)); await p.click('#odForm [type=submit]');
        await p.waitForFunction(n => document.querySelector('.od-basis')?.textContent.includes(`With its ${n},`), qty.toLocaleString('en-IE'));
        said = await p.textContent('.od-result'); const later = /is late already and would finish later still/.test(said);
        if (later !== /still late/.test(said)) { said = `${qty} parts: ${said}`; named = false; break; } if (later) { named = true; break; } }
      ok(named, `${at}: an order already late that gets later is named`, said.slice(0, 300));
      await p.fill('#odForm [name=qty]', '900'); await p.click('#odForm [type=submit]'); await p.waitForFunction(() => /With its 900,/.test(document.querySelector('.od-basis')?.textContent)); }
    await p.fill('#odForm [name=due]', '2026-01-01'); await p.fill('#odForm [name=due]', await p.evaluate(() => new Date(Date.now()).toISOString().slice(0, 10)));
    await p.click('#odForm [type=submit]'); await p.waitForSelector('.od-result h3 >> text=For');
    ok(await stored() === before, `${at}: trying an order saves nothing`); await fits('a tried order');
    await p.click('#odSave'); await p.waitForSelector('.od-facts');
    await p.reload(); await p.waitForSelector('.od-facts');
    ok((await p.textContent('#page h1')) === 'Rush brackets', `${at}: a saved order survives a reload`);
    await fits('an order');

    await p.evaluate(() => { location.hash += '/planning'; }); await p.waitForSelector('.od-at');
    const was = await p.textContent('.od-at');
    await p.locator('.od-more summary').click();
    await p.locator('[data-odmove]').first().click(); await p.locator('dialog[open] button').filter({ hasText: 'Move the order' }).click();
    await p.waitForFunction(w => (document.querySelector('.od-at')?.textContent ?? w) !== w, was);
    const now = await p.textContent('.od-at');
    await p.reload(); await p.waitForSelector('.od-at');
    ok((await p.textContent('.od-at')) === now && now !== was, `${at}: a move survives a reload`, now);
    ok(/Moved Rush brackets/.test(await stored()), `${at}: the move is in the activity log`);

    await go('#/orders', '.od-done');
    // Welding's finished order has a check that names a batch on hold, so it can be finished there but not sent.
    const blocked = demo === 'welding';
    await p.click('[data-odact="finish"]'); await p.waitForSelector('[data-odact="unfinish"]');
    if (blocked) ok(!await p.locator('[data-odact="send"]').count() && /On quality hold, batch /.test(await p.textContent('.od-done')), `${at}: a batch on hold stops Mark sent`);
    else { await p.click('[data-odact="send"]'); await p.waitForSelector('.od-sent'); }
    await p.reload(); await p.waitForSelector(blocked ? '[data-odact="unfinish"]' : '.od-sent');
    ok(blocked || /1|one/i.test(await p.textContent('.od-sent summary')), `${at}: finished${blocked ? '' : ' and sent'} survives a reload`);

    // An order already part made, moved: it keeps its quantity and what was made, on Orders and on Jobs.
    await go('#/job/j2/planning', '.od-at');
    const reads = () => p.evaluate(() => [...document.querySelectorAll('.od-facts dd')].at(-1).textContent), had = await reads();
    if (await p.locator('.od-more').count()) await p.locator('.od-more summary').click();   // not there when its part's route names every other cell
    ok(await p.locator('[data-odwhen]').first().evaluate(e => e.value >= e.min), `${at}: the start offered is now or later`);
    await p.locator('[data-odmove]').first().click(); const asked = await p.textContent('dialog[open] p');
    ok(/counting there from/.test(asked) && /stay on the order/.test(asked), `${at}: the move says when it counts and what stays`, asked);
    await p.locator('dialog[open] button').filter({ hasText: 'Move the order' }).click();
    await p.waitForFunction(() => /made at .* until/.test(document.querySelector('.od-at')?.textContent || ''));
    await p.reload(); await p.waitForSelector('.od-facts');
    ok(await reads() === had, `${at}: a part-made order reads the same after a move`, `${had} then ${await reads()}`);
    await go('#/job/j2', '.jb-stages');
    const [left, qty] = had.split(' of ').map(v => +v.replace(/,/g, '')), want = `${(qty - left).toLocaleString('en-IE')} of ${qty.toLocaleString('en-IE')} made`;
    ok((await p.textContent('.od-body')).includes(want), `${at}: Jobs reads ${want}`, (await p.textContent('.od-body')).slice(0, 120));
    await go('#/production', 'h2:has-text("Suggested schedule")');
    ok(/A moved order waits for its new start/.test(await p.textContent('#page')), `${at}: the schedule says how a moved order is placed`);
    await go('#/orders', '.od-table');
    const status = () => p.$$eval('[data-order]', rs => rs.map(r => `${r.dataset.order}:${r.querySelector('.jst').textContent.trim()}`).sort().join());
    const planned = await status(); await p.click('[data-odsort="pay"]'); await p.waitForSelector('.od-say');
    ok(await status() === planned, `${at}: best paying keeps the plan's own status`);
    await go('#/jobs', '#jobRows tr'); await go('#/orders', '.od-table');
    ok(await p.locator('.od-say').count() === 0, `${at}: the what-if does not stay on`);

    await go('#/orders/cells', '.od-cell');
    ok(await p.locator('.od-cell').count() >= 3 && /Measured from finished orders/.test(await p.textContent('#page')), `${at}: cells show their rate and what was measured`);
    await fits('the cells');
    ok(!errs.length, `${at}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  await b.close(); console.log(bad ? `orders: ${bad} FAILED` : 'orders: all fine'); process.exit(bad ? 1 : 0);
})();
