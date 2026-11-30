# TaskMeet — status

The pending page. Every row is a claim with the command that proves it. Run the command; do not trust the row.

Repo: <https://github.com/drsamonline/TaskMeet> · App: `docs/play/` · Landing: `docs/index.html` · Release: [v1.0.0](https://github.com/drsamonline/TaskMeet/releases/tag/v1.0.0)

_Updated: 29 November 2026 · release 1.30.0 · 117 tracked files_

## 1. Done

| # | Item | Evidence | Status |
|---|---|---|---|
| 1 | Asset paths relative, not absolute | `node tests/test.mjs` → `no absolute asset paths anywhere in the app` | done |
| 2 | App loads at a project subpath (`/play/`) | `node scripts/smoke.mjs` → 31/31, served at `/play/` | done |
| 3 | No cross-origin resource at load | `tests/test.mjs` → `index.html loads nothing from another origin` | done |
| 4 | Tailwind compiled, not CDN | `css/tailwind.css` 27 KB; `ci` job `Stylesheet is not stale` | done |
| 5 | Fonts self-hosted | 4 woff2, 92 KB; `tests/test.mjs` → `fonts are self-hosted and present` | done |
| 6 | JSZip vendored | `js/vendor/jszip.min.js`; smoke → `every request succeeds` | done |
| 7 | Installable PWA | `manifest.webmanifest`; smoke → `service worker registers and activates` | done |
| 8 | Offline shell cached | smoke → `app shell is cached for offline use` | done |
| 9 | Ranked search index | `tests/test.mjs` → 12 search assertions pass | done |
| 10 | Calendar export (.ics) | `tests/test.mjs` → 5 calendar assertions pass | done |
| 11 | Vault search in command palette | smoke → `command palette searches the vault` | done |
| 12 | ⌘1–⌘6 bound | smoke → `Ctrl+2 opens the decision ledger as the sidebar claims` | done |
| 13 | Storage key renamed with migration | `taskmeet-vault-v1`, legacy `daydoc-preview-v2` read + mirrored | done |
| 14 | Filled-control contrast ≥ 4.5:1 | smoke → `filled app controls keep a readable label`, `landing buttons keep a readable label` | done |
| 15 | Skip link, `aria-live` toast, symbol font fallbacks | `index.html` `.skip-link`; `#toast[role=status]`; `css/theme.css` font stack | done |
| 16 | Landing page, hand-written, 3 demo links | smoke → `landing links the live app from three places` | done |
| 17 | 404 page | `docs/404.html` | done |
| 18 | Unit + integrity suite | `node tests/test.mjs` → 25 passed, 0 failed | done |
| 19 | Browser suite | `node scripts/smoke.mjs` → 31 passed, 0 failed | done |
| 20 | CI green on `main` | `gh run list` → `ci push completed success` | done |
| 21 | Pages workflow, skips cleanly when disabled | `gh run list` → `pages push completed success` (notice, no deploy) | done |
| 22 | Release published | `gh release list` → `TaskMeet 1.0.0  Latest  v1.0.0` | done |
| 23 | Repo documents | README, CHANGELOG, PRIVACY, SECURITY, NOTICE, AUTHORS, LICENSE, MANIFEST, PAGES, VERSION | done |
| 24 | Package delivered | `taskmeet-app-package.zip`, 36 files, 250 KB, verified at a subpath | done |
| 25 | Markdown export (vault → .md + front matter, zipped) | `node tests/test.mjs` → 10 markdown assertions | done |
| 26 | Undo for every destructive change, `Ctrl`/`⌘`+`Z` | smoke → `Ctrl+Z restores the removed task` | done |
| 27 | Storage recovery dialog on `QuotaExceededError` | `handleStorageError()` in `js/app.js`; settings shows usage | done |
| 28 | Print stylesheet, thread prints as the document | smoke → `print hides the sidebar, dock and toast` | done |
| 29 | Manifest shortcuts (`?action=`, `?view=`) | smoke → `?view=decisions opens the ledger`, `?action=capture opens the capture sheet` | done |
| 30 | Decision thread exports as Markdown | `exportDecisionThread()` → `.md` | done |
| 31 | Supersede chain both ways | smoke → `a decision can name the one it replaces` | done |
| 32 | Owner + due date parsed from action lines | unit → 5 parsing assertions; smoke → `the action parser reads an owner and a due date` | done |
| 33 | Editable due dates, overdue called out | smoke → `a due date can be set on an existing task` | done |
| 34 | Cross-tab decision IDs and change notice | `nextDecisionId()` reads storage; `storage` listener | done |
| 35 | Vault migration extracted and tested | unit → 6 `vault.read` assertions | done |
| 36 | Focus on view change, `aria-current`, keyboard ledger rows | smoke → `the active view is announced with aria-current`, `a ledger row opens from the keyboard` | done |
| 37 | axe-core WCAG A/AA audit on six views, night theme and landing | smoke → `axe finds no accessibility violations (app)`, `(landing)` | done |
| 38 | 12 accessibility defects fixed, measured not guessed | `node scripts/smoke.mjs` — axe clean on 8 themes | done |
| 39 | Search index persisted in IndexedDB with a vault fingerprint | unit → 4 persistence assertions | done |
| 40 | Search input debounced 150 ms | `js/app.js` `searchTimer` | done |
| 41 | CSP on both pages | unit → `both pages declare a content security policy` | done |
| 42 | Release package attached to the tag | `npm run pack` → `dist/taskmeet-app-1.3.0.zip`, 35 files, 262 KB | done |
| 43 | Stall watchdog in the browser suite | `scripts/smoke.mjs` `watchdog` | done |
| 44 | Today cards computed from the vault (were hard-coded 18/6/2) | smoke → `the Today cards count the vault, not a fixed number` | done |
| 45 | 301 inline hex utilities → theme tokens; bridge deleted | smoke → axe clean on 8 themes | done |
| 46 | CSV export of the ledger | smoke → `the ledger exports as CSV` (real download) | done |
| 47 | Reminder snooze 15 m / 1 h / tomorrow, with undo | smoke → `a reminder can be snoozed` | done |
| 48 | `prefers-reduced-motion`, live search count, 320 px check | smoke → `no horizontal overflow at 320px` | done |
| 49 | Restore shows a diff before replacing the vault | smoke → `restoring a backup shows the diff first`, `cancelling the restore changes nothing` | done |
| 50 | Paste from clipboard on the capture sheet | smoke → `the capture sheet offers paste and a field` | done |
| 51 | Confidence per extracted decision | `meeting-confidence` select; saved into `meta.confidence` | done |
| 52 | An idle tab adopts another tab's write | `lastSavedPayload` comparison in the storage listener | done |
| 53 | Helpers moved to `js/format.js` with tests | unit → 6 format assertions | done |
| 54 | Release notes generated from CHANGELOG | `node scripts/changelog.mjs` → section for VERSION | done |
| 55 | In-app "Download app package" button removed | `grep -c downloadAppPackage docs/play/js/app.js` → 0; settings shows backup, Markdown, CSV, calendar only | done |
| 56 | Repeating follow-ups (weekly / monthly) spawn the next occurrence | smoke → `completing a repeating task creates the next one` | done |
| 57 | Calendar import (.ics → reminders, UID de-duplicated) | smoke → `a calendar file imports as reminders`; unit → 5 parser assertions | done |
| 58 | Typo tolerance (trigram, stated correction) | unit → 4 fuzzy assertions | done |
| 59 | Two phone profiles rendered and audited | smoke → `axe finds no accessibility violations (iPhone 12/13)` and `(Pixel 7)` | done |
| 60 | Architecture note | `docs/ARCHITECTURE.md` | done |
| 61 | Today decision panel renders the vault (was static sample rows) | `renderDecisionList()`; smoke → axe clean on mobile | done |
| 62 | Ledger sort, hide-superseded, bulk accept, paging at 50 | smoke → `the ledger pages at 50 rows`, `the ledger sorts by status`, `accept proposed takes them all at once` | done |
| 63 | Backup can carry attachment files (.zip) and restore them | `downloadVaultBackup()` / `restoreFromZip()`; checkbox in Settings | done |
| 64 | Screenshot set per view | `npm run screenshots` → 7 files in `docs/screens/` | done |
| 65 | CONTRIBUTING, PR template, two issue forms | `.github/` and `CONTRIBUTING.md` | done |
| 66 | Search filters: `after:`, `before:`, `is:open`, `is:done` | unit → 4 filter assertions; smoke → `search filters by date and state` | done |
| 67 | `.ics` names the real time zone | unit → `the calendar names the zone its all-day dates are written in` | done |
| 68 | Notification action buttons through the service worker | `sw.js` `notificationclick`; `?action=reminders` deep link | done |
| 69 | `referrer` meta on both pages | unit → `both pages ask the browser to send no referrer` | done |
| 70 | Vault schema version + migration (v1 → v2), newer vaults untouched | unit → 5 migration assertions | done |
| 71 | Cross-tab merge, add-only, with a preview | unit → 3 merge assertions; `offerMerge()` | done |
| 72 | Done archive grouped by month with completion dates | smoke → `the Done filter groups by month and shows the completion date` | done |
| 73 | Live regions for search and ledger counts | unit → `the ledger count is announced when it changes` | done |
| 74 | `robots.txt`, `sitemap.xml` | unit → `robots.txt and sitemap.xml are valid…` | done |
| 75 | CI gates: version agreement, changelog section, tag matches VERSION | `.github/workflows/ci.yml`, `release.yml` | done |
| 76 | Recent searches under the search box | smoke → `a search is remembered as a recent query` | done |
| 77 | A hit opens at the matched sentence | `markMatch()`, `flashRow()` | done |
| 78 | Duplicate-decision check before logging | unit → 2 similarity assertions; `confirmDuplicate()` | done |
| 79 | Meeting templates in the capture sheet | smoke → `the capture sheet offers meeting templates` | done |
| 80 | Reorder follow-ups by drag or ↑/↓ | smoke → `a follow-up can be moved in the list` | done |
| 81 | Visual baseline: `npm run screenshots:check` | exit 1 on a changed label, 0 after reverting | done |
| 82 | J4 measured and declined | 154 KB raw / 32 KB gzipped in total | declined |
| 83 | Waiting-on board grouped by person | `npm run smoke:extra` → `the waiting-on board groups by person…` |
| 84 | Editable review checklist (owner, due, select all/none) | `npm run smoke:extra` → `the meeting review is an editable checklist` |
| 85 | Lighthouse gate: a11y 95 / BP 90 / SEO 90, performance reported | `npm run lighthouse` → `Every category is at or above its floor` |
| 86 | Coverage floor 90/85/70, measured 94.4% lines | `npm run test:coverage` |
| 87 | Three accessible-name mismatches fixed | axe clean on desktop and iPhone profiles |
| 88 | Suite split: `smoke` + `smoke:extra` under the time ceiling | 75 + 3 checks, both complete |
| 89 | Vault checksum on write, quarantine on damage, older copy used if intact | unit → 3 integrity assertions |
| 90 | Review reminder three days before a decision's review | `#remindReview` in the decision entry |
| 91 | Threat-model claims asserted, not described | unit → no eval / new Function / document.write / cross-origin / inline handlers |
| 92 | Two-tab adoption checked in the browser | `npm run smoke:extra` → `the other tab picks up a write it did not make` |
| 93 | Cross-tab comparison fixed for sealed payloads | `sealedSelf` baseline at boot |
| 94 | Offline page for a first navigation after a deploy | `smoke:extra` → `an uncached navigation offline shows the offline page` |
| 95 | Six iOS launch images at the sizes iOS asks for | unit → `every iOS launch image exists at the size its media query declares` |
| 96 | SVG icon set replaces the Unicode glyphs | `js/icons.js`; screenshots recaptured |
| 97 | Hero illustration no longer renders blank | `content-visibility: auto` removed; art at idle within 250 ms |
| 98 | Optional passphrase encryption with a lock screen | `smoke:extra` → `an encrypted vault is stored as ciphertext, locks on reload and opens with the passphrase`; unit → 5 crypto checks |
| 99 | `TERMS.md` for the PolyForm licence | file in repo, linked from README |
| 100 | Hindi UI cancelled by decision | `docs/ENHANCEMENTS.md` P4 → cancelled |
| 101 | Theme set curated to six, aliases for the retired ids | unit → 3 theme assertions; axe clean on all six |
| 102 | Pages live | `gh api …/pages` → `status: built`, `path: /docs` |
| 103 | Retired theme CSS removed | 26,465 characters across five stylesheets; axe clean on all six themes after |
| 104 | Attachment text indexed (text formats) and openable from a hit | unit → 3 extraction checks; browser → a phrase inside an attached .txt returned one hit owned by DR-0018 |
| 105 | Office documents and simple PDFs read without a new dependency | unit → 5 checks (docx order, xlsx strings, pptx order, PDF stream, broken archive refused); browser → a real .docx answered a phrase from inside it |
| 106 | Voice memos recorded on the device and attached to the note | `smoke:extra` → `a voice memo is recorded on the device and attached to the note` (fake microphone, 7 KB audio/webm stored); unit → 4 recorder checks |
| 107 | Encrypted export/import between devices | unit → 2 checks; browser → a decision created in one profile merged into another ("Merged 1 record(s)") |
| 108 | Optional component downloads (cache, digest, progress, remove) | unit → 3 checks; catalog holds whisper and lens with sizes and purposes |
| 109 | Electron shell with isolation and link handling | unit → shell settings asserted from `desktop/main.js` |
| 110 | Unsigned APK path via Capacitor | unit → config asserted; built by `mobile.yml`, **not verified here** |
| 111 | Team ledger: export, read-only viewer, add-only import | unit → 3 checks (no private data, seal + tamper, summary + filters); browser → exported 1,308 bytes, opened in another profile, filtered to 1 row, added 4 without touching an existing DR-0001 |
| 112 | Desktop installers build on Windows, macOS and Linux | `desktop` run 46361123812 → three jobs success; artifacts 81.9 / 107.9 / 98.5 MB |
| 113 | Unsigned Android APK builds and contains the app | `mobile` run 46361901323 → success; downloaded `app-debug.apk`, 537 entries, 52 app files under `assets/public/`, build stamp `v1.22.0` |
| 114 | Resumable component installs with room check, speed and ETA | `smoke:extra` → 300 KB component installed, resumed from 153,600 bytes, `.part` cleaned, bad digest refused |
| 115 | Worker no longer caches 206 slices or intercepts ranged requests | unit → 2 assertions on `sw.js`; the resume check fails without the fix |
| 116 | Speech model fetched, verified and pinned (30.7 MB, ggml q5_1) | `node scripts/fetch-component.mjs --id whisper-tiny` → digest matches the catalog; installed in the browser in ~21 s |
| 117 | Transcription gate reports exactly which piece is missing | unit → both refusal messages; browser → stub runtime returns text, absent runtime refuses |
| 118 | Partial snapshot no longer quadratic; components bypass the worker cache | install of 30 MB completes; unit asserts the 4 MB threshold and the passthrough |
| 119 | Whisper WASM runtime vendored (1.5 MB, MIT) and registered | bundle loads in the browser; `status()` reports runtime + model ready |
| 120 | Model committed for same-origin serving | `docs/play/components/ggml-tiny-q5_1.bin`, 30.7 MB, digest pinned |
| 121 | Worker no longer deletes the component cache on update | unit → activate handler only clears caches it owns |
| 122 | Audio handoff fixed — a placeholder was slicing the recording to zero bytes | `whisper-runtime.js` no longer contains `slice(0, 0)`; the real call is in place |
| 123 | WebAssembly allowed for the runtime only, in a sandbox document | unit → the app's policy allows `wasm-unsafe-eval` and still forbids `eval`; the sandbox document has its own policy |
| 124 | Handshake fixed and driven end to end in the sandbox | waveform 40,000 samples decoded; inference started |
| 125 | Cause of the abort identified: no cross-origin isolation | with COOP+COEP on a local server the abort disappears — GitHub Pages cannot send those headers |
| 126 | Next blocker identified: `import.meta.url` inside an IIFE bundle | `Failed to construct 'URL': Invalid URL`; needs an ESM rebundle |
| 127 | ESM rebundle + emscripten sibling shipped | `whisper-web.mjs` + `main.js`; `URL` error gone |
| 128 | **Transcription works**: tone → whisper → `[BEEP]` | run through `TaskMeetTranscribe.transcribe()` in Chromium with isolation headers |
| 129 | Desktop serves the app with isolation headers | `taskmeet://` protocol sets COOP+COEP; asserted by test |
| 130 | The interface says when the host cannot run it | `status()` reports the missing shared memory instead of failing late |
| 131 | **A spoken sentence transcribed word for word** | `smoke:extra` → `a spoken sentence is transcribed on this device` ("…ask not what your country can do for you…") |
| 132 | Transcripts no longer dropped by a removed message listener | the sandbox logged success while the parent waited; listener now persists |
| 133 | Pages isolation via the service worker, opt-in with one reload | on a header-less server: `crossOriginIsolated` false → **true** after the worker takes control |
| 134 | Desktop needs none of it | `taskmeet://` sends COOP+COEP directly |

