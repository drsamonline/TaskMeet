#!/usr/bin/env node
/*
 * Local static server for the app.
 *
 *   npm run serve            # http://127.0.0.1:8080/play/
 *
 * Serves docs/ at the origin root so /play/ behaves the way GitHub Pages serves
 * it at /TaskMeet/play/. Opening index.html over file:// works too, but the
 * service worker needs http, so offline caching can only be tried this way.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const PORT = Number(process.env.PORT || 8080);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.ics': 'text/calendar; charset=utf-8', '.txt': 'text/plain; charset=utf-8'
};

http.createServer((request, response) => {
  const url = decodeURIComponent((request.url || '/').split('?')[0]);
  let file = path.join(DOCS, url);
  if (!file.startsWith(DOCS)) { response.writeHead(403).end('forbidden'); return; }
  if (url.endsWith('/')) file = path.join(file, 'index.html');
  fs.readFile(file, (error, body) => {
    if (error) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    response.end(body);
  });
}).listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`TaskMeet · http://127.0.0.1:${PORT}/  (app at /play/)\n`);
});
