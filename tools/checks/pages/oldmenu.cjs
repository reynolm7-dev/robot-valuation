// The way back from the four workspaces: a build with HALBERD_WORKSPACES=0, made beside dist/, has the five menu sections, none of the
// workspaces' code, and every page of its menu opens without an error, in the four demos and on a test customer's site.
//   node tools/checks/pages/oldmenu.cjs
const { chromium } = require('playwright');
const { spawnSync } = require('node:child_process');
const { readdirSync, readFileSync, rmSync } = require('node:fs');
const path = require('node:path');
const { signIn, STAGES } = require('../trial-backend.cjs'), { oldRows } = require('../old-rows.cjs');
const ROOT = path.resolve(__dirname, '../../..'), DIR = 'dist-check-oldmenu';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };

(async () => {
  const built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: DIR, HALBERD_WORKSPACES: '0', HALBERD_KEEPS: '0' }, encoding: 'utf8' });
  if (built.status !== 0) { ok(false, 'the site builds with the switch off', built.stderr.slice(-600)); process.exit(1); }
  const js = dir => readdirSync(dir, { withFileTypes: true }).map(f => f.isDirectory() ? js(path.join(dir, f.name)) : /\.js$/.test(f.name) ? readFileSync(path.join(dir, f.name), 'utf8') : '').join('\n');
  ok(!/Where do you want to work/.test(js(path.join(ROOT, DIR, 'app'))), 'no workspaces in it');
  const { serve } = await import('../../serve.mjs'), S = await serve(0, { dist: path.join(ROOT, DIR) }), b = await chromium.launch();
  try {
    const rows = oldRows(b, S.url, ok);
    await Promise.all([['1', 1440], ['packing', 1440], ['welding', 390], ['mixed', 1440], ['a customer', 1440]].map(async ([demo, width]) => {
      const c = await b.newContext({ viewport: { width, height: 900 }, locale: 'en-IE' }), own = demo === 'a customer', errs = []; if (own) await signIn(c, await STAGES.trial());
      const p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
      await p.goto(`${S.url}app/${own ? '' : `?demo=${demo}`}#/overview`); await p.waitForSelector('#page h1');
      const pages = [...new Set(await p.$$eval('#tabs a[href^="#/"]', as => as.map(a => a.getAttribute('href'))))], lost = [];
      for (const h of [...pages, ...(own ? [] : ['#/job/j1'])]) { await p.evaluate(h => { document.querySelector('#page h1')?.remove(); location.hash = h; }, h === '#/overview' ? '#/fleet' : h);
        if (!await p.waitForSelector('#page h1', { state: 'attached' }).then(() => true, () => false) || await p.locator('#msg.bad').isVisible()) lost.push(h); }
      ok(pages.length >= 10 && !lost.length && !await p.locator('#wsSwitch').count() && !errs.length, `${demo}: the ${pages.length} pages of the old menu open`, `${lost.join()} ${errs.join(' ')}`);
      await c.close();
    })); await rows;
  } finally { await b.close(); S.close(); for (const d of [DIR, `${DIR}-brand-kit`]) rmSync(path.join(ROOT, d), { recursive: true, force: true }); }
  console.log(bad ? `old menu: ${bad} FAILED` : 'old menu: all fine'); process.exit(bad ? 1 : 0);
})();
