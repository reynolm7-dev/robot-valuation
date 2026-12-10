// Makes the downloadable brand files listed in the brand kit (brand-kit/press.html, not published with the site): PNG
// logos and images for social profiles, drawn from the Halberd SVGs in brand-kit/brand/ and the drawn UR arm in
// site/img/drawn/ur-arm.svg (tools/make-hero-arm.mjs). Run from the repo root: node tools/make-brand-assets.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const BRAND = 'brand-kit/brand';
const read = f => fs.readFileSync(`${BRAND}/${f}`, 'utf8');
// Resize an SVG to a target width, keeping its aspect ratio; returns [svg, width, height]
const sized = (svg, w) => {
  const [, ow, oh] = svg.match(/width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/);
  const h = Math.round(w * oh / ow);
  return [svg.replace(/width="[\d.]+" height="[\d.]+"/, `width="${w}" height="${h}"`), w, h];
};
const dataUri = f => 'data:image/svg+xml;base64,' + fs.readFileSync(f).toString('base64');

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const shot = async (out, w, h, body, bg = 'transparent') => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Grenze:wght@600;700&family=Barlow:wght@400;500&display=block">
      <style>html,body{margin:0;width:${w}px;height:${h}px;background:${bg};overflow:hidden}svg,img{display:block}</style></head><body>${body}</body></html>`, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    await p.screenshot({ path: out, omitBackground: bg === 'transparent' });
  };
  fs.mkdirSync(`${BRAND}/png`, { recursive: true });
  // Logos as PNG for documents, slides and email, on a transparent background
  const sets = { lockup: [['ink', 'bone', 'brass'], 1600], wordmark: [['ink', 'brass'], 1200], crest: [['ink', 'brass'], 512] };
  for (const [kind, [colours, width]] of Object.entries(sets)) for (const c of colours) {
    const [svg, w, h] = sized(read(`halberd-${kind}-${c}.svg`), width);
    await shot(`${BRAND}/png/halberd-${kind}-${c}.png`, w, h, svg);
  }

  // Social profiles: a square picture and a LinkedIn page banner (1584 x 396)
  fs.mkdirSync(`${BRAND}/social`, { recursive: true });
  const [crest] = sized(read('halberd-crest-brass.svg'), 240);
  await shot(`${BRAND}/social/profile-400.png`, 400, 400,
    `<div style="width:400px;height:400px;display:grid;place-items:center;background:#000">${crest}</div>`, '#000');
  const [small] = sized(read('halberd-lockup-brass.svg'), 250);
  await shot(`${BRAND}/social/linkedin-banner.png`, 1584, 396, `
    <div style="position:relative;width:1584px;height:396px;background:#000;color:#f0f0ee;font-family:Barlow,sans-serif">
      <div style="position:absolute;left:420px;top:62px">${small}</div>
      <div style="position:absolute;left:420px;top:136px;font:700 72px/1 Grenze,serif;width:620px">The service behind your robots.</div>
      <div style="position:absolute;left:420px;top:300px;font:400 24px/32px Barlow,sans-serif;color:#9a9da1">Weekly health reports on the Universal Robots arms you already have.</div>
      <img src="${dataUri('site/img/drawn/ur-arm.svg')}" style="position:absolute;right:36px;top:8px;height:380px;width:auto" alt="">
    </div>`, '#000');
  await b.close(); console.log('brand assets written');
})();
