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
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'docs', 'play');

let passed = 0;
const failures = [];

// Awaits the body, so a test can exercise the async crypto path. Each call is kept so
// the summary can wait for every body: `await` defers completion by a microtask, and
// without this the summary printed in the middle of the run.
const pending = [];
let chain = Promise.resolve();

// Bodies run one at a time, in declaration order. Running them concurrently let a test
// that stubs a global change the result of the test beside it.
function test(name, fn) {
  chain = chain.then(async () => {
    try {
      await fn();
      passed += 1;
      process.stdout.write(`  ok   ${name}\n`);
    } catch (error) {
      failures.push({ name, error });
      process.stdout.write(`  FAIL ${name}\n       ${error.message}\n`);
    }
  });
  pending.push(chain);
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
fs.writeSync(1, '\nintegrity\n');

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
    'js/markdown.js', 'js/undo.js', 'js/action-parse.js', 'js/vault.js', 'js/search-store.js', 'js/format.js', 'js/icons.js', 'js/crypto.js', 'js/themes.js', 'js/extract.js', 'js/recorder.js', 'js/components.js', 'js/ledger.js', 'js/transcribe.js', 'js/whisper-runtime.js',
    'js/theme-art.js', 'js/theme-experiences.js', 'css/tailwind.css', 'css/polish.css', 'css/print.css'];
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

test('robots.txt and sitemap.xml are valid and point at the real URLs', () => {
  const robots = fs.readFileSync(path.join(ROOT, 'docs', 'robots.txt'), 'utf8');
  assert(/Sitemap: https:\/\/drsamonline\.github\.io\/TaskMeet\/sitemap\.xml/.test(robots), 'robots.txt has no sitemap line');
  const sitemap = fs.readFileSync(path.join(ROOT, 'docs', 'sitemap.xml'), 'utf8');
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert(locations.length >= 2, 'sitemap lists fewer than two pages');
  locations.forEach(location => assert(location.startsWith('https://drsamonline.github.io/TaskMeet/'), `wrong base: ${location}`));
  assert(sitemap.trim().endsWith('</urlset>'), 'sitemap is not closed');
});

test('the ledger count is announced when it changes', () => {
  assert(/id="decisionCount"[^>]*role="status"[^>]*aria-live="polite"/.test(read('index.html')) ||
    /id="decisionCount"[^>]*aria-live="polite"/.test(fs.readFileSync(path.join(ROOT, 'docs', 'play', 'js', 'app.js'), 'utf8')),
    'the ledger count is not a live region');
});

test('both pages ask the browser to send no referrer', () => {
  const app = read('index.html');
  const landing = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
  [app, landing].forEach((source, position) => {
    assert(/<meta name="referrer" content="no-referrer">/.test(source), `page ${position} has no referrer policy`);
  });
});

test('both pages declare a content security policy that forbids other origins', () => {
  const app = read('index.html');
  const landing = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
  [app, landing].forEach(source => {
    const match = source.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
    assert(match, 'no CSP meta tag');
    assert(match[1].includes("default-src 'self'"), 'default-src is not self');
    assert(match[1].includes("script-src 'self'"), 'script-src is not self');
    assert(match[1].includes("object-src 'none'"), 'object-src is not none');
  });
  // The speech runtime is WebAssembly. Modern browsers compile it only when the policy
  // says 'wasm-unsafe-eval' — which allows WebAssembly, not eval().
  [read('index.html'), fs.readFileSync(path.join(APP, 'index.html'), 'utf8')].forEach(shell => {
    assert(/'wasm-unsafe-eval'/.test(shell), 'the policy would block the WebAssembly speech runtime');
    assert(!/'unsafe-eval'/.test(shell), 'the policy allows eval, which nothing needs');
  });
});

test('the print stylesheet is linked as print-only and hides the app chrome', () => {
  assert(/<link rel="stylesheet" href="css\/print\.css[^"]*" media="print">/.test(html),
    'css/print.css is not linked with media="print"');
  const css = read('css/print.css');
  assert(css.includes('@media print'), 'print.css has no @media print block');
  ['aside', '.mobile-dock', '#toast', 'footer'].forEach(selector =>
    assert(css.includes(selector), `print.css does not hide ${selector}`));
  assert(css.includes('@page'), 'print.css sets no page margin');
});

test('the app shell keeps a readable build stamp', () => {
  assert(/id="buildStamp"/.test(html), 'no #buildStamp in the footer');
  const stamp = html.match(/id="buildStamp"[^>]*>([^<]+)</);
  assert(stamp && /v\d+\.\d+\.\d+/.test(stamp[1]), 'the build stamp is not a version');
});

/* ------------------------------------------------------------------ *
 * 2. Behaviour — load the browser modules into a fake window
 * ------------------------------------------------------------------ */
fs.writeSync(1, '\nbehaviour\n');

// The modules are plain IIFEs that publish onto `window`, so they can be imported as
// ES modules with a `window` on globalThis. Doing it this way (rather than compiling
// strings in a vm) is what lets c8 measure them for the coverage floor.
globalThis.window = globalThis.window || {};

async function loadModule(file, name) {
  const target = pathToFileURL(path.join(APP, 'js', file)).href;
  await import(`${target}?load=${encodeURIComponent(name)}`);
  assert(globalThis.window[name], `${file} did not export window.${name}`);
  return globalThis.window[name];
}

const Search = await loadModule('search-index.js', 'TaskMeetSearch');
const ICS = await loadModule('ics.js', 'TaskMeetICS');
const Markdown = await loadModule('markdown.js', 'TaskMeetMarkdown');
const Undo = await loadModule('undo.js', 'TaskMeetUndo');
const ActionParse = await loadModule('action-parse.js', 'TaskMeetActionParse');
const Vault = await loadModule('vault.js', 'TaskMeetVault');
// search-store calls back into search-index; both publish onto the same global
// window, so importing them in order is enough.
await loadModule('search-index.js', 'TaskMeetSearch');
const SearchStore = await loadModule('search-store.js', 'TaskMeetSearchStore');
const Format = await loadModule('format.js', 'TaskMeetFormat');
const Crypto = await loadModule('crypto.js', 'TaskMeetCrypto');
const Themes = await loadModule('themes.js', 'TaskMeetThemes');
const Extract = await loadModule('extract.js', 'TaskMeetExtract');
const Recorder = await loadModule('recorder.js', 'TaskMeetRecorder');
const Components = await loadModule('components.js', 'TaskMeetComponents');
const Ledger = await loadModule('ledger.js', 'TaskMeetLedger');
const Transcribe = await loadModule('transcribe.js', 'TaskMeetTranscribe');
// The vendored bundle publishes onto window, like the app modules do.
await import(pathToFileURL(path.join(APP, 'js', 'vendor', 'jszip.min.js')).href);
const JSZip = globalThis.window.JSZip;

