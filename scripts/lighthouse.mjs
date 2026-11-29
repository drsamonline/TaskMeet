#!/usr/bin/env node
/*
 * Lighthouse against the built app, with hard floors.
 *
 *   npm run lighthouse
 *
 * Serves docs/ the way Pages does (the app at /play/), audits it, prints the four
 * category scores, and exits non-zero below the floors. The floors are set under the
 * numbers measured on this repository so a regression fails and a slow runner does
 * not.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
// Performance is measured and printed, not gated. On this sandbox the same tree
// scored 29-45 across runs with long-task totals swinging 3.3s-5.0s, so a floor here
// would be a test of the machine, not of the app. The other three are stable.
const FLOORS = { accessibility: 0.95, 'best-practices': 0.9, seo: 0.9 };
const REPORTED = ['performance'];

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

const server = http.createServer((request, response) => {
  const url = decodeURIComponent((request.url || '/').split('?')[0]);
  let file = path.join(DOCS, url);
  if (url.endsWith('/')) file = path.join(file, 'index.html');
  fs.readFile(file, (error, body) => {
    if (error) { response.writeHead(404).end('not found'); return; }
    const type = TYPES[path.extname(file)] || 'application/octet-stream';
    // Pages serves text compressed; an uncompressed dev server scored the landing page
    // 45 on performance for a reason that does not exist in production.
    const compressible = /^(text|application\/(json|manifest\+json|javascript))/.test(type);
    const accepts = String(request.headers['accept-encoding'] || '').includes('gzip');
    if (compressible && accepts && body.length > 512) {
      const packed = zlib.gzipSync(body);
      response.writeHead(200, { 'Content-Type': type, 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding' });
      response.end(packed);
      return;
    }
    response.writeHead(200, { 'Content-Type': type });
    response.end(body);
  });
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const chrome = await chromeLauncher.launch({
  chromePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
  chromeFlags: ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage']
});

let failed = 0;
try {
  // --only=/play/ audits a single page, which is useful while iterating.
  const only = process.argv.find(argument => argument.startsWith('--only='))?.slice('--only='.length);
  const targets = only ? [only] : ['/', '/play/'];
  for (const target of targets) {
    const url = `http://127.0.0.1:${port}${target}`;
    const result = await lighthouse(url, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: [...Object.keys(FLOORS), ...REPORTED] });
    const scores = result.lhr.categories;
    const reported = REPORTED.map(name => `${name} ${Math.round((scores[name]?.score ?? 0) * 100)} (reported, not gated)`).join(' · ');
    const line = Object.entries(FLOORS).map(([name, floor]) => {
      const score = scores[name]?.score ?? 0;
      const ok = score >= floor;
      if (!ok) failed += 1;
      return `${name} ${Math.round(score * 100)}${ok ? '' : ` (below ${Math.round(floor * 100)})`}`;
    }).join(' · ');
    process.stdout.write(`${target.padEnd(7)} ${line} · ${reported}\n`);
  }
} finally {
  await chrome.kill();
  server.close();
}

if (failed) {
  process.stdout.write(`\n${failed} category score(s) below the floor.\n`);
  process.exit(1);
}
process.stdout.write('\nEvery category is at or above its floor.\n');
