// The first pages of the four workspaces, as someone reads them (UI-02 screens 0 and 2: UX-OV-1 to 4), and with awkward data: a robot
// that sends nothing, no target set, 40 orders with long names, lists that fail to load, the dark look and a phone. Built with
// HALBERD_WORKSPACES=1 beside dist/, as workspaces.cjs does. UX-OV-5 needs five people who have not seen Halberd.
//   node tools/checks/pages/spacepages.cjs <base url of dist/> [folder for pictures]
const { chromium } = require('playwright');
const { spawnSync } = require('node:child_process');
const { rmSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { signIn, STAGES, gappy } = require('../trial-backend.cjs');
const ROOT = path.resolve(__dirname, '../../..'), DIR = 'dist-check-spacepages', SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${saw}`}`); if (!yes) bad++; };
const LONG = 'Bearing housings for the left-hand gearbox, second machining, with the revised bore and the customer\'s own packing';
const fits = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth), lead = p => p.locator('#page .plead').innerText();
// Five pages at a time: more than that and they wait on each other.
const pool = async jobs => { const left = [...jobs]; await Promise.all(Array.from({ length: 5 }, async () => { while (left.length) try { await left.shift()(); } catch (e) { ok(false, 'a page could be read', e.message.split('\n').slice(0, 3).join(' ')); } })); };
const whole = p => p.waitForFunction(() => document.querySelector('#page h1') && !document.querySelector('#page [data-redraw], #page [data-sofar]'), null, { timeout: 30000 });

