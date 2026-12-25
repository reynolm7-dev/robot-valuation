// The newer areas in the one inbox: in every demo the menu, Overview, Today and Tasks give one number once the areas are in, and
// it holds what each area's own page says needs someone; a task takes an item over and putting it back returns it; a page someone is on
// keeps its place when they arrive; and a real site whose database holds no records is not asked for any and shows no examples.
const { chromium } = require('playwright');
const { STAGES, signIn } = require('../trial-backend.cjs');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const inboxSays = p => p.evaluate(() => document.querySelector('#page [data-inbox]')?.dataset.inbox || '');
const sum = s => [...s.matchAll(/\d+/g)].reduce((n, m) => n + +m[0], 0);
const items = p => p.evaluate(() => [...document.querySelectorAll('#page .wk-row[data-item]')].map(x => x.dataset.item));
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
    ok(await p.locator('.wk-row[data-item^="quality:"] [data-settle], .wk-row[data-item^="stock:"] [data-settle]').count() === 0, `${t} no Done on an area's item`);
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
    ok(await p.locator('.ap-list [data-item^="stock:approve:"] a.nstep').innerText() === 'Open Stock', 'Approvals lists a purchase request and leads to Stock');
    await go('#/tasks', '#wkReview');
    const was = sum(await inboxSays(p)), row = '.wk-row[data-item="people:review:20235300102"]';
    await p.click(`${row} summary`); await p.fill(`${row} [name=owner]`, 'Ana'); await p.click(`${row} [type=submit]`); await p.waitForSelector('.wk-grp:has(#wkOpen) [data-back]');
    ok(sum(await inboxSays(p)) === was - 1 && await p.locator(row).count() === 0, 'a task takes the item out of what needs someone', await inboxSays(p));
    ok(/Risk assessment/.test(await p.locator('.wk-grp:has(#wkOpen)').innerText()), 'it is under Open');
    await p.click('.wk-grp:has(#wkOpen) [data-back]'); await p.waitForSelector(row);
    ok(sum(await inboxSays(p)) === was, 'Put back brings it back');
    ok(!errs.length, 'no console errors at 390', errs[0]);
    await c.close(); }

  { const { c, p } = await open();
    await p.addInitScript(() => { window.drawn = 0; addEventListener('DOMContentLoaded', () => new MutationObserver(l => { if (l.some(m => m.target.id === 'page' && [...m.addedNodes].some(n => n.querySelector?.('#ovMargin') || n.id === 'ovMargin'))) window.drawn++; }).observe(document.getElementById('page'), { childList: true })); });
    await p.goto(`${BASE}app/?demo=1#/overview`); await p.waitForSelector('#ovMargin .nycount'); await p.waitForTimeout(1500);
    const first = sum(await inboxSays(p)), had = await p.evaluate(() => window.drawn); await p.focus('#themeBtn'); await p.evaluate(() => scrollTo(0, 150)); const y = await p.evaluate(() => scrollY);
    await p.waitForFunction(n => +(document.querySelector('#page [data-inbox]')?.dataset.inbox.match(/\d+/g) || []).reduce((a, x) => a + +x, 0) > n, first, { timeout: 20000 });
    const now = await p.evaluate(() => ({ y: scrollY, at: document.activeElement.id, drawn: window.drawn }));
    ok(now.y === y && now.at === 'themeBtn', 'Overview keeps its place and the focus when the areas arrive', JSON.stringify({ y, ...now }));
    ok(now.drawn === had + 1, 'it is drawn once more, not twice', `${had} then ${now.drawn}`);
    // Worked out again from nothing, as after a save: the page can't feel it.
    const ms = await p.evaluate(async () => { const at = performance.getEntriesByType('resource').map(r => r.name).find(n => /\/areas-[A-Z0-9]+\.js/.test(n)), m = await import(at), t = [];
      for (const n of performance.getEntriesByType('resource').map(r => r.name).filter(n => /\/needs-/.test(n))) { const a = await import(n), own = []; for (let k = 0; k < 7; k++) { const s = performance.now(); a.needs(() => ({ action: [], review: [], approval: [], hand: [] })); own.push(performance.now() - s); } t.push(own.sort((x, z) => x - z)[3]); }
      const s = performance.now(); m.areaItems({ suggestions: [{ key: 'x' }], skip: [], issues: [], work: [], now: 0 }); return [t.reduce((n, x) => n + x, 0), performance.now() - s]; });
    ok(ms[0] < 30, `every area worked out from nothing takes ${ms[0].toFixed(1)} ms`); ok(ms[1] < 5, `and after a task is saved ${ms[1].toFixed(1)} ms`);
    await c.close(); }

  { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage(), asked = [];
    p.on('request', r => { if (/monitor_(list|save)_record/.test(r.url())) asked.push(r.url()); });
    await signIn(c, await STAGES.settled());
    await p.goto(`${BASE}app/#/tasks`); await p.waitForSelector('#wkAction', { timeout: 20000 });
    await p.waitForFunction(() => performance.getEntriesByType('resource').some(r => /\/areas-/.test(r.name)), null, { timeout: 20000 }); await p.waitForTimeout(1500);
    const list = await items(p);
    ok(!asked.length, 'a real site without records is not asked for them', asked[0]);
    ok(!list.some(i => /^(stock|quality|people|approvals):|demo/.test(i)), 'and shows no example', list.join());
    ok(await p.evaluate(() => performance.getEntriesByType('resource').every(r => !/\/examples-/.test(r.name))), 'nor loads the examples');
    console.log(`     it lists: ${list.join(', ') || 'nothing'}`);
    await c.close(); }
  await b.close(); console.log(bad ? `${bad} failed` : 'All good'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
