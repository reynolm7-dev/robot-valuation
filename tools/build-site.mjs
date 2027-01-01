// Builds the public website into dist/. site/ already has the live layout; this copies it, puts each public page into the
// shared frame, works out the figures the pages show, bundles the app, and checks every page and link before it finishes.
//   /                                home page
//   /how-it-works/ /robots/ /connections/ /trial/ /about/
//   /monitoring/sample-report.html   a sample weekly report, made by the product's own code
//   /privacy.html /terms.html /404.html
//   /app/                            the app and its demo factories
// Only site/ is published: data/, docs/, offer/, server code and tools stay out, and so does anything in site/ whose name
// starts with _ (the frame and its parts) or ends in .md. How to add a page: site/README.md.
// The brand kit (brand-kit/) is built beside the site into dist-brand-kit/ and never published.
// Run: node tools/build-site.mjs   (needs `npm ci` for esbuild; works for GitHub Pages, Cloudflare Pages or Netlify)
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, join, dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transform } from "esbuild";
import { menuNames } from "./page-names.mjs";
import { baseLinks, brokenAnchors, checkPage, composePage, esc, mailto, readPage, relativeLinks } from "./compose-site.mjs";
import { briefing, cellStops, chartHtml, checksHtml, gripStory, gripWords, jobsHtml, sampleReport, stopsHtml, tableHtml } from "./site-figures.mjs";
import { siteBase } from "./serve.mjs";
import { ART, chainHtml } from "../site/app/connect-art.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "site"), DIR = process.env.HALBERD_OUT || "dist", OUT = join(ROOT, DIR), KIT = join(ROOT, `${DIR}-brand-kit`);   // HALBERD_OUT: a check that builds the site its own way
if (!/^dist[a-z-]*$/.test(DIR)) throw new Error("HALBERD_OUT is a folder of this repo whose name starts with dist");
const MINIFY = !process.env.NO_MINIFY;
// Previews and the sitemap need the full address: set SITE_URL when the site moves to its own domain.
const SITE = (process.env.SITE_URL || "https://reynolm7-dev.github.io/robot-valuation/").replace(/\/?$/, "/");
rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true, filter: s => !s.endsWith(".md") && !basename(s).startsWith("_") });
const read = f => readFileSync(f, "utf8");
const write = (rel, text) => { mkdirSync(dirname(join(OUT, rel)), { recursive: true }); writeFileSync(join(OUT, rel), text); };
const filesIn = (dir, out = []) => { for (const f of readdirSync(dir)) { const p = join(dir, f); statSync(p).isDirectory() ? filesIn(p, out) : out.push(p); } return out; };