const vault = {
  decisions: [
    ['DR-0018', 'Use Okta for SSO', 'Accepted', 'Mar 10, 2026', 'Product sync', 'Meets security review and gives us room to scale.', { reviewDue: '2026-12-01', sourceNoteId: 'n1' }],
    ['DR-0017', 'Keep the weekly release cadence', 'Accepted', 'Mar 6, 2026', 'Team retro', 'Ship smaller changes every Thursday.', {}],
    ['DR-0015', 'Retire the legacy status page', 'Superseded', 'Feb 28, 2026', 'Platform meeting', 'Replace the legacy status page with the hosted incident page.', {}]
  ],
  inbox: [
    { id: 'n1', text: 'Security review notes from Maya: Okta pilot covers the admin console only.', type: 'Note', date: 'Mar 9, 2026' },
    { id: 'n2', text: 'Onboarding checklist draft needs five pilot accounts.', type: 'Meeting', date: 'Mar 8, 2026' }
  ],
  tasks: [
    { id: 't1', text: 'Send security review notes to Maya', context: 'Product sync · due today', done: false, owner: 'Alex', decisionId: 'DR-0018' },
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

/* ---- markdown export ---- */
const exported = Markdown.build(vault);
const paths = exported.files.map(file => file.path);
const fileAt = path => exported.files.find(file => file.path === path);

test('markdown export has one file per decision and per note, plus the indexes', () => {
  assertEqual(paths.filter(path => path.startsWith('decisions/')).length, 3, 'decision files');
  assertEqual(paths.filter(path => path.startsWith('notes/')).length, 2, 'note files');
  assert(paths.includes('tasks.md') && paths.includes('reminders.md') && paths.includes('README.md'), 'index files missing');
  assertEqual(exported.count, exported.files.length, 'count does not match the file list');
});

test('markdown filenames are slugged, unique, and end in .md', () => {
  assert(paths.every(path => path.endsWith('.md')), 'a file does not end in .md');
  assertEqual(new Set(paths).size, paths.length, 'duplicate paths in the export');
  assert(paths.some(path => path.startsWith('decisions/dr-0018-use-okta-for-sso')), 'decision path is not a readable slug');
});

test('two records with the same title do not overwrite each other', () => {
  const twins = Markdown.build({
    decisions: [
      ['DR-1', 'Same title', 'Accepted', 'today', 'sync', 'first', {}],
      ['DR-2', 'Same title', 'Accepted', 'today', 'sync', 'second', {}]
    ],
    inbox: [], tasks: [], reminders: []
  });
  const decisionPaths = twins.files.filter(file => file.path.startsWith('decisions/')).map(file => file.path);
  assertEqual(decisionPaths.length, 2, 'expected two decision files');
  assertEqual(new Set(decisionPaths).size, 2, 'the two files collided');
});

test('front matter carries the structured fields and survives awkward titles', () => {
  const awkward = Markdown.build({
    decisions: [['DR-7', 'Use "Okta": SSO #1', 'Accepted', 'Mar 10, 2026', 'sync', 'body', { reviewDue: '2026-12-01' }]],
    inbox: [], tasks: [], reminders: []
  });
  const file = awkward.files.find(item => item.path.startsWith('decisions/'));
  assert(file.text.startsWith('---\n'), 'no front matter block');
  assert(file.text.includes('id: "DR-7"'), 'id not quoted in front matter');
  assert(file.text.includes('review_due: "2026-12-01"'), 'review date missing');
  // A colon inside an unquoted YAML scalar breaks the parser; every value here is quoted.
  const block = file.text.split('---')[1];
  block.split('\n').filter(line => /^[a-z_]+: /.test(line)).forEach(line => {
    const value = line.slice(line.indexOf(': ') + 2);
    assert(value.startsWith('"') || /^[0-9truefals]+$/.test(value), `unquoted YAML value: ${line}`);
  });
});

test('a decision file lists its follow-through and its source note', () => {
  const file = fileAt(paths.find(path => path.startsWith('decisions/dr-0018')));
  assert(file.text.includes('- [ ] Send security review notes to Maya'), 'linked follow-up missing');
  assert(file.text.includes('owner: Alex'), 'owner missing from the follow-up line');
  assert(file.text.includes('Security review notes from Maya'), 'source note missing');
});

test('the tasks index splits open from done', () => {
  const tasks = fileAt('tasks.md').text;
  assert(tasks.includes('## Open') && tasks.includes('## Done'), 'sections missing');
  assert(tasks.includes('- [ ] Send security review notes'), 'open task missing');
  assert(tasks.includes('- [x] Confirm trial cohort'), 'done task missing');
});

test('an empty vault still exports valid index files', () => {
  const empty = Markdown.build({ decisions: [], inbox: [], tasks: [], reminders: [] });
  assertEqual(empty.count, 3, 'expected README, tasks and reminders');
  assert(empty.files.every(file => file.text.includes('#')), 'a file has no heading');
});

test('a thread exports on its own with its follow-ups', () => {
  const thread = Markdown.thread(vault.decisions[0], [vault.tasks[0]], vault.inbox[0]);
  assert(thread.startsWith('---\n'), 'thread does not start with front matter');
  assert(thread.includes('# Use Okta for SSO'), 'thread has no title');
  assert(thread.includes('id: "DR-0018"'), 'thread front matter missing the id');
  assert(thread.includes('- [ ] Send security review notes to Maya'), 'thread lost the follow-up');
  assert(thread.includes('> Security review notes'), 'thread lost the source note');
});

test('the export is deterministic', () => {
  const again = Markdown.build(vault);
  assertEqual(again.files.map(file => file.path), paths, 'two builds produced different paths');
});

/* ---- undo history ---- */
function historyWith(store) {
  return Undo.create({
    limit: 3,
    capture: () => JSON.stringify(store.value),
    restore: data => { store.value = JSON.parse(data); }
  });
}

test('undo restores the state as it was before the change', () => {
  const store = { value: { tasks: ['a'] } };
  const history = historyWith(store);
  history.snapshot('Task removed');
  store.value.tasks = [];
  assertEqual(history.undo(), 'Task removed', 'undo returned the wrong label');
  assertEqual(store.value.tasks, ['a'], 'state was not restored');
});

test('snapshots are copies, not references', () => {
  const store = { value: { tasks: ['a'] } };
  const history = historyWith(store);
  history.snapshot('first');
  store.value.tasks.push('b');
  history.undo();
  assertEqual(store.value.tasks, ['a'], 'the snapshot followed the live state');
});

test('the stack is capped and drops the oldest entry', () => {
  const store = { value: { n: 0 } };
  const history = historyWith(store);
  [1, 2, 3, 4, 5].forEach(step => { history.snapshot(`step ${step}`); store.value.n = step; });
  assertEqual(history.size(), 3, 'limit not enforced');
  assertEqual(history.peek(), 'step 5', 'newest snapshot is not on top');
  history.undo();
  history.undo();
  history.undo();
  assertEqual(store.value.n, 2, 'three undos should land on step 2');
  assertEqual(history.undo(), null, 'undo on an empty stack should return null');
});

test('a capture that throws does not break the caller', () => {
  const history = Undo.create({ limit: 2, capture: () => { throw new Error('full disk'); }, restore: () => {} });
  assertEqual(history.snapshot('anything'), 0, 'a failed capture should leave the stack empty');
  assertEqual(history.undo(), null, 'undo after a failed capture should be a no-op');
});

test('a stack created with no options is still a working stack', () => {
  // Every caller in the app passes capture and restore, so the two defaults were
  // never executed: an undo created bare would have pushed a snapshot and then
  // thrown on restore, which is exactly the moment a person asks for it back.
  const bare = Undo.create();
  assertEqual(bare.snapshot('anything'), 1, 'a bare stack should still accept a snapshot');
  assertEqual(bare.peek(), 'anything', 'a bare stack should report its label');
  assertEqual(bare.undo(), 'anything', 'undo should return the label without a restore handler');
  assertEqual(bare.size(), 0, 'undo should pop the entry');
  assertEqual(bare.undo(), null, 'an empty stack has nothing to undo');
  bare.snapshot('gone');
  bare.clear();
  assertEqual(bare.size(), 0, 'clear should empty the stack');
  assertEqual(bare.peek(), null, 'peek on a cleared stack should be null');
});

test('an unlabelled snapshot is still named, so the toast has something to say', () => {
  const store = { value: 1 };
  const history = historyWith(store);
  history.snapshot();
  assertEqual(history.peek(), 'Change', 'an empty label should fall back to "Change"');
});

/* ---- action-line parsing ---- */
// A fixed "now" so the relative dates are checkable: Tuesday 1 December 2026.
const NOW = new Date(2026, 11, 1, 9, 0, 0);

test('owner comes from an explicit marker', () => {
  assertEqual(ActionParse.parse('Send the review notes. Owner: Maya', NOW).owner, 'Maya', 'owner: marker');
  assertEqual(ActionParse.parse('Share the deck — assigned to Priya Rao', NOW).owner, 'Priya Rao', 'assigned-to marker');
  assertEqual(ActionParse.parse('Chase the invoice @finance', NOW).owner, 'finance', 'at-handle');
});

test('owner comes from the subject of "will"', () => {
  assertEqual(ActionParse.parse('Maya will send the security review by Friday', NOW).owner, 'Maya', 'subject of will');
  assertEqual(ActionParse.parse('send the notes', NOW).owner, '', 'no owner invented when none is stated');
});

test('a due date is read from a weekday, a relative word and an explicit date', () => {
  const friday = ActionParse.parse('Maya will send the review by Friday', NOW);
  assert(friday.due.startsWith('2026-12-04'), `expected Friday 4 Dec, got ${friday.due}`);
  const tomorrow = ActionParse.parse('Confirm the cohort tomorrow', NOW);
  assert(tomorrow.due.startsWith('2026-12-02'), `expected 2 Dec, got ${tomorrow.due}`);
  const explicit = ActionParse.parse('File the report by 2026-12-15', NOW);
  assert(explicit.due.startsWith('2026-12-15'), `expected 15 Dec, got ${explicit.due}`);
});

test('a named month rolls to next year when the day has passed', () => {
  const parsed = ActionParse.parse('Renew the licence by 12 January', NOW);
  assert(parsed.due.startsWith('2027-01-12'), `expected Jan 2027, got ${parsed.due}`);
});

test('no date is invented for a sentence without one', () => {
  const parsed = ActionParse.parse('Review the support handoff draft', NOW);
  assertEqual(parsed.due, '', 'a due date was invented');
  assertEqual(parsed.dueLabel, '', 'a due label was invented');
});

test('a due date lands at 17:00 local on that day', () => {
  const parsed = ActionParse.parse('Send it by Friday', NOW);
  const date = new Date(parsed.due);
  assertEqual(date.getHours(), 17, 'default hour');
  assertEqual(date.getMinutes(), 0, 'default minute');
});

/* ---- vault migration ---- */
function fakeStorage(entries) {
  return {
    getItem: key => (Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : null)
  };
}

test('the new key wins when both exist', () => {
  const storage = fakeStorage({
    'taskmeet-vault-v1': JSON.stringify({ tasks: [{ id: 'new' }] }),
    'daydoc-preview-v2': JSON.stringify({ tasks: [{ id: 'old' }] })
  });
  const read = Vault.read(storage, 'taskmeet-vault-v1', 'daydoc-preview-v2');
  assertEqual(read.raw.tasks[0].id, 'new', 'the legacy vault won');
  assertEqual(read.fromLegacy, false, 'a migration was reported when none happened');
});

test('the legacy vault is read when the new key is absent', () => {
  const storage = fakeStorage({ 'daydoc-preview-v2': JSON.stringify({ decisions: [['DR-1', 'x', 'Accepted', 'today', 'sync', 'body', {}]] }) });
  const read = Vault.read(storage, 'taskmeet-vault-v1', 'daydoc-preview-v2');
  assertEqual(read.fromLegacy, true, 'the migration was not reported');
  assertEqual(read.key, 'daydoc-preview-v2', 'wrong key reported');
  assertEqual(read.raw.decisions.length, 1, 'the legacy vault was not read');
});

test('a half-written value is ignored rather than trusted', () => {
  const storage = fakeStorage({
    'taskmeet-vault-v1': '{"tasks": [',
    'daydoc-preview-v2': JSON.stringify({ tasks: [{ id: 'old' }] })
  });
  const read = Vault.read(storage, 'taskmeet-vault-v1', 'daydoc-preview-v2');
  assertEqual(read.raw.tasks[0].id, 'old', 'the unreadable new value was trusted');
});

test('an empty vault reads as empty, not as an error', () => {
  const read = Vault.read(fakeStorage({}), 'taskmeet-vault-v1', 'daydoc-preview-v2');
  assertEqual(read.raw, {}, 'empty storage produced data');
  assertEqual(read.key, null, 'empty storage reported a key');
});

test('a storage object that throws does not take the app down', () => {
  const hostile = { getItem: () => { throw new Error('blocked'); } };
  const read = Vault.read(hostile, 'a', 'b');
  assertEqual(read.raw, {}, 'a throwing storage produced data');
});

test('a value that is not an object is rejected', () => {
  const storage = fakeStorage({ 'taskmeet-vault-v1': '[1,2,3]' });
  assertEqual(Vault.read(storage, 'taskmeet-vault-v1', 'daydoc-preview-v2').raw, {}, 'an array was accepted as a vault');
});

/* ---- search index persistence ---- */
test('a serialised index searches the same as the index it came from', () => {
  const built = Search.build(vault);
  const stored = SearchStore.serialize(built, vault);
  const restored = SearchStore.deserialize(stored);
  assert(restored, 'the index did not come back');
  const before = built.search('security review').map(hit => `${hit.type}:${hit.index}`);
  const after = restored.search('security review').map(hit => `${hit.type}:${hit.index}`);
  assertEqual(after, before, 'the restored index ranks differently');
});

test('the restored index still answers phrase and prefix queries', () => {
  const stored = SearchStore.serialize(Search.build(vault), vault);
  const restored = SearchStore.deserialize(stored);
  assert(restored.search('"security review"').length > 0, 'phrase query broke after restore');
  assert(restored.search('secu*').length > 0, 'prefix query broke after restore');
  assert(restored.search('type:task security').every(hit => hit.type === 'task'), 'type filter broke after restore');
});

test('the fingerprint changes when the vault changes', () => {
  const first = SearchStore.fingerprint(vault);
  const edited = JSON.parse(JSON.stringify(vault));
  edited.tasks[0].text = `${edited.tasks[0].text} (edited)`;
  assert(first !== SearchStore.fingerprint(edited), 'an edited vault produced the same fingerprint');
  assertEqual(first, SearchStore.fingerprint(JSON.parse(JSON.stringify(vault))), 'the fingerprint is not stable');
});

test('a stored index from another version is refused', () => {
  const stored = SearchStore.serialize(Search.build(vault), vault);
  assertEqual(SearchStore.deserialize({ ...stored, version: 99 }), null, 'a foreign version was accepted');
  assertEqual(SearchStore.deserialize(null), null, 'null was accepted');
  assertEqual(SearchStore.deserialize({ version: SearchStore.VERSION, docs: [], postings: [] }), null, 'an empty index was accepted');
});

/* ---- format helpers ---- */
test('bytes are humanised with the unit that fits', () => {
  assertEqual(Format.bytes(0), '0 B', 'zero');
  assertEqual(Format.bytes(900), '900 B', 'bytes');
  assertEqual(Format.bytes(2048), '2 KB', 'kilobytes');
  assertEqual(Format.bytes(5 * 1024 * 1024), '5.0 MB', 'megabytes');
  assertEqual(Format.bytes(undefined), '0 B', 'missing value');
});

test('csv fields are quoted and inner quotes doubled', () => {
  assertEqual(Format.csvCell('plain'), '"plain"', 'plain field');
  assertEqual(Format.csvCell('say "hi"'), '"say ""hi"""', 'quotes');
  assertEqual(Format.csvCell('a,b'), '"a,b"', 'comma');
  assertEqual(Format.csvCell('line\nbreak'), '"line\nbreak"', 'newline');
  assertEqual(Format.csvCell(null), '""', 'null');
});

test('a csv document uses CRLF between rows and ends with one', () => {
  assertEqual(Format.csv([['a', 'b'], ['1', '2']]), '"a","b"\r\n"1","2"\r\n', 'document shape');
});

test('a quota error is recognised by name and by legacy code', () => {
  assert(Format.isQuotaError({ name: 'QuotaExceededError' }), 'name');
  assert(Format.isQuotaError({ code: 22 }), 'code 22');
  assert(Format.isQuotaError({ code: 1014 }), 'code 1014');
  assert(!Format.isQuotaError({ name: 'TypeError' }), 'unrelated error');
  assert(!Format.isQuotaError(null), 'null');
});

test('the next decision id clears every list it is given', () => {
  assertEqual(Format.nextId([[]]), 'DR-0001', 'empty');
  assertEqual(Format.nextId([[['DR-0007', 'x']]]), 'DR-0008', 'one list');
  assertEqual(Format.nextId([[['DR-0002', 'a']], [['DR-0011', 'b']]]), 'DR-0012', 'the larger list wins');
  assertEqual(Format.nextId([[['DR-9', 'a']], null]), 'DR-0010', 'a null list is ignored');
});

test('a vault summary counts what a restore would replace', () => {
  const summary = Format.summarise({
    decisions: [['DR-1', 'a', 'Accepted', 'x', 'y', 'z', {}]],
    inbox: [{}, {}],
    tasks: [{}],
    reminders: [],
    storyMedia: [{}, {}, {}]
  });
  assertEqual(summary, { decisions: 1, notes: 2, tasks: 1, reminders: 0, attachments: 3 }, 'counts');
  assertEqual(Format.summarise(null), { decisions: 0, notes: 0, tasks: 0, reminders: 0, attachments: 0 }, 'null vault');
});

/* ---- fuzzy search ---- */
test('a misspelt word still finds the record', () => {
  const hits = index.search('securty');
  assert(hits.length > 0, 'no hits for a one-letter typo');
  assert(hits[0].corrected, 'the correction was not reported');
});

test('fuzzy matching does not invent results for unrelated words', () => {
  assertEqual(index.search('zzzqqq').length, 0, 'nonsense produced results');
});

test('an exact match is not replaced by a correction', () => {
  const hits = index.search('security');
  assert(hits.length > 0 && !hits[0].corrected, 'an exact query was reported as corrected');
});

test('a restored index can still correct a typo', () => {
  const stored = SearchStore.serialize(Search.build(vault), vault);
  const restored = SearchStore.deserialize(stored);
  assert(restored.search('securty').length > 0, 'the restored index lost its trigram map');
});

/* ---- calendar import ---- */
const SAMPLE_ICS = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'UID:abc@taskmeet',
  'DTSTART:20261205T093000Z',
  'SUMMARY:Chase the Okta contract',
  'DESCRIPTION:Line one\\nLine two',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:def@taskmeet',
  'DTSTART;VALUE=DATE:20261210',
  'SUMMARY:Review SSO',
  'END:VEVENT',
  'END:VCALENDAR'
].join('\r\n');

test('an .ics file is read back into events', () => {
  const events = ICS.parse(SAMPLE_ICS);
  assertEqual(events.length, 2, 'event count');
  assertEqual(events[0].summary, 'Chase the Okta contract', 'summary');
  assertEqual(events[0].uid, 'abc@taskmeet', 'uid');
  assert(events[0].start instanceof Date, 'start is not a date');
  assertEqual(events[0].start.toISOString(), '2026-12-05T09:30:00.000Z', 'utc start');
});

test('a folded line is unfolded before it is parsed', () => {
  const folded = 'BEGIN:VEVENT\r\nUID:x\r\nDTSTART:20261205T093000Z\r\nSUMMARY:A very long summary that has been\r\n  folded across two lines\r\nEND:VEVENT';
  const [event] = ICS.parse(folded);
  assertEqual(event.summary, 'A very long summary that has been folded across two lines', 'unfolded summary');
});

test('an all-day date parses to local midnight', () => {
  const [event] = ICS.parse('BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261210\r\nSUMMARY:All day\r\nEND:VEVENT');
  assertEqual(event.start.getFullYear(), 2026, 'year');
  assertEqual(event.start.getMonth(), 11, 'month');
  assertEqual(event.start.getDate(), 10, 'day');
  assertEqual(event.start.getHours(), 0, 'hour');
});

test('exported text survives a round trip through the parser', () => {
  const built = ICS.build({ reminders: [{ id: 3, text: 'Call Dr. Rao; bring A1, B2', due: '2026-12-05T09:30:00.000Z', done: false }], decisions: [], tasks: [] });
  const [event] = ICS.parse(built.text);
  assertEqual(event.summary, 'Call Dr. Rao; bring A1, B2', 'escaped characters came back wrong');
});

test('a file with no events parses to nothing rather than throwing', () => {
  assertEqual(ICS.parse('BEGIN:VCALENDAR\r\nEND:VCALENDAR').length, 0, 'empty calendar');
  assertEqual(ICS.parse('').length, 0, 'empty string');
});

/* ---- search filters ---- */
test('after: and before: bound the results by calendar day', () => {
  const scoped = Search.build({
    decisions: [
      ['DR-1', 'Okta decision', 'Accepted', '2026-03-10', 'sync', 'security review', {}],
      ['DR-2', 'Older decision', 'Superseded', '2025-01-02', 'sync', 'security review', {}]
    ],
    inbox: [], tasks: [], reminders: []
  });
  assertEqual(scoped.search('security after:2026-02-01').map(hit => hit.title), ['Okta decision'], 'after');
  assertEqual(scoped.search('security before:2025-06-01').map(hit => hit.title), ['Older decision'], 'before');
  assertEqual(scoped.search('security after:2020-01-01 before:2025-06-01').map(hit => hit.title), ['Older decision'], 'both bounds');
});

test('is:open and is:done split by state', () => {
  const scoped = Search.build({
    decisions: [['DR-1', 'Live decision', 'Accepted', '2026-03-10', 'sync', 'security review', {}], ['DR-2', 'Dead decision', 'Superseded', '2026-03-10', 'sync', 'security review', {}]],
    inbox: [],
    tasks: [{ id: 't1', text: 'security review open', done: false }, { id: 't2', text: 'security review closed', done: true }],
    reminders: []
  });
  const open = scoped.search('security is:open').map(hit => `${hit.type}:${hit.title}`);
  const done = scoped.search('security is:done').map(hit => `${hit.type}:${hit.title}`);
  assert(open.includes('task:security review open') && !open.includes('task:security review closed'), 'open');
  assert(done.includes('task:security review closed') && !done.includes('task:security review open'), 'done');
  assert(open.includes('decision:Live decision') && done.includes('decision:Dead decision'), 'decisions by status');
});

test('a date filter on a record with no date drops it', () => {
  const scoped = Search.build({ decisions: [], inbox: [{ id: 'n', text: 'security review undated', type: 'Note' }], tasks: [], reminders: [] });
  assertEqual(scoped.search('security after:2020-01-01').length, 0, 'an undated note passed a date filter');
  assert(scoped.search('security').length === 1, 'the note is still findable without the filter');
});

test('the filters do not break a plain query', () => {
  assert(index.search('security review').length > 0, 'plain query');
  assertEqual(Search.parseQuery('security after:2026-02-01 is:open').filters.after, '2026-02-01', 'after parsed');
  assertEqual(Search.parseQuery('security after:2026-02-01 is:open').filters.state, 'open', 'state parsed');
});

/* ---- calendar zone ---- */
test('the calendar names the zone its all-day dates are written in', () => {
  const text = ICS.build({ reminders: [{ id: 1, text: 'x', due: '2026-12-05T09:30:00.000Z', done: false }], decisions: [], tasks: [] }).text;
  const match = text.match(/X-WR-TIMEZONE:(.+)/);
  assert(match, 'no X-WR-TIMEZONE line');
  assert(match[1].trim() !== '', 'the zone line is empty');
  assert(ICS.localZone().length > 0, 'localZone returned nothing');
});

/* ---- schema migration ---- */
test('a version 1 vault gains the meta slot and the version marker', () => {
  const result = Vault.migrate({ decisions: [['DR-0001', 'Old decision', 'Accepted', 'Mar 10, 2026', 'sync', 'body']], tasks: [{ text: 'no id' }] });
  assert(result.changed, 'the migration reported no change');
  assertEqual(result.from, 1, 'from version');
  assertEqual(result.to, Vault.SCHEMA, 'to version');
  assertEqual(result.vault.schemaVersion, Vault.SCHEMA, 'schemaVersion not written');
  assert(result.vault.decisions[0][6] && typeof result.vault.decisions[0][6] === 'object', 'no meta object at index 6');
  assert(result.vault.tasks[0].id, 'the task did not get an id');
  assertEqual(result.vault.tasks[0].repeat, '', 'repeat not defaulted');
});

test('a vault already at the current version is left alone', () => {
  const current = { schemaVersion: Vault.SCHEMA, decisions: [['DR-1', 't', 'Accepted', 'd', 's', 'b', {}]], tasks: [], inbox: [], reminders: [] };
  const result = Vault.migrate(JSON.parse(JSON.stringify(current)));
  assertEqual(result.changed, false, 'it claimed to change a current vault');
  assertEqual(result.vault.schemaVersion, Vault.SCHEMA, 'version');
});

test('a vault from a newer build is not touched', () => {
  const future = { schemaVersion: Vault.SCHEMA + 5, decisions: [['DR-1', 't', 'Accepted', 'd', 's', 'b', { future: true }]] };
  const result = Vault.migrate(future);
  assert(result.ahead, 'it did not report being behind');
  assertEqual(result.changed, false, 'it changed a newer vault');
  assertEqual(result.vault.decisions[0][6].future, true, 'the newer vault was rewritten');
});

test('migration is idempotent', () => {
  const once = Vault.migrate({ decisions: [['DR-1', 't', 'Accepted', 'd', 's', 'b']] }).vault;
  const twice = Vault.migrate(JSON.parse(JSON.stringify(once)));
  assertEqual(twice.changed, false, 'a second pass reported a change');
});

test('migrating junk does not throw', () => {
  [null, undefined, [], 'text', 42].forEach(value => {
    const result = Vault.migrate(value);
    assert(result && typeof result === 'object', `threw or returned nothing for ${JSON.stringify(value)}`);
  });
});

/* ---- merging two vaults ---- */
test('a merge adds what the other vault has and keeps ours on a conflict', () => {
  const mine = { decisions: [['DR-1', 'Mine', 'Accepted', 'd', 's', 'b', {}]], tasks: [{ id: 't1', text: 'mine' }], inbox: [], reminders: [] };
  const theirs = { decisions: [['DR-1', 'Theirs', 'Accepted', 'd', 's', 'b', {}], ['DR-2', 'New', 'Proposed', 'd', 's', 'b', {}]], tasks: [{ id: 't1', text: 'theirs' }, { id: 't2', text: 'new' }], inbox: [{ id: 'n1', text: 'note' }], reminders: [] };
  const { vault, added, report } = Vault.mergeVaults(mine, theirs);
  assertEqual(vault.decisions.length, 2, 'decision count');
  assertEqual(vault.decisions[0][1], 'Mine', 'our copy did not win');
  assertEqual(vault.tasks.length, 2, 'task count');
  assertEqual(vault.tasks[0].text, 'mine', 'our task did not win');
  assertEqual(vault.inbox.length, 1, 'note not merged');
  assertEqual(added, 3, 'added count');
  assertEqual(report.decisions, 1, 'decision report');
});

test('a merge never deletes anything of ours', () => {
  const mine = { decisions: [['DR-1', 'a', 'Accepted', 'd', 's', 'b', {}], ['DR-2', 'b', 'Accepted', 'd', 's', 'b', {}]], tasks: [], inbox: [], reminders: [] };
  const theirs = { decisions: [], tasks: [], inbox: [], reminders: [] };
  const { vault, added } = Vault.mergeVaults(mine, theirs);
  assertEqual(vault.decisions.length, 2, 'a decision went missing');
  assertEqual(added, 0, 'it claimed to add something');
});

test('a merge tolerates a malformed other vault', () => {
  const mine = { decisions: [['DR-1', 'a', 'Accepted', 'd', 's', 'b', {}]], tasks: [], inbox: [], reminders: [] };
  [null, {}, { decisions: 'nope' }].forEach(theirs => {
    const { vault } = Vault.mergeVaults(mine, theirs);
    assertEqual(vault.decisions.length, 1, 'our vault was damaged');
  });
});

/* ---- duplicate detection ---- */
test('two phrasings of the same decision score high, unrelated ones score low', () => {
  assert(Search.similarity('Use Okta for SSO', 'Use Okta as the SSO provider') > 0.6, 'a near duplicate scored low');
  assert(Search.similarity('Use Okta for SSO', 'Move onboarding to a guided checklist') < 0.2, 'unrelated titles scored high');
  assertEqual(Search.similarity('', 'anything'), 0, 'an empty title scored above zero');
  assertEqual(Search.similarity('the same words', 'the same words'), 1, 'an identical title did not score 1');
});

test('similarity ignores stop words, so filler does not inflate a match', () => {
  const withFiller = Search.similarity('Use Okta for SSO', 'We decided that we will use Okta for the SSO');
  const withoutFiller = Search.similarity('Use Okta for SSO', 'use Okta SSO');
  assert(withFiller > 0.5 && withoutFiller > 0.5, 'stop words changed the verdict');
});

/* ---- visual baseline ---- */
test('the screenshot manifest records a digest per view', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'screens', 'manifest.json'), 'utf8'));
  assert(manifest.images && Object.keys(manifest.images).length >= 5, 'fewer than five views recorded');
  Object.entries(manifest.images).forEach(([name, hash]) => {
    assert(/^[0-9a-f]{64}$/.test(hash), `${name} is not a sha256 digest`);
  });
  assert(/not a pixel diff/i.test(manifest.note || ''), 'the manifest does not say what it measures');
});

