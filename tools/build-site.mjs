// Builds the public website into dist/ (STA-28). Only public pages are copied: data/, docs/, offer/, server code
// and tools stay out. Layout of the live site:
//   /                 marketplace (task finder, listings, buy flow)
//   /privacy.html     privacy notice      /terms.html   terms of use
//   /desk/            valuation desk
//   /brand/           shared brand CSS and logos
// Run: node tools/build-site.mjs   (no dependencies; works for GitHub Pages, Cloudflare Pages or Netlify)
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "dist");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const write = (rel, text) => { mkdirSync(dirname(join(OUT, rel)), { recursive: true }); writeFileSync(join(OUT, rel), text); };
const swap = (text, pairs, file) => pairs.reduce((t, [from, to]) => {
  if (!t.includes(from)) throw new Error(`${file}: expected to find ${JSON.stringify(from)}`);
  return t.split(from).join(to);
}, text);

// 1. Marketplace pages move to the site root: "../brand/" becomes "brand/", "../" (the desk) becomes "desk/".
for (const f of readdirSync(join(ROOT, "marketplace"))) {
  const src = join(ROOT, "marketplace", f);
  if (statSync(src).isDirectory()) continue;
  if (f.endsWith(".md")) continue;                       // setup notes are not published
  let text = readFileSync(src, "utf8");
  if (extname(f) === ".html") {
    text = swap(text, [['"../brand/', '"brand/']], f);
    text = text.split('href="../"').join('href="desk/"');
    if (text.includes('"../')) throw new Error(`${f}: unexpected "../" path left after rewriting`);
  }
  write(f, text);
}
// Photos: everything except the README.
cpSync(join(ROOT, "marketplace", "photos"), join(OUT, "photos"), { recursive: true, filter: s => !s.endsWith(".md") });

// 2. Valuation desk moves to /desk/.
let desk = readFileSync(join(ROOT, "index.html"), "utf8");
desk = swap(desk, [['href="marketplace/', 'href="../'], ['"brand/', '"../brand/']], "index.html");
write("desk/index.html", desk);

// 3. Brand assets (CSS and logos).
cpSync(join(ROOT, "brand"), join(OUT, "brand"), { recursive: true, filter: s => !s.endsWith(".md") });

// 4. Host files: no Jekyll processing on GitHub Pages; a branded 404; security headers where the host supports them.
write(".nojekyll", "");
// The 404 is served at any depth, so it finds the site's home itself: "/" on a custom domain or Cloudflare,
// "/<repo>/" on a GitHub Pages project site.
const MARK = '<svg viewBox="0 0 64 64" width="48" height="48" fill="none" stroke="#c8a25c" stroke-width="4" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="58" height="58" rx="10"/><circle cx="22" cy="42" r="7"/><path d="M27 37 44 20"/><circle cx="46.5" cy="17.5" r="4" fill="#c8a25c" stroke="none"/></svg>';
write("404.html", `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Assay · Page not found</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e0f12;color:#eceae4;font:400 16px/26px "Hanken Grotesk",Arial,sans-serif;text-align:center;padding:16px}
h1{font:400 40px/46px "Libre Caslon Display",Georgia,serif;margin:16px 0 8px}a{color:#c8a25c}</style></head>
<body><main>${MARK}<h1>Page not found</h1>
<p>That page doesn't exist. <a id="home" href="/">Go to the Assay marketplace</a>.</p></main>
<script>if (location.hostname.endsWith("github.io")) document.getElementById("home").href = "/" + location.pathname.split("/")[1] + "/";</script></body></html>\n`);
write("_headers", `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n`);

const files = [];
const walk = d => readdirSync(d).forEach(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : files.push(join(d, f).slice(OUT.length + 1)));
walk(OUT);
console.log(`Built dist/ with ${files.length} files:\n  ` + files.sort().join("\n  "));