// The app runs the same analysis code as the monitor (monitor/*.mjs, pure modules with no Node imports at load), so
// the browser and the weekly report can't disagree. Copied as .js, which every host serves as JavaScript.
const ENGINE = ['business', 'say', 'sim', 'factnotes', "rules", "render", "shifts", "wear", "stops", "energy", "risk", "analyse", "line", "parts", "service-record", "sha256", "demo-site", 'insights', 'machines', 'timeline', 'automations', 'scorecard', 'money', 'fixes', 'notes', 'fleet', 'fleetview', 'costs', 'intel', 'planner', 'schedule', 'dayone', 'anomaly', 'explain', 'economics', 'ask', 'metrics', 'model', 'connections', 'work', 'inbox', 'nextstep', 'turns', 'brief', 'stations', 'layout', 'issues', 'planmodel', 'workspace', 'episodes', 'ledger', 'trace', 'tracechart', 'steps', 'george', 'george-phrases', 'why'];
// Newer modules say so themselves: a first line of "// app engine" puts them in the app.
for (const f of readdirSync(join(ROOT, "monitor"))) if (/^[a-z-]+\.mjs$/.test(f) && readFileSync(join(ROOT, "monitor", f), "utf8").startsWith("// app engine")) ENGINE.push(f.slice(0, -4));
// Whether real sites can keep the newer pages' records. Turn it on once supabase/records.sql has been run on the live database.
const KEEPS = process.env.HALBERD_KEEPS === "1";
// The register of machines (supabase/register.sql) is on that database, so it is on. HALBERD_REGISTER=0 builds the app without it.
const REGISTER = process.env.HALBERD_REGISTER !== "0";
// Answers, tasks and repairs in rows of their own (supabase/work.sql), and what each role may do (team.sql). HALBERD_TEAM=0 builds the app
// for a database without them, as after supabase/undo-work.sql.
const TEAM = process.env.HALBERD_TEAM !== "0";
// The four workspaces (site/app/workspaces.js) instead of the five menu sections. HALBERD_WORKSPACES=0 builds the app with those sections.
const WORKSPACES = process.env.HALBERD_WORKSPACES !== "0";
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
  const APP = join(OUT, "app"), ENTRIES = ["app.js", "replay.js", "shared.js"];
  // With the workspaces on, the code every page shares would be one file over the size limit, so the to-do rows are a file of their own (one more request, 13 KB less in the largest file).
  const APART = WORKSPACES ? ["work-page.js"] : [];
  if (WORKSPACES) for (const dir of [APP, join(APP, "engine")]) for (const f of readdirSync(dir).filter(f => f.endsWith(".js"))) writeFileSync(join(dir, f), menuNames(readFileSync(join(dir, f), "utf8")));
  const res = await build({ metafile: true, entryPoints: [...ENTRIES, ...APART].map(f => join(APP, f)), bundle: true, splitting: true, format: "esm", minify: MINIFY,
    define: { __KEEPS__: String(KEEPS), __REGISTER__: String(REGISTER), __TEAM__: String(TEAM), __WORKSPACES__: String(WORKSPACES) },
    target: "es2022", external: ["node:*"], outdir: APP, allowOverwrite: true, entryNames: "[name]", chunkNames: "chunks/[name]-[hash]", logLevel: "warning" });
  if (process.env.BUNDLE_META) writeFileSync(process.env.BUNDLE_META, JSON.stringify(res.metafile));   // for size analysis
  // The chunks each page needs at start are named in its HTML with modulepreload, so the browser fetches them alongside
  // the entry instead of after it.
  for (const [entry, html] of [["app.js", "index.html"], ["replay.js", "replay.html"], ["shared.js", "shared.html"]]) {
    const out = res.metafile.outputs[`${DIR}/app/${entry}`];
    const pre = out.imports.filter(i => i.kind === "import-statement").map(i => `<link rel="modulepreload" href="${i.path.replace(`${DIR}/app/`, "")}">`).join("\n");
    const f = join(APP, html), text = readFileSync(f, "utf8"), tag = `<script type="module" src="${entry}"></script>`;
    if (!text.includes(tag)) throw new Error(`app/${html} no longer loads ${entry} as expected`);
    writeFileSync(f, text.replace(tag, `${pre}\n${tag}`));
  }
  // The app's stylesheets are minified too (the CSS budget in doc 24 §7); nothing is lowered for older browsers.
  for (const f of readdirSync(APP).filter(f => f.endsWith(".css")))
    writeFileSync(join(APP, f), (await transform(readFileSync(join(APP, f), "utf8"), { loader: "css", minify: MINIFY })).code);
  const keep = new Set([...ENTRIES, ...APART.map(f => f.split("/").at(-1)), "menu.js"]);
  const prune = d => readdirSync(d).forEach(f => { const p = join(d, f);
    if (statSync(p).isDirectory()) { if (f !== "chunks") { prune(p); if (!readdirSync(p).length) rmSync(p, { recursive: true }); } }
    else if (extname(f) === ".js" && !(d === APP && keep.has(f))) rmSync(p); });
  prune(APP);
}

// The public pages' styles. site.css brings the brand's fonts and tokens in with it (@import of brand/assay.css), so a
// page waits for one file. The app links to brand/assay.css itself, so that file stays too.
const CSS_FOR = ["chrome110", "safari15.4", "firefox110"];
for (const f of readdirSync(join(SRC, "assets")).filter(f => f.endsWith(".css")))
  await build({ entryPoints: [join(SRC, "assets", f)], bundle: true, external: ["*.woff2", "../img/*"], minify: MINIFY, target: CSS_FOR, outfile: join(OUT, "assets", f), allowOverwrite: true, logLevel: "warning" });

