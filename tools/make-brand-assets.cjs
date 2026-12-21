// Makes the pictures listed on the brand kit page (brand-kit/press.html, not published): the logo as PNG for documents and
// slides, the profile picture and the LinkedIn banner. The SVG logos come from tools/halberd-logo.py, the painting from
// site/img/still. Run from the repo root: node tools/make-brand-assets.cjs   (needs Playwright)
const { chromium } = require('playwright');
const { dataUri, mark, shoot, svg } = require('./brand-files.cjs');
const KIT = 'brand-kit/brand';

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();

  // Logos, on a transparent ground
  for (const [name, width] of [['logo', 1600], ['mark', 512]]) for (const ink of ['', '-on-dark', '-ink']) {
    const [, w, h] = svg(`${KIT}/halberd-${name}${ink}.svg`).match(/width="([\d.]+)" height="([\d.]+)"/), height = Math.round(width * h / w);
    await shoot(page, { width, height, clear: true, out: `${KIT}/png/halberd-${name}${ink}.png`, html: svg(`${KIT}/halberd-${name}${ink}.svg`), css: 'svg{width:100%;height:100%}' });
  }

  // The profile picture: the same halberd as the app icon, a little smaller, because LinkedIn may crop it to a circle
  await shoot(page, { width: 400, height: 400, out: `${KIT}/social/profile-400.png`,
    html: `<svg viewBox="0 0 64 64" width="400" height="400"><rect width="64" height="64" fill="#F4ECDB"/><g transform="translate(32 31.5) scale(1.1) translate(-35.5 -22)">${mark}</g></svg>` });

  // The LinkedIn banner, 1584 x 396. LinkedIn covers the bottom left corner with the profile picture, so the words start
  // at 420 px. The same words as the site's link preview.
  await shoot(page, { width: 1584, height: 396, out: `${KIT}/social/linkedin-banner.png`,
    css: `body{background:#F4ECDB;color:#2F251E;font-family:"Source Sans 3"}
      .art{position:absolute;right:0;top:0;width:680px;height:396px;background:url(${dataUri('site/img/still/hero-saint-george.webp')}) right -84px/1289px auto no-repeat}
      .art::before{content:"";position:absolute;inset:0 auto 0 0;width:220px;background:linear-gradient(90deg,#F4ECDB,rgba(244,236,219,0))}
      .by{position:absolute;right:14px;bottom:12px;padding:2px 8px;background:rgba(244,236,219,.88);color:#6A5B4B;font-size:14px;line-height:1.4}
      .words{position:absolute;left:420px;top:0;height:396px;display:flex;flex-direction:column;justify-content:center}
      .words svg{width:168px;height:auto;margin-left:-3px}
      h1{margin-top:30px;font:600 66px/1 "Cormorant Garamond";letter-spacing:-.012em}
      p{margin-top:18px;color:#6A5B4B;font-size:24px;line-height:1.3}`,
    html: `<div class="art"></div><div class="words">${svg(`${KIT}/halberd-logo.svg`)}<h1>The renaissance<br>of manufacturing.</h1><p>Your robots, briefed before the shift starts.</p></div><span class="by">Illustration made with AI</span>` });

  await browser.close(); console.log(`8 pictures written to ${KIT}/`);
})().catch(e => { console.error(e.message); process.exit(1); });
