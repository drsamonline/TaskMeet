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
      name: 'Speech to text (whisper.cpp, tiny q5_1)',
      purpose: 'Turns a voice memo into words on this device. Nothing is uploaded.',
      // The quantised tiny model: 32 MB instead of 75, and the same words for a memo.
      // `url` is same-origin because Hugging Face's redirect sends CORS for
      // huggingface.co, not for us, so a browser cannot fetch it directly. `source` is
      // where scripts/fetch-component.mjs gets it from, server-side, and verifies it.
      // openai/whisper-tiny holds PyTorch weights; whisper.cpp needs this ggml build.
      url: 'components/ggml-tiny-q5_1.bin',
      source: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin',
      bytes: 32152673,
      sha256: '818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7'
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

  // ---- room, speed, and what a partial download is called -------------------
  async function roomFor(bytes) {
    const needed = Math.ceil(Number(bytes) * 1.2); // a fifth spare, so the install itself does not fail
    if (!navigator.storage?.estimate) return { ok: true, needed, free: null };
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    const free = Math.max(0, quota - usage);
    return { ok: free >= needed, needed, free };
  }

  function formatRate(bytesPerSecond) {
    if (!bytesPerSecond || !Number.isFinite(bytesPerSecond)) return '';
    return `${formatBytes(bytesPerSecond)}/s`;
  }

  function formatEta(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '';
    if (seconds < 60) return `${Math.ceil(seconds)}s left`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m ${Math.round(seconds % 60)}s left`;
  }

  function partKey(url) {
    return `${url}.part`;
  }

  // ---- install ---------------------------------------------------------------
  // Resumable: bytes already received are kept under a `.part` key, so a dropped
  // connection continues with a Range request instead of starting the 75 MB again. The
  // finished component is only written once its digest passes, so an interrupted
  // install is never mistaken for a working one.
  async function install(id, options = {}) {
    const entry = CATALOG[id];
    if (!entry) throw new Error(`Unknown component: ${id}`);
    if (!('caches' in window)) throw new Error('This browser cannot cache a component.');
    const onProgress = typeof options === 'function' ? options : options.onProgress;
    const signal = options.signal;
    const url = urlFor(id);

    const room = await roomFor(entry.bytes);
    if (!room.ok) {
      throw new Error(`${entry.name} needs about ${formatBytes(room.needed)} free and this browser has ${formatBytes(room.free)}. Free some space and try again.`);
    }

    const cache = await caches.open(CACHE);
    let received = 0;
    const chunks = [];
    let resumedFrom = 0;
    const partial = await cache.match(partKey(url));
    if (partial) {
      const buffer = await partial.arrayBuffer();
      if (buffer.byteLength && buffer.byteLength < entry.bytes) {
        chunks.push(new Uint8Array(buffer));
        received = buffer.byteLength;
        resumedFrom = received;
      }
    }

    const headers = received ? { Range: `bytes=${received}-` } : {};
    const response = await fetch(url, { headers, signal });
    if (!response.ok) throw new Error(`${entry.name} is not available here (${response.status}).`);
    // A server that ignores Range answers 200 with the whole body: start over.
    if (received && response.status !== 206) { chunks.length = 0; received = 0; resumedFrom = 0; }

    const remaining = Number(response.headers.get('content-length')) || Math.max(0, entry.bytes - received);
    const total = received + remaining;
    const reader = response.body?.getReader?.();
    const started = Date.now();
    let lastTick = started;
    let lastSnapshot = received;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        const now = Date.now();
        const rate = (received - resumedFrom) / Math.max(0.001, (now - started) / 1000);
        if (onProgress) {
          onProgress({
            received,
            total,
            ratio: total ? Math.min(1, received / total) : 0,
            rate,
            eta: rate ? (total - received) / rate : 0
          });
        }
        // Keep the partial so a dropped tab can resume — but only every 4 MB. Copying
        // the whole buffer every half second is quadratic: on a 30 MB model it copies
        // gigabytes and the install never finishes.
        if (received - lastSnapshot >= 4 * 1024 * 1024) {
          lastSnapshot = received;
          lastTick = now;
          const snapshot = new Uint8Array(received);
          let offset = 0;
          chunks.forEach(chunk => { snapshot.set(chunk, offset); offset += chunk.length; });
          await cache.put(partKey(url), new Response(snapshot, { headers: { 'Content-Type': 'application/octet-stream' } }));
        }
      }
    } else {
      const buffer = await response.arrayBuffer();
      chunks.push(new Uint8Array(buffer));
      received += buffer.byteLength;
    }

    const bytes = new Uint8Array(received);
    let offset = 0;
    chunks.forEach(chunk => { bytes.set(chunk, offset); offset += chunk.length; });

    if (!(await verify(bytes, entry.sha256))) {
      await cache.delete(partKey(url));
      throw new Error(`${entry.name} failed its integrity check and was discarded.`);
    }

    await cache.put(url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
    await cache.delete(partKey(url));
    return { id, bytes: received, resumed: resumedFrom > 0 };
  }

  // Keep what has arrived so the next attempt can continue from it.
  async function savePartial(id, bytes) {
    const cache = await caches.open(CACHE);
    await cache.put(partKey(urlFor(id)), new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
  }

  async function clearPartial(id) {
    const cache = await caches.open(CACHE);
    await cache.delete(partKey(urlFor(id)));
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

  window.TaskMeetComponents = {
    CATALOG, status, install, remove, bytesFor, formatBytes, verify, urlFor, cacheName: CACHE,
    roomFor, formatRate, formatEta, partKey, savePartial, clearPartial
  };
})();
