// Browser check: every page on desktop and phone, in both themes, plus the shop the way a buyer uses it.
// Fails on any page error or console error, any "NaN" or "undefined" shown on a page, or sideways scrolling.
// Run against a served site: node tools/checks/sweep.cjs http://localhost:8130/
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const BASE = process.argv[2] || 'http://localhost:8130/';
const DIST = path.join(__dirname, '..', '..', 'dist');
let fails = 0; const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } else if (process.env.VERBOSE) console.log('ok   ' + m); };

// every built page except the offline 404 and the brand kit's raw files
const pages = [];
(function walk(dir, rel) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f), r = rel + f;
    if (fs.statSync(full).isDirectory()) { if (!['assets', 'photos', 'brand'].includes(f)) walk(full, r + '/'); }
    else if (f.endsWith('.html') && r !== '404.html') pages.push(r.replace(/index\.html$/, ''));
  }
})(DIST, '');

const BAD_TEXT = /\bNaN\b|\bundefined\b|\[object Object\]/;
async function check(p, label) {
  const t = await p.evaluate(() => document.body.innerText);
  const m = t.match(BAD_TEXT); ok(!m, `${label}: no "${m ? m[0] : 'NaN/undefined'}" on the page` + (m ? ` (…${t.slice(Math.max(0, m.index - 40), m.index + 20).replace(/\s+/g, ' ')}…)` : ''));
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(over <= 0, `${label}: no sideways scroll` + (over > 0 ? ` (${over}px over)` : ''));
}

(async () => {
  const b = await chromium.launch(); let n = 0;
  const views = [['desktop', 1440, 900], ['phone', 390, 844]], themes = ['vault', 'porcelain'];
  for (const [vp, w, h] of views) for (const theme of themes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: vp === 'phone', hasTouch: vp === 'phone' });
    await ctx.addInitScript(t => { try { localStorage.setItem('assay-theme', t); } catch (e) {} window.print = () => {}; }, theme);
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && !/favicon/.test(m.text()) && errs.push(m.text()));
    const go = async (u, label) => { errs.length = 0; await p.goto(BASE + u, { waitUntil: 'networkidle' }); await p.waitForTimeout(250); await check(p, label); n++; };
    const tag = `${vp} ${theme}`;

    // 1. every page
    for (const u of pages) { await go(u, `${tag} /${u}`); ok(!errs.length, `${tag} /${u}: no errors ${errs.join(' | ')}`); }

    // 2. every listing's details page
    await go('shop/', `${tag} shop`);
    const ids = await p.evaluate(() => window.ASSAY.market.ALL.map(l => l.id));
    ok(ids.length > 0, `${tag}: the shop has listings`);
    for (const id of ids) {
      await go('shop/robot.html?id=' + id, `${tag} robot ${id}`);
      ok(await p.locator('h1').count() === 1, `${tag} robot ${id}: has a title`);
      ok(!errs.length, `${tag} robot ${id}: no errors ${errs.join(' | ')}`);
    }

    // 3. the task finder: every example gives an answer
    await go('shop/', `${tag} shop`);
    const chip = p.locator('#examples .chip:visible'), chips = await chip.count();
    ok(chips > 0, `${tag}: task finder has examples`);
    for (let i = 0; i < chips; i++) {
      await chip.nth(i).click(); await p.waitForTimeout(300);
      const out = await p.locator('#results').innerText();
      ok(out.trim().length > 0, `${tag} finder example ${i + 1}: shows a result`);
      await check(p, `${tag} finder example ${i + 1}`);
    }

    // 4. filters, and the empty state
    const cards = async () => p.locator('#grid .card').count();
    const all = await cards();
    if (vp === 'phone' && !(await p.locator('#q').isVisible())) await p.locator('#filterBox summary').click();
    await p.fill('#q', 'zzzz-no-robot'); await p.waitForTimeout(150);
    ok(await cards() === 0 && /No robots match/.test(await p.locator('#grid').innerText()), `${tag}: search with no match shows the empty state`);
    await check(p, `${tag} empty state`);
    await p.fill('#q', ''); await p.waitForTimeout(150);
    ok(await cards() === all, `${tag}: clearing the search shows all ${all} again`);
    const makes = await p.locator('#fMake option').evaluateAll(o => o.map(x => x.value).filter(Boolean));
    for (const mk of makes) {
      await p.selectOption('#fMake', mk); await p.waitForTimeout(100);
      const c = await cards(); ok(c > 0 && c <= all, `${tag}: make filter "${mk}" shows ${c}`);
    }
    await p.selectOption('#fMake', '');
    await p.check('#fPassed'); await p.waitForTimeout(100);
    ok(await cards() <= all, `${tag}: "Health Check passed only" narrows the list`);
    await p.uncheck('#fPassed');
    ok(!errs.length, `${tag} shop: no errors ${errs.join(' | ')}`);

    // 5. Coming soon and Tell me when ready (no backend: opens the request form, never an error)
    const soon = await p.evaluate(() => (window.ASSAY.market.ALL.find(l => !window.ASSAY.market.isReady(l)) || {}).id);
    if (soon) {
      await go(`shop/?notify=${soon}#want`, `${tag} notify ${soon}`);
      ok(await p.locator('#wantForm').isVisible(), `${tag}: "Tell me when ready" opens the request form for ${soon}`);
      ok(!errs.length, `${tag} notify: no errors ${errs.join(' | ')}`);
    }

    // 6. the buy flow, as far as the send button (sending opens email, so it is covered by accounts.cjs)
    const ready = await p.evaluate(() => (window.ASSAY.market.ALL.find(l => window.ASSAY.market.isReady(l)) || {}).id);
    if (ready) {
      await go(`checkout/?listing=${ready}`, `${tag} checkout ${ready}`);
      ok(await p.locator('#sendBtn').isVisible(), `${tag}: checkout for ${ready} has a send button`);
      ok(!errs.length, `${tag} checkout: no errors ${errs.join(' | ')}`);
    }
    await ctx.close();
  }
  await b.close();
  console.log(`${n} page views across ${pages.length} pages, ${views.length} widths, ${themes.length} themes`);
  console.log(fails ? `\n${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
