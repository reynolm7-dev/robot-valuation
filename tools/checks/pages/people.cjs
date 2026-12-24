// People and safety records: the page opens on what needs someone; a person, an incident, a signed test and a change to a
// robot's tooling can be added and are still there after a reload; the report's figures match the Safety page; all four demo
// factories draw it; it fits 1440 and 390 and logs no error.
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const go = async (hash, wait) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(wait, { timeout: 15000 }); };
    const text = sel => p.locator(sel).first().innerText();
    const fits = async what => { const w = await p.evaluate(() => document.documentElement.scrollWidth); ok(w <= width, `${width}: ${what} fits`, w); };
    const submit = id => p.click(`form[data-form="${id}"] [type=submit]`);
    await p.goto(`${BASE}app/?demo=1#/people`); await p.waitForSelector('.pe-need', { timeout: 20000 });
    ok(/need|open|review|person/i.test(await text('.plead')), `${width}: the lead says what needs someone`, await text('.plead'));
    ok(await p.locator('.pe-need li').count() >= 3 && await p.locator('.pe-cover tbody tr').count() >= 3, `${width}: needs and who can do what are listed`);
    await fits('People');
    await p.click('.phacts [data-open="person"]');
    await p.fill('form[data-form="person"] [name=name]', 'Apprentice, early shift');
    await p.locator('form[data-form="person"] input[type=checkbox]').first().check();
    await submit('person'); await p.waitForFunction(() => document.querySelector('.pe-team')?.textContent.includes('Apprentice, early shift'));
    await p.reload(); await p.waitForSelector('.pe-team');
    ok((await text('.pe-team')).includes('Apprentice, early shift'), `${width}: the new person is still there after a reload`);
    await go('#/people/safety', '.pe-list');
    ok(/not a legal accident report/i.test(await text('#peBody')), `${width}: the incident section says what it is not`);
    await p.click('.phacts [data-open="incident"]');
    await p.fill('form[data-form="incident"] [name=what]', 'A fixture pin was left on the floor by the cell.');
    await submit('incident'); await p.waitForFunction(() => document.querySelector('#peBody')?.textContent.includes('fixture pin'));
    await p.click('[data-open="acceptance"]');
    await p.selectOption('form[data-form="acceptance"] [name=asset]', { index: 1 });
    await p.fill('form[data-form="acceptance"] [name=c1]', 'The stop button stops the arm'); await p.check('form[data-form="acceptance"] [name=p1]');
    await p.fill('form[data-form="acceptance"] [name=signed]', 'Line lead');
    await submit('acceptance'); await p.click('dialog.askdlg button[value=yes]');
    await p.waitForFunction(() => document.querySelector('#peBody')?.textContent.includes('Signed by Line lead'));
    await fits('Safety records');
    await p.reload(); await p.waitForSelector('.pe-list');
    const after = await text('#peBody');
    ok(after.includes('fixture pin') && after.includes('Signed by Line lead'), `${width}: the incident and the signed test survive a reload`);
    await go('#/safety', '#sSince');
    const tile = await p.evaluate(() => [...document.querySelectorAll('.kpis > *')].map(x => x.textContent));
    await go('#/people', '.phacts a'); await p.click('.phacts a'); await p.waitForSelector('.pe-report');
    const rep = await text('.pe-report'), m = rep.match(/Safety page: (\d+) safety stops?, (\d+) of them/);
    // Each tile starts with its figure; no emergency stop reads "None".
    const nums = tile.map(t => +(t.match(/^\d+/)?.[0] ?? 0));
    ok(m && +m[1] === nums[0] && +m[2] === nums[1], `${width}: the report's last 7 days match the Safety page`, `${m?.slice(1)} against ${nums}`);
    await fits('the report');
    await p.emulateMedia({ media: 'print' });
    ok(!await p.locator('header.top').isVisible() && await p.locator('.pe-report').isVisible(), `${width}: printing keeps the report and drops the app's frame`);
    await p.emulateMedia({ media: 'screen' });
    await go('#/robot/20235300102/logbook', '#peRobot .pe-dl');
    await p.click('#peRobot [data-open="tooling"]');
    await p.fill('#peRobot form[data-form="tooling"] [name=what]', 'Vacuum cup size'); await p.click('#peRobot form[data-form="tooling"] [type=submit]');
    await p.waitForFunction(() => document.querySelector('#peRobot')?.textContent.includes('Vacuum cup size'));
    await p.reload(); await p.waitForSelector('#peRobot .pe-dl');
    ok((await text('#peRobot')).includes('Vacuum cup size'), `${width}: a change on the robot's record survives a reload`);
    ok(await p.locator('#peRobot .pe-limits tbody tr').count() === 4, `${width}: the four limits are shown against the readings`);
    await fits('the robot\'s record');
    await go('#/people/machines', '#peBody table'); await fits('Machines\' records');
    await p.click('#peBody tbody a'); await p.waitForSelector('#peMachine .pe-dl'); await fits('one machine');
    for (const f of ['packing', 'welding', 'mixed']) {
      await p.goto(`${BASE}app/?demo=${f}#/people`); await p.waitForSelector('.pe-cover', { timeout: 20000 });
      ok(await p.locator('.pe-need li').count() >= 2, `${width}: ${f} has examples`); await fits(f);
    }
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  await b.close(); console.log(bad ? `people: ${bad} FAILED` : 'people: all fine'); process.exit(bad ? 1 : 0);
})();
