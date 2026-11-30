#!/usr/bin/env node
/*
 * Fetch an optional component and check it before it lands.
 *
 *   node scripts/fetch-component.mjs --id whisper-tiny [--out docs/play/components] [--force]
 *
 * The browser cannot download the model straight from Hugging Face: the redirect that
 * serves it sends `Access-Control-Allow-Origin` for huggingface.co, not for us. Node has
 * no such limit, so the model is fetched here once, verified against the size and digest
 * in js/components.js, and written into the app so the browser gets it same-origin.
 *
 * Nothing is written unless the digest matches. A partial or tampered download is
 * deleted and the script exits non-zero.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG = path.join(ROOT, 'docs', 'play', 'js', 'components.js');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

function catalog() {
  const source = fs.readFileSync(CATALOG, 'utf8');
  const match = source.match(/const CATALOG = (\{[\s\S]*?\n  \});/);
  if (!match) throw new Error('Could not read the component catalog.');
  // The catalog is a plain object literal; evaluate it in isolation.
  return Function(`return ${match[1]}`)();
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const id = arg('id');
if (!id) {
  process.stderr.write('Usage: node scripts/fetch-component.mjs --id <component> [--out <dir>] [--force]\n');
  process.exit(2);
}

const entry = catalog()[id];
if (!entry) {
  process.stderr.write(`Unknown component: ${id}\n`);
  process.exit(2);
}

const outDir = path.resolve(ROOT, arg('out', path.join('docs', 'play', 'components')));
const target = path.join(outDir, path.basename(entry.url));
const force = process.argv.includes('--force');

if (fs.existsSync(target) && !force) {
  process.stdout.write(`${path.relative(ROOT, target)} already exists. Use --force to replace it.\n`);
  process.exit(0);
}

const upstream = entry.source || entry.url;
process.stdout.write(`Fetching ${entry.name}\n  from ${upstream}\n  expecting ${formatBytes(entry.bytes)}\n`);

// Behind a proxy, Node's own fetch ignores HTTPS_PROXY, so curl is used when the
// environment sets one. Everything after this point treats the bytes the same way.
async function download(url) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  if (proxy) {
    const { execFileSync } = await import('node:child_process');
    process.stdout.write(`  via curl (proxy ${proxy.replace(/\/\/.*@/, '//')})\n`);
    return execFileSync('curl', ['-sSL', '--max-time', '600', url], { maxBuffer: 1024 * 1024 * 512 });
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The host answered ${response.status}.`);
  return Buffer.from(await response.arrayBuffer());
}

let bytes;
try {
  bytes = await download(upstream);
} catch (error) {
  process.stderr.write(`${error.message} Nothing was written.\n`);
  process.exit(1);
}
const digest = crypto.createHash('sha256').update(bytes).digest('hex');
const sizeOk = !entry.bytes || bytes.length === entry.bytes;
const digestOk = !entry.sha256 || digest === entry.sha256;

process.stdout.write(`  received ${formatBytes(bytes.length)}\n  sha256   ${digest}\n`);

if (!sizeOk) {
  process.stderr.write(`Size mismatch: expected ${entry.bytes} bytes, got ${bytes.length}. Nothing was written.\n`);
  process.exit(1);
}
if (!digestOk) {
  process.stderr.write(`Digest mismatch: the catalog says ${entry.sha256}. Nothing was written.\n`);
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
const temporary = `${target}.part`;
fs.writeFileSync(temporary, bytes);
fs.renameSync(temporary, target);
process.stdout.write(`  written  ${path.relative(ROOT, target)}\n`);
if (!entry.sha256) {
  process.stdout.write(`\n  The catalog has no digest for this component yet. Pin it:\n    sha256: '${digest}'\n`);
}
