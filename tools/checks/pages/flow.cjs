// Flow (#/flow) in the demo: the forecast and what waits, adding a part and an instruction that survive a reload, a shift
// played back with the keyboard, the links on a robot's and an order's record; at 1440 and 390, with no errors.
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const fits = async what => ok(await p.evaluate(w => document.documentElement.scrollWidth <= w, width), `${width}: ${what} fits`);
    const go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); };
    await p.goto(`${BASE}app/?demo=1#/flow`); await p.waitForSelector('.fl-out', { timeout: 15000 });
    ok(/At this pace .+ parts|No working hours|Needs two days/.test(await p.locator('.plead').innerText()), `${width}: the page opens on the forecast`);
    ok(await p.locator('.fl-out tbody tr').count() === 3, `${width}: each robot has a forecast`);
    ok(await p.locator('.fl section:nth-of-type(2) :is(tbody tr, .fl-why li, .empty)').count() > 0, `${width}: what waits is shown or explained`);
    ok(await p.locator('#page h1').count() === 1, `${width}: one heading`); await fits('the output view');

    await go('#/flow/parts', '.fl-parts');
    ok(await p.locator('.fl-parts tbody tr').count() === 4, `${width}: four example parts`);
    await p.click('#flAdd'); await p.click('#flPart [type="submit"]'); await p.waitForSelector('#flPart [role="alert"], .fl-form [role="alert"]');
    ok(true, `${width}: an empty part is refused with a reason`);
    await p.fill('#flPart [name="name"]', 'Test bracket'); await p.selectOption('[data-step="0"] [name="station"]', '20235300101'); await p.fill('[data-step="0"] [name="minutes"]', '2.5');
    await p.click('[data-more="route"]'); ok(await p.inputValue('#flPart [name="name"]') === 'Test bracket', `${width}: adding a step keeps what was typed`);
    await p.selectOption('[data-step="1"] [name="station"]', '20225300417'); await p.fill('[data-step="1"] [name="minutes"]', '1'); await p.fill('[data-step="0"] [name="setup"]', '15'); await p.check('[data-step="1"] [name="whole"]'); await fits('the part form');
    await p.click('#flPart [type="submit"]'); await p.waitForFunction(() => document.querySelectorAll('.fl-parts tbody tr').length === 5);
    ok(/15 min to set up/.test(await p.locator('.fl-parts').innerText()) && /once the whole order is there/.test(await p.locator('.fl-parts').innerText()), `${width}: set-up and waiting for the whole order are listed`);
    await p.click('#flAddNote'); await p.selectOption('#flNote [name="about"]', 'station:20235300101'); await p.fill('#flNote [name="title"]', 'Test instruction');
    await p.fill('#flNote [name="link"]', 'http://example.com/a'); await p.click('#flNote [type="submit"]'); await p.waitForSelector('.fl-form [role="alert"]');
    ok(true, `${width}: a link that isn't https is refused`);
    await p.fill('#flNote [name="link"]', 'https://example.com/a'); await p.click('#flNote [type="submit"]'); await p.waitForFunction(() => !document.getElementById('flNote'));
    await p.reload(); await p.waitForSelector('.fl-parts', { timeout: 15000 });
    ok((await p.locator('.fl-parts').innerText()).includes('Test bracket'), `${width}: the part survives a reload`);
    const link = p.locator('.fl-notes a[href="https://example.com/a"]');
    ok(await link.count() === 1 && await link.getAttribute('rel') === 'noopener' && await link.getAttribute('target') === '_blank', `${width}: the instruction survives, its link opens in a new tab`);
    await fits('the parts view');

    await go('#/flow/replay', '#flMap svg');
    // A finished shift: one that began an hour or two ago ends, and stops playing by itself, before pause is pressed.
    const whole = await p.locator('#flShift option').evaluateAll(o => o.find(x => !/so far/.test(x.textContent)).value); await p.selectOption('#flShift', whole); await p.waitForFunction(() => +document.getElementById('flAt').max >= 4 && document.querySelector('#flMap svg'));
    const first = await p.locator('#flTime').innerText();
    await p.focus('#flAt'); await p.keyboard.press('ArrowRight');
    const second = await p.locator('#flTime').innerText();
    ok(first !== second && await p.getAttribute('#flAt', 'aria-valuetext') === second, `${width}: the slider works from the keyboard`, `${first} / ${second}`);
    ok(await p.locator('#flRows tbody tr').count() >= 3, `${width}: the hour is told station by station`);
    await p.click('#flPlay'); ok(await p.locator('#flPlay').innerText() === 'Pause', `${width}: play`);
    await p.waitForFunction(t => document.getElementById('flTime').textContent !== t, second, { timeout: 8000 });
    await p.click('#flPlay'); ok(await p.locator('#flPlay').innerText() === 'Play', `${width}: pause`);
    // Only the hour replayed: no status of today on any item, in its tooltip or as a fading.
    const tips = await p.locator('#flMap [data-tip]').evaluateAll(els => els.map(e => `${e.dataset.tip} ${e.getAttribute('aria-label') || ''}`));
    ok(tips.length > 0 && !tips.some(t => /\b(working|idle|offline|fault|stopped)\b/i.test(t.replace(/\d+ made.*/g, ''))) && await p.locator('#flMap [id^="pvPale"]').count() === 0, `${width}: the plan shows nothing from today`, tips.join(' | ').slice(0, 400));
    if (width === 1440) {
      const gap = await p.evaluate(() => { const [a, b] = document.querySelectorAll('.fl-replay > div'); return b.getBoundingClientRect().left - Math.max(a.getBoundingClientRect().right, a.querySelector('svg').getBoundingClientRect().right); });
      ok(gap >= 20, `${width}: the plan and the table have a gap`, gap);
    }
    ok(await p.locator('#flMap [tabindex]').count() === 0, `${width}: nothing in the drawing takes focus`); await fits('the replay');

    await go('#/robot/20235300101/config', '#flLinks .ws-dl');
    // The box is filled, emptied for a moment and filled again as the newer areas arrive, so its words are read in the same moment they are found.
    const links = await p.waitForFunction(() => { const t = document.querySelector('#flLinks')?.innerText || ''; return /Test bracket/.test(t) && t; }, null, { timeout: 8000 }).then(h => h.jsonValue()).catch(() => p.locator('#flLinks').innerText());
    ok(/Gripper/.test(links) && /CNC lathe/.test(links) && /Test instruction/.test(links) && /Test bracket/.test(links), `${width}: the robot's record links it`, links.slice(0, 300));
    await fits('the robot record');
    await go('#/job/j2/engineering', '#flJob ol'); ok((await p.locator('#flJob').innerText()).includes('Checks on every fiftieth piece'), `${width}: the order shows its route and instruction`); await fits('the order');
    for (const f of ['packing', 'welding', 'mixed']) {
      await p.goto(`${BASE}app/?demo=${f}#/flow`); await p.waitForSelector('.fl-out', { timeout: 15000 });
      ok(await p.locator('.fl-out tbody tr').count() >= 3, `${width}: ${f} is forecast`); await fits(f);
      await go('#/flow/replay', '#flMap svg'); await fits(`${f} replay`);
    }
    // Left before the slow parts arrive: nothing is drawn into a page that has gone.
    const slow = await b.newContext({ viewport: { width, height: 900 } }), q = await slow.newPage(); q.on('pageerror', e => errs.push(`left early: ${e.message}`)); await q.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    await q.goto(`${BASE}app/?demo=1#/overview`); await q.waitForSelector('#page h1'); await q.route(u => /flow-page/.test(u.pathname), async r => { await new Promise(s => setTimeout(s, 1200)); await r.continue(); });
    for (const h of ['#/job/j3/engineering', '#/tasks']) { await q.evaluate(h => { location.hash = h; }, h); await q.waitForTimeout(800); } await q.waitForTimeout(1200); await slow.close();
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  await b.close(); console.log(bad ? `flow: ${bad} FAILED` : 'flow: all fine'); process.exit(bad ? 1 : 0);
})();
