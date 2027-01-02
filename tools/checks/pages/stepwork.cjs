// Work (Orders > Work): the released plan's steps at each robot and machine, and what people report there. A step starts, is counted, stops with a reason
// that reaches the inbox, and finishes; what can't be true is refused in words; two tabs can't write over each other; and a new version of the plan
// keeps a step that has begun. In every demo at 1440, and at 390. Given a folder as the second argument, saves pictures there.
const { chromium } = require('playwright');
const BASE = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  await Promise.all([[1440, '1'], [390, '1'], [1440, 'packing'], [1440, 'welding'], [1440, 'mixed']].map(async ([width, demo]) => {
    const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = [], at = `${width} ${demo}`;
    const watch = q => { q.on('pageerror', e => errs.push(e.message)); q.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); }; watch(p);
    await c.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const text = (sel, q = p) => q.locator(sel).first().innerText(), kept = () => p.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('halberd.demo.plan.'))?.[1] || '{}'));
    const go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); };
    const said = re => p.waitForFunction(([s, f]) => new RegExp(s, f).test(`${document.querySelector('.toast')?.textContent || ''} ${document.querySelector('#msg:not([hidden])')?.textContent || ''}`), [re.source, re.flags], { timeout: 8000 }).then(() => true, () => false);
    const looks = async what => { const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, w: document.documentElement.scrollWidth, solid: [...document.querySelectorAll('#page button:not(.secondary):not(.quiet):not(.linkbtn):not(.qtip)')].filter(x => x.checkVisibility()).map(x => x.innerText), nums: /NaN|undefined|null/.test(document.querySelector('#page').innerText) }));
      ok(s.h === 1 && s.w <= width && s.solid.length <= 1 && !s.nums, `${at}: ${what} has one heading, fits, and has one main button at most`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}-${demo}.png`, fullPage: true }); };
    try {
      await p.goto(`${BASE}app/?demo=${demo}#/orders/work`); await p.waitForSelector('.od-tabs a[href="#/orders/work"][aria-current]', { timeout: 30000 });
      ok(/No plan has been released yet/.test(await text('#page')), `${at}: with no plan released it says so, and where to release one`);
      await go('#/orders/plan', '#plRelease'); for (const k of await p.$$eval('[data-plpick]:not(:checked)', x => x.map(i => i.dataset.plpick))) await p.check(`[data-plpick="${k}"]`);
      await p.click('#plRelease'); await p.click('dialog.askdlg button[value="yes"]'); await p.waitForSelector('#plNow');
      const plan = (await kept()).plans[0], held = await go('#/orders/work', '.sw-row').then(() => p.$$eval('.sw-row', r => r.filter(x => /On hold/.test(x.innerText)).map(x => x.querySelector('a')?.getAttribute('href')))), free = plan.orders.filter(x => !held.some(h => h?.endsWith(`/${x.job}`))), o = free.find(x => x.steps.length > 1) || free[0], K = n => `${o.job}|${n}`, btn = (what, n) => `[data-sw="${what}"][data-swat="${K(n)}"]`;
      ok(plan.orders.every(x => x.steps.every(y => y.place)), `${at}: each step in the plan keeps the name of its place`);
      await go('#/orders/work', '.sw-row'); ok(!(await p.$$eval('.od-body h2', x => x.map(h => h.innerText))).some(t => /^[a-z]+-\w+$|^\d+$/.test(t)), `${at}: each place has its name, not its ID`); await looks('the work of a new plan');
      ok(await p.locator('.sw-row').count() === plan.orders.reduce((n, x) => n + x.steps.length, 0), `${at}: every step of every order is there`);
      if (o.steps.length > 1) ok(!await p.locator(btn('start', 2)).count() && /Waits for step 1/.test(await text('#page')), `${at}: step 2 waits for step 1`);
      await p.click(btn('start', 1)); ok(await said(/^Started\./), `${at}: a step starts`);
      ok(await p.evaluate(q => document.activeElement?.matches(q), btn('count', 1)), `${at}: the focus is on what comes next`);
      const count = async (n, good, scrap) => { await p.click(btn('count', n)); await p.fill('#swForm [name=good]', good); await p.fill('#swForm [name=scrap]', scrap); await p.click('#swForm [type=submit]'); };
      await count(1, '', '0'); ok(await said(/Not kept: say how many are good/), `${at}: an empty count is refused, not kept as 0`, await text('#page'));
      await p.click('#swCancel'); ok(!await p.locator('#swForm').count(), `${at}: cancelled, the form goes`);
      await count(1, '40', '1'); ok(await said(/Count saved/) && /40 good, 1 scrap reported, of/.test(await text('#page')), `${at}: the count is shown as reported`);
      await looks('a step in progress');

      // Another tab that still shows the older report can't write over it.
      const q = await c.newPage(); watch(q); await q.goto(`${BASE}app/?demo=${demo}#/orders/work`); await q.waitForSelector(btn('count', 1), { timeout: 30000 }); await q.click(btn('count', 1)); await q.fill('#swForm [name=good]', '41');
      await count(1, '45', '1'); await said(/Count saved/);
      await q.click('#swForm [type=submit]'); await q.waitForSelector('#msg.bad');
      ok(/there is a newer report on this step/.test(await text('#msg', q)) && (await kept()).work[0].good === 45, `${at}: a report made on an old count is refused, and the newer one stands`, await text('#msg', q)); await q.close();

      if (o.steps.length > 1) { await p.click(btn('start', 2)); await said(/Started/); await count(2, '46', '0'); ok(await said(/only 45 good have come from step 1/), `${at}: step 2 can't make more than step 1 gave`); await p.fill('#swForm [name=good]', '20'); await p.click('#swForm [type=submit]'); await said(/Count saved/);
        ok(/25 waiting here/.test(await text('#page')), `${at}: what waits at step 2 is said`);
        await p.click(btn('done', 2)); ok(await said(/Not kept: step 1 is not finished/), `${at}: step 2 can't finish before step 1`); }

      // A stop says why, reaches the inbox and goes again when it is cleared.
      await p.click(btn('block', 1)); await p.click('#swForm [type=submit]'); ok(await said(/say what is stopping it/), `${at}: a stop needs its reason`);
      ok(await p.evaluate(() => { const r = document.querySelector('#swForm').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight - (innerWidth < 700 ? 60 : 0); }), `${at}: the form is in view, clear of the bar`); await p.fill('#swForm [name=why]', 'The insert broke <b>'); await looks('reporting a stop'); await p.click('#swForm [type=submit]'); ok(await said(/Stop reported/) && /The insert broke <b>/.test(await text('#page')), `${at}: the stop shows its reason, as typed`);
      ok(/one stopped/.test(await text('.plead')), `${at}: the top of the page says so`, await text('.plead')); await looks('a stopped step');
      await go(`#/job/${o.job}/planning`, '.od-at'); ok(/one or more stopped/.test(await text('#page')) && /The insert broke/.test(await text('#page')), `${at}: the order's own page says it too`);
      await looks('the order with a stopped step');
      await go('#/tasks', '#page h1'); await p.waitForFunction(() => /^Inbox/.test(document.querySelector('#page h1')?.innerText || '') && /The insert broke/.test(document.querySelector('#page').innerText), null, { timeout: 15000 }).then(() => ok(true, `${at}: the inbox has it, with its reason`), async () => ok(false, `${at}: the inbox has it`, (await text('#page')).slice(0, 600)));
      await go('#/orders/work', '.sw-row'); await p.click(btn('clear', 1)); ok(await said(/Stop cleared/) && !/The insert broke/.test(await text('#page')), `${at}: cleared, it goes on where it was`);
      await go('#/tasks', '#page h1'); await p.waitForTimeout(700); ok(!/The insert broke/.test(await text('#page')), `${at}: and leaves the inbox`);

      // The next version keeps the step as it was, though the part's route has changed since.
      await go('#/orders/plan', '#plRelease'); ok(await p.locator(`[data-plpick="${o.job}"]`).isDisabled(), `${at}: an order with work reported can't be left out of the next version`);
      await p.click('#plRelease'); await p.click('dialog.askdlg button[value="yes"]'); await p.waitForFunction(() => /^Version 2/.test(document.querySelector('.plead').innerText)); const k = await kept();
      ok(JSON.stringify(k.plans[0].orders.find(x => x.job === o.job).steps) === JSON.stringify(o.steps) && k.work.length > 4, `${at}: version 2 has its steps as they were, and what was reported stays`);

      // One place at a time, and finished.
      const st = o.steps[0].station; await go('#/orders/work', '.sw-row'); if (await p.locator('#swAt').count()) { await p.selectOption('#swAt', st); await p.waitForFunction(() => document.querySelectorAll('.od-body h2').length === 1); ok(await p.locator('.od-body h2').count() === 1 && (await p.url()).includes('#/orders/work/'), `${at}: one place at a time, at an address of its own`); }
      await p.click(btn('done', 1)); const over = await said(/Step finished/);
      if (await p.locator(btn('pass', 1)).count()) { await p.click(btn('pass', 1)); for (const f of await p.locator('#swForm select').all()) await f.selectOption('yes'); for (const f of await p.locator('#swForm input').all()) { const [lo, hi] = (await f.locator('xpath=../span').innerText()).match(/[\d.]+/g).map(Number); await f.fill(String((lo + hi) / 2)); } await p.click('#swForm [type=submit]'); await p.waitForSelector(btn('reopen', 1), { state: 'attached' }); }   // its instruction has checks
      ok(over && await p.locator(btn('reopen', 1)).count() === 1, `${at}: a step is reported finished, and can be opened again`);
      const jobs = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('halberd.demo.jobs.')).map(([, v]) => v).join()); ok(!/"finished"/.test(jobs), `${at}: which marks no order finished`);
      await looks('one place'); await p.reload(); await p.waitForSelector(btn('reopen', 1), { timeout: 30000, state: 'attached' }); ok(true, `${at}: it is there after a reload`);
    } catch (e) { ok(false, `${at}: went to the end`, `${e.message.split('\n').slice(0, 3).join(' ')} | ${p.url().split('#')[1]} | ${(await p.locator('#page').innerText().catch(() => '')).slice(0, 300).replace(/\s+/g, ' ')}`); }
    ok(!errs.length, `${at}: nothing went wrong in the page`, errs.join(' | ')); await c.close();
  }));
  await b.close(); console.log(bad ? `stepwork: ${bad} failed` : 'stepwork: all fine'); process.exit(bad ? 1 : 0);
})();
