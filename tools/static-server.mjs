// Dependency-free static server for previewing public/ without wrangler.
// The /api/chat function is NOT served here; use `npm run dev` (wrangler) for that.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const port = Number(process.env.PORT) || 8788;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    // localhost is never production: mirror functions/robots.txt.js and block indexing
    if (url.pathname === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' });
      return res.end('User-agent: *\nDisallow: /\n');
    }
    if (url.pathname.startsWith('/api/')) {
      res.writeHead(503, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Chat is not configured in the static preview. Run `npm run dev` to serve the function.' }));
    }
    let p = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
    if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
    const st = await stat(p).catch(() => null);
    if (st?.isDirectory()) p = path.join(p, 'index.html');
    // single-page app: paths without a known file extension (/salary/3.5-lakh too) fall back to index.html, as Pages does
    else if (!st && !types[path.extname(p)]) p = path.join(root, 'index.html');
    let body = await readFile(p);
    const headers = { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };
    // text is compressed, as the live site's is, so load timings measured here are comparable
    if (/^(text|application\/(json|xml|manifest))|svg/.test(headers['content-type']) && /\bbr\b/.test(req.headers['accept-encoding'] || '')) { body = brotliCompressSync(body); headers['content-encoding'] = 'br'; }
    res.writeHead(200, headers);
    res.end(body);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}).listen(port, () => console.log(`Static preview at http://localhost:${port}`));
