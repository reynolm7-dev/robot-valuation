// Makes the 1200 x 630 link-preview cards from tools/share-card.html and the paintings in site/img/still.
// The build (tools/build-site.mjs) uses site/img/share/<page>.jpg when it exists, and img/share.jpg otherwise.
// Run from the repo root: node tools/make-share-cards.cjs
const { chromium } = require('playwright');
const fs = require('fs');
// file, headline, line, painting, which part of it shows
const CARDS = [
  ['share', 'The renaissance of manufacturing.', 'Your robots, briefed before the shift starts.', 'hero-saint-george', '100% 50%'],
  ['share/monitoring-sample-report', 'A sample robot health report', 'Joint currents, cycle time, stops and uptime.', 'signin-saint-george', '50% 88%'],
];
const tpl = fs.readFileSync('tools/share-card.html', 'utf8');
// The same lapis mark as the site header
const mark = fs.readFileSync('site/assets/core.js', 'utf8').match(/A\.LOGO = .*?(<svg.*?<\/svg>)/)[1];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
(async () => {
  fs.mkdirSync('site/img/share', { recursive: true });
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  for (const [file, title, line, art, at] of CARDS) {
    const src = `data:image/webp;base64,${fs.readFileSync(`site/img/still/${art}.webp`).toString('base64')}`;
    const v = { title: esc(title), line: esc(line), art: src, mark };
    await p.setContent(tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k]).replace('<body>', `<body style="--at:${at}">`), { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    if (!await p.evaluate(() => document.fonts.check('600 70px "Cormorant Garamond"') && document.querySelector('.art').naturalWidth > 0)) throw new Error(`Font or painting did not load for ${file}`);
    await p.screenshot({ path: `site/img/${file}.jpg`, type: 'jpeg', quality: 86 });
  }
  await b.close(); console.log(CARDS.length, 'cards written');
})().catch(e => { console.error(e.message); process.exit(1); });
