// Renders tools/diagrams/diagrams.html to site/img/diagrams/<name>-<theme>.png at 2x (3200 x 1800) for decks and
// LinkedIn, and <name>-<theme>-1600.jpg for the website. Run: node tools/diagrams/render.cjs
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  for (const d of ['connect', 'loop']) for (const theme of ['dark', 'light']) {
    const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
    await p.goto(`file://${path.join(__dirname, 'diagrams.html')}?d=${d}&theme=${theme}`, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    const out = path.join(__dirname, '..', '..', 'site', 'img', 'diagrams', `${d}-${theme}`);
    await p.screenshot({ path: `${out}.png` });
    await p.close();
    // The 1600 wide JPG the website uses.
    const s = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    await s.goto(`file://${path.join(__dirname, 'diagrams.html')}?d=${d}&theme=${theme}`, { waitUntil: 'networkidle' });
    await s.evaluate(() => document.fonts.ready);
    await s.screenshot({ path: `${out}-1600.jpg`, type: 'jpeg', quality: 88 });
    console.log(d, theme); await s.close();
  }
  await b.close();
})();
