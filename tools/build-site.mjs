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
const MARK = '<svg width="156" height="54" viewBox="0 0 104 36" aria-hidden="true"><g fill="#f0f0ee" fill-rule="evenodd"><path d="M0 0H104V36H0ZM2 2V34H102V2Z"/><circle cx="5.5" cy="5.5" r="1.6"/><circle cx="5.5" cy="30.5" r="1.6"/><circle cx="98.5" cy="5.5" r="1.6"/><circle cx="98.5" cy="30.5" r="1.6"/><path transform="translate(16 8) scale(1)" d="M0 20V4L4 0H8L12 4V20H7.5V13.5H4.5V20ZM4.5 9H7.5V5.5L6.5 4.5H5.5L4.5 5.5Z"/><path transform="translate(31 8) scale(1)" d="M12 0H2.5L0 2.5V10.25L2 12.25H7.5V15.5H0V20H9.5L12 17.5V9.75L10 7.75H4.5V4.5H12Z"/><path transform="translate(46 8) scale(1)" d="M12 0H2.5L0 2.5V10.25L2 12.25H7.5V15.5H0V20H9.5L12 17.5V9.75L10 7.75H4.5V4.5H12Z"/><path transform="translate(61 8) scale(1)" d="M0 20V4L4 0H8L12 4V20H7.5V13.5H4.5V20ZM4.5 9H7.5V5.5L6.5 4.5H5.5L4.5 5.5Z"/><path transform="translate(76 8) scale(1)" d="M0 0H4.5V6.5L6 8L7.5 6.5V0H12V8.5L8.25 12.25V20H3.75V12.25L0 8.5Z"/></g></svg>';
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
