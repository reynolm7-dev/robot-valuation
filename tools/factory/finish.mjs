// Prepares the built 3D page for the site: an icon link (the site build anchors its preview tags on it) and noindex.
import { readFileSync, writeFileSync } from 'node:fs';
const f = new URL('../../site/app/factory.html', import.meta.url);
let html = readFileSync(f, 'utf8');
if (!html.includes('rel="icon"')) html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">\n<link rel="icon" href="../img/favicon.svg" type="image/svg+xml">');
writeFileSync(f, html);
console.log('factory.html ready');
