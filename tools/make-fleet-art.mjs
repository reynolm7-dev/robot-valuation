// Draws the humanoid and the mobile robot (site/app/fleet-art.js) as standalone SVGs on black with the kit's styles
// inside, like the home page arm, for the website and the fleet profiles.
// Run from the repo root: node tools/make-fleet-art.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { ISO_CSS } from '../site/app/vendor/iso-kit.js';
import { humanoidFigure, amrFigure } from '../site/app/fleet-art.js';

const HALBERD = `.iso{--anatomy-page:#000;--anatomy-card:#000;--anatomy-lit:#f9a800;--anatomy-lit-top:#6b4a05;--anatomy-lit-shade:#4a3304}.hm-body{--anatomy-top:#46494d;--anatomy-shade-0:#25272a;--anatomy-shade-1:#2d3033;--anatomy-shade-2:#35383c;--anatomy-shade-3:#3d4044;--anatomy-paper:#303236}.lf-glass{fill:#1c2530;stroke:none}.hm-led circle,.hm-eye circle{fill:#f9a800}`;
mkdirSync('site/img/drawn', { recursive: true });
for (const [name, fig, w, h] of [['humanoid', humanoidFigure, 760, 900], ['amr', amrFigure, 960, 720]]) {
  const svg = fig({ figure: {} })
    .replace('<svg ', `<svg width="${w}" height="${h}" `)
    .replace(/^(<svg[^>]*>)/, `$1<style>${ISO_CSS}${HALBERD}</style>`)
    .replace('class="iso-svg', 'class="iso iso-svg');
  writeFileSync(`site/img/drawn/${name}.svg`, svg + '\n');
  console.log(`site/img/drawn/${name}.svg`, (svg.length / 1024).toFixed(0), 'KB');
}
