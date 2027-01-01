// The one-minute tour of the demo points at something on every step, on a computer and on a phone; and Factory design opens from the menu in
// the four demos. A folder as the second argument is for pictures.
const { chromium } = require('playwright'), { viaMenu } = require('../inbox-row.cjs');
const BASE = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  const open = async (width, demo) => { const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(20000); p.on('pageerror', e => p.errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    await p.goto(`${BASE}app/?demo=${demo}#/overview`); await p.waitForSelector('#ovMargin h2'); return p; };
  await Promise.all([...[1440, 390].map(async width => {
    const p = await open(width, '1'); await p.evaluate(() => document.getElementById('tourLink').click()); await p.waitForSelector('#tourTitle');
    for (let n = 1, last = false; !last; n++) {
      await p.waitForFunction(k => document.querySelector('.tourstep')?.textContent.startsWith(`Step ${k} `), n); await p.waitForTimeout(700);
      const x = await p.evaluate(() => { const l = document.querySelector('.tourlit'), r = l?.getBoundingClientRect(), a = document.querySelector('.tourbody').parentElement.getBoundingClientRect(); return { title: document.getElementById('tourTitle').textContent, lit: !!r && r.width > 0 && r.bottom > 0 && r.top < innerHeight, card: a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, last: document.querySelector('[data-t="next"]').textContent === 'Done' }; });
      ok(x.lit && x.card, `${width}: step ${n}, ${x.title}, points at something on the screen`, JSON.stringify(x)); last = x.last || n > 20;
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/tour-${width}-${n}.png` });
      await p.click('[data-t="next"]');
    }
    ok(!await p.locator('#tourTitle').count() && !p.errs.length, `${width}: Done ends the tour, with no errors`, p.errs[0]); await p.context().close();
  }), ...['1', 'packing', 'welding', 'mixed'].map(async demo => {
    const p = await open(demo === 'welding' ? 390 : 1440, demo); await p.click('#wsSwitch'); await p.click('#wsMenu [data-space="infra"]'); await p.waitForSelector('#tabs a[data-page="factories"]', { state: 'attached' }); await viaMenu(p, 'factories');
    await p.waitForFunction(() => location.hash.startsWith('#/factories') && document.querySelector('#page h1:not(:empty)')); await p.waitForTimeout(1000);
    const x = await p.evaluate(() => ({ h: document.querySelector('#page h1').innerText, on: document.querySelector('#tabs [aria-current]')?.innerText, wide: document.documentElement.scrollWidth - innerWidth, text: document.querySelector('#page').innerText.length, bad: !document.getElementById('msg').hidden }));
    ok(x.on === 'Factory design' && x.wide <= 0 && x.text > 80 && !x.bad && !p.errs.length, `${demo}: Factory design opens from the menu`, `${JSON.stringify(x)} ${p.errs.join(' ')}`); if (SHOTS) await p.screenshot({ path: `${SHOTS}/factories-${demo}.png` });
    await p.context().close();
  })]);
  await b.close(); console.log(bad ? `tour: ${bad} FAILED` : 'tour: all fine'); if (bad) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
