# Changelog

## 1.30.0 — 30 November 2026

Transcription on GitHub Pages, with no second host and no Netlify: the offline worker
puts the two headers there itself.

### Added

- **The service worker isolates the page.** `SharedArrayBuffer` — which the speech
  runtime needs — normally requires `Cross-Origin-Opener-Policy: same-origin` and
  `Cross-Origin-Embedder-Policy: require-corp` on the document. GitHub Pages cannot send
  headers, but a worker decides what the browser treats as the document, so it adds them
  to the navigation response.
- **Opt-in, one reload.** Isolation changes the page's agent cluster, so it is not forced
  on everyone: the first time you press Transcribe, the app sets a `tm-isolate` cookie,
  says "reloading once", and reloads. From then on every load is isolated and
  transcription works. The desktop build needs none of this — its `taskmeet://` protocol
  sends both headers directly.

### Verified

- On a server that sends **no** isolation headers — the same conditions as Pages —
  `crossOriginIsolated` went from `false` on the first load to **`true`** on the next,
  served by the worker.
- With isolation, the JFK sample transcribes word for word (1.29.0), and the browser
  suite still passes: `node scripts/smoke.mjs` — 72 checks, `smoke:extra` — 9.
- `node tests/test.mjs` — 142 checks, including that every navigation path is wrapped
  when isolation is asked for, and that the worker looks for the cookie.

### Not verified in one run

- The whole Pages path end to end in a single session: turning isolation on mid-session
  detaches the document (that is what isolation does), so it needs a fresh tab. Verified
  in two steps instead — isolation via the worker, then transcription with isolation.

## 1.29.0 — 30 November 2026

**A real sentence, transcribed on the device, word for word.**

### The result

> "And so my fellow Americans ask not what your country can do for you, ask what you can
> do for your country."

That is whisper.cpp running in a WebAssembly sandbox in Chromium, on the tiny model
committed to this repository, driven through the app's own `TaskMeetTranscribe.transcribe()`.
The audio is whisper.cpp's own public-domain sample.

### Fixed

- **Every transcript was being thrown away.** The parent removed its `message` listener as
  soon as the sandbox said it was ready, so the reply that followed was never delivered —
  the sandbox logged "Transcription completed successfully" and the app waited out its
  timeout. The listener now stays for the life of the page. This was the last blocker, and
  it had been hiding behind the previous one.

### Added

- A permanent browser check: `smoke:extra` serves the sample with the isolation headers,
  transcribes it, and asserts the sentence. It skips with a printed notice when the model
  is not in the checkout.

### Verified

- `node tests/test.mjs` — 141 checks.
- `node scripts/smoke.mjs` — 75 checks.
- `node scripts/smoke-extra.mjs` — 9 checks, including
  `a spoken sentence is transcribed on this device`.

## 1.28.0 — 30 November 2026

**Transcription works.** A real run through the app's own path returned text from
whisper.cpp in Chromium.

### Fixed

- **The ESM rebundle.** The runtime is now `whisper-web.mjs` loaded with
  `<script type="module">`, so emscripten's `new URL('./main.js', import.meta.url)` has a
  real base instead of `Failed to construct 'URL': Invalid URL`.
- **`main.js` ships beside the module.** The emscripten glue fetches it at run time; it
  was missing from the folder, which is why the module aborted after starting.
- **The desktop shell now serves the app from a custom `taskmeet://` protocol** with
  `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy:
  require-corp`, because `file://` cannot send headers and the runtime needs
  `SharedArrayBuffer`.

### Verified — this is the one that matters

- A 2.5-second synthetic tone went through `TaskMeetTranscribe.transcribe()` → sandbox
  iframe → whisper.cpp → back as **`[BEEP]`**, which is exactly what whisper emits for
  non-speech audio. The pipeline is real: model seeded, audio decoded, resampled to
  16 kHz, inference completed, text returned.

### Known limitation, stated in the interface

- The live GitHub Pages site **cannot** run this: the runtime needs cross-origin
  isolation, and Pages cannot send response headers. `TaskMeetTranscribe.status()` now
  detects that and says "This host does not allow the shared memory the speech runtime
  needs" instead of failing after five minutes. The desktop build and any host with a
  `_headers` file can.

### Verified (tests)

- `node tests/test.mjs` — 141 checks; `node scripts/smoke.mjs` — 75; `smoke:extra` — 8.

## 1.27.0 — 30 November 2026

The transcription blockers are now diagnosed rather than guessed, and one of them is the
host, not the code.

### Found

