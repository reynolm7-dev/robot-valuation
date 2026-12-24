// Readers (#/readers): readings received and their gaps, limits as a dry run that survives a reload, gateway readings and
// the equipment list, and a team page that claims no roles. At 1440 and 390 wide, with no errors and no sideways scroll.
const { chromium } = require('playwright');
const { STAGES, signIn } = require('../trial-backend.cjs');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const fits = async what => ok(await p.evaluate(w => document.documentElement.scrollWidth <= w && document.querySelectorAll('#page h1').length === 1, width), `${width}: ${what} fits and has one heading`);
    const lead = () => p.locator('#page .plead').innerText();
    await p.goto(`${BASE}app/?demo=1#/readers`); await p.waitForSelector('.rd-receipts');
    ok(/Every planned hour/.test(await lead()), `${width}: the lead says what arrived`, await lead());
    ok(await p.locator('.rd-receipts tbody tr').count() === 3, `${width}: one row for each robot`);
    await fits('Readings');
    await p.click('#rdGap'); await p.waitForSelector('#rdGaps .rd-list li');
    ok(/missing readings/.test(await lead()) && /No file arrived/.test(await p.locator('.rd').innerText()), `${width}: the example gap is named`, await lead());
    ok(await p.evaluate(() => document.activeElement?.id === 'rdGap'), `${width}: focus stays on the button`);
    await p.click('#rdGap'); await p.click('[data-days="28"]'); await p.waitForSelector('[data-days="28"][aria-pressed="true"]');
    ok(!/\bwas off\b/i.test(await p.locator('#page').innerText()), `${width}: a gap never says a robot was off`);

    await p.click('.subnav a[href="#/readers/alerts"]'); await p.waitForSelector('#rdLimit');
    ok((await p.locator('.rd form .rd-acts').allInnerTexts()).every(x => /nothing is sent/.test(x) && /this browser only/.test(x)), `${width}: each form says it is a dry run kept in this browser`);
    ok(!/email/i.test(await p.locator('.rd').innerText()), `${width}: no email is promised`);
    ok(!/programs in your factory/.test(await p.locator('#page').innerText()), `${width}: the line about readers is not on Alerts`);
    ok(/Your limit only|Both/.test(await p.locator('.rd-dry').innerText()), `${width}: the dry run says which spoke`);
    await p.selectOption('#rdLimit [name="check"]', 'producing'); await p.fill('#rdLimit [name="watch"]', '50'); await p.fill('#rdLimit [name="act"]', '80');
    await p.click('#rdLimit button[value="try"]'); await p.waitForTimeout(200);
    ok(/below Watch/.test(await p.locator('#msg').innerText()), `${width}: numbers the wrong way round are refused`);
    await p.fill('#rdLimit [name="watch"]', '85'); await p.fill('#rdLimit [name="act"]', '60');
    await p.click('#rdLimit button[value="keep"]'); await p.waitForFunction(() => /Time producing/.test(document.querySelector('#rdLim .rd-list')?.textContent));
    await p.fill('#rdRoutine [name="who"]', 'Night lead'); await p.click('#rdRoutine button[value="keep"]');
    await p.waitForFunction(() => /Night lead/.test(document.querySelector('#rdRou .rd-list')?.textContent));
    await p.fill('#rdEsc [name="who0"]', 'Cell lead'); await p.click('#rdEsc button[value="keep"]');
    await p.waitForFunction(() => /Would tell Cell lead/.test(document.querySelector('.rd').textContent));
    await p.reload(); await p.waitForSelector('#rdLimit');
    const t = await p.locator('.rd').innerText();
    ok(/Time producing/.test(t) && /Night lead/.test(t) && /Would tell Cell lead/.test(t), `${width}: what was kept survives a reload`);
    await fits('Alerts');

    await p.click('.subnav a[href="#/readers/machines"]'); await p.waitForSelector('#rdCnc');
    const m = await p.locator('.rd').innerText();
    ok(/simulated machine only/.test(m) && /Spindle load/.test(m), `${width}: CNC readings, and how far the reader is tested`);
    await p.click('.rd-more summary');
    await fits('Machines');
    await p.click('.subnav a[href="#/readers/team"]'); await p.waitForSelector('#rdTeam');
    ok(/Roles aren't available yet/.test(await lead()) && /add only people you'd trust/.test(await p.locator('.rd').innerText()) && !/tested|SQL/.test(await p.locator('.rd').innerText()) && await p.locator('.rd table').count() === 0, `${width}: no role is claimed where none is enforced`);
    await fits('Team');
    await p.click('.subnav a[href="#/readers/machines"]'); await p.waitForSelector('.rd-eq');
    const n = await p.locator('.rd-eq tbody tr').count();
    await p.locator('.rd-eq [data-drop]').first().click(); await p.waitForFunction(k => document.querySelectorAll('.rd-eq tbody tr').length === k - 1, n);
    await p.reload(); await p.waitForSelector('.rd-eq');
    ok(await p.locator('.rd-eq tbody tr').count() === n - 1, `${width}: a machine taken off the list stays off`);
    for (const f of ['packing', 'welding', 'mixed']) {
      await p.goto(`${BASE}app/?demo=${f}#/readers`); await p.waitForSelector('.rd-receipts');
      ok(await p.locator('.rd-receipts tbody tr').count() >= 3, `${width}: ${f} has its robots`);
      await p.goto(`${BASE}app/?demo=${f}#/readers/alerts`); await p.waitForSelector('.rd-dry');
      await p.goto(`${BASE}app/?demo=${f}#/readers/machines`); await p.waitForSelector('.rd-eq');
      await fits(`${f} Machines`);
    }
    await p.goto(`${BASE}app/?demo=1#/connections`); await p.waitForSelector('.cxlinks a[href="#/readers"]');
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  // A signed-in site, against the pretend backend: judged by today's clock, so three days of silence are three days of gap.
  const site = await STAGES.settled(), lastAt = Math.max(...site.hours.map(h => Date.parse(h.periodTo)));
  const real = async (later, hours = site.hours, team = 404) => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), errs = [];
    await signIn(c, { ...site, hours });
    await c.route('**/rpc/monitor_list_members', x => x.fulfill({ status: team, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ message: team === 404 ? 'Could not find the function public.monitor_list_members(p_site) in the schema cache' : 'the database is busy' }) }));
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.clock.setFixedTime(new Date(lastAt + later));
    await p.goto(`${BASE}app/#/readers`); await p.waitForSelector('#page .rd');
    return { c, p, errs, text: () => p.locator('#page').innerText() };
  };
  let r = await real(3 * 864e5);
  ok(/missing readings/.test(await r.text()), 'real: a silent reader shows its gap', (await r.text()).slice(0, 300));
  ok(/Halberd loads the last 42 days/.test(await r.text()), 'real: says from when it counts');
  ok(!/Show what a gap looks like|Simulated/.test(await r.text()), 'real: no examples');
  await r.p.click('.subnav a[href="#/readers/team"]'); await r.p.waitForSelector('#rdTeam');
  ok(/Roles aren't available yet/.test(await r.text()), 'real: no roles claimed where the database has none');
  await r.p.click('.subnav a[href="#/readers/machines"]'); await r.p.waitForSelector('#rdCnc');
  await r.p.click('.subnav a[href="#/readers/alerts"]'); await r.p.waitForSelector('#rdLimit');
  ok(await r.p.locator('button[value="keep"]').count() === 0, 'real: nothing offers to keep what cannot be kept');
  ok(!r.errs.filter(e => !/404/.test(e)).length, 'real: no errors', r.errs.slice(0, 3).join(' | ')); await r.c.close();
  r = await real(5 * 864e5, site.hours, 500);
  ok(/has sent no readings since/.test(await r.text()), 'real: long silence is said as silence', (await r.text()).slice(0, 300));
  await r.p.click('.subnav a[href="#/readers/team"]'); await r.p.waitForFunction(() => /could not be loaded/.test(document.querySelector('#page .plead')?.textContent));
  ok(!/can do everything|aren't available/.test(await r.text()), 'real: a failed load says it failed, not that there are no roles');
  await r.c.close();
  r = await real(60 * 864e5, []);
  const names = Object.values(site.settings.robots)[0].name;
  ok((await r.text()).includes(names) && !/Every planned hour/.test(await r.text()), 'real: a robot silent for longer than is loaded is still listed, not fine', (await r.text()).slice(0, 300));
  await r.c.close();
  await b.close(); console.log(bad ? `readers: ${bad} FAILED` : 'readers: all fine'); process.exit(bad ? 1 : 0);
})();