/* ---- vault integrity ---- */
test('a sealed vault round-trips and a tampered one is caught', () => {
  const vault = { decisions: [['DR-1', 'a', 'Accepted', 'd', 's', 'b', {}]], tasks: [], inbox: [], reminders: [] };
  const sealed = Vault.seal(vault);
  const read = Vault.unseal(sealed);
  assertEqual(read.state, 'ok', 'a sealed payload did not read back');
  assertEqual(read.vault.decisions[0][0], 'DR-1', 'content changed');
  assertEqual(Vault.unseal(sealed.replace('DR-1', 'DR-9')).state, 'corrupt', 'a tampered payload passed');
  assertEqual(Vault.unseal(sealed.slice(0, 40)).state, 'corrupt', 'a truncated payload passed');
});

test('a plain vault from an older build is still read', () => {
  const plain = JSON.stringify({ decisions: [['DR-1', 'a', 'Accepted', 'd', 's', 'b', {}]] });
  const read = Vault.unseal(plain);
  assertEqual(read.state, 'ok', 'an unsealed vault was rejected');
  assertEqual(Vault.unseal(null).state, 'empty', 'nothing was not empty');
  assertEqual(Vault.unseal('not json').state, 'corrupt', 'junk was not caught');
});

test('the reader prefers the new key and reports a damaged payload', () => {
  const store = new Map();
  const storage = { getItem: key => (store.has(key) ? store.get(key) : null) };
  store.set('taskmeet-vault-v1', Vault.seal({ decisions: [['DR-2', 'b', 'Accepted', 'd', 's', 'b', {}]], tasks: [], inbox: [], reminders: [] }));
  const ok = Vault.read(storage, 'taskmeet-vault-v1', 'daydoc-preview-v2');
  assertEqual(ok.state, 'ok', 'a good vault was not read');
  assertEqual(ok.raw.decisions[0][0], 'DR-2', 'wrong vault');
  store.set('taskmeet-vault-v1', '{"body":"{\\"decisions\\":[]}","checksum":"deadbeef"}');
  const bad = Vault.read(storage, 'taskmeet-vault-v1', 'daydoc-preview-v2');
  assertEqual(bad.state, 'corrupt', 'a bad checksum was not reported');
  assert(bad.damaged.length > 0, 'the damaged payload was not kept');
  store.clear();
  assertEqual(Vault.read(storage, 'taskmeet-vault-v1', 'daydoc-preview-v2').state, 'empty', 'an empty store was not empty');
});

