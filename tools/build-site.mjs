// Builds the public website into dist/. site/ already has the live layout, so this copies it, adds the host files
// and checks every link. Only site/ is published: data/, docs/, offer/, server code and tools stay out.
//   /                       landing page          /shop/            task finder and robots for sale
//   /shop/robot.html?id=…   robot page            /checkout/        checkout
//   /resources/             resources hub         /resources/valuation/   valuation desk
//   /login/  /account/      sign-in and account   /privacy.html  /terms.html
// Run: node tools/build-site.mjs   (no dependencies; works for GitHub Pages, Cloudflare Pages or Netlify)
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync, existsSync } from "node:fs";
import { join, dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "site"), OUT = join(ROOT, "dist");
rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true, filter: s => !s.endsWith(".md") });   // notes for editors are not published
const write = (rel, text) => { mkdirSync(dirname(join(OUT, rel)), { recursive: true }); writeFileSync(join(OUT, rel), text); };

// Host files: no Jekyll processing on GitHub Pages; a branded 404; security headers where the host supports them.
write(".nojekyll", "");
// The 404 is served at any depth, so it finds the site's home itself: "/" on a custom domain or Cloudflare,
// "/<repo>/" on a GitHub Pages project site.
const MARK = '<svg viewBox="0 0 64 64" width="48" height="48" fill="none" stroke="#f9a800" stroke-width="4" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="58" height="58"/><circle cx="22" cy="42" r="7"/><path d="M27 37 44 20"/><circle cx="46.5" cy="17.5" r="4" fill="#f9a800" stroke="none"/></svg>';
write("404.html", `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found · Assay</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#f0f0ee;font:400 16px/26px "Helvetica Neue",Arial,sans-serif;text-align:center;padding:16px}
h1{font:700 48px/46px "Arial Narrow","Helvetica Neue",Arial,sans-serif;text-transform:uppercase;margin:16px 0 8px}a{color:#f0f0ee}</style></head>
<body><main>${MARK}<h1>Page not found</h1>
<p>That page doesn't exist. <a id="home" href="/">Go to the Assay home page</a> or <a id="shop" href="/shop/">the shop</a>.</p></main>
<script>if (location.hostname.endsWith("github.io")) { const b = "/" + location.pathname.split("/")[1] + "/"; document.getElementById("home").href = b; document.getElementById("shop").href = b + "shop/"; }</script></body></html>\n`);
write("_headers", `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Content-Security-Policy: frame-ancestors 'none'\n  Strict-Transport-Security: max-age=31536000; includeSubDomains\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n`);

// Check every local link and asset in every page resolves to a file in dist/ (catches moved pages and typos).
const files = [];
const walk = d => readdirSync(d).forEach(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : files.push(join(d, f)));
walk(OUT);
const broken = [];
for (const f of files.filter(f => extname(f) === ".html" && !f.endsWith("404.html"))) {   // 404 uses absolute links by design
  const html = readFileSync(f, "utf8");
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:|#|\$\{)/.test(url) || url.includes("${")) continue;
    let target = resolve(dirname(f), url.split(/[?#]/)[0] || ".");
    if (!target.startsWith(OUT)) { broken.push(`${f.slice(OUT.length + 1)}: ${url} (outside the site)`); continue; }
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, "index.html");
    if (!existsSync(target)) broken.push(`${f.slice(OUT.length + 1)}: ${url}`);
  }
}
if (broken.length) { console.error("Broken links:\n  " + broken.join("\n  ")); process.exit(1); }
console.log(`Built dist/ with ${files.length} files; all local links resolve.`);
