// Approvals: what waits is on the page, the one form asks with its facts and keeps each answer through a reload, a problem
// answered "yes" joins the decisions once, and one history of it can be opened. At 1440 and 390 wide, with no errors.
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const open = async (hash = '#/approvals') => { await p.goto(`${BASE}app/?demo=1${hash}`); await p.waitForSelector('#page h1'); await p.waitForSelector(hash.split('/').length > 2 ? '.ap-hist' : '.ap-sec'); };
    const fits = async what => ok(await p.evaluate(w => document.documentElement.scrollWidth <= w, width), `${width}: ${what} fits`);
    const rows = () => p.locator('.ap-table tbody tr').allInnerTexts();
    await open();
    ok(/waits? for your yes/.test(await p.locator('.plead').innerText()), `${width}: it opens on what waits`);
    const waiting = await p.locator('.ap-list').first().locator('li').count();
    ok(waiting > 0 && await p.locator('#page h1').count() === 1, `${width}: the waiting list is there under one heading`, waiting);
    ok(/Every member of this site can approve/.test(await p.locator('#apRuleH').locator('..').innerText()), `${width}: the limit says everyone may approve`);
    await fits('the page');

    // The form, on the request that was sent back.
    await p.locator('[data-again]').first().click();
    const dlg = p.locator('dialog.ap-dlg'); await dlg.waitFor();
    const text = await dlg.innerText();
    ok(/Cost/.test(text) && /Who can approve/.test(text) && /Decided before/.test(text) && /does not change a machine or an order/.test(text), `${width}: the form gives the facts`, text);
    ok(await p.evaluate(() => document.activeElement?.id === 'apH'), `${width}: focus starts on the question, not on Approve`);
    await dlg.getByRole('button', { name: 'Reject' }).click();
    await dlg.getByRole('button', { name: 'Reject' }).last().click();
    ok(/Say why/.test(await dlg.locator('.fixerr').innerText()), `${width}: rejecting asks why`);
    await dlg.locator('input[name=why]').fill('The joint was looked at on Monday.');
    await dlg.getByRole('button', { name: 'Reject' }).last().click();
    await dlg.waitFor({ state: 'detached' });
    await p.waitForSelector('[data-again]', { state: 'detached' });
    await p.reload(); await p.waitForSelector('.ap-table');
    const after = await rows();
    ok(after.filter(r => r.includes('The joint was looked at on Monday.')).length === 1 && !await p.locator('[data-again]').count(), `${width}: the rejection is kept through a reload, listed once`, after.join(' | '));

    // Yes to a problem: one press asks, one answers, and the decision is listed once.
    const first = p.locator('.ap-list').first().locator('li').first(), title = (await first.locator('.ap-t').innerText()).trim(), before = (await rows()).length;
    await first.locator('button[data-next="answer"]').click();
    const real = p.locator('dialog.fixdlg'); await real.waitFor();
    ok(/Who can approve/.test(await real.textContent()), `${width}: the real-problem question carries the same facts`);
    await real.getByRole('button', { name: 'Yes, approve the repair' }).click();
    await p.waitForFunction(n => document.querySelectorAll('.ap-table tbody tr').length > n, before);
    ok((await rows()).filter(r => r.startsWith(title)).length === 1, `${width}: the approval is listed once`, (await rows()).join(' | '));
    await p.reload(); await p.waitForSelector('.ap-table');
    ok((await rows()).filter(r => r.startsWith(title)).length === 1, `${width}: and is still there after a reload`);

    // Its history.
    await p.locator('.ap-table tbody a', { hasText: title }).first().click(); await p.waitForSelector('.ap-hist');
    const steps = await p.locator('.ap-hist li').evaluateAll(l => l.map(x => x.dataset.step));
    ok(['found', 'confirmed', 'approved'].every(s => steps.filter(x => x === s).length === 1) && steps.indexOf('found') < steps.indexOf('approved') && !steps.includes('note'), `${width}: found, confirmed and approved, in order, once each`, steps.join(' '));
    await fits('the history');
    // The demo's finished example: every step of it.
    await open();
    await p.locator('.ap-table tbody a', { hasText: 'The gripper is slow to close' }).last().click(); await p.waitForSelector('.ap-hist');
    const all = await p.locator('.ap-hist li').evaluateAll(l => l.map(x => x.dataset.step));
    ok(all.join(' ') === 'found confirmed approved assigned repaired checked', `${width}: a finished repair reads from found to checked`, all.join(' '));
    // The finding's own page: the same facts beside its yes, and the same history under its details.
    await open();
    await p.locator('.ap-table tbody a', { hasText: title }).first().click(); await p.waitForSelector('.ap-hist');
    await p.evaluate(h => { location.hash = h; }, await p.locator('.phead .pback a').getAttribute('href')); await p.waitForSelector('#fdHistory .ap-hist');
    ok(await p.locator('#fdHistory li').count() === steps.length, `${width}: the finding's page has the same history`);
    await fits('the finding');
    // A robot's history.
    await open('#/approvals/robot/20235300101');
    ok(await p.locator('.ap-hist li').count() > 3 && /^History of Cell 1/.test(await p.locator('#page h1').innerText()), `${width}: a robot has its history`);
    await fits('a robot\'s history');
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  // The other demo factories open with something decided.
  const c = await b.newContext(), p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
  for (const demo of ['packing', 'welding', 'mixed']) {
    await p.goto(`${BASE}app/?demo=${demo}#/approvals`); await p.waitForSelector('.ap-table', { timeout: 15000 });
    ok(await p.locator('.ap-table tbody tr').count() >= 3, `${demo}: decisions are listed`);
  }
  ok(!errs.length, 'the other factories: no errors', errs.join(' | '));
  await b.close(); process.exit(bad ? 1 : 0);
})();
