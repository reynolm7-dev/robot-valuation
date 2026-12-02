// Local development server: serves the static site and POST /api/parse-task.
//   ANTHROPIC_API_KEY=... npm run dev    then open http://localhost:3000/marketplace/
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleParseTask } from "./parse-task.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 3000;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".csv": "text/csv", ".md": "text/markdown; charset=utf-8", ".pdf": "application/pdf", ".png": "image/png" };

export function createServer({ client } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === "/api/parse-task") {
      const chunks = []; for await (const c of req) chunks.push(c);
      const request = new Request(url, { method: req.method, headers: req.headers, body: req.method === "POST" ? Buffer.concat(chunks) : undefined });
      const response = await handleParseTask(request, { client, ip: req.socket.remoteAddress });
      res.writeHead(response.status, { "content-type": "application/json" });
      return res.end(await response.text());
    }
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = path.resolve(root, "." + p);
    if (!file.startsWith(root + path.sep) || file.includes(`${path.sep}node_modules${path.sep}`) || path.basename(file).startsWith(".")) { res.writeHead(404); return res.end("Not found"); }
    try {
      const data = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    } catch { res.writeHead(404); res.end("Not found"); }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(PORT, () => console.log(`Robot Marketplace: http://localhost:${PORT}/marketplace/`));
}
