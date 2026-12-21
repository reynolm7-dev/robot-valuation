// Measures an image's colours against a brand's palette. Writes JSON: the colours that cover the image, each with its
// share and the nearest brand colour; how much of the image is on the palette; and the colours that are off it.
//   node measure.mjs <brand-dir> <image> [--tolerance 6]
// The image is read in the local Chromium (PNG, JPG, WebP, GIF, SVG); nothing is uploaded and nothing is installed.
import { createRequire } from 'node:module';
// Playwright is found the way require() finds it (a global install works), as an ES import would not.
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { extname, resolve, join } from 'node:path';
import { paletteOf, rgbToHex, dE } from './color.mjs';
const args = process.argv.slice(2), [dir, img] = args.filter(a => !a.startsWith('--'));
const tol = Number(args[args.indexOf('--tolerance') + 1]) || 6;
if (!dir || !img) { console.error('usage: node measure.mjs <brand-dir> <image> [--tolerance 6]'); process.exit(1); }
const palette = paletteOf(JSON.parse(readFileSync(join(dir, 'tokens/color.tokens.json'), 'utf8')));
const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' }[extname(img).toLowerCase()];
if (!mime) { console.error(`Can't read ${extname(img)} images; use PNG, JPG, WebP, GIF or SVG.`); process.exit(1); }
const src = `data:${mime};base64,${readFileSync(resolve(img)).toString('base64')}`;
const b = await chromium.launch(), p = await b.newPage();
const { w, h, px } = await p.evaluate(async src => {
  const im = new Image(); im.src = src; await im.decode();
  const k = Math.min(1, 320 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
  return { w: im.naturalWidth, h: im.naturalHeight, px: [...x.getImageData(0, 0, w, h).data] };
}, src);
await b.close();
// Bin the pixels (5 bits a channel), then merge bins closer than 3 apart, largest first.
const bins = new Map(); let n = 0;
for (let i = 0; i < px.length; i += 4) { if (px[i + 3] < 128) continue; n++; const key = (px[i] >> 3) << 10 | (px[i + 1] >> 3) << 5 | px[i + 2] >> 3; const e = bins.get(key) || { c: 0, r: 0, g: 0, b: 0 }; e.c++; e.r += px[i]; e.g += px[i + 1]; e.b += px[i + 2]; bins.set(key, e); }
const cols = [];
for (const e of [...bins.values()].sort((a, b) => b.c - a.c)) { const rgb = [e.r / e.c, e.g / e.c, e.b / e.c]; const near = cols.find(c => dE(c.rgb, rgb) < 3); if (near) near.c += e.c; else cols.push({ rgb, c: e.c }); }
cols.sort((a, b) => b.c - a.c);
const nearest = rgb => palette.map(t => ({ t, d: dE(t.rgb, rgb) })).sort((a, b) => a.d - b.d)[0];
let on = 0, cum = 0; const swatches = [];
for (const c of cols) { const share = c.c / n, m = nearest(c.rgb); if (m && m.d <= tol) on += share;
  if (cum < 0.97 && share >= 0.004) swatches.push({ hex: rgbToHex(c.rgb), share: +(share * 100).toFixed(1), nearest: m?.t.name || null, nearestHex: m?.t.hex || null, distance: m ? +m.d.toFixed(1) : null, onPalette: !!m && m.d <= tol }); cum += share; }
const byToken = {}; for (const s of swatches) if (s.onPalette) byToken[s.nearest] = +((byToken[s.nearest] || 0) + s.share).toFixed(1);
console.log(JSON.stringify({ image: img, size: `${w}x${h}`, tolerance: tol, onPalettePct: +(on * 100).toFixed(1), byToken, offPalette: swatches.filter(s => !s.onPalette), swatches }, null, 1));
