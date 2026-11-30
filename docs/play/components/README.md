# Optional components

Large files the app fetches only when a feature is asked for. Nothing here is loaded on
start-up, and the app works without any of them.

| File | Feature | Size | Source |
|---|---|---|---|
| `ggml-tiny.bin` | Speech to text | 74.1 MB | [ggerganov/whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp) — MIT |
| `whisper/whisper-web.js` | whisper.cpp compiled to WebAssembly | 1.5 MB | [@remotion/whisper-web](https://www.npmjs.com/package/@remotion/whisper-web) — MIT |

## Two requirements this host cannot meet

Measured, not guessed:

1. **Cross-origin isolation.** The runtime uses threads, so it needs `SharedArrayBuffer`,
   which a browser only provides when the page is served with
   `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.
   Without them the module aborts immediately (`Aborted(). Build with -sASSERTIONS for
   more info.`). With them the abort disappears — verified by adding both headers to a
   local server. **GitHub Pages cannot set response headers**, so transcription cannot
   run on the current host.
2. **A real module URL.** Inside the bundle, emscripten resolves
   `new URL('./main.js', import.meta.url)`. Bundled as a plain IIFE that base is
   undefined, and the next error is `Failed to construct 'URL': Invalid URL`. The fix is
   to bundle it as an ES module and load it with `<script type="module">`, so
   `import.meta.url` is real.

Both are recorded in `docs/STATUS.md` rather than worked around with a promise the app
cannot keep.

## In git, deliberately

The model is committed (30.7 MB) so that GitHub Pages can serve it same-origin: Hugging
Face's redirect sends CORS for `huggingface.co`, not for us, so a browser cannot fetch it
from there. The clone is heavy; that is the trade the site needs.

`whisper/whisper-web.js` is `@remotion/whisper-web` (MIT) bundled with esbuild — whisper.cpp
compiled to WebAssembly, 1.5 MB, loaded only when somebody transcribes.

## Fetch one

```bash
node scripts/fetch-component.mjs --id whisper-tiny
```

The script downloads the file, checks its size and digest, and only then writes it here.
A mismatch writes nothing and exits non-zero.

**Not the model you expect:** `openai/whisper-tiny` on Hugging Face holds PyTorch
weights (`pytorch_model.bin`, `model.safetensors`). whisper.cpp cannot load those. It
needs the ggml build, which is what the catalog points at.