(async () => {
  const built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: DIR, HALBERD_WORKSPACES: '1' }, encoding: 'utf8' });
  if (built.status !== 0) { ok(false, 'the site builds with the switch on', built.stderr.slice(-600)); process.exit(1); }
  const { serve } = await import('../../serve.mjs'), S = await serve(0, { dist: path.join(ROOT, DIR) }), L = S.url, b = await chromium.launch(), errs = [];
  const open = async (hash, { demo = '1', width = 1440, site = null, dark = false, block = null } = {}) => {
    const c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, locale: 'en-IE', deviceScaleFactor: SHOTS ? 2 : 1 }); if (site) await signIn(c, site);
    if (block) await c.route(block, r => r.abort());
    const p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errs.push(`${hash} ${demo} ${width} ${e.message}`));
    await p.addInitScript(d => { localStorage.setItem('halberd-tour', 'done'); if (d) localStorage.setItem('assay-theme', 'vault'); }, dark);
    await p.goto(`${L}app/${site ? '' : `?demo=${demo}`}${hash}`); await p.waitForSelector(/overview|business/.test(hash) ? '#page .kfigs' : '#page h1:visible'); return p; };
  const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(600); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
  // Words that are hard to read: under 4.5 to 1, or 3 to 1 at 24 px and bigger. Read against the nearest painted background.
  const faint = p => p.evaluate(() => { const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.canvas.width = x.canvas.height = 1;
    const rgb = (c, under = null) => { x.clearRect(0, 0, 1, 1); if (under) { x.fillStyle = under; x.fillRect(0, 0, 1, 1); } x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
    const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const behind = e => { const stack = []; for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (rgb(c)[3] > 0) { stack.push(c); if (rgb(c)[3] === 255) break; } } let at = getComputedStyle(document.documentElement).backgroundColor; if (!rgb(at)[3]) at = 'white'; for (const c of stack.reverse()) at = `rgb(${rgb(c, at).slice(0, 3).join()})`; return at; };
    const out = []; for (const e of document.querySelectorAll('.top *, .rail *, #page *')) { if (e.closest('svg, [hidden], .vh') || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.getClientRects().length || e.disabled) continue;
      const s = getComputedStyle(e), bg = behind(e), a = lum(rgb(s.color, bg)), z = lum(rgb(bg)), k = (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05); if (s.visibility === 'visible' && k < (parseFloat(s.fontSize) >= 24 ? 3 : 4.5)) out.push(`${e.textContent.trim().slice(0, 30)} ${k.toFixed(1)}`); } return out; });
  const crowded = async () => { const s = await STAGES.settled(), day = n => new Date(Date.now() + n * 864e5).toISOString(); s.settings.robots = Object.fromEntries(Object.entries(s.settings.robots).map(([k]) => [k, { name: `Cell 3: ${LONG}` }]));
    s.settings.jobs = Array.from({ length: 40 }, (_, k) => ({ id: `j${k}`, name: `${k + 1} ${LONG}`, customer: `Customer ${k + 1} with a long trading name`, qty: k < 20 ? 900 : 9000, robot: Object.keys(s.settings.robots)[0], start: day(k / 2 - 15).slice(0, 16), due: day(k / 2 - 5).slice(0, 10) })); return s; };
  try {
    await pool([...['1', 'packing', 'welding', 'mixed'].map(demo => async () => {
      const p = await open('#/overview', { demo }); await whole(p); await shot(p, `overview-${demo}`);
      ok(!await p.locator('#page .lensrow, #hzAsk').count(), `${demo}: no second menu over the title, and no second way to ask`);
      const seen = await p.evaluate(() => { const r = s => document.querySelector(s)?.getBoundingClientRect(), low = s => { const x = r(s); return x && x.height && x.top >= 0 ? x.bottom : Infinity; }; return { lead: low('#page .plead'), figs: low('#page .kfigs'), n: document.querySelectorAll('#page .kfigs .kf').length, need: low('#ovMargin h2'), first: low('#ovMargin .nylist li') }; });
      ok(seen.n === 4 && [seen.lead, seen.figs, seen.need, seen.first].every(y => y <= 900), `${demo}: UX-OV-1 the sentence, four figures and Needs you without scrolling`, JSON.stringify(seen));
      const rows = await p.$$eval('#ovMargin li[data-item]', ls => ls.map(l => ({ id: l.dataset.item, words: [...l.querySelectorAll('b')].map(x => x.textContent) }))), link = await p.locator('#page .plead a').first();
      const start = await link.innerText(), total = +(await p.locator('#wsInbox .railn').innerText()), said = await p.locator('#page .kf[data-fig="need"] b').innerText();
      ok(+said === total, `${demo}: how many need someone is the count on Inbox`, `${said} ${total}`); ok(/^#\//.test(await link.getAttribute('href')) && rows[0].words.join(' ').includes(start), `${demo}: the sentence names the most urgent thing, and links to it`, `${start} / ${rows[0]?.words}`);
      // The floor can still be read six ways, beside the floor and not above the title.
      await p.click('#page [data-lens="maintenance"]'); await p.waitForFunction(() => /^Maintenance/.test(document.querySelector('#ovMargin').innerText)); await p.click('#page [data-lens="overview"]'); await p.waitForSelector('#ovMargin li[data-item]');
      ok(await p.locator('#page [data-lens]').count() === 6 && await p.evaluate(() => document.querySelector('[data-lens]').getBoundingClientRect().top > document.querySelector('#page .kfigs').getBoundingClientRect().bottom - 1), `${demo}: the floor still shows six things`);
      await p.locator('#ovMargin .nymore a').click(); await p.waitForSelector('.wk-grp'); await whole(p);
      const inbox = await p.$$eval('.wk-grp:nth-of-type(-n+9) .wk-row', ls => ls.filter(l => /^wk(Action|Review|Approve)$/.test(l.closest('.wk-grp').getAttribute('aria-labelledby'))).slice(0, 5).map(l => l.innerText));
      ok(rows.length === Math.min(5, total) && rows.every((r, k) => r.words.every(w => inbox[k].includes(w))), `${demo}: UX-OV-2 Needs you is the first five of the inbox, in its order and words`, JSON.stringify({ rows, inbox: inbox.map(t => t.slice(0, 60)) }));
      await p.context().close(); }),
      async () => { const p = await open('#/overview', { site: await gappy() }); await whole(p); const t = await lead(p); ok(/not sending data/.test(t) && !/nothing (else )?needs/i.test(t), 'UX-OV-3 with a robot that sends nothing, the sentence says so and not that all is well', t); await shot(p, 'overview-silent'); await p.context().close(); },
      async () => { const p = await open('#/overview', { site: await STAGES.trial() }); await whole(p); const t = await p.locator('#page .kf').first().evaluate(e => `${e.innerText} ${e.dataset.tip || ''}`); ok(!/plan|target/i.test(t) && /normal/.test(t), 'UX-OV-4 with no plan set, the first figure is against a normal week and says so', t); await shot(p, 'overview-trial'); await p.context().close(); },
      async () => { const p = await open('#/overview', { site: await STAGES.dayone() }); await whole(p); const t = await lead(p); ok(/still learning/.test(t) && !/nothing needs/i.test(t), 'on the first day it says it is still learning', t); await p.context().close(); },
      // Many orders with long names, on the two pages that name one.
      ...[1440, 375].map(width => async () => { const p = await open('#/business', { site: await crowded(), width }); await whole(p); const a = p.locator('#page .plead a').first(); ok(await a.count() === 1 && /^#\/job\//.test(await a.getAttribute('href')), `${width}: Command names a late order, and links to it`, await lead(p));
        const sizes = await p.$$eval('.biz-figs .kf b', bs => bs.map(x => parseFloat(getComputedStyle(x).fontSize))); ok(Math.min(sizes[0], sizes[1]) > Math.max(sizes[2], sizes[3]), `${width}: orders at risk and approvals stand out over the money`, sizes.join());
        ok(await fits(p) <= 0 && await p.locator('.biz-two tbody tr').count() === 8 && await p.locator('.biz-two .tablewrap').evaluate(e => e.scrollWidth <= e.clientWidth + 1), `${width}: Command fits with 40 orders and long names`, `${await fits(p)} ${await p.locator('.biz-two tbody tr').count()}`); await shot(p, `command-crowded-${width}`);
        await p.evaluate(() => { location.hash = '#/overview'; }); await p.waitForSelector('#ovFloor'); await whole(p); ok(await fits(p) <= 0, `${width}: and so does Site`, await fits(p)); await shot(p, `overview-crowded-${width}`); await p.context().close(); }),
      // One list that fails, then all of them.
      async () => { const p = await open('#/overview', { block: '**/chunks/needs-stock-*.js' }); await whole(p); ok(/Materials could not be checked/.test(await p.locator('#page').innerText()) && await p.locator('#ovMargin li[data-item]').count() === 5, 'a list that fails is named on Site, and the rest still shows'); await shot(p, 'overview-failed');
        await p.evaluate(() => { location.hash = '#/business'; }); await p.waitForSelector('.biz-figs'); await whole(p); ok(/Materials could not be checked/.test(await p.locator('#page').innerText()), 'and on Command'); ok(await p.locator('.ws-missed').evaluate(e => e.getBoundingClientRect().height) <= 48, 'in one small line', ''); await shot(p, 'command-failed'); await p.context().close(); },
      async () => { const p = await open('#/business', { block: '**/chunks/areas-*.js' }); await whole(p).catch(() => {}); const t = await p.locator('#page').innerText(); ok(!/Looking/.test(t) && /could not be checked/.test(t) && !/nothing waits|^0$/im.test(t), 'Command says so when no list can be read, and does not look for ever', t.slice(0, 300)); await p.context().close(); },
      // The dark look on each workspace's first page, and a phone's.
      ...['business', 'orders', 'overview', 'connections'].flatMap(h => [true, false].map(dark => async () => { const p = await open(`#/${h}`, { dark }); await whole(p); await p.waitForTimeout(400); const f = await faint(p); ok(!f.length, `${h}: every word can be read in the ${dark ? 'dark' : 'light'} look`, f.slice(0, 6).join(' | ')); if (dark) await shot(p, `${h}-dark`); await p.context().close(); })),
      ...['business', 'orders', 'overview', 'connections'].map(h => async () => { const p = await open(`#/${h}`, { width: 375 }); await whole(p); ok(!await p.locator('#page .crumbs').isVisible(), `${h}: on a phone no line repeats the workspace and the title`); await shot(p, `${h}-375`);
        if (h === 'overview') { const y = await p.evaluate(() => ['.plead', '#ovMargin', '.kfigs', '#ovFloor'].map(s => document.querySelector(`#page ${s}`).getBoundingClientRect().top)); ok(y.every((v, k) => !k || v > y[k - 1]), 'overview: on a phone the sentence, Needs you, the figures, then the floor', y.join());
          await p.evaluate(() => { location.hash = '#/robot/20225300417/machine'; }); await p.waitForFunction(() => /Cell 3/.test(document.querySelector('#page h1')?.textContent || '')); ok(await p.locator('#page .crumbs').isVisible(), 'a page further in keeps the way back'); }
        await p.context().close(); }),
    ]);
    ok(!errs.length, 'no page error', errs.slice(0, 3).join(' | '));
  } finally { await b.close(); S.close(); rmSync(path.join(ROOT, DIR), { recursive: true, force: true }); rmSync(path.join(ROOT, `${DIR}-brand-kit`), { recursive: true, force: true }); }
  console.log(bad ? `spacepages: ${bad} FAILED` : 'spacepages: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
