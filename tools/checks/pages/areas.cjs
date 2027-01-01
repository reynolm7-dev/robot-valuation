// The newer areas in the one inbox: in every demo the menu, Overview, Today and Tasks give one number once the areas are in, and
// it holds what each area's own page says needs someone; a task takes an item over and putting it back returns it; a page someone is on
// keeps its place when they arrive; and a real site whose database holds no records is not asked for any and shows no examples.
const { show } = require('../inbox-row.cjs'); const { chromium } = require('playwright');
const { STAGES, signIn } = require('../trial-backend.cjs');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const inboxSays = p => p.evaluate(() => document.querySelector('#page [data-inbox]')?.dataset.inbox || '');
const sum = s => [...s.matchAll(/\d+/g)].reduce((n, m) => n + +m[0], 0);
const items = p => p.evaluate(() => [...document.querySelectorAll('#page .ib-row')].filter(x => !x.closest('[aria-labelledby=wkRecent]')).map(x => x.dataset.item));
const holdAreas = async p => { let go; const held = new Promise(r => { go = r; }); await p.route(/\/areas-[A-Z0-9]+\.js/, async r => { await held; await r.continue(); }); return go; };
(async () => {
  const b = await chromium.launch();
  const open = async (width = 1440) => { const c = await b.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' && /^[A-Z][a-z]+: /.test(m.text())) errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    return { c, p, errs, go: async (hash, wait) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(wait, { timeout: 15000 }); } }; };

  for (const demo of ['1', 'packing', 'welding', 'mixed']) {
    const { c, p, errs, go } = await open(), t = `${demo === '1' ? 'shop' : demo}:`;
    await p.goto(`${BASE}app/?demo=${demo}#/tasks`); await p.waitForSelector('.wk-row[data-item^="quality:"]', { timeout: 20000 });
    const tasks = await inboxSays(p), list = await items(p), badge = await p.textContent('#railTasksN');
    ok(+badge === sum(tasks), `${t} the menu's count is Tasks' own`, `${badge} for ${tasks}`);
    ok(new Set(list).size === list.length, `${t} nothing is listed twice`);
    let dones = 0; for (const row of await p.locator('.ib-row:is([data-item^="quality:"], [data-item^="stock:"])').all()) dones += await (await show(p, row)).locator('[data-settle]').count(); ok(dones === 0, `${t} no Done on an area's item`);
    await go('#/overview', '#ovMargin .nycount'); const over = await inboxSays(p);
    await go('#/today', '.todo'); const today = await inboxSays(p);
    ok(over === tasks && today === tasks, `${t} Overview and Today give the same count as Tasks, ${tasks}`, `${over} / ${today}`);
    await go('#/quality', '.ql-needs'); const own = await p.locator('.ql-needs li').count(), has = list.filter(i => i.startsWith('quality:')).length;
    ok(own === has, `${t} what Quality says needs you is in the inbox`, `${own} there, ${has} here`);
    ok(!errs.length, `${t} no console errors`, errs[0]);
    await c.close();
  }

  { const { c, p, errs, go } = await open(390);
    await p.goto(`${BASE}app/?demo=1#/approvals`); await p.waitForSelector('.ap-list [data-item^="stock:approve:"]', { timeout: 20000 });
    ok(await p.locator('.ap-list [data-item^="stock:approve:"] a.nstep').innerText() === 'Open Materials', 'Approvals lists a purchase request and leads to Materials', await p.locator('.ap-list [data-item^="stock:approve:"]').first().innerText());
    await go('#/tasks', '#wkAction'); await p.waitForFunction(() => !document.querySelector('#page [data-redraw], #page [data-sofar]'));
    const was = sum(await inboxSays(p)), row = '.ib-row[data-item="people:review:20235300102"]', ana = '.wk-grp:has(#wkProgress) .ib-row:has-text("With Ana")';
    const full = await show(p, row); await full.locator('.wk-approve summary').click(); await full.locator('[name=owner]').fill('Ana'); await full.locator('.wk-approve [type=submit]').click(); await p.waitForSelector(ana);
    ok(sum(await inboxSays(p)) === was - 1 && await p.locator(row).count() === 0, 'a task takes the item out of what needs someone', await inboxSays(p));
    ok(/Risk assessment/.test(await p.locator(ana).innerText()), 'it is under In progress, with who has it');
    await (await show(p, ana)).locator('[data-back]').click(); await p.waitForSelector(row);
    ok(sum(await inboxSays(p)) === was, 'Put back brings it back');
    ok(!errs.length, 'no console errors at 390', errs[0]);
    await c.close(); }

  // The areas' code is held back until the page has been scrolled and the focus set, however soon the app asks for it.
  { const { c, p } = await open(), arrive = await holdAreas(p);
    await p.addInitScript(() => { window.drawn = 0; addEventListener('DOMContentLoaded', () => new MutationObserver(l => { if (l.some(m => m.target.id === 'page' && [...m.addedNodes].some(n => n.querySelector?.('#ovMargin') || n.id === 'ovMargin'))) window.drawn++; }).observe(document.getElementById('page'), { childList: true })); });
    await p.goto(`${BASE}app/?demo=1#/overview`); await p.waitForSelector('#ovMargin .nycount'); await p.waitForTimeout(1500);
    const first = sum(await inboxSays(p)), had = await p.evaluate(() => window.drawn); await p.focus('#wsSwitch'); await p.evaluate(() => scrollTo(0, 150)); const y = await p.evaluate(() => scrollY); arrive();
    await p.waitForFunction(n => +(document.querySelector('#page [data-inbox]')?.dataset.inbox.match(/\d+/g) || []).reduce((a, x) => a + +x, 0) > n, first, { timeout: 20000 });
    const now = await p.evaluate(() => ({ y: scrollY, at: document.activeElement.id, drawn: window.drawn }));
    ok(now.y === y && now.at === 'wsSwitch', 'Overview keeps its place and the focus when the areas arrive', JSON.stringify({ y, ...now }));
    ok(now.drawn === had + 1, 'it is drawn once more, not twice', `${had} then ${now.drawn}`);
    // Worked out again from nothing, as after a save: the page can't feel it.
    const ms = await p.evaluate(async () => { const at = performance.getEntriesByType('resource').map(r => r.name).find(n => /\/areas-[A-Z0-9]+\.js/.test(n)), m = await import(at), t = [];
      for (const n of performance.getEntriesByType('resource').map(r => r.name).filter(n => /\/needs-/.test(n))) { const a = await import(n), own = []; for (let k = 0; k < 7; k++) { const s = performance.now(); a.needs(() => ({ action: [], review: [], approval: [], hand: [] })); own.push(performance.now() - s); } t.push(own.sort((x, z) => x - z)[3]); }
      const s = performance.now(); m.areaItems({ suggestions: [{ key: 'x' }], skip: [], issues: [], work: [], now: 0 }); return [t.reduce((n, x) => n + x, 0), performance.now() - s]; });
    ok(ms[0] < 30, `every area worked out from nothing takes ${ms[0].toFixed(1)} ms`); ok(ms[1] < 5, `and after a task is saved ${ms[1].toFixed(1)} ms`);
    await c.close(); }

  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage(), asked = [];
    p.on('request', r => { if (/monitor_(read|list|save)_record/.test(r.url())) asked.push(r.url()); });
    await signIn(c, await STAGES.settled());
    await p.goto(`${BASE}app/#/tasks`); await p.waitForSelector('#wkAction', { timeout: 20000 });
    await p.waitForFunction(() => performance.getEntriesByType('resource').some(r => /\/areas-/.test(r.name)), null, { timeout: 20000 }); await p.waitForTimeout(1500);
    const list = await items(p);
    if (process.env.HALBERD_KEEPS === '1') ok(asked.length > 0, 'a real site that keeps records is asked for them'); else ok(!asked.length, 'a real site without records is not asked for them', asked[0]);
    ok(!list.some(i => /^(stock|quality|people|approvals):|demo/.test(i)), 'and shows no example', list.join());
    ok(await p.evaluate(() => performance.getEntriesByType('resource').every(r => !/\/examples-/.test(r.name))), 'nor loads the examples');
    console.log(`     it lists: ${list.join(', ') || 'nothing'}`);
    await c.close(); }
  // A real site where the findings record is asked for only when the inbox is counted: what someone typed by then stays.
  { const kept = async (stage, hash, field) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage(); if (stage) await signIn(c, await STAGES[stage]()); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
      await p.goto(`${BASE}app/${stage ? '' : '?demo=1'}${hash}`); await p.waitForSelector(field, { state: 'attached', timeout: 20000 });
      await p.evaluate(s => { for (let e = document.querySelector(s); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }, field);
      await p.fill(field, 'Typed words'); await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(8000);
      const now = await p.inputValue(field).catch(() => '(gone)'); ok(now === 'Typed words', `${stage || 'demo'} ${hash}: what was typed is still there once the rest has loaded`, now); await c.close(); };
    await Promise.all([kept('answered', '#/jobs', '#jobForm [name=name]'), kept('answered', '#/notes', '#noteForm textarea'), kept('', '#/orders/try', '#odForm [name=name]')]); }

  // What nobody can act on is no item: a robot taken out but still named in Settings, and a finished order that lost money.
  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage(), s = await STAGES.settled(), from = Date.parse(s.hours[0].periodFrom), iso = t => new Date(t).toISOString().slice(0, 16), done = { by: 'Ann', at: Math.floor(from / 1000) + 9 * 86400 };
    s.settings = { ...s.settings, eurPerPart: 0.01, robots: { ...s.settings.robots, 20190000001: { name: 'Old Cell 9' } }, jobs: [{ id: 'j-old', name: 'Old brackets', qty: 300, robot: '20225300417', start: iso(from + 5 * 864e5), due: iso(from + 9 * 864e5).slice(0, 10), finished: done, sent: done }] };
    await signIn(c, s); await p.goto(`${BASE}app/#/tasks`); await p.waitForSelector('#page h1', { timeout: 20000 }); await p.waitForTimeout(4000);
    const list = await items(p); ok(!list.some(i => /20190000001|j-old/.test(i)), 'a robot taken out and a finished order are not items', list.join());
    await p.evaluate(() => { location.hash = '#/readers'; }); await p.waitForFunction(() => /Old Cell 9/.test(document.getElementById('page').textContent), null, { timeout: 15000 }).catch(() => {}); ok(/Old Cell 9/.test(await p.textContent('#page')), 'Readers still lists the robot'); await c.close(); }

  // The keyboard's place in the list and on the floor, when the areas arrive.
  { const { c, p } = await open(), arrive = await holdAreas(p); await p.goto(`${BASE}app/?demo=1#/overview`); await p.waitForSelector('.nylist .nyi'); await p.waitForTimeout(1200);
    const was = await p.evaluate(() => { const x = document.querySelectorAll('.nylist a, .nylist button')[1]; x.focus(); return x.textContent; }), n = sum(await inboxSays(p)); arrive();
    await p.waitForFunction(k => +(document.querySelector('#page [data-inbox]')?.dataset.inbox.match(/\d+/g) || []).reduce((a, x) => a + +x, 0) > k, n, { timeout: 20000 }); await p.waitForTimeout(300);
    const at = await p.evaluate(() => document.activeElement.textContent); ok(at === was, 'a row someone is on keeps the focus', at.slice(0, 60)); await c.close(); }
  await b.close(); console.log(bad ? `${bad} failed` : 'All good'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
