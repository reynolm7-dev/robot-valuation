// Builds the public website into dist/. site/ already has the live layout, so this copies it, adds the host files
// and checks every link. Only site/ is published: data/, docs/, offer/, server code and tools stay out.
//   /                       landing page: robot health monitoring
//   /monitoring/sample-report.html   a sample weekly report
// The brand kit (brand-kit/) is built beside it into dist-brand-kit/ with the same styles and photos, and never published.
//   /privacy.html  /terms.html
// Run: node tools/build-site.mjs   (needs `npm ci` for esbuild; works for GitHub Pages, Cloudflare Pages or Netlify)
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync, existsSync } from "node:fs";
import { join, dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "site"), OUT = join(ROOT, "dist"), KIT = join(ROOT, "dist-brand-kit");
rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true, filter: s => !s.endsWith(".md") });   // notes for editors are not published
// The brand kit goes in for the page processing below, then moves out to dist-brand-kit/ before the site is checked.
const KIT_FILES = readdirSync(join(ROOT, "brand-kit", "brand"));
cpSync(join(ROOT, "brand-kit", "brand"), join(OUT, "brand"), { recursive: true });
mkdirSync(join(OUT, "press"), { recursive: true });
cpSync(join(ROOT, "brand-kit", "press.html"), join(OUT, "press", "index.html"));
const write = (rel, text) => { mkdirSync(dirname(join(OUT, rel)), { recursive: true }); writeFileSync(join(OUT, rel), text); };

