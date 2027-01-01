// Quotes (Orders > Quotes): the costs are worked out with where each comes from, one that is not known stops the quote going on, a change
// needs approving again, and an accepted quote becomes its order once. In every demo at 1440, and at 390. A second argument: a folder for pictures.
const { viaMenu } = require('../inbox-row.cjs'); const { chromium } = require('playwright');
const BASE = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  await Promise.all([[1440, '1'], [390, '1'], [1440, 'packing'], [1440, 'welding'], [1440, 'mixed']].map(async ([width, demo]) => {
    const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = [], at = `${width} ${demo}`;
    p.setDefaultTimeout(12000); p.setDefaultNavigationTimeout(20000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const text = sel => p.locator(sel).first().innerText(), lead = t => p.waitForFunction(x => new RegExp(x).test(document.querySelector('#page .plead')?.innerText || ''), t);
    const kept = key => p.evaluate(k => JSON.parse(Object.entries(localStorage).find(([x]) => x.startsWith(`halberd.demo.${k}.`))?.[1] || '[]'), key), yes = () => p.click('dialog.askdlg button[value="yes"]');
    // A list has a button on every row (inbox.cjs looks at those), so only its width is asked here.
    const fits = async what => { const w = await p.evaluate(() => document.documentElement.scrollWidth); ok(w <= width, `${at}: ${what} fits`, w); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what}-${width}-${demo}.png` }); };
    const looks = async what => { const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, w: document.documentElement.scrollWidth, bare: document.querySelectorAll('#page button:not([type])').length, solid: [...document.querySelectorAll('#page button:not(.secondary):not(.linkbtn), #page a.btn')].filter(x => x.offsetParent && !x.closest('nav')).map(x => x.innerText) }));
      ok(s.h === 1 && s.w <= width && s.solid.length <= 1 && !s.bare, `${at}: ${what} has one heading, fits, and has one main button at most`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}-${demo}.png`, fullPage: true }); };

    await p.goto(`${BASE}app/?demo=${demo}#/orders`); await p.waitForSelector('.od-tabs', { timeout: 30000 }); await viaMenu(p, 'orders/quotes'); await p.waitForSelector('a[href="#/orders/quotes/example"]'); await looks('the list');
    await p.click('a[href="#/orders/quotes/example"]'); await p.waitForSelector('#quEdit'); await looks('the example');
    ok(/simulated/i.test(await text('#page')), `${at}: the example says it is simulated`);

    // A new one, from a part the factory keeps.
    await p.goto(`${BASE}app/?demo=${demo}#/orders/quotes/new`); await p.waitForSelector('#quForm'); const part = await p.locator('#quParts option').last().getAttribute('value');
    await p.fill('[name=customer]', 'Acme <b>Ltd</b>'); await p.fill('[name=name]', part); await p.fill('[name=qty]', '120'); await p.click('#quDraft'); await p.waitForFunction(() => document.querySelectorAll('[data-line]').length >= 4);
    const drawn = await p.$$eval('[data-line]', x => x.map(r => ({ kind: r.querySelector('[data-f=kind]').value, src: r.querySelector('[data-f=source]').value, c: r.querySelector('[data-f=cents]').value })));
    ok(['material', 'machine', 'labour'].every(k => drawn.some(l => l.kind === k)) && drawn.filter(l => l.c).length >= 3 && drawn.every(l => l.src), `${at}: every cost worked out says where it comes from, and one not known says why`, JSON.stringify(drawn));
    ok(!/NaN|undefined|null/.test(JSON.stringify(drawn.map(l => l.src)))); await looks('writing one');
    await p.locator('[data-f=cents]').first().fill(''); await p.click('#quForm [type=submit]'); await p.waitForSelector('#quEdit');
    let q = (await kept('quotes')).find(x => x.id !== 'example'); const url = await p.evaluate(() => location.hash);
    ok(q.state === 'review' && q.number === 2 && /Still to fill in: the cost of/.test(await text('.plead')) && !await p.locator('[data-qumove=awaiting]').count(), `${at}: with a cost not known it can't go for approval, and says what is missing`, await text('.plead'));
    ok(/Known so far/.test(await text('#page')) && /Not known until every cost/.test(await text('#page')), `${at}: a part of the cost is not shown as the cost`);

    // Filled in.
    await p.click('#quEdit'); await p.waitForSelector('#quForm'); for (const x of await p.locator('[data-f=cents]').all()) if (!await x.inputValue()) await x.fill('10.10');
    ok((await p.locator('[data-f=source]').first().inputValue()) === '', `${at}: an amount typed over asks for its source again`);
    await p.click('#quForm [type=submit]'); await p.waitForSelector('#msg.bad'); ok(/Say where the cost of/.test(await text('#msg')), `${at}: it says which`); ok((await kept('quotes')).find(x => x.id === q.id).version === 1, `${at}: a cost with no source is not saved`);
    for (const x of await p.locator('[data-f=source]').all()) if (!await x.inputValue()) await x.fill('Typed for the check');
    const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); await p.fill('[name=drawing]', 'D-1 rev B'); await p.fill('[name=delivery]', day(60)); await p.fill('[name=valid]', day(20)); await p.fill('[name=each]', '40.05');
    ok(/before there was a drawing/.test(await text('#quStale')), `${at}: costs from before the drawing was named have to be looked at again`); await p.click('#quStale button');
    await p.click('#quForm [type=submit]'); await lead('Every cost is known'); q = (await kept('quotes')).find(x => x.id === q.id);
    const cost = q.versions[0].body.lines.reduce((n, l) => n + l.cents, 0), eur = v => `€${(v / 100).toLocaleString('en-IE', { minimumFractionDigits: 2 })}`;
    ok(q.version === 2 && (await text('#page')).includes(eur(cost)) && (await text('#page')).includes(eur(4005 * 120)), `${at}: the lines add up to the cent, and the price is each times the quantity`); await looks('costed');
    await p.click('[data-qumove=awaiting]'); await lead('Someone has to approve'); await looks('awaiting approval');
    // The one inbox has it too, on Tasks and Approvals, until it is answered.
    const waits = `a[href="#/orders/quotes/${q.id}"]`;
    await p.goto(`${BASE}app/?demo=${demo}#/approvals`); await p.waitForSelector(`#page ${waits}`, { timeout: 30000 }); await p.waitForFunction(() => !document.querySelector('#page [data-redraw]'));
    ok(/A quote waits for approval, Quote 2/.test(await text('#page .ap-list')) && /120 for Acme <b>Ltd<\/b>, version 2/.test(await text('#page .ap-list')) && !/>Ltd<\/b>/.test((await p.innerHTML('#page .ap-list')).replace(/&lt;/g, '')), `${at}: Approvals lists the quote, and what was typed stays text`, await text('#page .ap-list')); await fits('Approvals');
    await p.goto(`${BASE}app/?demo=${demo}#/tasks`); await p.waitForSelector(`#page ${waits}`); await fits('Tasks');
    await p.locator(`#page ${waits}`).last().click(); await lead('Someone has to approve');
    await p.click('#quBack'); await p.fill('#quWhy', 'Price is too low'); await p.click('#quWhyBox [data-qumove=costed]'); await lead('Every cost is known'); ok(/Sent back, version 2: Price is too low/.test(await text('#page')), `${at}: sent back with why`);
    await p.click('[data-qumove=awaiting]'); await lead('Someone has to approve'); await p.click('[data-qumove=approved]'); await yes(); await lead('Send it to the customer yourself');
    await p.goto(`${BASE}app/?demo=${demo}#/approvals`); await p.waitForFunction(() => /^Approvals/.test(document.querySelector('#page h1')?.innerText || '') && !document.querySelector('#page [data-redraw]')); ok(!await p.locator(`#page .ap-sec:first-of-type ${waits}`).count(), `${at}: once approved, it no longer waits`);
    await p.goto(`${BASE}app/?demo=${demo}${url}`); await lead('Send it to the customer yourself');
    await p.click('#quEdit'); await p.fill('[name=each]', '41'); await p.click('#quForm [type=submit]'); await lead('Every cost is known'); ok(!await p.locator('[data-qumove=sent]').count(), `${at}: changed after approval, it needs approving again`);
    await p.click('[data-qumove=awaiting]'); await lead('Someone has to approve'); await p.click('[data-qumove=approved]'); await yes(); await lead('Send it to the customer yourself'); await p.click('[data-qumove=sent]'); await yes(); await lead('It is with the customer');
    ok(/On today's plan it would finish/.test(await text('#quWhen')), `${at}: before accepting, it says when the order would finish`, await text('#quWhen')); await looks('sent');
    const before = (await kept('jobs')).length; await p.click('#quAccept [type=submit]'); await yes(); await lead('The customer accepted it'); await looks('accepted');
    const jobs = await kept('jobs'), job = jobs.filter(j => j.quote?.id === q.id);
    ok(job.length === 1 && jobs.length > before && job[0].qty === 120 && job[0].due === day(60) && job[0].quote.version === 3 && !('each' in job[0].quote), `${at}: it is one order, with the quote's quantity, date and version, and no price on it`, JSON.stringify(job));
    ok(/Quoted against actual/.test(await text('#page')) && !await p.locator('#quEdit').count(), `${at}: an accepted quote can't be changed, and shows its cost beside the actual`);
    await p.click(`#page a[href="#/job/${job[0].id}"]`); await p.click('.jb-tabs a[href$="/commercial"]:visible, .jb-list a[href$="/commercial"]:visible'); await p.waitForFunction(() => /Price each/.test(document.querySelector('#page').innerText)); ok(/Quote 2, version 3/.test(await text('#page')), `${at}: the order says which quote it is from`);
    await p.goto(`${BASE}app/?demo=${demo}${url}`); await p.reload(); await lead('The customer accepted it'); ok(!/<b>Ltd/.test(await p.innerHTML('#page')), `${at}: it is there after a reload, and what was typed stays text`);
    // Begun four days ago, so the actual cost can be set beside the quoted one.
    const own = await p.evaluate(id => { const k = Object.keys(localStorage).find(x => x.startsWith('halberd.demo.jobs.')), l = JSON.parse(localStorage.getItem(k)), j = l.find(x => x.id === id); j.start = new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 16) + 'Z'; j.qty = 100000; localStorage.setItem(k, JSON.stringify([j])); return j.name; }, job[0].id);
    await p.reload(); await lead('The customer accepted it'); const act = await p.evaluate(() => [...document.querySelectorAll('#page table')].find(t => /For each part/.test(t.textContent))?.textContent || document.querySelector('#page .od-body').innerText.slice(0, 900));
    ok(/So far/i.test(act) && (act.match(/€[\d,.]+/g) || []).length === 4 && (act.match(/€41\.00/g) || []).length === 2, `${at}: once ${own} is being made, its cost so far is beside the quoted cost, at the quoted price`, act); await looks('being made');
    ok(!errs.length, `${at}: no errors`, errs.join(' | ')); await c.close();
  }));
  await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
