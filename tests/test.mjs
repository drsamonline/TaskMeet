#!/usr/bin/env node
/*
 * TaskMeet test suite — no dependencies, no browser, no network.
 *
 *   node tests/test.mjs
 *
 * Two halves:
 *   1. integrity — the static app actually loads: every referenced asset exists,
 *      nothing is fetched from a CDN, the service-worker precache matches the
 *      files on disk, the manifest icons are real PNGs of the declared size.
 *   2. behaviour — the search index and the calendar writer, loaded from the same
 *      source files the browser loads and exercised against a known vault.
 *
 * The integrity half is the half that would have caught the two shipped defects:
 * `/styles.css` (404 on a project page) and the Tailwind/JSZip/font CDNs.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'docs', 'play');

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    process.stdout.write(`  ok   ${name}\n`);
  } catch (error) {
    failures.push({ name, error });
    process.stdout.write(`  FAIL ${name}\n       ${error.message}\n`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertEqual(actual, expected, message) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message} — expected ${e}, got ${a}`);
}

const read = (...parts) => fs.readFileSync(path.join(APP, ...parts), 'utf8');
const exists = (...parts) => fs.existsSync(path.join(APP, ...parts));

/* ------------------------------------------------------------------ *
 * 1. Integrity
 * ------------------------------------------------------------------ */
process.stdout.write('\nintegrity\n');

const html = read('index.html');

// Only resources the browser must fetch: <script src>, <img src>, <link href>.
// An <a href> to the author's site is a link, not a load.
function referencedAssets(source) {
  const found = [];
  const re = /<(script|img|link)\b[^>]*?\b(src|href)="([^"]+)"/g;
  let match;
  while ((match = re.exec(source))) {
    const url = match[3];
    if (/^(#|mailto:|data:)/.test(url) || /^https?:/.test(url)) {
      found.push({ url, external: true });
      continue;
    }
    found.push({ url: url.split('?')[0].split('#')[0], external: false });
  }
  return found;
}

test('every local asset referenced by index.html exists', () => {
  const missing = referencedAssets(html)
    .filter(asset => !asset.external && asset.url && asset.url !== './')
    .filter(asset => !exists(asset.url))
    .map(asset => asset.url);
  assert(missing.length === 0, `missing files: ${missing.join(', ')}`);
});

test('index.html loads nothing from another origin', () => {
  const external = referencedAssets(html).filter(asset => asset.external);
  assert(external.length === 0, `external resources: ${external.map(item => item.url).join(', ')}`);
  assert(!/cdn\.tailwindcss\.com|cdnjs\.cloudflare\.com|fonts\.googleapis\.com/.test(html),
    'a CDN script or stylesheet is still referenced');
});

