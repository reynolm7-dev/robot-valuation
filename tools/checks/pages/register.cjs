// The register of machines (#/readers/register). In the demo, at 1440 and 390 wide: every robot has an ID of its own, a waiting name can
// be linked, a move keeps the old place, a retired machine keeps its history, and it survives a reload. Then a signed-in site, in a build
// with the register on, against a pretend database that keeps the same rules: a robot whose controller was changed is one robot with
// one history at its old address, and a robot nobody linked shows nowhere but here until it is.
const { chromium } = require('playwright');
const { spawnSync } = require('child_process'), path = require('path'), fs = require('fs');
const { STAGES, signIn } = require('../trial-backend.cjs');
const BASE = process.argv[2], ROOT = path.join(__dirname, '../../..');
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const watch = p => { const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); return errs; };
const lead = p => p.locator('#page .plead').innerText(), body = p => p.locator('#page').innerText();
const rows = p => p.locator('.rg-all tbody tr').count();

const titled = (p, re, what) => p.waitForFunction(([s]) => new RegExp(s).test(document.querySelector('#page h1')?.textContent), [re.source], { timeout: 10000 }).then(() => ok(true, what), async () => ok(false, what, (await body(p)).slice(0, 200)));

async function demo(b, width, height) {
  {
    const c = await b.newContext({ viewport: { width, height } }), p = await c.newPage(), errs = watch(p);
    await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    const fits = async what => ok(await p.evaluate(w => document.documentElement.scrollWidth <= w && document.querySelectorAll('#page h1').length === 1, width), `${width}: ${what} fits and has one heading`);
    await p.goto(`${BASE}app/?demo=1#/readers/register`); await p.waitForSelector('.rg-all');
    ok(await rows(p) === 6 && /One name is sending readings/.test(await lead(p)), `${width}: six machines, and one name waiting`, await lead(p));
    ok(await p.locator('.rg-all .num').filter({ hasText: /^HM-/ }).count() === 6 && /Simulated/.test(await body(p)), `${width}: each has a Halberd ID, and the page says it is simulated`);
    await fits('Register');
    await p.click('[data-ask]'); await p.waitForSelector('#rgAsk');
    ok(await p.evaluate(() => document.activeElement?.name === 'what'), `${width}: the form has the focus`);
    ok(await p.locator('#rgAsk [name="at"]').isHidden() && await p.locator('#rgAsk [name="name"]').isVisible(), `${width}: a new machine asks for a name, not a time`);
    await fits('the form');
    await p.fill('#rgAsk [name="name"]', 'Palletiser 9'); await p.fill('#rgAsk [name="place"]', 'Dispatch'); await p.click('#rgAsk button[type="submit"]');
    await p.waitForFunction(() => /Every reading/.test(document.querySelector('.plead')?.textContent)); ok(await rows(p) === 7, `${width}: it joins the register`);
    await p.reload(); await p.waitForSelector('.rg-all'); ok(await rows(p) === 7, `${width}: and is there after a reload`);
    await p.locator('.rg-all a', { hasText: 'Palletiser 9' }).click(); await p.waitForSelector('#rgMove', { state: 'attached' });
    const id = await p.locator('.rd-facts .num').first().innerText();
    await p.locator('summary', { hasText: 'It has moved' }).click(); await p.fill('#rgMove [name="place"]', 'Hall 2'); await p.click('#rgMove button');
    await p.waitForFunction(() => document.querySelectorAll('.rg-places tbody tr').length === 2);
    ok(/Dispatch/.test(await p.locator('.rg-places').innerText()) && /Hall 2/.test(await lead(p)) && await p.locator('.rd-facts .num').first().innerText() === id, `${width}: a move keeps the ID and shows the old place`);
    await fits('one machine');
    await p.locator('summary', { hasText: 'Retire' }).click(); await p.click('#rgRetire button'); await p.waitForFunction(() => /Retired/.test(document.querySelector('.plead')?.textContent));
    ok(await p.locator('.rg-links tbody tr').count() === 1 && !await p.locator('#rgMove').count(), `${width}: retired, with its history and nothing left to move`);
    await p.goto(`${BASE}app/?demo=1#/overview`); await p.waitForSelector('#page h1');
    await p.goto(`${BASE}app/?demo=1#/robot/20235300101`); await titled(p, /^Cell 1/, `${width}: a robot's page is where it was`);
    await p.goto(`${BASE}app/?demo=1#/readers/register/HM-22222222`); await p.waitForFunction(() => /No such machine/.test(document.querySelector('#page h1')?.textContent));
    await p.goto(`${BASE}app/?demo=1#/readers/register`); await p.click('#rgReset'); await p.waitForFunction(() => document.querySelectorAll('.rg-all tbody tr').length === 6); ok(true, `${width}: the example can be put back`);
    if (width === 1440) for (const f of ['packing', 'welding', 'mixed']) { await p.goto(`${BASE}app/?demo=${f}#/readers/register`); await p.waitForSelector('.rg-all'); ok(await rows(p) >= 5, `${f} has its machines`); }
    ok(!errs.length, `${width}: no errors`, errs.slice(0, 3).join(' | ')); await c.close();
  }
}

