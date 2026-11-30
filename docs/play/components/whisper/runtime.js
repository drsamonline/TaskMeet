/*
 * Protocol, all from the parent:
 *   { type: 'transcribe', audio: ArrayBuffer, model: ArrayBuffer, language }
 *   → { type: 'done', text }        or   { type: 'error', message }
 */
(() => {
  'use strict';

  const bundle = window.TaskMeetWhisperBundle;
  if (!bundle?.WhisperWeb?.transcribe) {
    parent.postMessage({ type: 'error', message: 'The speech runtime did not register.' }, '*');
    return;
  }

  // The runtime keeps its models in IndexedDB keyed by the URL it would have fetched
  // them from. The parent hands over the bytes TaskMeet already verified.
  const DB_NAME = 'whisper-web';
  const STORE = 'models';
  const MODEL = 'tiny';
  const KEY = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-${MODEL}.bin`;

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

  async function seed(bytes) {
    const db = await openDb();
    const store = () => db.transaction(STORE, 'readwrite').objectStore(STORE);
    await new Promise((resolve, reject) => {
      const check = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      check.onsuccess = () => {
        if (check.result && check.result.byteLength === bytes.byteLength) { resolve(); return; }
        const put = store().put(bytes, KEY);
        put.onsuccess = () => resolve();
        put.onerror = () => reject(new Error('The model could not be stored for the runtime.'));
      };
      check.onerror = () => reject(new Error('The runtime storage could not be read.'));
    });
  }

  async function toSixteenKhz(audio) {
    const context = new AudioContext();
    let decoded;
    try {
      decoded = await context.decodeAudioData(audio.slice(0));
    } finally {
      context.close?.();
    }
    if (decoded.sampleRate === 16000 && decoded.numberOfChannels === 1) return decoded.getChannelData(0).slice();
    const frames = Math.max(1, Math.ceil(decoded.duration * 16000));
    const offline = new OfflineAudioContext(1, frames, 16000);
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
    if (Array.isArray(result.transcription)) return result.transcription.map(item => item.text || '').join(' ').trim();
    return '';
  }

  window.addEventListener('message', async event => {
    const data = event.data || {};
    if (data.type !== 'transcribe') return;
    try {
      console.log('SBX: got transcribe, model', data.model?.byteLength, 'audio', data.audio?.byteLength);
      await seed(new Uint8Array(data.model));
      console.log('SBX: model seeded');
      const waveform = await toSixteenKhz(data.audio);
      console.log('SBX: waveform', waveform.length);
      if (!waveform.length) throw new Error('That recording has no audio in it.');
      const result = await bundle.WhisperWeb.transcribe({
        channelWaveform: waveform,
        model: MODEL,
        language: data.language || 'en',
        threads: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
      });
      parent.postMessage({ type: 'done', text: textOf(result) }, '*');
    } catch (error) {
      parent.postMessage({ type: 'error', message: String(error?.message || error).slice(0, 300) }, '*');
    }
  });

  parent.postMessage({ type: 'ready' }, '*');
})();
