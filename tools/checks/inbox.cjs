// The inbox is one list (monitor/inbox.mjs): the Overview, Today, Tasks and the count in the menu give the same numbers and
// the same names; a problem leads to its finding in one press from every page that lists it; and taking on a problem nobody has
// confirmed asks first. usage: node tools/checks/inbox.cjs http://127.0.0.1:8130/
const { chromium } = require('playwright'), { show } = require('./inbox-row.cjs');
const L = process.argv[2] || 'http://127.0.0.1:8130/', SHOP = '20225300417';
let bad = 0; const ok = (c, m, extra = '') => { if (!c) bad++; console.log(`${c ? 'ok' : 'FAIL'}  ${m}${c ? '' : ` ${extra}`}`); };
(async () => {
  const b = await chromium.launch();
  // The newer areas join after the first page (areas.js); every demo has a purchase request among them, so the count then has one to approve.
  const whole = p => p.waitForFunction(() => /to approve/.test(document.getElementById('railTasksN').closest('a').getAttribute('aria-label')) && [...performance.getEntriesByType('resource')].some(r => /\/needs-stock-/.test(r.name)) && +document.getElementById('railTasksN').textContent > 12, null, { timeout: 15000 });
  const open = async (demo, width = 1440, touch = false) => { const c = await b.newContext({ viewport: { width, height: touch ? 844 : 900 }, locale: 'en-IE', hasTouch: touch, isMobile: touch }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(8000); p.setDefaultNavigationTimeout(20000);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
    await p.goto(`${L}app/?demo=${demo}#/overview`); await p.waitForSelector('#ovMargin h2'); await whole(p); return p; };
  const go = async (p, h) => { await p.evaluate(x => { if (location.hash === `#/${x}`) return; document.querySelector('#page h1')?.remove(); location.hash = `#/${x}`; }, h); await p.waitForSelector('#page h1'); await p.waitForTimeout(250); };
  const counts = p => p.evaluate(() => document.querySelector('#page [data-inbox]')?.dataset.inbox || '');
  const badge = p => p.evaluate(() => { const n = document.getElementById('railTasksN'); return [n.hidden ? 0 : +n.textContent, n.closest('a').getAttribute('aria-label')]; });
  await Promise.all(['1', 'packing', 'welding', 'mixed'].map(async demo => { const p = await open(demo), seen = {};
    for (const h of ['overview', 'today', 'tasks']) { await go(p, h); seen[h] = await counts(p); const [n, label] = await badge(p), sum = (seen[h].match(/\d+/g) || []).reduce((s, x) => s + +x, 0);
      ok(n === sum && (!n || label === `Inbox: ${seen[h]}`), `${demo}: the menu count matches ${h}`, `${n}, ${label} / ${seen[h]}`); }
    ok(seen.overview && seen.overview === seen.today && seen.today === seen.tasks, `${demo}: one count on three pages (${seen.tasks})`, JSON.stringify(seen));
    const rows = await p.evaluate(() => ['wkAction', 'wkApprove'].map(x => document.querySelectorAll(`section[aria-labelledby=${x}] .ib-row`).length)), of = w => +(seen.tasks.match(new RegExp(`(\\d+) to ${w}`)) || [0, 0])[1];
    ok(rows.join() === [of('act on') + of('review'), of('approve')].join(), `${demo}: the Inbox lists what it counts`, `${rows} / ${seen.tasks}`);
    await go(p, 'agent'); ok((await badge(p))[1] === `Inbox: ${seen.tasks}`, `${demo}: and George's page`, (await badge(p))[1]);
    ok(!p.errs.length, `${demo}: no errors`, p.errs[0]); await p.context().close(); }));

  // One problem, one name, one press to its finding.
  const p = await open('1'); await go(p, 'findings');
  const find = await p.evaluate(s => { const a = [...document.querySelectorAll('#fdRows tr a')].find(x => x.getAttribute('href').includes(s)); return a && a.textContent.trim(); }, SHOP);
  ok(!!find, `the shop's problem on Findings: ${find}`);
  const LEADS = `a[href^="#/finding/${SHOP}"]`;
  for (const h of ['overview', 'today', 'tasks', `robots/${SHOP}`, `robot/${SHOP}`, 'maintenance', 'safety', 'intelligence']) { await go(p, h);
    if (h === 'overview') { await p.locator(`#ovMargin [data-pick="${SHOP}"]`).click(); await p.waitForSelector('#ovCard'); } if (h === 'tasks') await show(p, `.ib-row[data-item^="${SHOP}:"]`);
    const r = await p.evaluate(([w, sel]) => ({ name: document.body.innerText.toLowerCase().includes(w.toLowerCase()), link: [...document.querySelectorAll(sel)].some(a => a.getBoundingClientRect().height > 0) }), [find, LEADS]);
    ok(r.name && r.link, `${h}: the same name, and a link to the finding`, JSON.stringify(r)); }

  // Taking on a problem nobody has confirmed asks first, and saves both.
  await go(p, 'tasks'); const row = p.locator(`.ib-row[data-item="${SHOP}:Safety stops"]`), ana = '.wk-grp:has(#wkProgress) .ib-row:has-text("With Ana")', before = await counts(p);
  await row.locator('.nstep').click();
  await p.waitForSelector('dialog[open] #realH'); ok(await p.evaluate(() => document.activeElement.id) === 'realH', 'its button asks whether it is a real problem, and chooses no answer');
  ok(/What would be done: /.test(await p.locator('dialog[open]').innerText()), 'and says what would be done');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(await p.locator('dialog[open]').count() === 0 && await counts(p) === before, 'leaving the question changes nothing');
  await row.locator('.nstep').click(); await p.locator('dialog summary', { hasText: 'Set an owner and a due date' }).click(); await p.locator('dialog input[name=owner]').fill('Ana'); await p.locator('dialog [data-answer=right]').click(); await p.waitForTimeout(500);
  ok(await row.count() === 0 && await p.locator(ana).count() === 1, 'then it is an open task with its owner');
  const n = s => (s.match(/\d+/g) || []).reduce((a, x) => a + +x, 0); ok(n(await counts(p)) === n(before) - 1, 'and one less needs someone', `${before} / ${await counts(p)}`);
  await go(p, 'overview'); ok(await p.locator(`#ovMargin [data-pick="${SHOP}"]`).count() === 0, 'Overview lists it no more'); if (!await p.locator('#ovCard').count()) await p.click(`#ovFloor .fv-item[data-id="${SHOP}"] .fv-hit`); await p.click('#ovCardWhy'); ok(/With Ana\./.test(await p.locator('#ovMargin').innerText()), 'and the robot\'s panel on the floor says who has it');
  await go(p, `finding/${encodeURIComponent(`${SHOP}:Safety stops`)}`); await p.waitForSelector('#fdSteps'); ok(await p.locator('#fdSteps > li[data-step="approved"]').getAttribute('data-is') !== 'todo' && await p.locator('#fdAnswer').count() === 0, 'and the finding is confirmed and approved');
  await go(p, 'tasks'); await (await show(p, ana)).locator('[data-back]').click(); await p.waitForTimeout(400); ok(await counts(p) === before, 'Put back returns it', `${before} / ${await counts(p)}`);

  // No problem after all: it leaves every list, with the reason kept.
  const q = await open('1'), was = await counts(q); await go(q, 'today'); const li = q.locator('.todo li').filter({ hasText: find }).first();
  await li.locator('.nstep').click(); await q.locator('dialog [data-answer=wrong]').click(); await q.locator('dialog input[name=cause]').fill('We tested the stop'); await q.locator('dialog [type=submit]').click(); await q.waitForTimeout(900);
  ok(n(await counts(q)) === n(was) - 1, 'answered "not a problem": Today drops it', `${was} / ${await counts(q)}`);
  await q.reload(); await q.waitForSelector('#page h1'); await go(q, 'overview'); await whole(q); await q.waitForFunction(() => document.querySelector('#ovMargin [data-inbox]') && !document.querySelector('#page [data-sofar], #page [data-redraw]'), null, { timeout: 20000 });   // until then it says "so far"
  ok(!(await q.locator('#ovMargin').innerText()).includes(find) && await q.locator(`#ovMargin [data-pick="${SHOP}"]`).count() === 0, 'the Overview stays without it after a reload');
  // Every way of saying no on Tasks takes the item off the list and the count.
  const t = await open('1'); await go(t, 'tasks');
  let dis = 0, no = 0; for (const r of (await t.locator('section[aria-labelledby=wkAction] .ib-row').all()).slice(0, 8)) { const full = await show(t, r); dis += await full.locator('[data-dismiss]').count(); no += await full.locator('[data-no]').count(); } ok(dis === 0 && no > 0, 'only a suggestion can be dismissed; a listed problem stays until it is answered');
  let had = n(await counts(t)); const pal = t.locator('.ib-row[data-item="m:m-pal:Alarms"]'), order = t.locator(`.ib-row[data-item="${await t.locator('.ib-row[data-item^="order:"]').first().getAttribute('data-item')}"]`);
  await (await show(t, pal)).locator('[data-no]').click(); await t.waitForSelector('dialog[open] #realH');
  ok(await t.evaluate(() => document.activeElement.name) === 'cause' && !await t.locator('dialog [data-answer=right]').isVisible(), '"Not a problem" asks why');
  await t.locator('dialog [data-back]').click(); ok(await t.locator('dialog [data-answer=right]').isVisible() && !await t.locator('dialog input[name=cause]').isVisible(), 'and can go back to the three answers');
  await t.locator('dialog [data-answer=wrong]').click(); await t.locator('dialog [type=submit]').click(); ok(/Say why/.test(await t.locator('dialog .fixerr').innerText()), 'saying no needs a reason');
  await t.locator('dialog input[name=cause]').fill('We ran out of pallets'); await t.locator('dialog [type=submit]').click(); await t.waitForTimeout(900);
  ok(await pal.count() === 0 && n(await counts(t)) === --had, 'and takes a machine\'s problem off Tasks', await counts(t));
  await (await show(t, order)).locator('[data-settle]').click(); await t.waitForTimeout(500);
  ok(await order.count() === 0 && n(await counts(t)) === --had, 'Done takes the late order off Tasks', await counts(t));
  // A double press makes one task, and Undo takes back the task and the answer that came with it. On a phone's screen.
  const u = await open('1', 390, true), had0 = await counts(u); await u.locator(`#ovMargin [data-pick="${SHOP}"]`).click(); await u.locator('#ovCard .nstep').click(); await u.waitForSelector('dialog[open] #realH');
  const fits = () => u.evaluate(() => { const d = document.querySelector('dialog[open]'), r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= 390 && r.top >= 0 && r.bottom <= 844 && d.scrollHeight <= d.clientHeight + 1 && [...d.querySelectorAll('button, summary')].every(e => !e.getClientRects().length || Math.round(e.getBoundingClientRect().height) >= 44); });   // 43.99997 is 44, seen while the dialog fades in
  ok(await fits(), 'the question fits a phone, with presses 44px high');
  await u.locator('dialog [data-answer=partly]').click(); ok(await fits() && await u.locator('dialog [type=submit]').innerText() === 'Approve the repair', 'so does its second step'); await u.locator('dialog [data-back]').click();
  await u.locator('dialog [data-answer=right]').dblclick(); await u.waitForTimeout(500);
  await go(u, 'tasks'); ok(await u.locator('.wk-grp:has(#wkOpen) .wk-row').count() === 1, 'a double press makes one task');
  ok(!u.errs.length, 'no errors on the phone', u.errs[0]); await u.context().close();
  const v = await open('1'); await v.locator(`#ovMargin [data-pick="${SHOP}"]`).click(); await v.locator('#ovCard .nstep').click(); await v.locator('dialog [data-answer=right]').click();
  await v.locator('#undoBar button').click(); await v.waitForTimeout(500); ok(await counts(v) === had0, 'Undo returns the count', `${had0} / ${await counts(v)}`);
  await go(v, 'tasks'); ok(await v.locator('.wk-grp:has(#wkOpen) .wk-row').count() === 0, 'no task is left');
  await go(v, `finding/${encodeURIComponent(`${SHOP}:Safety stops`)}`); await v.waitForSelector('#fdSteps'); ok(await v.locator('#fdAnswer').count() === 1, 'and the finding is unanswered again');
  ok(!p.errs.length && !q.errs.length && !t.errs.length && !v.errs.length, 'no errors', [...p.errs, ...q.errs, ...t.errs, ...v.errs][0]);
  await b.close(); console.log(bad ? `${bad} FAILED` : 'inbox: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
