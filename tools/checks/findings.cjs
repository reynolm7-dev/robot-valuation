// The findings pages, walked the way a factory uses them. On a practice customer's site: open the list, say a finding is
// real, approve a repair, close its task on Tasks and say what was done, and watch Halberd start checking; then the other
// ways out (not a problem, left as it is, nothing was done), and what a repair that held is worth. On the demo shop: the
// example whose repair didn't last, the four figures, the
// list's views, search and file, and the links George, the floor and the robots' pages give. Every step also checks what was
// saved, where the focus went and that a phone fits. Nothing leaves this computer (trial-backend.cjs answers for the database).
// Run against a served site: node tools/checks/findings.cjs http://localhost:8130/
const { chromium } = require('playwright'), { show } = require('./inbox-row.cjs'); const { readFileSync } = require('node:fs'); const { STAGES, signIn, one, shop } = require('./trial-backend.cjs');
const BASE = process.argv[2] || 'http://localhost:8130/', ONLY = process.env.FINDINGS_ONLY;
let fails = 0, passed = 0; const ok = (c, m) => { if (c) passed++; else { console.log('FAIL ' + m); fails++; } };
const BAD = /\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date|\bnull\b|(?<![\d.,])1 (?:findings|hours|parts|stops|days|repairs|decisions|minutes)\b|\b20\d\d-\d\d-\d\d\b/;

