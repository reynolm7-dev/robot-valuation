// Roles on the screen (MSR-015): nobody is offered a press their role would be refused, and what the database refuses is said in
// its own words. An owner, a manager with a limit, a technician and a viewer sign in to a copy of the site, against a pretend
// database that keeps the lists by the app's own rules. Then a page opened before the change, built with HALBERD_TEAM=0, which is
// told to reload. A folder as the second argument is for pictures.
const { chromium } = require('playwright'), { show } = require('../inbox-row.cjs'), { spawnSync } = require('child_process'), { createServer } = require('http'), { readFileSync, rmSync, existsSync } = require('fs'), path = require('path');
const { signIn, STAGES } = require('../trial-backend.cjs');
const SHOTS = process.argv[3], ROOT = path.resolve(__dirname, '../../..'), DIR = 'dist-check-roles', OLD = 'dist-check-before';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const now = () => Math.floor(Date.now() / 1000);
async function as(b, base, width, team, dark) {
  const at = `${width} ${team ? team.role : 'before'}`, site = await STAGES.trial(), robot = site.hours[0].robot.serial, t = now() - 86400;
  site.settings.jobs = [{ id: 'a', name: 'Brackets', customer: 'Acme', robot, qty: 500, start: new Date(Date.now() - 864e5).toISOString().slice(0, 16), due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) }];
  site.settings.work = [{ id: 'w1', title: 'Paint the guard', by: 'Bo', at: t, state: 'open', source: 'person', waits: true }, { id: 'w2', title: 'Joint 3 grease', by: 'Bo', at: t, state: 'open', source: 'person', approval: true, owner: 'Bo', issue: `${robot}:Old check` },
    { id: 'w3', title: 'Order gloves', by: 'Bo', at: t, state: 'open', source: 'person' }];
  const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = [], recs = [{ kind: 'hold', id: 'h1', by: 'bo@example.com', at: t, rev: 1, body: { about: 'order:a', why: 'Burrs found', open: true, heldBy: 'bo@example.com', heldAt: t } },
    { kind: 'part', id: 'pb', by: 'bo@example.com', at: t, rev: 1, body: { name: 'Brackets', price: 41.5, route: [{ station: robot, minutes: 1 }], material: [] } }, { kind: 'agreement', id: 'l1', by: 'bo@example.com', at: t, rev: 1, body: { name: 'Press lease', kind: 'lease', monthly: 777 } }], saved = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/status of [45]/.test(m.text())) errs.push(m.text()); });
  const row = await signIn(c, site, { team: team || false }), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer' };
  if (dark) await c.addInitScript(() => localStorage.setItem('assay-theme', 'vault'));
  const rpc = (name, fn) => c.route(`**/rpc/${name}`, r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); const [status, body] = fn(r.request().postDataJSON() || {}); return r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }); });
  // What supabase/team.sql keeps from a technician and a viewer is kept from them here too.
  const boss = !team || ['owner', 'manager'].includes(team.role), shown = r => r.kind === 'part' && !boss ? { ...r, body: (({ price, ...b }) => b)(r.body) } : r;
  await rpc('monitor_read_records', q => [200, recs.filter(r => q.p_kinds.includes(r.kind) && (boss || !['cost', 'agreement', 'case'].includes(r.kind))).map(shown)]);
  await rpc('monitor_save_record', q => { saved.push(q); const r = { kind: q.p_kind, id: q.p_id, body: q.p_body, by: 'customer@example.com', at: now(), rev: (q.p_rev || 0) + 1 }; recs.push(r); return [200, r]; });
  for (const n of ['monitor_list_plan']) await rpc(n, () => [200, { plans: [], reservations: [] }]); for (const n of ['monitor_list_steps', 'monitor_list_quotes', 'monitor_list_drawings']) await rpc(n, () => [200, []]);
  const page = () => p.locator('#page').innerText(), go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); await p.waitForTimeout(400); };
  const seen = sel => p.locator(sel).evaluateAll(l => l.filter(e => e.checkVisibility()).length);
  const looks = async what => { const s = await p.evaluate(() => ({ h: [...document.querySelectorAll('#page h1')].filter(x => x.checkVisibility()).length, w: document.documentElement.scrollWidth, odd: /undefined|NaN|\[object/.test(document.querySelector('#page').innerText) })); ok(s.h === 1 && s.w <= width && !s.odd, `${at}: ${what} is whole and fits`, JSON.stringify(s));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${at.replace(/\W+/g, '-')}${dark ? '-dark' : ''}.png` }); };
  return { at, c, p, row, db: row.db, robot, errs, saved, page, go, seen, looks, rpc, start: async hash => { await p.goto(`${base}app/#/${hash}`); await p.waitForSelector('#page h1:visible', { timeout: 30000 }); await p.waitForTimeout(600); },
    end: async e => { if (e) ok(false, `${at}: went to the end`, `${e.message.split('\n').slice(0, 4).join(' ')} | ${p.url().split('#')[1]} | ${(await page().catch(() => '')).slice(0, 400).replace(/\s+/g, ' ')}`); ok(!errs.length, `${at}: nothing went wrong in the page`, errs.join(' | ')); await c.close(); } };
}
const run = async (x, fn) => { let e; try { await fn(x); } catch (er) { e = er; } await x.end(e); };
const answerOf = 'button[data-next="answer"]', dlg = 'dialog[open]';
const real = async (x, press) => { await x.p.locator(`${answerOf}:visible`).first().click(); await x.p.waitForSelector(dlg); await x.p.waitForTimeout(300); if (press) await press(x.p.locator(dlg)); };

