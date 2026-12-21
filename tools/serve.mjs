// Serves the built site (dist/) on this computer the way GitHub Pages does: gzip, 404.html for a missing page, and the
// site at its live path as well as at the root, because the 404 page's links carry that path.
//   npm run dev                       build, then http://localhost:8130/
//   node tools/serve.mjs [port]       serve what is already in dist/
// The checks in tools/checks/run-all.mjs use the same server.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.pdf': 'application/pdf', '.txt': 'text/plain', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
// Where the site lives on its host: "/robot-valuation/", or "/" once SITE_URL is a domain of its own.
export const siteBase = (url = process.env.SITE_URL || 'https://reynolm7-dev.github.io/robot-valuation/') => new URL(url).pathname.replace(/\/?$/, '/');

export async function serve(port = 0, { dist = DIST, base = siteBase() } = {}) {
  const server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (base !== '/' && p.startsWith(base)) p = '/' + p.slice(base.length);
    let file = path.join(dist, p);
    if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
    const send = (status, body, type) => {
      const headers = { 'content-type': type };
      // Compressed as the host serves it, so the performance budgets see real transfer sizes.
      if (/text|javascript|json|svg|xml/.test(type) && /gzip/.test(req.headers['accept-encoding'] || '')) { body = gzipSync(body); headers['content-encoding'] = 'gzip'; }
      res.writeHead(status, headers).end(body);
    };
    try {
      if ((await stat(file)).isDirectory()) {
        // GitHub Pages sends /robots to /robots/, so the page's own links resolve.
        if (!p.endsWith('/')) { res.writeHead(301, { location: new URL(req.url, 'http://x').pathname + '/' + new URL(req.url, 'http://x').search }).end(); return; }
        file = path.join(file, 'index.html');
      }
      send(200, await readFile(file), TYPES[path.extname(file)] || 'application/octet-stream');
    } catch { send(404, await readFile(path.join(dist, '404.html')).catch(() => 'Not found'), TYPES['.html']); }
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve(+process.argv[2] || 8130);
  console.log(`Serving dist/ at ${url} (and at ${url.replace(/\/$/, '')}${siteBase()}). Ctrl+C stops it.`);
}
