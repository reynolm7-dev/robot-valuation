// What the privacy notice says about the site itself: no other company's server is asked for anything, and no cookies. Every public page, the app,
// its printouts, the 3D floor, and a kept report opened from a private link, which still names Google's lettering.
//   node tools/checks/pages/outside.cjs <site url> [picture folder]
const { chromium } = require('playwright');
const BASE = process.argv[2], SHOTS = process.argv[3], OURS = new URL(BASE).host, DB = 'uwouctuodptedoccymea.supabase.co';
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${String(saw).slice(0, 300)}`}`); if (!yes) bad++; };
const KEPT = '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@700&display=swap"><style>h1{font-family:"Cormorant Garamond",Georgia,serif}body{font-family:"Source Sans 3",Arial}</style></head><body><h1>Weekly report</h1><p>Nothing needs attention.</p></body></html>';
const ours = async (f, ...names) => f.evaluate(async names => { await document.fonts.ready; return names.every(n => [...document.fonts].some(x => x.family.replace(/"/g, '') === n && x.status === 'loaded')); }, names);
// The report inside a page, once it is drawn. A page that draws itself again puts a new frame in its place, so it is looked up until it holds.
const inner = async (p, sel) => { for (let i = 0; ; i++) { try { await p.frameLocator(sel).locator('h1').first().waitFor(); const f = await (await p.$(sel)).contentFrame(); await f.waitForSelector('h1', { timeout: 3000 }); return f; } catch (e) { if (i === 4) throw e; await p.waitForTimeout(300); } } };
const LOOKS = [
  ['', 'home'], ['how-it-works/', 'how it works'], ['robots/', 'robots'], ['connections/', 'connections'], ['trial/', 'trial'], ['about/', 'about'], ['terms.html', 'terms'], ['monitoring/sample-report.html', 'sample report'], ['app/', 'sign in'], ['app/?demo=1#/overview', 'overview'], ['app/factory.html', '3D floor'],
  ['privacy.html', 'privacy notice', async p => { const t = (await p.locator('main, body').first().innerText()).replace(/\s+/g, ' ');
    ok(!/no accounts|no forms/i.test(t) && /Create an account/.test(t) && /no cookies/.test(t), 'the notice speaks of accounts, and of no cookies'); const lost = await p.evaluate(() => [...document.querySelectorAll('.doc a[href^="#"], .toc a')].filter(a => !document.getElementById(a.hash.slice(1))).map(a => a.hash)); ok(!lost.length, 'every link on the page leads somewhere', lost); }],
  ['app/?demo=1#/month', 'monthly summary', async p => { await p.waitForSelector('#monthFrame'); const f = await inner(p, '#monthFrame'); ok(await ours(f, 'Cormorant Garamond', 'Source Sans 3'), 'the monthly summary has the site\'s own lettering'); }],
  ['app/?demo=1#/handover', 'shift handover', async p => { await p.waitForSelector('#handFrame'); const f = await inner(p, '#handFrame'); ok(await ours(f, 'Cormorant Garamond', 'Source Sans 3'), 'the shift handover has the site\'s own lettering'); }],
  ['app/?demo=1#/reports', 'weekly report', async p => { await p.click('#page a[href^="#/report/"], #page a[href^="#/reports/"]'); const f = await inner(p, '#reportFrame'); ok(await ours(f, 'Cormorant Garamond', 'Source Sans 3'), 'a weekly report has the site\'s own lettering'); }],
  ['app/shared.html#t=check', 'report from a private link', async p => { const f = await inner(p, '#frame:not([hidden])'); ok(await ours(f, 'Cormorant Garamond', 'Source Sans 3'), 'a kept report from a link has the site\'s own lettering'); }],
];
(async () => {
  // The 3D floor takes the whole processor where there is no graphics card, so it goes last and alone: beside it a click took over 20 s.
  const b = await chromium.launch(), alone = LOOKS.filter(x => x[1] === '3D floor'), rest = LOOKS.filter(x => !alone.includes(x));
  const walk = (todo, n) => Promise.all(Array.from({ length: n }, async () => { while (todo.length) { const [url, what, then] = todo.shift(), c = await b.newContext({ viewport: { width: 1200, height: 900 } }), p = await c.newPage(), out = new Set(); p.setDefaultTimeout(20000);
    await c.addInitScript(() => localStorage.setItem('halberd-tour', 'done')); await c.route(`https://${DB}/**/monitor_shared_report`, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify([{ title: 'Cell 3', week_ending: '2026-12-27', html: KEPT, expires_at: '2027-02-01T00:00:00Z' }]) }));
    p.on('request', r => { const h = /^(https?|wss?):/.test(r.url()) && new URL(r.url()).host; if (h && h !== OURS && h !== DB) out.add(h); });
    try { await p.goto(BASE + url); await p.waitForTimeout(2500); if (then) await then(p); await p.waitForTimeout(800); ok(!out.size, `${what}: asks no other company for anything`, [...out]); const k = await c.cookies(); ok(!k.length, `${what}: no cookies`, k.map(x => x.name)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}.png`, fullPage: what === 'privacy notice' }); }
    catch (e) { ok(false, `${what} went to the end`, e.message); } await c.close(); } }));
  await walk(rest, 3); await walk(alone, 1);
  await b.close(); console.log(bad ? `outside: ${bad} FAILED` : 'outside: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ', e.message); process.exit(1); });
