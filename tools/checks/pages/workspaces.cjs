// The four workspaces (UI-02 screen 0: UX-WS-1 to 4, 6 and 7). The menu before them is checked
// in oldmenu.cjs, and UX-WS-5 (whose workspaces are whose) in roles.cjs.
//   node tools/checks/pages/workspaces.cjs <base url of dist/> [folder for pictures]
const { chromium } = require('playwright');
const { mkdirSync } = require('node:fs');
const L = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const SPACES = { Command: ['business', 'approvals', 'financials', 'intelligence', 'reports'], Work: ['orders', 'customers', 'orders/quotes', 'orders/plan', 'stock', 'people', 'quality'],
  Site: ['cell', 'overview', 'map', 'fleet', 'production', 'maintenance', 'safety', 'shifts'], Infrastructure: ['connections', 'factories'] }, NAMES = Object.keys(SPACES), FIRST = NAMES.map(n => SPACES[n][0]);
const at = p => p.evaluate(() => location.hash), h1 = p => p.locator('#page h1:visible').first().innerText();
const menu = p => p.$$eval('#tabs .ws-items > li > a', as => as.map(a => a.dataset.page));
const marked = (p, k) => p.waitForSelector(`#tabs a[data-page="${k}"][aria-current]`, { state: 'attached' }), fits = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async ({ demo = '1', width = 1440, hash = '', last = '' } = {}) => { const c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, locale: 'en-IE', deviceScaleFactor: SHOTS ? 2 : 1 }), p = await c.newPage(); p.setDefaultTimeout(20000);
    p.on('pageerror', e => errs.push(`${demo} ${width} ${e.message}`)); await p.addInitScript(l => { localStorage.setItem('halberd-tour', 'done'); if (l) localStorage.setItem('halberd-workspace', l); }, last);
    await p.goto(`${L}app/?demo=${demo}${hash}`); return p; };
  const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(700); await p.screenshot({ path: `${SHOTS}/` + `${name}.png` }); } };
  const goTo = async (p, name) => { await p.click('#wsSwitch'); await p.locator('#wsMenu button', { hasText: name }).first().click(); await p.waitForFunction(h => location.hash === `#/${h}`, SPACES[name][0]); await marked(p, SPACES[name][0]); await p.waitForSelector('#page h1:visible'); };
  try {
    await Promise.all([1440, 768, 375].map(async width => {
      const p = await open({ width }); await p.waitForSelector('.ws-row');
      ok(await h1(p) === 'Where do you want to work?' && await p.locator('.ws-row').count() === 4, `${width}: UX-WS-1 a first visit asks where to work`);
      ok(!await p.locator('#tabs').isVisible() && !await p.locator('#wsSwitch').isVisible() && !await p.locator('#railTasksN').isVisible() && !/\d/.test(await p.locator('#wsInbox').getAttribute('aria-label') || ''), `${width}: with no menu, no figures and no count on Inbox`);
      ok(await fits(p) <= 0, `${width}: the choice fits`, await fits(p)); await shot(p, `choice-${width}`);
      for (const [k, name] of NAMES.entries()) {
        await p.goto(`${L}app/?demo=1#/workspaces`); await p.waitForSelector('.ws-row'); if (k % 2) await p.locator('.ws-row').nth(k).click(); else await p.keyboard.press(String(k + 1));
        await p.waitForFunction(h => location.hash === `#/${h}`, FIRST[k]).catch(() => {}); await marked(p, FIRST[k]).catch(() => {}); await p.waitForSelector('#page h1:visible');
        ok(await at(p) === `#/${FIRST[k]}` && (await menu(p)).join() === SPACES[name].join(), `${width}: UX-WS-2 ${name} opens its first page, with its own menu`, `${await at(p)} ${await menu(p)}`);
        ok((await p.locator('#wsSwitch').innerText()).includes(name) && await p.locator(`#tabs a[data-page="${FIRST[k]}"][aria-current]`).count() === 1, `${width}: and says where you are`);
        ok(await fits(p) <= 0 && await p.locator('#page h1:visible').count() === 1, `${width}: and fits, with one heading`, await fits(p)); await shot(p, `${name.toLowerCase()}-${width}`);
        const head = await p.evaluate(() => { const l = document.querySelector('.top .logo').getBoundingClientRect(), w = document.querySelector('#wsSwitch'), r = w.getBoundingClientRect(), t = w.firstElementChild.getBoundingClientRect(); return { tall: Math.round(document.querySelector('.top').getBoundingClientRect().height), clear: (r.top >= l.bottom || t.left >= l.right) && t.left >= r.left && w.scrollWidth <= w.clientWidth + 1 }; }); ok(head.tall <= 72 && head.clear, `${width}: the header is one line, nothing over anything else`, JSON.stringify(head));
        const inbox = await p.locator('#wsInbox').isVisible(), g = p.locator('#wsGeorge'); await g.click(); await p.waitForSelector('#georgePanel:visible'); await p.click('#gpClose');
        await p.click('#wsInbox'); await p.waitForSelector('.wk-grp'); ok(inbox && await at(p) === '#/tasks' && (await p.locator('#wsSwitch').innerText()).includes(name), `${width}: UX-WS-4 Inbox and Ask George open from ${name}, which stays the workspace`);
      }
      await p.evaluate(() => { location.hash = '#/connections'; }); await marked(p, 'connections'); await p.locator('#tabs .ws-under a:visible, .sectabs a:visible').filter({ hasText: 'Data health' }).click({ timeout: 6000 }).catch(() => {}); await p.waitForFunction(() => location.hash === '#/readers', null, { timeout: 6000 }).catch(() => {}); ok(await at(p) === '#/readers', `${width}: a page under another is in the menu, or in the tabs on a phone`);
      // Two presses from any page, by mouse and by keyboard.
      await p.evaluate(() => { location.hash = '#/safety'; }); await marked(p, 'safety'); await p.click('#wsSwitch'); await shot(p, `switch-${width}`); await p.keyboard.press('Escape');
      ok(!await p.locator('#wsMenu').isVisible() && await p.evaluate(() => document.activeElement.id === 'wsSwitch'), `${width}: Escape closes the switch and gives the focus back`);
      await goTo(p, 'Work'); ok(await at(p) === '#/orders', `${width}: UX-WS-3 another workspace is two presses away`);
      await p.click('#wsMore'); await p.locator('#wsAccount a', { hasText: 'Settings' }).click(); await p.waitForSelector('#settingsForm'); ok((await p.locator('#wsSwitch').innerText()).includes('Work'), `${width}: Settings is in the account menu, and leaves the workspace alone`);
      if (width === 375) { await goTo(p, 'Site'); const all = p.locator('#wsRest'); await all.click(); await p.locator('#wsRestMenu a', { hasText: 'Safety' }).click(); await p.waitForFunction(() => location.hash === '#/safety'); ok(true, '375: the pages past the fourth are under More'); }
      await p.context().close();
    }));

    // The menu itself: a picture beside every word, Settings in sight at its foot, pages that fold, and numbers that add up to what the Inbox has to act on now.
    await Promise.all([1440, 900, 390].map(async width => { const p = await open({ width, hash: '#/overview' }); await marked(p, 'overview'); await p.waitForFunction(() => !document.getElementById('railTasksN').hidden); await p.evaluate(() => scrollTo(0, 0));
      const sum = {}; for (const name of NAMES) { await goTo(p, name); await p.waitForFunction(() => [...document.querySelectorAll('#tabs .ws-items > li > a')].some(a => a.offsetWidth && a.querySelector('.ws-i use').getBBox().width > 8)); const got = await p.$$eval('#tabs .ws-items > li > a', l => l.map(a => [a.dataset.home, +a.querySelector('.ws-n').textContent || 0, !a.offsetWidth || a.querySelector('.ws-i').getBoundingClientRect().width > 15 && a.querySelector('.ws-i use').getBBox().width > 8, a.getAttribute('aria-label') || ''])); got.forEach(([k, n]) => { sum[k] = n; }); ok(got.every(([, n, icon, say]) => icon && (n ? say.endsWith(`, ${n} to act on now`) : !say)), `${width}: ${name}'s pages each have an icon, and a number is said in words`, JSON.stringify(got)); }
      const inbox = +(/(\d+) to act on/.exec(await p.locator('#wsInbox').getAttribute('aria-label')) || [])[1], all = Object.values(sum).reduce((a, n) => a + n, 0); ok(inbox > 0 && all === inbox, `${width}: the numbers beside the pages add up to what the Inbox has to act on`, `${all} and ${inbox}`);
      if (width < 720) { await goTo(p, 'Site'); ok(+await p.locator('#wsRest .ws-n').textContent() === sum.maintenance + sum.safety + sum.shifts, `${width}: More has the number of the pages in it`); }
      if (width > 720) { await p.evaluate(() => scrollTo(0, 0)); const box = await p.locator('.ws-foot a').boundingBox(); ok(box && box.y + box.height <= 900, `${width}: Settings is in sight at the foot of the menu`, JSON.stringify(box)); }
      if (width === 1440) { await goTo(p, 'Site'); const f = p.locator('.ws-fold[data-fold="maintenance"]'), under = p.locator('#tabs .ws-under a[href="#/findings"]'); ok(!await under.isVisible(), 'a page with others under it starts folded'); await f.focus(); await p.keyboard.press('Enter'); ok(await under.isVisible() && await f.getAttribute('aria-expanded') === 'true' && await at(p) === '#/cell', 'it folds open from the keyboard, without leaving the page'); await shot(p, 'fold'); await f.click(); ok(!await under.isVisible(), 'and shut again'); }
      await p.context().close(); }));

    // A record belongs to every workspace, so it stays open; anything else goes to the first page.
    let p = await open({ hash: '#/fleet' }); await marked(p, 'fleet'); const robot = '#/robot/20225300417/machine';
    await p.evaluate(h => { location.hash = h; }, robot); await p.waitForSelector('#page h1:visible'); const was = await at(p); await p.click('#wsSwitch'); await p.locator('#wsMenu button', { hasText: 'Work' }).click(); await p.waitForFunction(() => /Work/.test(document.querySelector('#wsSwitch').innerText));
    ok(await at(p) === was && (await menu(p)).join() === SPACES.Work.join(), 'a robot that is open stays open in the new workspace', await at(p));
    // Every address there is today still opens, in the workspace that has it.
    const HOME = { profit: 'Command', money: 'Command', dashboards: 'Command', scorecard: 'Command', explore: 'Command', periods: 'Command', month: 'Command', trial: 'Command', jobs: 'Work', 'orders/work': 'Work', 'orders/drawings': 'Work', parts: 'Work', flow: 'Site', findings: 'Site', line: 'Site', today: 'Site', notes: 'Site', handover: 'Site', readers: 'Infrastructure', apps: 'Infrastructure' };
    for (const [h, name] of Object.entries(HOME)) { await p.evaluate(h => { location.hash = `#/${h}`; }, h); await p.waitForFunction(([h, n]) => location.hash === `#/${h}` && document.querySelector('#wsSwitch').innerText.includes(n) && document.querySelector('#page h1') && document.querySelector('#tabs [aria-current]'), [h, name], { timeout: 9000 }).catch(() => {});
      ok((await p.locator('#wsSwitch').innerText()).includes(name) && await p.locator('#tabs [aria-current]').count() > 0 && !await p.locator('#msg.bad').isVisible(), `#/${h} opens in ${name}`, `${await p.locator('#wsSwitch').innerText()} ${await p.locator('#msg').innerText()}`); }
    for (const h of ['rules', 'settings', 'system', 'agent']) { await p.evaluate(h => { location.hash = `#/${h}`; }, h); await p.waitForTimeout(500); ok((await p.locator('#wsSwitch').innerText()).includes('Infrastructure') && !await p.locator('#msg.bad').isVisible(), `#/${h} opens where you are`); }
    // UX-WS-7: back to the last workspace, with the choice one press further.
    await p.goto(`${L}app/?demo=1`); await p.waitForFunction(() => location.hash === '#/connections'); await p.click('#wsSwitch'); await p.locator('#wsMenu', { hasText: 'See all four' }).locator('a').click(); await p.waitForSelector('.ws-row'); ok(true, 'UX-WS-7 someone who comes back lands in their last workspace, and can open the choice');
    await p.context().close();

    // UX-JB-5: the same job, opened from a page of each workspace, is the same address.
    p = await open({ hash: '#/orders' }); await marked(p, 'orders');
    for (const [name, h] of [['Site', '#/production'], ['Work', '#/orders'], ['Work', '#/customers/pumps/orders'], ['Command', '#/business']]) {
      await p.evaluate(() => { location.hash = '#/settings'; }); await p.waitForSelector('#settingsForm');   // a job stays open when the workspace is switched
      await goTo(p, name); await p.evaluate(h => { location.hash = h; }, h); const a = p.locator('#page :is(td, .plead) a[href="#/job/j3"]:visible').first(); const there = await a.waitFor({ timeout: 12000 }).then(() => true, () => false);
      if (there) { await a.click(); await p.waitForSelector('.jb-stages'); } ok(there && await at(p) === '#/job/j3' && (await p.locator('#wsSwitch').innerText()).includes(name), `UX-JB-5 a job opened from ${h} is one address, and ${name} stays open`, `${await at(p)} ${there}`); }
    await p.context().close();
    // UX-WS-6: an order added in Work is in Command and Site at once, without the page being loaded again.
    p = await open({ hash: '#/orders' }); await p.waitForSelector('.od-tabs'); await p.evaluate(() => { window.same = 1; }); await goTo(p, 'Command'); const orders = () => p.locator('[data-fig="orders"] b').innerText(), before = await orders();
    await goTo(p, 'Work'); await p.evaluate(() => { location.hash = '#/jobs'; }); await p.waitForSelector('#jobForm'); await p.locator('details:has(#jobForm)').evaluateAll(ds => ds.forEach(d => { d.open = true; })); await p.fill('#jobForm [name=name]', 'Hinge plates'); await p.fill('#jobForm [name=qty]', '400'); await p.locator('#jobForm').evaluate(f => f.requestSubmit()); await p.waitForFunction(() => /Hinge plates/.test(document.querySelector('#page').innerText));
    await goTo(p, 'Command'); const after = await orders(), n = t => +t.split(' of ').at(-1); ok(n(after) === n(before) + 1, 'UX-WS-6 an order added in Work is counted in Command', `${before} then ${after}`);
    await goTo(p, 'Site'); await p.evaluate(() => { location.hash = '#/production'; }); await p.waitForFunction(() => /Hinge plates/.test(document.querySelector('#page').innerText), null, { timeout: 9000 }).catch(() => {}); ok(/Hinge plates/.test(await p.locator('#page').innerText()) && await p.evaluate(() => window.same === 1), 'and is on Site\'s Production, in the same visit'); await p.context().close();

    // A real customer's site: the choice first, then only the pages that work there.
    { const { signIn, STAGES } = require('../trial-backend.cjs'), c = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-IE' }); await signIn(c, await STAGES.trial()); p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errs.push(`trial ${e.message}`));
      await p.goto(`${L}app/`); await p.waitForSelector('.ws-row'); ok(true, 'a customer who signs in for the first time gets the choice');
      for (const name of NAMES) { await p.goto(`${L}app/#/workspaces`); await p.waitForSelector('.ws-row'); await p.locator('.ws-row', { hasText: name }).first().click(); await p.waitForFunction(n => document.querySelector('#wsSwitch')?.textContent.includes(n) && !document.querySelector('.ws-row') && document.querySelector('#tabs [aria-current]'), name); const keys = [...new Set(await p.$$eval('#tabs a[data-page], #tabs .ws-under a', as => as.map(a => a.getAttribute('href').slice(2))))];
        for (const k of keys) { await p.evaluate(k => { location.hash = `#/${k}`; }, k); await p.waitForFunction(k => document.querySelector(`#tabs a[href="#/${k}"][aria-current]`) && document.querySelector('#page h1'), k).catch(() => {}); ok(await p.locator('#page h1:visible').count() === 1 && !await p.locator('#msg.bad').isVisible(), `a customer's ${name}: ${k} works`, await p.locator('#msg').innerText()); }
        if (name === 'Work') { const n = ['stock', 'people', 'plan', 'quotes'].filter(w => keys.some(k => k.includes(w))).length; if (process.env.HALBERD_KEEPS === '1') ok(n === 4, 'and Work has every page that keeps records', keys.join()); else ok(!n, 'and Work leaves out the pages this site cannot keep yet', keys.join()); } }
      await p.context().close(); }

    // The business overview says what the pages it comes from say, in every demo.
    await Promise.all(['1', 'packing', 'welding', 'mixed'].map(async demo => { const q = await open({ demo, hash: '#/business' }); await q.waitForSelector('[data-fig="cost"]'); const fig = k => q.locator(`[data-fig="${k}"] b`).innerText(), cost = await fig('cost'), net = await fig('net');
      await q.waitForFunction(() => /^\d+$/.test(document.querySelector('[data-fig="yes"] b').innerText), null, { timeout: 30000 }).catch(() => {}); const yes = await fig('yes');
      await q.evaluate(() => { location.hash = '#/financials'; }); await q.waitForSelector('#fCost, [id="fCost"]', { state: 'attached' }); const said = await q.locator('#page').innerText(); ok(said.includes(cost) && said.includes(net), `${demo}: cost and saving are the ones on Financials`, `${cost} ${net}`);
      await q.evaluate(() => { location.hash = '#/approvals'; }); await q.waitForSelector('#apWaitH'); await q.waitForFunction(() => !document.querySelector('#page [data-redraw]')); const listed = await q.locator('section[aria-labelledby="apWaitH"] li[data-item]').count(); ok(+yes === listed, `${demo}: what waits for a yes is what Approvals lists`, `${yes} ${listed}`); await q.context().close(); }));
    ok(!errs.length, 'no page error', errs.slice(0, 3).join(' | '));
  } finally { await b.close(); }
  console.log(bad ? `workspaces: ${bad} FAILED` : 'workspaces: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
