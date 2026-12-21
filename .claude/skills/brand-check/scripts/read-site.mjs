// Reads a live page's styles: every colour, typeface, size, radius and spacing it uses, weighted by how much of the page
// each covers, plus the custom properties on :root. Writes JSON to stdout (or --out file).
//   node read-site.mjs <url> [--out file.json] [--wait ms]
// Uses the Playwright and Chromium already installed with Claude Code's environment; nothing is uploaded.
import { createRequire } from 'node:module';
// Playwright is found the way require() finds it (a global install works), as an ES import would not.
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2), url = args.find(a => !a.startsWith('--'));
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
if (!url) { console.error('usage: node read-site.mjs <url> [--out file.json] [--wait ms]'); process.exit(1); }
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(url, { waitUntil: 'networkidle' }).catch(() => p.goto(url));
await p.waitForTimeout(Number(opt('--wait') || 1500));
const data = await p.evaluate(() => {
  const add = (m, k, w) => { if (!k) return; m[k] = (m[k] || 0) + w; };
  const toHex = c => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = '1'] = m[1].split(/[ ,/]+/).filter(Boolean); if (Number(a) < 0.5) return null; return '#' + [r, g, b].map(v => Math.round(Number(v)).toString(16).padStart(2, '0')).join(''); };
  const color = {}, fill = {}, border = {}, fonts = {}, sizes = {}, weights = {}, radius = {}, gaps = {};
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none') continue;
    const area = Math.min(r.width * r.height, 1440 * 900), text = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    add(fill, toHex(s.backgroundColor), area);
    if (parseFloat(s.borderTopWidth) > 0) add(border, toHex(s.borderTopColor), r.width);
    if (text) { const len = el.textContent.trim().length; add(color, toHex(s.color), len); add(fonts, s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), len); add(sizes, s.fontSize, len); add(weights, s.fontWeight, len); }
    if (parseFloat(s.borderTopLeftRadius) > 0) add(radius, s.borderTopLeftRadius, 1);
    for (const g of [s.paddingTop, s.marginBottom, s.gap]) if (g && g !== 'normal' && parseFloat(g) > 0) add(gaps, g, 1);
  }
  const vars = {};
  for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; }
    for (const ru of rules) if (ru.style && /:root|html/.test(ru.selectorText || '')) for (const n of ru.style) if (n.startsWith('--')) vars[n] = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  const top = (m, n = 20) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ value: k, weight: Math.round(v) }));
  return { title: document.title, text: top(color), fill: top(fill), border: top(border), fonts: top(fonts, 8), sizes: top(sizes, 14), weights: top(weights, 6), radius: top(radius, 8), spacing: top(gaps, 14), vars,
    loaded: [...document.fonts].filter(f => f.status === 'loaded').map(f => `${f.family} ${f.weight} ${f.style}`) };
});
await b.close();
const out = JSON.stringify({ url, read: new Date().toISOString(), ...data }, null, 1);
if (opt('--out')) writeFileSync(opt('--out'), out); else console.log(out);
