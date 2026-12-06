// Renders an offer/ page to an A4 PDF: offer/seller-one-pager.html by default.
// Run from the repo root: node tools/render-offer.cjs [name], e.g. node tools/render-offer.cjs call-script
const { chromium } = require('playwright');
const path = require('path');
const name = process.argv[2] || 'seller-one-pager';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 })).newPage();
  await p.goto('file://' + path.resolve(`offer/${name}.html`), { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: `offer/${name}.pdf`, format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  const over = await p.evaluate(() => [...document.querySelectorAll('.page')].map((pg, i) => pg.scrollHeight > pg.clientHeight + 1 ? i + 1 : 0).filter(Boolean));
  const n = await p.evaluate(() => document.querySelectorAll('.page').length);
  console.log(over.length ? `WARNING: page ${over.join(', ')} is taller than A4` : `fits on ${n} page${n > 1 ? 's' : ''}`);
  await b.close();
})();
