# Optional components

Large files the app fetches only when a feature is asked for. Nothing here is loaded on
start-up, and the app works without any of them.

| File | Feature | Size | Source |
|---|---|---|---|
| `ggml-tiny-q5_1.bin` | Speech to text | 30.7 MB | [ggerganov/whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp) — MIT |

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
