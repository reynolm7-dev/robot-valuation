// Stock: opens on what needs a person; a short material is drafted, approved, ordered, written down when it comes and checked,
// and only then is it stock; a count and a file read in are kept; all of it survives a reload in the demo. At 1440 and 390, with no error and no
// sideways scroll. Given a folder as the second argument, also saves pictures there, in both looks.
const { chromium } = require('playwright');
const BASE = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1 }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const fits = async what => { const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, wide: document.documentElement.scrollWidth })); ok(s.h === 1 && s.wide <= width, `${width}: ${what} has one heading and fits`, JSON.stringify(s)); };
    const go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 8000 }); };
    const text = sel => p.locator(sel).first().innerText();
    await p.goto(`${BASE}app/?demo=1#/stock`); await p.waitForSelector('.st-need', { timeout: 15000 });
    ok(/runs short on/.test(await text('#page .plead')), `${width}: the lead says what runs short`, await text('#page .plead'));
    ok(await p.locator('#page button:not(.secondary):not(.quiet):not(.linkbtn):not(.qtip), #page .btn:not(.secondary):not(.quiet)').count() === 1, `${width}: one solid button`);
    await fits('the list');

    await p.click('.st-need [data-draft="st-bar"]'); await p.waitForSelector('.st-list [data-approve]');
    const row = () => p.locator('.st-list li', { hasText: 'Bearing steel bar' }).first();
    await row().locator('[data-approve]').click(); await p.click('dialog.askdlg button[value="yes"]');
    await row().locator('[data-ordered]').waitFor();
    ok(/Approved by You/.test(await row().innerText()), `${width}: approved, with who`);
    await row().locator('summary', { hasText: 'text of the order' }).click();
    ok(/Order for Example Metals/.test(await row().locator('textarea').inputValue()), `${width}: the order's text is there to copy`);
    await row().locator('[data-ordered] button').click(); await row().locator('[data-came]').waitFor();
    await fits('buying');
    await go('#/stock/item/st-bar', '#stCount'); const before = await text('#page .plead');
    await go('#/stock/buying', '.st-list');
    await row().locator('[data-came] [name="qty"]').fill('10'); await row().locator('[data-came] button').click();
    const came = p.locator('#page li', { hasText: 'Bearing steel bar' }).filter({ has: p.locator('[data-check]') }); await came.waitFor();
    await go('#/stock/item/st-bar', '#stCount'); ok(await text('#page .plead') === before && /10 m came and waits for a check/.test(await text('#page')), `${width}: what came is not stock until it is checked`, await text('#page .plead'));
    await go('#/stock/goods', '[data-check]'); await came.locator('[name="good"]').fill('10'); await came.locator('[name="saw"]').fill('Measured two'); await came.locator('button').click();
    await p.waitForFunction(() => /10 m added to stock/.test(document.body.innerText));
    await go('#/stock/item/st-bar', '#stCount');
    const after = await text('#page .plead'), n = s => +/^([\d,.]+)/.exec(s)[1].replace(/,/g, '');
    ok(Math.abs(n(after) - n(before) - 10) < 0.01, `${width}: what passed is in stock`, `${before} / ${after}`);
    await fits('an item');
    await p.fill('#stCount [name="qty"]', '500'); await p.click('#stCount button');
    await p.waitForFunction(() => /^500 m in stock/.test(document.querySelector('#page .plead').innerText));
    await p.fill('#stUsed [name="qty"]', '4'); await p.selectOption('#stUsed [name="why"]', 'waste'); await p.click('#stUsed button');
    await p.waitForFunction(() => /^496 m in stock/.test(document.querySelector('#page .plead').innerText));
    await p.reload(); await p.waitForSelector('#stCount', { timeout: 15000 });
    ok(/^496 m in stock/.test(await text('#page .plead')), `${width}: the count and the waste survive a reload`);

    await go('#/stock/buying', '#stSpare');
    while (await p.locator('.st-list [data-cancel]').count()) { const n = await p.locator('.st-list [data-cancel]').count(); await p.locator('.st-list [data-cancel]').first().click(); await p.waitForFunction(n => document.querySelectorAll('.st-list [data-cancel]').length < n, n); }
    const sugg = await p.locator('.st-list [data-draft]').count(), solid = await p.locator('#page .st button:not(.secondary):not(.quiet):not(.linkbtn):not(.qtip)').count();
    ok(sugg >= 2 && solid === 1, `${width}: one solid button on Buying with several suggestions`, `${sugg} suggestions, ${solid} solid`);
    await go('#/stock/material', '#stMat'); await fits('material for orders');
    ok(/Enough|Short|Runs short/.test(await text('#page .st-table')), `${width}: each material has its answer`);
    await go('#/stock/count', '#stCounts'); await fits('the count sheet');
    await p.fill('#stCounts [name="st-oil"]', '80'); await p.click('#stCounts button[type="submit"]'); await p.waitForSelector('#stList');
    ok(/80 l/.test(await p.locator('#page tr', { hasText: 'Cutting coolant' }).innerText()), `${width}: a count sheet is saved`);
    await go('#/stock/read', '#stCheck');
    await p.fill('#stText', 'name;unit;quantity;price\nHex bolt M8;pc;400;0,12\n;pc;3;\n=2+2;pc;two;'); await p.click('#stCheck'); await p.waitForSelector('#stKeep');
    ok(/Left out\. It has no name/.test(await text('#stOut')) && /"two" is not a number/.test(await text('#stOut')), `${width}: bad rows are named with why`);
    await fits('reading a file in');
    await p.click('#stKeep'); await p.waitForSelector('#stList');
    await go('#/stock/read', '#stCheck'); ok(await p.locator('#page .phead .prov.simulated').count() === 1, `${width}: the demo's other views say simulated`);
    await p.fill('#stText', 'name,unit,qty\nHex bolt M8,box,3'); await p.click('#stCheck'); await p.waitForSelector('#stKeep');
    ok(/kept in pc, the file says box/.test(await text('#stOut')) && await p.locator('#stKeep').isDisabled(), `${width}: another unit is refused`);
    await go('#/stock', '#stList');
    await p.reload(); await p.waitForSelector('#stList', { timeout: 15000 });
    ok(await p.locator('#page tr', { hasText: 'Hex bolt M8' }).count() === 1, `${width}: what was read in survives a reload`);
    await go('#/stock/new', '#stItem'); await fits('adding an item');

    await p.evaluate(() => localStorage.setItem('halberd.demo.records.shop', JSON.stringify({ purchase: { 'st-po-joint': { id: 'st-po-joint', item: 'st-joint0', name: 'Shoulder unit', unit: 'pc', qty: 1, state: 'ordered', received: 0, expected: '2000-01-03', at: 1, rev: 1 } } })));
    await p.goto(`${BASE}app/?demo=1#/stock/buying`); await p.reload(); await p.waitForSelector('#stSpare', { timeout: 15000 });
    const spareText = await text('#page table:has([data-chase])');
    ok(/Overdue since/.test(spareText) && !/On the way|Asked for/.test(spareText), `${width}: an overdue robot part is not called coming`, spareText);
    ok(/one delivery is overdue/i.test(await text('#page .plead')), `${width}: the lead calls it overdue`, await text('#page .plead'));
    await p.click('#page [data-chase]'); ok(await p.evaluate(() => !!document.activeElement.closest('#po-st-po-joint')), `${width}: chasing it goes to the request`);
    await fits('buying with an overdue part'); if (SHOTS) await p.screenshot({ path: `${SHOTS}/spare-overdue-${width}.png`, fullPage: true });
    await go('#/stock', '.st-need');
    const needs = await text('#page .st-need');
    ok(/Overdue since/.test(needs) && !/The delivery is late/.test(needs) && /Chase it/.test(needs), `${width}: it needs you, once`, needs);
    // Two joints need the same part: one overdue order leaves the other still to order.
    await p.evaluate(() => { const all = JSON.parse(localStorage.getItem('halberd.demo.records.shop')); all.purchase['st-po-joint'].qty = 0.5; localStorage.setItem('halberd.demo.records.shop', JSON.stringify(all)); });
    await p.reload(); await p.waitForSelector('#stList', { timeout: 15000 }); await go('#/stock/buying', '#stSpare');
    const part = await text('#page table:has([data-chase])');
    ok(/Order now/.test(part) && /overdue since/.test(part) && await p.locator('#page table [data-spare]').count() === 1 && await p.locator('#page table [data-chase]').count() === 1, `${width}: a partly overdue part asks for the rest and is chased`, part);
    await fits('buying with a partly overdue part');
    for (const f of ['packing', 'welding', 'mixed']) {
      await p.goto(`${BASE}app/?demo=${f}#/stock`); await p.waitForSelector('#stList', { timeout: 15000 });
      ok(/runs short|need/.test(await text('#page .plead')), `${width}: the ${f} demo has something to show`, await text('#page .plead'));
      await go('#/stock/buying', '#stSpare'); await fits(`${f} buying`);
    }
    if (SHOTS) for (const look of ['porcelain', 'vault']) {
      await p.goto(`${BASE}app/?demo=1#/tasks`); await p.evaluate(l => { localStorage.clear(); localStorage.setItem('halberd-tour', 'done'); if (l === 'vault') localStorage.setItem('assay-theme', l); }, look);
      await p.reload(); await p.waitForSelector('.wk-grp', { timeout: 15000 });
      for (const [name, hash, sel] of [['list', '#/stock', '#stList'], ['material', '#/stock/material', '#stMat'], ['buying', '#/stock/buying', '#stSpare'], ['item', '#/stock/item/st-bar', '#stCount'], ['read', '#/stock/read', '#stCheck'], ['count', '#/stock/count', '#stCounts']]) {
        await go(hash, sel); if (name === 'read') { await p.click('#stSample'); await p.waitForSelector('#stKeep'); }
        await p.screenshot({ path: `${SHOTS}/${name}-${width}-${look}.png`, fullPage: true });
      }
    }
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  await b.close(); console.log(bad ? `stock: ${bad} FAILED` : 'stock: all fine'); process.exit(bad ? 1 : 0);
})();