test('no absolute asset paths anywhere in the app', () => {
  const offenders = [];
  const files = ['index.html', 'css/theme.css', 'css/styles.css', 'css/polish.css', 'css/responsive.css',
    'css/theme-art.css', 'css/theme-world.css', 'css/theme-experiences.css', 'css/tailwind.css',
    'js/app.js', 'js/microgpt.js', 'js/pwa.js', 'js/search-index.js', 'js/ics.js'];
  files.forEach(file => {
    const source = read(file);
    const bad = source.match(/(?:href|src)="\/[^/"]|url\(\s*['"]?\/[^/]/g);
    if (bad) offenders.push(`${file}: ${bad.join(' ')}`);
  });
  assert(offenders.length === 0, offenders.join('; '));
});

test('the compiled Tailwind stylesheet is present and substantial', () => {
  const css = read('css/tailwind.css');
  assert(css.length > 10_000, `css/tailwind.css is only ${css.length} bytes — did the build run?`);
  assert(!css.includes('cdn.tailwindcss.com'), 'the CDN script leaked into the compiled CSS');
});

test('fonts are self-hosted and present', () => {
  const css = read('css/fonts.css');
  assert(!/https?:\/\//.test(css), 'css/fonts.css still points at a remote font host');
  const files = [...css.matchAll(/url\('\.\.\/fonts\/([^']+)'\)/g)].map(match => match[1]);
  assert(files.length >= 4, `expected at least 4 font files, found ${files.length}`);
  files.forEach(file => assert(exists('fonts', file), `fonts/${file} is missing`));
});

test('service-worker precache matches the files on disk', () => {
  const sw = read('sw.js');
  const list = sw.slice(sw.indexOf('const ASSETS = ['), sw.indexOf('];', sw.indexOf('const ASSETS = [')));
  const assets = [...list.matchAll(/'([^']+)'/g)].map(match => match[1]).filter(asset => asset !== './');
  assert(assets.length > 15, `only ${assets.length} assets precached`);
  const missing = assets.filter(asset => !exists(asset));
  assert(missing.length === 0, `precached but absent: ${missing.join(', ')}`);
  // and the reverse: a JS/CSS file on disk that is never cached is invisible offline
  const onDisk = ['js/app.js', 'js/microgpt.js', 'js/pwa.js', 'js/search-index.js', 'js/ics.js',
    'js/theme-art.js', 'js/theme-experiences.js', 'css/tailwind.css', 'css/polish.css'];
  const uncached = onDisk.filter(file => !assets.includes(file));
  assert(uncached.length === 0, `not precached: ${uncached.join(', ')}`);
});

test('manifest is valid JSON with the fields an installable app needs', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  ['name', 'short_name', 'start_url', 'display', 'icons', 'theme_color', 'background_color'].forEach(key =>
    assert(manifest[key] !== undefined, `manifest.${key} is missing`));
  assert(manifest.display === 'standalone', 'display should be standalone');
  assert(manifest.start_url.startsWith('./') || manifest.start_url.startsWith('/'),
    'start_url must be relative or rooted');
});

function pngSize(buffer) {
  const signature = buffer.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test('manifest icons exist and are real PNGs of the declared size', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  manifest.icons.forEach(icon => {
    assert(exists(icon.src), `${icon.src} is missing`);
    if (!icon.src.endsWith('.png')) return;
    const size = pngSize(fs.readFileSync(path.join(APP, icon.src)));
    assert(size, `${icon.src} is not a PNG`);
    const [width, height] = icon.sizes.split('x').map(Number);
    assert(size.width === width && size.height === height,
      `${icon.src} is ${size.width}x${size.height}, declared ${icon.sizes}`);
  });
  const maskable = manifest.icons.filter(icon => (icon.purpose || '').includes('maskable'));
  assert(maskable.length > 0, 'no maskable icon: Android will letterbox the icon on the home screen');
});

test('the app shell keeps a readable build stamp', () => {
  assert(/id="buildStamp"/.test(html), 'no #buildStamp in the footer');
  const stamp = html.match(/id="buildStamp"[^>]*>([^<]+)</);
  assert(stamp && /v\d+\.\d+\.\d+/.test(stamp[1]), 'the build stamp is not a version');
});

/* ------------------------------------------------------------------ *
 * 2. Behaviour — load the browser modules into a fake window
 * ------------------------------------------------------------------ */
process.stdout.write('\nbehaviour\n');

function loadModule(file, name) {
  const sandbox = { window: {}, console, TextEncoder, URL, Date, Math, JSON };
  vm.runInNewContext(read('js', file), sandbox, { filename: file });
  assert(sandbox.window[name], `${file} did not export window.${name}`);
  return sandbox.window[name];
}

const Search = loadModule('search-index.js', 'TaskMeetSearch');
const ICS = loadModule('ics.js', 'TaskMeetICS');

const vault = {
  decisions: [
    ['DR-0018', 'Use Okta for SSO', 'Accepted', 'Mar 10, 2026', 'Product sync', 'Meets security review and gives us room to scale.', { reviewDue: '2026-12-01' }],
    ['DR-0017', 'Keep the weekly release cadence', 'Accepted', 'Mar 6, 2026', 'Team retro', 'Ship smaller changes every Thursday.', {}],
    ['DR-0015', 'Retire the legacy status page', 'Superseded', 'Feb 28, 2026', 'Platform meeting', 'Replace the legacy status page with the hosted incident page.', {}]
  ],
  inbox: [
    { id: 'n1', text: 'Security review notes from Maya: Okta pilot covers the admin console only.', type: 'Note', date: 'Mar 9, 2026' },
    { id: 'n2', text: 'Onboarding checklist draft needs five pilot accounts.', type: 'Meeting', date: 'Mar 8, 2026' }
  ],
  tasks: [
    { id: 't1', text: 'Send security review notes to Maya', context: 'Product sync · due today', done: false, owner: 'Alex' },
    { id: 't2', text: 'Confirm trial cohort', context: 'Onboarding experiment', done: true }
  ],
  reminders: [
    { id: 1, text: 'Chase Okta contract', due: '2026-12-05T09:30:00.000Z', done: false },
    { id: 2, text: 'Already handled', due: '2026-11-01T09:30:00.000Z', done: true }
  ]
};

const index = Search.build(vault);

test('a single term finds every document that contains it', () => {
  const hits = index.search('okta');
  const kinds = hits.map(hit => hit.type);
  assert(kinds.includes('decision'), 'the SSO decision was not found');
  assert(kinds.includes('note'), 'the security-review note was not found');
  // A title match must beat a body match: the note only mentions Okta in prose.
  const noteRank = hits.findIndex(hit => hit.type === 'note');
  const decisionRank = hits.findIndex(hit => hit.type === 'decision');
  assert(decisionRank < noteRank, 'a title match ranked below a body match');
});

test('two terms in any order still match', () => {
  const forward = index.search('security review');
  const reverse = index.search('review security');
  assert(forward.length > 0, 'no hits for "security review"');
  assertEqual(forward.map(hit => `${hit.type}:${hit.index}`), reverse.map(hit => `${hit.type}:${hit.index}`),
    'word order changed the result set');
});

test('ranking puts a title match above a body match', () => {
  const hits = index.search('cadence');
  assert(hits[0].type === 'decision' && hits[0].title.includes('cadence'), 'title match did not rank first');
});

test('stemming matches plural and gerund forms', () => {
  assert(index.search('notes').length > 0, '"notes" found nothing');
  assert(index.search('shipping').length > 0, '"shipping" should fold to "ship" and match "Ship"');
});

test('a quoted phrase is required as a phrase', () => {
  const exact = index.search('"security review"');
  assert(exact.length > 0, 'the exact phrase found nothing');
  const wrongOrder = index.search('"review security"');
  assertEqual(wrongOrder.length, 0, 'a reversed phrase should not match');
  // Every hit must actually contain the phrase in its indexed text.
  const texts = {
    decision: vault.decisions.map(d => `${d[1]} ${d[5]}`),
    note: vault.inbox.map(n => n.text),
    task: vault.tasks.map(t => `${t.text} ${t.context}`),
    reminder: vault.reminders.map(r => r.text)
  };
  exact.forEach(hit => assert(
    (texts[hit.type]?.[hit.index] || '').toLowerCase().includes('security review'),
    `${hit.type} ${hit.index} does not contain the phrase`
  ));
});

test('prefix search finds unfinished words', () => {
  const hits = index.search('secu*');
  assert(hits.length > 0, '"secu*" found nothing');
});

test('type: narrows to one kind of record', () => {
  const hits = index.search('type:task security');
  assert(hits.length > 0, 'no task hits');
  assert(hits.every(hit => hit.type === 'task'), `leaked other types: ${hits.map(hit => hit.type).join(', ')}`);
});

test('stop words alone return nothing instead of everything', () => {
  assertEqual(index.search('the of and').length, 0, 'stop words matched documents');
});

test('an empty query is empty, not the whole vault', () => {
  assertEqual(index.search('').length, 0, 'empty query returned results');
});

test('snippets escape markup and mark the match', () => {
  const snippet = Search.snippetFor({ body: '<img src=x onerror=alert(1)> security review notes' }, ['security']);
  assert(!snippet.includes('<img'), 'snippet passed raw HTML through');
  assert(snippet.includes('<mark>security</mark>'), 'snippet did not mark the match');
});

test('results are stable for the same query', () => {
  const first = index.search('review').map(hit => hit.title);
  const second = index.search('review').map(hit => hit.title);
  assertEqual(first, second, 'ranking is not deterministic');
});

/* ---- calendar ---- */
const calendar = ICS.build(vault);

test('calendar includes open reminders and decision review dates only', () => {
  assertEqual(calendar.eventCount, 2, 'expected one reminder and one review date');
  assert(calendar.text.includes('Chase Okta contract'), 'open reminder missing');
  assert(!calendar.text.includes('Already handled'), 'a completed reminder was exported');
  assert(calendar.text.includes('Review: Use Okta for SSO'), 'decision review date missing');
});

test('calendar is CRLF-delimited, well-formed, and folded to 75 octets', () => {
  assert(calendar.text.startsWith('BEGIN:VCALENDAR\r\n'), 'missing calendar header');
  assert(calendar.text.trimEnd().endsWith('END:VCALENDAR'), 'missing calendar footer');
  assertEqual((calendar.text.match(/BEGIN:VEVENT/g) || []).length, (calendar.text.match(/END:VEVENT/g) || []).length,
    'unbalanced VEVENT blocks');
  const encoder = new TextEncoder();
  const long = calendar.text.split('\r\n').filter(line => encoder.encode(line).length > 75);
  assertEqual(long.length, 0, `lines over 75 octets: ${long[0]}`);
});

test('calendar escapes reserved characters', () => {
  const nasty = ICS.build({
    reminders: [{ id: 9, text: 'Call Dr. Rao; bring A1, B2\nsecond line', due: '2026-12-05T09:30:00.000Z', done: false }],
    decisions: [], tasks: []
  });
  assert(nasty.text.includes('Call Dr. Rao\\; bring A1\\, B2\\nsecond line'), 'semicolon, comma or newline was not escaped');
});

test('calendar gives each entry a stable UID so re-imports update instead of duplicate', () => {
  const again = ICS.build(vault);
  const uids = text => (text.match(/UID:[^\r\n]+/g) || []);
  assertEqual(uids(calendar.text), uids(again.text), 'UIDs changed between two exports of the same vault');
});

test('calendar exports nothing when there is nothing dated', () => {
  const empty = ICS.build({ decisions: [], reminders: [], tasks: [] });
  assertEqual(empty.eventCount, 0, 'empty vault produced events');
  assert(empty.text.includes('BEGIN:VCALENDAR'), 'empty calendar should still be a valid file');
});

/* ------------------------------------------------------------------ */
process.stdout.write(`\n${passed} passed, ${failures.length} failed\n`);
if (failures.length) {
  failures.forEach(failure => process.stdout.write(`  - ${failure.name}\n`));
  process.exit(1);
}
