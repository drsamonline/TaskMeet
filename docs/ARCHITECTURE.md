# Architecture

What the app is made of, where the state lives, and which rules the code relies on. Read this before changing anything in `docs/play/`.

## 1. Shape

```
docs/
  index.html            landing page (static, no JS)
  play/
    index.html          the app shell: markup + script tags, no logic
    css/                fonts.css · tailwind.css (compiled) · theme.css (tokens)
                        styles.css (themes) · theme-art.css · theme-world.css
                        theme-experiences.css · polish.css · responsive.css · print.css
    js/
      app.js            the orchestrator: state, render, every event handler
      microgpt.js       the text lens (phrase matching, not a model)
      search-index.js   inverted index: tokenise, weight, rank, fuzzy
      search-store.js   index ↔ IndexedDB, keyed by a vault fingerprint
      markdown.js       vault → .md files (front matter + prose)
      ics.js            reminders ↔ .ics (RFC 5545 write and read)
      undo.js           snapshot stack (serialised, capped)
      vault.js          which storage key wins, and what counts as a vault
      action-parse.js   owner and due date out of an action sentence
      format.js         bytes, CSV, quota test, id allocation, vault summary
      pwa.js            service-worker registration, install, update notice
      theme-art.js      per-theme inline illustrations
      theme-experiences.js  per-theme decoration
      vendor/jszip.min.js   ZIP for the Markdown export
    sw.js               precache + offline shell
    manifest.webmanifest
```

`index.html` carries no inline script. Every module is a plain IIFE that publishes one object on `window`, so load order is the only dependency mechanism and there is no build step for JavaScript.

## 2. State

One object, held in `app.js`, persisted to `localStorage` under `taskmeet-vault-v1` (mirrored to `daydoc-preview-v2`).

| Field | Shape | Notes |
|---|---|---|
| `decisions` | array of **arrays** `[id, title, status, recorded, source, body, meta]` | position matters; `meta` is an object (`confidence`, `health`, `reviewDue`, `supersedes`, `supersededBy`, `sourceNoteId`, `alternatives`) |
| `tasks` | array of objects | `id, text, owner, context, waitingOn, due, repeat, done, decisionId, sourceNoteId` |
| `inbox` | array of objects | raw captures: `id, text, type, date, capturedAt` |
| `reminders` | array of objects | `id, text, due, done, notified, taskId, uid` |
| `storyMedia` | array of objects | metadata only; the bytes are in IndexedDB |
| `plan`, `profileName`, `mood`, `features`, `welcomeGuideSeen` | scalars / objects | preferences |

| Store | Key / database | Holds |
|---|---|---|
| `localStorage` | `taskmeet-vault-v1` | the vault |
| `localStorage` | `daydoc-preview-v2` | the same vault, for an older build |
| `IndexedDB` | `daydoc-visual-story` | attachment bytes |
| `IndexedDB` | `taskmeet-search` | the serialised search index |
| `sessionStorage` | `taskmeet-pre-restore` | the vault a restore replaced, for one tab |

## 3. Flows

```
capture ──► inbox ──► lens (microgpt.js) ──► review sheet ──┬─► decisions[]  (status Proposed)
                                                            └─► tasks[]      (owner + due parsed)

decisions[] ──► ledger row ──► detail ──► chain (supersedes / supersededBy)
                                    ├─► follow-through (tasks with decisionId)
                                    └─► check-in (health, reviewDue)

tasks[] ──► Today ──► complete ──► repeat? ──► next occurrence
reminders[] ──► scheduler ──► toast + optional Notification

vault ──► markdown.js ──► .md zip        vault ──► format.js ──► .csv
vault ──► ics.js ──► .ics               .ics ──► ics.js ──► reminders[]
vault ──► JSON backup  ◄── restore (diff first)
```

## 4. Invariants

Break one of these and something silently degrades.

| Invariant | Why | Where |
|---|---|---|
| Every interpolated string goes through `escapeHTML` | the vault is user text rendered as HTML; a missed escape is XSS | all of `app.js` |
| `save()` is the only write path | it invalidates the search index, mirrors the legacy key, records `lastSavedPayload` and re-renders stats | `app.js` |
| Every destructive change calls `remember(label)` first | the undo stack is snapshot-based; a mutation without a snapshot is unrecoverable | task/decision/attachment/reminder handlers |
| `state` may be **reassigned**, never replaced by reference elsewhere | undo and cross-tab adoption assign a fresh object; closures read the binding | `applySnapshot`, storage listener |
| Search index is invalidated on any save | a stale index answers questions about a vault that no longer exists | `save()` → `searchIndex = null` |
| Colours come from tokens, never hex | eight themes, five of them dark; a hex works in one | `css/theme.css`, `css/styles.css` |
| Filled surfaces take their label from `--color-primary-contrast`; accent surfaces from `.on-accent` | fixed white measures 1.9:1 on the night accent | templates |
| `sw.js` `CACHE` and every `?v=` bump together with asset changes | a stale cache serves a stale app with no signal | `sw.js`, `index.html` |
| New JS/CSS files are added to the precache list **and** to the test's `onDisk` list | the test fails if they drift apart | `sw.js`, `tests/test.mjs` |
| Nothing loads from another origin | the offline claim and the CSP both depend on it | `tests/test.mjs` |

## 5. Testing map

| Layer | File | What it can see |
|---|---|---|
| Pure logic | `tests/test.mjs` (71) | modules loaded into a fake `window`: search, store, markdown, ics, undo, vault, parser, format; plus asset and CSP integrity |
| Behaviour | `scripts/smoke.mjs` (66) | a real Chromium at `/play/`: render, search, palette, shortcuts, undo, exports (real downloads and file uploads), service worker, axe on six views + two phone profiles + landing |
| CI | `.github/workflows/ci.yml` | both of the above, plus a gate that fails if `css/tailwind.css` is stale |

A module that is not in `tests/test.mjs` is covered only by the browser suite, which is slower and asserts less.

## 6. Adding a feature

| Step | File |
|---|---|
| 1. Put the rule in a module if it can be pure | `docs/play/js/<name>.js`, publish on `window`, keep it DOM-free |
| 2. Load it | `docs/play/index.html` script tag, with `?v=` bumped |
| 3. Cache it | `docs/play/sw.js` `ASSETS`, and bump `CACHE` |
| 4. Call it | `docs/play/js/app.js` |
| 5. Test it | `tests/test.mjs` (pure) and `scripts/smoke.mjs` (visible) |
| 6. Record it | `CHANGELOG.md` (one section per version), `docs/STATUS.md`, `docs/ENHANCEMENTS.md` |
| 7. Rebuild | `npm run build:css` |
