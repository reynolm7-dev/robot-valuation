// The inbox is one list (monitor/inbox.mjs): the Overview, Today, Tasks and the count in the menu give the same numbers and
// the same names; a problem leads to its finding in one press from every page that lists it; and taking on a problem nobody has
// confirmed asks first. usage: node tools/checks/inbox.cjs http://127.0.0.1:8130/
const { chromium } = require('playwright');
const L = process.argv[2] || 'http://127.0.0.1:8130/', SHOP = '20225300417';
let bad = 0; const ok = (c, m, extra = '') => { if (!c) bad++; console.log(`${c ? 'ok' : 'FAIL'}  ${m}${c ? '' : ` ${extra}`}`); };
(async () => {
  const b = await chromium.launch();
  const open = async (demo, width = 1440, touch = false) => { const c = await b.newContext({ viewport: { width, height: touch ? 844 : 900 }, locale: 'en-IE', hasTouch: touch, isMobile: touch }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(8000);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
    await p.goto(`${L}app/?demo=${demo}#/overview`); await p.waitForSelector('#ovMargin h2'); return p; };
  const go = async (p, h) => { await p.evaluate(x => { if (location.hash === `#/${x}`) return; document.querySelector('#page h1')?.remove(); location.hash = `#/${x}`; }, h); await p.waitForSelector('#page h1'); await p.waitForTimeout(250); };
  const counts = p => p.evaluate(() => document.querySelector('#page [data-inbox]')?.dataset.inbox || '');
  const badge = p => p.evaluate(() => { const n = document.getElementById('railTasksN'); return [n.hidden ? 0 : +n.textContent, n.closest('a').getAttribute('aria-label')]; });
  await Promise.all(['1', 'packing', 'welding', 'mixed'].map(async demo => { const p = await open(demo), seen = {};
    for (const h of ['overview', 'today', 'tasks']) { await go(p, h); seen[h] = await counts(p); const [n, label] = await badge(p), sum = (seen[h].match(/\d+/g) || []).reduce((s, x) => s + +x, 0);
      ok(n === sum && (!n || label === `Tasks: ${seen[h]}`), `${demo}: the menu count matches ${h}`, `${n}, ${label} / ${seen[h]}`); }
    ok(seen.overview && seen.overview === seen.today && seen.today === seen.tasks, `${demo}: one count on three pages (${seen.tasks})`, JSON.stringify(seen));
    const rows = await p.locator('#wkAction, #wkReview, #wkApprove').evaluateAll(e => e.map(x => x.closest('section').querySelectorAll('.wk-row').length));
    ok(rows.join() === ['act on', 'review', 'approve'].map(w => +(seen.tasks.match(new RegExp(`(\\d+) to ${w}`)) || [0, 0])[1]).join(), `${demo}: Tasks lists what it counts`, `${rows} / ${seen.tasks}`);
    await go(p, 'agent'); ok((await badge(p))[1] === `Tasks: ${seen.tasks}`, `${demo}: and George's page`, (await badge(p))[1]);
    ok(!p.errs.length, `${demo}: no errors`, p.errs[0]); await p.context().close(); }));

  // One problem, one name, one press to its finding.
  const p = await open('1'); await go(p, 'findings');
  const find = await p.evaluate(s => { const a = [...document.querySelectorAll('#fdRows tr a')].find(x => x.getAttribute('href').includes(s)); return a && a.textContent.trim(); }, SHOP);
  ok(!!find, `the shop's problem on Findings: ${find}`);
  const LEADS = `a[href^="#/finding/${SHOP}"]`;
  for (const h of ['overview', 'today', 'tasks', `robots/${SHOP}`, `robot/${SHOP}`, 'maintenance', 'safety', 'intelligence']) { await go(p, h);
    if (h === 'overview') { await p.locator(`#ovMargin [data-pick="${SHOP}"]`).click(); await p.waitForSelector('#ovCard'); }
    const r = await p.evaluate(([w, sel]) => ({ name: document.body.innerText.toLowerCase().includes(w.toLowerCase()), link: [...document.querySelectorAll(sel)].some(a => a.getBoundingClientRect().height > 0) }), [find, LEADS]);
    ok(r.name && r.link, `${h}: the same name, and a link to the finding`, JSON.stringify(r)); }

  // Approving a problem nobody has confirmed asks first, and saves both.
  await go(p, 'tasks'); const row = p.locator(`.wk-row[data-item="${SHOP}:Safety stops"]`), before = await counts(p);
  await row.locator('.wk-approve>summary').click(); await row.locator('.wk-form [type=submit]').click();
  await p.waitForSelector('dialog[open] #realH'); ok(await p.evaluate(() => document.activeElement.id) === 'realH', 'approving asks whether it is a real problem, and chooses no answer');
  ok(/What would be done: /.test(await p.locator('dialog[open]').innerText()), 'and says what would be done');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(await p.locator('dialog[open]').count() === 0 && await counts(p) === before, 'leaving the question changes nothing');
  await row.locator('.wk-form [type=submit]').click(); await p.locator('dialog summary', { hasText: 'Set an owner and a due date' }).click(); await p.locator('dialog input[name=owner]').fill('Ana'); await p.locator('dialog [data-answer=right]').click(); await p.waitForTimeout(500);
  ok(await row.count() === 0 && /Ana/.test(await p.locator('section[aria-labelledby=wkOpen]').innerText()), 'then it is an open task with its owner');
  const n = s => (s.match(/\d+/g) || []).reduce((a, x) => a + +x, 0); ok(n(await counts(p)) === n(before) - 1, 'and one less needs someone', `${before} / ${await counts(p)}`);
  await go(p, 'overview'); ok(/With Ana/.test(await p.locator('#ovMargin').innerText()), 'the Overview shows who has it');
  await go(p, `finding/${encodeURIComponent(`${SHOP}:Safety stops`)}`); await p.waitForSelector('#fdSteps'); ok(await p.locator('#fdSteps > li[data-step="approved"]').getAttribute('data-is') !== 'todo' && await p.locator('#fdAnswer').count() === 0, 'and the finding is confirmed and approved');
  await go(p, 'tasks'); await p.locator('[data-back]').first().click(); await p.waitForTimeout(400); ok(await counts(p) === before, 'Put back returns it', `${before} / ${await counts(p)}`);

  // No problem after all: it leaves every list, with the reason kept.
  const q = await open('1'), was = await counts(q); await go(q, 'today'); const li = q.locator('.todo li').filter({ hasText: find }).first();
  await li.locator('[data-st=taken]').click(); await q.locator('dialog [data-answer=wrong]').click(); await q.locator('dialog input[name=cause]').fill('We tested the stop'); await q.locator('dialog [type=submit]').click(); await q.waitForTimeout(900);
  ok(n(await counts(q)) === n(was) - 1, 'answered "not a problem": Today drops it', `${was} / ${await counts(q)}`);
  await q.reload(); await q.waitForSelector('#page h1'); await q.waitForTimeout(1200); await go(q, 'overview'); ok(!(await q.locator('#ovMargin').innerText()).includes(find) && await q.locator(`#ovMargin [data-pick="${SHOP}"]`).count() === 0, 'the Overview stays without it after a reload');
  // Every way of saying no on Tasks takes the item off the list and the count.
  const t = await open('1'); await go(t, 'tasks');
  ok(await t.locator('section[aria-labelledby=wkAction] [data-dismiss], section[aria-labelledby=wkReview] [data-dismiss]').count() === 0, 'only a suggestion can be dismissed; a listed problem stays until it is answered');
  let had = n(await counts(t)); const pal = t.locator('.wk-row[data-item="m:m-pal:Alarms"]'), order = t.locator('.wk-row[data-item^="order:"]').first();
  await pal.locator('[data-no]').click(); await t.waitForSelector('dialog[open] #realH');
  ok(await t.evaluate(() => document.activeElement.name) === 'cause' && !await t.locator('dialog [data-answer=right]').isVisible(), '"Not a problem" asks why');
  await t.locator('dialog [data-back]').click(); ok(await t.locator('dialog [data-answer=right]').isVisible() && !await t.locator('dialog input[name=cause]').isVisible(), 'and can go back to the three answers');
  await t.locator('dialog [data-answer=wrong]').click(); await t.locator('dialog [type=submit]').click(); ok(/Say why/.test(await t.locator('dialog .fixerr').innerText()), 'saying no needs a reason');
  await t.locator('dialog input[name=cause]').fill('We ran out of pallets'); await t.locator('dialog [type=submit]').click(); await t.waitForTimeout(900);
  ok(await pal.count() === 0 && n(await counts(t)) === --had, 'and takes a machine\'s problem off Tasks', await counts(t));
  await order.locator('[data-settle]').click(); await t.waitForTimeout(500);
  ok(await order.count() === 0 && n(await counts(t)) === --had, 'Done takes the late order off Tasks', await counts(t));
  // What the Tasks page's own form was given is carried into the question.
  const c = await open('1'); await go(c, 'tasks'); const cr = c.locator(`.wk-row[data-item="${SHOP}:Safety stops"]`);
  await cr.locator('.wk-approve>summary').click(); await cr.locator('input[name=owner]').fill('Ben'); await cr.locator('.wk-form [type=submit]').click(); await c.waitForSelector('dialog[open] #realH');
  ok(await c.locator('dialog input[name=owner]').isVisible() && await c.locator('dialog input[name=owner]').inputValue() === 'Ben', 'an owner already typed is shown in the question');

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
  ok(!p.errs.length && !q.errs.length && !t.errs.length && !c.errs.length && !v.errs.length, 'no errors', [...p.errs, ...q.errs, ...t.errs, ...c.errs, ...v.errs][0]);
  await b.close(); console.log(bad ? `${bad} FAILED` : 'inbox: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
