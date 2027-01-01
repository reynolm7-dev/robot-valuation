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
  // And when it is opened while the page is already being drawn again, which waits for records: pressed at four moments, on a slow computer.
  const url = p.url(), storageState = await p.context().storageState(); await p.close();
  const at = async ms => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, storageState }), q = await c.newPage(), cdp = await c.newCDPSession(q); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await q.addInitScript(ms => new MutationObserver((_, o) => { if (!document.querySelector('[data-drwhy=draft]')) return; o.disconnect(); setTimeout(() => { document.querySelector('[data-drwhy=draft]').click(); document.querySelector('#drWhyBox').dataset.mine = '1'; document.activeElement.blur(); window.pressed = true; }, ms); }).observe(document, { childList: true, subtree: true }), ms);
    await q.goto(url); await q.waitForFunction(() => window.pressed, null, { timeout: 60000 }); await q.waitForTimeout(6000);
    const kept = await q.evaluate(() => { const x = document.querySelector('#drWhyBox'); return !x.hidden && x.dataset.mine === '1'; }).catch(() => false); await c.close(); return kept ? null : ms;
  };
  // Two at a time: four slowed-down pages at once, beside other checks on a small machine, took over 40 seconds only to start.
  const lost = [...await Promise.all([150, 200].map(at)), ...await Promise.all([250, 300].map(at))].filter(Boolean); ok(!lost.length, 'and when it is opened while the page is being drawn again', `lost when pressed after ${lost.join(', ')} ms`);
  await b.close(); if (bad) process.exitCode = 1;
})().catch(e => { console.log(`FAIL  it went to the end ${e.message}`); process.exit(1); });   // exit: a browser left open would hold the process, and the whole run, for ever
