// The cell (#/cell): every cell of each demo factory, the cutaway with its four parts, the bars, switching cells, a phone, and a
// customer's site: an approval shown before it is saved, one that fails, a robot of one day and a site without any.
//   node tools/checks/pages/cell.cjs <base url of dist/>
const { chromium } = require('playwright'), { STAGES, signIn } = require('../trial-backend.cjs');
const L = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  const open = async ({ demo = '1', site = null, width = 1440, hash = '#/cell', before } = {}) => { const touch = width < 600, c = await b.newContext({ viewport: { width, height: 900 }, locale: 'en-IE', hasTouch: touch, isMobile: touch }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(20000);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    if (site) await signIn(c, site); await before?.(c); await p.goto(`${L}app/${site ? '' : `?demo=${demo}`}${hash}`); await p.waitForSelector('#page :is(.clpage, .clnone) h1'); return p; };
  const done = async (p, at) => { ok(!p.errs.length, `${at}: no errors`, p.errs.join(' | ')); await p.context().close(); };
  const euros = t => (t.match(/−?€[\d,]+/) || [''])[0];
  const factory = async demo => { const p = await open({ demo }), keys = await p.locator('.clspot').evaluateAll(l => l.map(e => e.dataset.cell)); ok(keys.length > 2, `${demo}: its cells are on the plan`, keys.length);
    for (const key of keys) { await p.locator(`[data-cell="${key}"]`).click(); await p.waitForFunction(k => document.querySelector('.clspot[aria-current]')?.dataset.cell === k && document.querySelector('.clshut.in')?.naturalWidth > 0, key);
      const s = await p.evaluate(() => { const r = [...document.querySelectorAll('.cltag')].map(e => e.getBoundingClientRect()), v = document.querySelector('.clstage').getBoundingClientRect(), t = document.querySelector('.clpage').innerText;
        return { name: document.querySelector('.clside h1').innerText, broken: /undefined|NaN|null|\[object/.test(t), tags: r.length, over: r.filter((a, i) => r.some((q, j) => j > i && a.left < q.right && q.left < a.right && a.top < q.bottom - 1 && q.top < a.bottom - 1)).length, out: r.filter(a => a.top < v.top || a.bottom > v.bottom || a.left < v.left || a.right > v.right).length,
          week: document.querySelector('.clfig.big b').innerText, sum: document.querySelector('.clsum b')?.innerText, act: document.querySelectorAll('.cltag.act').length, calm: !!document.querySelector('.clcalm'), red: document.querySelector('.clspot[aria-current]').classList.contains('act'), hand: /repair is under way/.test(document.querySelector('#clAct').innerText) }; });
      ok(s.red !== s.calm || s.hand, `${demo}, ${s.name}: its mark on the plan says what the panel says`);
      ok(!s.broken && s.tags > 0, `${demo}, ${s.name}: each part has its reading`, JSON.stringify(s)); ok(!s.over && !s.out, `${demo}, ${s.name}: no name lies over another or off the picture`, `${s.over} ${s.out}`);
      ok(s.week === s.sum, `${demo}, ${s.name}: the bars add up to the figure on the left`, `${s.week} against ${s.sum}`); ok(s.calm || s.act > 0, `${demo}, ${s.name}: what needs action is marked on the cell`); }
    // Vermilion is for Act now only, and Watch has no colour of its own here.
    ok(await p.evaluate(() => { const ink = getComputedStyle(document.querySelector('.clpage')).color; return [...document.querySelectorAll('.cltag .smk.watch path')].every(e => getComputedStyle(e).fill === ink); }), `${demo}: Watch is in ink`);
    await done(p, demo); };
  const cut = async () => { const p = await open(); ok(/Cell 3/.test(await p.locator('.clside h1').innerText()), 'it opens on the cell that needs someone');
    await p.click('.clact'); await p.waitForSelector('.clstage.cut .clopen.in'); const t = await p.locator('#clCard').innerText();
    ok(/^Act now[\s\S]*Elbow[\s\S]*The trend[\s\S]*Profit at risk\s+€\d+[\s\S]*The fix/.test(t), 'pressing Act now shows the part, the trend, the profit at risk and the fix', t); ok(await p.locator('#clCard svg path').count() > 3, 'the trend is drawn');
    ok(await p.locator('#clCard button.nstep').isVisible() && await p.evaluate(() => { const r = document.querySelector('#clCard .nstep').getBoundingClientRect(), s = document.querySelector('.clstage').getBoundingClientRect(); return r.bottom <= s.bottom; }), 'its button is there without scrolling the card');
    ok(/\/j2$/.test(p.url()) && await p.evaluate(() => document.activeElement.id) === 'clCardH', 'the part is in the address and has the focus', p.url());
    await p.keyboard.press('Escape'); ok(!await p.locator('#clCard').isVisible() && await p.evaluate(() => document.activeElement.dataset.part) === 'j2', 'Escape closes the cell and goes back to the part');
    await p.click('.cltag[data-part=j1]'); await p.waitForSelector('#clCard .clline'); ok(/At its normal/.test(await p.locator('#clCard').innerText()), 'a part with nothing wrong shows its reading against its normal');
    await p.reload(); await p.waitForSelector('#clCard h2'); ok(/Shoulder/.test(await p.locator('#clCard').innerText()), 'the address opens the same part again'); await p.click('#clClose');
    await p.click('.clact'); await p.click('#clCard .nstep'); await p.click('dialog [data-answer=right]'); await p.waitForFunction(() => /approved fix/i.test(document.querySelector('#clCard')?.innerText || ''));
    ok(/Record the repair/.test(await p.locator('#clCard').innerText()) && /under way/.test(await p.locator('#clAct').innerText()), 'once approved, the card and the panel say so', await p.locator('#clAct').innerText());
    await p.click('.undobtn'); await p.waitForSelector('.clact'); ok(true, 'and Undo takes it back'); await done(p, 'the cutaway'); };
  const bars = async () => { const p = await open(), day = () => p.locator('#clSays h3').innerText(), first = await p.locator('.clsum').innerText();
    await p.click('[data-by=week]'); ok(await p.locator('#clBars > span').count() === 6 && await p.locator('.clsum').innerText() !== first && await p.evaluate(() => document.activeElement.dataset.by) === 'week', 'by week there are six bars, and the button keeps the focus');
    await p.focus('#clBars'); const was = await day(); await p.keyboard.press('ArrowLeft'); ok(await day() !== was, 'the arrow keys choose a bar', was); await p.click('[data-by=day]'); ok(await p.locator('#clBars > span').count() >= 28, 'by day there are four weeks');
    await p.locator('.clspot').first().click(); await p.waitForFunction(() => /Cell 1/.test(document.querySelector('.clside h1').innerText)); await p.goBack(); await p.waitForFunction(() => /Cell 3/.test(document.querySelector('.clside h1').innerText)); ok(true, 'Back returns to the cell before');
    await p.selectOption('#clPick', 'welding'); await p.waitForFunction(() => /Weld/.test(document.querySelector('.clside h1')?.innerText || '')); ok(/demo=welding#\/cell/.test(p.url()), 'the site is changed from here, on the same page', p.url()); await done(p, 'the bars'); };
  const phone = async () => { const p = await open({ width: 390 }); ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: nothing runs off the side'); const top = s => p.locator(s).evaluate(e => e.getBoundingClientRect().top);
    ok(await top('#clStage') < await top('.clfigs'), 'phone: the cell comes before the figures'); await p.tap('.clact'); await p.waitForSelector('#clCard h2'); ok(await p.locator('#clCard .nstep').isVisible(), 'phone: the fix is under the picture'); ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: nor once it is open'); await done(p, 'phone'); };
  // A customer's own site, with the save held back: first let through, then refused.
  const slow = async () => { let go, hold = true, refuse = false; const p = await open({ site: await STAGES.settled(), before: c => c.route(/rpc\/monitor_(save_settings|do_work|answer|save_lists)/, async r => { if (r.request().method() === 'OPTIONS') return r.fallback(); if (hold) await new Promise(f => { go = f; }); return refuse ? r.fulfill({ status: 500, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"message":"no"}' }) : r.fallback(); }) });
    const act = async () => { if (!await p.locator('#clCard h2').count()) await p.click('.clact'); await p.click('#clCard .nstep'); await p.click('dialog [data-answer=right]'); };
    await act(); await p.waitForSelector('.cldone'); ok(/Approved by you/.test(await p.locator('.cldone').innerText()), 'an approval shows at once, before it is saved'); refuse = true; hold = false; await p.waitForTimeout(100); go?.();
    await p.waitForFunction(() => !document.querySelector('.cldone') && document.querySelector('#clCard .nstep')); ok(true, 'one that is refused goes back to the question'); ok(!!(await p.locator('#toast, .toast, #msg, [role=status], [role=alert]').allInnerTexts()).join('').trim(), 'and says why');
    refuse = false; await act(); await p.waitForFunction(() => /Record the repair/.test(document.querySelector('#clCard')?.innerText || '')); ok(true, 'and it can be approved again'); p.errs = p.errs.filter(e => !/status of 500/.test(e)); await done(p, 'a customer\'s site'); };
  const young = async () => { let p = await open({ site: await STAGES.empty() }); ok(/first cell/.test(await p.locator('#page').innerText()) && await p.locator('a[href="#/connect"]').count() > 0, 'a site with no robot says what comes here and how to start'); await done(p, 'no robot');
    p = await open({ site: await STAGES.dayone() }); const t = await p.locator('#page').innerText(); ok(/Learning|learning/.test(t) && !/undefined|NaN|Infinity/.test(t), 'a robot of one day is learning, with no empty figure', t); await done(p, 'one day'); };
  const jobs = [...['1', 'packing', 'welding', 'mixed'].map(d => () => factory(d)), cut, bars, phone, slow, young], run = async () => { while (jobs.length) await jobs.shift()().catch(e => ok(false, 'went to the end', e.message.split('\n').slice(0, 4).join(' '))); };
  await Promise.all([run(), run(), run()]);
  await b.close(); process.exit(bad ? 1 : 0);
})();
