// Approvals: what waits is on the page, the one form asks with its facts and keeps each answer through a reload, a problem
// answered "yes" joins the decisions once, and one history of it can be opened. At 1440 and 390 wide, with no errors.
const { show } = require('../inbox-row.cjs'), { signIn, STAGES, pair } = require('../trial-backend.cjs'); const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const open = async (hash = '#/approvals') => { await p.goto(`${BASE}app/?demo=1${hash}`); await p.waitForSelector('#page h1'); await p.waitForSelector(hash.split('/').length > 2 ? '.ap-hist' : '.ap-sec'); await p.waitForFunction(() => !document.querySelector('[data-redraw]')); };
    const fits = async what => ok(await p.evaluate(w => document.documentElement.scrollWidth <= w, width), `${width}: ${what} fits`);
    const rows = () => p.locator('.ap-table tbody tr').allInnerTexts();
    await open();
    ok(/waits? for your yes/.test(await p.locator('.plead').innerText()), `${width}: it opens on what waits`);
    const waiting = await p.locator('section[aria-labelledby=apWaitH] .ap-list > li').count();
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
    const first = p.locator('section[aria-labelledby=apCheckH] li:has(button[data-next="answer"])').first(), title = (await first.locator('.ap-t').innerText()).trim(), before = (await rows()).length;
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
  // "See the detail": the one form on a waiting item. Changes asked, then a yes, then the yes taken back.
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    await p.goto(`${BASE}app/?demo=mixed#/approvals`); await p.waitForSelector('[data-detail]', { timeout: 20000 });
    const dlg = p.locator('dialog.ap-dlg'), id = await p.locator('[data-detail]').first().getAttribute('data-detail');
    const row = p.locator(`.ap-list li[data-item="${id}"]`), title = (await row.locator('.ap-t').innerText()).trim();
    const listed = async answer => (await p.locator('.ap-table tbody tr').allInnerTexts()).filter(r => r.startsWith(title) && r.includes(answer)).length;
    const more = async () => { while (await p.locator('#apMore').count()) await p.locator('#apMore').click(); };
    await row.locator('[data-detail]').click(); await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Request changes' }).click(); await dlg.locator('input[name=why]').fill('Do it on Friday.');
    await dlg.getByRole('button', { name: 'Send back' }).click(); await dlg.waitFor({ state: 'detached' });
    await row.locator('.ap-back').waitFor();
    ok(/Do it on Friday/.test(await row.innerText()) && await listed('Changes asked') === 1, `${width}: changes asked show on the waiting row and in Decided`);
    await row.locator('[data-detail]').click(); await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Approve' }).click(); await dlg.waitFor({ state: 'detached' });
    await row.waitFor({ state: 'detached' }); await p.locator('#undoBar').waitFor(); await more();
    ok(!(await p.locator('#apBackH').locator('..').filter({ hasText: title }).count()), `${width}: once approved it is not still sent back`);
    ok(await listed('Approved') === 1, `${width}: the yes is listed once`, await listed('Approved'));
    await p.locator('#undoBar button').click(); await row.waitFor(); await more();
    ok(await listed('Approved') === 0, `${width}: taken back, it no longer reads as approved`);
    ok(/Do it on Friday/.test(await row.innerText()), `${width}: and the request for changes stands again`);
    // Reject: the change first, then the answer.
    await row.locator('[data-detail]').click(); await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Reject' }).click(); await dlg.locator('input[name=why]').fill('Not this month.');
    await dlg.getByRole('button', { name: 'Reject' }).last().click(); await dlg.waitFor({ state: 'detached' });
    await row.waitFor({ state: 'detached' }); await more();
    ok(await listed('Rejected') === 1, `${width}: the no is listed once`);
    ok(!errs.length, `${width}: the form: no errors`, errs.slice(0, 3).join(' | '));
    // The real-problem question and the finding's page ask for changes too.
    await p.goto(`${BASE}app/?demo=1#/approvals`); await p.waitForSelector('.ap-sec');
    const q = p.locator('.ap-list li:has(button[data-next="answer"])').first(), qid = await q.getAttribute('data-item');
    await q.locator('button[data-next="answer"]').click(); const real = p.locator('dialog.fixdlg'); await real.waitFor();
    await real.getByRole('button', { name: 'Request changes' }).click(); await real.locator('input[name=cause]').fill('Look at the hose first.');
    await real.getByRole('button', { name: 'Send back' }).click(); await real.waitFor({ state: 'detached' });
    const qrow = p.locator(`.ap-list li[data-item="${qid}"]`); await qrow.locator('.ap-back').waitFor();
    ok(/Look at the hose first/.test(await qrow.innerText()), `${width}: changes asked at the question show on the row`);
    await qrow.locator('.ap-t a').click(); await p.waitForSelector('#fdAnswer');
    await p.check('#fdAnswer input[value=right]'); await p.click('#fdAnswer [type=submit]'); await p.locator('#fdBack').waitFor();
    await p.waitForTimeout(1100);   // a time is kept to the second: the second request has to be the later one
    await p.locator('#fdAsk').click(); await dlg.waitFor(); await dlg.locator('input[name=why]').fill('Order the part first.');
    await dlg.getByRole('button', { name: 'Send back' }).click(); await dlg.waitFor({ state: 'detached' });
    await p.locator('#fdBack', { hasText: 'Order the part first' }).waitFor();
    await p.click('#fdApprove [type=submit]'); await p.locator('#fdHistory li[data-step="approved"]').waitFor();
    ok(await p.locator('#fdHistory li[data-step="approved"]').count() === 1, `${width}: approved on the finding page, its history says so once`);
    ok(await p.locator('#fdBack').isHidden(), `${width}: and nothing is still sent back there`);
    // Machines and mobile robots have their history on their own pages.
    for (const hash of ['machine/', 'fleet/']) {
      await p.goto(`${BASE}app/?demo=mixed#/fleet`); await p.waitForSelector(`a[href^="#/${hash}"]`, { state: 'attached', timeout: 20000 });
      const href = await p.locator(`a[href^="#/${hash}"]`).first().getAttribute('href');
      await p.goto(`${BASE}app/?demo=mixed${href}/history`); await p.waitForSelector('#apRec h2', { timeout: 20000 });
      ok(/History/.test(await p.locator('#apRec').innerText()), `${width}: ${hash.slice(0, -1)} has its history`);
    }
    ok(!errs.length, `${width}: the other places: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
  // Taking one thing back takes back that one: "Put back" on an old task leaves the newer yes, and undoing a dismissal
  // on the Overview leaves what was decided before.
  {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const KEY = 'halberd.demo.work.shop'; const kept = () => p.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), KEY);
    const keep = list => p.evaluate(([k, l]) => localStorage.setItem(k, JSON.stringify(l)), [KEY, list]);
    await p.goto(`${BASE}app/?demo=1#/tasks`); await p.waitForSelector('#page h1');
    const now = Math.floor(Date.now() / 1000), task = (id, by, at) => ({ id, title: `Repair approved by ${by}`, issue: '20235300101:Grip time', source: 'person', by, at, state: 'open', owner: '', due: '' });
    await keep([task('wnew', 'Cy', now - 3600), task('wold', 'Ann', now - 13 * 86400)]);
    await p.reload(); await p.waitForSelector('.ib-row'); await (await show(p, '.ib-row[data-item="task:wold"]')).locator('[data-back="wold"]').click(); await p.locator('[data-back="wold"]').waitFor({ state: 'detached' });
    const left = (await kept()).map(t => t.id);
    ok(left.includes('wnew') && !left.includes('wold'), 'Put back on the old task leaves the new yes standing', left.join(' '));
    // On Overview: two arms that have only a suggestion, as in a demo the first five of the inbox are all problems.
    const own = await b.newContext({ viewport: { width: 1440, height: 900 } }), row = await signIn(own, await pair()), o = await own.newPage(); await own.route(/\/areas-/, r => r.abort()); o.on('pageerror', e => errs.push(e.message)); await o.goto(`${BASE}app/#/overview`);
    const dismiss = async () => { await o.locator('[data-sno]').first().click(); await o.locator('.nysform [type=submit]').click(); await o.locator('#undoBar').waitFor(); };
    await o.waitForSelector('[data-sno]', { timeout: 20000 }); await dismiss();
    const key = row.settings.work.find(t => t.state === 'dismissed').key;
    row.db.lists.work = [{ id: 'wbefore', key, title: 'Taken up before', source: 'halberd', by: 'Bo', at: now - 60 * 86400, state: 'done', closedBy: 'Bo', closedAt: now - 59 * 86400 },
      { id: 'wno', key, title: 'Refused before that', source: 'halberd', by: 'Ann', at: now - 90 * 86400, state: 'dismissed', closedAt: now - 90 * 86400 }];
    await o.reload(); await o.waitForSelector('[data-sno]', { timeout: 20000 }); await dismiss(); ok(row.settings.work.length === 3, 'a dismissal on the Overview is kept'); await o.locator('#undoBar button').click();
    for (let k = 0; k < 40 && row.settings.work.length > 2; k++) await o.waitForTimeout(100);
    const after = row.settings.work.filter(t => t.key === key).map(t => t.id); await own.close();
    ok(after.join(' ') === 'wbefore wno', 'and Undo leaves the earlier decisions', after.join(' '));
    ok(!errs.length, 'taking back: no errors', errs.slice(0, 3).join(' | ')); await c.close();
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
