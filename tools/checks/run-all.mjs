// Runs every site check against the built site in dist/, served on a local port.
// Run from the repo root after `npm run build`: node tools/checks/run-all.mjs
// Needs Playwright with Chromium (CI installs it; see .github/workflows/pages.yml).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { gzipSync } from "node:zlib";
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
    const type = TYPES[path.extname(file)] || "application/octet-stream", headers = { "content-type": type };
    // Compressed as GitHub Pages serves it, so the performance budgets see real transfer sizes.
    if (/text|javascript|json|svg|xml/.test(type) && /gzip/.test(req.headers["accept-encoding"] || "")) { body = gzipSync(body); headers["content-encoding"] = "gzip"; }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/html" }).end(await readFile(path.join(DIST, "404.html")).catch(() => "Not found"));
  }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const CHECKS = [
  ["every page, both widths, both themes", ["tools/checks/sweep.cjs", BASE]],
  ["Factory Workspace create, edit and save", ["tools/checks/factory-workspace.cjs", BASE]],
  ["performance budgets on the demo overview", ["tools/checks/budgets.cjs", BASE]],
  ["brand kit on every page (fails a page under 85, On brand)", ["tools/checks/brand-sweep.cjs", BASE, "--fail-under", "85"]],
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
