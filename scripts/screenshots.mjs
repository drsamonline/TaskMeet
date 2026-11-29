#!/usr/bin/env node
/*
 * Capture one screenshot per view into docs/screens/.
 *
 *   npm run screenshots
 *
 * The README used to show a single frame. Each view is captured at a fixed size
 * with a seeded vault, so the images are comparable between runs.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const OUT = path.join(DOCS, 'screens');
const EXECUTABLE = process.env.PUPPETEER_EXECUTABLE_PATH || 'chromium';
const CHECK = process.argv.includes('--check');
const MANIFEST = path.join(OUT, 'manifest.json');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

const vault = {
  schemaVersion: 2,
  mood: 'garden',
  profileName: 'Alex Lee',
  decisions: [
    ['DR-0018', 'Use Okta for SSO', 'Accepted', 'Mar 10, 2026', 'Product sync', 'Meets the security review and gives us room to scale without another migration.', { confidence: 'Confirmed', health: 'On track', reviewDue: '2026-12-01' }],
    ['DR-0017', 'Keep the weekly release cadence', 'Accepted', 'Mar 6, 2026', 'Team retro', 'Ship smaller changes every Thursday; reserve Friday for feedback and fixes.', { confidence: 'Confirmed', health: 'On track' }],
    ['DR-0016', 'Move onboarding to a guided checklist', 'Proposed', 'Mar 5, 2026', 'Onboarding review', 'Pilot a lighter first-run checklist with five new accounts.', { confidence: 'Tentative', health: 'Needs attention' }],
    ['DR-0015', 'Retire the legacy status page', 'Superseded', 'Feb 28, 2026', 'Platform meeting', 'Replaced by the hosted incident page.', { supersededBy: 'DR-0018' }]
  ],
  tasks: [
    { id: 't1', text: 'Send security review notes to Maya', context: 'Product sync · due today', owner: 'Maya', due: new Date(Date.now() + 3 * 86400000).toISOString(), repeat: 'weekly', done: false, decisionId: 'DR-0018' },
    { id: 't2', text: 'Confirm the trial cohort with customer success', context: 'Onboarding experiment', owner: 'Priya', done: false },
    { id: 't3', text: 'Review the support handoff draft', context: 'Support process', done: true }
  ],
  inbox: [
    { id: 'n1', text: 'Security review passed for the admin console. Maya will send the notes by Friday.', type: 'Meeting', date: 'Mar 9, 2026' }
  ],
  reminders: [{ id: 1, text: 'Chase the Okta contract', due: new Date(Date.now() + 5 * 86400000).toISOString(), done: false }],
  plan: 'Get the SSO decision through security review.',
  welcomeGuideSeen: true
};

const server = http.createServer((request, response) => {
  const url = decodeURIComponent((request.url || '/').split('?')[0]);
  let file = path.join(DOCS, url);
  if (url.endsWith('/')) file = path.join(file, 'index.html');
  fs.readFile(file, (error, body) => {
    if (error) { response.writeHead(404).end('not found'); return; }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(body);
  });
});

const previous = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : null;
if (!CHECK) {
  fs.rmSync(OUT, { recursive: true, force: true });
}
fs.mkdirSync(OUT, { recursive: true });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/play/`;
process.stdout.write(`serving ${DOCS} at ${base}\n`);

const browser = await puppeteer.launch({ executablePath: EXECUTABLE, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });

// A pixel hash of a PNG is not stable: the encoder, the font rasteriser and the
// platform all differ between runs, so the first version of this reported "changed"
// for every view on an unchanged tree. The baseline is a digest of the rendered DOM
// with digits normalised, which is stable across runs and platforms and still fails
// when the layout, the classes or the copy change.
const hashes = {};
const digest = text => crypto.createHash('sha256').update(text).digest('hex');

const shoot = async (page, name) => {
  const file = CHECK ? path.join(OUT, `.${name}.check.png`) : path.join(OUT, `${name}.png`);
  // A toast from boot would sit in the corner of every frame.
  await page.evaluate(() => document.querySelector('#toast')?.classList.add('hidden'));
  await new Promise(resolve => setTimeout(resolve, 350));
  await page.evaluate(() => document.querySelector('#toast')?.classList.add('hidden'));
  await page.screenshot({ path: file, captureBeyondViewport: false });
  const structure = await page.evaluate(() => {
    const root = document.querySelector('main') || document.body;
    const html = root.innerHTML
      .replace(/<mark[^>]*class="search-flash"[^>]*>([\s\S]*?)<\/mark>/g, '$1')
      .replace(/\d+/g, '#')
      .replace(/\s+/g, ' ')
      .trim();
    return html;
  });
  hashes[name] = digest(structure);
  if (CHECK) {
    const before = previous?.images?.[name] || null;
    const same = before === hashes[name];
    process.stdout.write(`  ${same ? 'same' : 'CHANGED'}  ${name}\n`);
    fs.rmSync(file, { force: true });
    if (!same) process.exitCode = 1;
  } else {
    process.stdout.write(`  ${path.relative(ROOT, file)}\n`);
  }
};

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 500));
  await page.evaluate(seed => {
    localStorage.setItem('taskmeet-vault-v1', JSON.stringify(seed));
  }, vault);
  await page.reload({ waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 900));
  await page.addStyleTag({ content: '*{transition:none !important;animation:none !important}' });
  await shoot(page, 'today');

  for (const [view, name] of [['Decisions', 'ledger'], ['Inbox', 'inbox'], ['Story', 'story'], ['Search', 'search'], ['Settings', 'settings']]) {
    await page.evaluate(target => document.querySelector(`.sidebar-link[data-view="${target}"]`)?.click(), view);
    await new Promise(resolve => setTimeout(resolve, 600));
    if (view === 'Search') {
      await page.evaluate(() => {
        const field = document.querySelector('#vaultSearch');
        field.value = 'security review';
        field.dispatchEvent(new Event('input'));
      });
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    await shoot(page, name);
  }

  const phone = await browser.newPage();
  await phone.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await phone.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 800));
  await shoot(phone, 'mobile');
} finally {
  await browser.close();
  server.close();
}

if (CHECK) {
  if (!previous) {
    process.stdout.write('\nNo manifest yet — run `npm run screenshots` once to record one.\n');
    process.exit(1);
  }
  const changed = Object.keys(hashes).filter(name => previous.images?.[name] !== hashes[name]);
  process.stdout.write(changed.length ? `\n${changed.length} view(s) changed: ${changed.join(', ')}\n` : '\nNo visual change.\n');
} else {
  fs.writeFileSync(MANIFEST, `${JSON.stringify({
    note: 'A digest of the rendered DOM per view (digits normalised), written by npm run screenshots. Compare with npm run screenshots:check. It is not a pixel diff: PNG bytes differ per platform and per run.',
    capturedAt: new Date().toISOString(),
    images: hashes
  }, null, 2)}\n`, 'utf8');
  process.stdout.write(`\n  ${path.relative(ROOT, MANIFEST)} (${Object.keys(hashes).length} hashes)\n`);
}
