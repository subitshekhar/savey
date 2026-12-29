// Runs the app and its voice server on this Mac only: npm start, then http://localhost:4173
// What was heard and how the model read it is printed here, to help with testing.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { handle } from './lib/savey.js';
import { handleExtract } from './lib/extract.js';
import { handleInsight } from './lib/insight.js';

try {
  for (const line of readFileSync(new URL('.env', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(["']?)(.*?)\2\s*$/);
    if (m) process.env[m[1]] ||= m[3];
  }
} catch { /* no .env: rely on the environment */ }

const port = Number(process.env.PORT || 4173);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', csv: 'text/csv' };
const HOSTS = [`localhost:${port}`, `127.0.0.1:${port}`];

createServer(async (req, res) => {
  // The Host and Origin checks stop other web pages from spending your Sarvam credit
  if (!HOSTS.includes(req.headers.host) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) return res.writeHead(403).end();
  const path = req.url.split('?')[0];
  if (['/api/log', '/api/extract', '/api/insight'].includes(path)) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4_500_000) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    const request = new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined });
    const response = path === '/api/extract' ? await handleExtract(request)
      : path === '/api/insight' ? await handleInsight(request)
      : await handle(request, process.env, fetch, text => console.log(`${new Date().toISOString()}\n${text}\n`));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    return res.end(Buffer.from(await response.arrayBuffer()));
  }
  // Only the app's own top-level files: never .env, .git, lib or the server itself
  const file = path === '/' ? 'index.html' : path.slice(1);
  const ext = file.match(/^[\w-]+\.(\w+)$/)?.[1];
  if (req.method !== 'GET' || !TYPES[ext] || file === 'dev.js') return res.writeHead(404).end();
  try {
    const body = readFileSync(new URL(file, import.meta.url));
    res.writeHead(200, { 'content-type': TYPES[ext], 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404).end(); }
}).listen(port, '127.0.0.1', () => console.log(`Savey on http://localhost:${port}`));
