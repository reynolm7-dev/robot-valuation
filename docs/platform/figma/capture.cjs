const { chromium } = require('playwright');
const fs = require('fs');
// Usage: node capture.cjs <out-dir>  (needs the built site served at localhost:8765)
const S = process.argv[2] || '.';
fs.mkdirSync(S, { recursive: true });
const inl = fs.readFileSync(__dirname + '/inline.js', 'utf8');
const U = 'http://localhost:8765/app/?demo=1';
(async () => {
  const b = await chromium.launch();
  const out = [];
  const grab = async (p, id, w) => {
    const html = await p.evaluate(inl + '\n;window.__inline("body")');
    const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
    out.push({ id, w, h, html });
    await p.screenshot({ path: `${S}/fig-${id}.png`, fullPage: true });
    console.log(id, w, h, (html.length / 1024).toFixed(0) + 'k');
  };
  const ctx = async (w, h) => { const c = await b.newContext({ viewport: { width: w, height: h } }); const p = await c.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); return p; };

  let p = await ctx(1440, 900);
  await p.goto(U + '#/agent', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
  await grab(p, '1-desk', 1440);
  await p.click('[data-ask="maintenance"]'); await p.waitForTimeout(1200);
  await p.evaluate(() => window.scrollTo(0, 0));
  await grab(p, '2-asked', 1440);
  await p.click('[data-job-ok="0"]'); await p.waitForTimeout(500);
  await p.evaluate(() => window.scrollTo(0, 0));
  await grab(p, '3-approved', 1440);
  await p.goto(U + '#/tasks'); await p.waitForTimeout(1200);
  await grab(p, '4-tasks', 1440);
  await p.goto(U + '#/agent'); await p.waitForTimeout(1200);
  await p.click('[data-ask="downtime"]'); await p.waitForTimeout(1200);
  const keep = await p.$('[data-keep]');
  if (keep) { await keep.click(); await p.waitForTimeout(1200); }
  await p.evaluate(() => window.scrollTo(0, 0));
  await grab(p, '5-investigation', 1440);
  const p2 = await ctx(1440, 900);
  await p2.goto(U + '&agent=off#/agent', { waitUntil: 'networkidle' }); await p2.waitForTimeout(1200);
  await grab(p2, '6-agent-off', 1440);
  const p3 = await ctx(390, 844);
  await p3.goto(U + '#/agent', { waitUntil: 'networkidle' }); await p3.waitForTimeout(1200);
  await grab(p3, '7-phone-agent', 390);
  await p3.goto(U + '#/tasks'); await p3.waitForTimeout(1200);
  await grab(p3, '8-phone-tasks', 390);
  fs.writeFileSync(S + '/figcap.json', JSON.stringify(out));
  const frames = out.map(s => '<div class="flow-frame" id="f' + s.id + '" style="position:relative;width:' + s.w + 'px;height:' + s.h + 'px;overflow:hidden;margin:0 0 80px 0;background:#1b1d20">' + s.html + '</div>').join('');
  fs.writeFileSync(S + '/figboard.html', '<!doctype html><html><head><meta charset=utf-8><title>Halberd Agent flow</title><link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700&family=Grenze:wght@600;700&display=swap" rel="stylesheet"><style>body{margin:0;background:#111}</style></head><body>' + frames + '</body></html>');
  await b.close();
})();