// Link previews and icons for every page. title and description are the page's own; share is a shorter title for the card.
const png = (href, size) => `<link rel="icon" href="${href}" sizes="${size}x${size}" type="image/png">`;
function headTags(rel, { title, description, share }, { preview = true } = {}) {
  const icons = [png("/img/favicon-32.png", 32), `<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">`, `<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">`,
    `<link rel="manifest" href="/site.webmanifest">`, `<meta name="theme-color" content="#f4ecdb">`];
  if (!preview) return icons.join("\n");
  const url = SITE + rel.replace(/(^|\/)index\.html$/, "$1"), name = share || title.replace(/: Halberd$/, "");
  // A card made for this page (tools/make-share-cards.cjs), or the general one.
  const slug = rel.replace(/(\/index)?\.html$/, "").replace(/\//g, "-"), own = existsSync(join(SRC, "img/share", slug + ".jpg")), card = own ? `img/share/${slug}.jpg` : "img/share.jpg";
  return [`<link rel="canonical" href="${url}">`,
    `<meta property="og:title" content="${esc(name)}">`, `<meta property="og:description" content="${esc(description)}">`, `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Halberd">`, `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${SITE}${card}">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${own ? `${esc(name)}, on Halberd` : "Halberd: know which robot needs you, and why. The demo factory's floor, seen from above."}">`,
    `<meta name="twitter:card" content="summary_large_image">`, ...icons].join("\n");
}

// What the pages share: the frame, the menu and footer words, the figures from the demo factory, and the drawn parts.
const site = JSON.parse(read(join(SRC, "_site.json"))), layout = read(join(SRC, "_layout.html"));
const grip = gripStory(), brief = briefing(), cell = cellStops(), report = sampleReport();
const values = { contact: site.contact, mail: Object.fromEntries(Object.entries(site.mail).map(([k, m]) => [k, mailto(site.contact, m)])),
  site: SITE, build: { year: new Date().getUTCFullYear() }, briefing: brief, cell, grip: gripWords(grip) };
const parts = { ...Object.fromEntries(readdirSync(join(SRC, "_parts")).map(f => [f.replace(/\.html$/, ""), read(join(SRC, "_parts", f))])),
  jobs: jobsHtml(brief), "cell-stops": stopsHtml(cell), "grip-chart": chartHtml(grip), "grip-table": tableHtml(grip), checks: checksHtml(), chain: chainHtml(), report: report.html,
  // The connection drawings one at a time, for a page that lays them out its own way: <!--part art-pc-->.
  ...Object.fromEntries(Object.entries(ART).map(([name, svg]) => [`art-${name}`, svg])) };
write("assets/report.css", (await transform(report.css, { loader: "css", minify: MINIFY, target: CSS_FOR })).code);

// Every page file that opens with <!--page goes into the frame. The app's pages have frames of their own and only get the tags.
const composed = new Map(), problems = [];
const compose = (rel, text) => { const { settings } = readPage(text, rel); return composePage({ file: rel, text, layout, site, values, parts, tags: headTags(rel, settings, { preview: !/noindex/.test(settings.robots || "") }) }); };
for (const f of filesIn(OUT).filter(f => extname(f) === ".html")) {
  const rel = f.slice(OUT.length + 1).replace(/\\/g, "/"), text = read(f);
  if (/^\s*<!--page\b/.test(text)) {
    const html = compose(rel, text);
    problems.push(...checkPage(html, rel, { banned: site.banned }));
    composed.set(rel, relativeLinks(html, rel));
    // The 404 is served at any depth, so its links start at the site's live path.
    writeFileSync(f, rel === "404.html" ? baseLinks(html, siteBase(SITE)) : composed.get(rel));
  } else {
    if (!rel.startsWith("app/")) throw new Error(`site/${rel} doesn't open with a <!--page … --> comment, so it has no frame`);
    if (!/<link rel="icon"[^>]*>/.test(text)) throw new Error("No icon link to anchor the preview tags in " + rel);
    const title = text.match(/<title>([^<]*)<\/title>/)?.[1] || "Halberd", description = text.match(/<meta name="description" content="([^"]*)"/)?.[1] || "";
    writeFileSync(f, text.replace(/<link rel="icon"[^>]*>/, relativeLinks(headTags(rel, { title, description }), rel)));
  }
}
problems.push(...brokenAnchors(composed));

// Host files: no Jekyll processing on GitHub Pages; security headers where the host supports them.
write(".nojekyll", "");
write("_headers", `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Content-Security-Policy: frame-ancestors 'none'\n  Strict-Transport-Security: max-age=31536000; includeSubDomains\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n`);

// Search engines: what to crawl, and every page that doesn't ask to be left out.
const listed = filesIn(OUT).filter(f => extname(f) === ".html" && !/<meta name="robots" content="noindex/.test(read(f))).map(f => f.slice(OUT.length + 1).replace(/\\/g, "/")).sort();
const today = new Date().toISOString().slice(0, 10);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  listed.map(rel => `  <url><loc>${SITE}${rel.replace(/(^|\/)index\.html$/, "$1")}</loc><lastmod>${today}</lastmod></url>`).join("\n") + `\n</urlset>\n`);
write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);