const owner = x => run(x, async ({ at, p, db, start, go, seen, looks, saved, page }) => {
  await start('tasks'); await p.waitForSelector(answerOf); await looks('tasks'); await show(p, p.locator('.ib-row', { has: p.locator(answerOf) })); ok(await seen('#ibPanel [data-no]') > 0 && !await seen('#lookOnly') && await (await show(p, '.ib-row[data-item="task:w1"]')).locator('[data-job-approve]').count() === 1, `${at}: is offered every press`);
  await real(x, async d => { ok(/No, not a problem/.test(await d.innerText()) && /Owners can approve any amount/.test(await d.locator('.ap-more').textContent()), `${at}: may say it is no problem, and reads who may approve`); await d.locator('summary').first().click(); await d.locator('[name=owner]').fill('Bo'); await d.locator('[data-answer=right]').click(); });
  await p.waitForFunction(() => /With Bo\./.test(document.querySelector('#page').innerText)); await p.waitForTimeout(500);
  ok(db.lists.work[0].owner === 'Bo' && db.lists.findings[0]?.answer === 'right' && db.sent.length === 1, `${at}: approves a repair for someone else, answer and task in one press`, JSON.stringify(db.sent));
  ok(saved.some(s => s.p_kind === 'approval' && s.p_body.answer === 'yes'), `${at}: and the approval is kept`);
  // Someone else changes a task meanwhile: the press goes on what stands now.
  db.press([{ do: 'add', in: 'work', id: 'b1', title: 'From Bo', source: 'person' }], 'Bo');
  await (await show(p, '.ib-row[data-item="task:w1"]')).locator('[data-job-approve="w1"]').click(); await p.waitForFunction(() => /From Bo/.test(document.querySelector('#page').innerText)); ok(!db.lists.work.find(t => t.id === 'w1').waits, `${at}: a job is approved`);
  db.press([{ do: 'start', in: 'work', id: 'w3' }], 'Bo'); const n = db.sent.length; await p.click('[data-close="w3"]'); await p.waitForFunction(() => /Closed: Order gloves|Marked done/.test(document.body.innerText)); ok(db.lists.work.find(t => t.id === 'w3').state === 'done' && db.sent.length === n + 2, `${at}: a press on a task someone just changed is made again on what stands`);
  await go('#/quality/order/a', '.ql-hold'); ok(await seen('[data-clear]') === 1, `${at}: may clear a hold`); await go('#/approvals', '#apRuleH'); ok(/Owners can approve any amount/.test(await page()) && !/no roles yet/.test(await page()), `${at}: Approvals says who may approve`); await looks('approvals');
});
const manager = x => run(x, async ({ at, p, db, start, looks }) => {
  await start('tasks'); await p.waitForSelector(answerOf);
  await real(x, async d => { const eur = d.locator('[name=eur]'); await eur.waitFor(); ok(/Your limit is €500\./.test(await d.locator('.ap-more').textContent()), `${at}: reads their own limit`); await eur.fill('900'); await looks('the question with a cost'); await d.locator('[data-answer=right]').click(); });
  await p.waitForSelector('#msg.bad'); const told = await p.locator('#msg').innerText(); ok(/over your limit of 500 euro: an owner can approve it/.test(told) && !db.lists.findings.length && db.lists.work.length === 3, `${at}: over the limit it is refused in words, and nothing is saved`, told);
  await real(x, async d => { await d.locator('[name=eur]').waitFor(); await d.locator('[data-answer=right]').click(); }); await p.waitForFunction(() => /give the cost/i.test(document.querySelector('#msg').innerText)); ok(!db.lists.findings.length, `${at}: with no cost it is refused too`);
  await real(x, async d => { await d.locator('[name=eur]').fill('300'); await d.locator('[data-answer=right]').click(); }); await p.waitForFunction(() => /Task made/.test(document.body.innerText)); ok(db.lists.work[0].eur === 300, `${at}: within it, it goes in with its cost`);
});
const technician = x => run(x, async ({ at, p, db, saved, start, go, seen, looks, page }) => {
  await start('tasks'); await p.waitForSelector(answerOf); await looks('tasks');
  await show(p, p.locator('.ib-row', { has: p.locator(answerOf) })); ok(!await seen('[data-no]') && !await seen('[data-job-approve]') && /Waits for an owner or a manager/.test(await page()), `${at}: is not offered "Not a problem", or a yes to a job that waits`);
  await show(p, '.ib-row[data-item$=":w2"]'); const theirs = await seen('#ibPanel [data-edit], #ibPanel [data-back]'); await show(p, '.ib-row[data-item="task:w3"]'); ok(!theirs && await p.locator('#ibPanel .jb-edit').count() === 1, `${at}: can't change someone else's repair, and can change a to-do`);
  await real(x, async d => { const t = await d.innerText(); ok(/Yes, take the repair on/.test(t) && !/not a problem\n|Request changes/.test(t.replace(/say it is not a problem/, '')) && /An owner or a manager can say it is not a problem/.test(t), `${at}: may say it is real, and takes it on`, t); await looks('the question'); await d.locator('[data-answer=right]').click(); });
  await p.waitForFunction(() => /Task made/.test(document.body.innerText)); ok(db.lists.work[0].owner === 'customer' && !saved.some(s => s.p_kind === 'approval'), `${at}: the repair is under their own name, and no approval is written`, JSON.stringify([db.lists.work[0], saved]));
  const id = db.lists.findings[0].id; await go(`#/finding/${encodeURIComponent(id)}`, '#fdAct'); await looks('a finding'); ok(await seen('#fdRepair') === 1 && /Give the repair back/.test(await page()), `${at}: records the repair, or gives it back`);
  await p.click('#fdTakeBack'); await p.waitForSelector('#fdApprove'); ok(/Take the repair on/.test(await page()) && !await seen('#fdLeaveBtn') && !await seen('#fdAsk') && await p.inputValue('#fdApprove [name=owner]') === 'customer', `${at}: given back, it can be taken on again, not left or given to someone else`);
  await p.click('#fdApprove [type=submit]'); await p.waitForSelector('#fdTakeBack'); ok(db.lists.work[0].owner === 'customer', `${at}: from the finding's own page too`);
  db.press([{ do: 'leave', in: 'findings', id, why: 'New gripper in March', rev: db.revs[`findings ${id}`] }], 'Bo'); await p.reload(); await p.waitForSelector('#fdAct'); ok(!await seen('#fdReopen, #fdLeaveBtn'), `${at}: what a manager closed stays closed to them`);
  await go('#/quality/order/a', '.ql-hold'); ok(!await seen('[data-clear]') && /Clearing it: an owner or a manager does this\./.test(await page()) && await p.locator('.ql-hold').count() === 1, `${at}: a hold says who clears it`); await looks('a hold');
  await go('#/approvals', '#apRuleH'); ok(/not approve one for someone else/.test(await page()), `${at}: Approvals says what they may do`);
});
const viewer = x => run(x, async ({ at, p, db, robot, start, go, seen, looks, page }) => {
  await start('overview'); ok(/You can look at this site but not change it\./.test(await p.locator('#lookOnly').innerText()), `${at}: is told once, at the top`);
  for (const [hash, what] of [['#/overview', 'overview'], ['#/tasks', 'tasks'], ['#/approvals', 'approvals'], [`#/robot/${robot}`, 'a robot'], ['#/agent', 'George'], ['#/quality/order/a', 'a hold']]) { await go(hash, '#page h1'); await looks(what);
    const n = await seen('#page button[data-next], [data-no], [data-settle], [data-dismiss], [data-back], [data-close], [data-job-approve], [data-job-start], [data-reopen], [data-todo], #wkAddBtn, .jb-edit, [data-clear], [data-hold], [data-job-no], [data-sok], [data-sno], [data-closetask]'); ok(n === 0, `${at}: ${what} offers nothing that would be refused`, String(n)); }
  await go('#/findings', '#page h1'); await p.locator('a.rowlink').first().click(); await p.waitForSelector('#fdAct'); ok(!await seen('#fdAct button, #fdAct form') && (await p.locator('#fdAct').innerText()).trim().length > 10, `${at}: a finding can be read, and asks them nothing`); await looks('a finding'); ok(!db.sent.length, `${at}: and nothing was sent`);
});
// UX-WS-5 and UX-IN-7: each role's own workspaces, and what the inbox opens on. A page of another workspace still opens from a link.
const MINE = { owner: ['Command', 'Work', 'Site', 'Infrastructure'], manager: ['Command', 'Work', 'Site'], technician: ['Site'], viewer: ['Command', 'Work', 'Site', 'Infrastructure'] };
const OPENS = { owner: 'wkApprove', manager: 'wkAction', technician: 'wkOpen', viewer: 'wkAction' };
const menus = role => x => run(x, async ({ at, p, start, go, seen, looks, page }) => {
  const mine = MINE[role], names = sel => p.$$eval(sel, l => l.map(e => e.textContent.trim())), box = () => p.locator('#wsSwitch');
  await start('');
  // The page's own code comes after its first heading: wait for the choice itself, or for the one workspace to open.
  if (mine.length === 1) await p.waitForFunction(() => /^#\/overview/.test(location.hash), null, { timeout: 30000 }); else await p.waitForSelector('.ws-row', { timeout: 30000 });
  await p.waitForTimeout(500);
  if (mine.length === 1) {
    ok(/^#\/overview/.test(new URL(p.url()).hash) && !await seen('.ws-row'), `${at}: UX-WS-5 goes straight to their one workspace`, p.url()); await looks('the first page');
    await p.evaluate(() => { location.hash = '#/workspaces'; }); await p.waitForFunction(() => location.hash === '#/overview'); ok(!await seen('.ws-row'), `${at}: and is never asked to choose`);
    ok(await box().isDisabled() && await box().locator('.ws-name').innerText() === 'Site' && !await seen('#wsMenu'), `${at}: the header names it, with nothing to press`, await box().locator('.ws-name').innerText());
    await go('#/stock', '#page h1'); ok(await box().locator('.ws-name').innerText() === 'Site' && !await seen('#tabs [aria-current]') && /Site/.test(await p.locator('.crumbs').innerText()), `${at}: a page of Work opens from a link, and the menu stays theirs`, await box().locator('.ws-name').innerText()); await looks('a page of Work');
  } else {
    ok((await names('.ws-row b')).join() === mine.join(), `${at}: UX-WS-5 chooses between their own workspaces`, (await names('.ws-row b')).join()); await looks('the choice');
    await p.keyboard.press(String(mine.length)); await p.waitForFunction(() => !/workspaces/.test(location.hash)); await p.waitForSelector('#page h1:visible'); await p.click('#wsSwitch');
    ok((await names('#wsMenu button b')).join() === mine.join() && await box().locator('span').first().innerText() === mine.at(-1), `${at}: and switches between the same ones`, (await names('#wsMenu button b')).join()); await p.keyboard.press('Escape');
  }
  await go('#/tasks', '.wk-grp h2'); await p.waitForFunction(() => !document.querySelector('[data-sofar]'), null, { timeout: 15000 }); const heads = await p.$$eval('#page .win[id^=wk]', l => l.map(h => h.id));
  ok(heads[0] === OPENS[role] && ['wkAction', 'wkApprove', 'wkOpen'].every(h => heads.includes(h)), `${at}: UX-IN-7 the inbox opens on ${OPENS[role]}, with the rest under it`, heads.join()); await looks('the inbox');
});
// UX-CU-4: what things sell for and what the factory costs to run show to an owner and a manager. To others a page says who sees them, never that there are none.
const SEES = /An owner or a manager of this site sees prices and costs/, MONEY = /€\s?\d|No price|Not set|lease/i;
const money = x => run(x, async ({ at, p, saved, start, go, seen, looks, page }) => {
  const boss = /owner|manager/.test(at); await start('flow/parts'); await p.waitForSelector('#flAdd, .fl-parts', { state: 'attached' });
  ok(/€41\.50/.test(await page()) === boss && boss === /Price a piece/.test(await page()) && (boss || !/Not set/.test(await page())), `${at}: Flow ${boss ? 'shows' : 'has no column for'} a part's price`); await looks('parts');
  if (!/viewer/.test(at)) { await p.click('[data-edit="pb"]'); await p.waitForSelector('#flPart'); ok(await seen('#flPart [name=price]') === (boss ? 1 : 0), `${at}: the part's form ${boss ? 'has' : 'leaves out'} the price`); await looks('the part form');
    await p.click('#flPart [type=submit]'); await p.waitForSelector('#flPart', { state: 'detached' }); ok(saved.at(-1).p_kind === 'part' && (saved.at(-1).p_body.price ?? null) === (boss ? 41.5 : null), `${at}: and saving it sends ${boss ? 'the price' : 'none'}`, JSON.stringify(saved.at(-1))); }
  for (const h of ['profit', 'profit/costs', 'profit/next', 'profit/setup', 'profit/budgets', 'profit/invoices', 'profit/order/a']) { await go(`#/${h}`, '#page h1'); await p.waitForTimeout(300); const t = await page(); ok(boss ? !SEES.test(t) : SEES.test(t) && !MONEY.test(t) && !await seen('#page form, #page table'), `${at}: ${h} ${boss ? 'opens' : 'says who sees it'}`, t.slice(0, 300)); }
  await looks('Order profit');
  await go('#/orders', '#page h1'); await p.waitForTimeout(500); ok(boss || !/pays best|worth in Settings|€/i.test(await page()), `${at}: Orders ${boss ? 'may rank by what pays' : 'ranks nothing by money'}`);
  await go('#/tasks', '.wk-grp h2'); await p.waitForFunction(() => !document.querySelector('[data-sofar]'), null, { timeout: 15000 }); ok(/factory costs aren't in/.test(await page()) === boss, `${at}: the inbox ${boss ? 'asks for the month\'s costs' : 'asks nobody for costs they can\'t see'}`);
  if (/viewer/.test(at)) { await go('#/business', '#page h1'); await p.waitForTimeout(500); ok(SEES.test(await page()) && !/No price|No lease|No order can be costed/.test(await page()), `${at}: Business overview says who sees what each order leaves`); await looks('business'); await go('#/financials', '#page h1'); ok(!await p.locator('#tabs a[href="#/profit"]').count() && !await p.locator('.sectabs a[href="#/profit"]').count(), `${at}: and the menu leaves out Order profit`); }
});
// The site as it was built before roles, once the database has moved on: a page like that still holds the lists in its settings.
const before = x => run(x, async ({ at, p, rpc, start, go, page }) => {
  // A job that waits for a yes, and a repair whose problem has gone, have no mark of urgency: Overview draws all the same.
  await start('overview'); await p.waitForSelector('#ovFloor svg', { timeout: 20000 }); ok(/Joint 3 grease/.test(await page()), `${at}: Overview lists a repair whose problem has gone`);
  await go('#/approvals', '#apRuleH'); await p.waitForFunction(() => !/Looking for what needs a yes/.test(document.querySelector('#page').innerText), null, { timeout: 15000 }); ok(/One thing waits for your yes\./.test(await page()), `${at}: Approvals lists the job that waits`, (await page()).slice(0, 300));
  const words = 'Not saved. Halberd has been updated since you opened this page. Reload it, then make your change again.'; await rpc('monitor_save_settings', () => [400, { message: words }]);
  await go('#/tasks', '[data-close="w3"]'); await p.click('[data-close="w3"]'); await p.waitForSelector('#msg.bad'); ok((await p.locator('#msg').innerText()).includes(words), `${at}: a page opened before the change is told to reload`, await p.locator('#msg').innerText());
});
(async () => {
  for (const [out, env, what] of [[DIR, { HALBERD_KEEPS: '1' }, 'with roles'], [OLD, { HALBERD_TEAM: '0', HALBERD_KEEPS: '0' }, 'as before them']]) { const built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: out, ...env }, encoding: 'utf8' }); ok(built.status === 0, `it builds ${what}`, built.stderr); }
  const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
  const s = createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (![DIR, OLD].some(d => f.startsWith(path.join(ROOT, d) + path.sep)) || !existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }).end(readFileSync(f)); });
  await new Promise(r => s.listen(0, r)); const root = `http://localhost:${s.address().port}/`, base = `${root}${DIR}/`, b = await chromium.launch(), only = process.env.ROLES_ONLY;
  const list = [[owner, 1440, { role: 'owner' }], [technician, 375, { role: 'technician' }], [viewer, 768, { role: 'viewer' }], [manager, 768, { role: 'manager', limit: 500 }], [technician, 1440, { role: 'technician' }, true], [viewer, 375, { role: 'viewer' }], [viewer, 1440, { role: 'viewer' }, true], [owner, 375, { role: 'owner' }], ...[['owner', 1440], ['manager', 768], ['technician', 1440], ['technician', 375], ['viewer', 1440]].map(([role, w]) => [menus(role), w, { role }]), [money, 1440, { role: 'technician' }], [money, 375, { role: 'technician' }], [money, 1440, { role: 'viewer' }], [money, 768, { role: 'manager', limit: 500 }]].filter(l => !only || l[2].role === only);
  for (let i = 0; i < list.length; i += 3) await Promise.all(list.slice(i, i + 3).map(async ([fn, w, team, dark]) => fn(await as(b, base, w, team, dark))));
  if (!only) await before(await as(b, `${root}${OLD}/`, 1440, null));
  await b.close(); s.close(); for (const d of [DIR, `${DIR}-brand-kit`, OLD, `${OLD}-brand-kit`]) rmSync(path.join(ROOT, d), { recursive: true, force: true }); console.log(bad ? `roles: ${bad} failed` : 'roles: all fine'); process.exit(bad ? 1 : 0);
})();
