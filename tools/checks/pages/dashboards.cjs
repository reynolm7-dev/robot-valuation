// Dashboards and reports, at 1440 and 390 wide. The demo: the dashboard opens with its figures, a figure is added and a
// measure made and both survive a reload, two figures that can't be compared are refused, the weekly note and reports
// open, and George offers a report when asked. Then a practice customer's site with one robot, at its four stages, and
// a fifth with two findings answered longer ago than their stops are held: the
// pilot report opens from the trial page, says what the data supports, and prints on A4. No errors, nothing sideways.
// Run against a served site: node tools/checks/pages/dashboards.cjs http://127.0.0.1:8130/
const { chromium } = require('playwright'); const { STAGES, signIn } = require('../trial-backend.cjs');
const BASE = process.argv[2] || 'http://127.0.0.1:8130/';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const BROKEN = /\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date|\bnull\b|(?<![\d.,])1 (?:findings|hours|parts|stops|days|repairs|robots|programs)\b|\b20\d\d-\d\d-\d\d\b/;

async function open(b, width, stage = null) {
  const errs = [], ctx = await b.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, reducedMotion: 'reduce' });
  if (stage) await signIn(ctx, await STAGES[stage]()); else await ctx.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.setDefaultNavigationTimeout(20000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(`${BASE}app/${stage ? '' : '?demo=1'}#/tasks`, { waitUntil: 'networkidle' });
  const tag = `${stage || 'demo'}, ${width}`;
  return { p, ctx, tag, errs,
    async go(hash) { await p.evaluate(h => { document.querySelector('#page h1')?.remove(); location.hash = h; }, hash); await p.waitForSelector('#page h1'); await p.waitForTimeout(150); },
    async sound(what) {
      const r = await p.evaluate(() => ({ text: document.querySelector('#page').innerText + (document.querySelector('#daFrame')?.contentDocument.body.innerText || ''), h: document.querySelectorAll('#page h1').length,
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth, frame: (f => f ? f.contentDocument.documentElement.scrollWidth - f.clientWidth : 0)(document.querySelector('#daFrame')) }));
      const m = BROKEN.exec(r.text); ok(r.h === 1 && !m && r.over <= 0 && r.frame <= 0, `${tag}, ${what}: one heading, sound words, fits`, JSON.stringify({ h: r.h, broken: m?.[0], over: r.over, frame: r.frame }));
    } };
}
const report = p => p.frameLocator('#daFrame').locator('body').innerText();

