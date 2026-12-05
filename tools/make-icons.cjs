// Makes the site icons from the brass hallmark: favicon.svg, favicon.ico, PNGs for phones and the app manifest.
// Run from the repo root: node tools/make-icons.cjs (needs Playwright; Python with Pillow writes the .ico).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const IMG = 'site/img';
const mark = fs.readFileSync('site/brand/assay-hallmark-brass.svg', 'utf8').match(/<g[\s\S]*<\/g>/)[0];

// The hallmark on a black square. pad is the share of the square kept clear around the mark.
const icon = (size, pad) => {
  const m = 64 * (1 - 2 * pad), o = 64 * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><rect width="64" height="64" fill="#000"/><g transform="translate(${o} ${o}) scale(${m / 64})">${mark}</g></svg>`;
};

// Below 64 px the thin frame blurs, so small sizes use the bold A from the hallmark on its own
const A = 'M0 24V5L5 0H9L14 5V24H8V16.5H6V24ZM6 12.5H8V7L7 6L6 7Z';
const small = size => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}"><rect width="32" height="32" fill="#000"/><path transform="translate(8.4 3.2) scale(1.1)" fill="#F9A800" d="${A}"/></svg>`;

// favicon.svg: sharp at any size, and fine on light and dark browser tabs because it carries its own black square
fs.writeFileSync(path.join(IMG, 'favicon.svg'), icon(64, 0.08) + '\n');

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const png = async (file, size, pad, svg = icon(size, pad)) => {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>html,body{margin:0;background:#000}svg{display:block}</style>${svg}`);
    await p.screenshot({ path: path.join(IMG, file), omitBackground: false });
  };
  await png('favicon-32.png', 32, 0, small(32));
  await png('favicon-48.png', 48, 0, small(48));
  await png('apple-touch-icon.png', 180, 0.1);
  await png('icon-192.png', 192, 0.1);
  await png('icon-512.png', 512, 0.1);
  await png('icon-maskable-512.png', 512, 0.2);   // Android crops maskable icons to a circle: keep the mark in the middle 60%
  await b.close();
  execFileSync('python3', ['-c', `from PIL import Image
im = Image.open("${IMG}/favicon-48.png").convert("RGBA")
im.save("site/favicon.ico", sizes=[(16,16),(32,32),(48,48)])`]);
  fs.unlinkSync(path.join(IMG, 'favicon-48.png'));
  console.log('icons written');
})();
