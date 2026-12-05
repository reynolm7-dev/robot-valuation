// Makes the downloadable brand files listed on site/press/: PNG logos, the "Listed on Assay" badge for sellers'
// own websites and listings, and images for social profiles. Everything is drawn from the SVGs in site/brand/.
// Run from the repo root: node tools/make-brand-assets.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const BRAND = 'site/brand';
const read = f => fs.readFileSync(`${BRAND}/${f}`, 'utf8');
const inner = svg => svg.match(/<g[\s\S]*<\/g>/)[0];
const recolour = (svg, hex) => svg.replace(/fill="#[0-9A-Fa-f]{6}"/, `fill="${hex}"`);
const PLATE = inner(read('assay-logo-bone.svg')), MARK = inner(read('assay-hallmark-brass.svg'));

/* "Listed on Assay": the brass hallmark beside the name plate, in a square-cornered frame.
   The words are paths, not text, so the badge looks the same on any website, with or without our fonts. */
const badge = (ground, ink, rule, mark, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 64" width="220" height="64" role="img" aria-label="${label}">` +
  `<rect x=".75" y=".75" width="218.5" height="62.5" fill="${ground}" stroke="${rule}" stroke-width="1.5"/>` +
  `<g transform="translate(12 12) scale(.625)">${recolour(MARK, mark)}</g>` +
  `<path d="M62 12V52" stroke="${rule}" stroke-width="1"/>` +
  `<g transform="translate(76 13)" fill="${ink}" font-family="'Barlow Condensed','Arial Narrow',Arial,sans-serif" font-weight="600" font-size="11" letter-spacing="1.6"><text x="0" y="9">LISTED ON</text></g>` +
  `<g transform="translate(76 28) scale(.82)">${recolour(PLATE, ink)}</g></svg>\n`;

fs.mkdirSync(`${BRAND}/badge`, { recursive: true });
const BADGES = {
  'listed-on-assay-dark': badge('#000000', '#F0F0EE', '#5E6165', '#F9A800', 'Listed on Assay'),
  'listed-on-assay-light': badge('#FFFFFF', '#000000', '#74777B', '#8A5D00', 'Listed on Assay')   // darker brass: the bright one is too faint on white,
};
for (const [name, svg] of Object.entries(BADGES)) fs.writeFileSync(`${BRAND}/badge/${name}.svg`, svg);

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
  // The badge at twice its size, for listings and marketplaces that only take images
  for (const [name, svg] of Object.entries(BADGES)) await shot(`${BRAND}/badge/${name}.png`, 440, 128, svg.replace(/width="220" height="64"/, 'width="440" height="128"'));

  // Social profiles: a square picture and a LinkedIn page banner (1584 x 396)
  fs.mkdirSync(`${BRAND}/social`, { recursive: true });
  await shot(`${BRAND}/social/profile-400.png`, 400, 400,
    `<svg viewBox="0 0 64 64" width="400" height="400"><rect width="64" height="64" fill="#000"/><g transform="translate(9 9) scale(.72)">${MARK}</g></svg>`, '#000');
  const arm = fs.readFileSync('site/img/types/industrial.svg', 'utf8').replace(/width="240" height="180"/, 'width="520" height="390"');
  await shot(`${BRAND}/social/linkedin-banner.png`, 1584, 396, `
    <div style="position:relative;width:1584px;height:396px;background:#000;color:#f0f0ee;font-family:Barlow,sans-serif">
      <div style="position:absolute;left:420px;top:92px;width:96px;height:8px;background:#f9a800"></div>
      <div style="position:absolute;left:420px;top:120px;font:700 84px/.9 'Barlow Condensed',sans-serif;text-transform:uppercase;width:700px">Every robot, assayed.</div>
      <div style="position:absolute;left:420px;top:292px;font:400 22px/30px 'IBM Plex Mono',monospace;color:#9a9da1">Used industrial robots. Ireland and the UK.</div>
      <div style="position:absolute;right:40px;top:6px">${arm}</div>
    </div>`, '#000');
  await b.close(); console.log('brand assets written');
})();
