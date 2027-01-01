// The newer pages (site/app/modules.js): each is in the menu of a demo, opens at its address with its own heading, fits a phone,
// and logs no error. A real site lists one only when it can keep that page's records.
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const BASE = process.argv[2], KEYS = [...readFileSync('site/app/modules.js', 'utf8').matchAll(/key: '([\w-]+)', label: '([^']+)'/g)].map(m => [m[1], m[2]]);
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  await Promise.all([[1440, 900], [390, 844]].map(async ([width, height]) => {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    await p.goto(`${BASE}app/?demo=1#/tasks`); await p.waitForSelector('.wk-grp');
    for (const [k, label] of KEYS) {
      await p.evaluate(h => { location.hash = h; }, `#/${k}`);
      await p.waitForFunction(k => document.querySelector(`:is(#tabs, #page .sectabs) a[href="#/${k}"][aria-current]`) && document.querySelector('#page h1:not(:empty)'), k, { timeout: 8000 }).catch(() => ok(false, `${width}: ${label} opens, marked in its workspace's menu`));
      // A page with others under the same item is beside them: under the item in a wide menu, in the row at the top of the page on a phone. A phone's last items are behind More.
      if (await p.locator('#wsRest').isVisible()) await p.click('#wsRest'); const links = await p.locator(`:is(#tabs, #page .sectabs) a[href="#/${k}"]`).evaluateAll(l => l.filter(a => a.checkVisibility()).length); ok(links >= 1 && links <= 2, `${width}: ${label} is in the menu`, String(links)); await p.keyboard.press('Escape');
      const seen = width > 1000 || await p.evaluate(() => { const r = document.querySelector('#page .sectabs'), a = r?.querySelector('[aria-current]'); if (!r) return true; if (!a) return false; const x = a.getBoundingClientRect(); return x.left >= 0 && x.right <= innerWidth; });
      ok(seen, `${width}: ${label}'s tab is in view`);
      const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, wide: document.documentElement.scrollWidth - innerWidth }));
      ok(s.h === 1 && s.wide <= 0, `${width}: ${label} has one heading and fits`, JSON.stringify(s));
    }
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }));
  await b.close(); console.log(bad ? `added pages: ${bad} FAILED` : 'added pages: all fine'); process.exit(bad ? 1 : 0);
})();
