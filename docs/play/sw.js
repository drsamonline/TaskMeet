/*
 * TaskMeet — service worker.
 *
 * Precaches the whole app on first load, so the second visit works with the
 * network off (in-flight, on a train, on a hospital Wi-Fi captive portal).
 * Strategy:
 *   - same-origin GET: cache first, revalidate in the background (stale-while-revalidate)
 *   - navigation: network first, fall back to the cached shell, so a deploy lands
 *   - anything else (none today): straight to the network
 * Bump CACHE when the asset list changes; old caches are deleted on activate.
 */
'use strict';

const CACHE = 'taskmeet-v28';
const SHELL = 'index.html';

const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'offline.html',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'css/fonts.css',
  'css/tailwind.css',
  'css/theme.css',
  'css/styles.css',
  'css/theme-art.css',
  'css/theme-world.css',
  'css/theme-experiences.css',
  'css/polish.css',
  'css/responsive.css',
  'css/print.css',
  'fonts/DMSans-var.woff2',
  'fonts/Manrope-var.woff2',
  'fonts/DMMono-400.woff2',
  'fonts/DMMono-500.woff2',
  'js/app.js',
  'js/microgpt.js',
  'js/search-index.js',
  'js/search-store.js',
  'js/markdown.js',
  'js/action-parse.js',
  'js/vault.js',
  'js/crypto.js',
  'js/format.js',
  'js/icons.js',
  'js/themes.js',
  'js/extract.js',
  'js/recorder.js',
  'js/components.js',
  'js/ledger.js',
  'js/transcribe.js',
  'js/whisper-runtime.js',
  'js/undo.js',
  'js/ics.js',
  'js/pwa.js',
  'js/theme-art.js',
  'js/theme-experiences.js',
  'js/vendor/jszip.min.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // One missing file must not fail the whole install; the app still runs.
    await Promise.allSettled(ASSETS.map(asset => cache.add(new Request(asset, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

// Caches this worker owns and may clear. Optional components live in their own cache,
// written by js/components.js — deleting it here would throw away a 30 MB model every
// time the app updated, which is exactly what happened before this list existed.
const OWNED = key => key.startsWith('taskmeet-v') || key === 'taskmeet-shell';

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE && OWNED(key)).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'skip-waiting') self.skipWaiting();
});

async function fromCacheThenNetwork(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request).then(response => {
    // A 206 is a slice, not a file: caching one would later serve half a component as
    // if it were the whole thing. The Cache API also matches on URL alone, so a range
    // response and a full one collide under the same key.
    if (response && response.ok && response.status !== 206) cache.put(request, response.clone()).catch(() => {});
    return response;
  }).catch(() => null);
  if (hit) {
    network.catch(() => {});
    return hit;
  }
  const response = await network;
  return response || new Response('Offline and not cached.', { status: 504, headers: { 'Content-Type': 'text/plain' } });
}

// A notification the person taps, or one of its action buttons, comes back here.
// The app is focused if a window is already open, and told what was pressed.
self.addEventListener('notificationclick', event => {
  const action = event.action || 'open';
  const data = event.notification.data || {};
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => client.url.includes('/play/')) || windows[0];
    if (open) {
      open.postMessage({ type: 'notification-action', action, data });
      await open.focus();
      return;
    }
    await clients.openWindow('./?action=reminders');
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const cache = await caches.open(CACHE);
        cache.put(SHELL, response.clone()).catch(() => {});
        return response;
      } catch (_) {
        const cache = await caches.open(CACHE);
        const cached = (await cache.match(request, { ignoreSearch: true })) || (await cache.match(SHELL));
        if (cached) return cached;
        // Nothing for this navigation yet — a fresh deploy opened offline. Show the
        // precached page that says so, rather than a bare 503 from the browser.
        const offline = await cache.match('offline.html', { ignoreSearch: true });
        if (offline) return offline;
        return new Response('TaskMeet is offline and the app shell is not cached yet. Reconnect once.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  // A ranged request is a resumable download in progress: it must reach the network
  // untouched, or the resume silently restarts.
  if (request.headers.has('range')) return;

  // Optional components are cached by js/components.js itself. Letting the shell cache
  // them too would store a 30 MB model twice.
  if (/\/components\//.test(url.pathname)) return;

  event.respondWith(fromCacheThenNetwork(request));
});
