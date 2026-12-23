// The demo line as a live 3D view, on a robot's page. A computer with no graphics card draws 3D on its processor, and the
// page stops while it does, so there the page opens on the plan and the 3D view waits to be asked for.
// Run by itself (tools/checks/run-all.mjs does, last): node tools/checks/live3d.cjs http://localhost:8130/
const { chromium } = require('playwright');
const BASE = (process.argv[2] || 'http://localhost:8130/').replace(/\/?$/, '/');
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { console.log('FAIL ' + m); fails++; } };

(async () => {
  const b = await chromium.launch();
  const open = async card => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), errs = [];
    // The checks run without a graphics card. This gives the browser the name of one.
    if (card) await ctx.addInitScript(() => { const real = WebGL2RenderingContext.prototype.getParameter; WebGL2RenderingContext.prototype.getParameter = function (k) { return k === 0x9246 ? 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)' : real.call(this, k); }; });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon/.test(m.text()) && errs.push(m.text()));
    await p.goto(BASE + 'app/?demo=1#/robots'); await p.waitForSelector('[data-view][aria-pressed="true"]', { timeout: 30000 });
    return { p, errs, view: () => p.locator('[data-view][aria-pressed="true"]').getAttribute('data-view'), started: () => p.evaluate(() => !!document.getElementById('f3d').src) };
  };

  const card = await open(true);
  ok(await card.view() === 'live' && await card.started(), 'with a graphics card the page opens on the 3D view');
  await card.p.close();

  const none = await open(false), { p, errs } = none;
  ok(await none.view() === 'plan' && !await none.started(), 'with no graphics card the page opens on the plan, and no 3D is loaded');
  await p.click('[data-view="live"]');
  ok(/slow/.test(await p.locator('.f3dnote').innerText()), 'the 3D view says that it is slow on this computer');
  await p.waitForFunction(() => document.getElementById('f3d').contentWindow.factory?.stationCenter, null, { timeout: 90000 });
  const names = await p.evaluate(() => document.getElementById('f3d').contentWindow.factory.world.plan.stations.map(s => s.name));
  ok(['Cell 1: lathe tending', 'Cell 2: mill tending', 'Cell 3: deburr and pack'].every(x => names.includes(x)), `the 3D line has the demo's three cells: ${names.join(', ')}`);
  ok(!errs.length, `no errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(fails ? `live 3D view: ${fails} of ${n} checks failed` : `live 3D view: ${n} checks, all fine`); process.exit(fails ? 1 : 0);
})();
