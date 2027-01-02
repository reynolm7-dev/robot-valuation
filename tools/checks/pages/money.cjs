// Money: budgets and invoices (Profit), and a job's five figures side by side (its Costs tab). A budget waits for a yes, never changes once it has one, and
// warns when it is over; a supplier's invoice is set beside what came; hours typed at a step and goods bought for a job reach that job's costs; and what is
// not known is never 0. In every demo at 1440, and at 390, one of them dark. Given a folder as the second argument, saves pictures there.
const { chromium } = require('playwright');
const BASE = process.argv[2], SHOTS = process.argv[3], SCALE = +process.env.SCALE || 1;
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  await Promise.all([[1440, '1'], [390, '1', true], [1440, 'packing'], [1440, 'welding'], [1440, 'mixed', true]].map(async ([width, demo, dark]) => {
    const c = await b.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: SCALE }), p = await c.newPage(), errs = [], at = `${width} ${demo}`, full = demo === '1';
    p.setDefaultTimeout(12000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await c.addInitScript(d => { localStorage.setItem('halberd-tour', 'done'); if (d) localStorage.setItem('assay-theme', 'vault'); }, !!dark);
    const text = () => p.locator('#page').innerText(), lead = () => p.locator('#page .plead').innerText(), go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); }, yes = () => p.click('dialog.askdlg button[value="yes"]');
    const until = (re, what) => p.waitForFunction(([s, f]) => new RegExp(s, f).test(document.body.innerText), [re.source, re.flags], { timeout: 8000 }).then(() => ok(true, `${at}: ${what}`), async () => ok(false, `${at}: ${what}`, (await p.evaluate(() => document.body.innerText)).slice(0, 1500)));
    const looks = async what => { await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, w: document.documentElement.scrollWidth, bare: document.querySelectorAll('#page button:not([type])').length, solid: [...document.querySelectorAll('#page button:not(.secondary):not(.quiet):not(.linkbtn):not(.qtip), #page a.btn:not(.secondary)')].filter(x => x.checkVisibility()).map(x => x.innerText), nums: /NaN|undefined|null|€−/.test(document.querySelector('#page').innerText) }));
      ok(s.h === 1 && s.w <= width && s.solid.length <= 1 && !s.nums && !s.bare, `${at}: ${what} has one heading, fits, and has one main button at most`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}-${demo}.png`, fullPage: true }); };
    const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    try {
      await p.goto(`${BASE}app/?demo=${demo}#/profit/budgets`); await p.waitForSelector('#bgNew', { timeout: 30000 }); await looks('budgets');
      ok(/(One budget is|Two budgets are) over/.test(await lead()) && /(Outside work|Other) €[\d.,]+ over/.test(await text()), `${at}: it says which budgets are over, and on what`, await text());
      if (width < 700) { const r = await p.locator('#page .subnav a[aria-current]').boundingBox(); ok(r.x >= 0 && r.x + r.width <= width + 1, `${at}: the tab in use is in view`, JSON.stringify(r)); }
      const month = await p.locator('#page a[href*="month."]').first().getAttribute('href'); await go(month, '#bgAsk'); await looks('the budget of a month');
      const rows = await p.$$eval('#page table tbody tr', t => t.map(r => [...r.cells].slice(1, 3).map(x => +x.innerText.replace(/[^\d.]/g, '') || 0))), all = rows.pop();
      ok([0, 1].every(k => Math.abs(rows.reduce((n, r) => n + r[k], 0) - all[k]) < 0.005), `${at}: the kinds of cost come to the total, to the cent`, JSON.stringify([rows, all]));
      await go('#/profit/invoices', 'a[href="#/profit/invoices/new"]'); await looks('invoices');
      ok(/One order was billed for something other than what came/.test(await lead()) && /more was billed than has come/.test(await text()), `${at}: an invoice for more than came is the first thing on the page`, await text());
      const jobs = (await p.evaluate(async () => (await import('./app.js')).state.data.settings.jobs)), made = await p.$$eval('#page a[href^="#/job/"]', x => x[0].getAttribute('href')); await go(made, '.jb-margin'); await looks('the costs of a job');
      ok(/Actual/.test(await text()) && (!full || /is €[\d.,]+ over its budget/.test(await text())) && !/Quoted\s+Budget/.test(await p.locator('#page thead').first().innerText()), `${at}: a job that came from no quote has no Quoted column, and says it is over its budget`, await text());
      if (!full) return;

      // A budget, from nothing to a second version.
      await go('#/profit/budgets', '#bgNew'); const job = await p.locator('#bgNew [name=job]').inputValue(), name = jobs.find(j => j.id === job).name; await p.click('#bgNew [type=submit]'); await p.waitForSelector('#bgForm');
      for (const i of await p.locator('#bgForm input').all()) await i.fill(''); await p.click('#bgForm [type=submit]'); await until(/Not saved: /, 'a budget with no amount is refused');
      await p.fill('#bgForm [name=material]', '1000.10'); await p.fill('#bgForm [name=machine]', '200.20'); ok(/€1,200\.30 in all/.test(await p.locator('[data-sum]').innerText()), `${at}: the total is added as you type`); await p.click('#bgForm [type=submit]'); await p.waitForSelector('#bgYes');
      ok(/once an owner or a manager has approved it/.test(await lead()) && /Not budgeted|€1,200\.30/.test(await text()), `${at}: it holds only once approved`, await text()); await looks('a budget that waits');
      await go('#/approvals', '#page h1'); await until(/A budget waits for a yes/, 'Approvals lists it'); await p.locator('#page a[href*="budgets/job."]').first().click(); await p.click('#bgYes'); await yes(); await p.waitForSelector('#bgAsk');
      ok(/Version 1, approved by You/.test(await text()) && /who also wrote it/.test(await text()) && !await p.locator('#bgForm').count(), `${at}: approved, it says by whom and can't be typed over`, await text());
      await p.click('#bgAsk'); await p.fill('#bgForm [name=material]', '1100'); await p.click('#bgForm [type=submit]'); await until(/Not saved: .*why/i, 'a change with no reason is refused'); await p.fill('#bgForm [name=why]', 'A dearer bar'); await p.click('#bgForm [type=submit]'); await p.waitForSelector('#bgBack');
      ok(/€1,300\.20 in place of €1,200\.30/.test(await lead()) && (await text()).includes('The version before it holds'), `${at}: the new version stands beside the old one until it has its yes`, await text()); await looks('a new version that waits');
      await p.click('#bgBack'); await p.waitForSelector('#bgAsk'); ok(/Version 1, approved/.test(await text()), `${at}: taken back, the first version holds`);
      await p.click('#bgAsk'); await p.fill('#bgForm [name=material]', '1100'); await p.fill('#bgForm [name=why]', 'A dearer bar'); await p.click('#bgForm [type=submit]'); await p.click('#bgYes'); await yes(); await p.waitForSelector('#bgAsk'); await p.locator('#page summary').click();
      ok(/Version 2, approved/.test(await text()) && /Version 1, €1,200\.30/.test(await text()), `${at}: the second version is approved, and the first is kept as it was`, await text());

      // Invoices.
      await go('#/profit/invoices/new', '#ivForm'); await looks('adding an invoice'); const put = async o => { for (const [k, v] of Object.entries(o)) await p.fill(`#ivForm [name=${k}]`, v); }, send = () => p.click('#ivForm [type=submit]');
      await send(); await until(/Not saved: /, 'an empty invoice is refused'); await p.selectOption('#ivForm [name=job]', job); await p.selectOption('#ivForm [name=kind]', 'outside'); await put({ party: 'Plating <b>Ltd</b>', number: 'P-9', date: day(-4), due: day(-3), net: '100', vat: '23', cur: 'GBP', rate: '' });
      await send(); await until(/Not saved: .*(rate|euro)/i, 'one in another currency needs its rate'); await put({ rate: '1.15', rateOn: day(-4) }); await send(); await p.waitForSelector('a[href="#/profit/invoices/new"]');
      ok(/€115\.00/.test(await text()) && /GBP 100\.00 at 1\.15/.test(await text()) && /Past its day/.test(await text()) && /Plating <b>Ltd<\/b>/.test(await text()), `${at}: it is kept with its rate, past its day, and what was typed stays text`, await text());
      await go('#/profit/invoices/new', '#ivForm'); await put({ party: 'plating <b>ltd</b>', number: 'P-9', date: day(-2), net: '5' }); await send(); await until(/Not saved: /, 'the same number from the same supplier is refused'); await go('#/profit/invoices', '[data-paid]');
      const mine = p.locator('#page tr', { hasText: 'P-9' }); await mine.locator('[data-paid]').click(); await until(/Marked paid, today/, 'it can be marked paid'); await mine.locator('a').first().click(); await p.waitForSelector('#ivBack'); ok(/can’t be changed/.test(await text()), `${at}: paid, it can't be changed`); await looks('a paid invoice'); await p.click('#ivBack'); await p.waitForSelector('#ivForm');
      await p.click('#ivGone'); await yes(); await p.waitForSelector('a[href="#/profit/invoices/new"]'); ok(!/P-9/.test(await text()), `${at}: and it can be taken off the list`);
      await p.click('[data-accept] button'); await until(/Say why the difference is right/, 'a difference is not accepted without a reason'); await p.fill('[data-accept] [name=why]', 'They send the rest free'); await p.click('[data-accept] button'); await until(/No invoice is past its day, and what suppliers billed matches|Saved\./, 'with one, it is'); ok(!await p.locator('[data-accept]').count() && await p.locator('summary', { hasText: 'Differences that were accepted (1)' }).count() === 1, `${at}: and it is kept with the reason`, await text());

      // A quote, budget, plan, goods on order and real costs for one job: five columns, each with its own source. The quote is put in the browser's store as an accepted one.
      const id = made.match(/job\/([^/]+)/)[1]; await p.evaluate(async ([id, t]) => { const S = 'halberd.demo.', find = k => Object.keys(localStorage).find(x => x.startsWith(S + k + '.')), { state } = await import('./app.js'), f = state.data.factory || 'shop', job = state.data.settings.jobs.find(j => j.id === id);
        const body = { customer: job.customer, name: job.name, qty: +job.qty, each: 380, cur: 'EUR', lines: [['material', 700000], ['machine', 100000], ['labour', 200000], ['overhead', 150000]].map(([kind, cents]) => ({ kind, cents, source: 'Typed for the check', basis: 'typed', perOrder: true })), drawing: 'D-1', valid: null, delivery: null };
        localStorage.setItem(find('quotes') || `${S}quotes.${f}`, JSON.stringify([...JSON.parse(localStorage.getItem(find('quotes')) || '[]'), { id: 'chk', number: 77, version: 1, state: 'accepted', rev: 1, versions: [{ version: 1, body, at: t, by: 'You' }], events: [{ state: 'accepted', version: 1, at: t, by: 'You' }] }]));
        localStorage.setItem(find('jobs') || `${S}jobs.${f}`, JSON.stringify(state.data.settings.jobs.map(j => j.id === id ? { ...j, quote: { id: 'chk', number: 77, version: 1 } } : j))); }, [id, Date.now() / 1000 - 30 * 86400]);
      await p.reload(); await go(made, '.jb-margin'); await looks('the costs of a job from a quote'); const t = await text();
      ok(/Quote 77, version 1, accepted/.test(t) && /€7,000\.00/.test(t) && /€11,500\.00/.test(t), `${at}: what was quoted is beside what it cost, with the quote it is from`, t);
      const cells = await p.$$eval('#page table', x => [...x[0].rows].map(r => [...r.cells].map(d => d.innerText.trim()))), eur = s => +(s || '').replace(/[^\d.]/g, ''), col = cells[0].indexOf('Actual'), body = cells.slice(1); ok(cells[0].join() === 'Cost,Quoted,Budget,Actual', `${at}: a column with nothing in it is not drawn`, cells[0].join());
      ok(Math.abs(body.slice(0, -1).reduce((n, r) => n + eur(r[col]), 0) - eur(body.at(-1)[col])) < 0.02, `${at}: the actual costs come to their total`, JSON.stringify(body));
      ok(/(was|were) furthest from the quote/.test(t), `${at}: and the largest difference is named for the next quote`, t); await p.click('#jobAgain'); await p.waitForSelector('#quForm'); ok(await p.inputValue('#quForm [name=name]') === jobs.find(j => j.id === id).name && /than quoted/.test(await p.$$eval('#quForm input, #quForm textarea', x => x.map(i => i.value).join(' '))), `${at}: a new quote starts from it`);

      // Goods for a job, and hours at its step.
      await go('#/stock/buying', 'details:has([data-change])'); const po = p.locator('li:has([data-change]), tr:has([data-change])').filter({ has: p.locator('[data-change] [name=job]') }).first();
      await po.locator('summary').first().click(); await po.locator('[data-change] [name=job]').selectOption(job); await po.locator('[data-change] [type=submit]').click(); await until(new RegExp(`For ${name}`), 'an order to a supplier can say which job it is for');
      await go(`#/job/${job}/costs`, '.jb-margin'); ok(/Committed/.test(await p.locator('#page thead').first().innerText()) && /still to come/.test(await text()), `${at}: and it is committed on that job, and on no other column`, await text()); await looks('the costs of a job with goods on order');
      await go('#/orders/plan', '#plRelease'); for (const k of await p.$$eval('[data-plpick]:not(:checked)', x => x.map(i => i.dataset.plpick))) await p.check(`[data-plpick="${k}"]`); await p.click('#plRelease'); await yes(); await p.waitForSelector('#plNow');
      await go('#/orders/work', '[data-sw="start"]'); const start = p.locator('[data-sw="start"]').first(); await start.click(); await until(/Started\./, 'a step starts'); await p.locator('[data-sw="hours"]').first().click(); await p.fill('#swForm [name=hours]', ''); await p.click('#swForm [type=submit]'); await until(/Not kept: /, 'no hours is refused, not kept as 0');
      await p.fill('#swForm [name=hours]', '2.5'); await p.click('#swForm [type=submit]'); await until(/Hours saved/, 'the hours are saved'); ok(/2\.5 hours of people’s time/.test(await text()), `${at}: and shown at the step`);
      await go(`#/job/${job}/costs`, '.jb-margin'); ok(/Planned/.test(await p.locator('#page thead').first().innerText()) && /Version 1 of the released plan/.test(await text()), `${at}: a released plan gives the planned costs`, await text()); await looks('the costs of a job with a plan');
    } catch (e) { ok(false, `${at}: ran to the end`, e.message.slice(0, 600)); } finally { ok(!errs.length, `${at}: no errors`, errs.join(' | ')); await c.close(); }
  }));
  await b.close(); console.log(bad ? `${bad} FAILED` : 'money: all fine'); process.exit(bad ? 1 : 0);
})();
