// The same next step on every page (monitor/nextstep.mjs): a problem goes from the Overview to a recorded repair in six presses
// or fewer without leaving it; the card, the panel, the map, the robot's pages, Today and Tasks word the step the same way; each
// panel has one solid button; Escape steps back and focus returns. usage: node tools/checks/nextstep.cjs http://127.0.0.1:8130/
const { chromium } = require('playwright');
const L = process.argv[2] || 'http://127.0.0.1:8130/', SHOP = '20225300417', ISSUE = `${SHOP}:Safety stops`;
let bad = 0; const ok = (c, m, extra = '') => { if (!c) bad++; console.log(`${c ? 'ok' : 'FAIL'}  ${m}${c ? '' : ` ${extra}`}`); };
(async () => {
  const b = await chromium.launch(), all = [];
  const open = async (demo = '1', width = 1440) => { const c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, locale: 'en-IE', hasTouch: width < 700 }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(8000); all.push(p);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
    await p.goto(`${L}app/?demo=${demo}#/overview`); await p.waitForSelector('#ovMargin .nyi'); await p.waitForTimeout(300); return p; };
  const go = async (p, h) => { await p.evaluate(x => { if (location.hash === `#/${x}`) return; document.querySelector('#page h1')?.remove(); location.hash = `#/${x}`; }, h); await p.waitForSelector('#page h1'); await p.waitForTimeout(400); };
  // Buttons and links drawn solid (the accent colour behind them) inside a panel.
  const solid = (p, sel) => p.evaluate(s => { const probe = document.createElement('i'); probe.style.background = 'var(--accent)'; document.body.append(probe); const a = getComputedStyle(probe).backgroundColor; probe.remove();
    return [...document.querySelectorAll(`${s} button, ${s} a, ${s} summary`)].filter(e => e.getClientRects().length && getComputedStyle(e).backgroundColor === a).map(e => e.innerText.trim()); }, sel);
  const text = async (p, sel) => (await p.locator(sel).first().innerText()).trim();
  const focus = p => p.evaluate(() => { const e = document.activeElement; return `${e.closest('#ovCard') ? 'card ' : e.closest('#ovMargin') ? 'panel ' : ''}${e.id || e.className?.baseVal || e.className || e.tagName}`; });
  const PICK = `#ovMargin [data-pick="${SHOP}"]`, READ = 'Say if it is a real problem', REC = 'Record the repair';

  await Promise.all([1440, 390].map(async w => { const p = await open('1', w), t = `${w}px`; let n = 0; const press = async f => { await f(); n++; await p.waitForTimeout(350); };
    await press(() => p.click(PICK)); ok(await text(p, '#ovCard .nstep') === READ, `${t}: the card asks whether it is real`); ok((await solid(p, '#ovCard')).join() === READ, `${t}: and that is its one solid button`, await solid(p, '#ovCard'));
    await press(() => p.click('#ovCard .nstep')); ok(await p.locator('dialog[open] #realH').count() === 1, `${t}: the question opens over the Overview`);
    ok(/fixture|cable/.test(await p.locator('dialog[open]').innerText()), `${t}: it says what would be approved`); ok((await solid(p, 'dialog[open]')).join() === 'Yes, approve the repair', `${t}: one solid button in the question`, await solid(p, 'dialog[open]'));
    ok(await p.evaluate(() => document.activeElement.tagName !== 'BUTTON'), `${t}: no answer is chosen for them`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(/card.*nstep/.test(await focus(p)), `${t}: Escape leaves it, and focus goes back to the button`, await focus(p));
    await p.click('#ovCard .nstep'); await press(() => p.click('dialog [data-answer=right]')); ok(await text(p, '#ovCard .nstep') === REC, `${t}: next, record the repair`); ok((await solid(p, '#ovCard')).join() === REC, `${t}: still one solid button`, await solid(p, '#ovCard'));
    await press(() => p.click('#ovCard .nstep')); await press(() => p.locator('dialog.fixdlg input[name=what]').first().check()); await press(() => p.click('dialog.fixdlg [type=submit]'));
    ok(/checking the repair/.test(await text(p, '#ovCard .nstep')) && !(await solid(p, '#ovCard')).length, `${t}: then there is nothing to press while Halberd checks`, await text(p, '#ovCard'));
    ok(n <= 6, `${t}: ${n} presses to a recorded repair`); ok(await p.evaluate(() => location.hash) === '#/overview', `${t}: without leaving the Overview`);
    await go(p, `finding/${encodeURIComponent(ISSUE)}`); await p.waitForSelector('#fdSteps'); const is = await p.locator('#fdSteps > li').evaluateAll(e => e.map(x => `${x.dataset.step}:${x.dataset.is}`));
    ok(is.join() === 'found:done,confirmed:done,approved:done,done:done,checked:now', `${t}: the record keeps every step apart`, is.join()); }));

  // One wording on every page that shows the problem.
  const p = await open(), seen = {}; const word = async (h, sel) => { await go(p, h); seen[h] = await text(p, sel); };
  await p.click(PICK); await p.click('#ovCardWhy'); await p.waitForSelector('#ovPanelH'); seen.panel = await text(p, '#ovMargin .nstep'); ok((await solid(p, '#ovMargin')).length === 1, 'the panel has one solid button', await solid(p, '#ovMargin'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(/ovCardWhy/.test(await focus(p)), 'Escape closes the panel, and focus goes back to Why', await focus(p));
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(await p.locator('#ovCard').count() === 0 && /fv-item/.test(await focus(p)), 'and again closes the card, back to the robot', await focus(p));
  await word('today', `.todo li:has(a[href*="${SHOP}"]) .nstep`); await word('tasks', `[data-item="${ISSUE}"] .nstep`); await word(`robots/${SHOP}`, '#vpanel .nstep'); ok((await solid(p, '#vpanel')).length === 1, 'the robot panel has one solid button', await solid(p, '#vpanel'));
  await word(`robot/${SHOP}/machine`, '.sg .nstep'); ok((await solid(p, '.sg')).length <= 1, 'the record has one solid button among its suggestions', await solid(p, '.sg'));
  await go(p, 'map'); await p.click(`#mapPanel [data-pick="${SHOP}"]`); await p.waitForTimeout(200); seen.map = await text(p, '#mapPanel .nstep'); ok((await solid(p, '#mapPanel')).length === 1, 'the map panel has one solid button', await solid(p, '#mapPanel'));
  ok(Object.values(seen).every(x => x === READ), 'every page asks for the same next step', JSON.stringify(seen));
  // From the map panel, as from the card: approve, then record.
  await p.click('#mapPanel .nstep'); await p.click('dialog [data-answer=right]'); await p.waitForTimeout(400); ok(await text(p, '#mapPanel .nstep') === REC, 'the map panel goes on to the next step', await text(p, '#mapPanel'));
  for (const [h, sel] of [[`robots/${SHOP}`, '#vpanel .nstep'], [`robot/${SHOP}/machine`, '.sg .nstep'], ['tasks', '.wk-grp:has(#wkOpen) .nstep']]) { await go(p, h); ok(await text(p, sel) === REC, `${h} too`, await text(p, sel)); }

  // Undo takes back the approval and the answer that came with it.
  const u = await open(); await u.click(PICK); await u.click('#ovCard .nstep'); await u.click('dialog [data-answer=right]'); await u.waitForSelector('#undoBar'); await u.click('#undoBar button'); await u.waitForTimeout(400);
  ok(await text(u, '#ovCard .nstep') === READ, 'Undo goes back to the question', await text(u, '#ovCard')); await go(u, `finding/${encodeURIComponent(ISSUE)}`); await u.waitForSelector('#fdSteps'); ok(await u.locator('#fdAnswer').count() === 1, 'and the finding is new again');
  // Confirmed on its page but not approved: the Overview asks for the approval, after a reload too.
  await u.check('#fdAnswer [value=right]'); await u.click('#fdAnswer [type=submit]'); await u.waitForSelector('#fdApprove'); await u.evaluate(() => { location.hash = '#/overview'; }); await u.reload(); await u.waitForSelector('#ovMargin .nyi'); await u.waitForTimeout(1200); await u.click(PICK);
  ok(await text(u, '#ovCard .nstep') === 'Approve the repair', 'a confirmed problem asks to approve the repair', await text(u, '#ovCard')); ok(/What to do/.test(await text(u, '#ovCard')), 'and says what is approved');

  // The other answers.
  const q = await open(); await q.click(PICK); await q.click('#ovCard .nstep'); await q.click('dialog [data-answer=wrong]'); await q.click('dialog [type=submit]'); ok(/Say why/.test(await text(q, 'dialog .fixerr')), '"No" needs a reason'); await q.click('dialog [data-back]'); ok(await q.isVisible('dialog [data-answer=right]'), 'and can be taken back');
  await q.click('dialog [data-answer=partly]'); await q.fill('dialog [name=cause]', 'A loose cable'); await q.click('dialog [type=submit]'); await q.waitForTimeout(400); ok(await text(q, '#ovCard .nstep') === REC, '"Partly" keeps the cause and approves');
  // An order, and a robot at its normal.
  await go(q, 'tasks'); const o = q.locator('[data-item^="order:"]').first(); ok((await o.locator('.nstep').innerText()).trim() === 'Open the order', 'a late order opens'); await o.locator('.nstep').click(); await q.waitForSelector('#jobShareBtn'); await q.waitForTimeout(200);
  ok((await solid(q, '#page')).join() === 'Make a task', 'and its own page asks for the next step, once', await solid(q, '#page')); await q.click('#page .nstep'); await q.waitForTimeout(400); ok(await text(q, '#page .nstep') === 'Mark done', 'which is then to finish it');
  await go(q, 'overview'); await q.evaluate(() => { const has = new Set([...document.querySelectorAll('#ovMargin [data-pick]')].map(e => e.dataset.pick)); [...document.querySelectorAll('#ovFloor .fv-item')].find(e => !has.has(e.dataset.id) && !/Act now|Watch|Service|due/i.test(e.getAttribute('aria-label'))).dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await q.waitForSelector('#ovCard');
  ok((await solid(q, '#ovCard')).join() === 'Open the full record', 'one at its normal opens its record', await solid(q, '#ovCard'));
  const errs = all.flatMap(x => x.errs); ok(!errs.length, 'no errors', errs[0]);
  await b.close(); console.log(bad ? `${bad} FAILED` : 'next step: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
