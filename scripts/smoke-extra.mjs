#!/usr/bin/env node
/*
 * The slower half of the browser checks: the waiting-on board and the meeting
 * review checklist. They open their own pages and seed their own vaults, so they
 * live apart from scripts/smoke.mjs — together the two exceeded the sandbox's
 * 300-second ceiling, and a suite that cannot finish cannot be trusted.
 *
 *   npm run smoke:extra
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const EXECUTABLE = process.env.PUPPETEER_EXECUTABLE_PATH || 'chromium';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.bin': 'application/octet-stream', '.wasm': 'application/wasm'
};

// A fake component for the download check: 300 KB of a known byte pattern, served with
// Range support so a resumed download can be proven rather than assumed.
const FIXTURE = Buffer.alloc(300 * 1024, 7);
const FIXTURE_SHA = crypto.createHash('sha256').update(FIXTURE).digest('hex');

const server = http.createServer((request, response) => {
  const url = decodeURIComponent((request.url || '/').split('?')[0]);
  if (url.endsWith('/fixture.wav')) {
    const wav = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'jfk.wav'));
    response.writeHead(200, {
      'Content-Type': 'audio/wav',
      'Content-Length': wav.length,
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp'
    });
    response.end(wav);
    return;
  }
  if (url.endsWith('/fixture.bin')) {
    const range = request.headers.range;
    if (range) {
      const start = Number(range.replace('bytes=', '').split('-')[0]) || 0;
      const body = FIXTURE.subarray(start);
      response.writeHead(206, { 'Content-Type': 'application/octet-stream', 'Content-Length': body.length, 'Content-Range': `bytes ${start}-${FIXTURE.length - 1}/${FIXTURE.length}` });
      response.end(body);
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': FIXTURE.length });
    response.end(FIXTURE);
    return;
  }
  let file = path.join(DOCS, url);
  if (url.endsWith('/')) file = path.join(file, 'index.html');
  fs.readFile(file, (error, body) => {
    if (error) { response.writeHead(404).end('not found'); return; }
    response.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      // The speech runtime needs SharedArrayBuffer, which needs cross-origin isolation.
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp'
    });
    response.end(body);
  });
});

let passed = 0;
const failures = [];
const check = (label, ok, detail = '') => {
  if (ok) { passed += 1; process.stdout.write(`  ok   ${label}\n`); }
  else { failures.push({ label, detail }); process.stdout.write(`  FAIL ${label} — ${detail}\n`); }
};

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/play/`;
process.stdout.write(`serving ${DOCS} at ${base}\n\n`);

// A fake microphone lets the voice-memo check run without a device.
const browser = await puppeteer.launch({
  executablePath: EXECUTABLE,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
});
await browser.defaultBrowserContext().overridePermissions(base.replace(/\/play\/$/, ''), ['microphone']);

try {
  // ---- the waiting-on board
  const board = await browser.newPage();
  await board.setViewport({ width: 1280, height: 900 });
  await board.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 400));
  await board.evaluate(() => {
    document.querySelector('#skipWelcome')?.click();
    localStorage.setItem('taskmeet-vault-v1', JSON.stringify({
      decisions: [], inbox: [], reminders: [],
      tasks: [
        { id: 'w1', text: 'Get the signed contract', waitingOn: 'Legal', done: false },
        { id: 'w2', text: 'Confirm the pilot date', waitingOn: 'Maya', done: false },
        { id: 'w3', text: 'Chase the invoice', waitingOn: 'Legal', done: false },
        { id: 'w4', text: 'Done and waiting', waitingOn: 'Legal', done: true }
      ]
    }));
  });
  await board.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 600));
  const boardFacts = await board.evaluate(() => {
    document.querySelector('#skipWelcome')?.click();
    const rows = document.querySelector('#waitingRows');
    return {
      groups: rows ? rows.children.length : 0,
      legal: /Legal/.test(rows?.textContent || ''),
      count: document.querySelector('#waitingCount')?.textContent || '',
      doneExcluded: !/Done and waiting/.test(rows?.textContent || '')
    };
  });
  check('the waiting-on board groups by person and skips completed work', boardFacts.groups === 2 && boardFacts.legal && boardFacts.doneExcluded && /3 waiting/.test(boardFacts.count), JSON.stringify(boardFacts));
  await board.close();

  // ---- a navigation with nothing cached shows the offline page
  const offlinePage = await browser.newPage();
  await offlinePage.setViewport({ width: 1280, height: 900 });
  await offlinePage.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 1200)); // let the worker install
  const offlineProbe = await offlinePage.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration);
  });
  await offlinePage.setOfflineMode(true);
  let offlineShown = false;
  let offlineText = '';
  try {
    await offlinePage.goto(`${base}?offline-probe=1`, { waitUntil: 'load', timeout: 8000 });
    offlineText = await offlinePage.evaluate(() => document.body.textContent || '');
    offlineShown = /offline/i.test(offlineText) && /vault/i.test(offlineText);
  } catch (_) {
    offlineShown = false;
  }
  await offlinePage.setOfflineMode(false);
  check('an uncached navigation offline shows the offline page', offlineProbe && offlineShown, JSON.stringify({ worker: offlineProbe, text: offlineText.slice(0, 80) }));
  await offlinePage.close();

  // ---- two tabs: the idle one adopts the write instead of asking
  const first = await browser.newPage();
  const second = await browser.newPage();
  for (const tab of [first, second]) {
    await tab.setViewport({ width: 1280, height: 900 });
    await tab.goto(base, { waitUntil: 'load' });
    await new Promise(resolve => setTimeout(resolve, 400));
    await tab.evaluate(() => document.querySelector('#skipWelcome')?.click());
  }
  await first.evaluate(() => {
    const vault = window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault || {};
    vault.tasks = [...(vault.tasks || []), { id: 'tab-task', text: 'Written in the first tab', done: false }];
    localStorage.setItem('taskmeet-vault-v1', window.TaskMeetVault.seal(vault));
  });
  await new Promise(resolve => setTimeout(resolve, 700));
  const adopted = await second.evaluate(() => ({
    rows: [...document.querySelectorAll('#taskList')].map(node => node.textContent).join(' '),
    toast: document.querySelector('#toast')?.textContent || '',
    mergeOpen: Boolean(document.querySelector('#mergeBoth'))
  }));
  check('the other tab picks up a write it did not make', /Written in the first tab/.test(adopted.rows) && !adopted.mergeOpen, JSON.stringify({ toast: adopted.toast.slice(0, 60), mergeOpen: adopted.mergeOpen }));
  await first.close();
  await second.close();

  // ---- optional encryption, end to end
  const enc = await browser.newPage();
  await enc.setViewport({ width: 1280, height: 900 });
  await enc.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 600));
  await enc.evaluate(() => document.querySelector('#skipWelcome')?.click());
  const beforeCount = await enc.evaluate(() => document.querySelector('#statDecisions')?.textContent || '');
  await enc.evaluate(() => document.querySelector('.sidebar-link[data-view="Settings"]')?.click());
  await new Promise(resolve => setTimeout(resolve, 400));
  await enc.evaluate(() => document.querySelector('#encryptVault')?.click());
  await new Promise(resolve => setTimeout(resolve, 300));
  await enc.evaluate(() => {
    document.querySelector('#encPass').value = 'correct horse battery';
    document.querySelector('#encPass2').value = 'correct horse battery';
    document.querySelector('#encGo').click();
  });
  await new Promise(resolve => setTimeout(resolve, 1500));
  const stored = await enc.evaluate(() => window.TaskMeetCrypto.isEnvelope(localStorage.getItem('taskmeet-vault-v1')));
  await enc.reload({ waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 700));
  const lockShown = await enc.evaluate(() => !document.querySelector('#lockScreen')?.hidden);
  await enc.evaluate(() => {
    document.querySelector('#lockPassphrase').value = 'wrong passphrase';
    document.querySelector('#unlockVault').click();
  });
  await new Promise(resolve => setTimeout(resolve, 900));
  const refused = await enc.evaluate(() => /does not open/i.test(document.querySelector('#lockMessage')?.textContent || ''));
  await enc.evaluate(() => {
    document.querySelector('#lockPassphrase').value = 'correct horse battery';
    document.querySelector('#unlockVault').click();
  });
  await new Promise(resolve => setTimeout(resolve, 1500));
  const opened = await enc.evaluate(() => ({
    lock: !document.querySelector('#lockScreen')?.hidden,
    stat: document.querySelector('#statDecisions')?.textContent
  }));
  check('an encrypted vault is stored as ciphertext, locks on reload and opens with the passphrase', stored && lockShown && refused && !opened.lock && opened.stat === beforeCount, JSON.stringify({ stored, lockShown, refused, beforeCount, opened }));
  await enc.close();

  // ---- a voice memo is recorded on the device and attached to the note
  const voice = await browser.newPage();
  await voice.setViewport({ width: 1280, height: 900 });
  await voice.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 600));
  // The encryption check above left a locked vault in this origin, and a locked vault
  // refuses writes by design. Start this check from a clean one.
  await voice.evaluate(() => localStorage.clear());
  await voice.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 700));
  await voice.evaluate(() => document.querySelector('#skipWelcome')?.click());
  await voice.evaluate(() => document.querySelector('#captureBtn')?.click());
  await new Promise(resolve => setTimeout(resolve, 500));
  await voice.evaluate(() => document.querySelector('#recordMemo')?.click());
  await new Promise(resolve => setTimeout(resolve, 2200));
  const recordingText = await voice.evaluate(() => document.querySelector('#recordStatus')?.textContent || '');
  await voice.evaluate(() => document.querySelector('#recordMemo')?.click());
  await new Promise(resolve => setTimeout(resolve, 1200));
  await voice.evaluate(() => {
    document.querySelector('#captureText').value = 'Voice memo check';
    document.querySelector('#saveCapture')?.click();
  });
  await new Promise(resolve => setTimeout(resolve, 2500));
  const memo = await voice.evaluate(() => {
    const vault = window.TaskMeetVault.unseal(localStorage.getItem('taskmeet-vault-v1')).vault || {};
    const audio = (vault.storyMedia || []).filter(item => item.type === 'audio');
    return {
      count: audio.length, name: audio[0]?.name || '', size: audio[0]?.size || 0, owner: audio[0]?.ownerType || '',
      notes: (vault.inbox || []).length, status: document.querySelector('#recordStatus')?.textContent || ''
    };
  });
  check('a voice memo is recorded on the device and attached to the note', /Recording/.test(recordingText) && memo.count === 1 && memo.size > 0 && memo.owner === 'note', JSON.stringify({ recordingText, memo }));
  await voice.close();

  // ---- an optional component installs, resumes, and refuses a bad digest
  const comp = await browser.newPage();
  await comp.setViewport({ width: 1280, height: 900 });
  await comp.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 700));
  const componentFacts = await comp.evaluate(async ({ sha, size, url, half }) => {
    const C = window.TaskMeetComponents;
    C.CATALOG.fixture = { name: 'fixture', purpose: 'test', url, bytes: size, sha256: sha };
    const ticks = [];
    const first = await C.install('fixture', { onProgress: point => ticks.push(Math.round(point.ratio * 100)) });
    const installed = await C.status('fixture');
    await C.remove('fixture');
    // a genuine half-downloaded file, then a resumed install
    await C.savePartial('fixture', new Uint8Array(half));
    const cacheCheck = await caches.open(C.cacheName);
    const partBefore = await cacheCheck.match(C.partKey(C.urlFor('fixture')));
    const partBeforeBytes = partBefore ? (await partBefore.arrayBuffer()).byteLength : 0;
    const second = await C.install('fixture');
    const cache = await caches.open(C.cacheName);
    const partGone = !(await cache.match(C.partKey(C.urlFor('fixture'))));
    C.CATALOG.fixture.sha256 = 'deadbeef';
    const refused = await C.install('fixture').then(() => 'accepted', error => /integrity/.test(error.message) ? 'refused' : error.message.slice(0, 30));
    return { bytes: first.bytes, ticks: ticks.length, installed, partBeforeBytes, resumed: second.resumed, partGone, refused, afterBad: await C.status('fixture') };
  }, { sha: FIXTURE_SHA, size: FIXTURE.length, url: `${base.replace(/\/play\/$/, '')}/fixture.bin`, half: [...FIXTURE.subarray(0, FIXTURE.length / 2)] });
  check('an optional component installs, resumes from a partial, and refuses a bad digest', componentFacts.bytes === FIXTURE.length && componentFacts.installed === 'installed' && componentFacts.resumed && componentFacts.partGone && componentFacts.refused === 'refused', JSON.stringify(componentFacts));
  await comp.close();

  // ---- speech to text, with the model and the runtime both present
  const speechModel = path.join(DOCS, 'play', 'components', 'ggml-tiny.bin');
  if (fs.existsSync(speechModel) && fs.existsSync(path.join(ROOT, 'tests', 'fixtures', 'jfk.wav'))) {
    const speech = await browser.newPage();
    await speech.setViewport({ width: 1280, height: 900 });
    await speech.goto(base, { waitUntil: 'load' });
    await new Promise(resolve => setTimeout(resolve, 800));
    await speech.evaluate(() => {
      window.__out = null;
      (async () => {
        try {
          const install = await window.TaskMeetComponents.status('whisper-tiny');
          if (install !== 'installed') await window.TaskMeetComponents.install('whisper-tiny');
          const wav = await (await fetch('/fixture.wav')).blob();
          const result = await window.TaskMeetTranscribe.transcribe(wav, { language: 'en' });
          window.__out = { ok: true, text: result.text };
        } catch (error) { window.__out = { ok: false, error: String(error.message).slice(0, 160) }; }
      })();
    });
    let spoken = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 3000));
      spoken = await speech.evaluate(() => window.__out);
      if (spoken) break;
    }
    check('a spoken sentence is transcribed on this device', Boolean(spoken?.ok) && /country can do for you/i.test(spoken?.text || ''), JSON.stringify(spoken));
    await speech.close();
  } else {
    process.stdout.write('  skip  speech to text (the model is not in this checkout)\n');
  }

  // ---- the meeting review checklist
  const review = await browser.newPage();
  await review.setViewport({ width: 1280, height: 900 });
  await review.goto(base, { waitUntil: 'load' });
  await new Promise(resolve => setTimeout(resolve, 500));
  await review.evaluate(() => document.querySelector('#skipWelcome')?.click());
  await review.evaluate(() => document.querySelector('#meetingCapture')?.click());
  await new Promise(resolve => setTimeout(resolve, 350));
  const wroteText = await review.evaluate(() => {
    const field = document.querySelector('#meetingText');
    if (!field) return false;
    field.value = 'Decisions: use Okta for SSO.\nAction items: Maya will send the review by Friday.\nOwner: Priya, due: tomorrow.';
    return true;
  });
  await review.evaluate(() => document.querySelector('#scanMeeting')?.click());
  await new Promise(resolve => setTimeout(resolve, 900));
  const checklist = await review.evaluate(() => ({
    owner: document.querySelectorAll('.meeting-owner').length,
    due: document.querySelectorAll('.meeting-due').length,
    selectAll: Boolean(document.querySelector('#meetingSelectAll')),
    none: Boolean(document.querySelector('#meetingSelectNone'))
  }));
  check('the meeting review is an editable checklist', wroteText && checklist.owner > 0 && checklist.due > 0 && checklist.selectAll && checklist.none, JSON.stringify({ wroteText, ...checklist }));
  await review.evaluate(() => document.querySelector('#meetingSelectNone')?.click());
  const unchecked = await review.evaluate(() => [...document.querySelectorAll('.meeting-action')].every(box => !box.checked));
  check('the checklist can be cleared in one click', unchecked, 'some boxes stayed checked');
  await review.close();
} finally {
  await browser.close();
  server.close();
}

process.stdout.write(`\n${passed} passed, ${failures.length} failed\n`);
process.exit(failures.length ? 1 : 0);
