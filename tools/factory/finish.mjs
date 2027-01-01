// Prepares the built 3D page for the site: an icon link (the site build anchors its preview tags on it) and noindex.
import { readFileSync, writeFileSync } from 'node:fs';
const f = new URL('../../site/app/factory.html', import.meta.url);
let html = readFileSync(f, 'utf8');
if (!html.includes('rel="icon"')) html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">\n<link rel="icon" href="../img/favicon.svg" type="image/svg+xml">');
// Halberd's type for the HUD (the page still works offline; it falls back to system fonts)
if (!html.includes('source-sans-3-latin')) html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<style>@font-face { font-family: "Source Sans 3"; font-weight: 400 700; font-display: swap; src: url("../brand/fonts/source-sans-3-latin.woff2") format("woff2"); }</style>');   // the site's own copy: nothing here asks another company's server
// The HUD's corner label: Halberd's words, no middle dot. (The MIT credit to the Factory skill stays in the page.)
html = html.replace("${spec.fig || 'Factory skill'}</b> &nbsp;·&nbsp; ${esc(spec.kicker || 'live discrete event simulation')}",
  "${spec.fig || 'Demo factory'}</b>, ${esc(spec.kicker || 'live simulation')}");
// Open on the three cells rather than the whole hall: frame the line's bounds once the world exists. The app's
// Robots page calls the same function for its embedded view.
if (!html.includes('halberdFrameLine')) html = html.replace('</body>', `<script>
(function () {
  var tries = 0;
  function frame() {
    var f = window.factory, w = f && f.world;
    if (!w || !w.lineBounds || !f.camTo) { if (++tries < 120) setTimeout(frame, 150); return; }
    var b = w.lineBounds, span = Math.max(b.x1 - b.x0, b.z1 - b.z0);
    var h = f.home || {}; f.camTo({ az: 0.62, el: 0.8, dist: (h.dist || span) * (window.innerWidth < 800 ? 1.55 : 1.25), target: { x: (b.x0 + b.x1) / 2, y: 0.6, z: (b.z0 + b.z1) / 2 + 1 } }, 0.01);
  }
  window.halberdFrameLine = frame;
  if (!/[?&](intro|film)=1/.test(location.search)) frame();
})();
</script>
</body>`);
// House rules for the HUD: no middle dots, no all-caps tracked labels, Source Sans 3 for words and numbers.
html = html.split(' &nbsp;·&nbsp; ').join(', ').split(' · ').join(', ');
if (!html.includes('halberd-hud')) html = html.replace('</head>', `<style id="halberd-hud">
body, body * { text-transform: none !important; letter-spacing: normal !important; }
:root { --fs-mono: "Source Sans 3", system-ui, sans-serif !important; --fs-sans: "Source Sans 3", system-ui, sans-serif !important; }
body { font-family: "Source Sans 3", system-ui, sans-serif; font-variant-numeric: tabular-nums; }
</style>
</head>`);
// The first animation frame can carry a timestamp older than the loop's start, which ran the clock backwards on slow machines.
html = html.replace('const dt = Math.min(0.05, (now - last) / 1000)', 'const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))');
writeFileSync(f, html);
console.log('factory.html ready');
