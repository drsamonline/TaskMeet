#!/usr/bin/env node
/*
 * Build the app package: dist/taskmeet-app-<version>.zip
 *
 *   npm run pack
 *
 * The release workflow runs this and attaches the result to the tag, so a release
 * page carries a runnable copy of the app — before this, the only way to get one
 * was to clone the repository or press the button inside the app.
 *
 * The package is docs/play plus a README.txt explaining what it is. Nothing is
 * fetched; the fonts, the compiled stylesheet and JSZip are all inside it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'docs', 'play');
const DIST = path.join(ROOT, 'dist');
const version = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
const staging = path.join(DIST, 'taskmeet');
const target = path.join(DIST, `taskmeet-app-${version}.zip`);

fs.rmSync(staging, { recursive: true, force: true });
fs.mkdirSync(staging, { recursive: true });
fs.cpSync(APP, staging, { recursive: true });

const countFiles = dir => fs.readdirSync(dir, { withFileTypes: true })
  .reduce((total, entry) => total + (entry.isDirectory() ? countFiles(path.join(dir, entry.name)) : 1), 0);
const fileCount = countFiles(staging);

fs.writeFileSync(path.join(staging, 'README.txt'), `TaskMeet ${version} — app package
============================

This ZIP is the complete website. Extract it, keep the folder layout, and open
index.html from a static web server or publish the folder to any static host.

Nothing loads from a CDN. Fonts, the compiled Tailwind stylesheet and JSZip are
all inside this package, so the app renders and runs with no network at all.

Layout
  index.html            the app
  manifest.webmanifest  installable, standalone
  sw.js                 offline cache (needs http/https, not file://)
  css/                  fonts, compiled tailwind, print, app skins
  js/                   app, search, markdown, undo, action parser, vault, pwa
  fonts/                latin subset, self-hosted
  icons/                svg + 192/512/maskable png

To install: serve the folder over http(s), open it, and use the browser's Install
option (or Share -> Add to Home Screen on iOS).

Your locally saved vault is NOT in this package. Use Settings -> Vault backup to
export it as JSON or as Markdown.
`, 'utf8');

fs.rmSync(target, { force: true });
const zipped = spawnSync('zip', ['-qr', target, 'taskmeet'], { cwd: DIST, encoding: 'utf8' });
if (zipped.status !== 0) {
  process.stderr.write(zipped.stderr || 'zip failed\n');
  process.exit(1);
}
fs.rmSync(staging, { recursive: true, force: true });

const bytes = fs.statSync(target).size;
process.stdout.write(`${path.relative(ROOT, target)} · ${fileCount} files · ${Math.round(bytes / 1024)} KB\n`);
