// A box someone opened stays open when the newer areas arrive and the page would be drawn again.
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch(), open = async (width, hash) => { const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(); p.setDefaultTimeout(30000); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done')); await p.goto(`${BASE}app/?demo=1#/${hash}`); return p; };
  const p = await open(1440, 'orders/drawings/new'); await p.waitForSelector('#drForm');
  await p.fill('[name=number]', 'D-9'); await p.fill('[name=rev]', 'A'); await p.fill('[name=name]', 'Bracket'); await p.fill('[name=note]', 'First issue'); await p.click('#drForm [type=submit]'); await p.click('[data-drmove=review]'); await p.waitForSelector('[data-drwhy=draft]');
  await p.reload(); await p.click('[data-drwhy=draft]'); await p.evaluate(() => { document.activeElement.blur(); document.querySelector('#drWhyBox').dataset.mine = '1'; }); await p.waitForTimeout(9000);   // the areas are asked for after four seconds
  ok(await p.evaluate(() => { const x = document.querySelector('#drWhyBox'); return !!x && !x.hidden && x.dataset.mine === '1'; }), 'a box someone opened stays open when more of the site has loaded');
  await b.close(); if (bad) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
