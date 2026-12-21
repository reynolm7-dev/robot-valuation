// Makes the site's icons from the Halberd mark on parchment: favicon.svg, favicon.ico, and PNGs for phones and the app
// manifest. An icon shows the head of the halberd with its shaft running off the bottom, because the whole weapon is too
// thin to read at the size of a browser tab.
// Run from the repo root: node tools/make-icons.cjs   (needs Playwright; Python with Pillow writes the .ico)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { ROOT, mark, shoot } = require('./brand-files.cjs');

// The mark at a scale, with its point (cx, cy) placed at (x, y) of a 64 x 64 tile. Small sizes get a bigger halberd.
const LARGE = { scale: 1.32, cy: 22, y: 30 }, SMALL = { scale: 1.5, cy: 21.5, y: 31 }, MASKABLE = { scale: 1.06, cy: 22, y: 31 };
const icon = (size, { scale, cy, y }, corner = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><rect width="64" height="64" rx="${corner}" fill="#F4ECDB"/><g transform="translate(32 ${y}) scale(${scale}) translate(-35.5 ${-cy})">${mark}</g></svg>`;

// The tab icon carries its own parchment, so it reads on light and dark tabs alike.
fs.writeFileSync(path.join(ROOT, 'site/img/favicon.svg'), icon(64, SMALL, 10).replace('<rect', '<clipPath id="t"><rect width="64" height="64" rx="10"/></clipPath><g clip-path="url(#t)"><rect').replace('</svg>', '</g></svg>') + '\n');

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  const png = (file, size, view) => shoot(page, { width: size, height: size, html: icon(size, view), out: `site/img/${file}` });
  await png('favicon-32.png', 32, SMALL);
  await png('favicon-48.png', 48, SMALL);
  await png('apple-touch-icon.png', 180, LARGE);
  await png('icon-192.png', 192, LARGE);
  await png('icon-512.png', 512, LARGE);
  await png('icon-maskable-512.png', 512, MASKABLE);   // Android crops these to a circle: the halberd stays inside the middle 80%
  await browser.close();
  execFileSync('python3', ['-c', `from PIL import Image
Image.open("site/img/favicon-48.png").convert("RGBA").save("site/favicon.ico", sizes=[(16,16),(32,32),(48,48)])`], { cwd: ROOT });
  fs.unlinkSync(path.join(ROOT, 'site/img/favicon-48.png'));
  console.log('8 icons written to site/');
})().catch(e => { console.error(e.message); process.exit(1); });
