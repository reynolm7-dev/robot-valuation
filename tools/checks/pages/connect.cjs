// Onboarding (#/connect): someone new goes from Welcome to their first reading, one step a screen, against the pretend backend.
//   node tools/checks/pages/connect.cjs <site url> [picture folder]
const { chromium } = require('playwright'), fs = require('fs'), { signIn, STAGES } = require('../trial-backend.cjs');
const BASE = process.argv[2], SHOTS = process.argv[3], ID = '11111111-2222-4333-8444-555555555555', TOKEN = 'k'.repeat(64), NOW = '2027-01-01T10:00:00Z';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${String(saw).replace(/\s+/g, ' ').slice(0, 400)}`}`); if (!yes) bad++; };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
async function open(b, width, { dark, signed = true, mine = false, demo } = {}) {
  const c = await b.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(), errs = []; p.setDefaultTimeout(9000); p.setDefaultNavigationTimeout(20000);
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/status of [45]|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); p.on('dialog', d => d.accept());
  await c.addInitScript(d => { if (d) localStorage.setItem('assay-theme', 'vault'); }, !!dark);
  const got = { site: mine ? 'Old works' : '', status: [], first: null, down: false }, json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  if (signed) { await signIn(c, await STAGES.empty());
    await c.route('**/rest/v1/monitor_sites**', r => r.request().method() === 'OPTIONS' ? r.fallback() : json(r, got.site ? [{ id: ID, name: got.site, active: true, settings: {} }] : []));
    await c.route('**/rpc/monitor_create_my_site', r => { if (r.request().method() === 'OPTIONS') return r.fallback(); got.site = r.request().postDataJSON().p_name; return json(r, { id: ID, token: TOKEN }); });
    await c.route('**/rest/v1/monitor_uploads**', r => { const u = new URL(r.request().url()); if (r.request().method() === 'OPTIONS' || !/received_at/.test(u.searchParams.get('select')) || u.searchParams.get('limit') > 20) return r.fallback(); if (got.down) return r.abort();
      return json(r, u.searchParams.get('kind') === 'eq.status' ? got.status : got.first ? [got.first] : []); }); }
  await p.clock.install(); await p.goto(`${BASE}app/${demo ? '?demo=1' : ''}#/${demo || !signed ? 'connect' : 'overview'}`);
  const text = () => p.evaluate(() => document.querySelector('#page').innerText.replace(/\s+/g, ' '));
  const until = async (re, what) => { for (let i = 0; i < 60; i++) { if (re.test(await text().catch(() => ''))) return ok(true, `${width}: ${what}`); await new Promise(r => setTimeout(r, 100)); } ok(false, `${width}: ${what}`, await text()); };
  const looks = async what => { const s = await p.evaluate(() => { const on = x => x.checkVisibility(), main = document.querySelector('#page'); return { h: [...main.querySelectorAll('h1')].filter(on).length, w: document.documentElement.scrollWidth, odd: main.innerText.match(/.{0,20}(undefined|NaN|\[object|\bnull\b).{0,20}/)?.[0] || '', solid: [...main.querySelectorAll('button, .btn')].filter(x => on(x) && !x.matches('.secondary, .linkbtn')).length }; });
    ok(s.h === 1 && s.w <= width && !s.odd && s.solid <= 1, `${width}: ${what} has one heading, fits and has one main button`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}${dark ? '-dark' : ''}.png`, fullPage: true }); };
  return { c, p, got, until, looks, text, later: () => p.clock.runFor(16000), end: async what => { ok(!errs.length, `${width}: ${what}: no errors`, errs.join(' | ')); await c.close(); } };
}
async function whole(b, width, dark) {
  const x = await open(b, width, { dark }), { p, got, until, looks, later } = x;
  await until(/Welcome to Halberd/, 'someone new is welcomed'); await looks('welcome'); await p.click('#page .btn:not(.secondary)');
  await until(/What is your factory called/, 'the first question is its name'); await looks('site'); await p.fill('[name=name]', 'Example Works'); await p.click('#cnSite button');
  await until(/Where is the robot/, 'then where the robot is'); ok(got.site === 'Example Works', `${width}: the factory is added under that name`, got.site); await looks('robot');
  await p.fill('[name=host]', '192.168.0'); await p.click('#cnRobot button'); ok(/Where is the robot/.test(await x.text()) && await p.evaluate(() => !document.querySelector('[name=host]').checkValidity()), `${width}: half an address is not taken`);
  await p.fill('[name=host]', '192.168.7.20'); await p.click('#cnRobot button'); await until(/Set up the factory PC/, 'then the PC'); await looks('pc');
  await p.click('#cnNext'); ok(await p.locator('#msg').innerText().then(t => /Download the settings file first/.test(t)) && /\/pc$/.test(p.url()), `${width}: not left without the file`);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#cnFile')]), file = JSON.parse(fs.readFileSync(await d.path(), 'utf8')); ok(d.suggestedFilename() === 'agent.json' && file.host === '192.168.7.20' && file.site === 'Example Works' && file.siteToken === TOKEN, `${width}: the file has the address typed, so nothing is edited by hand`, JSON.stringify(file));
  ok(!await p.evaluate(t => JSON.stringify({ ...localStorage, ...sessionStorage }).includes(t) || location.href.includes(t), TOKEN), `${width}: the key is kept nowhere`);
  await p.click('#cnNext'); await until(/Waiting for the result/, 'then the check is waited for'); await looks('check');
  await p.click('[data-copy=cnRun]'); ok(await p.evaluate(() => navigator.clipboard.readText()) === 'node C:\\halberd\\monitor\\check.mjs --config C:\\halberd\\agent.json', `${width}: the command is copied whole`);
  got.status = [{ name: 'status-1-check.json', received_at: NOW, body: { check: { ok: false, steps: [{ ok: false, text: 'No answer from the robot on port 30004', fix: 'Check the address.' }] } } }]; await later(); await until(/found a problem.*No answer from the robot on port 30004/, 'a problem is said, with what to put right'); await looks('check-problem');
  got.down = true; await later(); await until(/Cannot reach Halberd just now/, 'a lost connection is said'); got.down = false;
  got.status = [{ name: 'status-2-check.json', received_at: NOW, body: { check: { ok: true, steps: [], robot: { model: 'UR10e', serial: '20235300102' } } } }]; await later(); await until(/The PC can read the robot.*UR10e/, 'a pass shows the robot'); ok(await p.locator('#cnNext').innerText() === 'Continue' && !await p.locator('#cnNext.secondary').count(), `${width}: and Continue is the main button`); await looks('check-passed');
  await p.click('#cnNext'); await until(/Waiting for the monitor to start/, 'then the monitor'); await looks('start');
  got.status.unshift({ name: 'status-3-start.json', received_at: NOW, body: { agent: { version: '1' } } }); await later(); await until(/The monitor is running/, 'its start shows');
  got.first = { received_at: NOW, body: { robot: { model: 'UR10e' } } }; await later(); await until(/Your first reading is in.*Example Works is connected/, 'the first reading ends it'); await looks('done');
  await p.goBack(); await until(/Run the setup check/, 'the browser\'s back goes one step back'); await p.goForward(); await until(/Your first reading is in/, 'and forward again');
  await p.click('#page .btn'); await until(/Set up Example Works/, 'and their own factory opens, with what to set up next');
  await x.end('the whole way');
}
async function back(b) { const x = await open(b, 1440, { mine: true }), { p, until } = x; await p.waitForFunction(() => document.querySelector('#page h1')); await p.evaluate(() => { location.hash = '#/connect/pc'; });
  await until(/What is your factory called.*Old works/, 'a step opened cold starts at the beginning, with what is already added'); await x.looks('again'); await p.click('[data-site]'); await until(/Run the setup check.*Waiting for the result/, 'carrying on goes to the check');
  await p.evaluate(() => { location.hash = '#/connect/pc'; }); await until(/key that is shown only once/, 'the file can not be made twice, and it says so'); await x.looks('file gone'); await x.end('coming back'); }
async function outside(b) { const x = await open(b, 390, { demo: true, signed: false }); await x.until(/Five steps.*Sign in or create an account/, 'in the demo it says what it takes'); await x.looks('outside'); await x.end('outside'); }
(async () => { const b = await chromium.launch(); await Promise.all([whole(b, 1440), whole(b, 390, true), back(b), outside(b)].map(p => p.catch(e => ok(false, 'stopped', e.stack)))); await b.close(); console.log(bad ? `connect: ${bad} FAILED` : 'connect: all fine'); if (bad) process.exitCode = 1; })();
