// Output by day and the quick actions on Site's Overview: each demo factory, three spans, mouse, touch and keys, and a phone.
//   node tools/checks/pages/output.cjs <base url of dist/>
const { chromium } = require('playwright');
const L = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  const open = async (demo, width = 1440, touch = false) => { const c = await b.newContext({ viewport: { width, height: touch ? 844 : 900 }, locale: 'en-IE', hasTouch: touch, isMobile: touch }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(20000);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    // The page redraws once more as it starts, so the chart may have to be brought back into view.
    await p.goto(`${L}app/?demo=${demo}#/overview`); await p.waitForSelector('#ovOut'); await p.waitForFunction(() => { if (document.querySelector('#ooSays h3')) return true; document.querySelector('#ovOut')?.scrollIntoView({ block: 'center' }); }, null, { polling: 250 }); await p.waitForFunction(() => !document.querySelector('#page [data-redraw], #page [data-sofar]')); return p; };
  const says = p => p.locator('#ooSays').innerText(), sum = p => p.locator('.oosum').innerText(), day = p => p.locator('#ooSays h3').innerText(), on = p => p.locator('.ooday.on').getAttribute('data-i');
  const done = async (p, at) => { ok(!p.errs.length, `${at}: no errors`, p.errs.join(' | ')); await p.context().close(); };
  const factory = async demo => { const p = await open(demo), head = await p.locator('[data-fig=parts] b').innerText();
    ok((await sum(p)).includes(head) || head === 'Learning', `${demo}: the 7 days say what the figure at the top says`, `${head} against ${await sum(p)}`);
    for (const n of [14, 28, 7]) { await p.click(`[data-span="${n}"]`); const bars = await p.locator('.ooday').count(); ok(bars === n, `${demo}: ${n} days show ${n}`, bars);
      const tall = await p.evaluate(() => { const r = document.querySelector('.ooplot').getBoundingClientRect(); return [...document.querySelectorAll('.ooday i')].filter(e => e.getBoundingClientRect().top < r.top - 3).length; }); ok(!tall, `${demo}: ${n} days: nothing stands above the axis`, tall);
      const over = await p.evaluate(() => { const r = [...document.querySelectorAll('.oodays i')].map(e => e.getBoundingClientRect()); return r.filter((x, i) => i && x.left < r[i - 1].right + 2).length; }); ok(!over, `${demo}: ${n} days: no two dates touch`, over);
      ok(await p.evaluate(() => document.activeElement?.dataset.span) === String(n), `${demo}: ${n} days: the button pressed keeps the focus`); }
    await done(p, demo); };
  const hands = async () => { const p = await open('1'); await p.locator('#ooBars').evaluate(e => e.scrollIntoView({ block: 'center' })); const r = await p.locator('#ooBars').boundingBox(), x = i => r.x + r.width * (i + .5) / 7, last = await day(p);
    await p.mouse.move(x(2), r.y + 50); const seen = await day(p); ok(seen !== last && await on(p) === '2', 'pointing at a day shows it', seen);
    await p.mouse.move(x(2), r.y - 60); ok(await day(p) === last, 'and moving away brings back the day that was picked', await day(p));
    await p.mouse.click(x(3), r.y + 50); const kept = await day(p); await p.mouse.move(r.x + r.width + 80, r.y + 50, { steps: 6 }); ok(await day(p) === kept, 'a press keeps the day while the mouse crosses the others', await day(p));
    await p.focus('#ooBars'); await p.keyboard.press('ArrowLeft'); ok(await on(p) === '2', 'the left arrow goes a day back', await on(p)); await p.keyboard.press('End'); ok(await on(p) === '6', 'End goes to the last day');
    const t = await p.locator('#ooBars').getAttribute('aria-valuetext'); ok((await says(p)).includes(t.split('. ')[0]) && /parts|working day|readings/.test(t), 'a screen reader hears the same day and its output', t);
    // The step beside an urgent item, without opening it.
    const act = p.locator('#ovMargin .nyact button'); ok(await act.count() > 0, 'an urgent item has its next step beside it'); const item = await act.first().getAttribute('data-item'), was = await act.first().innerText(); await act.first().click();
    await p.waitForSelector('dialog[open] [data-answer=right]'); await p.click('dialog [data-answer=right]'); await p.waitForFunction(([i, w]) => { const e = document.querySelector(`#ovMargin li[data-item="${CSS.escape(i)}"]`); return !e || e.querySelector('.nyact button')?.innerText !== w; }, [item, was]);
    ok(!await p.locator('dialog[open]').count() && /overview/.test(p.url()), 'answering it there moves it on, on the same page', p.url()); ok(await p.locator('#ooSays h3').count() === 1, 'and the chart is still there'); await done(p, 'by hand'); };
  const phone = async () => { const p = await open('1', 390, true); await p.locator('#ooBars').scrollIntoViewIfNeeded(); const r = await p.locator('#ooBars').boundingBox(); await p.touchscreen.tap(r.x + r.width * 2.5 / 7, r.y + 60);
    ok(await on(p) === '2', 'phone: a tap picks a day', await on(p)); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: nothing runs off the side'); await done(p, 'phone'); };
  await Promise.all([...['1', 'packing', 'welding', 'mixed'].map(factory), hands(), phone()].map(j => j.catch(e => ok(false, 'went to the end', e.message.split('\n').slice(0, 3).join(' ')))));
  await b.close(); process.exit(bad ? 1 : 0);
})();