## 2. Left — blocked on a human or a credential

| # | Item | Why it is not done | Owner | Unblock |
|---|---|---|---|---|
| B1 | **Live URL** `drsamonline.github.io/TaskMeet/play/` | `gh api repos/…/pages` → `404 Not Found`. The GitHub App token cannot create a Pages site, and `GITHUB_TOKEN` inside the workflow cannot either (`Resource not accessible by integration`). | You | Settings → Pages → Source: **GitHub Actions** → re-run `pages` |
| B2 | Repo description, homepage, topics | `gh api -X PATCH repos/…` → `403 Resource not accessible by integration` | You | Settings → edit Description + Website + Topics |
| B3 | Install prompt on real devices | No iOS/Android hardware here; headless Chromium only | You | Open on a phone, Add to Home Screen, report what renders |
| B4 | Real screen-reader pass | No screen reader in this sandbox | You | VoiceOver / NVDA over Today → Ledger → Search |
| B5 | ~~Second host (Netlify mirror)~~ | Cancelled: GitHub Pages only, by your decision on 29 Nov 2026 | — | Nothing to do |
| B6 | Release asset (`taskmeet-app-*.zip`) | Kept: CI attaches it to each tag. It is the only runnable download left now that the in-app button is gone | You | Say the word and I stop attaching it |

