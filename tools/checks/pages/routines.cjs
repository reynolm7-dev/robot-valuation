// A routine as a drawing: its cards, lines and counts, adding and taking off steps, what a new trigger drops, saving, keys and a phone.
//   node tools/checks/pages/routines.cjs <base url of dist/> [folder for pictures]
const { chromium } = require('playwright');
const L = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  const open = async (hash, width = 1440) => { const c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, locale: 'en-IE', deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: width < 700 }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(20000);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    await p.goto(`${L}app/?demo=1#/${hash}`); await p.waitForSelector(hash === 'rules' ? '[data-tmpl]' : '.rfcard'); return p; };
  const cards = p => p.locator('.rfcard').evaluateAll(l => l.map(x => x.dataset.card)), text = (p, k) => p.locator(`[data-card="${k}"]`).innerText(), says = p => p.locator('#ruleSays').innerText(), on = p => p.locator('.rfcard[aria-pressed=true]').getAttribute('data-card');
  const done = async (p, at) => { ok(!p.errs.length, `${at}: no errors`, p.errs.join(' | ')); await p.context().close(); };
  const build = async () => { const p = await open('rules/new');
    ok((await cards(p)).join() === 'when,if,todo,add' && /Add a condition/.test(await text(p, 'if')), 'a new one: what starts it, a place for a condition, one action and a place for more', await cards(p));
    await p.selectOption('#rfPanel [name=check]', 'Any check'); await p.selectOption('#rfPanel [name=level]', 'watch'); ok(/Any check reaches Watch/.test(await text(p, 'when')), 'the card says what the panel was set to', await text(p, 'when'));
    const all = +/([\d,]+) times? in 28/.exec(await text(p, 'when'))?.[1].replace(',', ''); ok(all > 1, 'and how often it happened', all);
    await p.click('[data-card="if"]'); await p.locator('#rfPanel [name=robot]').first().check(); const some = /(\d+) of (\d+) let through/.exec(await text(p, 'if')); ok(some && +some[2] === all && +some[1] < all, 'a condition says how many it lets through', some && some[0]);
    ok(new RegExp(`^${some?.[1]} time`, 'm').test(await text(p, 'todo')) && (await p.locator('#ruleTry b').first().innerText()).startsWith(some?.[1]), 'the action and the dry run count the same', await text(p, 'todo'));
    await p.locator('#rfPanel [name=window]').check(); await p.selectOption('#rfPanel [name=from]', '20'); ok(/between 20:00 and 06:00/.test(await text(p, 'if')), 'and it takes hours too', await text(p, 'if'));
    await p.click('[data-card="add"]'); await p.click('[data-add="email"]'); await p.click('[data-card="todo"]'); await p.fill('#rfPanel [name=who]', 'Ana'); ok((await cards(p)).join() === 'when,if,todo,email,add' && /For Ana/.test(await text(p, 'todo')), 'an action is added, and a to-do is for someone', await cards(p));
    await p.click('[data-card="when"]'); await p.selectOption('#rfPanel [name=type]', 'job'); ok((await cards(p)).join() === 'when,todo,add' && /Every time counts/.test(await p.locator('#rfFlow').innerText()), 'a trigger that fits neither takes the email and the condition off', await cards(p));
    ok(/Email.*taken off/.test(await p.locator('.toast, #msg').allInnerTexts().then(x => x.join(' '))), 'and says so');
    await p.click('[data-card="add"]'); ok(await p.locator('[data-add="chat"]').isDisabled(), 'chat can\'t be picked for it');
    await p.click('[data-card="todo"]'); await p.click('[data-off="todo"]'); await p.fill('[name=name]', 'Nothing yet'); await p.click('#ruleForm [type=submit]'); ok(/at least one thing/.test(await p.locator('#ruleErr').innerText()) && await on(p) === 'add', 'with nothing to do it is not saved, and the place to add one opens', await p.locator('#ruleErr').innerText());
    await p.click('[data-add="note"]'); const line = await says(p); await p.click('#ruleForm [type=submit]'); await p.waitForSelector('.ruletable'); ok((await p.locator('.ruletable').innerText()).includes(line), 'saved, it is on the list in the same words', line);
    await p.reload(); await p.waitForSelector('.ruletable'); await p.click('.ruletable a:has-text("Nothing yet")'); await p.waitForSelector('.rfcard'); ok((await cards(p)).join() === 'when,note,add' && await says(p) === line, 'after a reload it opens as it was drawn', await cards(p));
    await p.fill('[name=name]', 'Changed'); await p.click('#ruleCancel'); await p.waitForSelector('.ruletable'); ok(!/Changed/.test(await p.locator('.ruletable').innerText()), 'Cancel keeps nothing');
    await p.click('.ruletable a:has-text("Nothing yet")'); await p.click('#ruleDel'); await p.click('dialog[open] button[value=yes]'); await p.waitForSelector('.ruletable'); await p.waitForFunction(() => !/Nothing yet/.test(document.querySelector('.ruletable').innerText)); ok(true, 'and it can be removed'); await done(p, 'building one'); };
  const look = async width => { const p = await open('rules', width); await p.click('[data-tmpl="1"]'); await p.waitForSelector('.rfcard'); ok((await cards(p)).join() === 'when,if,workorder,note,add', `${width}: a starting point opens as a drawing`, await cards(p));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: nothing runs off the side`);
    const hit = await p.evaluate(() => { const r = [...document.querySelectorAll('.rfcard')].map(x => x.getBoundingClientRect()); return r.some((a, i) => r.some((c, k) => k > i && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom)); }); ok(!hit, `${width}: no two cards overlap`);
    await p.focus('[data-card="when"]'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); ok(await on(p) === 'workorder' && await p.evaluate(() => document.activeElement.dataset.card) === 'workorder', `${width}: the arrow keys go along the drawing, and Enter picks`, await on(p));
    await p.waitForTimeout(600); const r = await p.locator('#rfPanel').boundingBox(); ok(r.y < (width < 700 ? 844 : 900), `${width}: what was picked is on the screen`, r.y);
    if (SHOTS) { await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/routine-${width}.png`, fullPage: true }); } await done(p, width); };
  await Promise.all([build(), look(1440), look(820), look(390)].map(j => j.catch(e => ok(false, 'went to the end', e.message.split('\n').slice(0, 3).join(' ')))));
  await b.close(); process.exit(bad ? 1 : 0);
})();