// Finishing a folder of pages. Every local stylesheet and script link gets ?v=<hash of the file>, so a browser holding an
// old copy (GitHub Pages lets browsers keep files for 10 minutes) fetches the new one as soon as a deploy changes it.
// Then every local link and asset has to resolve to a file, which catches moved pages and typos.
function finish(dir, pages) {
  const base = siteBase(SITE), broken = [];
  const local = (f, url) => { const path = url.split(/[?#]/)[0]; return path.startsWith("/") ? join(dir, path.startsWith(base) ? path.slice(base.length) : path) : resolve(dirname(f), path || "."); };
  for (const f of pages) {
    const html = read(f).replace(/((?:href|src)=")([^"?#:]+\.(?:css|js))"/g, (m, a, url) => {
      const target = local(f, url);
      if (!target.startsWith(dir) || !existsSync(target) || url.includes("chunks/")) return m;   // chunk names carry their own hash
      return `${a}${url}?v=${createHash("sha256").update(readFileSync(target)).digest("hex").slice(0, 8)}"`;
    });
    writeFileSync(f, html);
    const rel = f.slice(dir.length + 1), urls = [...html.matchAll(/(?:href|src|action)="([^"]+)"/g)].map(m => m[1]);
    for (const [, set] of html.matchAll(/srcset="([^"]+)"/g)) urls.push(...set.split(",").map(x => x.trim().split(/\s+/)[0]));
    for (const url of urls) {
      if (/^(https?:|mailto:|data:|#|\$\{)/.test(url) || url.includes("${")) continue;
      let target = local(f, url);
      if (!target.startsWith(dir)) { broken.push(`${rel}: ${url} (outside the site)`); continue; }
      if (existsSync(target) && statSync(target).isDirectory()) target = join(target, "index.html");
      if (!existsSync(target)) broken.push(`${rel}: ${url} (no such file)`);
    }
  }
  return broken;
}

// The photo library (tools/make-photos.py) for the brand kit page: every photo with its credit and download, so a credit
// always matches site/img/photo/credits.js.
function photoKit() {
  const list = JSON.parse(read(join(SRC, "img/photo/credits.js")).replace(/^[\s\S]*?window\.ASSAY_PHOTOS = /, "").replace(/;\s*$/, ""));
  const credit = p => `Photo: ${esc(p.author)}, ${p.licenseUrl ? `<a href="${esc(p.licenseUrl)}" rel="license noopener">${esc(p.license)}</a>` : esc(p.license)}, <a href="${esc(p.source)}" rel="noopener">source</a>, ${esc(p.changes)}`;
  return list.map(p => `<figure><img src="/${p.small}" alt="${esc(p.alt)}" width="960" height="${Math.round(960 * p.h / p.w)}" loading="lazy" decoding="async"><figcaption><b>${esc(p.use)}</b> <a href="/${p.src}" download>JPG, ${p.w} px</a><span>${credit(p)}</span></figcaption></figure>`).join("\n");
}

// The brand kit: the whole built site plus the kit page and its files, in a folder of its own.
rmSync(KIT, { recursive: true, force: true });
cpSync(OUT, KIT, { recursive: true });
cpSync(join(ROOT, "brand-kit", "brand"), join(KIT, "brand"), { recursive: true });
parts.photos = photoKit();
{
  const rel = "press/index.html", html = compose(rel, read(join(ROOT, "brand-kit", "press.html")));
  problems.push(...checkPage(html, rel, { banned: site.banned }));
  writeFileSync(join(KIT, "assets/kit.css"), (await transform(read(join(ROOT, "brand-kit", "kit.css")), { loader: "css", minify: MINIFY, target: CSS_FOR })).code);
  mkdirSync(join(KIT, "press"), { recursive: true });
  writeFileSync(join(KIT, rel), relativeLinks(html, rel));
}

const html = dir => filesIn(dir).filter(f => extname(f) === ".html");
problems.push(...finish(OUT, html(OUT)), ...finish(KIT, [join(KIT, "press/index.html")]));
if (problems.length) { console.error(`The site isn't ready:\n  ${problems.join("\n  ")}`); process.exit(1); }
console.log(`Built dist/ with ${filesIn(OUT).length} files: ${composed.size} pages in the site's frame, all links resolve.`);
