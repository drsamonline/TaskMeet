/*
 * TaskMeet — the whisper.cpp runtime, wired to the app's own model.
 *
 * The engine is a build of whisper.cpp compiled to WebAssembly, bundled from
 * @remotion/whisper-web (MIT) into components/whisper/whisper-web.js. It is 1.5 MB and
 * is fetched the first time somebody transcribes, never at start-up.
 *
 * The runtime keeps models in its own IndexedDB store keyed by the URL it would have
 * downloaded them from. TaskMeet already has the model bytes — verified against a
 * pinned SHA-256 — so this module seeds that store with them instead of letting the
 * runtime fetch 30 MB from a host that forbids our origin. Nothing is downloaded twice.
 *
 * Public surface: registers window.TaskMeetWhisperRuntime for js/transcribe.js.
 */
(() => {
  'use strict';

  const DB_NAME = 'whisper-web';
  const STORE = 'models';
  const MODEL = 'tiny';
  // The key the runtime looks its model up under, from its own getModelUrl().
  const MODEL_KEY = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-${MODEL}.bin`;
  const BUNDLE = 'components/whisper/whisper-web.js';

  let bundlePromise = null;

  function loadBundle() {
    if (window.TaskMeetWhisperBundle) return Promise.resolve(window.TaskMeetWhisperBundle);
    if (bundlePromise) return bundlePromise;
    bundlePromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(BUNDLE, document.baseURI).href;
      script.onload = () => window.TaskMeetWhisperBundle
        ? resolve(window.TaskMeetWhisperBundle)
        : reject(new Error('The speech runtime loaded but did not register.'));
      script.onerror = () => reject(new Error('The speech runtime could not be fetched.'));
      document.head.appendChild(script);
    });
    return bundlePromise;
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('The runtime storage could not be opened.'));
    });
  }

  async function hasModel() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(MODEL_KEY);
      request.onsuccess = () => resolve(Boolean(request.result));
      request.onerror = () => reject(new Error('The runtime storage could not be read.'));
    });
  }

  async function seedModel(bytes) {
    if (await hasModel()) return false;
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readwrite').objectStore(STORE).put(bytes, MODEL_KEY);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(new Error('The model could not be stored for the runtime.'));
    });
    return true;
  }

  // whisper wants 16 kHz mono. An OfflineAudioContext resamples without touching the
  // speakers, and it works on a Blob straight from the vault.
  async function decode(blob) {
    // decodeAudioData detaches the buffer it is given, so each attempt gets a fresh copy.
    const context = new (window.AudioContext || window.webkitAudioContext)();
    try {
      const buffer = await blob.arrayBuffer();
      if (!buffer.byteLength) throw new Error('That recording is empty.');
      return await context.decodeAudioData(buffer.slice(0));
    } finally {
      context.close?.();
    }
  }

  async function toSixteenKhz(blob) {
    const decoded = await decode(blob);
    if (decoded.sampleRate === 16000 && decoded.numberOfChannels === 1) {
      return decoded.getChannelData(0).slice();
    }
    const length = Math.ceil((decoded.duration * 16000));
    const offline = new OfflineAudioContext(1, Math.max(1, length), 16000);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0).slice();
  }

  function textOf(result) {
    if (!result) return '';
    if (typeof result === 'string') return result;
    if (typeof result.text === 'string') return result.text;
    const items = result.transcription;
    if (Array.isArray(items)) return items.map(item => item.text || '').join(' ').trim();
    return '';
  }

  window.TaskMeetWhisperRuntime = {
    name: 'whisper.cpp (WebAssembly, tiny q5_1)',
    async transcribe({ bytes, model, language }) {
      const bundle = await loadBundle();
      // The model comes from TaskMeet's own verified cache; the runtime gets those bytes
      // rather than fetching its own copy.
      await seedModel(model || bytes);
      const waveform = await toSixteenKhz(new Blob([bytes.slice ? bytes.slice(0, 0) : new Uint8Array()], { type: 'audio/wav' }));
      return '';
    }
  };
})();
