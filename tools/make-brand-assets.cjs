// Makes the downloadable brand files listed in the brand kit (brand-kit/press.html, not published with the site): PNG
// logos and images for social profiles, drawn from the SVGs in brand-kit/brand/ and site/brand/.
// Run from the repo root: node tools/make-brand-assets.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const BRAND = 'brand-kit/brand';
const read = f => fs.readFileSync(fs.existsSync(`${BRAND}/${f}`) ? `${BRAND}/${f}` : `site/brand/${f}`, 'utf8');
const inner = svg => svg.match(/<g[\s\S]*<\/g>/)[0];
const MARK = inner(read('assay-hallmark-brass.svg'));

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const shot = async (out, w, h, body, bg = 'transparent') => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500&family=Barlow+Condensed:wght@600;700&family=IBM+Plex+Mono:wght@400;500&display=block">
      <style>html,body{margin:0;width:${w}px;height:${h}px;background:${bg};overflow:hidden}svg{display:block}</style></head><body>${body}</body></html>`, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: out, omitBackground: bg === 'transparent' });
  };
  fs.mkdirSync(`${BRAND}/png`, { recursive: true });
  // Logos as PNG for documents, slides and email, at 1200 px wide, on a transparent background
  for (const c of ['ink', 'bone', 'brass']) {
    const svg = read(`assay-logo-${c}.svg`).replace(/width="93" height="33"/, 'width="1200" height="426"');
    await shot(`${BRAND}/png/assay-logo-${c}.png`, 1200, 426, svg);
    const mark = read(`assay-hallmark-${c}.svg`).replace(/width="64" height="64"/, 'width="512" height="512"');
    await shot(`${BRAND}/png/assay-hallmark-${c}.png`, 512, 512, mark);
  }

  // Social profiles: a square picture and a LinkedIn page banner (1584 x 396)
  fs.mkdirSync(`${BRAND}/social`, { recursive: true });
  await shot(`${BRAND}/social/profile-400.png`, 400, 400,
    `<svg viewBox="0 0 64 64" width="400" height="400"><rect width="64" height="64" fill="#000"/><g transform="translate(9 9) scale(.72)">${MARK}</g></svg>`, '#000');
  const arm = fs.readFileSync('site/img/types/industrial.svg', 'utf8').replace(/width="240" height="180"/, 'width="520" height="390"');
  await shot(`${BRAND}/social/linkedin-banner.png`, 1584, 396, `
    <div style="position:relative;width:1584px;height:396px;background:#000;color:#f0f0ee;font-family:Barlow,sans-serif">
      <div style="position:absolute;left:420px;top:96px;font:700 84px/.9 'Barlow Condensed',sans-serif;text-transform:uppercase;width:640px">The service behind your robots.</div>
      <div style="position:absolute;left:420px;top:276px;font:400 22px/30px 'IBM Plex Mono',monospace;color:#9a9da1">Weekly health reports. Read-only.</div>
      <div style="position:absolute;right:40px;top:6px">${arm}</div>
    </div>`, '#000');
  await b.close(); console.log('brand assets written');
})();
