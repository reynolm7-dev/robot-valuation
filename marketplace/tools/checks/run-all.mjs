// Runs every site check against the built site in dist/, served on a local port.
// Run from the repo root after `npm run build`: node tools/checks/run-all.mjs
// Needs Playwright with Chromium (CI installs it; see .github/workflows/pages.yml).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const DIST = path.resolve("dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
  ".pdf": "application/pdf", ".txt": "text/plain", ".xml": "application/xml", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2" };

const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = path.join(DIST, p);
  if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
  try { if ((await stat(file)).isDirectory()) file = path.join(file, "index.html"); } catch {}
  try {
    let body = await readFile(file);
    // Checks never touch the real Supabase project: they'd fill its tables with test rows. Pages see accounts as off,
    // and accounts.cjs swaps in its own mock.
    if (p.endsWith("/assets/config.js")) body = body.toString().replace(/(supabaseUrl|supabaseAnonKey): "[^"]*"/g, '$1: ""');
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/html" }).end(await readFile(path.join(DIST, "404.html")).catch(() => "Not found"));
  }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const CHECKS = [
  ["quick price check matches the desk", ["tools/checks/quick-value.cjs"]],
  ["every page, both widths, both themes", ["tools/checks/sweep.cjs", BASE]],
  ["valuation desk", ["tools/checks/desk.cjs", BASE]],
  ["sell form", ["tools/checks/sell-intake.cjs", BASE]],
  ["listings from the sheet", ["tools/checks/sheet-listings.cjs", BASE]],
  ["accounts, checkout and leads", ["tools/checks/accounts.cjs", BASE]],
];
const failed = [];
for (const [name, args] of CHECKS) {
  console.log(`\n== ${name}`);
  const code = await new Promise(r => spawn(process.execPath, args, { stdio: "inherit" }).on("exit", r));
  if (code !== 0) failed.push(name);
}
server.close();
console.log(failed.length ? `\nFailed: ${failed.join(", ")}` : "\nAll site checks passed");
process.exit(failed.length ? 1 : 0);
