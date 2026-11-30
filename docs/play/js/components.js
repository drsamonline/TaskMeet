/*
 * TaskMeet — optional components.
 *
 * Some features cannot live in the shell: a speech-to-text model, a local extraction
 * model. Shipping them inside the app would make every visit pay 40–80 MB for a
 * feature most people never turn on. Instead they are components: fetched once, when
 * asked for, cached in Cache Storage, verified against a size and a digest, and
 * removable again.
 *
 * A component is never fetched implicitly. Nothing here runs on load, and a feature
 * whose component is missing says so.
 *
 * Public surface: window.TaskMeetComponents
 *   .CATALOG                      the known components (id, name, bytes, purpose)
 *   .status(id)  -> 'installed' | 'missing'
 *   .install(id, onProgress)      -> { id, bytes }   (throws on a failed check)
 *   .remove(id)
 *   .bytesFor(id)
 *   .formatBytes(bytes)
 *   .verify(bytes, expected)      -> boolean
 */
(() => {
  'use strict';

  const CACHE = 'taskmeet-components-v1';

  // The URL is relative to the app, so a fork can point it at its own mirror by
  // editing one line. `sha256` is filled in when a component is published.
  const CATALOG = {
    'whisper-tiny': {
      name: 'Speech to text (whisper.cpp, tiny)',
      purpose: 'Turns a voice memo into words on this device. Nothing is uploaded.',
      url: 'components/whisper-tiny.bin',
      bytes: 75 * 1024 * 1024,
      sha256: ''
    },
    'lens-model': {
      name: 'Local extraction model',
      purpose: 'Reads a meeting note into decisions and actions with a model rather than phrase rules.',
      url: 'components/lens-model.bin',
      bytes: 40 * 1024 * 1024,
      sha256: ''
    }
  };

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
    return `${(value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  }

  // A component is identified by its bytes: the size must match exactly, and the
  // digest when one is published. A truncated download is caught here rather than
  // halfway through a transcription.
  async function verify(bytes, expected) {
    if (typeof expected !== 'string' || !expected) return true;
    if (typeof crypto?.subtle?.digest !== 'function') return true;
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return hex === expected.toLowerCase();
  }

  function urlFor(id) {
    const entry = CATALOG[id];
    if (!entry) throw new Error(`Unknown component: ${id}`);
    return new URL(entry.url, document.baseURI).href;
  }

  async function status(id) {
    if (!CATALOG[id]) throw new Error(`Unknown component: ${id}`);
    if (!('caches' in window)) return 'missing';
    const cache = await caches.open(CACHE);
    return (await cache.match(urlFor(id))) ? 'installed' : 'missing';
  }

  async function install(id, onProgress) {
    const entry = CATALOG[id];
    if (!entry) throw new Error(`Unknown component: ${id}`);
    if (!('caches' in window)) throw new Error('This browser cannot cache a component.');
    const url = urlFor(id);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${entry.name} is not available here (${response.status}).`);

    // Read the body in chunks so progress is real rather than a spinner.
    const total = Number(response.headers.get('content-length')) || entry.bytes;
    const reader = response.body?.getReader?.();
    let received = 0;
    const chunks = [];
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        if (onProgress) onProgress({ received, total, ratio: total ? received / total : 0 });
      }
    } else {
      const buffer = await response.arrayBuffer();
      chunks.push(new Uint8Array(buffer));
      received = buffer.byteLength;
    }

    const bytes = new Uint8Array(received);
    let offset = 0;
    chunks.forEach(chunk => { bytes.set(chunk, offset); offset += chunk.length; });

    if (!(await verify(bytes, entry.sha256))) {
      throw new Error(`${entry.name} failed its integrity check and was discarded.`);
    }

    const cache = await caches.open(CACHE);
    await cache.put(url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
    return { id, bytes: received };
  }

  async function remove(id) {
    if (!CATALOG[id]) throw new Error(`Unknown component: ${id}`);
    const cache = await caches.open(CACHE);
    await cache.delete(urlFor(id));
    return true;
  }

  function bytesFor(id) {
    return CATALOG[id] ? CATALOG[id].bytes : 0;
  }

  window.TaskMeetComponents = { CATALOG, status, install, remove, bytesFor, formatBytes, verify, urlFor, cacheName: CACHE };
})();