async function open(b, { stage = null, site = null, phone = false, demo = '1' } = {}) {
  const w = phone ? 390 : 1280, errs = [], ctx = await b.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', acceptDownloads: true });
  const row = stage ? await signIn(ctx, site || await STAGES[stage]()) : (await ctx.addInitScript(() => localStorage.setItem('halberd-tour', 'done')), null);
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.setDefaultNavigationTimeout(20000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(`${BASE}app/${stage ? '' : `?demo=${demo}`}#/overview`, { waitUntil: 'networkidle' });
  const tag = `${stage || `demo ${demo}`}${phone ? ', phone' : ''}`;
  return { p, row, tag, close: () => ctx.close(),
    async go(hash) { await p.evaluate(h => { document.querySelector('#page h1')?.remove(); location.hash = h; }, hash); await p.waitForFunction(() => { const m = document.querySelector('#page'); return m?.querySelector('h1') && !m.querySelector('[aria-busy="true"], .loading, .skel'); }); await p.waitForTimeout(80); },
    // What every page must hold: a heading, no broken values, nothing sideways, no errors.
    async sound(what) { const r = await p.evaluate(vw => ({ text: document.querySelector('main').innerText, over: document.documentElement.scrollWidth - vw }), w), m = BAD.exec(r.text);
      ok(!m, `${tag}, ${what}: "${m?.[0]}" in "${r.text.slice(Math.max(0, (m?.index || 0) - 60), (m?.index || 0) + 40).replace(/\s+/g, ' ')}"`); ok(r.over <= 0, `${tag}, ${what}: ${r.over}px too wide`); ok(!errs.length, `${tag}, ${what}: ${errs.join(' | ').slice(0, 300)}`); errs.length = 0; } };
}
const steps = p => p.$$eval('#fdSteps > li', l => l.map(x => `${x.dataset.step}:${x.dataset.is}`).join(' '));
const state = p => p.innerText('#fdState');
const focusIn = (p, sel) => p.evaluate(s => !!document.activeElement?.closest(s), sel);
// Answers "What did you do?" the way a person does.
async function repair(p, what, note = '') { await p.waitForSelector('dialog.fixdlg[open]'); await p.check(`dialog.fixdlg input[value="${what}"]`); if (note) await p.fill('dialog.fixdlg [name=note]', note); await p.click('dialog.fixdlg [type=submit]'); await p.waitForSelector('dialog.fixdlg', { state: 'detached' }); }

const WALKS = {
  // From the first reading to Halberd's check, on a customer's own site.
  async found(b) {
    const s = await open(b, { stage: 'settled' }), { p, row, tag } = s;
    await s.go('#/findings'); await s.sound('list');
    ok(await p.innerText('#page h1') === 'Findings', `${tag}: the list is called Findings`);
    ok(await p.$eval('#tabs a[data-page="findings"], .sectabs a[href="#/findings"]', a => a.getAttribute('aria-current') != null).catch(() => false), `${tag}: Findings is in the menu, and marked as the page you are on`);
    const rows = p.locator('#fdRows tr'); ok(await rows.count() === 1, `${tag}: one finding is listed`);
    ok(/Say if it is a real problem/.test(await rows.first().innerText()), `${tag}: the row says what is asked next`);
    await rows.first().locator('a').first().click(); await p.waitForSelector('#fdSteps'); await s.sound('record');
    ok(/It keeps stopping after a current jump on the elbow/.test(await p.innerText('#page h1')), `${tag}: the record is named after the problem`);
    ok(await steps(p) === 'found:done confirmed:now approved:none done:none checked:none', `${tag}: a new finding is found and nothing more, got ${await steps(p)}`);
    ok(await p.locator('#fdTrace svg [data-tip]').count() >= 7, `${tag}: the evidence is drawn, with a value for each day`);
    ok(await p.locator('#fdTrace table tr').count() >= 8, `${tag}: the same numbers can be read as a table`);
    ok(/current jump/i.test(await p.innerText('#fdTrace .legend')), `${tag}: the two kinds of stop are named beside the drawing`);

    // Is it real? By keyboard alone.
    ok((await p.innerText('#fdAct h2')) === 'Is it a real problem?', `${tag}: it asks one question`);
    await p.focus('#fdAnswer [name=answer]'); await p.keyboard.press('Space'); await p.focus('#fdAnswer [type=submit]'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => /Confirmed/.test(document.querySelector('#fdState')?.innerText)); await s.sound('confirmed');
    ok(row.settings.findings?.[0]?.answer === 'right' && row.settings.findings[0].by === 'customer', `${tag}: the answer is saved with who gave it`);
    ok(await steps(p) === 'found:done confirmed:done approved:now done:none checked:none', `${tag}: confirmed is not approved, got ${await steps(p)}`);
    ok(await focusIn(p, '#fdAct'), `${tag}: the focus is on what is asked next`);

    // Approve the repair, with an owner. The button is the one George names.
    await p.fill('#fdApprove [name=owner]', 'Maintenance'); await p.fill('#fdApprove [name=due]', '2030-01-11'); await p.click('#fdApprove button:has-text("Approve the repair")');
    await p.waitForFunction(() => /Approved/.test(document.querySelector('#fdState')?.innerText)); await s.sound('approved');
    ok(row.settings.work?.[0]?.issue?.endsWith(':Safety stops') && row.settings.work[0].owner === 'Maintenance' && !!row.settings.work[0].action, `${tag}: approving makes one task, with what to do and for whom`);
    ok(await steps(p) === 'found:done confirmed:done approved:done done:now checked:none', `${tag}: approved is not done, got ${await steps(p)}`);
    ok(/Maintenance/.test(await p.innerText('#fdAct')) && /Fri 11 Jan/.test(await p.innerText('#fdAct')), `${tag}: it says who is doing it and by when`);

    // Marking the task done on Tasks asks what was done, and the finding moves on.
    await s.go('#/tasks'); await s.sound('tasks'); const open1 = p.locator('.wk-grp:has(#wkProgress) .ib-row:has-text("With Maintenance")'); ok(await open1.count() === 1, `${tag}: the task is in the Inbox`);
    await show(p, open1); ok(/^#\/finding\//.test(await p.locator('#ibPanel a[href^="#/finding/"]').first().getAttribute('href')), `${tag}: the task leads back to its finding`);
    await open1.locator('[data-close]').click(); await p.waitForSelector('dialog.fixdlg[open]'); await p.keyboard.press('Escape'); await p.waitForSelector('dialog.fixdlg', { state: 'detached' });
    ok(row.settings.work[0].state === 'open', `${tag}: leaving the question open closes nothing`);
    await open1.locator('[data-close]').click(); await repair(p, 'Changed the program', 'Slower approach to the vice'); await p.waitForFunction(() => document.querySelectorAll('section[aria-labelledby=wkRecent] .ib-row').length === 1);
    ok(row.settings.fixes?.[0]?.what === 'Changed the program' && row.settings.fixes[0].task === row.settings.work[0].id && row.settings.work[0].state === 'done', `${tag}: the repair and the closed task are saved together`);
    await s.go(`#/finding/${encodeURIComponent('20225300417:Safety stops')}`); await s.sound('checking');
    ok(await steps(p) === 'found:done confirmed:done approved:done done:done checked:now', `${tag}: done is not checked, got ${await steps(p)}`);
    ok(/Slower approach to the vice/.test(await p.innerText('#fdSteps')) && /running hour/.test(await p.innerText('#fdAct')), `${tag}: it says what was done and how many running hours are left to read`);
    ok(!(await p.locator('#fdAct button.primary, #fdAct form').count()), `${tag}: nothing is asked while Halberd reads`);
    await s.close();
  },
  // The other ways out, each with a reason and a way back.
  async wayout(b) {
    const s = await open(b, { stage: 'trial' }), { p, row, tag } = s, issue = encodeURIComponent('20225300417:Safety stops'); await s.go(`#/finding/${issue}`);
    await p.check('#fdAnswer [value=wrong]'); await p.click('#fdAnswer [type=submit]'); await p.waitForTimeout(150);
    ok(!row.settings.findings?.length && /why/i.test(await p.innerText('#fdAnswer')), `${tag}: "not a problem" needs a reason`);
    await p.fill('#fdAnswer [name=cause]', 'The guard was being tested'); await p.click('#fdAnswer [type=submit]'); await p.waitForFunction(() => /Not a problem/.test(document.querySelector('#fdState')?.innerText)); await s.sound('not a problem');
    ok(/The guard was being tested/.test(await p.innerText('main')), `${tag}: the reason stays on the record`);
    // At some hours the sample data holds another problem that went back to normal by itself, so the list is read, not only counted.
    await s.go('#/findings'); const shut = await p.locator('[data-fview=closed] .n').innerText(); await p.click('[data-fview=closed]'); await p.waitForTimeout(150); const rows = await p.locator('main table').first().locator('tbody tr').allInnerTexts();
    ok(+shut === rows.length && rows.filter(x => /current jump on the elbow/.test(x) && /Not a problem/.test(x)).length === 1, `${tag}: it is listed as closed`, `${shut} ${rows}`);
    await s.go(`#/finding/${issue}`); await p.click('#fdReopen'); await p.waitForFunction(() => /New/.test(document.querySelector('#fdState')?.innerText)); ok(await p.locator('#fdAnswer').count() === 1, `${tag}: opened again, it asks again`);
    await p.check('#fdAnswer [value=partly]'); await p.fill('#fdAnswer [name=cause]', 'Castings vary'); await p.click('#fdAnswer [type=submit]'); await p.waitForSelector('#fdApprove');
    ok(/Castings vary/.test(await p.innerText('#fdSteps')), `${tag}: what else is behind it is kept`);
    await p.click('#fdLeaveBtn'); ok(await focusIn(p, '#fdLeave'), `${tag}: leaving it asks why`); await p.fill('#fdLeave [name=why]', 'New vice in March'); await p.click('#fdLeave [type=submit]');
    await p.waitForFunction(() => /Left as it is/.test(document.querySelector('#fdState')?.innerText)); await s.sound('left as it is'); ok(/New vice in March/.test(await p.innerText('main')), `${tag}: why it was left stays on the record`);
    await p.click('#fdReopen'); await p.waitForSelector('#fdApprove'); await p.click('#fdApprove [type=submit]'); await p.waitForSelector('#fdTakeBack');
    ok(row.settings.work.length === 1 && row.settings.work[0].owner === '', `${tag}: an owner is optional`);
    await p.click('#fdTakeBack'); await p.waitForSelector('#fdApprove'); ok(row.settings.work.length === 0, `${tag}: an approval can be taken back`);
    // A repair done before anyone opened Halberd: written down from the start, and dated when it was done.
    await p.click('#fdRepair'); await p.waitForSelector('dialog.fixdlg[open]'); ok(!!(await p.inputValue('dialog.fixdlg [name=at]')), `${tag}: the repair's time is filled in and can be changed`);
    await p.check('dialog.fixdlg input[value="Cleaned"]'); await p.fill('dialog.fixdlg [name=at]', '2020-01-01T10:00'); await p.click('dialog.fixdlg [type=submit]'); ok(await p.locator('dialog.fixdlg [role=alert]', { hasText: 'before the problem began' }).waitFor({ timeout: 10000 }).then(() => true, () => false), `${tag}: a repair can't come before its problem`);
    await p.keyboard.press('Escape'); await p.waitForSelector('dialog.fixdlg', { state: 'detached' });
    // Nothing was done: the task goes, and no repair is claimed.
    await p.click('#fdApprove [type=submit]'); await p.waitForSelector('#fdTakeBack'); await s.go('#/tasks'); await p.click('.wk-grp:has(#wkOpen) [data-close]'); await repair(p, 'Nothing was done'); await p.waitForFunction(() => document.querySelector('.ib') && !document.querySelector('#wkOpen'));
    ok(!row.settings.fixes?.length && row.settings.work.length === 0, `${tag}: "nothing was done" records no repair`);
    // An address that names nothing says so.
    await s.go('#/finding/nothing%3Ahere'); await s.sound('no such finding'); ok(await p.locator('main a[href="#/findings"]').count() >= 1, `${tag}: a dead link leads to the list`);
    await s.close();
  },
  // The demo's repaired gripper on a customer's site whose readings end before it slows again: the repair held, with its gain.
  async held(b) {
    const d = await shop(), site = await one('20235300101', 30 * 24, { eurPerPart: 3.5, fixes: d.fixes, work: d.work, findings: d.findings }), end = Date.parse(site.hours.at(-1).periodTo); site.hours = site.hours.filter(h => Date.parse(h.periodTo) < end - 8 * 864e5);
    const s = await open(b, { stage: 'held', site }), { p, tag } = s; await s.go('#/findings'); await p.click('[data-fview=closed]'); await p.locator('#fdRows a', { hasText: 'gripper' }).last().click(); await p.waitForSelector('#fdSteps'); await s.sound('repaired record');
    ok(/Fixed, checked/.test(await state(p)), `${tag}: it is fixed and checked`); const four = await p.$$eval('#fdWorth > *', l => l.map(x => x.innerText.replace(/\s+/g, ' '))); ok(four.length === 4 && /Verified.*€\d/.test(four[2]), `${tag}: the measured result has its own figure, got ${four[2]}`);
    await p.fill('#fdWorthForm [name=eur]', '450'); await p.fill('#fdWorthForm [name=how]', 'One Saturday shift not needed'); await p.click('#fdWorthForm [type=submit]'); await p.waitForFunction(() => /€450/.test(document.querySelector('#fdWorth')?.innerText)); ok(/One Saturday shift/.test(await p.innerText('#fdWorth')), `${tag}: the factory's own figure stays apart, with how they know`);
    await p.selectOption('#fdCredit [name=share]', '0.5'); await p.click('#fdCredit [type=submit]'); await p.waitForFunction(() => /Half/.test(document.querySelectorAll('#fdWorth > *')[3]?.innerText)); await s.sound('credited');
    await s.close();
  },
  // The demo shop: the example whose repair didn't last, the four figures kept apart, and the list's tools.
  async demo(b) {
    const s = await open(b), { p, tag } = s; await s.go('#/findings'); await s.sound('list');
    const n = async k => +(await p.innerText(`[data-fview=${k}] .n`)), [o, c, a] = [await n('open'), await n('closed'), await n('all')]; ok(o + c === a && o >= 4 && c >= 1, `${tag}: ${o} open and ${c} closed make ${a}`);
    ok(await p.locator('#fdRows tr').count() === o, `${tag}: the list opens on the open ones`);
    const worth = await p.$$eval('#fdTotals > *', l => l.map(x => x.innerText.replace(/\s+/g, ' '))); ok(worth.length === 4 && /Estimated/.test(worth[0]) && /Confirmed/.test(worth[1]) && /Verified/.test(worth[2]) && /Credited/.test(worth[3]), `${tag}: four figures side by side, never one, got ${worth.join(' / ')}`);
    await p.fill('#fdQ', 'gripper'); const hit = await p.locator('#fdRows tr').count(); ok(hit >= 1 && hit < o, `${tag}: search narrows the list (${hit} of ${o})`);
    await p.fill('#fdQ', 'zzzz'); ok(/No findings match/.test(await p.innerText('#fdRows')), `${tag}: a search with no match says so`); await p.click('#fdRows .linkbtn'); ok(await p.locator('#fdRows tr').count() === o, `${tag}: and can be cleared`);
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#fdCsv')]), csv = readFileSync(await file.path(), 'utf8').trim().split('\r\n'); ok(csv.length === a + 1 && /Estimated EUR/.test(csv[0]) && /\.csv$/.test(file.suggestedFilename()), `${tag}: the file holds every finding (${csv.length - 1} of ${a})`);
    ok(await p.locator('.pager').count() === 1, `${tag}: the list says how many it shows`);
    // Two finished ones, each with a name on every step. One repair held, and what it gave back is measured; the other did not last.
    const finished = async said => { await p.click('[data-fview=closed]'); await p.locator('#fdRows tr', { hasText: said }).filter({ hasText: 'gripper' }).locator('a').first().click(); await p.waitForSelector('#fdSteps'); };
    await finished('Fixed, checked'); await s.sound('the repair that held');
    ok(await steps(p) === 'found:done confirmed:done approved:done done:done checked:done' && /Verified.*€\d.*parts gained/.test((await p.innerText('#fdWorth')).replace(/\s+/g, ' ')), `${tag}: a repair that held shows what it gave back, got ${(await p.innerText('#fdWorth')).replace(/\s+/g, ' ')}`);
    await s.go('#/findings'); await finished('Came back'); await s.sound('finished record');
    ok(await steps(p) === 'found:done confirmed:done approved:done done:done checked:done', `${tag}: the example went through every step, got ${await steps(p)}`);
    ok(/Came back/.test(await state(p)) && /did not last/.test(await p.innerText('#fdAct')), `${tag}: it says that the problem came back`); ok(await p.locator('#fdTrace svg .trep').count() === 1, `${tag}: the repair is marked on the drawing`);
    const four = await p.$$eval('#fdWorth > *', l => l.map(x => x.innerText.replace(/\s+/g, ' '))); ok(four.length === 4 && /None yet The repair did not hold/.test(four[2]), `${tag}: no gain is counted from it, got ${four[2]}`);
    await p.click('#fdAct a'); await p.waitForFunction(() => /New/.test(document.querySelector('#fdState')?.innerText)); await s.sound('the later finding');
    // The ways in: George, the floor and the robot's own page.
    await s.go('#/overview'); await p.click('#wsGeorge'); await p.waitForSelector('#gpNow'); await p.fill('#gpQ', 'what is wrong with cell 1'); await p.keyboard.press('Enter'); await p.waitForSelector('.gans');
    const to = await p.$eval('.gans a[href^="#/finding/"]', x => x.getAttribute('href')).catch(() => null); ok(to, `${tag}: George links to the finding`); await p.keyboard.press('Escape');
    if (to) { await s.go(to); ok(await p.locator('#fdSteps').count() === 1, `${tag}: George's link opens the record`); }
    await s.go('#/overview'); await p.click('#ovMargin [data-pick]'); await p.click('#ovCardWhy'); ok(await p.locator('#ovMargin a[href^="#/finding/"]').count() >= 1, `${tag}: the floor's panel leads to the finding`);
    await s.go('#/robots/20235300101'); ok(await p.locator('main a[href^="#/finding/"]').count() >= 1, `${tag}: the robot's own page leads to its finding`);
    await s.close();
  },
  // A machine's finding in the shop, and a mobile robot's and a humanoid's in the mixed factory: each has its own drawing.
  async kinds(b) {
    for (const [demo, ids] of [['1', ['m:m-pal:Alarms', 'm:m-conv:Waiting for parts', 'm:m-mill:Spindle load while cutting']], ['mixed', ['H-014:Joint temperature', 'AMR-008:Failed tasks', 'AMR-008:Battery health']]]) {
      const s = await open(b, { demo }); for (const id of ids) { await s.go(`#/finding/${encodeURIComponent(id)}`); await s.sound(id); ok(await s.p.locator('#fdTrace svg').count() === 1, `${s.tag}: ${id} is drawn`); }
      // A machine's own page offers what its own check shows, and leads to the finding.
      if (demo === '1') { await s.go('#/machine/m-mill'); ok(await s.p.locator('.sg-list a[href^="#/finding/m%3Am-mill"]').count() === 1, `${s.tag}: the mill's own page suggests what its check shows`); }
      await s.close();
    }
  },
  // On a phone: what is asked comes before the detail, and everything fits.
  async phone(b) {
    const s = await open(b, { stage: 'settled', phone: true }), { p, tag } = s; await s.go('#/findings'); await s.sound('list'); await p.locator('#fdRows a').first().click(); await p.waitForSelector('#fdSteps'); await s.sound('record');
    const y = sel => p.$eval(sel, e => e.getBoundingClientRect().top + scrollY); ok(await y('#fdAct') < await y('#fdTrace') && await y('#fdTrace') < await y('#fdDetails'), `${tag}: the question first, then the evidence, then the detail`);
    const small = await p.$$eval('#fdAct button, #fdAct label.fixopt, #fdAct input:not([type=radio])', l => l.filter(e => e.offsetParent && e.getBoundingClientRect().height < 40).map(e => e.innerText || e.name)); ok(!small.length, `${tag}: every control is big enough for a thumb, not ${small.join(', ')}`);
    await p.check('#fdAnswer [value=right]'); await p.click('#fdAnswer [type=submit]'); await p.waitForSelector('#fdApprove'); await p.click('#fdRepair'); await p.waitForSelector('dialog.fixdlg[open]'); await s.sound('repair question');
    const d = await p.$eval('dialog.fixdlg', e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; }); ok(d, `${tag}: the repair question fits the screen`); await p.keyboard.press('Escape'); await s.close();
    for (const stage of ['empty', 'dayone']) { const e = await open(b, { stage, phone: true }); await e.go('#/findings'); await e.sound('list'); ok((await e.p.innerText('main')).length > 80, `${e.tag}: an empty list says why it is empty`); await e.close(); }
  },
};

(async () => {
  const b = await chromium.launch(), todo = Object.entries(WALKS).filter(([k]) => !ONLY || ONLY.split(',').includes(k));
  await Promise.all([0, 1, 2].map(async () => { while (todo.length) { const [k, f] = todo.shift(); await f(b).catch(e => ok(false, `${k}: ${e.message.split('\n')[0]}`)); } }));
  await b.close(); console.log(fails ? `${fails} failed, ${passed} passed` : `findings: ${passed} checks, all fine`); process.exit(fails ? 1 : 0);
})();
