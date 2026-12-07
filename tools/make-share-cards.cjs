// Makes a 1200 x 630 link-preview card for each main page, from tools/share-card.html.
// The build (tools/build-site.mjs) uses site/img/share/<page>.png when it exists, and img/share.png otherwise.
// Run from the repo root: node tools/make-share-cards.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const CARDS = {
  'monitoring-sample-report': ['A sample robot health report', ['Joint currents', 'Cycle time', 'Stops and uptime'], 'cobot'],
};
// The marketplace pages' cards are made by marketplace/tools/make-share-cards.cjs.
const tpl = fs.readFileSync('tools/share-card.html', 'utf8');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
(async () => {
  fs.mkdirSync('site/img/share', { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  // The general card (home page and any page without its own): the template as it is
  await p.setContent(tpl, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: 'site/img/share.png' });
  for (const [slug, [title, spec, kind]] of Object.entries(CARDS)) {
    // A line drawing of a robot on the right (site/img/types/), with the headline kept clear of it
    const art = `<div style="position:absolute;right:56px;top:118px;width:440px">${fs.readFileSync(`site/img/types/${kind}.svg`, 'utf8').replace(/width="240" height="180"/, 'width="440" height="330"')}</div><style>h1{width:600px!important}</style>`;
    const html = tpl.replace(/<h1>[^<]*<\/h1>/, `<h1>${esc(title)}</h1>`)
      .replace(/<div class="spec">[\s\S]*?<\/div>/, `<div class="spec">${spec.map(s => `<span><b>${esc(s)}</b></span>`).join('')}</div>`).replace('</body>', art + '</body>');
    await p.setContent(html, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
    const over = await p.evaluate(() => { const h = document.querySelector('h1').getBoundingClientRect(), s = document.querySelector('.spec').getBoundingClientRect(); return h.bottom > s.top - 16; });
    if (over) console.warn('WARNING: headline runs into the spec row on', slug);
    await p.screenshot({ path: `site/img/share/${slug}.png` });
  }
  await b.close(); console.log(Object.keys(CARDS).length, 'cards written');
})();