async function demo(b, width) {
  const s = await open(b, width), { p, tag } = s;
  await s.go('#/dashboards'); await p.waitForSelector('.da-tile'); await s.sound('dashboard');
  const n = await p.locator('.da-tile').count(); ok(n === 6, `${tag}: the example dashboard has its six figures`, n);
  await p.click('#daEdit'); await p.selectOption('#daAdd', 'runtime'); await p.click('#daAddBtn'); await p.waitForFunction(() => document.querySelectorAll('.da-tile').length === 7);
  await s.go('#/dashboards/measures'); await p.fill('#daForm [name=name]', 'Parts for each stop'); await p.selectOption('#daForm [name=a]', 'volume'); await p.selectOption('#daForm [name=op]', 'minus'); await p.selectOption('#daForm [name=b]', 'runtime');
  await p.click('#daForm [type=submit]'); ok(/different kinds/.test(await p.innerText('.da-error')), `${tag}: parts less hours is refused`);
  await p.selectOption('#daForm [name=op]', 'per'); await p.selectOption('#daForm [name=b]', 'safetyEvents'); await p.click('#daForm [type=submit]');
  await p.waitForFunction(() => document.querySelectorAll('.da-table tbody tr').length === 3); await s.sound('measures');
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('.da-table');
  ok(await p.locator('.da-table tbody tr', { hasText: 'Parts for each stop' }).count() === 1, `${tag}: the measure is still there after a reload`);
  await s.go('#/dashboards'); await p.waitForSelector('.da-tile'); ok(await p.locator('.da-tile').count() === 7, `${tag}: the added figure is still there after a reload`);
  for (const v of ['reports', 'pilot', 'normal', 'weekly', 'note', 'compare']) { await s.go(`#/dashboards/${v}`); if (v === 'pilot' || v === 'normal') await p.frameLocator('#daFrame').locator('h1').waitFor(); await s.sound(v); }
  await s.go('#/dashboards/note'); ok(/Needs a decision/.test(await p.inputValue('#daText')), `${tag}: the note has its text to copy`);
  await s.go('#/dashboards/pilot'); await p.frameLocator('#daFrame').locator('h1').waitFor(); const t = await report(p);
  ok(/simulated/i.test(t) && /Did not hold: it came back/.test(t) && /never added together/.test(t), `${tag}: the demo's report says it is simulated, what came back, and keeps the figures apart`);
  // The sheet follows its page both ways: a font that loads late once left a blank strip under it.
  const blank = await p.evaluate(async () => { const f = document.getElementById('daFrame'), d = f.contentDocument, x = d.createElement('div'), wait = () => new Promise(r => setTimeout(r, 250)); x.style.height = '300px'; d.body.append(x); await wait(); x.remove(); await wait(); return f.offsetHeight - d.body.getBoundingClientRect().height; });
  ok(blank >= 0 && blank < 8, `${tag}: the report's sheet ends where the report does`, blank);
  const F = await everyFinding(s); ok(/One repair held/.test(F.lead) && Object.keys(F.said).some(k => k.startsWith('Came back')), `${tag}: of the demo's two repairs, the Findings page counts only the one that held`, F.lead.slice(0, 200));
  await s.go('#/reports'); ok(await p.locator('#page a[href="#/dashboards/pilot"]').count() === 1, `${tag}: Reports links to the pilot report`);
  await p.click('#wsGeorge'); await p.waitForSelector('#gpQ'); await p.fill('#gpQ', 'can I have a report?'); await p.keyboard.press('Enter');
  await p.waitForSelector('.gt a[href^="#/dashboards/"]'); ok(await p.locator('.gt:last-child a[href="#/dashboards/note"]').count() === 1, `${tag}: George offers the reports when asked`);
  ok(!s.errs.length, `${tag}: no errors`, s.errs.slice(0, 3).join(' | ')); await s.ctx.close();
}