async function real(b, base) {
  const { change } = await import('../../../monitor/register-change.mjs');
  // Two robots; the second one's last days came from another controller.
  const site = await STAGES.answered(), serial = '20225300417', other = '20235300102', now = Math.max(...site.hours.map(h => Date.parse(h.periodTo))) / 1000, cut = now - 5 * 86400;
  const swapped = site.hours.map(h => h.robot.serial === serial && Date.parse(h.periodFrom) / 1000 >= cut ? { ...h, robot: { ...h.robot, serial: 'NEW900' } } : h);
  let list = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); await signIn(c, { ...site, hours: swapped, events: site.events.map(e => e.at >= cut ? { ...e, robot: { ...e.robot, serial: 'NEW900' } } : e) });
  const answer = fn => async route => { const q = route.request(), h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer' };
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h });
    try { await route.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(fn(q.postDataJSON()) ?? null) }); } catch (e) { await route.fulfill({ status: 400, contentType: 'application/json', headers: h, body: JSON.stringify({ message: e.message }) }); } };
  const opts = { now: Math.floor(now), by: 'customer' };
  await c.route('**/rpc/monitor_list_machines', answer(() => list)); await c.route('**/rpc/monitor_add_machines', answer(a => { list = change(list, { do: 'add', machines: a.p_machines }, opts); }));
  await c.route('**/rpc/monitor_change_machine', answer(a => { list = change(list, { ...a.p_change, id: a.p_id, rev: a.p_rev }, opts); }));
  const p = await c.newPage(), errs = watch(p); await p.clock.setFixedTime(new Date(now * 1000));
  const robots = async () => { await p.goto(`${base}app/#/readers`); await p.reload(); await p.waitForSelector('#page .rd'); return p.locator('.rd-receipts tbody tr').count(); };
  ok(await robots() === 3, 'with no register, a new controller shows as a third robot, as it does today', await p.locator('.rd-receipts').innerText());
  // The person starts the register from the two they know; the third name is left out of it by hand, as if it came later.
  list = change([], { do: 'add', machines: [serial, other].map((s, i) => ({ name: `Cell ${i + 3}`, kind: 'arm', link: { source: 'controller', name: s } })) }, opts);
  ok(await robots() === 2 && /waiting/.test(await body(p)), 'a name nobody linked shows as no robot, and Readers says its readings wait', await body(p));
  await p.goto(`${base}app/#/tasks`); await p.waitForSelector('#page h1'); await p.waitForFunction(() => /unknown machine/i.test(document.body.textContent), null, { timeout: 15000 }).then(() => ok(true, 'the inbox asks which machine it is'), async () => ok(false, 'the inbox asks which machine it is', (await body(p)).slice(0, 400)));
  await p.goto(`${base}app/#/readers/register`); await p.waitForSelector('[data-ask]'); ok(/NEW900/.test(await p.locator('.rg-wait').innerText()), 'the register lists it');
  await p.click('[data-ask]'); await p.selectOption('#rgAsk [name="what"]', `swap|${list[0].id}`);
  ok(await p.locator('#rgAsk [name="at"]').isVisible() && /keeps its ID and its history/.test(await p.locator('#rgSays').innerText()), 'a new controller asks when, and says the history is kept');
  await p.click('#rgAsk button[type="submit"]'); await p.waitForFunction(() => /Every reading/.test(document.querySelector('.plead')?.textContent));
  ok(list.length === 2 && list[0].links.length === 2, 'one machine, two controllers');
  ok(await robots() === 2 && !/waiting/.test(await p.locator('.rd').innerText()), 'and it is one robot again, with nothing waiting');
  await p.goto(`${base}app/#/robot/${serial}`); await titled(p, /^Cell 3/, 'at the address it always had');
  // Someone else changed it first: refused with their name, and nothing lost.
  await p.goto(`${base}app/#/readers/register/${list[0].id}`); await p.waitForSelector('#rgMove', { state: 'attached' }); list = change(list, { do: 'move', id: list[0].id, rev: list[0].rev, place: 'Bay 1' }, { ...opts, by: 'nora' });
  await p.locator('summary', { hasText: 'Say where it stands' }).click(); await p.fill('#rgMove [name="place"]', 'Bay 9'); await p.click('#rgMove button'); await p.waitForFunction(() => /nora changed this machine/.test(document.querySelector('#msg')?.textContent)); ok(list[0].places.length === 1, 'a change from an old copy is refused with a name');
  const real = errs.filter(e => !/status of 400/.test(e)); ok(!real.length, 'no errors', real.slice(0, 3).join(' | ')); await c.close();
}

(async () => {
  const b = await chromium.launch(), dir = 'dist-check-register';
  const built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: dir, HALBERD_REGISTER: '1' }, encoding: 'utf8' });
  const { serve } = await import('../../serve.mjs'); let server = null;
  try {
    ok(built.status === 0, 'the app builds with the register on', built.stderr);
    server = await serve(0, { dist: path.join(ROOT, dir) });
    const run = f => f().catch(e => ok(false, 'ran to its end', e.message.split('\n').slice(0, 4).join(' ')));
    await Promise.all([run(() => demo(b, 1440, 900)), run(() => demo(b, 390, 844)), run(() => real(b, server.url))]);
  } finally { server?.close(); for (const d of [dir, `${dir}-brand-kit`]) fs.rmSync(path.join(ROOT, d), { recursive: true, force: true }); await b.close(); }
  console.log(bad ? `register: ${bad} failed` : 'register: all fine'); process.exit(bad ? 1 : 0);
})();
