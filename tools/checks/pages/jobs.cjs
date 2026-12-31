// Jobs on Tasks (monitor/jobs.mjs): a job goes from New to Completed without leaving the page, its ordered steps wait for each
// other, "done" never reads as "checked", the filter is in the address, and all of it survives a reload in the demo, at
// 1440 and 390 wide. usage: node tools/checks/pages/jobs.cjs http://127.0.0.1:8211/
const { chromium } = require('playwright');
const BASE = process.argv[2];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const JOB = 'Replace the pallet stop', PLAIN = 'Sweep the outfeed';
(async () => {
  const b = await chromium.launch();
  await Promise.all([[1440, 900], [390, 844]].map(async ([width, height]) => {
    const c = await b.newContext({ viewport: { width, height }, locale: 'en-IE', hasTouch: width < 700 }), p = await c.newPage(), errs = [], t = `${width}:`;
    p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    await p.goto(`${BASE}app/?demo=1#/tasks`); await p.waitForSelector('.wk-grp');
    const group = id => p.locator(`.wk-grp:has(#${id})`), row = (g, title = JOB) => group(g).locator('.wk-row', { hasText: title }), wait = () => p.waitForTimeout(400);
    const stage = async (g, title) => (await row(g, title).locator('.jb-stage').textContent()).trim();
    const reload = async () => { await p.reload(); await p.waitForSelector('.wk-grp'); await wait(); };

    // The demo's two finished repairs read as the readings have it: one came back, one held.
    const ended = await group('wkDone').locator('.wk-row').evaluateAll(rs => rs.map(r => `${/Cell \d/.exec(r.innerText)?.[0]}: ${r.querySelector('.jb-stage').textContent.trim()}`).sort());
    ok(ended.join() === 'Cell 1: Did not hold,Cell 2: Completed', `${t} a repair that came back never reads Completed`, ended.join());

    // A plain job takes no more presses than it did: added, then marked done.
    await p.click('#wkAddBtn'); await p.fill('#wkAdd [name=title]', PLAIN); await p.click('#wkAdd [type=submit]'); await wait();
    ok(await stage('wkOpen', PLAIN) === 'Approved', `${t} a task a person adds is approved by adding it`);
    ok((await row('wkOpen', PLAIN).locator('.nstep').innerText()).trim() === 'Mark done', `${t} and is marked done`);
    await row('wkOpen', PLAIN).locator('.nstep').click(); await wait();
    ok(await stage('wkDone', PLAIN) === 'Completed' && !(await row('wkDone', PLAIN).innerText()).match(/checked/i), `${t} one press completes it, and it does not say it was checked`);

    // The instructions written for a robot stand beside a job about it, closed until asked for, and nowhere else.
    const stop = p.locator('.wk-row', { hasText: 'It keeps stopping' }).first();
    await stop.locator('.nstep').click(); await p.click('dialog[open] button:has-text("Yes, approve the repair")'); await p.waitForSelector('.fl-task summary');
    await stop.locator('.fl-task summary').click(); ok(/Check why it stopped before you restart/.test(await stop.locator('.fl-task').innerText()), `${t} a job about Cell 3 carries Cell 3's instruction`);
    ok(await p.locator('.fl-task').count() === 1, `${t} and no other job does`);

    await p.click('#wkAddBtn'); await p.fill('#wkAdd [name=title]', JOB); await p.click('#wkAdd summary');
    await p.selectOption('#wkAdd [name=pri]', '1'); await p.fill('#wkAdd [name=steps]', 'Isolate the air\nFit the new stop\nRun one part'); await p.check('#wkAdd [name=inOrder]');
    await p.fill('#wkAdd [name=parts]', 'Pallet stop'); await p.fill('#wkAdd [name=tools]', '5 mm hex key'); await p.fill('#wkAdd [name=mins]', '45'); await p.fill('#wkAdd [name=safety]', 'Isolate the air before opening');
    await p.check('#wkAdd [name=check]'); await p.check('#wkAdd [name=waits]'); await p.click('#wkAdd [type=submit]'); await wait();
    ok(await stage('wkOpen') === 'New', `${t} a job that needs approval is New`);
    ok(/1 job waits for approval/.test(await p.locator('#page').innerText()) && !/Nothing needs you/.test(await p.locator('#page').innerText()), `${t} and the page says it waits`);
    ok((await group('wkOpen').locator('.wk-row').first().innerText()).includes(JOB), `${t} high priority comes first`);
    const said = await row('wkOpen').innerText(); ok(['High priority', 'Pallet stop', '5 mm hex key', '45 minutes', 'Isolate the air before opening', '0 of 3 ticked'].every(x => said.includes(x)), `${t} the row says what the job holds`, said);
    ok(await row('wkOpen').locator('[data-step]').first().isDisabled(), `${t} a job not approved can't be started`);
    await row('wkOpen').locator('[data-job-approve]').click(); await wait();
    ok(await stage('wkOpen') === 'Approved' && /Start is optional/.test(await row('wkOpen').innerText()), `${t} then Approved, and Start is optional`);
    await row('wkOpen').locator('.jb-edit > summary').click(); await row('wkOpen').locator('.jb-edit [name=owner]').fill('Ben'); await row('wkOpen').locator('.jb-edit [type=submit]').click(); await wait();
    ok(await stage('wkOpen') === 'Assigned' && /Owner: Ben/.test(await row('wkOpen').innerText()), `${t} then Assigned`);
    await row('wkOpen').locator('[data-step="1"]').click(); await wait();
    ok(!(await row('wkOpen').locator('[data-step="1"]').isChecked()) && /Isolate the air/.test(await p.locator('#toast.on, #msg:not([hidden])').first().textContent()), `${t} a step waits for the one before it`);
    ok(!(await row('wkOpen').locator('button.nstep, a.nstep').count()) && /3 steps left/.test(await row('wkOpen').innerText()), `${t} and the job can't be marked done before its steps`);
    await row('wkOpen').locator('[data-step="0"]').check(); await wait();
    ok(await stage('wkOpen') === 'In progress' && await p.evaluate(() => document.activeElement.matches('[data-step="0"]')), `${t} a ticked step is work in progress, and focus stays on it`);
    await reload(); ok(await row('wkOpen').locator('[data-step="0"]').isChecked() && await stage('wkOpen') === 'In progress', `${t} all of it survives a reload`);
    await row('wkOpen').locator('[data-step="1"]').check(); await wait(); await row('wkOpen').locator('[data-step="2"]').check(); await wait();
    await row('wkOpen').locator('.nstep').click(); await wait();
    ok(await row('wkVerify').count() === 1 && await stage('wkVerify') === 'Awaiting verification' && !(await row('wkDone').count()), `${t} marked done, it awaits a check`);
    await reload(); await row('wkVerify').locator('[data-job-check]').click(); await wait();
    ok(await stage('wkDone') === 'Completed' && /Checked by You/.test(await row('wkDone').innerText()), `${t} checked by a person, it is Completed`);
    await reload(); ok(/Checked by You/.test(await row('wkDone').innerText()), `${t} and stays so`);

    // The filter.
    // Everything is on the list only once the other areas' items have joined it (the same wait as in inbox.cjs).
    await p.waitForFunction(() => /to approve/.test(document.getElementById('railTasksN').closest('a').getAttribute('aria-label')) && performance.getEntriesByType('resource').some(r => /\/needs-stock-/.test(r.name))
      && +document.getElementById('railTasksN').textContent > 12, null, { timeout: 20000 }); await wait();
    const all = await p.locator('.wk-grp .wk-row').count();
    await p.click('.jb-filterbox > summary'); await p.selectOption('[data-filter=from]', 'people'); await wait();
    ok(/from=people/.test(p.url()) && await p.evaluate(() => document.activeElement.matches('[data-filter=from]')), `${t} the filter is in the address, and focus stays`);
    ok(await p.locator('.wk-grp .wk-row').count() < all && await row('wkDone').count() === 1, `${t} it leaves the tasks people added`);
    await p.selectOption('[data-filter=who]', 'Ben'); await wait(); await reload();
    ok(/who=Ben/.test(p.url()) && await p.inputValue('[data-filter=who]') === 'Ben' && await row('wkDone').count() === 1 && !(await row('wkDone', PLAIN).count()), `${t} a link to a filtered list opens it`);
    await p.click('#jbClear'); await p.waitForFunction(n => document.querySelectorAll('.wk-grp .wk-row').length === n, all, { timeout: 8000 }).catch(() => {}); ok(!/\?.*from=/.test(p.url().split('#')[1]) && await p.locator('.wk-grp .wk-row').count() === all, `${t} and clearing shows everything`);
    await p.click('.jb-filterbox > summary'); await p.selectOption('[data-filter=urgency]', 'now'); await wait();
    ok(await p.locator('.wk-grp:has(#wkAction) .wk-row').count() > 0 && !(await row('wkDone', PLAIN).count()), `${t} urgency narrows it`);
    await p.click('#jbClear'); await wait();

    // A job with a long list on the screen: nothing runs off, and on a phone the targets are tall enough.
    await p.click('#wkAddBtn'); await p.fill('#wkAdd [name=title]', `${JOB} again`); await p.click('#wkAdd summary'); await p.fill('#wkAdd [name=steps]', 'One step with a fairly long description of what has to be done at the cell\nTwo'); await p.click('#wkAdd [type=submit]'); await wait();
    await row('wkOpen', `${JOB} again`).locator('.jb-edit > summary').click(); await p.click('.jb-filterbox > summary');
    const fit = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, small: innerWidth < 700 ? [...document.querySelectorAll('.jb-step, .jb-check, .jb-filterbox > summary, .jb-filter select, .jb-edit > summary, .jb-acts button')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height < 44).map(e => `${e.className} ${Math.round(e.getBoundingClientRect().height)}`) : [] }));
    ok(fit.wide <= 0 && !fit.small.length, `${t} it fits, with targets 44px on a phone`, JSON.stringify(fit));
    // A job the readings no longer show is under To review: its steps are still there to tick. An edit half typed on another job
    // stays when one is ticked.
    await p.evaluate(() => { const at = Math.floor(Date.now() / 1000) - 7200, job = (id, title, more) => ({ id, title, source: 'person', by: 'You', at, state: 'open', owner: '', due: '', href: null, ...more });
      localStorage.setItem('halberd.demo.work.shop', JSON.stringify([job('jbgone', 'Grease the slide', { issue: 'R0:Grip time', inOrder: true, steps: [{ t: 'Isolate' }, { t: 'Grease' }] }), job('jbother', 'Tidy the bench')])); });
    await reload();
    ok(await row('wkReview', 'Grease the slide').locator('[data-step]').count() === 2 && /2 steps left/.test(await row('wkReview', 'Grease the slide').innerText()), `${t} a job the readings no longer show keeps its checklist`);
    await row('wkOpen', 'Tidy the bench').locator('.jb-edit > summary').click(); await row('wkOpen', 'Tidy the bench').locator('.jb-edit [name=owner]').fill('Half typed');
    await row('wkReview', 'Grease the slide').locator('[data-step="0"]').check(); await wait();
    ok(await row('wkOpen', 'Tidy the bench').locator('.jb-edit [name=owner]').inputValue() === 'Half typed', `${t} an edit half typed on another job stays`);
    await row('wkReview', 'Grease the slide').locator('[data-step="1"]').check(); await wait();
    await row('wkReview', 'Grease the slide').locator('.nstep').click(); await wait();
    await p.check('dialog[open] [name=what][value="Cleaned"]'); await p.click('dialog[open] [type=submit]'); await wait();   // a finding asks what was done
    ok(await row('wkDone', 'Grease the slide').count() === 1, `${t} and then it can be closed`);
    ok(!errs.length, `${t} no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }));
  await b.close(); console.log(bad ? `jobs: ${bad} FAILED` : 'jobs: all fine'); process.exit(bad ? 1 : 0);
})();
