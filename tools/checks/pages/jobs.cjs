// Jobs on Tasks (monitor/jobs.mjs): a job goes from New to Completed without leaving the page, its ordered steps wait for each
// other, "done" never reads as "checked", the filter is in the address, and all of it survives a reload in the demo, at
// 1440 and 390 wide. usage: node tools/checks/pages/jobs.cjs http://127.0.0.1:8211/
const { show } = require('../inbox-row.cjs'); const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const JOB = 'Replace the pallet stop', PLAIN = 'Sweep the outfeed';
(async () => {
  const b = await chromium.launch();
  await Promise.all([[1440, 900], [390, 844]].map(async ([width, height]) => {
    const c = await b.newContext({ viewport: { width, height }, locale: 'en-IE', hasTouch: width < 700 }), p = await c.newPage(), errs = [], t = `${width}:`;
    p.setDefaultTimeout(8000); p.setDefaultNavigationTimeout(20000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    await p.goto(`${BASE}app/?demo=1#/tasks`); await p.waitForSelector('.wk-grp');
    // A job's row is short; the rest of it is in the panel its title opens, which follows it from group to group.
    const wait = () => p.waitForTimeout(400), at = (id, title = JOB) => p.locator(`section[aria-labelledby=${id}] .ib-row`, { hasText: title }), full = p.locator('#ibPanel .wk-row'), open = (title = JOB) => show(p, p.locator('.ib-row', { hasText: title }));
    const stage = async () => (await full.locator('.jb-stage').textContent()).trim(), reload = async () => { await p.reload(); await p.waitForSelector('.ib-row'); await whole(); await wait(); };
    const whole = () => p.waitForFunction(() => document.querySelector('.ib') && !document.querySelector('#page [data-redraw], #page [data-sofar]'), null, { timeout: 20000 });
    await whole();

    // The demo's two finished repairs read as the readings have it: one came back, one held.
    const ended = (await p.locator('.ib-fold .ib-row').evaluateAll(rs => rs.map(r => `${/Cell \d/.exec(r.textContent)?.[0]}: ${r.querySelector('.jb-stage')?.textContent.trim()}`))).filter(x => /^Cell/.test(x)).sort();
    ok(ended.join() === 'Cell 1: Did not hold,Cell 2: Completed', `${t} a repair that came back never reads Completed`, ended.join());

    // A plain job takes no more presses than it did: added, then marked done.
    await p.click('#wkAddBtn'); await p.fill('#wkAdd [name=title]', PLAIN); await p.click('#wkAdd [type=submit]'); await wait();
    ok((await at('wkOpen', PLAIN).locator('.nstep').innerText()).trim() === 'Mark done', `${t} a task a person adds is marked done from its row`);
    await open(PLAIN); ok(await stage() === 'Approved', `${t} it is approved by adding it`); await p.click('#ibClose');
    await at('wkOpen', PLAIN).locator('.nstep').click(); await wait(); ok(await at('wkRecent', PLAIN).count() === 1, `${t} one press completes it`);
    await open(PLAIN); ok(await stage() === 'Completed' && !(await full.innerText()).match(/checked/i), `${t} and it does not say it was checked`); await p.click('#ibClose');

    // The instructions written for a robot stand with a job about it, closed until asked for, and with no other.
    await p.locator('section[aria-labelledby=wkAction] .ib-row', { hasText: 'It keeps stopping' }).locator('.nstep').click(); await p.click('dialog[open] button:has-text("Yes, approve the repair")'); await at('wkOpen', 'It keeps stopping').waitFor();
    await open('It keeps stopping'); await full.locator('.fl-task summary').click(); ok(/Check why it stopped before you restart/.test(await full.locator('.fl-task').innerText()), `${t} a job about Cell 3 carries Cell 3's instruction`); await p.click('#ibClose');

    await p.click('#wkAddBtn'); await p.fill('#wkAdd [name=title]', JOB); await p.click('#wkAdd summary');
    await p.selectOption('#wkAdd [name=pri]', '1'); await p.fill('#wkAdd [name=steps]', 'Isolate the air\nFit the new stop\nRun one part'); await p.check('#wkAdd [name=inOrder]');
    await p.fill('#wkAdd [name=parts]', 'Pallet stop'); await p.fill('#wkAdd [name=tools]', '5 mm hex key'); await p.fill('#wkAdd [name=mins]', '45'); await p.fill('#wkAdd [name=safety]', 'Isolate the air before opening');
    await p.check('#wkAdd [name=check]'); await p.check('#wkAdd [name=waits]'); await p.click('#wkAdd [type=submit]'); await wait();
    ok(await at('wkApprove').count() === 1, `${t} a job that needs approval waits for one`); await open(); ok(await stage() === 'New' && !await p.locator('.fl-task').count(), `${t} it is New, and carries no other robot's instruction`);
    const said = await full.innerText(); ok(['High priority', 'Pallet stop', '5 mm hex key', '45 minutes', 'Isolate the air before opening', '0 of 3 ticked'].every(x => said.includes(x)), `${t} it says what the job holds`, said);
    ok(await full.locator('[data-step]').first().isDisabled(), `${t} a job not approved can't be started`);
    await full.locator('[data-job-approve]').click(); await wait();
    ok(await stage() === 'Approved' && /Start is optional/.test(await full.innerText()), `${t} then Approved, and Start is optional`); ok((await p.locator('section[aria-labelledby=wkOpen] .ib-row').first().innerText()).includes(JOB), `${t} high priority comes first`);
    await full.locator('.jb-edit > summary').click(); await full.locator('.jb-edit [name=owner]').fill('Ben'); await full.locator('.jb-edit [type=submit]').click(); await wait();
    ok(await stage() === 'Assigned' && /Owner: Ben/.test(await full.innerText()) && await at('wkProgress').count() === 1, `${t} then Assigned, and In progress`);
    await full.locator('[data-step="1"]').click(); await wait();
    ok(!(await full.locator('[data-step="1"]').isChecked()) && /Isolate the air/.test(await p.locator('#toast.on, #msg:not([hidden])').first().textContent()), `${t} a step waits for the one before it`);
    ok(!(await full.locator('button.nstep, a.nstep').count()) && !(await at('wkProgress').locator('button.nstep').count()) && /3 steps left/.test(await full.innerText()), `${t} and the job can't be marked done before its steps`);
    await full.locator('[data-step="0"]').check(); await wait();
    ok(await stage() === 'In progress' && await p.evaluate(() => document.activeElement.matches('[data-step="0"]')), `${t} a ticked step is work in progress, and focus stays on it`);
    await reload(); await open(); ok(await full.locator('[data-step="0"]').isChecked() && await stage() === 'In progress', `${t} all of it survives a reload`);
    await full.locator('[data-step="1"]').check(); await wait(); await full.locator('[data-step="2"]').check(); await wait();
    await full.locator('.nstep').click(); await wait(); await open();
    ok(await at('wkOpen').count() === 1 && await stage() === 'Awaiting verification' && !(await at('wkRecent').count()), `${t} marked done, it awaits a check`);
    await reload(); await at('wkOpen').locator('[data-job-check]').click(); await wait(); await open();
    ok(await at('wkRecent').count() === 1 && await stage() === 'Completed' && /Checked by You/.test(await full.innerText()), `${t} checked by a person, it is Completed`);
    await reload(); await open(); ok(/Checked by You/.test(await full.innerText()), `${t} and stays so`); await p.click('#ibClose');

    // The filter: open beside a wide page, behind one press on a phone.
    const pick = async (k, v) => { if (!await p.locator(`[data-ibf=${k}]`).isVisible()) await p.click('.ib-filter > summary'); await p.selectOption(`[data-ibf=${k}]`, v); await wait(); }, count = () => p.locator('.ib-row').count(), all = await count();
    await pick('from', 'people'); ok(/from=people/.test(p.url()) && await p.evaluate(() => document.activeElement.matches('[data-ibf=from]')), `${t} the filter is in the address, and focus stays`);
    ok(await count() < all && await p.locator('.ib-row', { hasText: JOB }).count() === 1, `${t} it leaves the tasks people added`);
    await pick('who', 'Ben'); await reload();
    ok(/who=Ben/.test(p.url()) && await p.inputValue('[data-ibf=who]') === 'Ben' && await p.locator('.ib-row', { hasText: JOB }).count() === 1 && !(await p.locator('.ib-row', { hasText: PLAIN }).count()), `${t} a link to a filtered list opens it`);
    await p.click('#ibClear'); await wait(); ok(!/from=/.test(p.url()) && await count() === all, `${t} and clearing shows everything`, `${await count()} of ${all}`);
    await pick('urgency', 'now'); ok(await p.locator('section[aria-labelledby=wkAction] .ib-row').count() > 0 && !(await p.locator('.ib-row', { hasText: PLAIN }).count()), `${t} priority narrows it`);
    await p.click('#ibClear'); await wait();

    // A job with a long list on the screen: nothing runs off, and on a phone the targets are tall enough.
    await p.click('#wkAddBtn'); await p.fill('#wkAdd [name=title]', `${JOB} again`); await p.click('#wkAdd summary'); await p.fill('#wkAdd [name=steps]', 'One step with a fairly long description of what has to be done at the cell\nTwo'); await p.click('#wkAdd [type=submit]'); await wait();
    await open(`${JOB} again`); await full.locator('.jb-edit > summary').click(); if (width < 700) await p.locator('.ib-filter').evaluate(e => { e.open = true; });
    const fit = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, small: innerWidth < 700 ? [...document.querySelectorAll('.jb-step, .jb-check, .jb-filterbox > summary, .jb-filter select, .jb-edit > summary, .jb-acts button, #ibClose, .ib-t')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height < 43.9).map(e => `${e.className} ${Math.round(e.getBoundingClientRect().height)}`) : [] }));
    ok(fit.wide <= 0 && !fit.small.length, `${t} it fits, with targets 44px on a phone`, JSON.stringify(fit));
    // A job the readings no longer show needs attention, with its steps still there to tick.
    await p.evaluate(() => { const at = Math.floor(Date.now() / 1000) - 7200, job = (id, title, more) => ({ id, title, source: 'person', by: 'You', at, state: 'open', owner: '', due: '', href: null, ...more });
      localStorage.setItem('halberd.demo.work.shop', JSON.stringify([job('jbgone', 'Grease the slide', { issue: 'R0:Grip time', inOrder: true, steps: [{ t: 'Isolate' }, { t: 'Grease' }] })])); });
    await p.evaluate(() => { location.hash = '#/tasks'; }); await reload(); ok(await at('wkAction', 'Grease the slide').count() === 1, `${t} a job the readings no longer show needs attention`);
    await open('Grease the slide'); ok(await full.locator('[data-step]').count() === 2 && /2 steps left/.test(await full.innerText()), `${t} and keeps its checklist`);
    await full.locator('.jb-edit > summary').click(); await full.locator('.jb-edit [name=owner]').fill('Half typed'); await full.locator('[data-step="0"]').check(); await wait();
    ok(await full.locator('.jb-edit [name=owner]').inputValue() === 'Half typed', `${t} an edit half typed stays when a step is ticked`); await full.locator('[data-step="1"]').check(); await wait();
    await full.locator('.nstep').click(); await wait();
    await p.check('dialog[open] [name=what][value="Cleaned"]'); await p.click('dialog[open] [type=submit]'); await wait();   // a finding asks what was done
    ok(await at('wkRecent', 'Grease the slide').count() === 1, `${t} and then it can be closed`);
    ok(!errs.length, `${t} no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }));
  await b.close(); console.log(bad ? `jobs: ${bad} FAILED` : 'jobs: all fine'); process.exit(bad ? 1 : 0);
})();