// trial is three weeks of hours, which begin with the first shift in them: on a Friday night that is the Monday, day 19.
const SAYS = { empty: /No robot is sending data yet/, dayone: /still learning what is normal/, trial: /An interim report: day (19|2[0-2]) of 28/, settled: /€/, answered: /1 repair is recorded, 1 has held/ };
// George's last answer to a question typed to him.
async function askGeorge(p, width, q) {
  const n = await p.locator('.gt').count(); if (!await p.locator('#gpQ').isVisible().catch(() => false)) { await p.click('#wsGeorge'); await p.waitForSelector('#gpQ'); }
  await p.fill('#gpQ', q); await p.keyboard.press('Enter'); await p.waitForFunction(k => document.querySelectorAll('.gt').length > k, n); await p.waitForTimeout(600); return p.locator('.gt').last().innerText();
}
// Every finding's page opens, whatever its state, and says no broken word.
async function everyFinding(s) {
  const { p, tag } = s; await s.go('#/findings'); await p.click('[data-fview="all"]'); const lead = await p.innerText('#page'), hrefs = await p.$$eval('#fdRows a.rowlink', a => a.map(x => x.getAttribute('href'))), said = {};
  for (const h of hrefs) { await s.go(h); await s.sound(decodeURIComponent(h)); said[(await p.innerText('#fdState')).trim()] = await p.innerText('#page'); }
  ok(hrefs.length > 0 && !s.errs.length, `${tag}: every finding's page opens`, s.errs.slice(0, 2).join(' | ')); return { lead, said };
}
// Two findings answered seventeen days ago or more: the repaired one is shown to hold, the confirmed one stays in sight.
async function old(s, width) {
  const { p, tag } = s, { lead, said } = await everyFinding(s), page = k => Object.entries(said).find(([x]) => x.startsWith(k))?.[1] || '';
  ok(/One repair held/.test(lead), `${tag}: the Findings page counts the repair that held`, lead.slice(0, 200));
  ok(/It held for \d+ running hours/.test(page('Fixed')), `${tag}: the repaired finding says for how long it held`, page('Fixed').slice(0, 400));
  ok(/no longer held/.test(page('Confirmed')) && /Approve a repair/.test(page('Confirmed')), `${tag}: the confirmed finding is still open, with why`, page('Confirmed').slice(0, 400));
  await s.go('#/tasks'); await p.waitForTimeout(600); const inbox = await p.innerText('#page'); ok(/Cell 2/.test(inbox) && /no longer held/.test(inbox), `${tag}: the inbox still asks about it`, inbox.slice(0, 500));
  const one = await askGeorge(p, width, 'what should we do about cell 2?'), two = await askGeorge(p, width, 'what have you found?'), fix = await askGeorge(p, width, 'did the last repair work?');
  ok(/no longer held/.test(one) && /confirmed it/.test(one), `${tag}: George says it is confirmed and why it is still open`, one); ok(/Cell 2/.test(two), `${tag}: George names it among the open ones`, two); ok(/Yes, it held/.test(fix), `${tag}: George says the repair held`, fix);
  if (process.env.SAY) console.log([lead, ...Object.values(said), inbox, one, two, fix].join('\n=====\n'));
}
async function site(b, width, stage) {
  const s = await open(b, width, stage), { p, tag } = s;
  await s.go('#/trial'); await p.locator('#page a[href="#/dashboards/pilot"]').count().then(n => ok(n === (stage === 'empty' ? 0 : 1), `${tag}: the trial page links to the pilot report`, n));
  const keeps = process.env.HALBERD_KEEPS === '1'; await s.go('#/dashboards'); await s.sound('opens on a real site'); if (keeps) { await s.go('#/dashboards/reports'); await s.sound('reports'); }
  ok(await p.locator('.da-reports').count() === 1 && (await p.locator('.da-tabs a', { hasText: 'Measures' }).count() > 0) === keeps, `${tag}: a real site shows the reports, and measures of its own only when it keeps records`);
  await s.go('#/dashboards/pilot'); if (stage !== 'empty') await p.frameLocator('#daFrame').locator('h1').waitFor(); await s.sound('pilot report');
  const t = stage === 'empty' ? await p.innerText('#page') : await report(p); ok(SAYS[stage].test(t), `${tag}: the report says what this stage supports`, t.slice(0, 300));
  ok(!/per robot per month|per site per month|€250|€100 per/.test(t), `${tag}: no price of Halberd`);
  for (const v of ['normal', 'weekly', 'note', 'compare']) { await s.go(`#/dashboards/${v}`); await s.sound(v); }
  if (stage === 'answered') await old(s, width);
  // Printed: A4, on one or two pages, three at the very most.
  if (stage !== 'empty' && width > 500) {
    await s.go('#/dashboards/pilot'); await p.frameLocator('#daFrame').locator('h1').waitFor();
    const html = await p.$eval('#daFrame', f => f.srcdoc), q = await s.ctx.newPage(); await q.setContent(html, { waitUntil: 'load' });
    const pages = ((await q.pdf({ preferCSSPageSize: true, path: process.env.PDF_DIR ? `${process.env.PDF_DIR}/pilot-${stage}.pdf` : undefined })).toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
    ok(pages >= 1 && pages <= 2, `${tag}: the pilot report prints on one or two pages`, pages); await q.close();
  }
  ok(!s.errs.length, `${tag}: no errors`, s.errs.slice(0, 3).join(' | ')); await s.ctx.close();
}

(async () => {
  const b = await chromium.launch();
  for (const width of [1440, 390]) {
    await demo(b, width).catch(e => ok(false, `demo, ${width}: ${e.message.split('\n')[0]}`));
    for (const stage of Object.keys(STAGES)) await site(b, width, stage).catch(e => ok(false, `${stage}, ${width}: ${e.message.split('\n')[0]}`));
  }
  await b.close(); console.log(bad ? `dashboards: ${bad} FAILED` : 'dashboards: all fine'); process.exit(bad ? 1 : 0);
})();
