# Optional components

Large files the app fetches only when a feature is asked for. Nothing here is loaded on
start-up, and the app works without any of them.

| File | Feature | Size | Source |
|---|---|---|---|
| `ggml-tiny-q5_1.bin` | Speech to text | 30.7 MB | [ggerganov/whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp) — MIT |

## Why these are not in git

The model is 30.7 MB. It is fetched once, verified against the size and SHA-256 pinned
in `js/components.js`, and cached in the browser. Keeping it out of the repository keeps
a clone fast; the command below puts it in place when a deployment needs to serve it.

## Fetch one

```bash
node scripts/fetch-component.mjs --id whisper-tiny
```

The script downloads the file, checks its size and digest, and only then writes it here.
A mismatch writes nothing and exits non-zero.

**Not the model you expect:** `openai/whisper-tiny` on Hugging Face holds PyTorch
weights (`pytorch_model.bin`, `model.safetensors`). whisper.cpp cannot load those. It
needs the ggml build, which is what the catalog points at.
