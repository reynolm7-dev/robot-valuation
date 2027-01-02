// Running the work: a step is worked to an approved instruction and its reports name the revision; pieces wait for rework apart from scrap; a step with checks
// is finished only once someone has made them; one shift signs over to the next; and, on a customer's site that keeps records, reports made with no connection
// wait on the device, are sent in order, and say so when the site refuses one. In the demos at 1440 and 390; the site is a pretend database that runs the real
// rules (monitor/stepwork.mjs): the database's own are tried in supabase/tests. A folder as the second argument is for pictures.
const { chromium } = require('playwright'), { spawnSync } = require('child_process'), { readFileSync, rmSync, existsSync } = require('fs'), { createServer } = require('http'), path = require('path');
const { signIn, STAGES } = require('../trial-backend.cjs');
const BASE = process.argv[2], SHOTS = process.argv[3], ROOT = path.resolve(__dirname, '../../..'), DIR = 'dist-check-running';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
async function open(b, width, at, dark) {
  const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/status of [45]|ERR_INTERNET_DISCONNECTED/.test(m.text())) errs.push(m.text()); });
  await c.addInitScript(d => { localStorage.setItem('halberd-tour', 'done'); if (d) localStorage.setItem('assay-theme', 'vault'); }, dark);
  const text = sel => p.locator(sel).first().innerText();
  return { c, p, errs, text, go: async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector(sel, { timeout: 15000 }); },
    until: (re, what) => p.waitForFunction(([s, f]) => new RegExp(s, f).test(`${document.querySelector('#page').innerText} ${document.querySelector('.toast')?.textContent || ''} ${document.querySelector('#msg:not([hidden])')?.textContent || ''}`), [re.source, re.flags], { timeout: 10000 }).then(() => ok(true, `${at}: ${what}`), async () => ok(false, `${at}: ${what}`, (await text('#page')).slice(0, 700).replace(/\s+/g, ' '))),
    looks: async what => { const s = await p.evaluate(() => ({ h: document.querySelectorAll('#page h1').length, w: document.documentElement.scrollWidth, odd: /undefined|NaN|\[object|\bnull\b/.test(document.querySelector('#page').innerText),
      solid: [...document.querySelectorAll('#page button:not(.secondary):not(.quiet):not(.linkbtn):not(.qtip):not([aria-pressed]), #page a.btn:not(.secondary)')].filter(x => x.checkVisibility()).length }));
      ok(s.h === 1 && s.w <= width && !s.odd && s.solid <= 1, `${at}: ${what} has one heading, fits, and has one main button at most`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${at.replace(/\W+/g, '-')}.png`, fullPage: true }); } };
}
const stuck = async ({ p, text }, e) => `${e.message.split('\n').slice(0, 4).join(' ')} | ${p.url().split('#')[1]} | ${(await text('#page').catch(() => '')).slice(0, 500).replace(/\s+/g, ' ')}`;
async function demo(b, width, name, dark) {
  const at = `${width} ${name}${dark ? ' dark' : ''}`, x = await open(b, width, at, dark), { p, text, go, until, looks } = x, STEP = '#/orders/instructions/part-motor-flanges.1';
  const yes = () => p.click('dialog.askdlg button[value="yes"]');
  try {
    await p.goto(`${BASE}app/?demo=${name}#/orders/instructions`); await p.waitForSelector('.me-table', { timeout: 30000 }); ok(/^Two of .* steps have an instruction to work to\. One waits for approval\./.test(await text('.plead')), `${at}: the list says how many steps have one`, await text('.plead')); await looks('the instructions');
    await go('#/orders/plan', '#plRelease'); for (const k of await p.$$eval('[data-plpick]:not(:checked)', l => l.map(i => i.dataset.plpick))) await p.check(`[data-plpick="${k}"]`); await p.click('#plRelease'); await yes(); await p.waitForSelector('#plNow');
    const job = await p.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('halberd.demo.plan.'))[1]).plans[0].orders.find(o => o.part === 'part-motor-flanges').job), btn = w => `[data-sw="${w}"][data-swat="${job}|1"]`, row = p.locator('.sw-row', { has: p.locator(`[data-swat="${job}|1"]`) }).first();
    await go('#/orders/work', btn('start')); ok(/Work to revision 1/.test(await row.innerText()) && /Checked before the step is finished/.test(await row.innerText()), `${at}: a step shows the revision to work to, its lines and its checks`, await row.innerText()); await looks('a step with its instruction');
    await p.click(btn('start')); await until(/Started/, 'it starts');
    const count = async (...v) => { await p.click(btn('count')); for (const [k, n] of ['good', 'scrap', 'rework'].entries()) await p.fill(`#swForm [name=${n}]`, String(v[k])); await p.click('#swForm [type=submit]'); };
    await count(20, 1, 3); await until(/20 good, 1 scrap, 3 waiting for rework reported/, 'rework is counted apart from good and scrap'); ok(!await p.locator(btn('done')).count(), `${at}: with rework waiting the step can't be finished`);
    await p.click(btn('mend')); await looks('reporting rework'); await p.fill('#swForm [name=good]', '4'); await p.click('#swForm [type=submit]'); await until(/only 3 are waiting for rework/, 'no more can come good than was waiting');
    await p.fill('#swForm [name=good]', '2'); await p.fill('#swForm [name=scrap]', '1'); await p.click('#swForm [type=submit]'); await until(/22 good, 2 scrap reported/, 'what came good is added to good, once');

    // A new revision is approved while the step is in progress: it is shown, and reports name it.
    await go('#/tasks', '#page h1'); await until(/An instruction waits for approval/, 'the inbox says an instruction waits');
    await go(STEP, '[data-memove=approved]'); await looks('a revision in review'); await p.click('[data-memove=approved]'); await yes(); await until(/Work to revision 2\./, 'approved, it is the one to work to'); ok(/Earlier revisions/.test(await text('#page')) && /Revision 1: .*, replaced/.test(await text('#page')), `${at}: and the one before is kept as replaced`);
    await go('#/orders/work', btn('done')); ok(/Work to revision 2/.test(await row.innerText()), `${at}: the step shows the new revision`);
    await p.click(btn('done')); await until(/It waits for its check/, 'finished, it waits for its check'); ok(/waiting for a check/.test(await text('.plead')), `${at}: the top of the page counts it`, await text('.plead'));
    const fields = async good => { await p.click(btn('pass')); for (const f of await p.locator('#swForm select').all()) await f.selectOption(good ? 'yes' : 'no'); for (const f of await p.locator('#swForm input').all()) { const [lo, hi] = (await f.locator('xpath=../span').innerText()).match(/[\d.]+/g).map(Number); await f.fill(String(good ? (lo + hi) / 2 : hi + 1)); } };
    await p.click(btn('pass')); await looks('checking a step'); await p.click('#swForm [type=submit]'); await until(/say what you found for each check/, 'a check left empty is not a pass'); await p.click('#swCancel');
    await fields(false); await p.click('#swForm [type=submit]'); await until(/outside its limits: send the step back instead/, 'what is outside its limits does not pass'); await p.click('#swCancel');
    await p.click(btn('fail')); await p.fill('#swForm [name=why]', 'Burr on the edge'); await p.click('#swForm [type=submit]'); await until(/Sent back: Burr on the edge/, 'sent back, it says why and goes on');
    await p.click(btn('done')); await p.waitForSelector(btn('pass')); await fields(true); await p.click('#swForm [type=submit]'); await until(/Step passed/, 'inside its limits it passes'); await p.$$eval('#page details', l => l.forEach(d => { d.open = true; }));
    ok(/Checked by the same person who finished it/.test(await row.innerText()), `${at}: and the record says the same person did both`, await row.innerText()); await looks('a checked step');

    // Withdrawn: nothing to work to. The next revision, written by hand.
    await go(STEP, '[data-mewhy=withdrawn]'); await p.click('[data-mewhy=withdrawn]'); await p.fill('#meWhy', 'Wrong size on it'); await p.click('#meWhyGo'); await yes(); await until(/Revision 2 was withdrawn, so there is nothing to work to/, 'withdrawn, the one before does not come back');
    await go('#/orders/work', '.sw-row'); await p.$$eval('#page details', l => l.forEach(d => { d.open = true; })); ok(/was withdrawn: Wrong size on it\. Only a stop can be reported/.test(await text('#page')), `${at}: and its step says why it has stopped`);
    await go(STEP, '#meEdit'); await p.click('#meEdit'); await p.waitForSelector('#meForm'); await p.click('#meForm [type=submit]'); await p.waitForSelector('.fderr:not([hidden])'); ok(/say what changed/.test(await text('#meForm .fderr')), `${at}: a next revision says what changed`);
    await p.fill('[name=note]', 'Size put right'); await p.click('#meMore'); const last = p.locator('.me-check').last(); await last.locator('[name=what]').fill('Width'); await last.locator('[name=low]').fill('9,5'); await last.locator('[name=high]').fill('wide'); await p.click('#meForm [type=submit]'); await until(/its limits as numbers/, 'a limit that is not a number is refused');
    await last.locator('[name=high]').fill('10.5'); await looks('writing a revision'); await p.click('#meForm [type=submit]'); await until(/Revision 3.*Draft/s, 'it is saved as a draft'); ok(/Width: 9\.5 to 10\.5/.test(await text('#page')), `${at}: with its new check`);
    await p.click('[data-memove=review]'); await p.waitForSelector('[data-mewhy=draft]'); await p.click('[data-mewhy=draft]'); await p.fill('#meWhy', 'Unit is missing'); await p.click('#meWhyGo'); await until(/Sent back: Unit is missing/, 'sent back, the draft says why');

    // One shift signs over, the next takes over under another name.
    await go('#/handover', '[data-ho=give]'); await looks('a shift to hand over'); await p.click('[data-ho=give] [type=submit]'); await until(/say who is handing over/, 'a handover needs a name');
    await p.reload(); await p.waitForSelector('[data-ho=give]', { timeout: 30000 });   // signed as soon as the page is there, before the rest of the inbox has loaded
    await p.fill('[data-ho=give] [name=who]', 'Ann'); await p.fill('[data-ho=give] [name=note]', 'Coolant low <b>on</b> cell 1'); await p.click('[data-ho=give] [type=submit]'); await p.waitForSelector('[data-ho=take]'); ok(/Handed over by Ann/.test(await text('#handSign')) && /Coolant low <b>on<\/b> cell 1/.test(await text('#handSign')) , `${at}: it keeps who and the note as typed`);
    const items = await p.locator('.ho-open li').count(), inbox = await p.waitForFunction(() => document.querySelector('header a[href="#/tasks"]')?.textContent.match(/\d+/)?.[0], null, { timeout: 15000 }).then(h => h.jsonValue()).catch(() => null); ok(inbox && items >= inbox - 1, `${at}: and everything the inbox held then`, `${items} kept, ${inbox} in the inbox`); await looks('a handover that waits');
    await go('#/tasks', '#page h1'); await until(/A shift handover waits to be taken over/, 'it is in the inbox until someone takes over');
    await go('#/handover', '[data-ho=take]'); await p.fill('[data-ho=take] [name=who]', 'ann'); await p.click('[data-ho=take] [type=submit]'); await until(/must be someone else/, 'nobody takes over from themselves');
    await p.fill('[data-ho=take] [name=who]', 'Ben'); await p.click('[data-ho=take] [type=submit]'); await until(/Taken over by Ben/, 'the next shift signs'); ok(!await p.locator('#handSign form').count(), `${at}: and nothing in it can be changed after that`); await looks('a signed handover');
    await p.reload(); await p.waitForSelector('#handSign h2', { timeout: 30000 }); ok(/Taken over by Ben/.test(await text('#handSign')), `${at}: it is there after a reload`);
  } catch (e) { ok(false, `${at}: went to the end`, await stuck(x, e)); }
  ok(!x.errs.length, `${at}: nothing went wrong in the page`, x.errs.join(' | ')); await x.c.close();
}
async function customer(b, base, width) {
  const { report } = await import('../../../monitor/stepwork.mjs'), at = `${width} no connection`, x = await open(b, width, at), { c, p, text, go, until, looks } = x, site = await STAGES.settled(), robot = site.hours[0].robot.serial, now = () => Math.floor(Date.now() / 1000), me = 'customer@example.com';
  const jobs = ['a', 'b'].map(id => ({ id, name: `Order ${id.toUpperCase()}`, robot, qty: 50, start: new Date(Date.now() - 864e5).toISOString().slice(0, 16), due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) })); site.settings.jobs = jobs;
  const plans = [{ id: 'p1', version: 1, by: me, at: now(), orders: jobs.map(j => ({ job: j.id, name: j.name, part: 'p', qty: 50, place: 'Cell', from: now(), to: now() + 86400, material: [], steps: [{ station: robot, place: 'Cell', note: 'Deburr', minutes: 2 }] })) }];
  const recs = [{ kind: 'method', id: 'p.1.1', by: me, at: now(), rev: 3, body: { part: 'p', step: 1, station: robot, n: 1, title: 'Deburr', lines: ['All edges'], checks: [], note: null, state: 'approved', why: null, writtenBy: me, writtenAt: 1, approvedBy: me, approvedAt: 2 } }];
  let down = false, work = [], holds = [], tries = 0; await signIn(c, site);
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer' };
  await c.route('**/rest/v1/**', r => down ? r.abort('internetdisconnected') : r.fallback());
  const rpc = (name, fn) => c.route(`**/rpc/${name}`, r => { if (down) return r.abort('internetdisconnected'); if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); const [status, body] = fn(r.request().postDataJSON() || {}); return r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }); });
  await rpc('monitor_read_records', q => [200, [...recs, ...holds].filter(r => q.p_kinds.includes(r.kind))]); await rpc('monitor_list_plan', () => [200, { plans, reservations: [] }]); await rpc('monitor_list_steps', () => [200, work]); await rpc('monitor_list_quotes', () => [200, []]); await rpc('monitor_list_drawings', () => [200, []]);
  const rules = () => ({ jobs, plans, work, holds: holds.map(h => ({ ...h.body, id: h.id })), inspections: [], methods: recs.map(r => ({ ...r.body, id: r.id })) });
  await rpc('monitor_report_step', q => { tries++; try { work = report(rules(), q.p_ask, { by: me, at: now() }); return [200, {}]; } catch (e) { return [400, { code: '22023', message: e.message }]; } });
  const btn = (w, j) => `[data-sw="${w}"][data-swat="${j}|1"]`, count = async (j, good) => { await p.click(btn('count', j)); await p.fill('#swForm [name=good]', String(good)); await p.fill('#swForm [name=scrap]', '0'); await p.click('#swForm [type=submit]'); }, kept = () => p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('halberd.waiting.')).flatMap(([, v]) => JSON.parse(v)));
  try {
    await p.goto(`${base}app/#/orders/work`); await p.waitForSelector(btn('start', 'a'), { timeout: 30000 }); await p.click(btn('start', 'a')); await until(/Started/, 'a report is sent'); ok(work.length === 1 && work[0].method === 'p.1.1', `${at}: with the revision it was worked to`, JSON.stringify(work[0]));
    down = true; await count('a', 10); await until(/It waits on this device until there is a connection/, 'with no connection it waits on the device'); await count('a', 20); await until(/20 good reported/, 'and the next one builds on it'); await p.click(btn('start', 'b')); await until(/Three reports wait on this device/, 'the page counts them');
    ok(/No connection\. This is what was read/.test(await text('#page')) && /Waits on this device to be sent/.test(await text('.sw-row')), `${at}: and says what is not sent yet`, await text('#page')); ok(work.length === 1 && (await kept()).length === 3, `${at}: none has reached the site`); await looks('reports that wait');
    await p.click('#swSend'); await until(/There is still no connection/, 'sending them by hand says there is still none'); ok((await kept()).length === 3, `${at}: and they stay`);
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('assay-session')); s.expires = 1; localStorage.setItem('assay-session', JSON.stringify(s)); }); await c.route('**/auth/v1/token**', r => down ? r.abort('internetdisconnected') : r.fallback());
    await p.click('#swSend'); await p.waitForTimeout(600); ok(await p.evaluate(() => !!localStorage.getItem('assay-session')) && (await kept()).length === 3, `${at}: a sign-in that runs out with no connection does not sign anyone out`); await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('assay-session')); s.expires = Date.now() + 36e5; localStorage.setItem('assay-session', JSON.stringify(s)); });

    // Meanwhile order A was put on hold by someone else. Back in range, what still holds is kept and the rest says why not.
    holds = [{ kind: 'hold', id: 'h1', by: 'lead@example.com', at: now(), rev: 1, body: { about: 'order:a', why: 'Burrs found', open: true, heldBy: 'lead@example.com', heldAt: now() } }]; down = false; tries = 0; await p.evaluate(() => dispatchEvent(new Event('online')));
    await until(/Reports that were not kept/, 'back in range they are sent by themselves'); const t = await text('#page');
    ok(/Order A is on quality hold/i.test(t) && /the one before it was not kept/.test(t) && !/wait on this device|still no connection/.test(t), `${at}: one the site refuses says why, and so does what was made on top of it`, t.slice(0, 900)); ok(work.length === 2 && work[0].job === 'b' && typeof work[0].made === 'number' && tries === 2, `${at}: the other order's is kept, with when it was made`, JSON.stringify([work[0], tries])); await looks('reports that were not kept');
    await go('#/tasks', '#page h1'); await until(/Reports made with no connection were not kept/, 'the inbox says so too'); await go('#/orders/work', '[data-swdrop]');
    for (let n = 2; n; n--) { await p.locator('[data-swdrop]').first().click(); await p.click('dialog.askdlg button[value="yes"]'); await p.waitForFunction(k => document.querySelectorAll('[data-swdrop]').length === k, n - 1); } ok(!(await kept()).length, `${at}: each is removed only when a person says so`);
    // Another account on this device does not send what this one made.
    down = true; await p.click(btn('block', 'b')); await p.fill('#swForm [name=why]', 'Tool broke'); await p.click('#swForm [type=submit]'); await until(/It waits on this device/, 'a stop waits too'); await p.evaluate(() => { const [k, v] = Object.entries(localStorage).find(([x]) => x.startsWith('halberd.waiting.')); localStorage.setItem(k, JSON.stringify(JSON.parse(v).map(x => ({ ...x, user: 'other@example.com' })))); });
    down = false; tries = 0; await go('#/orders', '.od-tabs'); await go('#/orders/work', btn('count', 'b')); await until(/One report made under another account waits here until that person signs in/, 'a report of another account is left for them'); ok(!tries, `${at}: and is not sent under this one`);
  } catch (e) { ok(false, `${at}: went to the end`, await stuck(x, e)); }
  ok(!x.errs.length, `${at}: nothing went wrong in the page`, x.errs.join(' | ')); await c.close();
}
(async () => {
  const b = await chromium.launch(), only = process.env.RUNNING_ONLY;
  if (only !== 'customer') { const list = [[1440, '1'], [390, '1', true], [1440, 'packing'], [390, 'welding'], [1440, 'mixed', true]]; for (let i = 0; i < list.length; i += 3) await Promise.all(list.slice(i, i + 3).map(x => demo(b, ...x))); }
  if (only !== 'demo') {
    const built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: DIR, HALBERD_KEEPS: '1' }, encoding: 'utf8' }); ok(built.status === 0, 'it builds with records kept', built.stderr);
    const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
    const s = createServer((q, r) => { let f = path.join(ROOT, DIR, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!f.startsWith(path.join(ROOT, DIR)) || !existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }).end(readFileSync(f)); });
    await new Promise(r => s.listen(0, r)); const base = `http://localhost:${s.address().port}/`; await Promise.all([customer(b, base, 1440), customer(b, base, 390)]); s.close(); rmSync(path.join(ROOT, DIR), { recursive: true, force: true });
  }
  await b.close(); console.log(bad ? `running: ${bad} failed` : 'running: all fine'); process.exit(bad ? 1 : 0);
})();