## 3. Left — mine to do, not yet done

| # | Item | Severity | Evidence it is real |
|---|---|---|---|
| P4 | `localStorage` quota failure: handled for the save path, but a failed *restore* is not | P2 | `handleStorageError()` covers `save()` only |
| P5 | IndexedDB still named `daydoc-visual-story` | P2 — naming, migration risk on rename | `js/app.js` `indexedDB.open('daydoc-visual-story', 1)` |
| P6 | Service-worker cache version `taskmeet-v1` is manual; nothing fails when it should be bumped | P2 | `sw.js` `const CACHE = 'taskmeet-v1'` |
| P7 | No automated a11y audit (axe) in CI | P2 | `scripts/smoke.mjs` has contrast only |
| P8 | No unit tests for `app.js` itself — only for the two new modules | P2 | `tests/test.mjs` loads `search-index.js`, `ics.js` only |
| P9 | No `robots.txt` / `sitemap.xml` | P3 | `ls docs` |
| P10 | No visual-regression baseline (screenshots are one-shot) | P3 | `docs/screenshot*.png` are static |

## 4. Commands

| Purpose | Command | Expected |
|---|---|---|
| Unit + integrity | `node tests/test.mjs` | `25 passed, 0 failed` |
| Browser | `PUPPETEER_EXECUTABLE_PATH=… node scripts/smoke.mjs` | `31 passed, 0 failed` |
| Local server | `npm run serve` | app at `http://127.0.0.1:8080/play/` |
| Stylesheet rebuild | `npm run build:css` | no diff in `docs/play/css/tailwind.css` |
| CI state | `gh run list --limit 4` | `ci … success` |
| Release | `gh release list` | `TaskMeet 1.0.0  Latest` |

See [ENHANCEMENTS.md](ENHANCEMENTS.md) for the full backlog with effort and risk.