- **The runtime aborts because the page is not cross-origin isolated.** whisper.cpp in
  WebAssembly uses threads, which need `SharedArrayBuffer`, which a browser only provides
  with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy:
  require-corp`. Without them: `Aborted(). Build with -sASSERTIONS for more info.` With
  both headers added to a local server, the abort disappeared — measured, not assumed.
  **GitHub Pages cannot send response headers**, so transcription cannot run there.
- **The next blocker is the bundle format.** With isolation on, emscripten resolves
  `new URL('./main.js', import.meta.url)`; in a plain IIFE that base is undefined and the
  error becomes `Failed to construct 'URL': Invalid URL`. Bundling as an ES module and
  loading it with `<script type="module">` fixes it.
- **The quantised model was not the problem.** Switching q5_1 for the unquantised
  `ggml-tiny.bin` (74.1 MB, digest `be07e048…1b21`) changed nothing, which is how the
  isolation cause was isolated.

### Changed

- The catalog now points at the unquantised model, which every whisper.cpp build reads.
- `docs/play/components/README.md` records both requirements with the evidence.

### Still not working

- No transcript has been produced, and the app still says the runtime is not part of this
  build (`VERIFIED = false`). Running it needs a host that sets two headers — Netlify,
  Cloudflare Pages, or the Electron build — plus the ESM rebundle.

### Verified

- `node tests/test.mjs` — 139 checks; `node scripts/smoke.mjs` — 75; `smoke:extra` — 8.

## 1.26.0 — 30 November 2026

The two real blockers behind transcription are fixed. The handshake between the app and
the runtime is not, and this entry says so.

### Fixed

- **The runtime could not compile WebAssembly.** The app's own policy forbids it, and
  rightly so. The runtime now runs in a sandbox document
  (`components/whisper/runtime.html`) with its own policy that allows WebAssembly and the
  dynamic `Function` calls inside emscripten's embind bindings. The app's pages keep
  their strict `script-src 'self' 'wasm-unsafe-eval'`; nothing else is relaxed.
- **The audio handoff passed an empty buffer.** `whisper-runtime.js` still carried a
  placeholder that sliced the recording to zero bytes, so every attempt failed with
  "That recording is empty" while the file itself decoded perfectly. The placeholder is
  gone; the real call is in place.

### Not working yet, stated plainly

- **No transcript has been produced.** With the sandbox in place, the last attempt
  waited out its timeout with no reply from the frame. The model installs and verifies,
  the bundle loads in the sandbox (`WhisperWeb.transcribe` is present), and the app still
  reports "the speech runtime is not part of this build" — because it is not, until this
  is finished. `whisper-runtime.js` has `const VERIFIED = false` guarding the
  registration, so nothing in the interface promises a transcript it cannot deliver.

### Verified

- `node tests/test.mjs` — 139 checks, including the policy assertion that the app allows
  WebAssembly but still forbids `eval`, and that nothing fetches a remote model.
- `node scripts/smoke.mjs` — 75; `node scripts/smoke-extra.mjs` — 8.

## 1.25.0 — 30 November 2026

The whisper runtime is vendored and the model is in the repository. One handoff is still
broken, and this entry says exactly which.

### Added

- **The speech runtime, vendored.** `@remotion/whisper-web` (MIT) — whisper.cpp compiled
  to WebAssembly — bundled with esbuild into `docs/play/components/whisper/whisper-web.js`,
  1.5 MB, fetched only when somebody transcribes. No build step at runtime, no CDN.
- **`js/whisper-runtime.js`** registers `window.TaskMeetWhisperRuntime` and seeds the
  runtime's own model store with the bytes TaskMeet already verified, so the 30 MB is
  never downloaded twice and never fetched from a host that forbids our origin.
- **The model is committed**, as you chose: `docs/play/components/ggml-tiny-q5_1.bin`,
  30.7 MB, so the live Pages site can serve it.

### Fixed

- **The service worker was deleting the component cache on every update.** Its activate
  handler cleared every cache except the shell's, which threw away a 30 MB model each
  time the app version changed. It now only clears caches it owns.

### Still broken, stated plainly

- **Audio does not reach the model yet.** The model installs (verified: 32,152,673
  bytes, digest matches, `status()` reports ready), the runtime bundle loads, and the
  call fails at the handoff with an empty buffer — `That recording is empty` — although
  the same file decodes fine when read directly in the page. That is the one defect
  left, and transcription is not claimed to work until it is fixed.

### Verified

- `node tests/test.mjs` — 139 checks.
- `node scripts/smoke.mjs` — 75; `node scripts/smoke-extra.mjs` — 8.
- In the browser: model installed and reported ready with the runtime present.

## 1.24.0 — 30 November 2026

The speech model is real, verified and pinned. The runtime is the one piece still missing,
and this release says so in the app rather than pretending.

### Added

- **`scripts/fetch-component.mjs`** downloads a component server-side, checks its size
  and SHA-256, and only then writes it into the app. Run once:
  `node scripts/fetch-component.mjs --id whisper-tiny` — 30.7 MB, digest
  `818710568da3…c3d7`, pinned in the catalog.
- **`js/transcribe.js`** is the gate in front of transcription. It reports exactly what
  is missing — no runtime, no model, or both — and only calls the runtime when both are
  present. A runtime registers itself as `window.TaskMeetWhisperRuntime`.
- **A Transcribe action on a voice memo**, which either writes the words into the memo
  (making them searchable) or tells you which piece to install and takes you to Settings.

### Fixed

- **The partial-download snapshot was quadratic.** It copied the whole buffer every
  500 ms, so a 30 MB model copied gigabytes and the install crawled; it now snapshots
  every 4 MB, and the same install completes in about 20 seconds.
- **The service worker cached optional components too**, storing a 30 MB model twice.
  Component paths now pass straight through.

### What is honest about the state of this

- The model is **not in git** (`docs/play/components/*.bin` is ignored): 30 MB in a
  clone is not worth it. A deployment that wants the live site to install the model runs
  the fetch script before publishing.
- **The whisper.cpp WASM runtime is not in this build.** Without it the app refuses to
  transcribe and says which piece is missing. `@remotion/whisper-web` (MIT, 1.4 MB
  emscripten build) is the package I would vendor as a second component — that is the
  next step, and it is a dependency decision, not a technical one.

### Verified

- `node tests/test.mjs` — 138 checks, including the pinned digest, the same-origin rule
  (a catalog may record an upstream `source`; the app only ever fetches its own origin),
  and both refusal messages.
- In the browser: the 30 MB model installed in ~21 s and cached; with a stub runtime
  registered, `transcribe()` returned the runtime's text; without one, it refused with
  "The speech runtime is present, but the model is not installed."
- `node scripts/smoke.mjs` — 75; `node scripts/smoke-extra.mjs` — 8.

## 1.23.0 — 30 November 2026

A component install can no longer half-finish, and the worker was caching half a file.

### Changed

- **Resumable installs.** Bytes already received are kept under a `.part` key and the
  next attempt continues with a `Range` request instead of starting a 75 MB download
  again. A server that ignores `Range` is detected (it answers 200) and the install
  restarts cleanly. The finished component is only written once its digest passes, so an
  interrupted install is never mistaken for a working one.
- **Room is checked before the download**, not during it: `navigator.storage.estimate`
  must show the size plus a fifth spare, or the install refuses with the numbers.
- **Progress carries speed and time remaining**, and the partial is saved every half
  second so a dropped tab can resume where it stopped.

### Fixed

- **The service worker cached partial responses.** It treated any `ok` response as
  cacheable, and 206 is `ok` — so a slice could later be served as the whole component.
  Worse, the Cache API matches on URL alone, so a ranged response and a full one collided
  under the same key. It now refuses to cache a 206 and passes any request carrying a
  `Range` header straight to the network.

### Verified

- `node tests/test.mjs` — 134 checks, including the worker rule and the install's
  construction (range request, 206 detection, digest before caching, partial cleanup).
- `node scripts/smoke-extra.mjs` — 8 checks, including a real lifecycle against a
  Range-capable server: a 300 KB component installed with 10 progress ticks, a genuine
  half-download resumed from 153,600 bytes, the `.part` key removed afterwards, and a
  wrong digest refused.
- `node scripts/smoke.mjs` — 75 checks.

## 1.22.1 — 30 November 2026

The packaging pipelines were brought up, and both now build.

### Fixed

- **The desktop installers build on all three platforms.** The macOS leg produced its
  `.dmg` and then crashed in electron-builder's `computeChannelNames` — `desktop/package.json`
  had no `repository`, so it looked for a publish target and found none. It has one now,
  and `publish` is explicitly `null`: these installers are workflow artifacts.
- **The Android APK builds.** `android-actions/setup-android@v3` fails on the current
  runner image (`sdkmanager` cannot find the `tools` package). The ubuntu image already
  carries the SDK, so `ANDROID_SDK_ROOT` points at it and the setup step is gone.

### Verified, by artifact

- `desktop`: windows-latest 81.9 MB, ubuntu-latest 107.9 MB, macos-latest 98.5 MB — all
  three jobs success.
- `mobile`: `taskmeet-android-unsigned`, 3.7 MB compressed. Downloaded and inspected:
  a valid APK (537 entries, `AndroidManifest.xml`, `classes.dex`, debug signature) with
  the real app inside — 52 files under `assets/public/`, and `index.html` carrying the
  `v1.22.0` build stamp.

## 1.22.0 — 30 November 2026

P2, the team ledger: a decision log worth sharing, and nothing else.

### Added

- **Share the decision log.** Settings → *Export a ledger* writes a `.tmledger` file
  containing the decisions only — number, title, status, date, owner, the recorded
  reason, what it supersedes, the review date. Notes, tasks, reminders and attachments
  never enter the file, which is enforced by building each row from an explicit field
  list rather than by copying the record.
- **Open a shared ledger.** It opens read-only, with a filter across title, reason,
  owner and number, a status filter, and a summary line ("4 of 4 · 2 accepted · 1
  proposed"). *Add to my ledger* is add-only: an existing decision number is never
  rewritten, so importing a colleague's log cannot change your record of a decision.
- The file is sealed with a checksum, so an edit made after export is reported as
  corrupt instead of being read as fact.

### Verified

- `node tests/test.mjs` — 129 checks: a ledger carries no notes, tasks, reminders or
  attachment text; a sealed ledger parses and an edited one is refused; the summary
  counts and the filters behave.
- In the browser: exported a 1,308-byte ledger from one profile and opened it in
  another — four rows, correct summary, "okta" narrowed it to one; then *Add to my
  ledger* added four and left an existing DR-0001 untouched ("Nothing existing was
  changed").
- `node scripts/smoke.mjs` — 75; `node scripts/smoke-extra.mjs` — 7.

## 1.21.0 — 30 November 2026

Your four answers, built: on-device transcription chosen, Electron and an unsigned APK
scaffolded, manual encrypted sync, and the machinery for large features to arrive as
separate downloads.

### Added

- **Moving the vault between devices (P1, manual).** Settings → *Export encrypted file*
  writes one `.tmvault` file, encrypted with a passphrase you type; *Import from a file*
  reads it on the other device, asks the same passphrase, and merges or replaces. No
  cloud account is connected, nothing runs in the background, and no new permission is
  requested. Verified between two separate browser profiles: a decision created in one
  arrived in the other, and the import reported "Merged 1 record(s)".
- **Optional components (`js/components.js`).** A model is not shipped inside the app:
  it is a component, fetched once when asked for, cached in Cache Storage, verified
  against its size and SHA-256, removable again, with real progress rather than a
  spinner. This is the mechanism your "large features as separate downloads" needs;
  the catalog names the whisper and lens models with what each is for and how big it is.
- **Desktop shell (`desktop/`).** Electron with `nodeIntegration: false`,
  `contextIsolation: true`, `sandbox: true`, no menu, and every external link handed to
  the real browser. `desktop.yml` builds Windows, macOS and Linux installers on a tag.
- **Mobile wrapper (`capacitor.config.json`).** `mobile.yml` builds an **unsigned**
  debug APK: signing needs a keystore, which is yours to create.

### What I could and could not verify

- Verified here: the encrypted export and import end to end between two profiles; the
  component catalog, its digest check and its refusal of an unknown id; the shell's
  isolation settings and the packaging configs, by test.
- **Not verified here, and said plainly:** the installers and the APK. This sandbox
  cannot fetch Electron's binaries or the Android SDK. Those workflows run on GitHub's
  runners, and their artifacts are the first real proof.

### Verified

- `node tests/test.mjs` — 126 checks.
- `node scripts/smoke.mjs` — 75; `node scripts/smoke-extra.mjs` — 7.

## 1.20.0 — 30 November 2026

D5, the half of it that needs nothing from anyone: record a voice memo on the device.

### Added

- **Voice memos.** The quick-capture sheet has a record button: it records through the
  browser's own MediaRecorder, stops at ten minutes, names the memo for when it was
  made ("Voice memo 30 Nov, 09:05"), and attaches it to the note when the note is
  saved. It plays back from the attachment list.
- `js/recorder.js` holds the format negotiation, the duration formatting and the
  naming, so all three are tested. The browser picks the first format it supports
  (Opus in WebM, Ogg, then MP4).
- Nothing is uploaded, and nothing is transcribed — the sheet says "no transcript" next
  to the button rather than leaving the gap to be discovered later.

### Not added, and why

- **Transcription.** Speech to text needs a model and a licence decision, and it is the
  one part of D5 that is not mine to make. The recording is the durable half: a memo
  captured today can be transcribed by a later version without being re-recorded.

### Verified

- `node tests/test.mjs` — 118 checks, four for the recorder (durations, naming,
  support detection, and that the sheet admits there is no transcript).
- `node scripts/smoke-extra.mjs` — 7 checks, including a real recording: with a fake
  microphone, Chromium recorded two seconds and stored a 7 KB `audio/webm` attachment
  owned by the note.
- `node scripts/smoke.mjs` — 75 checks.

## 1.19.0 — 30 November 2026

C7, and still no new dependency: the formats are read with what the app already ships.

### Added

- **`.docx`, `.xlsx` and `.pptx` text is read.** Each is a ZIP of XML, and the app
  already carries JSZip for its backup archive — unzip the part that holds the words
  and strip the tags. Word paragraphs, Excel's shared string table, and PowerPoint
  slides in slide order. JSZip is fetched on demand, so nobody who never attaches a
  document pays for a 97 KB zip reader.
- **PDF text, best effort.** A PDF's words sit in Flate-compressed content streams, and
  the browser can inflate those natively (`DecompressionStream`), so the simple case
  needs no library either: parse the streams, inflate, pull the `Tj` and `TJ` operands.
- Both feed the same path as text files: captured at attach time, cleaned, capped at
  20,000 characters, indexed, and openable from a search hit.

### Still not covered, and recorded as C8

- A **scanned PDF** has no text layer, and a PDF that encodes text as glyph ids needs
  its font map to turn those back into words. Neither is possible without OCR or a
  parser library. Such a file is still searchable by its filename, and the app does not
  pretend otherwise.

### Verified

- `node tests/test.mjs` — 114 checks: a built `.docx` unzipped with paragraphs in order,
  an `.xlsx` shared-string table, a `.pptx` keeping slide order, a PDF with an
  uncompressed text stream, and a refusal (not a guess) for a broken archive.
- In the browser: a real `.docx` attached to a decision, then a phrase from inside it
  searched — one hit, `contract-terms.docx`, no console errors.
- `node scripts/smoke.mjs` — 75; `node scripts/smoke-extra.mjs` — 6.

## 1.18.0 — 30 November 2026

An attachment can now be found by what is inside it — for the formats that need no
parser.

### Added

- **Text inside attachments is indexed.** When a `.txt`, `.md`, `.csv`, `.json`, `.ics`,
  `.log`, `.yml` or similar file is attached, its text is read on this device, cleaned,
  capped at 20,000 characters, stored with the attachment record, and given to the
  search index as its own result type. A phrase from inside a contract now finds the
  contract, and opening the hit opens the decision, note or task it belongs to.
- `js/extract.js` holds the rule for what counts as text and how it is cleaned, so both
  are tested.

### Not added, deliberately

- **PDF, DOCX, XLSX and PPTX are not read.** That needs a parser library, and this
  repository loads nothing it did not write. Those attachments stay searchable by
  filename, and the backlog records the gap as C7 rather than the feature pretending to
  cover them.

### Fixed

- **The test summary printed in the middle of the run.** `test()` awaits its body, and
  an `await` defers completion by a microtask, so the summary raced ahead of tests it
  had not run yet — a green run looked truncated. Every body is collected and awaited
  before the summary now.

### Verified

- `node tests/test.mjs` — 109 checks, including three for extraction (which formats
  count as text, how the text is flattened and capped, and that an attachment's text
  and filename are both searchable and point at their owner).
- In the browser: a `.txt` attached to DR-0018, then a phrase from inside it searched —
  one hit, `supplier-terms.txt`, owned by DR-0018, no console errors.
- `node scripts/smoke.mjs` — 75 checks; `node scripts/smoke-extra.mjs` — 6.

## 1.17.0 — 30 November 2026

The second half of the theme curation: the rules that served the retired themes are gone.

### Changed

- **26,465 characters of theme CSS removed** — 1,704 lines across five stylesheets, for
  rules whose selectors could only ever match a retired theme. The stylesheet set went
  from 154 KB to 128 KB raw, and from 32.5 KB to 27.9 KB gzipped.
- Only rules where **every** selector named a retired theme were dropped; a rule shared
  with a surviving theme stayed. The picker's swatches for retired themes went with them.

### Verified

- axe clean on all six surviving themes after the deletion, each applied and measured.
- `node scripts/screenshots:check` reported six views changed — the date in the page
  header (29 → 30 November) and the shorter theme list in Settings. Both inspected.
- `node tests/test.mjs` — 106 checks; `node scripts/smoke.mjs` — 75;
  `node scripts/smoke-extra.mjs` — 6.

## 1.16.0 — 30 November 2026

The theme set is curated, as proposed and approved.

### Changed

- **Fifteen themes became six.** The set mixed moods (garden, night) with operating
  systems (win11, xp, aero) and games (minecraft, roblox, cod); a person could not tell
  what "aurora" meant next to "aero", and every theme cost its own contrast work, art
  treatment and dark/light answer. What remains answers a different need each:
  `garden` (default), `night` (low light), `ocean` (cool), `clay` (warm), `galaxy`
  (expressive dark), `highcontrast` (legibility).
- **Every retired id maps to the nearest survivor** in `js/themes.js`, so a vault saved
  under "minecraft" opens in "garden" rather than falling back silently. The catalog
  and the alias table moved out of `app.js` so they can be tested.
- The theme CSS for the retired themes stays in the stylesheet for now: removing ~1,000
  lines of theme rules is a separate change with its own visual risk, and the ids are
  unreachable from the picker.

### Verified

- axe clean on all six surviving themes, applied and measured one at a time.
- `node tests/test.mjs` — 106 checks, including three for the theme set (six ids, every
  alias pointing at a survivor, every catalog entry complete).
- `node scripts/smoke.mjs` — 75 checks; `node scripts/smoke-extra.mjs` — 6.

## 1.15.0 — 30 November 2026

Fifteenth batch, on your decisions: encryption in, but optional; terms written for
the PolyForm licence; Hindi out.

### Added

- **Optional vault encryption.** Settings → *Encrypt this vault* takes a passphrase
  (eight characters minimum), derives a key with PBKDF2-SHA-256 at 310,000 iterations
  and stores the vault as AES-GCM ciphertext. The passphrase is never stored: the app
  says so before it turns on, and again on the lock screen. A reload shows a lock
  screen; a wrong passphrase is refused; *Remove encryption* writes it back as plain
  text. An untouched tab cannot write over a locked vault.
- **`TERMS.md`**: what the PolyForm Noncommercial licence allows, what it does not,
  and what you are responsible for — the vault living only in the browser, the
  backup, the passphrase, and the absence of any warranty.

### Changed

- Hindi / Devanagari UI: **out**, by your decision. The backlog row is cancelled.

### Verified

- `node tests/test.mjs` — 103 checks, including five for the crypto path (round trip,
  wrong passphrase, tamper, short passphrase, envelope detection).
- `node scripts/smoke.mjs` — 75 checks.
- `node scripts/smoke-extra.mjs` — 6 checks, including encryption end to end: stored
  as ciphertext, locked on reload, refused a wrong passphrase, opened with the right one.

## 1.14.0 — 29 November 2026

Fourteenth batch: the interface stopped depending on the reader's font.

### Added

- **An icon set.** The shell used Unicode marks as icons (◷ ✓ ▤ ✳ ⌕ ⚙ ✎ ＋), which
  render as empty boxes where the system font lacks them and are announced by a
  screen reader as whatever the font calls them. `js/icons.js` draws them as 16px
  inline SVGs that inherit the current colour, carry no text and depend on no font;
  the shell paints them at boot from `data-icon` placeholders.

### Fixed

- **The hero illustration rendered blank.** `content-visibility: auto` on the art
  container, added in 1.11.0 as a paint optimisation, skipped the panel until it was
  scrolled into view — which the screenshots caught. `contain: paint` alone is
  enough, and the art now arrives at idle within 250 ms.

### Verified

- `node tests/test.mjs` — 98 checks.
- `node scripts/smoke.mjs` — 75 checks, including axe on six views, a phone profile
  and the landing page.
- `node scripts/smoke-extra.mjs` — 5 checks.
- Screenshots recaptured and inspected: sidebar, dock, stat cards and hero.

## 1.13.0 — 29 November 2026

Thirteenth batch: the two remaining items that needed no dependency and no decision.

### Added

- **An offline page for the one case that had none.** If a new build is deployed and
  the first load of it happens without a network, the worker has nothing cached for
  that navigation. It used to answer with a bare 503; it now serves a precached page
  that says the vault is safe, where it lives, and that one reconnect ends it. The
  page is standalone — no script, no other origin — and a browser check opens the app
  offline to prove it appears.
- **iOS launch images.** Six `apple-touch-startup-image` files at the sizes iOS asks
  for (375×667 through 768×1024), generated from the app mark, with a test that every
  declared image exists at the size its media query claims. Without one iOS shows a
  white screen while the app boots.

### Verified

- `node tests/test.mjs` — 98 checks.
- `node scripts/smoke.mjs` — 75 checks.
- `node scripts/smoke-extra.mjs` — 5 checks.

## 1.12.0 — 29 November 2026

Twelfth batch: the vault can tell damage from absence, a decision can remind you
before its own review, and the threat model is tested rather than described.

### Added

- **A checksum on every vault write.** The payload is stored as `{body, checksum}`
  with an FNV-1a digest of the body. On load a mismatch means the write was cut off
  or edited, so the damaged bytes are copied to `taskmeet-vault-damaged`, the older
  copy is used if it is intact, and the app says which happened. Before this, a
  truncated vault was indistinguishable from no vault and quietly came back as the
  sample data. An unsealed vault from an older build still loads.
- **A review reminder on a decision**: *Remind me 3 days before the review* creates a
  reminder three days ahead of the decision's own review date, undoable.
- **The threat model is tested**: no `eval`, no `new Function`, no `document.write`,
  no cross-origin reference in any shipped script, and no inline event handlers in
  the shell — each an assertion in `tests/test.mjs` rather than a paragraph in
  `SECURITY.md`.
- A two-tab browser check: an idle tab adopts another tab's write without asking.

### Fixed

- The cross-tab listener compared the stored payload against the in-memory vault; once
  writes were sealed, every write looked like a conflict and opened the merge dialog.
  An untouched tab now seeds its baseline at boot and adopts cleanly.

### Verified

- `node tests/test.mjs` — 96 checks.
- `node scripts/smoke.mjs` — 75 checks.
- `node scripts/smoke-extra.mjs` — 4 checks.

## 1.11.0 — 29 November 2026

Eleventh batch: the waiting-on board, an editable review checklist, Lighthouse and
coverage gates in CI — and three accessibility defects that the new gates caught.

### Added

- **A waiting-on board** on Today: open follow-ups grouped by who or what they wait
  for, largest group first, completed ones excluded, each row a link to the task.
- **The meeting review is an editable checklist**: every extracted action has an
  owner and a due date you can correct before it becomes a task, plus *Select all*
  and *None*.
- **Lighthouse in CI** (`npm run lighthouse`, `scripts/lighthouse.mjs`). It serves
  `docs/` compressed the way Pages does and gates accessibility, best practices and
  SEO at 95 / 90 / 90.
- **A coverage floor in CI**: `npm run test:coverage` requires 90% lines, 85%
  functions, 70% branches. This needed a real change — the unit tests compiled the
  modules as strings in a `vm`, which no coverage tool can see, so they are imported
  as modules now. Measured: 94.4% statements, 94.4% lines, 89.2% functions, 74.1%
  branches.
- **`npm run smoke:extra`**: the two slowest browser checks moved into their own
  script, because the combined suite exceeded the 300-second ceiling and a suite that
  cannot finish cannot be trusted.

### Fixed

- **Three accessible-name mismatches** (`label-content-name-mismatch`), all found by
  the new mobile audit: the sidebar's Decisions link read "Decisions" while showing
  "Ledger", the search field read "Search your vault" while showing a shortcut glyph,
  and the notification bell read "Notifications and reminders" while showing a
  symbol. The name now comes from the content everywhere, or the visible label is
  part of it.
- **Performance is reported, not gated.** The same tree scored 29–45 across runs here,
  with long-task totals swinging 3.3 s–5.0 s, so a performance floor would test the
  machine rather than the app. The number is printed on every run and recorded as a
  follow-up to profile on real hardware. The decorative theme art was moved off the
  critical path (`requestIdleCallback`, `contain: paint`) as a real improvement, not
  a verified one.

### Verified

- `node tests/test.mjs` — 90 checks.
- `node scripts/smoke.mjs` — 75 checks.
- `node scripts/smoke-extra.mjs` — 3 checks.
- `npm run lighthouse` — accessibility 95–98, best practices 96–100, SEO 100.

## 1.10.0 — 29 November 2026

Tenth batch: the small things a daily user notices — recent searches, opening at
the matched sentence, a duplicate check, templates in the capture sheet, and a
reorderable list.

### Added

- **Recent searches** under the search box: the last eight queries that returned
  something, one click to run again, one to forget.
- **A hit opens at the sentence that matched.** The query travels with the hit, the
  first occurrence is wrapped and scrolled to — inside a decision entry, or the task
  row in Today.
- **A duplicate check** before a decision is logged: `similarity()` (cosine over the
  folded terms, stop words dropped) compares the title with the ledger, and anything
  at 60% or above opens *That looks familiar* with the existing entry, a link to it,
  and *Add it anyway*. A check, not a block.
- **Meeting templates in the capture sheet**, so a template is a first-class way to
  start a note rather than something buried in the meeting flow.
- **Reordering follow-ups**: drag a row, or use its ↑ / ↓ buttons (which is the
  keyboard path), with undo.
- **A visual baseline**: `npm run screenshots` writes `docs/screens/manifest.json`,
  and `npm run screenshots:check` exits non-zero when a view's structure changed.

### Changed — measured, then declined

- **J4, ship only the active theme's CSS**: measured first. The whole stylesheet set
  is 154 KB raw and **32 KB gzipped**; splitting per theme would save roughly a
  third of the gzipped bytes on first load, at the cost of a generator, fifteen
  stylesheets, and a service worker that must precache all of them anyway for
  offline theme switching — which makes offline worse. Recorded as declined with the
  numbers rather than done for the sake of the row.

### Fixed

- The first version of the visual baseline hashed PNG bytes and reported every view
  as changed on an unchanged tree. It hashes the rendered DOM with digits
  normalised instead, which is stable across runs and platforms and still fails on a
  real change — verified by changing one label and watching it fail, then reverting.

### Verified

- `node tests/test.mjs` — 90 checks (3 new: similarity, the manifest).
- `node scripts/smoke.mjs` — 76 checks (3 new: recent searches, templates, reorder).

## 1.9.0 — 29 November 2026

Ninth batch: the vault has a schema version and a migration path, two tabs can
merge instead of fighting, and CI now refuses a version that is not described.

### Added

- **A schema version and a migration step.** The vault records `schemaVersion`;
  loading a version 1 vault fills the decision metadata slot, gives tasks an id and a
  repeat field, and says so once. A vault written by a newer build is left untouched
  and reported, never rewritten.
- **A real merge between tabs.** When both tabs have changes, the app offers *Keep
  this tab*, *Take the other tab*, or *Merge both* — a union by id where this tab
  wins on a conflict, so a merge can add but never delete. The dialog says how many
  records a merge would add before it runs.
- **The Done filter is an archive**: grouped by month, newest completion first, with
  the completion date on each row. Completing a task now records `completedAt`.
- `docs/robots.txt` and `docs/sitemap.xml`.
- The ledger's count is a live region, so a screen reader hears it change.

### Changed

- CI fails when `VERSION` has no `CHANGELOG` section, or when `VERSION`,
  `MANIFEST.json` and `package.json` disagree. The release workflow refuses a tag
  that does not match `VERSION`.

### Verified

- `node tests/test.mjs` — 87 checks (10 new: migration, merge, robots/sitemap, live region).
- `node scripts/smoke.mjs` — 73 checks (1 new: the Done archive).

## 1.8.0 — 29 November 2026

Eighth batch: search gained a query language for dates and state, the calendar says
which zone it is written in, notifications can be answered without opening the app,
and both pages ask for no referrer.

### Added

- **Date and state filters in search**: `after:2026-02-01`, `before:2026-12-31`,
  `is:open`, `is:done`, alone or combined with terms, phrases, prefixes and
  `type:`. A record with no readable date cannot satisfy a date filter, so it drops
  out instead of being assumed recent.
- **Notification action buttons.** Reminders are shown by the service worker, which
  is the only way to attach *Mark done* and *Snooze 1 hour*; the worker routes the
  click back to an open window, or opens the app at the reminders sheet if none is
  open. The old constructor path stays as the fallback.
- `?action=reminders` opens the reminders sheet, for the case where the worker has
  to start a fresh window.

### Changed

- `X-WR-TIMEZONE` names the actual zone (`Intl` resolved) instead of a hard-coded
  `UTC`. Timed reminders were already UTC with a trailing `Z`; the all-day review
  dates are calendar dates in that zone, and now say so.
- Both pages send `<meta name="referrer" content="no-referrer">`.
  `X-Content-Type-Options` is a response header and cannot be set from a meta tag —
  the host sends it — so it is noted rather than pretended.

### Verified

- `node tests/test.mjs` — 77 checks (6 new: date/state filters, zone line, referrer).
- `node scripts/smoke.mjs` — 72 checks (2 new: a filtered query, the worker).

## 1.7.0 — 29 November 2026

Seventh batch: the ledger became usable at scale, a backup can carry the files,
and the repository got the documents a stranger needs.

### Added

- **Ledger controls.** Sort by newest, status or review date; hide superseded
  entries; accept every proposal in one action (undoable). The ledger pages at 50
  rows with a "show more" button instead of rendering the whole vault as HTML.
- **A backup that carries the attachment files.** An opt-in checkbox packs the vault
  and every attachment into one `.zip`; restoring accepts that `.zip` as well as the
  `.json` and writes the files back into IndexedDB under the ids the vault records
  reference.
- **`npm run screenshots`** captures one frame per view into `docs/screens/` with a
  seeded vault, so the README shows what the app looks like rather than one frame.
- **CONTRIBUTING.md**, a pull-request template and two issue forms.

### Fixed

- The heading focused on every view change drew a focus ring — correct for a
  control, wrong for a heading that a screen reader announces anyway.

### Verified

- `node tests/test.mjs` — 71 checks.
- `node scripts/smoke.mjs` — 70 checks (4 new: ledger paging, sorting, bulk accept).

## 1.6.0 — 29 November 2026

Sixth batch: recurring follow-ups, a calendar that reads as well as writes, typo
tolerance, two phone profiles in the suite, and the architecture written down.

### Added

- **Repeating follow-ups.** A task can repeat weekly or monthly. Completing it
  creates the next occurrence with its reminder, dated forward until it is in the
  future, and says when.
- **Calendar import.** `ics.js` reads RFC 5545 as well as writing it: folded lines,
  `VALUE=DATE`, `Z` timestamps, escaped text. Settings → *Import calendar (.ics)*
  turns a calendar file into reminders, skipping any whose `UID` is already here,
  with undo.
- **Typo tolerance in search.** A term with no postings is matched against the
  vocabulary by trigram overlap (Dice ≥ 0.5, three candidates at most), and the
  result line says what it corrected to. Nonsense still returns nothing.
- **Two phone profiles in the browser suite**: iPhone 12/13 (390×844, DPR 3) and
  Pixel 7 (412×915, DPR 2.6), each rendered *and* audited by axe.
- **`docs/ARCHITECTURE.md`** — modules, the state shape, every storage key, the ten
  invariants the code depends on, and the route a new feature takes.

### Fixed

- **The Today panel listed three decisions that were not in the vault.** DR-0018,
  DR-0017 and DR-0016 were written into the markup and never replaced, so the panel
  showed sample data on an empty vault. It renders the real three now, and the rows
  are keyboard-openable — which is also what axe's mobile-only
  `scrollable-region-focusable` failure was pointing at.

### Verified

- `node tests/test.mjs` — 71 checks (9 new: fuzzy search, calendar parsing).
- `node scripts/smoke.mjs` — 66 checks (7 new: repeating task, calendar import, two
  phone profiles, the rendered decision list).

## 1.5.1 — 29 November 2026

### Removed

- **The in-app "Download app package" button**, and the code behind it. It exported
  the site's own source as a ZIP from inside the running app, which duplicated what
  the repository and the release asset already provide, and it was the one feature
  that needed JSZip at runtime. Markdown export still uses JSZip for its ZIP; the
  vendored copy stays.

### Changed

- The build-time package (`npm run pack` → `dist/taskmeet-app-<version>.zip`, attached
  to each release by CI) is unchanged and is now the only way to get a runnable copy.

## 1.5.0 — 29 November 2026

Fifth batch: restoring a vault shows what it costs, extraction carries its own
confidence, and the helpers moved somewhere a test can reach them.

### Added

- **Restore shows a diff first.** Replacing the vault used to be one `confirm()`
  that said nothing about what was about to be lost. It now lists decisions, notes,
  follow-ups, reminders and attachments — current, backup, and the change — before
  anything is written, and the outgoing copy stays available for the tab.
- **Paste from the clipboard** on the capture sheet, with an honest failure message
  when the browser refuses to let a page read the clipboard.
- **Confidence per extracted decision.** Each candidate from a meeting carries
  Tentative or Confirmed, chosen before it enters the ledger, instead of every
  extracted decision arriving as Tentative with no way to say otherwise.
- **Two tabs no longer fight.** When another tab writes the vault and this tab has
  nothing unsaved, the change is adopted and re-rendered; when there are local
  changes, the notice names that instead of a generic "changed elsewhere".
- **`js/format.js`** — the byte formatter, CSV quoting, quota test, decision-id
  allocation and vault summary, moved out of `app.js` so they have tests.
- **Release notes come from the changelog.** `scripts/changelog.mjs` prints the
  section for `VERSION`, and the release workflow uses it as the notes, so a release
  is described once.

### Verified

- `node tests/test.mjs` — 62 checks (6 new: the format helpers).
- `node scripts/smoke.mjs` — 59 checks (2 new: the restore diff, the paste button).

## 1.4.0 — 29 November 2026

Fourth batch: the last inline colours became tokens, the Today cards stopped
lying, and the small things a daily user misses.

### Fixed

- **The Today cards were hard-coded.** "18 decisions", "6 open threads", "2 needs
  a look" and the sidebar badge were written into the markup, so they read the same
  on an empty vault as on a full one. They are computed now, from the vault, on every
  change — and the "needs a look" count is the overdue reviews plus the entries
  marked as needing attention.
- **301 inline hex utilities became theme tokens.** Text, background and border
  colours now come from `--color-text`, `--color-muted`, `--color-primary`,
  `--color-accent`, `--color-line`, plus new `--color-danger`, `--color-warn` and
  `--color-warn-soft` that the dark themes answer for themselves. The attribute-
  selector bridge that made dark themes readable in 1.3.0 is gone, because nothing
  needs it now.
- **Text on the accent surface** measured 3.93–4.13:1 across themes; it now uses an
  `.on-accent` label token, so every theme clears 4.5:1.

### Added

- **CSV export of the ledger** — id, title, status, recorded, source, confidence,
  health, review date, supersede chain, open follow-ups, rationale. RFC 4180 quoting
  and CRLF rows.
- **Reminder snooze** — 15 minutes, an hour, or tomorrow, from the notifications
  sheet, with undo.
- **`prefers-reduced-motion` support**: view transitions and the atmosphere layer
  are switched off when the system asks for less motion.
- **A search result count in a live region** (`role="status"`), so a screen reader
  hears "3 results for okta" instead of the whole result list being re-announced.
- A 320 px viewport check in the browser suite.

### Verified

- `node tests/test.mjs` — 56 checks.
- `node scripts/smoke.mjs` — 56 checks (6 new: live stats, CSV download, snooze,
  search status, 320 px, plus the axe audits).
- axe clean on eight themes and six views.

## 1.3.0 — 29 November 2026

Third batch: accessibility became something the build measures, the search index
stopped rebuilding from scratch, and a release now carries a runnable package.

### Added

- **axe-core in the browser suite.** Six views plus the night theme and the landing
  page are audited against WCAG 2.0/2.1 A and AA on every run, and the run fails on
  any violation. The first audit found 12 real defects, all now fixed.
- **Search index persistence.** The index is serialised to IndexedDB and keyed by a
  fingerprint of the vault (a hash of ids and text lengths, no tokenising). Measured
  before building it: a rebuild costs ~100 ms at 300 records, ~310 ms at 1,500 and
  ~1.3 s at 6,000. A matching copy is now loaded instead of rebuilt.
- **A release package.** `npm run pack` builds `dist/taskmeet-app-<version>.zip`, and
  `.github/workflows/release.yml` attaches it to the tag, so a release page carries a
  runnable copy instead of only a source link.
- **A stall watchdog in the browser suite.** A hung step now prints the last check
  that completed instead of dying at a protocol timeout with no clue.
- **Content-Security-Policy on both pages**: `default-src 'self'`, `script-src
  'self'`, `object-src 'none'`, `base-uri 'none'`. The app loads nothing cross-origin,
  so a missed escape has nowhere to send data.

### Fixed

- **Story view threw on every render.** A stale `$('#editStory').onclick` referenced
  an element that does not exist, which killed the rest of the setup: the file
  handlers and the thumbnails. axe reported the consequence as a critical unlabelled
  file input.
- **Twelve accessibility defects**, measured rather than guessed: muted text at
  3.2–3.9:1 across the app, `#287457` links at 2.3:1 on dark surfaces, filled buttons
  whose label was a fixed white on a light-green night accent (1.9:1), the night
  sidebar painted `color-mix(…, white)` so it stayed light under light text (1.05:1),
  nav links inheriting the light theme's ink, and an unlabelled story file input.
- **Theme tokens that were too light**: `--color-muted` #77827a (3.9:1), ocean
  #72858b (3.5:1), clay #917e73 (3.4:1).
- **72 inline hex text colours** now use `var(--color-muted)`, and **32 link greens**
  use `var(--color-primary)`, so they follow the theme instead of fighting it.

### Changed

- The search box waits 150 ms after the last keystroke before running; every
  keystroke used to rebuild the result list.

### Verified

- `node tests/test.mjs` — 56 checks (5 new: CSP, index persistence round trip).
- `node scripts/smoke.mjs` — 50 checks, including `axe finds no accessibility
  violations (app)` and `(landing)`.
- Eight themes audited clean: default, ocean, clay, galaxy, cyberpunk, highcontrast,
  win11, night.

## 1.2.0 — 29 November 2026

Second batch: the ledger learns its history, follow-ups learn their owner and
date, and the accessibility gaps the audit named are closed.

### Added

- **Supersede chain.** A decision can name the one it replaces. The older entry is
  marked Superseded, points back at its successor, and both directions are shown in
  the ledger row, in the entry, and in the Markdown export (`supersedes` /
  `superseded_by` in front matter).
- **Owner and due date read off the action line.** `js/action-parse.js` extracts
  "Owner: Maya", "assigned to Priya Rao", "@finance", and the subject of "will";
  due dates from weekdays, "tomorrow", "next week", "12 Dec" and ISO dates, at 17:00
  local. Extracted follow-ups arrive with the owner and a reminder already set, and
  the review list shows what will be applied before you approve it.
- **Editable due dates.** Every follow-up has "Set a due date" / "Change due date";
  clearing it removes the linked reminder too. Overdue items are called out in the
  list instead of looking like any other date.
- **Cross-tab safety.** Decision IDs are allocated against the freshest vault in
  storage as well as the in-memory copy, so two tabs cannot mint the same `DR-`
  number; a write from another tab raises a "changed in another tab" notice with a
  reload action instead of merging silently.

### Changed

- The vault read is now `js/vault.js` — which key wins, and what counts as a vault —
  instead of inline code that no test could reach.

### Fixed

- The ledger row showed a hard-coded "Alex Lee" as the owner of every decision; it
  now shows the profile name.
- `aria-current` was never set, so the active view was colour-only. It is set now,
  and focus moves to the view heading on navigation.
- Ledger rows were click-only `div`s; they are focusable, announced as buttons, and
  open with Enter or Space.
- `@handle` owners were never matched: `\b` before `@` cannot match after a space.

### Verified

- `node tests/test.mjs` — 51 checks (12 new: action parsing, vault migration).
- `node scripts/smoke.mjs` — 48 checks (6 new: keyboard ledger, `aria-current`,
  due-date editor, action parser, vault module).

## 1.1.0 — 29 November 2026

The first batch off the backlog: undo, Markdown, print, storage recovery, and the
manifest shortcuts that were advertised but ignored.

### Added

- **Undo for every destructive change.** A snapshot is taken before a task is
  completed or removed, an inbox item is dismissed, a decision is accepted, an
  attachment is removed, or the vault is replaced. `Ctrl`/`⌘`+`Z` (outside a text
  field) or the toast action restores it. Attachments are deleted a minute after
  removal, so undo has something to restore. A vault restore keeps the outgoing
  vault in `sessionStorage` and offers "Undo restore" after the reload.
- **Markdown export.** One `.md` file per decision and per note, plus `tasks.md`,
  `reminders.md` and an index `README.md`, zipped on the device. Structured fields
  go in YAML front matter, quoted so a title containing `:` or `#` cannot break it.
  If the ZIP library is unavailable the vault is exported as one concatenated file.
- **Print stylesheet.** `css/print.css` is linked `media="print"`: chrome hidden,
  cards flattened, an open decision thread printed as the document, page breaks
  avoided inside a record, and a build stamp on the paper.
- **Storage recovery.** A full disk now opens a dialog with the estimate, the
  attachment total, a one-click backup, and a button that frees the space — instead
  of a toast and a lost write.
- **Manifest shortcuts work.** `?action=capture`, `?view=decisions`, `?view=search`
  and their siblings now do what the manifest says; the query string is cleaned
  from the URL afterwards.
- Settings reports storage usage against the browser's allowance.

### Changed

- A decision thread exports as Markdown (`.md`) instead of plain text, through the
  same builder the vault export uses.
- The vault backup button and the storage dialog share one downloader.

### Fixed

- Front matter in the Markdown export was emitted below the heading, where no
  parser would read it.
- Two records with the same title produced the same filename and one overwrote the
  other on export; paths are now de-duplicated.

### Verified

- `node tests/test.mjs` — 39 checks (14 new: markdown export, undo history, print
  stylesheet, precache drift).
- `node scripts/smoke.mjs` — 42 checks (11 new: Ctrl+Z undo, Markdown builder,
  print media, storage usage, `?view=` and `?action=` deep links).

## 1.0.0 — 29 November 2026

First release of the repository. The app itself was built earlier and shipped as a ZIP; this version is the one that works when published, and works offline.

### Fixed

- **Asset paths were absolute.** `href="/styles.css"` and `src="/app.js"` only resolve when the app is served from a domain root. On GitHub Pages a project site lives at `/TaskMeet/`, so every stylesheet and script 404'd and the page rendered unstyled with no behaviour. All references are relative now, and `scripts/smoke.mjs` loads the app at `/play/` to prove it.
- **Tailwind was loaded from a CDN at runtime.** `cdn.tailwindcss.com` is a JIT compiler that needs the network on every cold visit, contradicts the app's offline claim, and logs a production warning. The same utilities are now compiled once into `docs/play/css/tailwind.css` (27 KB instead of ~400 KB), and `npm run build:css` regenerates it.
- **Fonts came from Google Fonts.** Three families, one `@import`, a third-party request on every load. Now four woff2 files in the repository (latin subset, 92 KB total) served from `docs/play/fonts/`.
- **JSZip came from cdnjs.** The "download app package" button fetched a ZIP library over the network, so it failed exactly when it was most useful. Vendored to `docs/play/js/vendor/jszip.min.js`.
- **The app package exported a file list that no longer existed** and wrote a README telling people to expect CDN loading. Both corrected.
- **⌘1–⌘6 were printed next to every sidebar view and bound to nothing.** They switch views now, in the order the sidebar lists them.
- **Search was a substring test.** `haystack.includes(query)` — no ranking, no phrase support, no field weighting, and "reviews" did not match "review". Replaced with an inverted index: light stemming, title/body/meta weighting, saturating term frequency, quoted phrases, `word*` prefixes, `type:` filters, escaped snippets with `<mark>`.
- **The storage key said `daydoc-preview-v2`.** Renamed to `taskmeet-vault-v1`, with the old key still read and still written so an existing vault is never lost.
- **A filled button's label was painted from the wrong token.** `.masthead nav a` out-specified `.btn` on the landing page, so "Open the app" rendered in muted ink on the accent — 1.5:1. Filled controls now take their label from `--on-acc`, and the smoke test measures every filled control at 4.5:1.

### Added

- **Installable offline app.** `manifest.webmanifest` (standalone, maskable icon, three shortcuts) and a service worker that precaches the shell, serves navigation network-first with a cached fallback, and revalidates assets in the background.
- **Calendar export.** Open reminders and decision review dates as an RFC 5545 `.ics` file — CRLF line endings, 75-octet folding, escaped reserved characters, stable UIDs so a re-import updates instead of duplicating.
- **Vault search in the command palette.** Two characters in and `Ctrl`/`⌘` `Shift` `P` also searches notes, decisions and follow-ups.
- **A landing page** at `docs/index.html`, written for this app: the note → decision → follow-up thread as the hero, three-column steps, and the live app linked from the hero, the privacy band and the footer.
- **Tests that fail for the right reasons.** 25 dependency-free checks (asset integrity, precache drift, manifest icons, search ranking, calendar format) and 29 browser checks (render, search, palette, service worker, contrast, mobile overflow at 390 px).
- **CI and Pages deployment** in `.github/workflows/`, including a drift gate that fails if the committed Tailwind CSS is stale.
- **Keyboard skip link**, `aria-live` on the toast, and symbol-font fallbacks so interface marks do not render as empty boxes on machines without them.
- `MANIFEST.json`, `PAGES.json`, `VERSION`, `PRIVACY.md`, `SECURITY.md`, this changelog, and the PolyForm Noncommercial licence.
