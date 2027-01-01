// What someone sees in their first minute: the count in the menu never changes under them, a robot opens its own record from
// anywhere, a phone shows the machines on Fleet's first screen, Approvals and Tasks count the same, and each money page names
// the others. usage: node tools/checks/pages/first-look.cjs http://127.0.0.1:8130/
const { chromium } = require('playwright');
const L = process.argv[2] || 'http://127.0.0.1:8130/', ROBOT = '20235300101';
let bad = 0; const ok = (yes, what, saw = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes ? '' : ` ${saw}`}`); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async (at, width = 1440, height = 900) => { const p = await (await b.newContext({ viewport: { width, height }, locale: 'en-IE' })).newPage();
    p.setDefaultTimeout(12000); p.setDefaultNavigationTimeout(20000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    // Every number the menu shows is written down from the first moment, so one that is shown for a blink counts too.
    await p.addInitScript(() => { localStorage.setItem('halberd-tour', 'done'); window.menu = [];
      new MutationObserver(() => { const n = document.getElementById('railTasksN'); if (n && !n.hidden && n.textContent && n.textContent !== window.menu.at(-1)) window.menu.push(n.textContent); }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); });
    await p.goto(`${L}app/${at}`); await p.waitForSelector('#page h1'); return p; };
  const go = async (p, h) => { await p.evaluate(x => { document.querySelector('#page h1')?.remove(); location.hash = x; }, h); await p.waitForSelector('#page h1'); await p.waitForTimeout(300); };
  const counted = p => p.waitForFunction(() => !document.getElementById('railTasksN').hidden && !document.querySelector('[data-sofar]'));

  await Promise.all([['1', 'overview'], ['1', 'tasks'], ['1', 'today'], ['mixed', 'fleet'], ['packing', 'overview']].map(async ([demo, h]) => {
    const p = await open(`?demo=${demo}#/${h}`); await counted(p); await p.waitForTimeout(2500);
    const seen = await p.evaluate(() => window.menu); ok(seen.length === 1, `${demo} ${h}: the menu gives one number, once it is whole`, seen.join(' then '));
    const said = await p.evaluate(() => document.querySelector('#page [data-inbox]')?.dataset.inbox); if (said) ok(said.match(/\d+/g).reduce((n, x) => n + +x, 0) === +seen[0], `${demo} ${h}: and the page says the same`, said);
    await p.context().close(); }));

  const p = await open('?demo=1#/fleet'); await counted(p);
  ok(await p.evaluate(() => document.getElementById('fleetStatus').getBoundingClientRect().top === document.getElementById('fleetSort').getBoundingClientRect().top) && !await p.locator('.flfilter summary').isVisible(), 'on a wide page its filters stand side by side');
  await go(p, `#/robots/${ROBOT}`); ok(await p.evaluate(() => location.hash) === `#/robot/${ROBOT}` && await p.locator('.ws-views').count() === 1, 'a link to a robot opens its record', await p.evaluate(() => location.hash));
  await p.goBack(); await p.waitForSelector('#fleetRows'); ok(true, 'and Back returns to Fleet');
  await go(p, '#/robots'); await p.waitForSelector('#vpanel'); await p.evaluate(x => { location.hash = x; }, `#/robots/${ROBOT}`); await p.waitForTimeout(500);
  ok(await p.locator('#vpanel').count() === 1, 'on the floor page a robot still opens beside the plan');

  await go(p, '#/tasks'); const asks = +((await p.locator('#page [data-inbox]').getAttribute('data-inbox')).match(/(\d+) to approve/) || [0, 0])[1];
  await go(p, '#/approvals'); await p.waitForSelector('#apWaitH');
  const rows = await p.locator('section[aria-labelledby=apWaitH] .ap-list > li').count(); ok(rows === asks, 'Approvals lists what Tasks counts "to approve"', `${rows} and ${asks}`);
  ok(await p.locator('section[aria-labelledby=apCheckH] li').count() > 0, 'and the problems to answer first on their own');

  for (const [h, to] of [['financials', ['money', 'profit']], ['money', ['financials', 'profit']], ['profit', ['financials', 'money']]]) { await go(p, `#/${h}`);
    ok(await p.evaluate(t => t.every(x => document.querySelector(`#page .phead a[href="#/${x}"]`)), to), `${h} names the other two money pages at its top`); }
  ok(await p.locator('#factoriesLink').innerText() === 'Factory plans', 'the header says Factory plans');

  const m = await open('?demo=mixed#/fleet', 390, 844); await m.waitForSelector('#fleetRows tr'); await m.waitForTimeout(500);
  const at = await m.evaluate(() => { const r = document.querySelector('#fleetRows tr').getBoundingClientRect(), wide = document.documentElement.scrollWidth; return { top: Math.round(r.top), wide }; });
  ok(at.top < 600 && at.wide <= 390, 'on a phone the first machine is on the first screen', JSON.stringify(at));
  await m.click('.flfilter summary'); await m.selectOption('#fleetSort', 'name'); ok(await m.locator('#fleetStatus').isVisible() && await m.evaluate(() => document.documentElement.scrollWidth) <= 390, 'and its filters open and fit');
  ok(await m.locator('#page .kpis').count() === 1, 'with the figures under the list');
  ok(!errs.length, 'no errors', errs.slice(0, 3).join(' | '));
  await b.close(); console.log(bad ? `${bad} FAILED` : 'first look: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
