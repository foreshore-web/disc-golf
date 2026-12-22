// Local server: static files from public/, everything else through the same handler Vercel runs.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import handler from './lib/app.js';

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const root = path.resolve('public');
const port = process.env.PORT || 3000;
createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const file = path.join(root, pathname === '/admin' ? 'admin/index.html' : pathname);
  if (req.method === 'GET' && file.startsWith(root + path.sep) && path.extname(file)) {
    try {
      const data = await readFile(file);
      return res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
    } catch {}
  }
  handler(req, res);
}).listen(port, '127.0.0.1', () => console.log(`Site  http://localhost:${port}\nAdmin http://localhost:${port}/admin`));
