// Writes the home page's "What it connects to" chain from the same drawings the app uses (site/app/connect-art.js).
// Run from the repo root: node tools/make-connect-art.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { chainHtml } from '../site/app/connect-art.js';
const p = 'site/index.html', s = readFileSync(p, 'utf8');
const i = s.indexOf('<figure class="hm-chain"'), j = s.indexOf('</figure>', i) + '</figure>'.length;
if (i < 0) throw new Error('No chain figure in site/index.html');
writeFileSync(p, s.slice(0, i) + chainHtml() + s.slice(j));
console.log('site/index.html: connection chain written');
