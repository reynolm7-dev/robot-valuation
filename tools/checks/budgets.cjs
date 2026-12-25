// Performance budgets (docs/platform/24 §7), measured on the demo overview, the app's heaviest start.
// Fails (exit 1) when a budget is broken. Usage: node tools/checks/budgets.cjs http://127.0.0.1:PORT/
// The local server does not compress, so sizes are gzipped here the way GitHub Pages serves them.
const { chromium } = require('playwright');
const zlib = require('node:zlib');

const BASE = process.argv[2] || 'http://localhost:8765/';
const URL = `${BASE}app/?demo=mixed#/overview`;
const KB = n => Math.round(n / 1024 * 10) / 10;
const BUDGET = { lcp: 2500, cls: 0.05, inp: 200, select: 100, tick: 8, jsStart: 180, jsModule: 60, css: 35, fonts: 4, fontKB: 120, requests: 30 };
// Ceilings: how far a figure may drift before the check fails. The JS ceilings sit just above what the page-split build
// measured (21 Dec 2026), so a change that pulls a page back into start-up fails here.
// The largest paint is reported, not enforced: on a throttled run it depends on the machine.
const CEILING = { jsStart: 165, jsModule: 58, css: 52, requests: 30, lcp: Infinity };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  // Time every animation-frame and timer callback, so a heavy tick shows up.
  await p.addInitScript(() => {
    window.__tick = 0; window.__lcp = 0; window.__cls = 0; window.__inp = 0;
    const wrap = fn => function (...a) { const t = performance.now(); try { return fn.apply(this, a); } finally { const d = performance.now() - t; if (d > window.__tick) window.__tick = d; } };
    const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = cb => raf(wrap(cb));
    const si = window.setInterval.bind(window); window.setInterval = (cb, ms, ...a) => si(typeof cb === 'function' ? wrap(cb) : cb, ms, ...a);
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.interactionId && e.duration > window.__inp) window.__inp = e.duration; }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  });
  // A mid phone on 4G: Lighthouse's mobile profile (150 ms round trip, 1.6 Mbps down, 4x slower CPU).
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const got = [];
  p.on('response', async r => { try { const body = await r.body(); got.push({ url: r.url(), type: r.request().resourceType(), raw: body.length, gz: zlib.gzipSync(body, { level: 9 }).length }); } catch { /* redirects have no body */ } });
  await p.goto(URL, { waitUntil: 'load' });
  await p.waitForSelector('#ovFloor .fv-item');
  await p.waitForTimeout(2500);
  const start = got.slice(), lcp = await p.evaluate(() => window.__lcp);   // read before the taps below scroll the page

  // Floor selection: a tap on a robot until its card is on screen.
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const select = await p.evaluate(() => new Promise(res => { const el = document.querySelector('#ovFloor .fv-item[data-id="H-014"]') || document.querySelector('#ovFloor .fv-item');
    const t = performance.now(); el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    requestAnimationFrame(() => requestAnimationFrame(() => res(document.getElementById('ovCard') ? performance.now() - t : -1))); }));
  await p.locator('#ovFloor .fv-item[data-id="AMR-008"] .fv-hit').first().tap({ force: true }).catch(() => {});
  await p.waitForTimeout(800);
  const m = await p.evaluate(() => ({ cls: window.__cls, inp: window.__inp, tick: window.__tick }));
  await b.close();

  const js = start.filter(x => x.type === 'script' || /\.m?js(\?|$)/.test(x.url)), css = start.filter(x => x.type === 'stylesheet' || /\.css(\?|$)/.test(x.url)), fonts = start.filter(x => x.type === 'font' || /\.woff2?(\?|$)/.test(x.url));
  const sum = a => a.reduce((s, x) => s + x.gz, 0), big = js.filter(x => x.gz / 1024 > BUDGET.jsModule);
  const rows = [
    ['Largest paint (ms)', Math.round(lcp), BUDGET.lcp, 'lcp'],
    ['Layout shift', Math.round(m.cls * 1000) / 1000, BUDGET.cls],
    ['Slowest interaction (ms)', Math.round(m.inp), BUDGET.inp],
    ['Floor selection (ms)', select < 0 ? 'no card' : Math.round(select), BUDGET.select],
    ['Longest frame or timer callback (ms)', Math.round(m.tick * 10) / 10, BUDGET.tick],
    ['Start-up JS (KB gzipped)', KB(sum(js)), BUDGET.jsStart, 'jsStart'],
    ['Largest file (KB gzipped)', KB(Math.max(0, ...js.map(x => x.gz))), BUDGET.jsModule, 'jsModule'],
    ['CSS (KB gzipped)', KB(sum(css)), BUDGET.css, 'css'],
    ['Font files', fonts.length, BUDGET.fonts],
    ['Fonts (KB)', KB(fonts.reduce((s, x) => s + x.raw, 0)), BUDGET.fontKB],
    ['Requests at start', start.length, BUDGET.requests, 'requests'],
  ];
  let bad = 0, over = 0;
  for (const [name, v, max, key] of rows) {
    const ok = typeof v === 'number' && v <= max, cap = key ? CEILING[key] : max, held = typeof v === 'number' && v <= cap;
    if (!held) bad++; else if (!ok) over++;
    console.log(`${!held ? 'WORSE' : ok ? 'ok   ' : 'over '} ${name}: ${v} (budget ${max}${(!ok || !held) && cap !== Infinity ? `, no worse than ${cap}` : ''})`); }
  if (big.length) console.log('Files over budget:', big.map(x => `${x.url.split('/').pop()} ${KB(x.gz)} KB`).join(', '));
  if (process.env.BUDGET_DETAIL) for (const x of start.sort((a, c) => c.gz - a.gz)) console.log(`  ${KB(x.gz)} KB ${x.type} ${x.url.replace(BASE, '')}`);
  console.log(bad ? `${bad} figure${bad === 1 ? '' : 's'} got worse than allowed` : over ? `No figure got worse; ${over} still over budget` : 'All budgets met');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
