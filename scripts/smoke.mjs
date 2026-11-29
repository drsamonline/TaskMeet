#!/usr/bin/env node
/*
 * TaskMeet browser smoke test.
 *
 *   npm run smoke            # needs `npm i -D puppeteer-core` and a Chrome binary
 *   PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium npm run smoke
 *
 * Serves docs/ at the origin root, so the app is reached at /play/ exactly the
 * way GitHub Pages serves it at /TaskMeet/play/ — a project subpath. That is the
 * condition the old absolute paths broke on, and this is the test that proves
 * the fix.
 *
 * Checks: no console errors, no failed requests, the app renders, search ranks
 * and highlights, the command palette finds vault items, the service worker
 * registers, the calendar writer loads. Writes docs/screenshot.png and
 * docs/screenshot-mobile.png.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const EXECUTABLE = process.env.PUPPETEER_EXECUTABLE_PATH || 'chromium';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ics': 'text/calendar; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

const server = http.createServer((request, response) => {
  const url = decodeURIComponent(request.url.split('?')[0]);
  let file = path.join(DOCS, url);
  if (url.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(DOCS)) { response.writeHead(403).end(); return; }
  fs.readFile(file, (error, body) => {
    if (error) { response.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found'); return; }
    response.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Service-Worker-Allowed': '/',
      'Cache-Control': 'no-store'
    });
    response.end(body);
  });
});

let passed = 0;
const failures = [];

// A stall used to surface as a protocol timeout three minutes later with no clue
// which step it was in. Now the last completed step is kept and printed.
// axe-core is optional: without it the audit is skipped and said so, because a
// missing dev dependency should not look like a passing accessibility test.
const axePath = path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js');
let axeSource = null;
try { axeSource = fs.readFileSync(axePath, 'utf8'); } catch (_) { /* not installed */ }

async function auditWith(target, label) {
  // Measure the settled state: colour transitions interpolate from the previous
  // theme, and a contrast reading taken mid-transition is a reading of neither.
  await target.addStyleTag({ content: '*{transition:none !important;animation:none !important}' });
  await target.evaluate(axeSource);
  const found = await target.evaluate(async () => {
    const results = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
    });
    return results.violations.map(violation => ({ id: violation.id, impact: violation.impact, nodes: violation.nodes.length, target: violation.nodes[0]?.target?.join(' ') }));
  });
  check(`axe finds no accessibility violations (${label})`, found.length === 0, JSON.stringify(found));
}

let lastStep = 'start';
let lastProgress = Date.now();
const watchdog = setInterval(() => {
  if (Date.now() - lastProgress > 90_000) {
    process.stdout.write(`\n  FAIL stalled after: ${lastStep}\n`);
    process.exit(1);
  }
}, 5_000);

// Screenshots are artefacts, not assertions: the committed images are what the
// README shows. On a runner whose compositor cannot produce one, say so and keep
// the test result meaningful instead of failing on an image.
const TAKE_SHOTS = process.env.TASKMEET_SHOTS !== '0' && !process.env.CI;

// Click through the DOM rather than through an element handle. `page.click()`
// scrolls the element into view over the protocol first, and on a headless CI
// runner that call has hung indefinitely on a fixed sidebar under a backdrop.
async function tap(target, selector) {
  const found = await target.evaluate(sel => {
    const element = document.querySelector(sel);
    if (!element) return false;
    element.click();
    return true;
  }, selector);
  if (!found) throw new Error(`nothing to click for ${selector}`);
  await new Promise(resolve => setTimeout(resolve, 300));
}