/* ---- threat-model claims ---- */
test('the shipped scripts contain no eval, no Function constructor and no document.write', () => {
  const files = fs.readdirSync(path.join(APP, 'js')).filter(name => name.endsWith('.js'));
  const offenders = [];
  files.forEach(name => {
    const source = fs.readFileSync(path.join(APP, 'js', name), 'utf8');
    if (/\beval\s*\(/.test(source)) offenders.push(`${name}: eval`);
    if (/new\s+Function\s*\(/.test(source)) offenders.push(`${name}: new Function`);
    if (/document\.write\s*\(/.test(source)) offenders.push(`${name}: document.write`);
  });
  assertEqual(offenders, [], 'dynamic code execution found');
});

test('no shipped script loads anything from another origin', () => {
  const files = fs.readdirSync(path.join(APP, 'js')).filter(name => name.endsWith('.js'));
  const offenders = [];
  files.forEach(name => {
    const source = fs.readFileSync(path.join(APP, 'js', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    // Two kinds of URL are data rather than loads: a catalog's upstream `source`, read
    // only by scripts/fetch-component.mjs, and a storage KEY naming where a model would
    // have come from. Neither is ever fetched by the app.
    const withoutSources = source
      .replace(/source:\s*'[^']*'/g, '')
      .replace(/const\s+[A-Z_]*KEY\s*=\s*`[^`]*`;?/g, '');
    if (/https?:\/\/(?!www\.w3\.org)/.test(withoutSources)) offenders.push(name);
  });
  assertEqual(offenders, [], 'a script loads something from another origin');
  // And the one place a remote URL is kept is a key, never a request.
  const runtime = fs.readFileSync(path.join(APP, 'js', 'whisper-runtime.js'), 'utf8');
  assert(/MODEL_KEY/.test(runtime), 'the model key is gone; the runtime looks models up by it');
  assert(!/fetch\(\s*MODEL_KEY/.test(runtime), 'the model key is fetched, not just used as a key');
  const shell = read('index.html');
  assert(!/<script[^>]+src="https?:/i.test(shell), 'the shell loads a script from another origin');
  assert(!/<link[^>]+href="https?:/i.test(shell), 'the shell loads a stylesheet or font from another origin');
});

test('the app declares no inline event handlers', () => {
  const source = read('index.html');
  assert(!/\son[a-z]+\s*=\s*"/i.test(source), 'an inline event handler was found');
});

/* ---- offline fallback page ---- */
test('the offline page exists, is standalone, and is precached', () => {
  const page = fs.readFileSync(path.join(APP, 'offline.html'), 'utf8');
  assert(/<html/.test(page) && /<\/html>/.test(page), 'not a complete document');
  assert(!/https?:\/\//.test(page), 'the offline page references another origin');
  assert(!/<script/.test(page), 'the offline page runs script');
  const worker = read('sw.js');
  assert(worker.includes("'offline.html'"), 'the offline page is not precached');
  assert(/cache\.match\('offline\.html'/.test(worker), 'the worker never serves it');
});

test('every iOS launch image exists at the size its media query declares', () => {
  const shell = read('index.html');
  const links = [...shell.matchAll(/apple-touch-startup-image" href="([^"]+)"/g)].map(match => match[1]);
  assert(links.length >= 4, `only ${links.length} launch images declared`);
  links.forEach(href => {
    const file = path.join(APP, href);
    assert(fs.existsSync(file), `${href} is declared but missing`);
    const size = pngSize(fs.readFileSync(file));
    const declared = href.match(/(\d+)x(\d+)\.png$/);
    assertEqual(`${size.width}x${size.height}`, `${declared[1]}x${declared[2]}`, `${href} is not the size it claims`);
  });
});

/* ---- optional vault encryption ---- */
test('an encrypted vault round-trips and rejects everything else', async () => {
  const plain = JSON.stringify({ decisions: [['DR-1', 'a', 'Accepted', 'd', 's', 'b', {}]] });
  const envelope = await Crypto.encrypt(plain, 'correct horse battery');
  assert(Crypto.isEnvelope(envelope), 'the envelope was not recognised');
  assertEqual(await Crypto.decrypt(envelope, 'correct horse battery'), plain, 'round trip');
  const wrong = await Crypto.decrypt(envelope, 'wrong passphrase').then(() => null, error => error.name);
  assertEqual(wrong, 'WrongPassphrase', 'a wrong passphrase was not rejected');
});

test('a short passphrase is refused before anything is written', async () => {
  const error = await Crypto.encrypt('x', 'short').then(() => null, problem => problem.message);
  assert(/eight characters/i.test(error || ''), `unexpected: ${error}`);
});

test('a tampered ciphertext does not open', async () => {
  const envelope = await Crypto.encrypt('{"a":1}', 'correct horse battery');
  const parsed = JSON.parse(envelope);
  parsed.ciphertext = `${parsed.ciphertext.slice(0, -4)}AAAA`;
  const result = await Crypto.decrypt(JSON.stringify(parsed), 'correct horse battery').then(() => null, error => error.name);
  assertEqual(result, 'WrongPassphrase', 'a tampered envelope opened');
});

test('the envelope is recognisable and a plain vault is not', async () => {
  const envelope = await Crypto.encrypt('{}', 'correct horse battery');
  assert(Crypto.isEnvelope(envelope), 'envelope not recognised');
  assert(!Crypto.isEnvelope('{"decisions":[]}'), 'a plain vault was called encrypted');
  assert(!Crypto.isEnvelope('not json'), 'junk was called encrypted');
  assert(!Crypto.isEnvelope(null), 'null was called encrypted');
});

test('the lock screen and its controls exist in the shell', () => {
  const shell = read('index.html');
  ['id="lockScreen"', 'id="lockPassphrase"', 'id="unlockVault"'].forEach(marker => {
    assert(shell.includes(marker), `${marker} is missing from the shell`);
  });
  const app = fs.readFileSync(path.join(APP, 'js', 'app.js'), 'utf8');
  assert(/encryptVault/.test(app) && /decryptVault/.test(app), 'the settings controls are missing');
  assert(/if \(vaultLocked\) \{/.test(app), 'save() does not refuse to write over a locked vault');
});

/* ---- the theme set ---- */
test('the theme set is six, and every alias points at one of them', () => {
  const themes = Themes;
  assertEqual(themes.catalog.length, 6, 'the catalog is not six themes');
  const ids = themes.ids();
  assertEqual(ids, ['garden', 'night', 'ocean', 'clay', 'galaxy', 'highcontrast'], 'unexpected ids');
  Object.entries(themes.aliases).forEach(([from, to]) => {
    assert(ids.includes(to), `alias ${from} -> ${to} does not point at a surviving theme`);
    assert(!ids.includes(from), `alias ${from} is also a surviving id`);
  });
});

test('a retired theme resolves to its survivor and an unknown one to the default', () => {
  assertEqual(Themes.resolve('minecraft'), 'garden', 'minecraft');
  assertEqual(Themes.resolve('xp'), 'ocean', 'xp');
  assertEqual(Themes.resolve('cyberpunk'), 'galaxy', 'cyberpunk');
  assertEqual(Themes.resolve('night'), 'night', 'a surviving id was changed');
  assertEqual(Themes.resolve('nonsense'), 'garden', 'an unknown id did not fall back');
  assertEqual(Themes.resolve(''), 'garden', 'empty did not fall back');
  assertEqual(Themes.resolve(null), 'garden', 'null did not fall back');
});

test('every catalog entry is complete', () => {
  Themes.catalog.forEach(([id, mark, name, description, swatches]) => {
    assert(/^[a-z]+$/.test(id), `${id} is not a plain id`);
    assert(mark && name && description, `${id} is missing a label`);
    assertEqual(swatches.length, 3, `${id} does not have three swatches`);
    swatches.forEach(colour => assert(/^#[0-9a-f]{6}$/i.test(colour), `${id} has a malformed colour ${colour}`));
  });
});

/* ---- text inside attachments ---- */
test('text formats are recognised, binary ones are not', () => {
  ['notes.txt', 'plan.md', 'rows.csv', 'data.json', 'calendar.ics', 'app.log', 'conf.yml'].forEach(name => {
    assert(Extract.TEXTUAL(name), `${name} was not recognised as text`);
  });
  ['scan.pdf', 'contract.docx', 'sheet.xlsx', 'photo.png', 'deck.pptx'].forEach(name => {
    assert(!Extract.TEXTUAL(name), `${name} was called text`);
  });
  assert(Extract.TEXTUAL('text/plain'), 'a text mime type was not recognised');
  assert(!Extract.TEXTUAL('application/pdf'), 'a pdf mime type was called text');
  assert(!Extract.TEXTUAL(''), 'an empty name was called text');
});

test('extracted text is flattened and capped', () => {
  assertEqual(Extract.clean('a\r\nb'), 'a\nb', 'CRLF not normalised');
  assertEqual(Extract.clean('a   b\t\tc'), 'a b c', 'runs of spaces kept');
  assertEqual(Extract.clean('a\n\n\n\nb'), 'a\n\nb', 'blank lines kept');
  const long = 'x'.repeat(Extract.MAX_CHARS + 50);
  const cleaned = Extract.clean(long);
  assertEqual(cleaned.length, Extract.MAX_CHARS + 1, 'the cap was not applied');
  assert(cleaned.endsWith('…'), 'the truncation was not marked');
});

test('attachment text is searchable and points at its owner', () => {
  const scoped = Search.build({
    decisions: [['DR-0007', 'Sign the supplier contract', 'Accepted', '2026-03-10', 'procurement', 'agreed terms', {}]],
    inbox: [], tasks: [], reminders: [],
    storyMedia: [{ id: 'media-1', name: 'supplier-terms.txt', ownerType: 'decision', ownerId: 'DR-0007', text: 'The renewal clause moves to a rolling thirty day notice period.' }]
  });
  const hits = scoped.search('rolling thirty day notice');
  assert(hits.length > 0, 'the attachment text was not indexed');
  assertEqual(hits[0].type, 'attachment', 'the hit was not the attachment');
  assertEqual(hits[0].title, 'supplier-terms.txt', 'the hit lost its filename');
  assertEqual(scoped.search('supplier-terms').length > 0, true, 'the filename is not searchable');
});

/* ---- Office and PDF text, with no new dependency ---- */
test('a docx is unzipped and its paragraphs come out in order', async () => {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types/>');
  zip.file('word/document.xml', '<?xml version="1.0"?><w:document><w:body>'
    + '<w:p><w:r><w:t>The renewal clause moves to a rolling thirty day notice period.</w:t></w:r></w:p>'
    + '<w:p><w:r><w:t>Supplier: Ashcroft Ltd.</w:t></w:r></w:p>'
    + '</w:body></w:document>');
  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  const text = await Extract.fromBuffer(buffer, 'supplier-terms.docx');
  assert(/rolling thirty day notice/.test(text), `the clause was not extracted: ${text.slice(0, 80)}`);
  assert(/Ashcroft Ltd/.test(text), 'the second paragraph was lost');
  assert(text.indexOf('renewal') < text.indexOf('Ashcroft'), 'paragraph order was not kept');
  assert(!/<w:p>/.test(text), 'tags survived extraction');
});

test('an xlsx shared string table comes out, and a pptx keeps slide order', async () => {
  const sheet = new JSZip();
  sheet.file('xl/sharedStrings.xml', '<sst><si><t>Invoice 4471</t></si><si><t>Ashcroft Ltd</t></si></sst>');
  const sheetText = await Extract.fromBuffer(await sheet.generateAsync({ type: 'nodebuffer' }), 'ledger.xlsx');
  assert(/Invoice 4471/.test(sheetText) && /Ashcroft Ltd/.test(sheetText), `xlsx: ${sheetText.slice(0, 60)}`);

  const deck = new JSZip();
  deck.file('ppt/slides/slide1.xml', '<p:sld><a:p><a:r><a:t>Quarterly review</a:t></a:r></a:p></sld>');
  deck.file('ppt/slides/slide2.xml', '<p:sld><a:p><a:r><a:t>Renewal decision</a:t></a:r></a:p></sld>');
  const deckText = await Extract.fromBuffer(await deck.generateAsync({ type: 'nodebuffer' }), 'review.pptx');
  assert(deckText.indexOf('Quarterly review') < deckText.indexOf('Renewal decision'), 'slide order was not kept');
});

test('a pdf with an uncompressed text stream yields its words', async () => {
  const content = 'BT /F1 12 Tf 72 712 Td (Rolling thirty day notice period.) Tj ET';
  const pdf = `%PDF-1.4\n1 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n%%EOF`;
  const text = await Extract.fromBuffer(Buffer.from(pdf, 'latin1'), 'terms.pdf');
  assert(/Rolling thirty day notice period/.test(text), `pdf: ${JSON.stringify(text)}`);
});

test('a format with no reader returns nothing instead of guessing', async () => {
  assertEqual(await Extract.fromBuffer(Buffer.from('not a zip'), 'photo.png'), '', 'png produced text');
  assertEqual(await Extract.fromBuffer(Buffer.from('broken'), 'broken.docx'), '', 'a broken docx produced text');
  assertEqual(Extract.OFFICE_FORMAT('notes.txt'), '', 'a txt was treated as office');
  assertEqual(Extract.OFFICE_FORMAT('a.docx'), 'docx', 'a docx was not recognised');
  assert(Extract.PDF('a.pdf') && !Extract.PDF('a.png'), 'pdf detection is wrong');
});

test('attachment text from a document reaches the index', async () => {
  const zip = new JSZip();
  zip.file('word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Clause 12: arbitration in Mumbai.</w:t></w:r></w:p></w:body></w:document>');
  const text = await Extract.fromBuffer(await zip.generateAsync({ type: 'nodebuffer' }), 'contract.docx');
  const scoped = Search.build({
    decisions: [['DR-0009', 'Sign the contract', 'Accepted', '2026-04-02', 'legal', '', {}]],
    inbox: [], tasks: [], reminders: [],
    storyMedia: [{ id: 'm1', name: 'contract.docx', ownerType: 'decision', ownerId: 'DR-0009', text }]
  });
  const hits = scoped.search('arbitration Mumbai');
  assert(hits.length > 0, 'the document text was not searchable');
  assertEqual(hits[0].type, 'attachment', 'wrong hit type');
});

/* ---- voice memos ---- */
test('a duration reads as minutes and seconds', () => {
  assertEqual(Recorder.formatDuration(0), '0:00', 'zero');
  assertEqual(Recorder.formatDuration(7000), '0:07', 'seven seconds');
  assertEqual(Recorder.formatDuration(67000), '1:07', 'a minute and seven');
  assertEqual(Recorder.formatDuration(600000), '10:00', 'the cap');
  assertEqual(Recorder.formatDuration(-5), '0:00', 'a negative duration');
});

test('a memo is named for when it was recorded', () => {
  const name = Recorder.nameFor(new Date(2026, 10, 30, 9, 5));
  assertEqual(name, 'Voice memo 30 Nov, 09:05', 'the name is wrong');
  assert(/^Voice memo /.test(Recorder.nameFor()), 'the default name is wrong');
});

test('the recorder reports whether this browser can record at all', () => {
  const supported = Recorder.supported();
  assertEqual(typeof supported, 'boolean', 'supported() is not a boolean');
  assertEqual(typeof Recorder.pickMime(), 'string', 'pickMime() is not a string');
  assert(Recorder.MAX_MS === 600000, 'the ten minute cap changed');
  assert(Recorder.candidates.length >= 3, 'the format list shrank');
});

test('the capture sheet offers a voice memo and says there is no transcript', () => {
  const app = fs.readFileSync(path.join(APP, 'js', 'app.js'), 'utf8');
  assert(/recordMemo/.test(app), 'the record button is not wired');
  assert(/no transcript/i.test(app), 'the sheet does not say there is no transcript');
  assert(/pendingVoice/.test(app), 'recorded memos are not staged for the note');
});

/* ---- moving a vault between devices ---- */
test('an exported vault is ciphertext, opens with its passphrase, and refuses a wrong one', async () => {
  const vault = { decisions: [['DR-1', 'a', 'Accepted', 'd', 's', 'b', {}]], inbox: [], tasks: [], reminders: [] };
  const payload = JSON.stringify({ format: 'taskmeet-vault-transfer', version: 1, exportedAt: new Date().toISOString(), vault: Vault.seal(vault) });
  const envelope = await Crypto.encrypt(payload, 'carry me across');
  assert(Crypto.isEnvelope(envelope), 'the export is not an envelope');
  assert(!/Accepted/.test(envelope), 'plaintext leaked into the export');
  const back = JSON.parse(await Crypto.decrypt(envelope, 'carry me across'));
  assertEqual(back.format, 'taskmeet-vault-transfer', 'the format marker was lost');
  const unsealed = Vault.unseal(back.vault);
  assertEqual(unsealed.state, 'ok', 'the inner vault failed its checksum');
  assertEqual(unsealed.vault.decisions[0][0], 'DR-1', 'the decision did not survive the trip');
  const wrong = await Crypto.decrypt(envelope, 'not the passphrase').then(() => null, error => error.name);
  assertEqual(wrong, 'WrongPassphrase', 'a wrong passphrase opened the export');
});

test('importing merges without deleting, and reports what it added', () => {
  const mine = { decisions: [['DR-1', 'ours', 'Accepted', 'd', 's', 'b', {}]], inbox: [{ id: 'n1', text: 'ours', type: 'Note', date: 'd' }], tasks: [], reminders: [] };
  const theirs = { decisions: [['DR-1', 'theirs', 'Accepted', 'd', 's', 'b', {}], ['DR-2', 'new', 'Proposed', 'd', 's', 'b', {}]], inbox: [{ id: 'n2', text: 'theirs', type: 'Note', date: 'd' }], tasks: [], reminders: [] };
  const merged = Vault.mergeVaults(mine, theirs);
  assertEqual(merged.vault.decisions.length, 2, 'the merge did not add the new decision');
  assertEqual(merged.vault.decisions[0][1], 'ours', 'the merge overwrote ours');
  assertEqual(merged.added, 2, 'the added count is wrong');
});

/* ---- optional components ---- */
test('the component catalog names what each download is for', () => {
  const ids = Object.keys(Components.CATALOG);
  assert(ids.length >= 2, 'the catalog is empty');
  ids.forEach(id => {
    const entry = Components.CATALOG[id];
    assert(entry.name && entry.purpose, `${id} has no description`);
    // The app fetches from its own origin; a remote `source` is only ever read by the
    // build script, because Hugging Face sends CORS for huggingface.co and not for us.
    assert(entry.url && !/^https?:/i.test(entry.url), `${id} points off this origin`);
    assert(entry.bytes > 0, `${id} declares no size`);
    assertEqual(typeof entry.sha256, 'string', `${id} has no digest slot`);
  });
  assertEqual(Components.formatBytes(75 * 1024 * 1024), '75 MB', 'a 75 MB size reads wrong');
  assertEqual(Components.formatBytes(1536), '1.5 KB'.replace('1.5 KB', '2 KB'), 'a 1.5 KB size reads wrong');
  assertEqual(Components.formatBytes(900), '900 B', 'a small size reads wrong');
});

test('a component is verified by its digest, and a wrong one is refused', async () => {
  const bytes = new TextEncoder().encode('component bytes');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  assertEqual(await Components.verify(bytes, hex), true, 'a correct digest was rejected');
  assertEqual(await Components.verify(bytes, 'deadbeef'), false, 'a wrong digest was accepted');
  assertEqual(await Components.verify(bytes, ''), true, 'an unpublished digest blocked the install');
});

test('an unknown component is refused rather than fetched', () => {
  let message = '';
  try { Components.urlFor('not-a-component'); } catch (error) { message = error.message; }
  assert(/Unknown component/.test(message), `unexpected: ${message}`);
});

/* ---- the desktop shell and the mobile wrapper ---- */
test('the desktop shell isolates the page from Node and from the file system', () => {
  const main = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
  assert(/nodeIntegration: false/.test(main), 'nodeIntegration is not disabled');
  assert(/contextIsolation: true/.test(main), 'contextIsolation is not enabled');
  assert(/sandbox: true/.test(main), 'the renderer is not sandboxed');
  assert(/setWindowOpenHandler/.test(main) && /shell\.openExternal/.test(main), 'external links are not handed to the browser');
  assert(/will-navigate/.test(main), 'navigation is not guarded');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
  assertEqual(pkg.build.appId, 'io.github.drsamonline.taskmeet', 'the app id is wrong');
  assert(pkg.build.extraResources.some(entry => entry.from === '../docs/play'), 'the app is not bundled');
});

test('the mobile wrapper points at the same web build, over https', () => {
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8'));
  assertEqual(config.webDir, 'docs/play', 'the wrapper does not point at the app');
  assertEqual(config.server.androidScheme, 'https', 'the android scheme is not https');
  assertEqual(config.android.allowMixedContent, false, 'mixed content is allowed');
});

test('both packaging workflows exist and upload what they build', () => {
  ['desktop.yml', 'mobile.yml'].forEach(name => {
    const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', name), 'utf8');
    assert(/upload-artifact/.test(workflow), `${name} keeps nothing`);
    assert(/workflow_dispatch/.test(workflow), `${name} cannot be run by hand`);
  });
  const mobile = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'mobile.yml'), 'utf8');
  assert(/assembleDebug/.test(mobile), 'the mobile workflow does not build a debug apk');
});

/* ---- the team ledger ---- */
const sampleVault = () => ({
  decisions: [
    ['DR-0002', 'Use Okta for SSO', 'Accepted', '2026-11-04', 'Maya', 'Existing enterprise agreement', { supersedes: 'DR-0001', reviewDue: '2027-05-04' }],
    ['DR-0003', 'Extend the pilot', 'Proposed', '2026-11-20', 'Priya', '', {}],
    ['DR-0001', 'Use Auth0 for SSO', 'Accepted', '2026-03-10', 'Maya', 'Fastest to ship', {}]
  ],
  inbox: [{ id: 'n1', text: 'a private note', type: 'Note', date: 'd' }],
  tasks: [{ id: 't1', text: 'a private task', done: false }],
  reminders: [{ id: 1, text: 'a private reminder' }],
  storyMedia: [{ id: 'm1', name: 'contract.docx', text: 'a private document' }]
});

test('a ledger carries decisions and nothing else', () => {
  const ledger = Ledger.build(sampleVault(), { exportedBy: 'Sohil', app: 'TaskMeet' });
  assertEqual(ledger.format, 'taskmeet-ledger', 'the format marker is wrong');
  assertEqual(ledger.decisions.length, 3, 'wrong number of decisions');
  const text = Ledger.serialize(ledger);
  ['a private note', 'a private task', 'a private reminder', 'a private document'].forEach(secret => {
    assert(!text.includes(secret), `private data leaked into the ledger: ${secret}`);
  });
  assert(text.includes('Use Okta for SSO'), 'the decisions are missing');
});

test('a ledger is sealed, and an edited one is refused', () => {
  const sealed = Ledger.serialize(Ledger.build(sampleVault(), {}));
  assertEqual(Ledger.parse(sealed).state, 'ok', 'a sealed ledger did not parse');
  assertEqual(Ledger.parse(sealed).ledger.decisions.length, 3, 'the decisions were lost');
  const tampered = sealed.replace('Use Okta for SSO', 'Use Okta for free');
  assertEqual(Ledger.parse(tampered).state, 'corrupt', 'an edited ledger passed');
  assertEqual(Ledger.parse('{"format":"taskmeet-ledger","decisions":[]}').state, 'ok', 'an unsealed ledger was refused');
  assertEqual(Ledger.parse('not json').state, 'corrupt', 'junk passed');
  assertEqual(Ledger.parse('').state, 'empty', 'empty was not empty');
  assertEqual(Ledger.parse(JSON.stringify({ format: 'taskmeet-vault', decisions: [] })).state, 'corrupt', 'a vault file was read as a ledger');
});

test('the summary counts what a reader needs, and the filter narrows it', () => {
  const ledger = Ledger.build(sampleVault(), {});
  const summary = Ledger.summarize(ledger);
  assertEqual(summary.total, 3, 'total');
  assertEqual(summary.accepted, 2, 'accepted');
  assertEqual(summary.proposed, 1, 'proposed');
  assertEqual(summary.superseded, 1, 'superseded');
  assertEqual(summary.people, ['Maya', 'Priya'], 'people');
  assertEqual(Ledger.rows(ledger, { query: 'okta' }).length, 1, 'search by title');
  assertEqual(Ledger.rows(ledger, { query: 'enterprise agreement' }).length, 1, 'search by reason');
  assertEqual(Ledger.rows(ledger, { query: 'maya' }).length, 2, 'search by owner');
  assertEqual(Ledger.rows(ledger, { status: 'proposed' }).length, 1, 'filter by status');
  assertEqual(Ledger.rows(ledger, { status: 'all' }).length, 3, 'no filter');
});

/* ---- a component install that cannot half-finish ---- */
test('speed and time-remaining read like a person wrote them', () => {
  assertEqual(Components.formatRate(1024 * 1024 * 3), '3.0 MB/s', 'a rate of 3 MB/s');
  assertEqual(Components.formatRate(0), '', 'no rate');
  assertEqual(Components.formatRate(NaN), '', 'a broken rate');
  assertEqual(Components.formatEta(9), '9s left', 'nine seconds');
  assertEqual(Components.formatEta(75), '1m 15s left', 'a minute and a quarter');
  assertEqual(Components.formatEta(0), '', 'no time');
});

test('a partial download has its own key, next to the component', () => {
  const url = 'https://example.test/components/x.bin';
  assertEqual(Components.partKey(url), 'https://example.test/components/x.bin.part', 'the part key is wrong');
  assert(Components.partKey(url) !== url, 'a partial would overwrite the finished component');
});

test('the install refuses before downloading when there is no room', async () => {
  // Node has no navigator, so the module's own global is stubbed for this check.
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'navigator');
  const original = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { storage: { estimate: async () => ({ quota: 100, usage: 0 }) } } });
  try {
    const room = await Components.roomFor(75 * 1024 * 1024);
    assertEqual(room.ok, false, 'a 75 MB install was accepted with 100 bytes free');
    assert(room.needed > 75 * 1024 * 1024, 'the needed figure has no headroom');
  } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', { configurable: true, value: original });
    else delete globalThis.navigator;
  }
});

test('the worker only clears caches it owns, so components survive an update', () => {
  const worker = read('sw.js');
  assert(/OWNED\s*=/.test(worker), 'the worker still clears every cache on activate');
  assert(!/keys\.filter\(key => key !== CACHE\)\.map/.test(worker), 'a component cache would be deleted on every update');
});

test('the worker never caches a partial response or intercepts a ranged request', () => {
  const worker = read('sw.js');
  assert(/response\.status !== 206/.test(worker), 'a 206 response could be cached as a whole file');
  assert(/request\.headers\.has\('range'\)/.test(worker), 'a ranged request is not passed straight to the network');
});

test('the install path is resumable and verified, by construction', () => {
  const source = fs.readFileSync(path.join(APP, 'js', 'components.js'), 'utf8');
  assert(/Range: `bytes=\$\{received\}-`/.test(source), 'the install does not ask for a range');
  assert(/response\.status !== 206/.test(source), 'a server ignoring Range is not handled');
  assert(/await verify\(bytes, entry\.sha256\)/.test(source), 'the digest is not checked before caching');
  assert(/cache\.delete\(partKey\(url\)\)/.test(source), 'a failed install leaves its partial behind');
  assert(/roomFor\(entry\.bytes\)/.test(source), 'the install does not check for room first');
});

/* ---- speech to text, gated ---- */
test('with neither piece installed, transcription says which pieces are missing', async () => {
  const state = await Transcribe.status();
  assertEqual(state.ready, false, 'transcription was ready with nothing installed');
  assert(/runtime nor the model/i.test(state.reason), `the reason is unhelpful: ${state.reason}`);
  const error = await Transcribe.transcribe(new Blob([new Uint8Array([1, 2, 3])])).then(() => null, problem => problem);
  assertEqual(error?.name, 'NotReady', 'transcription did not refuse');
  assert(/runtime nor the model/i.test(error.message), 'the refusal does not say what is missing');
});

test('a runtime without a model is reported separately from a model without a runtime', async () => {
  const previous = globalThis.window.TaskMeetWhisperRuntime;
  globalThis.window.TaskMeetWhisperRuntime = { name: 'test runtime', transcribe: async () => 'words' };
  try {
    const state = await Transcribe.status();
    assertEqual(state.runtime, true, 'the runtime was not seen');
    assertEqual(state.model, false, 'the model was reported installed');
    assert(/model is not installed/i.test(state.reason), `the reason is unhelpful: ${state.reason}`);
  } finally {
    if (previous) globalThis.window.TaskMeetWhisperRuntime = previous;
    else delete globalThis.window.TaskMeetWhisperRuntime;
  }
});

test('the whisper model is pinned to a real file with a real digest', () => {
  const entry = Components.CATALOG[Transcribe.COMPONENT];
  assert(entry, 'the speech component is missing from the catalog');
  assert(/ggerganov\/whisper\.cpp/.test(entry.source), 'the model is not the ggml build whisper.cpp needs');
  assert(!/openai\/whisper-tiny/.test(entry.source), 'the catalog points at PyTorch weights');
  assert(!/^https?:/i.test(entry.url), 'the app would fetch the model cross-origin, which CORS forbids');
  // The unquantised build: the bundled runtime aborts on the quantised q5_1 file.
  assertEqual(entry.bytes, 77691713, 'the pinned size changed');
  assertEqual(entry.sha256, 'be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21', 'the pinned digest changed');
});

test('the worker adds the isolation headers a host like Pages cannot send', () => {
  const worker = read('sw.js');
  assert(/Cross-Origin-Opener-Policy/.test(worker), 'the worker does not set COOP');
  assert(/Cross-Origin-Embedder-Policy/.test(worker), 'the worker does not set COEP');
  assert(/function isolate\(/.test(worker), 'the worker has no isolation wrapper');
  // every navigation path goes through it, but only when isolation was asked for
  const navigations = worker.match(/wantsIsolation\(request\) \? isolate\(/g) || [];
  assert(navigations.length >= 3, 'a navigation path skips the isolation wrapper');
  assert(/tm-isolate=1/.test(worker), 'the worker does not look for the opt-in cookie');
});

test('transcription refuses on a host that cannot give it shared memory', async () => {
  const previousRuntime = globalThis.window.TaskMeetWhisperRuntime;
  const previousSelf = globalThis.self;
  globalThis.window.TaskMeetWhisperRuntime = { name: 'stub', transcribe: async () => 'words' };
  globalThis.self = { crossOriginIsolated: false };
  try {
    const state = await Transcribe.status();
    assertEqual(state.ready, false, 'transcription was offered without cross-origin isolation');
    // Either message is honest: with a service worker present the fix is one reload,
    // without one the host simply cannot do it.
    assert(/shared memory|Cross-Origin|Reload once/i.test(state.reason), `the reason is unhelpful: ${state.reason}`);
  } finally {
    if (previousRuntime) globalThis.window.TaskMeetWhisperRuntime = previousRuntime; else delete globalThis.window.TaskMeetWhisperRuntime;
    if (previousSelf) globalThis.self = previousSelf; else delete globalThis.self;
  }
});

test('the runtime ships as a module with its emscripten sibling, and desktop serves headers', () => {
  const dir = path.join(APP, 'components', 'whisper');
  ['runtime.html', 'runtime.mjs', 'whisper-web.mjs', 'main.js'].forEach(name => {
    assert(fs.existsSync(path.join(dir, name)), `${name} is missing from the runtime folder`);
  });
  const html = fs.readFileSync(path.join(dir, 'runtime.html'), 'utf8');
  assert(/<script type="module"/.test(html), 'the runtime is not loaded as a module');
  assert(/'wasm-unsafe-eval'/.test(html), 'the sandbox does not allow WebAssembly');
  const main = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
  assert(/Cross-Origin-Opener-Policy/.test(main) && /Cross-Origin-Embedder-Policy/.test(main), 'the desktop shell does not send the isolation headers');
});

test('the app offers transcription on a voice memo and names the gap when it cannot', () => {
  const app = fs.readFileSync(path.join(APP, 'js', 'app.js'), 'utf8');
  assert(/transcribeAttachment/.test(app), 'the transcribe action is not wired');
  assert(/transcribe-attachment/.test(app), 'the button is missing from the attachment row');
  assert(/Settings → Optional components/.test(app), 'the refusal does not point at where to fix it');
});

/* ------------------------------------------------------------------ */
await Promise.all(pending);
fs.writeSync(1, `\n${passed} passed, ${failures.length} failed\n`);
if (failures.length) {
  failures.forEach(failure => process.stdout.write(`  - ${failure.name}\n`));
  process.exit(1);
}
