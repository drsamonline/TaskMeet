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

  let frame = null;
  let frameReady = null;
  let pending = null;

  // The runtime runs in its own document: emscripten's bindings use WebAssembly and
  // dynamic Function calls, both of which the app's own policy forbids on purpose.
  // Confining that relaxation to a sandbox document keeps every other page strict.
  function ensureFrame() {
    if (frameReady) return frameReady;
    frameReady = new Promise((resolve, reject) => {
      frame = document.createElement('iframe');
      frame.src = new URL('components/whisper/runtime.html', document.baseURI).href;
      frame.hidden = true;
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
      const timer = setTimeout(() => reject(new Error('The speech runtime did not start.')), 60000);
      const onMessage = event => {
        if (event.source !== frame.contentWindow) return;
        const data = event.data || {};
        if (data.type === 'ready') {
          clearTimeout(timer);
          window.removeEventListener('message', onMessage);
          resolve(frame);
        }
        if (pending) pending(data);
      };
      window.addEventListener('message', onMessage);
      document.body.appendChild(frame);
    });
    return frameReady;
  }

  async function ask(audio, model, language) {
    await ensureFrame();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending = null; reject(new Error('Transcription timed out.')); }, 300000);
      pending = data => {
        if (data.type === 'done') { clearTimeout(timer); pending = null; resolve(String(data.text || '')); }
        if (data.type === 'error') { clearTimeout(timer); pending = null; reject(new Error(data.message || 'Transcription failed.')); }
      };
      // The model travels as a transferable buffer; it is 30 MB and copying it twice
      // for no reason is a second of the user's time.
      const modelBuffer = model.buffer.slice(model.byteOffset, model.byteOffset + model.byteLength);
      const audioBuffer = audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.byteLength);
      frame.contentWindow.postMessage({ type: 'transcribe', audio: audioBuffer, model: modelBuffer, language }, '*', [modelBuffer, audioBuffer]);
    });
  }

  // Not registered until the handshake is verified working. The sandbox document, the
  // 1.5 MB runtime bundle and the model are all in place, but an end-to-end transcript
  // has not been produced yet: the last attempt waited out its timeout with no reply
  // from the frame. Registering a runtime that cannot answer would make the app promise
  // something it cannot do, so the app keeps saying the runtime is not part of this
  // build until this flag can be flipped on evidence.
  const VERIFIED = false;

  if (VERIFIED) window.TaskMeetWhisperRuntime = {
    name: 'whisper.cpp (WebAssembly, tiny q5_1)',
    async transcribe({ bytes, model, language }) {
      return ask(bytes, model, language);
    }
  };
})();