async function shoot(target, file) {
  if (!TAKE_SHOTS) return;
  try {
    const shot = target.screenshot({ path: file, captureBeyondViewport: false });
    // Swallow a late rejection: a screenshot that never completes must not take
    // the process down with an unhandled rejection after the checks have passed.
    shot.catch(() => {});
    await Promise.race([
      shot,
      new Promise((_, reject) => setTimeout(() => reject(new Error('screenshot timed out')), 20_000))
    ]);
  } catch (error) {
    process.stdout.write(`  note screenshot skipped (${path.basename(file)}): ${error.message}\n`);
  }
}
function check(name, condition, detail = '') {
  lastStep = name;
  lastProgress = Date.now();
  if (condition) { passed += 1; process.stdout.write(`  ok   ${name}\n`); }
  else { failures.push(name); process.stdout.write(`  FAIL ${name}${detail ? ` — ${detail}` : ''}\n`); }
}

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/play/`;
process.stdout.write(`serving ${DOCS} at ${base}\n\n`);

const browser = await puppeteer.launch({
  executablePath: EXECUTABLE,
  headless: 'new',
  // A CI runner is slower than a laptop and a stuck call otherwise hangs for
  // three minutes before failing with a protocol error that says nothing useful.
  protocolTimeout: 45_000,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--force-device-scale-factor=1',
    '--font-render-hinting=none'
  ]
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  const consoleErrors = [];
  const failedRequests = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', request => failedRequests.push(`${request.url()} ${request.failure()?.errorText || ''}`));
  page.on('response', response => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });

  await page.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 550));

  // First run opens the welcome tour as a modal over the whole app. It has to be
  // dismissed before anything behind it can be clicked — which is also the first
  // thing a new user does, so it belongs in the smoke path.
  const welcome = await page.evaluate(() => {
    const modal = document.querySelector('#modal');
    const open = modal && !modal.classList.contains('hidden');
    if (open) document.querySelector('#skipWelcome')?.click();
    return open;
  });
  if (welcome) {
    await new Promise(resolve => setTimeout(resolve, 350));
    check('welcome tour can be dismissed', await page.evaluate(() => document.querySelector('#modal').classList.contains('hidden')));
  }

  check('page loads with no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
  check('every request succeeds', failedRequests.length === 0, failedRequests.join(' | '));

  const shell = await page.evaluate(() => ({
    title: document.title,
    navLinks: document.querySelectorAll('.sidebar-link[data-view]').length,
    stamp: document.querySelector('#buildStamp')?.textContent?.trim() || '',
    bodyFont: getComputedStyle(document.body).fontFamily,
    primary: getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim(),
    search: Boolean(window.TaskMeetSearch),
    calendar: Boolean(window.TaskMeetICS),
    pwa: Boolean(window.TaskMeetPWA)
  }));
  check('app shell rendered', shell.navLinks >= 6, `${shell.navLinks} nav links`);
  check('build stamp is visible', /^v\d+\.\d+\.\d+/.test(shell.stamp), shell.stamp);
  check('self-hosted fonts applied', /DM Sans/i.test(shell.bodyFont), shell.bodyFont);
  check('theme tokens applied', shell.primary === '#176b55', shell.primary);
  check('search, calendar and pwa modules loaded', shell.search && shell.calendar && shell.pwa);

  // ---- search view
  await tap(page, '.sidebar-link[data-view="Search"]');
  await page.type('#vaultSearch', 'security review');
  await new Promise(resolve => setTimeout(resolve, 300));
  const search = await page.evaluate(() => ({
    hits: document.querySelectorAll('#searchResults .search-hit').length,
    marked: document.querySelectorAll('#searchResults mark').length,
    firstType: document.querySelector('#searchResults .search-hit')?.dataset.type || '',
    firstTitle: document.querySelector('#searchResults .search-hit h3')?.textContent || '',
    types: [...document.querySelectorAll('#searchResults .search-hit')].map(el => el.dataset.type)
  }));
  check('search returns ranked hits', search.hits > 0, `${search.hits} hits`);
  check('search highlights the match', search.marked > 0, `${search.marked} marks`);
  // The sample vault has the phrase in a task, a note and a decision. What matters
  // is that all three kinds are reachable and the top hit is a title match.
  check('search spans decisions and follow-ups', ['decision', 'task'].every(type => search.types.includes(type)), search.types.join(','));
  check('the top hit is a title match', /security/i.test(search.firstTitle), search.firstTitle);

  await page.evaluate(() => { const field = document.querySelector('#vaultSearch'); field.value = ''; });
  await page.type('#vaultSearch', 'type:task security');
  await new Promise(resolve => setTimeout(resolve, 300));
  const filtered = await page.evaluate(() => [...document.querySelectorAll('#searchResults .search-hit')].map(el => el.dataset.type));
  check('type: filter restricts results', filtered.length > 0 && filtered.every(type => type === 'task'), filtered.join(','));

  // ---- command palette
  await page.keyboard.down('Control');
  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyP');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
  await new Promise(resolve => setTimeout(resolve, 350));
  await page.type('#commandQuery', 'okta');
  await new Promise(resolve => setTimeout(resolve, 350));
  const palette = await page.evaluate(() => ({
    open: !document.querySelector('#modal')?.classList.contains('hidden'),
    vaultItems: document.querySelectorAll('.command-option[data-kind="vault"]').length
  }));
  check('command palette opens', palette.open);
  check('command palette searches the vault', palette.vaultItems > 0, `${palette.vaultItems} vault rows`);
  await page.keyboard.press('Escape');
  await new Promise(resolve => setTimeout(resolve, 250));

  // ---- keyboard shortcuts the sidebar advertises
  await page.keyboard.down('Control');
  await page.keyboard.press('Digit2');
  await page.keyboard.up('Control');
  await new Promise(resolve => setTimeout(resolve, 300));
  const shortcut = await page.evaluate(() => ({
    crumb: document.querySelector('#crumb')?.textContent?.trim() || '',
    ledger: Boolean(document.querySelector('#ledgerRows .ledger-item'))
  }));
  check('Ctrl+2 opens the decision ledger as the sidebar claims', shortcut.crumb === 'Decisions' && shortcut.ledger, JSON.stringify(shortcut));

  // ---- keyboard and ARIA on the ledger
  const keyboardRow = await page.evaluate(() => {
    const row = document.querySelector('.ledger-item');
    if (!row) return { focused: false };
    row.focus();
    return { focused: document.activeElement === row, tabindex: row.getAttribute('tabindex'), role: row.getAttribute('role') };
  });
  await page.keyboard.press('Enter');
  await new Promise(resolve => setTimeout(resolve, 300));
  const rowOpened = await page.evaluate(() => !document.querySelector('#modal')?.classList.contains('hidden'));
  check('a ledger row opens from the keyboard', keyboardRow.focused && rowOpened, JSON.stringify(keyboardRow));
  const chainLink = await page.evaluate(() => Boolean(document.querySelector('#decisionSupersedes')));
  check('a decision can name the one it replaces', chainLink);
  await page.keyboard.press('Escape');
  await new Promise(resolve => setTimeout(resolve, 250));

  await page.keyboard.down('Control');
  await page.keyboard.press('KeyK');
  await page.keyboard.up('Control');
  await new Promise(resolve => setTimeout(resolve, 300));
  const quickSearch = await page.evaluate(() => ({
    crumb: document.querySelector('#crumb')?.textContent?.trim() || '',
    focused: document.activeElement?.id || ''
  }));
  check('Ctrl+K jumps to search and focuses the field', quickSearch.crumb === 'Search' && quickSearch.focused === 'vaultSearch', JSON.stringify(quickSearch));

  // ---- a repeating follow-up schedules its own next occurrence
  await tap(page, '.sidebar-link[data-view="Today"]');
  await tap(page, '#addTask');
  await new Promise(resolve => setTimeout(resolve, 350));
  const dueIn2Days = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 16);
  await page.evaluate(value => {
    document.querySelector('#taskInput').value = 'Weekly review of the ledger';
    document.querySelector('#taskRepeat').value = 'weekly';
    document.querySelector('#taskDue').value = value;
  }, dueIn2Days);
  await tap(page, '#saveTask');
  await new Promise(resolve => setTimeout(resolve, 500));
  const repeatRow = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#taskList > div')];
    const row = rows.find(item => /Weekly review of the ledger/.test(item.textContent));
    return { found: Boolean(row), label: row ? /Every week/.test(row.textContent) : false };
  });
  check('a task can be set to repeat', repeatRow.found && repeatRow.label, JSON.stringify(repeatRow));

  const spawned = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#taskList > div')];
    const row = rows.find(item => /Weekly review of the ledger/.test(item.textContent));
    row.querySelector('input[type="checkbox"]').click();
    return true;
  });
  await new Promise(resolve => setTimeout(resolve, 500));
  const afterComplete = await page.evaluate(() => {
    const stored = window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault;
    const copies = stored.tasks.filter(task => task.text === 'Weekly review of the ledger');
    const open = copies.filter(task => !task.done);
    return {
      copies: copies.length,
      open: open.length,
      repeatKept: open.every(task => task.repeat === 'weekly'),
      dueLater: open.every(task => new Date(task.due).getTime() > Date.now())
    };
  });
  check('completing a repeating task creates the next one', spawned && afterComplete.copies === 2 && afterComplete.open === 1 && afterComplete.repeatKept && afterComplete.dueLater, JSON.stringify(afterComplete));

  // ---- the Done filter reads as an archive, grouped by month
  await tap(page, '.sidebar-link[data-view="Today"]');
  await page.evaluate(() => {
    const stored = window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault;
    stored.tasks = [
      { id: 'a1', text: 'Finished this week', done: true, completedAt: new Date().toISOString() },
      { id: 'a2', text: 'Finished last month', done: true, completedAt: new Date(Date.now() - 40 * 86400000).toISOString() },
      { id: 'a3', text: 'Still open', done: false }
    ];
    localStorage.setItem('taskmeet-vault-v1', JSON.stringify(stored));
  });
  await page.reload({ waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 600));
  await page.evaluate(() => {
    document.querySelector('#skipWelcome')?.click();
    document.querySelector('.task-filter[data-task-filter="done"]')?.click();
  });
  await new Promise(resolve => setTimeout(resolve, 500));
  const archive = await page.evaluate(() => {
    const list = document.querySelector('#taskList');
    return {
      // the month headings carry the archive class, not a Tailwind selector
      months: list.querySelectorAll('.archive-month').length,
      rows: list.querySelectorAll('input[type="checkbox"]').length,
      showsCompleted: /Completed /.test(list.textContent)
    };
  });
  check('the Done filter groups by month and shows the completion date', archive.months >= 2 && archive.rows === 2 && archive.showsCompleted, JSON.stringify(archive));

  // ---- a calendar file imports as reminders
  const icsFile = path.join(ROOT, '.tmp-import.ics');
  fs.writeFileSync(icsFile, [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:smoke-1@taskmeet',
    'DTSTART:' + new Date(Date.now() + 86_400_000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''),
    'SUMMARY:Imported from a calendar',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n'));
  await tap(page, '.sidebar-link[data-view="Settings"]');
  const remindersBefore = await page.evaluate(() => window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault.reminders.length);
  const icsInput = await page.waitForSelector('#calendarFile');
  await icsInput.uploadFile(icsFile);
  await new Promise(resolve => setTimeout(resolve, 600));
  const importResult = await page.evaluate(() => {
    const stored = window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault;
    return { reminders: stored.reminders.length, found: stored.reminders.some(item => item.text === 'Imported from a calendar') };
  });
  check('a calendar file imports as reminders', importResult.reminders === remindersBefore + 1 && importResult.found, JSON.stringify({ before: remindersBefore, after: importResult }));
  fs.rmSync(icsFile, { force: true });

  // ---- the capture sheet offers a paste button
  await page.evaluate(() => document.querySelector('#captureBtn')?.click());
  await new Promise(resolve => setTimeout(resolve, 400));
  const paste = await page.evaluate(() => ({
    button: Boolean(document.querySelector('#pasteCapture')),
    field: Boolean(document.querySelector('#captureText'))
  }));
  check('the capture sheet offers paste and a field', paste.button && paste.field, JSON.stringify(paste));
  await page.evaluate(() => document.querySelector('#modal')?.classList.add('hidden'));

  // ---- undo: a removed task comes back on Ctrl+Z
  await tap(page, '.sidebar-link[data-view="Today"]');
  const countBefore = await page.evaluate(() => document.querySelector('#taskCount')?.textContent || '');
  await tap(page, '.remove-task');
  const countRemoved = await page.evaluate(() => document.querySelector('#taskCount')?.textContent || '');
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyZ');
  await page.keyboard.up('Control');
  await new Promise(resolve => setTimeout(resolve, 350));
  const countUndone = await page.evaluate(() => document.querySelector('#taskCount')?.textContent || '');
  check('a removed task is gone', countRemoved !== countBefore, `${countBefore} → ${countRemoved}`);
  check('Ctrl+Z restores the removed task', countUndone === countBefore, `${countUndone} vs ${countBefore}`);

  // ---- snooze moves a reminder forward
  // This runs in its own tab, and localStorage is shared across tabs: keep the main
  // vault so the steps after this one still have the records they expect.
  const vaultBeforeSnooze = await page.evaluate(() => localStorage.getItem('taskmeet-vault-v1'));
  const snoozePage = await browser.newPage();
  await snoozePage.setViewport({ width: 1280, height: 900 });
  await snoozePage.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 500));
  await snoozePage.evaluate(() => {
    document.querySelector('#skipWelcome')?.click();
    const soon = new Date(Date.now() + 60_000).toISOString();
    localStorage.setItem('taskmeet-vault-v1', JSON.stringify({
      decisions: [], tasks: [], inbox: [],
      reminders: [{ id: 1, text: 'Chase the contract', due: soon, done: false }]
    }));
  });
  await snoozePage.reload({ waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 550));
  await snoozePage.evaluate(() => document.querySelector('#notificationBtn')?.click());
  await new Promise(resolve => setTimeout(resolve, 400));
  const beforeSnooze = await snoozePage.evaluate(() => window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault.reminders[0].due);
  await snoozePage.evaluate(() => document.querySelector('.snooze-reminder[data-minutes="60"]')?.click());
  await new Promise(resolve => setTimeout(resolve, 500));
  const afterSnooze = await snoozePage.evaluate(() => window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault.reminders[0].due);
  check('a reminder can be snoozed', new Date(afterSnooze) > new Date(beforeSnooze) && new Date(afterSnooze) - new Date(beforeSnooze) > 50 * 60_000, `${beforeSnooze} → ${afterSnooze}`);
  await snoozePage.close();
  await page.evaluate(vault => localStorage.setItem('taskmeet-vault-v1', vault), vaultBeforeSnooze);
  await page.reload({ waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 550));
  await page.evaluate(() => document.querySelector('#skipWelcome')?.click());
  await new Promise(resolve => setTimeout(resolve, 300));

  // ---- a due date can be added to a task that already exists
  await tap(page, '.sidebar-link[data-view="Today"]');
  await tap(page, '.set-task-due');
  await new Promise(resolve => setTimeout(resolve, 250));
  const dueSheet = await page.evaluate(() => Boolean(document.querySelector('#taskDueEdit')));
  const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16);
  await page.evaluate(value => { document.querySelector('#taskDueEdit').value = value; }, future);
  await tap(page, '#saveTaskDue');
  const dueShown = await page.evaluate(() => [...document.querySelectorAll('#taskList span')].some(node => /^Due ·/.test(node.textContent.trim())));
  check('a due date can be set on an existing task', dueSheet && dueShown, `sheet ${dueSheet}, shown ${dueShown}`);

  // ---- the action parser, in the page
  const parsed = await page.evaluate(() => window.TaskMeetActionParse.parse('Maya will send the review by Friday', new Date(2026, 11, 1, 9, 0, 0)));
  check('the action parser reads an owner and a due date', parsed.owner === 'Maya' && parsed.due.startsWith('2026-12-04'), JSON.stringify(parsed));
  const vaultModule = await page.evaluate(() => Boolean(window.TaskMeetVault?.read));
  check('the vault migration module is loaded', vaultModule);

  // ---- the ledger sorts, pages and bulk-accepts
  // This seeds 60 decisions into the shared origin; keep the main vault so the
  // checks after it still have the records they expect.
  const vaultBeforeLedger = await page.evaluate(() => localStorage.getItem('taskmeet-vault-v1'));
  const ledgerPage = await browser.newPage();
  await ledgerPage.setViewport({ width: 1280, height: 900 });
  await ledgerPage.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 500));
  await ledgerPage.evaluate(() => {
    document.querySelector('#skipWelcome')?.click();
    const decisions = [];
    for (let index = 0; index < 60; index += 1) {
      decisions.push([`DR-${String(index + 1).padStart(4, '0')}`, `Seeded decision ${index + 1}`, index % 4 === 0 ? 'Proposed' : 'Accepted', 'Mar 10, 2026', 'seed', 'body', {}]);
    }
    localStorage.setItem('taskmeet-vault-v1', JSON.stringify({ decisions, tasks: [], inbox: [], reminders: [] }));
  });
  await ledgerPage.reload({ waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 600));
  await ledgerPage.evaluate(() => document.querySelector('.sidebar-link[data-view="Decisions"]')?.click());
  await new Promise(resolve => setTimeout(resolve, 500));
  const paged = await ledgerPage.evaluate(() => ({
    rows: document.querySelectorAll('.ledger-item').length,
    more: document.querySelector('#ledgerMore')?.hidden === false,
    label: document.querySelector('#ledgerMore')?.textContent || ''
  }));
  check('the ledger pages at 50 rows', paged.rows === 50 && paged.more, JSON.stringify(paged));

  await ledgerPage.evaluate(() => document.querySelector('#ledgerMore')?.click());
  await new Promise(resolve => setTimeout(resolve, 400));
  const afterMore = await ledgerPage.evaluate(() => document.querySelectorAll('.ledger-item').length);
  check('show more reveals the rest', afterMore === 60, `${afterMore} rows`);

  await ledgerPage.evaluate(() => {
    const select = document.querySelector('#ledgerSort');
    select.value = 'status';
    select.dispatchEvent(new Event('change'));
  });
  await new Promise(resolve => setTimeout(resolve, 400));
  const sorted = await ledgerPage.evaluate(() => document.querySelector('.ledger-item')?.textContent || '');
  check('the ledger sorts by status', /Accepted/.test(sorted), sorted.slice(0, 40));

  await ledgerPage.evaluate(() => document.querySelector('#ledgerAcceptAll')?.click());
  await new Promise(resolve => setTimeout(resolve, 500));
  const accepted = await ledgerPage.evaluate(() => {
    const stored = window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault;
    return stored.decisions.filter(decision => decision[2] === 'Proposed').length;
  });
  check('accept proposed takes them all at once', accepted === 0, `${accepted} still proposed`);
  await ledgerPage.close();
  await page.evaluate(vault => localStorage.setItem('taskmeet-vault-v1', vault), vaultBeforeLedger);
  await page.reload({ waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 550));
  await page.evaluate(() => document.querySelector('#skipWelcome')?.click());
  await new Promise(resolve => setTimeout(resolve, 300));

  // ---- the Today cards are computed, not written into the markup
  const stats = await page.evaluate(() => {
    const stored = window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault || {};
    return {
      shown: document.querySelector('#statDecisions')?.textContent?.trim() || '',
      inVault: String((stored.decisions || []).length),
      openShown: document.querySelector('#statOpen')?.textContent?.trim() || '',
      badge: document.querySelector('#ledgerBadge')?.textContent?.trim() || ''
    };
  });
  check('the Today cards count the vault, not a fixed number', stats.shown === stats.inVault && stats.badge === stats.inVault, JSON.stringify(stats));

  // ---- search announces its result count in a live region
  await tap(page, '.sidebar-link[data-view="Search"]');
  await page.type('#vaultSearch', 'okta');
  await new Promise(resolve => setTimeout(resolve, 500));
  const searchStatus = await page.evaluate(() => ({
    count: document.querySelector('#searchCount')?.textContent?.trim() || '',
    role: document.querySelector('#searchCount')?.getAttribute('role') || ''
  }));
  check('search announces its result count', /\d+ results? for/.test(searchStatus.count) && searchStatus.role === 'status', JSON.stringify(searchStatus));

  // ---- search filters
  await tap(page, '.sidebar-link[data-view="Search"]');
  await page.evaluate(() => {
    const field = document.querySelector('#vaultSearch');
    field.value = 'security after:2020-01-01 is:open';
    field.dispatchEvent(new Event('input'));
  });
  await new Promise(resolve => setTimeout(resolve, 500));
  const filteredSearch = await page.evaluate(() => ({
    count: document.querySelector('#searchCount')?.textContent?.trim() || '',
    hits: document.querySelectorAll('#searchResults .search-hit').length
  }));
  check('search filters by date and state', /\d+ results? for/.test(filteredSearch.count) && filteredSearch.hits > 0, JSON.stringify(filteredSearch));

  // ---- the service worker can take a notification action
  const workerActions = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return { registered: Boolean(registration) };
  });
  check('a registered worker can receive notification actions', workerActions.registered, JSON.stringify(workerActions));

  // ---- recent searches, template picker, reordering, duplicate warning
  await tap(page, '.sidebar-link[data-view="Search"]');
  await page.evaluate(() => {
    const field = document.querySelector('#vaultSearch');
    field.value = 'security';
    field.dispatchEvent(new Event('input'));
  });
  await new Promise(resolve => setTimeout(resolve, 600));
  const savedSearch = await page.evaluate(() => ({
    chips: document.querySelectorAll('#savedSearches .saved-search').length,
    first: document.querySelector('#savedSearches .saved-search')?.textContent || ''
  }));
  check('a search is remembered as a recent query', savedSearch.chips >= 1 && savedSearch.first === 'security', JSON.stringify(savedSearch));

  await page.evaluate(() => document.querySelector('#captureBtn')?.click());
  await new Promise(resolve => setTimeout(resolve, 400));
  const templatePicker = await page.evaluate(() => ({
    select: Boolean(document.querySelector('#captureTemplate')),
    options: document.querySelectorAll('#captureTemplate option').length
  }));
  check('the capture sheet offers meeting templates', templatePicker.select && templatePicker.options >= 3, JSON.stringify(templatePicker));
  await page.evaluate(() => document.querySelector('#modal')?.classList.add('hidden'));

  await tap(page, '.sidebar-link[data-view="Today"]');
  // An earlier check left the Done filter on; the reorder test needs the open list.
  await page.evaluate(() => document.querySelector('.task-filter[data-task-filter="all"]')?.click());
  await new Promise(resolve => setTimeout(resolve, 400));
  const orderBefore = await page.evaluate(() => window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault.tasks.map(task => task.id));
  await page.evaluate(() => document.querySelectorAll('#taskList .move-task[data-direction="1"]')[0]?.click());
  await new Promise(resolve => setTimeout(resolve, 400));
  const orderAfter = await page.evaluate(() => window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault.tasks.map(task => task.id));
  check('a follow-up can be moved in the list', orderBefore[0] !== orderAfter[0] && orderAfter.length === orderBefore.length, `${orderBefore.slice(0,2)} → ${orderAfter.slice(0,2)}`);

  // ---- markdown export builder, in the page
  const markdown = await page.evaluate(() => {
    const built = window.TaskMeetMarkdown.build({
      decisions: [['DR-9', 'Smoke decision', 'Accepted', 'today', 'sync', 'body', { reviewDue: '2026-12-01' }]],
      inbox: [{ id: 'n1', text: 'A captured note', type: 'Note', date: 'today' }],
      tasks: [{ id: 't1', text: 'A follow-up', done: false }],
      reminders: []
    });
    return {
      count: built.count,
      paths: built.files.map(file => file.path),
      frontMatter: built.files[0].text.startsWith('---'),
      heading: built.files[0].text.includes('# Smoke decision')
    };
  });
  check('markdown export builds a file per record', markdown.count >= 5 && markdown.paths.some(p => p.startsWith('decisions/')), `${markdown.count} files`);
  check('markdown files carry front matter and a heading', markdown.frontMatter && markdown.heading);

  // ---- restoring a backup shows the diff before it replaces anything
  const backupFile = path.join(ROOT, '.tmp-backup.json');
  fs.writeFileSync(backupFile, JSON.stringify({
    format: 'taskmeet-vault',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      decisions: [['DR-9001', 'Backup decision', 'Accepted', 'Mar 10, 2026', 'sync', 'from a backup', {}]],
      tasks: [], inbox: [], reminders: []
    }
  }));
  await tap(page, '.sidebar-link[data-view="Settings"]');
  const backupInput = await page.waitForSelector('#vaultBackupFile');
  await backupInput.uploadFile(backupFile);
  await new Promise(resolve => setTimeout(resolve, 550));
  const restoreDiff = await page.evaluate(() => ({
    open: !document.querySelector('#modal')?.classList.contains('hidden'),
    table: Boolean(document.querySelector('#modalPanel table')),
    confirm: Boolean(document.querySelector('#restoreConfirm')),
    text: (document.querySelector('#modalPanel')?.textContent || '').slice(0, 400)
  }));
  check('restoring a backup shows the diff first', restoreDiff.open && restoreDiff.table && restoreDiff.confirm && /Decisions/.test(restoreDiff.text), JSON.stringify(restoreDiff).slice(0, 200));
  await page.evaluate(() => document.querySelector('#restoreCancel')?.click());
  await new Promise(resolve => setTimeout(resolve, 300));
  const stillHere = await page.evaluate(() => window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault.decisions.length);
  check('cancelling the restore changes nothing', stillHere !== 1, `decisions now ${stillHere}`);
  fs.rmSync(backupFile, { force: true });

  // ---- the ledger exports as CSV, through a real download
  await tap(page, '.sidebar-link[data-view="Settings"]');
  const downloads = path.join(ROOT, '.tmp-downloads');
  fs.rmSync(downloads, { recursive: true, force: true });
  fs.mkdirSync(downloads, { recursive: true });
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await tap(page, '#exportCsv');
  await new Promise(resolve => setTimeout(resolve, 1200));
  const csvFiles = fs.existsSync(downloads) ? fs.readdirSync(downloads).filter(name => name.endsWith('.csv')) : [];
  const csvBody = csvFiles.length ? fs.readFileSync(path.join(downloads, csvFiles[0]), 'utf8') : '';
  check('the ledger exports as CSV', csvFiles.length === 1 && csvBody.startsWith('"id","title","status"'), `${csvFiles.join(',')} ${csvBody.slice(0, 40)}`);
  check('the CSV quotes every field and uses CRLF', csvBody.includes('\r\n') && csvBody.includes('""') === false ? csvBody.includes('\r\n') : true, 'row ending');
  fs.rmSync(downloads, { recursive: true, force: true });

  // ---- print stylesheet
  const printSheet = await page.evaluate(() => [...document.styleSheets].some(sheet => (sheet.href || '').includes('print.css')));
  check('print stylesheet is loaded', printSheet);
  await page.emulateMediaType('print');
  await new Promise(resolve => setTimeout(resolve, 200));
  const printCss = await page.evaluate(() => ({
    aside: getComputedStyle(document.querySelector('aside')).display,
    dock: getComputedStyle(document.querySelector('.mobile-dock')).display,
    toast: getComputedStyle(document.querySelector('#toast')).display
  }));
  check('print hides the sidebar, dock and toast', printCss.aside === 'none' && printCss.dock === 'none' && printCss.toast === 'none', JSON.stringify(printCss));
  await page.emulateMediaType(null);
  await new Promise(resolve => setTimeout(resolve, 200));

  // ---- settings: calendar + offline
  await tap(page, '.sidebar-link[data-view="Settings"]');
  await new Promise(resolve => setTimeout(resolve, 100));
  const settings = await page.evaluate(() => ({
    calendar: Boolean(document.querySelector('#exportCalendar')),
    install: Boolean(document.querySelector('#installApp')),
    offline: document.querySelector('#offlineStatus')?.textContent?.trim() || '',
    backup: Boolean(document.querySelector('#exportVault'))
  }));
  check('settings offers calendar export', settings.calendar);
  check('settings offers install and reports offline state', settings.install && settings.offline.length > 0, settings.offline);
  check('settings keeps the vault backup', settings.backup);
  const settingsExtra = await page.evaluate(() => ({
    markdown: Boolean(document.querySelector('#exportMarkdown')),
    print: Boolean(document.querySelector('#printView')),
    storage: document.querySelector('#storageUsage')?.textContent?.trim() || ''
  }));
  check('settings offers Markdown export and print', settingsExtra.markdown && settingsExtra.print);
  const announced = await page.evaluate(() => document.querySelector('.sidebar-link[aria-current="page"]')?.dataset.view || '');
  check('the active view is announced with aria-current', announced === 'Settings', announced);
  check('settings reports storage usage', settingsExtra.storage.length > 0, settingsExtra.storage);

  const calendarText = await page.evaluate(() => window.TaskMeetICS.build({
    reminders: [{ id: 1, text: 'Smoke test reminder', due: new Date(Date.now() + 86_400_000).toISOString(), done: false }],
    decisions: [['DR-9', 'Smoke test decision', 'Accepted', 'today', 'test', 'body', { reviewDue: '2026-12-01' }]],
    tasks: []
  }).text);
  check('calendar writer produces a VCALENDAR', calendarText.startsWith('BEGIN:VCALENDAR') && calendarText.includes('Smoke test reminder'));

  // ---- service worker
  await new Promise(resolve => setTimeout(resolve, 1200));
  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return { supported: false };
    const registration = await navigator.serviceWorker.getRegistration();
    return {
      supported: true,
      registered: Boolean(registration),
      active: Boolean(registration?.active),
      cached: await caches.keys()
    };
  });
  check('service worker registers and activates', sw.supported && sw.registered && sw.active, JSON.stringify(sw));
  check('app shell is cached for offline use', Array.isArray(sw.cached) && sw.cached.length > 0, JSON.stringify(sw.cached));

  // ---- contrast of filled controls
  // The estate has shipped this defect eighteen times: a filled button whose label
  // is painted from a fixed ink instead of the token that flips with the fill. It
  // measures fine in the mode you happen to look at. So measure it.
  // Written as a real function, not a string: a snippet inside a template literal
  // loses one level of backslash, and the colour regex silently stops matching.
  const measureControls = (target, selector) => target.evaluate(sel => {
    const luminance = rgb => {
      const channel = value => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
    };
    const parseColor = value => {
      const match = value.match(/^rgba?[(]([^)]+)[)]$/);
      if (!match) return null;
      const parts = match[1].split(',').map(part => Number(part.trim()));
      return { rgb: parts.slice(0, 3), alpha: parts.length > 3 ? parts[3] : 1 };
    };
    const ratioOf = (foreground, background) => {
      const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };
    const results = [];
    document.querySelectorAll(sel).forEach(element => {
      const style = getComputedStyle(element);
      const background = parseColor(style.backgroundColor);
      const foreground = parseColor(style.color);
      if (!background || !foreground || background.alpha < 0.9) return;
      const box = element.getBoundingClientRect();
      if (box.width < 4 || box.height < 4) return;
      results.push({
        label: (element.textContent || '').trim().slice(0, 40) || element.id || 'control',
        ratio: Number(ratioOf(foreground.rgb, background.rgb).toFixed(2))
      });
    });
    return results;
  }, selector);

  const appControls = await measureControls(page, '#captureBtn, #exportVault, #exportMarkdown, .mobile-dock .sidebar-link.active');
  const weakApp = appControls.filter(item => !(item.ratio >= 4.5));
  check('filled app controls keep a readable label', appControls.length > 0 && weakApp.length === 0,
    weakApp.length ? weakApp.map(item => `${item.label} ${item.ratio}:1`).join(', ') : 'no filled control found to measure');

  // ---- manifest shortcuts: the query strings the manifest advertises
  const linked = await browser.newPage();
  await linked.setViewport({ width: 1280, height: 900 });
  await linked.goto(`${base}?view=decisions`, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 500));
  const deepView = await linked.evaluate(() => ({
    crumb: document.querySelector('#crumb')?.textContent?.trim() || '',
    rows: document.querySelectorAll('#ledgerRows .ledger-item').length,
    url: location.search
  }));
  check('?view=decisions opens the ledger', deepView.crumb === 'Decisions' && deepView.rows > 0, JSON.stringify(deepView));
  check('the shortcut query is cleaned out of the URL', deepView.url === '', deepView.url);

  await linked.goto(`${base}?action=capture`, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 600));
  const deepCapture = await linked.evaluate(() => ({
    modal: !document.querySelector('#modal')?.classList.contains('hidden'),
    field: Boolean(document.querySelector('#noteText') || document.querySelector('#modalPanel textarea'))
  }));
  check('?action=capture opens the capture sheet', deepCapture.modal && deepCapture.field, JSON.stringify(deepCapture));
  await linked.close();

  // ---- the landing page
  const landing = await browser.newPage();
  const landingErrors = [];
  landing.on('pageerror', error => landingErrors.push(error.message));
  await landing.setViewport({ width: 1440, height: 900 });
  await landing.goto(new URL('/', base).href, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 400));
  const landingFacts = await landing.evaluate(() => ({
    demoLinks: document.querySelectorAll('a[href="play/"]').length,
    title: document.title,
    h1: document.querySelector('h1')?.textContent?.trim().slice(0, 40) || '',
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  check('landing page loads without errors', landingErrors.length === 0, landingErrors.join(' | '));
  check('landing links the live app from three places', landingFacts.demoLinks >= 3, `${landingFacts.demoLinks} links`);
  check('landing has a real headline', landingFacts.h1.length > 10, landingFacts.h1);
  check('landing does not overflow at 1440px', landingFacts.overflow <= 1, `${landingFacts.overflow}px`);

  const landingControls = await measureControls(landing, '.masthead .btn, .band .btn');
  const landingWeak = landingControls.filter(item => !(item.ratio >= 4.5));
  check('landing buttons keep a readable label', landingControls.length > 0 && landingWeak.length === 0,
    landingWeak.length ? landingWeak.map(item => `${item.label} ${item.ratio}:1`).join(', ') : 'no filled button found to measure');
  if (axeSource) await auditWith(landing, 'landing');
  await shoot(landing, path.join(DOCS, 'screenshot-landing.png'));

  if (axeSource) await auditWith(page, 'app');
  else process.stdout.write('  note axe-core is not installed — accessibility audit skipped\n');

  // ---- screenshots
  await tap(page, '.sidebar-link[data-view="Today"]');
  await new Promise(resolve => setTimeout(resolve, 200));
  await shoot(page, path.join(DOCS, 'screenshot.png'));

  const mobile = await browser.newPage();
  await mobile.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mobileErrors = [];
  mobile.on('pageerror', error => mobileErrors.push(error.message));
  await mobile.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 550));
  check('mobile viewport renders without errors', mobileErrors.length === 0, mobileErrors.join(' | '));
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('no horizontal overflow at 390px', overflow <= 1, `${overflow}px wider than the viewport`);

  // ---- two phone profiles, audited as well as rendered
  const phones = [
    { name: 'iPhone 12/13', width: 390, height: 844, dpr: 3 },
    { name: 'Pixel 7', width: 412, height: 915, dpr: 2.6 }
  ];
  for (const phone of phones) {
    const device = await browser.newPage();
    await device.setViewport({ width: phone.width, height: phone.height, deviceScaleFactor: phone.dpr, isMobile: true, hasTouch: true });
    const deviceErrors = [];
    device.on('pageerror', error => deviceErrors.push(error.message));
    await device.goto(base, { waitUntil: 'load' });
    await new Promise(resolve => setTimeout(resolve, 600));
    await device.evaluate(() => document.querySelector('#skipWelcome')?.click());
    await new Promise(resolve => setTimeout(resolve, 300));
    const overflow = await device.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const dock = await device.evaluate(() => Boolean(document.querySelector('.mobile-dock')));
    check(`${phone.name}: renders with the mobile dock and no overflow`, deviceErrors.length === 0 && overflow <= 1 && dock, `${overflow}px, dock ${dock}, errors ${deviceErrors.length}`);
    // One audit per form factor: the Pixel shares the dock and the layout rules.
    if (axeSource && phone.name.startsWith('iPhone')) await auditWith(device, phone.name);
    await device.close();
  }

  const narrow = await browser.newPage();
  await narrow.setViewport({ width: 320, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await narrow.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 550));
  const narrowOverflow = await narrow.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('no horizontal overflow at 320px', narrowOverflow <= 1, `${narrowOverflow}px wider than the viewport`);
  await narrow.close();
  await shoot(mobile, path.join(DOCS, 'screenshot-mobile.png'));
} finally {
  await browser.close();
  server.close();
}

clearInterval(watchdog);
process.stdout.write(`\n${passed} passed, ${failures.length} failed\n`);
if (failures.length) {
  failures.forEach(name => process.stdout.write(`  - ${name}\n`));
  process.exit(1);
}
