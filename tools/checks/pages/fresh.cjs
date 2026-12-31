// One rule for how old a reading is (UI-01 sections 6 and 7), as each page says it with the four workspaces on: a test customer's site
// whose newest reading is 20 minutes, 3 and 30 hours old, one with a silent robot beside a live one, one with no reading at all, one
// closed for the night, and the demos. No page may call an old reading live, and a robot nobody has heard from is not known.
//   node tools/checks/pages/fresh.cjs <base url of dist/> [folder for pictures]
const { chromium } = require('playwright');
const { spawnSync } = require('node:child_process');
const { rmSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { signIn, STAGES, gappy } = require('../trial-backend.cjs');
const ROOT = path.resolve(__dirname, '../../..'), DIR = 'dist-check-fresh', SHOTS = process.argv[3], HOUR = 36e5, CELL3 = '20225300417', CELL2 = '20235300102';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
// A site whose newest reading is `old` hours old. The demo's readings are moved in time whole, so nothing is made up. Every hour is planned
// unless a shift is given, so the answer does not depend on when this check runs.
const DAY_AND_NIGHT = [{ name: 'Day', from: '00:00', to: '12:00' }, { name: 'Night', from: '12:00', to: '00:00' }];
const aged = async (make, old, shifts = DAY_AND_NIGHT) => {
  const s = structuredClone(await make()), at = h => Date.parse(h.periodTo), by = Date.now() - old * HOUR - Math.max(...s.hours.map(at)), iso = v => new Date(Date.parse(v) + by).toISOString();
  // The times inside each file move with it.
  const in_ = m => ({ ...m, from: m.from + by / 1000, to: m.to + by / 1000, cycles: (m.cycles || []).map(c => [c[0] + by / 1000, ...c.slice(1)]), ...Object.fromEntries(['stops', 'programStops'].map(k => [k, (m[k] || []).map(x => ({ ...x, at: x.at + by / 1000 }))])) });
  s.hours = s.hours.map(h => ({ ...h, summary: h.summary && in_(h.summary), periodFrom: iso(h.periodFrom), periodTo: iso(h.periodTo), ...(h.baseline?.from && { baseline: { from: iso(h.baseline.from), to: iso(h.baseline.to) } }) }));
  s.events = s.events.map(e => ({ ...e, at: e.at + by / 1000 })); s.settings = { ...s.settings, shifts }; return s; };
const named = async () => { const s = await STAGES.trial(); return { ...s, settings: { robots: { [CELL3]: { name: 'Cell 3' } } } }; };
const PAGES = { Overview: '#/overview', Map: '#/map', Fleet: '#/fleet', record: `#/robot/${CELL3}`, Connections: '#/connections', Readers: '#/readers' };
const pool = async jobs => { const left = [...jobs]; await Promise.all(Array.from({ length: 4 }, async () => { while (left.length) try { await left.shift()(); } catch (e) { ok(false, 'a page could be read', e.message.split('\n').slice(0, 3).join(' ')); } })); };
const whole = p => p.waitForFunction(() => document.querySelector('#page h1') && !document.querySelector('#page [data-redraw], #page [data-sofar], #page .loading'), null, { timeout: 30000 });

(async () => {
  const built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: DIR, HALBERD_WORKSPACES: '1' }, encoding: 'utf8' });
  if (built.status !== 0) { ok(false, 'the site builds with the switch on', built.stderr.slice(-600)); process.exit(1); }
  const { serve } = await import('../../serve.mjs'), S = await serve(0, { dist: path.join(ROOT, DIR) }), b = await chromium.launch(), errs = [];
  const open = async (hash, { demo = '1', width = 1440, site = null, dark = false } = {}) => {
    const c = await b.newContext({ viewport: { width, height: 900 }, locale: 'en-IE', deviceScaleFactor: SHOTS ? 2 : 1 }); if (site) await signIn(c, site);
    const p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errs.push(`${hash} ${demo} ${width} ${e.message}`));
    await p.addInitScript(d => { localStorage.setItem('halberd-tour', 'done'); if (d) localStorage.setItem('assay-theme', 'vault'); }, dark);
    await p.goto(`${S.url}app/${site ? '' : `?demo=${demo}`}${hash}`); await p.waitForSelector('#page h1:visible'); await p.waitForSelector('#page .fr', { timeout: hash === '#/overview' || !site?.hours.length ? 1500 : 8000 }).catch(() => {}); await whole(p); return p; };
  const text = p => p.locator('#page').innerText(), marks = p => p.$$eval('#page .fr', l => l.map(e => `${e.dataset.fresh}|${e.textContent}`));
  const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
  const fits = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  try {
    // By age: what every page must say, and must not.
    const live = await aged(named, 1 / 3), late = await aged(named, 3.2), gone = await aged(named, 30.2);
    const each = (site, tag, state, says) => Object.entries(PAGES).map(([name, hash]) => async () => { const p = await open(hash, { site }), m = await marks(p), t = await text(p);
      ok(m.length > 0 && m.every(x => x.startsWith(`${state}|`) && says.test(x)), `${tag}: ${name} says it with the time`, JSON.stringify(m).slice(0, 300));
      if (state !== 'live') ok(!/\blive\b|\bWorking\b|(robot|machine) is at its normal|All at their normal|Nothing needs a/i.test(t.replace(/No (connections are )?live( connections)?|\nLive\s*0\n|Working now(?=[\s\S]{0,30}of 1 robot)/gi, '\n')), `${tag}: ${name} does not call it live, working or normal`, (t.match(/.{0,50}(\blive\b|\bWorking\b|at its normal).{0,40}/i) || [''])[0].replace(/\n/g, ' '));
      await shot(p, `${tag}-${name}`); await p.context().close(); });
    // One silent robot beside a live one, by name, and only it is not known.
    const two = await aged(gappy, 1 / 3), none = { ...await STAGES.empty(), settings: { robots: { [CELL3]: { name: 'Cell 3' } } } };
    // Closed now: a two-hour shift that ended an hour ago and opens tomorrow.
    const tz = 'Europe/Dublin', hourNow = +new Date().toLocaleString('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }), hh = n => `${String((n + 48) % 24).padStart(2, '0')}:00`;
    const shut = await aged(named, new Date().getMinutes() / 60 + 3, [{ name: 'Day', from: hh(hourNow - 9), to: hh(hourNow - 3) }]);
    await pool([
      ...each(live, '20 min', 'live', /Live, \d+ min ago/), ...each(late, '3 h', 'delayed', /Delayed, last reading .*\d\d:\d\d/), ...each(gone, '30 h', 'disconnected', /Disconnected since .*\d\d:\d\d/),
      async () => { const p = await open('#/overview', { site: gone }), t = await text(p); ok(/Not known\s*parts against a normal week/.test(t), 'no figure is set against a normal week once readings stop', t.slice(0, 500)); await p.context().close(); },
      async () => { const p = await open('#/overview', { site: two }), t = await text(p), top = (await marks(p))[0]; ok(/^live\|Live, .*but Cell 2 is disconnected since/.test(top), 'the site is live, and the silent robot is named', top); ok(/1 not known/.test(t), 'the robots working say how many are not known', t.slice(0, 400)); ok(/disconnected since/i.test(await p.locator('#ovFloor').evaluate(e => e.textContent)), 'the floor says it beside the robot'); await shot(p, 'two-Overview'); await p.context().close(); },
      async () => { const p = await open('#/fleet', { site: two }), r = await p.$$eval('#fleetRows tr', l => l.map(e => e.innerText.replace(/\s+/g, ' '))); ok(r.length === 2 && r.some(x => /Cell 2.*Disconnected.*since/.test(x) && !/Working|\bOK\b/.test(x)) && r.some(x => /Cell 3.*Live,/.test(x)), 'Fleet tells the two apart', r.join(' / ')); await shot(p, 'two-Fleet'); await p.context().close(); },
      async () => { const p = await open('#/tasks', { site: two }), i = p.locator('.ib-t', { hasText: /Cell 2|Readings missing/ }).first(); ok(await i.count() === 1, 'the silent robot is in the Inbox'); await i.click(); await p.waitForSelector('#ibPanel'); const t = await p.locator('#ibPanel').innerText(); ok(/Disconnected since/.test(t), 'and the open item says how old its reading is', t.slice(0, 300)); await shot(p, 'two-Inbox'); await p.context().close(); },
      ...Object.entries(PAGES).filter(([n]) => n !== 'record').map(([name, hash]) => async () => { const p = await open(hash, { site: none }), t = await text(p); ok(!/\b(Working|Idle|Offline)\b|Live, |at its normal/.test(t), `no reading: ${name} does not say what the robot does`, t.slice(0, 300)); await shot(p, `none-${name}`); await p.context().close(); }),
      ...['Overview', 'Fleet', 'record', 'Connections'].map(name => async () => { const p = await open(PAGES[name], { site: shut }), m = await marks(p); ok(m.length && m.every(x => /^closed\|Site closed, last reading/.test(x)), `closed: ${name} says so`, JSON.stringify(m)); ok(await p.locator('#page .status.act, #page .cxtable .status.watch').count() === 0 || name !== 'Connections', `closed: ${name} shows no fault for it`); await shot(p, `closed-${name}`); await p.context().close(); }),
      // The demos never say live, and every page has the time.
      ...['1', 'packing', 'welding', 'mixed'].flatMap(demo => ['#/overview', '#/fleet', '#/map'].map(hash => async () => { const p = await open(hash, { demo }), m = await marks(p); ok(m.length && m.every(x => /^simulated\|Simulated, up to .*\d\d:\d\d/.test(x)), `${demo} ${hash}: says it is simulated, up to when`, JSON.stringify(m).slice(0, 200)); await p.context().close(); })),
      // Every width, light and dark.
      ...[375, 768].flatMap(width => ['Overview', 'Fleet', 'record', 'Connections', 'Readers'].map(name => async () => { const p = await open(PAGES[name], { site: gone, width, dark: width === 768 }); ok(await fits(p) <= 0, `${width}: ${name} fits`, await fits(p)); await shot(p, `${width}-${name}`); await p.context().close(); })),
      // The evidence words: observed and calculated are said by George, not on pages; the other three always are.
      async () => { const p = await open('#/financials'), t = await text(p), l = await p.$$eval('#page .basis', x => [...new Set(x.map(e => e.textContent))]); ok(l.length > 0 && l.every(w => /^(Estimated|Predicted|Recommended)/.test(w)), 'a page labels only what is estimated, predicted or recommended', l.join(', ')); ok(!/\bMeasured|\bProjected/.test(t), 'the old words are gone from it', (t.match(/.{0,40}(Measured|Projected).{0,40}/) || [''])[0]); await shot(p, 'words-Financials'); await p.context().close(); },
      async () => { const p = await open('#/agent', { site: gone }), box = p.locator('#page textarea:visible, #page input[type=text]:visible, #page input[type=search]:visible').first(); await box.fill('Which robots are working?'); await box.press('Enter'); await p.waitForSelector('#page .ga-fresh'); const t = await p.locator('#page .gans').last().innerText(); ok(/has sent nothing since .*not known/.test(t) && /Readings: Disconnected since/.test(t) && /Observed/.test(t) && !/is offline|is idle|is working/.test(t), 'George says how old the reading is, and does not guess', t); await shot(p, 'george'); await p.context().close(); },
    ]);
    ok(!errs.length, 'no page error', errs.slice(0, 3).join(' | '));
  } finally { await b.close(); S.close(); rmSync(path.join(ROOT, DIR), { recursive: true, force: true }); rmSync(path.join(ROOT, `${DIR}-brand-kit`), { recursive: true, force: true }); }
  console.log(bad ? `fresh: ${bad} FAILED` : 'fresh: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
