// What the image tools share (make-icons, make-brand-assets, make-share-cards): the mark, and the site's own fonts and
// pictures as data URIs, so an image comes out the same with no network.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), at = f => path.join(ROOT, f);
const TYPES = { '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const dataUri = f => `data:${TYPES[path.extname(f)]};base64,${fs.readFileSync(at(f)).toString('base64')}`;
const inner = f => fs.readFileSync(at(f), 'utf8').replace(/^<svg[^>]*>|<\/svg>\s*$/g, '').replace(/<title>.*?<\/title>/, '');

module.exports = {
  ROOT, dataUri,
  svg: f => fs.readFileSync(at(f), 'utf8').trim(),
  mark: inner('site/brand/halberd-mark.svg'),   // drawn by tools/halberd-logo.py, on a 64 x 72 box
  fonts: `@font-face{font-family:"Cormorant Garamond";font-weight:500 700;src:url(${dataUri('site/brand/fonts/cormorant-garamond-latin.woff2')})}
@font-face{font-family:"Source Sans 3";font-weight:400 700;src:url(${dataUri('site/brand/fonts/source-sans-3-latin.woff2')})}`,
  // Opens a page at a size, fills it and saves a picture of it. Stops if a font didn't load, so no image goes out in Times.
  async shoot(page, { width, height, html, css = '', out, type = 'png', quality, clear = false }) {
    await page.setViewportSize({ width, height });
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${module.exports.fonts}*{box-sizing:border-box;margin:0}body{position:relative;width:${width}px;height:${height}px;overflow:hidden}svg,img{display:block}${css}</style></head><body>${html}</body></html>`);
    await page.evaluate(() => Promise.all([...document.images].map(i => i.decode()).concat(document.fonts.ready)));
    if (await page.evaluate(() => [...document.fonts].some(f => f.status === 'error'))) throw new Error(`A font didn't load for ${out}`);
    fs.mkdirSync(path.dirname(at(out)), { recursive: true });
    await page.screenshot({ path: at(out), type, ...(type === 'jpeg' ? { quality } : { omitBackground: clear }) });
  },
};
