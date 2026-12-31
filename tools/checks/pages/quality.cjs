// Quality (#/quality): what needs a person, an order's record with its hold, reading in results, measured sizes, certificates
// and the batch trace. At 1440 and 390, what was saved survives a reload, no console errors and nothing wider than the screen.
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const go = async (hash, wait) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(wait, { timeout: 8000 }); };
    const fits = async what => { const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, wide: document.documentElement.scrollWidth })); ok(s.h === 1 && s.wide <= width, `${width}: ${what} has one heading and fits`, JSON.stringify(s)); };
    const text = sel => p.locator(sel).first().innerText();
    const step = async (what, fn) => { try { await fn(); } catch (e) { ok(false, `${width}: ${what}`, e.message.split('\n').slice(0, 4).join(' | ')); } };

    await p.goto(`${BASE}app/?demo=1#/quality`); await p.waitForSelector('.ql-needs', { timeout: 15000 });
    ok(/things need you/.test(await text('.plead')), `${width}: opens on what needs a person`, await text('.plead'));
    ok(await p.locator('.ql-needs li').count() === 3, `${width}: a hold, a size and a certificate`);
    ok(await p.locator('.phtitle .prov.simulated').count() === 1, `${width}: marked Simulated beside the title`);
    ok((await p.locator('.ql-needs li>a.btn').allInnerTexts()).join() === 'Look at the hold,Look at the sizes,Look at the certificate', `${width}: each thing has its next step`);
    ok(await p.locator('#page .btn:not(.secondary):visible, #page button:not([class]):visible').count() === 1, `${width}: one solid button`);
    ok(/checked, of [\d,]+ made/.test(await text('#page table')), `${width}: the record says checked of made`);
    await fits('the orders view');

    await step('an order, its hold cleared and rework', async () => {
      await go('#/quality/order/j2', '.ql-hold');
      await p.click('.ql-hold button'); ok(/Say why/.test(await text('.ql-hold .fderr')), `${width}: clearing asks for the reason`);
      await p.fill('.ql-hold input[name=why]', 'Tray checked, all good'); await p.click('.ql-hold button'); ok(/what shows/i.test(await text('.ql-hold .fderr')), `${width}: and for what shows it`, await text('.ql-hold .fderr'));
      await p.fill('.ql-hold input[name=evidence]', '20 of 20 checked again'); await p.click('.ql-hold button');
      await p.waitForSelector('text=Hold cleared by you');
      await p.click('summary:text("Add a check by hand")'); await p.fill('#qlAdd [name=good]', '5'); await p.fill('#qlAdd [name=rework]', '2'); await p.fill('#qlAdd [name=why]', '<b>Chip</b>'); await p.fill('#qlAdd [name=batch]', 'Lot T1'); await p.click('#qlAdd button');
      await p.waitForSelector('td:text("Lot T1")');
      await p.click('summary:text("Say how the rework came out")'); await p.fill('#qlMend [name=good]', '1'); await p.click('#qlMend button');
      await p.waitForSelector('text=after rework');
      await fits('one order');
      await p.reload(); await p.waitForSelector('td:text("Lot T1")', { timeout: 15000 });
      ok(await p.locator('text=Hold cleared by you').count() === 1 && await p.locator('text=<b>Chip</b>').count() > 0, `${width}: the cleared hold and the check survive a reload, as typed`);
    });

    await step('reading in a file', async () => {
      await go('#/quality/read', '#qlRead');
      await p.click('#qlDemo'); await p.waitForSelector('#qlKeep');
      ok(/already read in/.test(await text('#qlPreview')), `${width}: the same file twice is said`);
      await fits('the preview');
      await p.setInputFiles('#qlRead [name=quality]', { name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from('part_id,result,reason,batch\nZ1,pass,,Lot F7\nZ2,fail,Dent,Lot F7\nZ3,huh,,\n') });
      await p.selectOption('#qlRead [name=order]', 'j3'); await p.click('#qlRead button[type=submit]'); await p.waitForSelector('text=Keep 2 results');
      ok(/isn't pass, fail or rework/.test(await text('#qlPreview')), `${width}: a row that can't be read is named`);
      await p.fill('#qlRead [name=batch]', 'B'); await p.locator('#qlRead [name=batch]').blur();
      ok(await p.locator('#qlKeep').count() === 0, `${width}: a change clears the preview`);
      await p.fill('#qlRead [name=batch]', ''); await p.locator('#qlRead [name=batch]').blur();
      await p.click('#qlRead button[type=submit]'); await p.waitForSelector('#qlKeep');
      await p.click('#qlKeep'); await p.waitForSelector('td:text("Lot F7")');
      ok(/#\/quality\/order\/j3$/.test(p.url()), `${width}: keeping lands on the order`);
      await go('#/quality/read', '#qlRead');
      await p.setInputFiles('#qlRead [name=quality]', { name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from('part_id,result,reason,batch\nZ1,pass,,Lot F7\nZ2,fail,Dent,Lot F7\nZ3,huh,,\n') });
      await p.selectOption('#qlRead [name=order]', 'j3'); await p.click('#qlRead button[type=submit]'); await p.waitForSelector('#qlPreview h2');
      ok(/already kept/.test(await text('#qlPreview')) && await p.locator('#qlKeep').count() === 0, `${width}: the same file for the same order is not kept twice`);
    });

    await step('measured sizes', async () => {
      await go('#/quality/sizes', '#qlChart svg');
      ok(/upper limit/.test(await text('.plead')), `${width}: sizes open on the drift`, await text('.plead'));
      await fits('sizes');
      const many = `value\n${Array.from({ length: 450 }, () => '32.001').join('\n')}\n10,01\n`;
      await p.click('summary:text("Read measurements from a file")'); await p.setInputFiles('#qlSizes input', { name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from(many) }); await p.click('#qlSizes button');
      await p.waitForSelector('text=1 row was left out');
      const kept = () => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('halberd.demo.records.shop')).measure).filter(Boolean).map(x => x.readings.length).sort());
      ok((await kept()).join() === '200,200,50', `${width}: a long file is kept as several records`, (await kept()).join());
      await p.click('summary:text("Read measurements from a file")'); await p.setInputFiles('#qlSizes input', { name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from(many) }); await p.click('#qlSizes button');
      await p.waitForSelector('text=already kept'); ok((await kept()).length === 3, `${width}: and not a second time`);
      await p.fill('#qlMeasure input', '32.2'); await p.click('#qlMeasure button'); await p.waitForSelector('text=is outside the upper limit');
      await p.click('summary:text("Show as a table")'); ok(await p.locator('#qlTable b:text("Outside")').count() === 1, `${width}: the table marks it`);
      await p.reload(); await p.waitForSelector('text=is outside the upper limit', { timeout: 15000 }); ok(true, `${width}: the measurement survives a reload`);
    });

    await step('certificates', async () => {
      await go('#/quality/certificates', '#qlCertBox');
      ok(/renewing/.test(await text('.plead')), `${width}: the one running out is first`);
      await p.click('#qlCertBox summary'); await p.fill('#qlCert [name=name]', 'Test certificate'); await p.fill('#qlCert [name=covers]', 'Bench'); await p.fill('#qlCert [name=until]', '2030-01-01'); await p.click('#qlCert button');
      await p.waitForSelector('b:text("Test certificate")'); await fits('certificates');
      await p.click('[aria-label="Change Test certificate"]'); await p.fill('#qlCert [name=covers]', 'Bench 2'); await p.click('#qlCert button'); await p.waitForSelector('td:text("Bench 2")');
      const rev = await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('halberd.demo.records.shop')).certificate).find(c => c.name === 'Test certificate').rev);
      ok(rev === 2 && await p.locator('b:text("Test certificate")').count() === 1, `${width}: a change is the same record, made from its version`, rev);
      await p.reload(); await p.waitForSelector('td:text("Bench 2")', { timeout: 15000 }); ok(true, `${width}: the certificate survives a reload`);
    });

    await step('batch trace', async () => {
      await go('#/quality/trace', '.ql-batch');
      await p.fill('#qlQ', 'F7'); ok(await p.locator('.ql-batch:visible').count() === 1, `${width}: a batch can be found`);
      const one = p.locator('.ql-batch:visible');
      ok(/Order 1047/.test(await one.innerText()), `${width}: the batch reaches its order and customer number`);
      await one.locator('summary').click(); await one.locator('[name=why]').fill('Supplier recall'); await one.locator('button:text("Put on hold")').click();
      await p.waitForSelector('.ql-batch:visible .ql-hold');
      await fits('batch trace');
      await go('#/quality', '.ql-needs'); ok(/Batch Lot F7/.test(await text('.ql-needs')), `${width}: the batch hold is in what needs you`);
    });

    for (const f of ['packing', 'welding', 'mixed']) await step(f, async () => {
      await p.goto(`${BASE}app/?demo=${f}#/quality`); await p.waitForSelector('.ql-needs', { timeout: 15000 });
      ok(await p.locator('.ql-needs li').count() === 3, `${width}: ${f} shows three things`);
      await fits(f);
    });
    await step('parts page', async () => {
      await p.goto(`${BASE}app/?demo=1#/parts`); await p.waitForSelector('#partsForm', { timeout: 15000 });
      await p.click('#useDemo'); await p.waitForSelector('#partsOut h2'); ok(true, `${width}: the Parts page still traces`);
    });
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  await b.close(); console.log(bad ? `quality: ${bad} FAILED` : 'quality: all fine'); process.exit(bad ? 1 : 0);
})();
