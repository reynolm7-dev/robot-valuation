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
const MARK = '<svg width="156" height="55" viewBox="0 0 93 33" aria-hidden="true"><g fill="#f0f0ee" fill-rule="evenodd"><path d="M1.5 1.5H91.5V31.5H1.5ZM2.6 2.6V30.4H90.4V2.6Z"/><path d="M0 0h3v3h-3ZM1 1v1h1v-1Z"/><path d="M0 30h3v3h-3ZM1 31v1h1v-1Z"/><path d="M90 0h3v3h-3ZM91 1v1h1v-1Z"/><path d="M90 30h3v3h-3ZM91 31v1h1v-1Z"/><path transform="translate(7.1 4.5)" d="M0 24V5L5 0H9L14 5V24H8V16.5H6V24ZM6 12.5H8V7L7 6L6 7Z"/><path transform="translate(23.3 4.5)" d="M3 0H11L14 3V7H5.5V9.2H11L14 12.2V21L11 24H3L0 21V17H8.5V14.8H3L0 11.8V3Z"/><path transform="translate(39.5 4.5)" d="M3 0H11L14 3V7H5.5V9.2H11L14 12.2V21L11 24H3L0 21V17H8.5V14.8H3L0 11.8V3Z"/><path transform="translate(55.7 4.5)" d="M0 24V5L5 0H9L14 5V24H8V16.5H6V24ZM6 12.5H8V7L7 6L6 7Z"/><path transform="translate(71.9 4.5)" d="M0 0H6V8.5L7 9.5L8 8.5V0H14V11L11 14V24H3V14L0 11Z"/></g></svg>';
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
