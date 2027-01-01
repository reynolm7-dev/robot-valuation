// The plan (Orders > Plan) and stock promised to orders: a version is released with the material it holds, what changes after is said and
// changes nothing by itself, the same stock is never promised twice, and an order
// taken off the list frees its stock. In every demo at 1440, and at 390. Given a folder as the second argument, saves pictures there.
const { viaMenu } = require('../inbox-row.cjs'); const { chromium } = require('playwright');
const BASE = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  await Promise.all([[1440, '1'], [390, '1'], [1440, 'packing'], [1440, 'welding'], [1440, 'mixed']].map(async ([width, demo]) => {
    const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = [], at = `${width} ${demo}`;
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); };
    const text = sel => p.locator(sel).first().innerText(), kept = () => p.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('halberd.demo.plan.'))?.[1] || '{"plans":[],"promises":[]}'));
    const looks = async what => { const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, w: document.documentElement.scrollWidth, solid: [...document.querySelectorAll('#page button:not(.secondary):not(.quiet):not(.linkbtn):not(.qtip):not(.danger)')].filter(x => x.offsetParent && !x.closest('.seg')).length }));
      ok(s.h === 1 && s.w <= width && s.solid <= 1, `${at}: ${what} has one heading, fits, and has one main button at most`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}-${demo}.png`, fullPage: true }); };
    const release = async () => { await p.click('#plRelease'); await p.click('dialog.askdlg button[value="yes"]'); };

    await p.goto(`${BASE}app/?demo=${demo}#/orders`); await p.waitForSelector('.od-tabs', { timeout: 30000 });
    await viaMenu(p, 'orders/plan'); await p.waitForSelector('#plRelease');
    ok(/No plan has been released yet/.test(await text('.plead')), `${at}: it says none is released`);
    const rows = await p.$$eval('[data-plpick]', x => x.map(i => ({ id: i.dataset.plpick, on: i.checked, says: i.closest('tr').innerText })));
    ok(!/Not known/.test(rows[0].says) && rows.length === 3 && rows.some(r => /Short:/.test(r.says)) && rows.every(r => !/Short:|Not known/.test(r.says) || !r.on || r.id === rows[0].id), `${at}: what is short is said, and left out`, JSON.stringify(rows));
    await looks('before a release');
    // Real dates: no order is without a date or a reason, the booked service shows, and a closed day moves the dates and comes off again.
    const dates = () => p.$$eval('[data-plpick]', x => x.map(i => i.closest('tr').querySelectorAll('td')[2].innerText.replace(/\s+/g, ' ').trim())), before = await dates();
    ok(before.every(d => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) /.test(d) || /^No date yet .+/.test(d)) && before.some(d => /still to be ordered/.test(d)) && before.some(d => /closed for one day \(Service\)/.test(d)), `${at}: every order has its date or what stops it`, JSON.stringify(before));
    ok(await p.locator('[data-unshut]').count() === 1 && !(await kept()).plans.length, `${at}: the booked service is listed`);
    await p.click('#plShutAdd'); await p.click('#plShutForm [type=submit]'); ok(/first day/.test(await text('#plShutForm .fderr')), `${at}: a closed day needs its first day`);
    const soon = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); await p.fill('#plShutForm [name=from]', soon(0)); await p.fill('#plShutForm [name=to]', soon(8)); await p.selectOption('#plShutForm [name=why]', 'Holiday'); await p.click('#plShutForm [type=submit]');
    await p.waitForFunction(() => document.querySelectorAll('[data-unshut]').length === 2); const shut = await dates(); ok(shut.some((d, i) => d !== before[i] && /The site is closed for .* \(Holiday\)/.test(d)), `${at}: a closed week moves the dates and says why`, JSON.stringify(shut)); await looks('closed days');
    await p.locator('[data-unshut]').first().click(); await p.click('dialog.askdlg button[value="yes"]'); await p.waitForFunction(() => document.querySelectorAll('[data-unshut]').length === 1); ok(JSON.stringify(await dates()) === JSON.stringify(before), `${at}: taken off, the dates are as they were`, JSON.stringify(await dates()));
    // UX-PL-5: who can run each order on the day it starts. Training that has run out, or that nobody wrote down, is not offered.
    const crew = () => p.$$eval('[data-crew]', l => l.map(e => e.innerText.replace(/\s+/g, ' '))), had = await crew();
    ok(had.length === rows.length && had.every(t => /Setter, early shift/.test(t)), `${at}: each order says who can run it`, had.join(' | '));
    const people = async change => { await p.evaluate(async fn => { const key = Object.keys(localStorage).find(k => k.startsWith('halberd.demo.records.')) || `halberd.demo.records.${new URLSearchParams(location.search).get('demo').replace(/^1$/, 'shop')}`, all = JSON.parse(localStorage.getItem(key) || '{}');
      const ids = ['demo-p1', 'demo-p2', 'demo-p3', 'demo-p4']; all.person = Object.fromEntries(ids.map(id => [id, null])); if (fn === 'ended') all.person['demo-p1'] = { id: 'demo-p1', name: 'Setter, early shift', rev: 1, by: 'You', at: 1, skills: window.__cells.map(asset => ({ asset, can: ['run'], until: '2020-01-02' })) }; if (fn === 'back') delete all.person; localStorage.setItem(key, JSON.stringify(all)); }, change); await p.reload(); await p.waitForSelector('#plRelease', { timeout: 30000 }); return crew(); };
    const cells = await p.evaluate(() => [...document.querySelectorAll('[data-crew]')].flatMap(e => e.dataset.crew.split(' '))); await p.addInitScript(l => { window.__cells = l; }, cells); await p.evaluate(l => { window.__cells = l; }, cells);
    const ended = await people('ended'); ok(ended.every(t => /Nobody/.test(t) && /ran out on 2 Jan 2020/.test(t) && !/Setter/.test(t)), `${at}: UX-PL-5 someone whose training ran out is not offered, and it says when`, ended.join(' | ')); await looks('training ran out');
    const first = p.locator('[data-plpick]').first(); if (!await first.isChecked()) await first.check(); await p.click('#plRelease'); ok(/Nobody is known to be trained to run/.test(await text('dialog.askdlg')), `${at}: releasing says so first`, await text('dialog.askdlg')); await p.click('dialog.askdlg button[value="no"]');
    const none = await people('none'); ok(none.every(t => /Not known/.test(t)), `${at}: with nobody listed it is not known, never fine`, none.join(' | ')); await people('back');
    await p.click('#plRelease'); await p.click('dialog.askdlg button[value="no"]'); ok((await kept()).plans.length === 0, `${at}: cancelled, nothing is kept`);
    if (!await p.locator('[data-plpick]:checked').count()) await p.locator('[data-plpick]').first().check();
    await release(); await p.waitForSelector('#plNow');
    let k = await kept(); const v1 = k.plans[0];
    ok(v1.version === 1 && k.promises.every(r => r.state === 'held' && r.plan === 1) && /Version 1 was released by .* Nothing has changed since/.test(await text('.plead')), `${at}: version 1 is released and holds its material`, `${JSON.stringify(k).slice(0, 300)} ${await text('.plead')}`);
    ok(/held for it/.test(await text('#page')), `${at}: the list each cell works to says what is held`);
    await p.reload(); await p.waitForSelector('#plNow', { timeout: 30000 }); ok(/^Version 1/.test(await text('.plead')), `${at}: it is there after a reload`);
    await looks('after a release');

    // A second version, with an order whose material is short: what is free is held and no more.
    const add = await p.locator('[data-plpick]:not(:checked)').first().getAttribute('data-plpick'); await p.check(`[data-plpick="${add}"]`);
    await release(); await p.waitForFunction(() => /^Version 2/.test(document.querySelector('.plead').innerText)); k = await kept();
    ok(k.plans.length === 2 && JSON.stringify(k.plans[1]) === JSON.stringify(v1) && k.promises.filter(r => r.state === 'held').every(r => r.plan === 2), `${at}: version 2 replaces the promises, and version 1 is as it was`);

    // Stock: what is promised is not free, and can't be promised again.
    const held = k.promises.find(r => r.state === 'held' && r.job === add) || k.promises.find(r => r.state === 'held');
    await go(`#/stock/item/${held.item}`, '#stProm'); ok(/promised|Promised/.test(await text('#stProm >> xpath=..')) && await p.locator('[data-unpromise]').count() === 1, `${at}: its item says who it is promised to`);
    await looks('an item with a promise');
    await p.click('[data-unpromise]'); await p.waitForSelector('#stPromise'); const free = +/([\d,.]+) .* is free to promise/.exec(await text('#stProm >> xpath=..'))[1].replace(/,/g, '');
    await p.fill('#stPromise [name=qty]', String(free + 1)); await p.click('#stPromise [type=submit]'); await p.waitForSelector('#msg.bad');
    ok(/Not promised: only .* is free/.test(await text('#msg')), `${at}: more than is free is refused, with what is free`, await text('#msg'));
    await p.fill('#stPromise [name=qty]', String(free)); await p.selectOption('#stPromise [name=order]', add); await p.click('#stPromise [type=submit]'); await p.waitForSelector('[data-unpromise]');
    ok(!await p.locator('#stPromise').count(), `${at}: with none free, none can be promised`);
    await go('#/stock', '.st-table'); ok(/promised, 0 /.test(await text('.st-table')), `${at}: the list says promised and free`); await looks('the stock list');

    // Moved to another cell, the plan says so and changes nothing by itself.
    await go('#/orders/plan', '#plRelease'); const tick = p.locator(`[data-plpick="${add}"]`), was = JSON.stringify(await kept()); if (!await tick.isChecked()) await tick.check();
    ok(JSON.stringify(await kept()) === was, `${at}: looking and ticking keeps nothing`);
    await go(`#/job/${add}/planning`, '.od-at'); ok(/In version 2 of the plan/.test(await text('#page')), `${at}: the order says which version it is in`);
    const move = p.locator('[data-odmove]:visible').first();
    if (await move.count()) { await move.click(); await p.click('dialog.askdlg button[value="yes"]'); await p.waitForFunction(() => /Moved .* on the plan/.test(document.querySelector('.toast')?.textContent || ''));
      await go('#/orders/plan', '#plNow'); ok(/changed since/.test(await text('.plead')) && /moved to/.test(await text('#plNext >> xpath=..')) && (await kept()).plans.length === 2, `${at}: a moved order is named, and the released plan is as it was`, await text('.plead')); await looks('a change since'); }
    // Taken off the list, an order keeps no stock.
    await p.evaluate(id => { const key = Object.keys(localStorage).find(x => x.startsWith('halberd.demo.jobs.')); if (key) localStorage.setItem(key, JSON.stringify(JSON.parse(localStorage.getItem(key)).filter(j => j.id !== id))); return !!key; }, add);
    await go('#/orders/plan', '#plNow'); await p.reload(); await p.waitForSelector('#plNow', { timeout: 15000 }); k = await kept();
    if (!await p.locator(`[data-plpick="${add}"]`).count()) ok(k.promises.filter(r => r.job === add).every(r => r.state === 'ended') && /no longer on the list/.test(await text('#page')), `${at}: an order taken off frees its stock, and the plan says it is gone`);
    ok(!errs.length, `${at}: no errors`, errs.join(' | ')); await c.close();
  }));
  await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
