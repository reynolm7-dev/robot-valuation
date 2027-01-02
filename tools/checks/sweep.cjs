// Browser check: every page on desktop and phone, in both themes, plus the menu and trial buttons.
// Fails on any page error or console error, any "NaN" or "undefined" shown on a page, or sideways scrolling.
// Run against a served site: node tools/checks/sweep.cjs http://localhost:8130/
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const BASE = process.argv[2] || 'http://localhost:8130/';
const DIST = path.join(__dirname, '..', '..', 'dist');
const ONLY = process.env.SWEEP_ONLY;   // one part alone, such as phone-vault, to run the four parts side by side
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
  // Against the screen, not innerWidth: a phone's window grows to fit a page that is too wide, so the two always match.
  const over = await p.evaluate(vw => document.documentElement.scrollWidth - vw, p.viewportSize().width);
  ok(over <= 0, `${label}: no sideways scroll` + (over > 0 ? ` (${over}px over)` : ''));
}

(async () => {
  const b = await chromium.launch(); let n = 0;
  const views = [['desktop', 1440, 900], ['phone', 390, 844]], themes = ['vault', 'porcelain'];
  for (const [vp, w, h] of views) for (const theme of themes) {
    if (ONLY && ONLY !== `${vp}-${theme}`) continue;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: vp === 'phone', hasTouch: vp === 'phone' });
    await ctx.addInitScript(t => { try { localStorage.setItem('assay-theme', t); } catch (e) {} window.print = () => {}; }, theme);
    let p; const errs = [];
    const newTab = async () => { await p?.close(); p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon/.test(m.text()) && errs.push(m.text())); };
    await newTab();
    const go = async (u, label) => { errs.length = 0; await p.goto(BASE + u, { waitUntil: 'networkidle' }); await p.waitForTimeout(250); await check(p, label); n++; };
    const tag = `${vp} ${theme}`;

    // 1. every page
    for (const u of pages) { await go(u, `${tag} /${u}`); ok(!errs.length, `${tag} /${u}: no errors ${errs.join(' | ')}`);
      // Leaving the 3D floor in the same tab holds the next page up, by half a minute on a slow machine with no graphics card.
      if (/factory\.html$/.test(u)) await newTab(); }

    // 2. phone: the nav folds behind the menu button
    if (vp === 'phone' && theme === 'vault') {
      await go('', `${tag} home`);
      ok(!(await p.locator('#siteNav').isVisible()), `${tag}: nav hidden behind menu`);
      await p.click('#menuBtn'); ok(await p.locator('#siteNav').isVisible(), `${tag}: menu opens the nav`);
      await p.keyboard.press('Escape'); ok(!(await p.locator('#siteNav').isVisible()), `${tag}: Escape closes the menu`);
    }
    // 3. the app's demo factory: every tab, a robot, the line tools, parts and a report
    errs.length = 0;
    await p.goto(BASE + 'app/?demo=1#/robots'); await p.waitForSelector('#vpanel', { timeout: 30000 });
    await check(p, `${tag} demo robots`); n++;
    const tab = async (hash, sel, label) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 30000 }); await p.waitForTimeout(150); await check(p, `${tag} demo ${label}`); n++; };
    await tab('#/today', '#hout .rtot', 'today');
    await tab('#/periods', '.anline', 'periods');
    for (const [h, sel] of [['overview', '.fv'], ['cell', '.clpage h1'], ['fleet', '#fleetRows tr'], ['worklog', '.planned'], ['tasks', '.wk-grp'], ['production', '.ftable'], ['map', '.mapwrap svg'], ['findings', '#fdRows tr'], ['finding/20225300417%3ASafety%20stops', '#fdTrace svg'], ['maintenance', '.ftable'], ['intelligence', '.otable'], ['financials', '.ftable'], ['safety', '.kpis'], ['dayone', '#d1Text']]) await tab('#/' + h, sel, h);
    await p.evaluate(() => { location.hash = '#/map'; }); await p.click('#mapEdit2'); await p.waitForSelector('#planForm'); await check(p, `${tag} demo floor plan editor`); n++;
    await tab('#/money', '.moneytable', 'money');
    await tab('#/jobs', '.jobtable', 'jobs');
    await tab('#/timeline', '.tlfilter', 'timeline');
    await tab('#/scorecard', '.sctable', 'scorecard');
    await tab('#/rules', '.ruletable', 'rules');
    await tab('#/rules/demo0001', '#ruleForm', 'rule editor');
    await tab('#/shifts', '#soForm', 'shift sign-off');
    await tab('#/apps', '.apps', 'apps');
    await tab('#/connections', '.cxtable', 'connections');
    await p.click('#eqSample'); await p.waitForSelector('#eqKeep'); await check(p, `${tag} demo equipment preview`); n++;
    await tab('#/explore', '.exbars', 'explore');
    await tab('#/robot/20235300102', '.ws-call', 'robot machine');
    await tab('#/robot/20235300102/day', '.ws-bsvg', 'robot day');
    for (const t of ['maintenance', 'faults', 'costs', 'config']) await tab('#/robot/20235300102/' + t, '.ws-rnav', 'robot ' + t);
    await tab('#/robot/20235300102/wear', '.ws-rnav', 'robot old hash redirect');
    await tab('#/robot/20235300102/timeline', '#tlPost', 'robot timeline');
    await tab('#/line', '#lineToday table', 'line');
    await tab('#/reports', '#weeks', 'reports with weeks');
    await tab('#/explore', '#sidebyside', 'robots side by side');
    await tab('#/parts', '#useDemo', 'parts');
    await p.click('#useDemo'); await p.waitForSelector('#findPart');
    await tab('#/reports', '#page table a', 'reports');
    await p.click('#page table a'); await p.waitForSelector('#printReport');
    await tab('#/settings', '#settingsForm', 'settings');
    // A tick box takes its own click: the working days once lay over each other, so Monday's click changed Tuesday.
    const astray = await p.evaluate(() => [...document.querySelectorAll('#settingsForm input[type="checkbox"]')].filter(x => { x.scrollIntoView({ block: 'center' }); const r = x.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== x; }).map(x => `${x.name} ${x.value}`));
    ok(!astray.length, `${tag} settings: every tick box takes its own click ${astray.join(', ')}`);
    await p.click('#settingsForm button'); await p.waitForSelector('#msg:not([hidden])');
    await tab('#/connect', '#page h1', 'connect');
    ok(!errs.length, `${tag} demo factory: no errors ${errs.join(' | ')}`);
    // 3b. the mixed fleet: humanoids and mobile robots beside the arms, in every command centre section
    errs.length = 0;
    await p.goto(BASE + 'app/?demo=mixed#/overview'); await p.waitForSelector('.fv', { timeout: 30000 }); await check(p, `${tag} mixed overview`); n++;
    // What needs you opens its details at a readable width: on a phone they were once squeezed to nothing beside the floor.
    await p.click('.nylist .nyi'); await p.click('#ovCardWhy'); await p.waitForSelector('#ovPanelH');
    const wide = await p.evaluate(() => document.getElementById('ovMargin').clientWidth); ok(wide >= 280, `${tag} mixed overview: details open at a readable width (${wide}px)`);
    await check(p, `${tag} mixed overview, details`); n++; await p.click('.fpback');
    if (w > 900) { await p.click('#hzPlan'); await p.waitForSelector('.fv.plan', { timeout: 30000 }); await check(p, `${tag} mixed planning`); n++; await p.click('#plBack'); await p.waitForSelector('.fv:not(.plan)'); }
    for (const [h, sel] of [['fleet', '#fleetRows tr'], ['fleet/H-014', '.ws-call'], ['fleet/AMR-008', '.ws-call'], ['fleet/H-014/day', '.ws-bsvg'], ['machine/x-lathe', '.ws-call'], ['worklog', '#taskList table'], ['tasks', '#wkApprove'], ['production', '#pFin'], ['findings', '#fdRows tr'], ['finding/H-014%3AJoint%20temperature', '#fdTrace svg'], ['maintenance', '.ftable'], ['intelligence', '.heatmap'], ['financials', '.ftable'], ['safety', '.kpis']]) await tab('#/' + h, sel, 'mixed ' + h);
    await tab('#/map', '.mapwrap svg', 'mixed map');
    await tab('#/intelligence', '.icard .ifloor', 'mixed intelligence');
    await tab('#/factories', '#fwCreate', 'mixed factory workspaces');
    await tab('#/factories/example', '.fw-flow', 'mixed factory plan, drawn');
    await tab('#/agent', '#agForm [data-ask]', 'mixed agent, asking');
    await p.click('#agForm [data-ask]'); await p.waitForSelector('.ax-ans'); await check(p, `${tag} mixed answer`); n++;
    // George waits in the corner: shut until pressed, then answers on the page you are on, and shuts again.
    await p.evaluate(() => { location.hash = '#/overview'; }); await p.waitForTimeout(400); ok(!(await p.isVisible('#georgePanel')), `${tag}: George is shut until pressed`);
    await p.click('#wsGeorge'); await p.waitForSelector('#gpNow .gq'); await check(p, `${tag} mixed George, opened`); n++;
    await p.click('#gpNow .gq'); await p.waitForSelector('.gt .gans'); await check(p, `${tag} mixed George, answering`); n++;
    await p.keyboard.press('Escape'); await p.waitForTimeout(350); ok(!(await p.isVisible('#georgePanel')), `${tag}: Escape shuts George`); ok(p.url().endsWith('#/overview'), `${tag}: George leaves you on the page you were on`);
    ok(!errs.length, `${tag} mixed fleet: no errors ${errs.join(' | ')}`);

    // 4. the trial button leads to the trial page, whose own buttons open an email
    await go('', `${tag} home`);
    await p.click('#trialCta'); await p.waitForURL(/\/trial\/$/); ok(await p.locator('h1').isVisible(), `${tag}: the trial button opens the trial page`);
    for (const id of ['trialCta2', 'termsLink'])
      ok(/^mailto:/.test(await p.getAttribute('#' + id, 'href')), `${tag}: ${id} opens an email`);
    await ctx.close();
  }
  await b.close();
  console.log(`${n} page views across ${pages.length} pages, ${ONLY || `${views.length} widths, ${themes.length} themes`}`);
  console.log(fails ? `\n${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
