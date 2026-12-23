// The inbox is one list (monitor/inbox.mjs): the Overview, Today, Tasks and the count in the menu give the same numbers and
// the same names; a problem leads to its finding in one press from every page that lists it; and taking on a problem nobody has
// confirmed asks first. usage: node tools/checks/inbox.cjs http://127.0.0.1:8130/
const { chromium } = require('playwright');
const L = process.argv[2] || 'http://127.0.0.1:8130/', SHOP = '20225300417';
let bad = 0; const ok = (c, m, extra = '') => { if (!c) bad++; console.log(`${c ? 'ok' : 'FAIL'}  ${m}${c ? '' : ` ${extra}`}`); };
(async () => {
  const b = await chromium.launch();
  const open = async (demo, width = 1440) => { const c = await b.newContext({ viewport: { width, height: 900 }, locale: 'en-IE' }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(8000);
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
  await row.locator('.wk-approve>summary').click(); await row.locator('input[name=owner]').fill('Ana'); await row.locator('.wk-form [type=submit]').click();
  await p.waitForSelector('dialog[open] #realH'); ok(true, 'approving asks whether it is a real problem');
  await p.locator('dialog [type=submit]').click(); ok(await p.locator('dialog .fixerr').innerText() !== '', 'and needs an answer');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(await p.locator('dialog[open]').count() === 0 && await counts(p) === before, 'leaving the question changes nothing');
  await row.locator('.wk-form [type=submit]').click(); await p.locator('dialog input[value=right]').check(); await p.locator('dialog [type=submit]').click(); await p.waitForTimeout(500);
  ok(await row.count() === 0 && /Ana/.test(await p.locator('section[aria-labelledby=wkOpen]').innerText()), 'then it is an open task with its owner');
  const n = s => (s.match(/\d+/g) || []).reduce((a, x) => a + +x, 0); ok(n(await counts(p)) === n(before) - 1, 'and one less needs someone', `${before} / ${await counts(p)}`);
  await go(p, 'overview'); ok(/With Ana/.test(await p.locator('#ovMargin').innerText()), 'the Overview shows who has it');
  await go(p, `finding/${encodeURIComponent(`${SHOP}:Safety stops`)}`); await p.waitForSelector('#fdSteps'); ok(await p.locator('#fdSteps > li[data-step="approved"]').getAttribute('data-is') !== 'todo' && await p.locator('#fdAnswer').count() === 0, 'and the finding is confirmed and approved');
  await go(p, 'tasks'); await p.locator('[data-back]').first().click(); await p.waitForTimeout(400); ok(await counts(p) === before, 'Put back returns it', `${before} / ${await counts(p)}`);

  // No problem after all: it leaves every list, with the reason kept.
  const q = await open('1'), was = await counts(q); await go(q, 'today'); const li = q.locator('.todo li').filter({ hasText: find }).first();
  await li.locator('[data-st=taken]').click(); await q.locator('dialog input[value=wrong]').check(); await q.locator('dialog input[name=cause]').fill('We tested the stop'); await q.locator('dialog [type=submit]').click(); await q.waitForTimeout(900);
  ok(n(await counts(q)) === n(was) - 1, 'answered "not a problem": Today drops it', `${was} / ${await counts(q)}`);
  await q.reload(); await q.waitForSelector('#page h1'); await q.waitForTimeout(1200); await go(q, 'overview'); ok(!(await q.locator('#ovMargin').innerText()).includes(find) && await q.locator(`#ovMargin [data-pick="${SHOP}"]`).count() === 0, 'the Overview stays without it after a reload');
  // Every way of saying no on Tasks takes the item off the list and the count.
  const t = await open('1'); await go(t, 'tasks');
  ok(await t.locator('section[aria-labelledby=wkAction] [data-dismiss], section[aria-labelledby=wkReview] [data-dismiss]').count() === 0, 'only a suggestion can be dismissed; a listed problem stays until it is answered');
  let had = n(await counts(t)); const pal = t.locator('.wk-row[data-item="m:m-pal:Alarms"]'), order = t.locator('.wk-row[data-item^="order:"]').first();
  await pal.locator('[data-no]').click(); await t.waitForSelector('dialog[open] #realH');
  ok(await t.locator('dialog input[value=wrong]').isChecked() && await t.locator('dialog input[name=cause]').isVisible(), '"Not a problem" asks why');
  await t.locator('dialog input[name=cause]').fill('We ran out of pallets'); await t.locator('dialog [type=submit]').click(); await t.waitForTimeout(900);
  ok(await pal.count() === 0 && n(await counts(t)) === --had, 'and takes a machine\'s problem off Tasks', await counts(t));
  await order.locator('[data-settle]').click(); await t.waitForTimeout(500);
  ok(await order.count() === 0 && n(await counts(t)) === --had, 'Done takes the late order off Tasks', await counts(t));
  ok(!p.errs.length && !q.errs.length && !t.errs.length, 'no errors', [...p.errs, ...q.errs, ...t.errs][0]);
  await b.close(); console.log(bad ? `${bad} FAILED` : 'inbox: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
