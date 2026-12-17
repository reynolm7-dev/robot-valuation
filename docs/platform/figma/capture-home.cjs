// Capture the public home page flow for the Figma board.
// Usage: node capture-home.cjs <out-dir>
// Needs the built site at localhost:8765 (dist/) and the repo root at localhost:8766 (for the mock-up).
const { chromium } = require('playwright');
const fs = require('fs');
const S = process.argv[2] || '.';
fs.mkdirSync(S, { recursive: true });
const inl = fs.readFileSync(__dirname + '/inline.js', 'utf8');
const SITE = 'http://localhost:8765/';
const MOCK = 'http://localhost:8766/docs/platform/18-mock-site.html';
(async () => {
  const b = await chromium.launch();
  const out = [];
  const settle = async (p) => {
    // Scroll through so lazy images load, then back to the top.
    await p.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
      document.querySelectorAll('img[loading=lazy]').forEach(i => { i.loading = 'eager'; });
      const wait = [...document.images].filter(i => !i.complete && i.offsetParent).map(i => new Promise(r => { i.onload = i.onerror = r; }));
      await Promise.race([Promise.all(wait), new Promise(r => setTimeout(r, 5000))]);
    });
    await p.waitForTimeout(600);
  };
  const grab = async (p, id, w) => {
    await settle(p);
    const html = await p.evaluate(inl + '\n;window.__inline("body")');
    const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
    out.push({ id, w, h, html });
    await p.screenshot({ path: `${S}/home-${id}.png`, fullPage: true });
    console.log(id, w, h, (html.length / 1024).toFixed(0) + 'k');
  };
  const page = async (w, h) => { const c = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }); const p = await c.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); return p; };

  const d = await page(1440, 900);
  await d.goto(SITE, { waitUntil: 'load' }); await grab(d, '1-home', 1440);
  await d.goto(SITE + 'monitoring/sample-report.html', { waitUntil: 'load' }); await grab(d, '2-sample-report', 1440);
  await d.goto(SITE + 'app/?demo=1#/overview', { waitUntil: 'load' }); await d.waitForTimeout(1200); await grab(d, '3-demo', 1440);
  await d.goto(SITE + 'app/?demo=1#/agent', { waitUntil: 'load' }); await d.waitForTimeout(1200); await grab(d, '4-demo-agent', 1440);
  const m = await page(390, 844);
  await m.goto(SITE, { waitUntil: 'load' }); await grab(m, '5-phone-home', 390);
  await m.goto(SITE + 'app/?demo=1#/overview', { waitUntil: 'load' }); await m.waitForTimeout(1200); await grab(m, '6-phone-demo', 390);
  await d.goto(MOCK, { waitUntil: 'load' }); await grab(d, '7-proposal', 1440);
  await m.goto(MOCK, { waitUntil: 'load' }); await grab(m, '8-proposal-phone', 390);

  fs.writeFileSync(S + '/homecap.json', JSON.stringify(out.map(({ id, w, h }) => ({ id, w, h }))));
  const frames = out.map(s => `<div class="flow-frame" id="f${s.id}" style="position:relative;width:${s.w}px;height:${s.h}px;overflow:hidden;margin:0 0 80px 0;background:#1b1d20">${s.html}</div>`).join('');
  fs.writeFileSync(S + '/homeboard.html', '<!doctype html><html><head><meta charset=utf-8><title>Halberd home flow</title><link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700&family=Grenze:wght@600;700&display=swap" rel="stylesheet"><style>body{margin:0;background:#111}</style></head><body>' + frames + '</body></html>');
  await b.close();
})();
