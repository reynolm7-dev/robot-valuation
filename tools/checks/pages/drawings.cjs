// Drawings (Orders > Drawings): one revision is approved at a time, the next replaces it, a quote on the old one stops until it has a new
// version whose costs were looked at again, and the plan says what changed. In every demo at 1440, and at 390. A second argument: a folder for pictures.
const { chromium } = require('playwright');
const BASE = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  await Promise.all([[1440, '1'], [390, '1'], [1440, 'packing'], [1440, 'welding'], [1440, 'mixed']].map(async ([width, demo]) => {
    const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = [], at = `${width} ${demo}`;
    p.setDefaultTimeout(15000); p.setDefaultNavigationTimeout(20000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const text = sel => p.locator(sel).first().innerText(), lead = t => p.waitForFunction(x => new RegExp(x).test(document.querySelector('#page .plead')?.innerText || ''), t), yes = () => p.click('dialog.askdlg button[value="yes"]'), go = h => p.goto(`${BASE}app/?demo=${demo}#/${h}`);
    const kept = key => p.evaluate(k => JSON.parse(Object.entries(localStorage).find(([x]) => x.startsWith(`halberd.demo.${k}.`))?.[1] || '[]'), key);
    const looks = async what => { const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, w: document.documentElement.scrollWidth, bare: document.querySelectorAll('#page button:not([type])').length, bad: /undefined|NaN|\[object/.test(document.querySelector('#page').innerText), solid: [...document.querySelectorAll('#page button:not(.secondary):not(.linkbtn), #page a.btn')].filter(x => x.offsetParent && !x.closest('nav')).map(x => x.innerText) }));
      ok(s.h === 1 && s.w <= width && s.solid.length <= 1 && !s.bare && !s.bad, `${at}: ${what} has one heading, fits, and has one main button at most`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}-${demo}.png`, fullPage: true }), await p.evaluate(() => scrollTo(0, 0)); };   // a full-length picture puts the scroll back late, and the next press would miss

    await go('orders'); await p.click('.od-tabs a[href="#/orders/drawings"]', { timeout: 30000 }); await p.waitForSelector('a[href="#/orders/drawings/example"]'); await looks('drawings'); ok(await p.evaluate(() => [...document.querySelectorAll('.od-tabs a')].every(a => { const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })), `${at}: every tab can be seen`);
    await p.click('a[href="#/orders/drawings/example"]'); await lead('Work to revision B'); await looks('the example drawing'); ok(/Simulated/.test(await text('#page')), `${at}: the example says it is simulated`);

    // A drawing of a part the factory keeps: a draft, sent back once, approved.
    await go('orders/drawings/new'); await p.waitForSelector('#drForm'); const part = await p.locator('#drParts option').last().getAttribute('value');
    await p.fill('[name=number]', 'D-7 <b>x</b>'); await p.fill('[name=rev]', 'A'); await p.fill('[name=name]', part); await p.fill('[name=note]', 'First issue'); await p.fill('[name=link]', 'javascript:alert(1)');
    ok(/will use this drawing/.test(await text('#drPart')), `${at}: it says the part is one kept here`); await looks('adding one'); await p.click('#drForm [type=submit]'); await lead('Revision A is a draft.*nothing to work to');
    const url = (await p.evaluate(() => location.hash)).slice(2), waits = `a[href="#/${url}"]`; ok(!await p.locator('#page a[href^="javascript"]').count() && !/<b>x/.test(await p.innerHTML('#page')), `${at}: what was typed stays text, and only a web address is a link`);
    await p.click('[data-drmove=review]'); await lead('Revision A waits for approval'); ok(!await p.locator('#drEdit').count(), `${at}: in review, it can't be changed`);
    await go('approvals'); await p.waitForSelector(`#page ${waits}`, { timeout: 30000 }); ok(/A drawing revision waits for approval/.test(await text('#page')), `${at}: Approvals lists it`);
    await go('tasks'); await p.waitForSelector(`#page ${waits}`); await p.locator(`#page ${waits}`).last().click(); await lead('Revision A waits');
    await p.click('[data-drwhy=draft]'); await p.click('#drWhyGo'); await p.waitForSelector('#msg.bad'); await p.fill('#drWhy', 'Hole missing'); await p.click('#drWhyGo'); await lead('Revision A is a draft'); ok(/sent back\. Hole missing/.test(await text('#page')), `${at}: sent back with why`);
    await p.click('[data-drmove=review]'); await lead('waits for approval'); await looks('one in review'); await p.click('[data-drmove=approved]'); await yes(); await lead('Work to revision A');
    await go('approvals'); await p.waitForFunction(() => /^Approvals/.test(document.querySelector('#page h1')?.innerText || '') && !document.querySelector('#page [data-redraw]')); ok(!await p.locator(`#page .ap-sec:first-of-type ${waits}`).count(), `${at}: once approved, it no longer waits`);

    // A quote for that part takes its drawing, and its costs are for that revision.
    const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), quote = async () => (await kept('quotes')).find(x => x.id !== 'example').versions[0].body;
    await go('orders/quotes/new'); await p.waitForSelector('#quForm'); await p.fill('[name=customer]', 'Acme'); await p.fill('[name=name]', part); await p.locator('[name=name]').blur(); await p.fill('[name=qty]', '50'); await p.click('#quDraft'); await p.waitForFunction(() => document.querySelectorAll('[data-line]').length >= 4);
    ok(/D-7.*revision A/.test(await p.$eval('[name=sheet]', x => x.selectedOptions[0].text)) && !await p.locator('#quTyped').isVisible(), `${at}: the part's approved drawing is chosen for the quote`);
    for (const x of await p.locator('[data-f=cents]').all()) if (!await x.inputValue()) await x.fill('10.10'); for (const x of await p.locator('[data-f=source]').all()) if (!await x.inputValue()) await x.fill('Typed for the check');
    await p.fill('[name=delivery]', day(60)); await p.fill('[name=valid]', day(20)); await p.fill('[name=each]', '40'); await looks('a quote with its drawing'); await p.click('#quForm [type=submit]'); await lead('Every cost is known'); const qurl = (await p.evaluate(() => location.hash)).slice(2);
    let q = await quote(); ok(q.revision.n === 1 && q.lines.every(l => l.drawing === q.drawing), `${at}: every cost says which revision it was worked out for`, JSON.stringify(q)); await p.click('[data-qumove=awaiting]'); await lead('Someone has to approve');

    // The next revision replaces it: the quote stops, and its costs are looked at again.
    await go(url); await lead('Work to revision A'); await p.click('#drEdit'); await p.waitForSelector('#drForm'); await p.fill('[name=rev]', 'a'); await p.click('#drForm [type=submit]'); await p.waitForSelector('#msg.bad'); ok(/revision a is already kept/.test(await text('#msg')), `${at}: a revision is used once`);
    ok(await p.locator('[name=number]').getAttribute('readonly') !== null, `${at}: the number stays`); await p.fill('[name=rev]', 'B'); await p.fill('[name=note]', 'Thicker wall'); await p.click('#drForm [type=submit]'); await lead('Revision B is a draft. Work to revision A'); await looks('the next revision');
    await p.click('[data-drmove=review]'); await lead('Revision B waits'); await p.click('[data-drmove=approved]'); ok(/It replaces revision A/.test(await text('dialog.askdlg')), `${at}: before approving, it says what it replaces`); await yes(); await lead('Work to revision B'); ok(/Earlier revisions[\s\S]*Revision A/.test(await text('#page')), `${at}: the one before is still there`); await looks('replaced');
    await go(qurl); await lead('was replaced by revision B: save a new version first'); ok(!await p.locator('[data-qumove=approved]').count(), `${at}: a quote on the old revision can't be approved`); await looks('a stopped quote');
    await p.click('#quEdit'); await p.waitForSelector('#quForm'); await p.selectOption('[name=sheet]', { label: 'D-7 <b>x</b>, revision B' }); ok(await p.locator('#quStale').isVisible() && /won't count for D-7.*revision B/.test(await text('#quStale')), `${at}: its costs were for the old one, and it says so`); await looks('costs for the old one');
    await p.click('#quForm [type=submit]'); await lead('which were worked out for D-7.*revision A'); ok(/so not counted/.test(await text('#page')) && !await p.locator('[data-qumove=awaiting]').count(), `${at}: they don't count until someone checks them`); await looks('costs not counted');
    await p.click('#quEdit'); await p.waitForSelector('#quForm'); await p.click('#quStale button'); ok(!await p.locator('#quStale').isVisible(), `${at}: one button says they are right`); await p.click('#quForm [type=submit]'); await lead('Every cost is known');
    await p.click('[data-qumove=awaiting]'); await lead('Someone has to approve'); await p.click('[data-qumove=approved]'); await yes(); await lead('Send it to the customer yourself'); await p.click('[data-qumove=sent]'); await yes(); await lead('It is with the customer'); await p.click('#quAccept [type=submit]'); await yes(); await lead('The customer accepted it');
    const job = (await kept('jobs')).find(j => j.quote); ok(/revision B$/.test(job.quote.drawing), `${at}: the order keeps the revision it was quoted on`, JSON.stringify(job)); await go(`job/${job.id}/commercial`); await p.waitForFunction(() => /Quote 2, version/.test(document.querySelector('#page').innerText)); await go(`job/${job.id}`); ok(await p.locator('.od-body a[href^="#/orders/drawings/"]', { hasText: /D-7.*revision B/ }).waitFor({ timeout: 15000 }).then(() => true, () => false), `${at}: and the job links to it`);

    // The plan names it, and says so when a later one is approved.
    await go('orders/plan'); await p.waitForFunction(() => /Drawing: /.test(document.querySelector('#page')?.innerText || '')); const plan = await text('#page'); ok(/Drawing: D-7 <b>x<\/b>, revision B/.test(plan) && !/no drawing revisions yet/.test(plan), `${at}: the plan names the drawing`, plan.slice(0, 900)); await looks('the plan');
    await p.reload(); await p.waitForFunction(() => /revision B/.test(document.querySelector('#page')?.innerText || '')); await go(url); await p.waitForFunction(() => /Work to revision B/.test(document.querySelector('#page .plead')?.innerText || '')); await p.locator('[data-drwhy=withdrawn]').click(); await p.fill('#drWhy', 'Wrong scale'); await p.click('#drWhyGo'); await yes(); await lead('nothing to work to'); await looks('withdrawn');
    ok(!errs.length, `${at}: no errors`, errs.join(' | ')); await c.close();
  }));
  await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
