#!/usr/bin/env node
/*
 * Print the CHANGELOG section for the version in VERSION.
 *
 *   node scripts/changelog.mjs            # the section for VERSION
 *   node scripts/changelog.mjs 1.3.0      # a specific version
 *
 * The release workflow uses this as the release notes, so the changelog is the one
 * place a release is described instead of two that drift apart.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = process.argv[2] || fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');

const lines = changelog.split('\n');
const start = lines.findIndex(line => new RegExp(`^##\\s+${version.replace(/\./g, '\\.')}\\b`).test(line));
if (start === -1) {
  process.stderr.write(`No CHANGELOG section for ${version}.\n`);
  process.exit(1);
}
let end = lines.length;
for (let index = start + 1; index < lines.length; index += 1) {
  if (/^##\s+\d/.test(lines[index])) { end = index; break; }
}
const section = lines.slice(start, end).join('\n').trim();
if (!section) {
  process.stderr.write(`The CHANGELOG section for ${version} is empty.\n`);
  process.exit(1);
}
process.stdout.write(`${section}\n`);
