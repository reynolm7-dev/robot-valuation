// The row of links on Overview, Fleet, Production, Maintenance, Safety and Financials is one row: the same words, height, size and spacing
// in the same place, one marked. And a box someone opened stays open when the newer areas arrive and the page would be drawn again.
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const PAGES = ['overview', 'fleet', 'production', 'maintenance', 'safety', 'financials'];
(async () => {
  const b = await chromium.launch(), open = async (width, hash) => { const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(); p.setDefaultTimeout(30000); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done')); await p.goto(`${BASE}app/?demo=1#/${hash}`); return p; };
  for (const width of [1440, 390]) {
    const p = await open(width, PAGES[0]), rows = [];
    for (const page of PAGES) {
      await p.evaluate(h => { location.hash = `#/${h}`; }, page);
      await p.waitForFunction(w => document.querySelector('#page .lensrow-l [aria-current="page"], #page .lensrow-l [aria-pressed="true"]')?.innerText.toLowerCase() === w && document.fonts.status === 'loaded', page);
      rows.push(await p.evaluate(() => { scrollTo(0, 0); const row = document.querySelector('#page .lensrow'), r = row.getBoundingClientRect(), all = [...row.querySelectorAll('.lensrow-l > *')], at = all.map(e => e.getBoundingClientRect()), s = all.map(e => getComputedStyle(e));
        return { same: { top: Math.round(r.top), height: Math.round(r.height), words: all.map(e => e.innerText).join(), sizes: [...new Set(s.map(x => `${x.fontSize} ${x.fontFamily} ${x.borderRadius}`))].join(), tall: [...new Set(at.map(x => Math.round(x.height)))].join(), gaps: [...new Set(at.slice(1).map((x, k) => Math.round(x.left - at[k].right)))].join() }, end: at[at.length - 1].right, fits: document.documentElement.scrollWidth <= innerWidth }; }));
    }
    const first = JSON.stringify(rows[0].same);
    PAGES.forEach((page, k) => ok(JSON.stringify(rows[k].same) === first && rows[k].end <= width && rows[k].fits, `${width}: ${page} has the same row, and all six show`, `${JSON.stringify(rows[k])} not ${first}`));
    await p.context().close();
  }
  const p = await open(1440, 'orders/drawings/new'); await p.waitForSelector('#drForm');
  await p.fill('[name=number]', 'D-9'); await p.fill('[name=rev]', 'A'); await p.fill('[name=name]', 'Bracket'); await p.fill('[name=note]', 'First issue'); await p.click('#drForm [type=submit]'); await p.click('[data-drmove=review]'); await p.waitForSelector('[data-drwhy=draft]');
  await p.reload(); await p.click('[data-drwhy=draft]'); await p.evaluate(() => { document.activeElement.blur(); document.querySelector('#drWhyBox').dataset.mine = '1'; }); await p.waitForTimeout(9000);   // the areas are asked for after four seconds
  ok(await p.evaluate(() => { const x = document.querySelector('#drWhyBox'); return !!x && !x.hidden && x.dataset.mine === '1'; }), 'a box someone opened stays open when more of the site has loaded');
  await b.close(); if (bad) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
