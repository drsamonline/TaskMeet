/*
 * TaskMeet — speech to text, when the pieces are there.
 *
 * Transcription needs two things the app does not ship: a whisper.cpp WASM runtime and
 * the ggml model. Both are components — fetched once, cached, removable — and both are
 * optional. This module is the gate in front of them, so the rest of the app never has
 * to guess: it asks for a transcript and gets either the words or a precise reason.
 *
 * A runtime registers itself:
 *
 *   window.TaskMeetWhisperRuntime = {
 *     name: 'whisper.cpp 1.x',
 *     transcribe: async ({ bytes, model, language }) => 'the words'
 *   }
 *
 * The model bytes are passed as a Uint8Array, read from the component cache.
 *
 * Public surface: window.TaskMeetTranscribe
 *   .status()            -> { ready, reason, model, runtime }
 *   .modelBytes()        -> Uint8Array of the installed model
 *   .transcribe(blob)    -> { text } | throws with a message a person can act on
 *   .COMPONENT           the component id the model lives under
 */
(() => {
  'use strict';

  const COMPONENT = 'whisper-tiny';

  function runtime() {
    const candidate = window.TaskMeetWhisperRuntime;
    return candidate && typeof candidate.transcribe === 'function' ? candidate : null;
  }

  async function modelInstalled() {
    if (!window.TaskMeetComponents) return false;
    try {
      return (await window.TaskMeetComponents.status(COMPONENT)) === 'installed';
    } catch (_) {
      return false;
    }
  }

  async function status() {
    const engine = runtime();
    const model = await modelInstalled();
    // whisper.cpp in WebAssembly uses threads, and threads need SharedArrayBuffer, which
    // a browser only provides to a cross-origin isolated page. Saying so here beats a
    // five minute wait that ends in an abort.
    if (engine && typeof self !== 'undefined' && self.crossOriginIsolated === false) {
      // The service worker puts the isolation headers on the document itself, which is
      // how a host like GitHub Pages — which cannot send headers — becomes isolated.
      // That only takes effect from the next load, so the honest instruction is "reload
      // once" rather than "this host cannot do it".
      const willIsolate = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
      return {
        ready: false,
        reason: willIsolate
          ? 'Reload once to finish enabling on-device transcription — this page was opened before the offline worker could take control.'
          : 'This host does not allow the shared memory the speech runtime needs.',
        runtime: true,
        model,
        isolation: false,
        reloadNeeded: willIsolate
      };
    }
    if (!engine && !model) {
      return { ready: false, reason: 'Neither the speech runtime nor the model is installed.', runtime: false, model: false };
    }
    if (!engine) {
      return { ready: false, reason: 'The model is installed, but the speech runtime is not part of this build.', runtime: false, model: true };
    }
    if (!model) {
      return { ready: false, reason: 'The speech runtime is present, but the model is not installed.', runtime: true, model: false };
    }
    return { ready: true, reason: '', runtime: true, model: true };
  }

  async function modelBytes() {
    if (!window.TaskMeetComponents) throw new Error('No component manager in this build.');
    const url = window.TaskMeetComponents.urlFor(COMPONENT);
    const cache = await caches.open(window.TaskMeetComponents.cacheName);
    const hit = await cache.match(url);
    if (!hit) throw new Error('The speech model is not installed.');
    return new Uint8Array(await hit.arrayBuffer());
  }

  async function transcribe(blob, options = {}) {
    const state = await status();
    if (!state.ready) {
      const error = new Error(state.reason);
      error.name = 'NotReady';
      throw error;
    }
    const engine = runtime();
    const audioBytes = new Uint8Array(await blob.arrayBuffer());
    const modelBuffer = await modelBytes();
    const text = await engine.transcribe({
      bytes: audioBytes,
      model: modelBuffer,
      language: options.language || 'en',
      mime: blob.type || ''
    });
    return { text: String(text || '').trim(), engine: engine.name || 'runtime' };
  }

  window.TaskMeetTranscribe = { status, transcribe, modelBytes, COMPONENT };
})();