// The app runs the same analysis code as the monitor (monitor/*.mjs, pure modules with no Node imports at load), so
// the browser and the weekly report can't disagree. Copied as .js, which every host serves as JavaScript.
const ENGINE = ['business', 'sim', 'factnotes', "rules", "render", "shifts", "wear", "stops", "energy", "risk", "analyse", "line", "parts", "service-record", "sha256", "demo-site", 'insights', 'machines', 'timeline', 'automations', 'scorecard', 'money', 'fixes', 'notes', 'fleet', 'fleetview', 'costs', 'intel', 'planner', 'schedule', 'dayone', 'anomaly', 'explain', 'economics', 'ask', 'metrics', 'model', 'connections', 'work', 'brief', 'layout', 'issues', 'planmodel', 'workspace'];
for (const m of ENGINE) {
  const code = readFileSync(join(ROOT, "monitor", m + ".mjs"), "utf8");
  if (/^import .* from ['"]node:/m.test(code)) throw new Error(`monitor/${m}.mjs imports a Node module at load; the browser can't run it`);
  write(`app/engine/${m}.js`, code.replace(/from '\.\/([\w-]+)\.mjs'/g, (_, n) => {
    if (!ENGINE.includes(n)) throw new Error(`monitor/${m}.mjs imports ${n}.mjs, which isn't in the app's engine list`);
    return `from './${n}.js'`; }));
}

// The app is bundled (docs/platform/26, after F8): each page's modules become one minified file, and pages opened
// later load as separate chunks, so the overview starts with a few requests instead of about 80. esbuild runs here
// only; nothing from it ships but the bundles. The source modules are removed from dist/ once bundled.
{
  // The engine's command-line entry points import node: modules dynamically; they never run in the browser.
  const { build } = await import("esbuild");
  const APP = join(OUT, "app"), ENTRIES = ["app.js", "replay.js", "shared.js"];
  const res = await build({ metafile: true, entryPoints: ENTRIES.map(f => join(APP, f)), bundle: true, splitting: true, format: "esm", minify: !process.env.NO_MINIFY,
    target: "es2022", external: ["node:*"], outdir: APP, allowOverwrite: true, entryNames: "[name]", chunkNames: "chunks/[name]-[hash]", logLevel: "warning" });
  if (process.env.BUNDLE_META) writeFileSync(process.env.BUNDLE_META, JSON.stringify(res.metafile));   // for size analysis
  // The chunks each page needs at start are named in its HTML with modulepreload, so the browser fetches them alongside
  // the entry instead of after it.
  for (const [entry, html] of [["app.js", "index.html"], ["replay.js", "replay.html"], ["shared.js", "shared.html"]]) {
    const out = res.metafile.outputs[`dist/app/${entry}`];
    const pre = out.imports.filter(i => i.kind === "import-statement").map(i => `<link rel="modulepreload" href="${i.path.replace("dist/app/", "")}">`).join("\n");
    const f = join(APP, html), text = readFileSync(f, "utf8"), tag = `<script type="module" src="${entry}"></script>`;
    if (!text.includes(tag)) throw new Error(`app/${html} no longer loads ${entry} as expected`);
    writeFileSync(f, text.replace(tag, `${pre}\n${tag}`));
  }
  // The app's stylesheets are minified too (the CSS budget in doc 24 §7); nothing is lowered for older browsers.
  const { transform } = await import("esbuild");
  for (const f of readdirSync(APP).filter(f => f.endsWith(".css")))
    writeFileSync(join(APP, f), (await transform(readFileSync(join(APP, f), "utf8"), { loader: "css", minify: !process.env.NO_MINIFY })).code);
  const keep = new Set([...ENTRIES, "look.js"]);
  const prune = d => readdirSync(d).forEach(f => { const p = join(d, f);
    if (statSync(p).isDirectory()) { if (f !== "chunks") { prune(p); if (!readdirSync(p).length) rmSync(p, { recursive: true }); } }
    else if (extname(f) === ".js" && !(d === APP && keep.has(f))) rmSync(p); });
  prune(APP);
}

// Host files: no Jekyll processing on GitHub Pages; a branded 404; security headers where the host supports them.
write(".nojekyll", "");
// The 404 is served at any depth, so it finds the site's home itself: "/" on a custom domain or Cloudflare,
// "/<repo>/" on a GitHub Pages project site.
// The Halberd lockup (crest and wordmark), inlined from the brand kit so the 404 needs no other files
// at whatever depth it is served. Bone on the black ground, as in the site header and footer.
const MARK = readFileSync(join(ROOT, "brand-kit", "brand", "halberd-lockup-bone.svg"), "utf8").trim();
write("404.html", `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found: Halberd</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#f0f0ee;font:400 16px/26px "Helvetica Neue",Arial,sans-serif;text-align:center;padding:16px}
svg{max-width:min(378px,86vw);height:auto}h1{font:700 48px/46px Georgia,serif;margin:20px 0 8px}a{color:#f0f0ee}.tag{color:#9a9da1;margin:0 0 16px}</style></head>
<body><main>${MARK}<h1>Page not found</h1>
<p class="tag">Weekly health reports for the robots already in your factory.</p>
<p>That page doesn't exist. <a id="home" href="/">Go to the Halberd home page</a> or <a id="sample" href="/monitoring/sample-report.html">a sample health report</a>.</p></main>
<script>if (location.hostname.endsWith("github.io")) { const b = "/" + location.pathname.split("/")[1] + "/"; document.getElementById("home").href = b; document.getElementById("sample").href = b + "monitoring/sample-report.html"; }</script></body></html>\n`);
write("_headers", `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Content-Security-Policy: frame-ancestors 'none'\n  Strict-Transport-Security: max-age=31536000; includeSubDomains\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n`);

// Link previews and icons, added to every page at build time so the pages stay short. Previews need
// absolute URLs: set SITE_URL when the site moves to its own domain.
const SITE = (process.env.SITE_URL || "https://reynolm7-dev.github.io/robot-valuation/").replace(/\/?$/, "/");
const attr = s => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
// The photo library (tools/make-photos.py): pages hold placeholders, filled here with the image and its credit, so
// every credit is in the page itself and always matches site/img/photo/credits.js.
//   <img data-photo="slug" class="...">                 the photo, full width, with phone and desktop sizes
//   <p class="pcredit" data-photo="slug"></p>           its credit line
//   <div class="photoKit"></div>                        every photo with its credit and download (brand kit page)
const PHOTOS = (() => { const f = join(SRC, "img/photo/credits.js"); if (!existsSync(f)) return {};
  const list = JSON.parse(readFileSync(f, "utf8").replace(/^[\s\S]*?window\.ASSAY_PHOTOS = /, "").replace(/;\s*$/, ""));
  return Object.fromEntries(list.map(p => [p.slug, p])); })();
const photo = slug => { const p = PHOTOS[slug]; if (!p) throw new Error("No photo called " + slug + " in site/img/photo/credits.js"); return p; };
const creditHtml = p => `Photo: ${attr(p.author)}, ${p.licenseUrl ? `<a href="${attr(p.licenseUrl)}" rel="license noopener" target="_blank">${attr(p.license)}</a>` : attr(p.license)}, <a href="${attr(p.source)}" target="_blank" rel="noopener">source</a>, ${attr(p.changes)}`;
function fillPhotos(html, up) {
  html = html.replace(/<img data-photo="([\w-]+)"([^>]*)>/g, (_, slug, rest) => { const p = photo(slug);
    return `<img src="${up}${p.src}" srcset="${up}${p.small} 960w, ${up}${p.src} ${p.w}w" sizes="100vw" width="${p.w}" height="${p.h}" alt=""${rest} loading="lazy" decoding="async">`; });
  html = html.replace(/<p class="pcredit" data-photo="([\w-]+)"><\/p>/g, (_, slug) => `<p class="pcredit">${creditHtml(photo(slug))}</p>`);
  html = html.replace(/<div class="photoKit"><\/div>/, () => `<div class="kit photoKit">${Object.values(PHOTOS).map(p =>
    `<figure${p.shape === "tall" ? ' class="tall"' : ""}><img src="${up}${p.small}" alt="${attr(p.alt)}" width="960" height="${Math.round(960 * p.h / p.w)}" loading="lazy" decoding="async"><figcaption><b>${attr(p.use)}</b> <a href="${up}${p.src}" download>JPG, ${p.w} px</a><span>${creditHtml(p)}</span></figcaption></figure>`).join("")}</div>`);
  return html;
}

// The sample report: the demo factory's weekly report for Cell 2 (shoulder wearing, a spare to order), made by the same
// code as every real report, so the sample, the demo and the product can't drift apart.
{
  const { demoSite } = await import("../monitor/demo-site.mjs");
  const { weeklyReport, byRobot } = await import("../monitor/analyse.mjs");
  const { siteSettings } = await import("../monitor/shifts.mjs");
  const d = demoSite(), r = byRobot(d.hours, d.events).find(x => x.serial === "20235300102");
  const html = weeklyReport({ hours: r.hours, events: r.events, site: siteSettings(d.settings) })
    .replace(/<title>[^<]*<\/title>/, `<title>Sample weekly robot health report: Halberd</title>
<meta name="description" content="A sample weekly health report from Halberd, from the demo factory's mill-tending robot: a shoulder joint wearing, and when to order the spare.">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; base-uri 'none'; form-action 'none'">
<link rel="icon" href="../favicon.ico">`)
    .replace("<main>", `<main><p class="muted" style="margin-bottom:24px"><a href="../" style="color:inherit">Halberd home</a>. A sample from the demo factory, with simulated data. <a href="../app/?demo=1#/reports" style="color:inherit">Open the demo factory</a> or <a href="../#trial" style="color:inherit">start a free trial</a> to get one for your robot.</p>`);
  if (!html.includes('rel="icon"')) throw new Error("The sample report lost its icon link");
  write("monitoring/sample-report.html", html);
}

const pages = [];
const walkHtml = d => readdirSync(d).forEach(f => { const p = join(d, f); statSync(p).isDirectory() ? walkHtml(p) : extname(p) === ".html" && pages.push(p); });
walkHtml(OUT);
for (const f of pages) {
  const rel = f.slice(OUT.length + 1).replace(/\\/g, "/");
  if (rel === "404.html" || rel.startsWith("brand/")) continue;
  let html = readFileSync(f, "utf8");
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "Halberd";
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
  const up = "../".repeat(rel.split("/").length - 1);
  const url = SITE + rel.replace(/index\.html$/, "");
  // A link-preview card made for this page (tools/make-share-cards.cjs), or the general one
  const slug = rel === "index.html" ? "home" : rel.replace(/(\/index)?\.html$/, "").replace(/\//g, "-");
  const card = existsSync(join(OUT, "img/share", slug + ".jpg")) ? `img/share/${slug}.jpg` : "img/share.jpg";
  const tags = [
    !html.includes('property="og:title"') && `<meta property="og:title" content="${attr(title.replace(/: Halberd$/, ""))}">`,
    !html.includes('property="og:description"') && desc && `<meta property="og:description" content="${desc}">`,
    !html.includes('property="og:type"') && `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Halberd">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${SITE}${card}">`,
    `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${card === "img/share.jpg" ? "Halberd, the renaissance of manufacturing: Saint George on horseback in a factory hall of robot arms. Illustration made with AI." : attr(title.replace(/: Halberd$/, "")) + ", on Halberd"}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<link rel="icon" href="${up}img/favicon-32.png" sizes="32x32" type="image/png">`,
    `<link rel="icon" href="${up}img/favicon.svg" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="${up}img/apple-touch-icon.png">`,
    `<link rel="manifest" href="${up}site.webmanifest">`,
    `<meta name="theme-color" content="#000000">`,
    `<link rel="preconnect" href="https://fonts.googleapis.com">`, `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>`,
    `<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:wght@500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap">`,
  ].filter(Boolean).join("\n");
  html = fillPhotos(html, up);
  html = html.replace(/<link rel="icon"[^>]*>/, tags);   // the page's own icon link is replaced by the full set
  if (!html.includes('rel="apple-touch-icon"')) throw new Error("No icon link to anchor the preview tags in " + rel);
  writeFileSync(f, html);
}

// The brand kit: the whole built site plus the kit page, in its own folder; then out of the published site.
rmSync(KIT, { recursive: true, force: true });
cpSync(OUT, KIT, { recursive: true });
rmSync(join(OUT, "press"), { recursive: true, force: true });
for (const f of KIT_FILES) rmSync(join(OUT, "brand", f), { recursive: true, force: true });
pages.splice(pages.findIndex(f => f.endsWith(join("press", "index.html"))), 1);

// Search engines: what to crawl, and every public page. Sign-in, account and checkout pages are left out.
const PRIVATE = /^$/;   // every page is public
const listed = pages.map(f => f.slice(OUT.length + 1).replace(/\\/g, "/"))
  .filter(rel => rel !== "404.html" && !rel.startsWith("brand/") && !PRIVATE.test(rel) && !/<meta name="robots" content="noindex/.test(readFileSync(join(OUT, rel), "utf8")))
  .sort();
const today = new Date().toISOString().slice(0, 10);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  listed.map(rel => `  <url><loc>${SITE}${rel.replace(/index\.html$/, "")}</loc><lastmod>${today}</lastmod></url>`).join("\n") + `\n</urlset>\n`);
write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);

// Cache busting: every local stylesheet and script link gets ?v=<hash of the file>, so a browser holding an old copy
// (GitHub Pages lets browsers keep files for 10 minutes) fetches the new one as soon as a deploy changes it.
{
  const { createHash } = await import("node:crypto");
  const all = [];
  const walkAll = d => readdirSync(d).forEach(f => statSync(join(d, f)).isDirectory() ? walkAll(join(d, f)) : all.push(join(d, f)));
  walkAll(OUT);
  for (const f of all.filter(f => extname(f) === ".html" && !f.endsWith("404.html"))) {
    const html = readFileSync(f, "utf8").replace(/((?:href|src)=")([^"?#:]+\.(?:css|js))"/g, (m, a, url) => {
      const target = resolve(dirname(f), url);
      if (!target.startsWith(OUT) || !existsSync(target) || url.includes("chunks/")) return m;   // chunk names carry their own hash
      return `${a}${url}?v=${createHash("sha256").update(readFileSync(target)).digest("hex").slice(0, 8)}"`;
    });
    writeFileSync(f, html);
  }
}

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
