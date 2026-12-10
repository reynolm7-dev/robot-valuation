// Draws the home page hero: a UR-style cobot with its control box and the Halberd PC (site/app/ur-arm.js), written as
// a standalone SVG on black with the kit's styles inside, so the page can show it as a plain image before any script.
// Run from the repo root: node tools/make-hero-arm.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { ISO_CSS } from '../site/app/vendor/iso-kit.js';
import { urArmFigure } from '../site/app/ur-arm.js';

const HALBERD = `.iso{--anatomy-page:#000;--anatomy-card:#000;--anatomy-lit:#f9a800;--anatomy-lit-top:#6b4a05;--anatomy-lit-shade:#4a3304}.ur-body{--anatomy-top:#46494d;--anatomy-shade-0:#25272a;--anatomy-shade-1:#2d3033;--anatomy-shade-2:#35383c;--anatomy-shade-3:#3d4044;--anatomy-paper:#303236}.lf-glass{fill:#1c2530;stroke:none}.ur-led circle{fill:#f9a800}`;
const svg = urArmFigure({ figure: {} })
  .replace('<svg ', '<svg width="960" height="900" ')
  .replace(/^(<svg[^>]*>)/, `$1<style>${ISO_CSS}${HALBERD}</style>`)
  .replace('class="iso-svg', 'class="iso iso-svg');
mkdirSync('site/img/drawn', { recursive: true });
writeFileSync('site/img/drawn/ur-arm.svg', svg + '\n');
console.log('site/img/drawn/ur-arm.svg', (svg.length / 1024).toFixed(0), 'KB');
