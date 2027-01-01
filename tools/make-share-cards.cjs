// Makes the 1200 x 630 link-preview cards from the pictures in site/img/still.
// The build (tools/build-site.mjs) uses site/img/share/<page>.jpg when a page has one, and img/share.jpg otherwise.
// Run from the repo root: node tools/make-share-cards.cjs   (needs Playwright)
const { chromium } = require('playwright');
const { dataUri, shoot, svg } = require('./brand-files.cjs');
// file, headline, line, painting, which part of it shows
const CARDS = [
  ['share', 'Know which robot needs you, and why.', 'Halberd reads the robot arms on your floor and gives your team one job to approve.', 'home-floor', '0% 50%'],
  ['share/monitoring-sample-report', 'A sample robot health report', 'Joint currents, cycle time, stops and uptime.', 'signin-saint-george', '50% 88%'],
];
const css = `body{background:#F4ECDB;color:#2F251E;font-family:"Source Sans 3"}
.art{position:absolute;right:0;top:0;height:630px;width:660px;object-fit:cover}
.veil{position:absolute;left:540px;top:0;width:200px;height:630px;background:linear-gradient(90deg,#F4ECDB,rgba(244,236,219,0))}
.words{position:absolute;left:64px;top:56px;bottom:56px;width:520px;display:flex;flex-direction:column}
.words svg{width:216px;height:auto;margin-left:-4px}
h1{margin:auto 0 22px;font:600 70px/1 "Cormorant Garamond";letter-spacing:-.012em;text-wrap:balance}
p{margin-bottom:auto;color:#6A5B4B;font-size:27px;line-height:1.35}`;
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  for (const [file, title, line, art, at] of CARDS)
    await shoot(page, { width: 1200, height: 630, out: `site/img/${file}.jpg`, type: 'jpeg', quality: 86, css,
      html: `<img class="art" src="${dataUri(`site/img/still/${art}.webp`)}" alt="" style="object-position:${at}"><div class="veil"></div><div class="words">${svg('brand-kit/brand/halberd-logo.svg')}<h1>${title}</h1><p>${line}</p></div>` });
  await browser.close(); console.log(CARDS.length, 'cards written');
})().catch(e => { console.error(e.message); process.exit(1); });
