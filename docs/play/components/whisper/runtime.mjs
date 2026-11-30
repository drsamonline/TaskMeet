import { WhisperWeb } from './whisper-web.mjs';

/*
 * The sandbox document's script. It answers one message shape:
 *   { type: 'transcribe', audio: ArrayBuffer, model: ArrayBuffer, language }
 *   → { type: 'done', text }   or   { type: 'error', message }
 *
 * It runs inside runtime.html because emscripten's bindings need WebAssembly and dynamic
 * Function calls, which the app's own policy forbids on purpose.
 */

const DB_NAME = 'whisper-web';
const STORE = 'models';
const MODEL = 'tiny';
// The key the runtime looks its model up under, from its own getModelUrl().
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
  await new Promise((resolve, reject) => {
    const check = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
    check.onsuccess = () => {
      if (check.result && check.result.byteLength === bytes.byteLength) { resolve(); return; }
      const put = db.transaction(STORE, 'readwrite').objectStore(STORE).put(bytes, KEY);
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

async function handle(data) {
  await seed(new Uint8Array(data.model));
  const waveform = await toSixteenKhz(data.audio);
  if (!waveform.length) throw new Error('That recording has no audio in it.');
  const result = await WhisperWeb.transcribe({
    channelWaveform: waveform,
    model: MODEL,
    language: data.language || 'en',
    threads: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
  });
  return textOf(result);
}

window.addEventListener('message', async event => {
  const data = event.data || {};
  if (data.type !== 'transcribe') return;
  try {
    const text = await handle(data);
    parent.postMessage({ type: 'done', text }, '*');
  } catch (error) {
    parent.postMessage({ type: 'error', message: String(error?.message || error).slice(0, 300) }, '*');
  }
});

if (WhisperWeb?.transcribe) parent.postMessage({ type: 'ready' }, '*');
else parent.postMessage({ type: 'error', message: 'The speech runtime did not register.' }, '*');
