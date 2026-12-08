// Makes the site icons from the Halberd crest in the site's accent: favicon.svg, favicon.ico, PNGs for phones and the app manifest.
// Run from the repo root: node tools/make-icons.cjs (needs Playwright; Python with Pillow writes the .ico).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const IMG = 'site/img';
// The crest is drawn on a 64 x 72 box; centre it in a 64 square
const crest = fs.readFileSync('site/brand/halberd-crest-brass.svg', 'utf8').replace(/^<svg[^>]*>|<\/svg>\s*$/g, '').replace(/<title>.*?<\/title>/, '');
const mark = `<g transform="translate(3.56 0) scale(0.8889)">${crest}</g>`;

// The crest on a black square. pad is the share of the square kept clear around the mark.
const icon = (size, pad) => {
  const m = 64 * (1 - 2 * pad), o = 64 * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><rect width="64" height="64" fill="#000"/><g transform="translate(${o} ${o}) scale(${m / 64})">${mark}</g></svg>`;
};

// Small sizes: the crest with almost no margin, so the halberd cut-out stays readable
const small = size => icon(size, 0.02);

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
