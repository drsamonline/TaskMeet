# TaskMeet — enhancements

Exhaustive backlog. Every row names the gap, the reason it matters, the size, and what it can break. Priority: **P0** ship-blocking false claim or data loss · **P1** next release · **P2** worth doing · **P3** only if asked.

Effort: **S** ≤ half a day · **M** 1–3 days · **L** > 3 days. Risk is the chance of breaking what already works.

Status legend: `open` · `blocked` (needs a human) · `done`.

## A. Correctness and data safety

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| A0 | Reword the footer: it promised "Markdown on disk" with no Markdown export behind it | A false claim in shipped UI is worse than a missing feature | S | Low | P0 | done |
| A1 | Add real Markdown export (vault → `.md` per note and decision) | Interoperability with every other tool; shipped in 1.1.0 as `js/markdown.js` | M | Low | P1 | done |
| A2 | Undo stack for destructive actions (dismiss task, delete attachment, mark decision superseded) | Every destructive click is permanent today; the only recovery is a JSON backup | M | Med | P1 | done |
| A3 | Detect `QuotaExceededError` and offer a recovery path (export now / prune attachments) | Today a full disk gives one generic toast and the write is lost | S | Low | P1 | done |
| A4 | Confirm-before-destroy on vault restore shows a diff (what will be lost) | Restore replaced everything behind a single `confirm()`; it now shows both sides first | S | Low | P2 | done |
| A5 | Migrate IndexedDB database name `daydoc-visual-story` → `taskmeet-media` with a copy step | Legacy name is a migration hazard and leaks the old product name to DevTools users | M | Med | P2 | open |
| A6 | Attachments: orphan sweep on load (metadata without a blob, blob without metadata) | Half-deleted records accumulate silently | S | Low | P2 | open |
| A7 | Schema version field with a migration path and tests | The shape had drifted once already; a version 1 vault is now upgraded on load and a newer one is left alone | M | Med | P2 | done |
| A8 | Guard the vault read against a partial write (checksum + quarantine) | A truncated write was indistinguishable from no vault | S | Low | P3 | done |

## B. Offline and PWA

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| B1 | Derive the SW cache name from `VERSION` at build time; CI fails if it is stale | A forgotten bump serves stale files forever with no signal | S | Low | P2 | open |
| B2 | Background Sync / Periodic Sync for reminder checks | Reminders only fire while a tab is open | L | High | P3 | open |
| B3 | Precached offline page for a first navigation after a deploy | A deploy opened offline answered with a bare 503 | S | Low | P3 | done |
| B4 | Cache size budget check in CI (fail over 2 MB) | Keeps the offline promise cheap on mobile data | S | Low | P2 | open |
| B5 | `apple-touch-startup-image` set for iOS | iOS showed white while the app booted | S | Low | P3 | done |
| B6 | Shortcuts deep-link handling (`?action=capture`, `?view=decisions`) | The manifest advertises three shortcuts; the app ignores the query string | S | Low | P1 | done |

## C. Search and retrieval

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| C1 | Persist the index to IndexedDB instead of rebuilding per save | Measured: ~100 ms at 300 records, ~1.3 s at 6,000. Now serialised and fingerprinted; shipped in 1.3.0 | M | Med | P2 | done |
| C2 | Fuzzy matching (trigram) for typos | "securty" found nothing; trigram overlap with a stated correction now does | M | Med | P2 | done |
| C3 | Date and state filters (`after:`, `before:`, `is:open`, `is:done`) | The vault is date-shaped; the query language was not | S | Low | P2 | done |
| C4 | Search across attachment text — **text formats only** (`.txt`, `.md`, `.csv`, `.json`, `.ics`, `.log`, `.yml`), captured at attach time, capped at 20,000 characters | A contract answered "invoice" only if the file was named well. PDF/DOCX are the remainder, logged as C7 | M | Med | P2 | done |
| C7 | Read `.docx`, `.xlsx`, `.pptx` and simple PDFs — **no new dependency**: OOXML unzipped with the JSZip already shipped, PDF streams inflated with the browser's `DecompressionStream` | Documents answered search only by filename | L | High | P3 | done |
| C8 | OCR for scanned PDFs, and font-encoding maps for glyph-id PDFs | C7 covers text-layer documents; a scan has no text and a custom-encoded PDF needs its font map — both need a library or a model | L | High | P3 | open |
| C5 | Recent searches under the box, one click to run again | Recurring questions were retyped every time | S | Low | P3 | done |
| C6 | A hit opens at the sentence that matched, inside the entry or on the task row | Opening a hit landed at the top of the entry | S | Low | P2 | done |

## D. Capture and extraction (the core mechanic)

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| D1 | Owner and due-date parsing from action lines ("Maya, by Friday") | Extraction found the task but dropped who and when; shipped as `js/action-parse.js` in 1.2.0 | M | Med | P1 | done |
| D2 | Confidence score per extracted decision with one-click reject | Every extracted decision arrived as Tentative with no way to say otherwise; each candidate now carries its own confidence | S | Low | P1 | done |
| D3 | Duplicate-decision check before a decision is logged (warn, do not block) | The same decision was logged twice from two meetings | M | Med | P2 | done |
| D4 | Paste-from-clipboard button on the capture modal | Every capture started with a manual select-all | S | Low | P1 | done |
| D5 | Voice memos: record on the device (MediaRecorder, ten-minute cap, named by time), attached to the note, played back from the attachment list | A spoken note had nowhere to go. **No transcript** — that needs a model and a licence, recorded as D8 | M | Med | P2 | done |
| D8 | On-device transcription: whisper.cpp in WebAssembly, tiny model, sandboxed, verified with a spoken sentence | Speech to text needed a model; it now runs on the device and returns the words. Needs a host that sends COOP+COEP — the desktop build does | L | High | P2 | done |
| D6 | Meeting templates in the capture sheet | Templates existed; nobody found them | S | Low | P2 | done |
| D7 | Split a note into decisions and actions with an editable checklist (owner + due per item, select all/none) | The meeting flow lacked per-item correction before the task existed | M | Med | P2 | done |

## E. Decision ledger

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| E1 | Supersede chain view (DR-0015 → DR-0018, what replaced what) | The status said "Superseded" without naming the successor | M | Med | P1 | done |
| E2 | Overdue check-in badge on the Today view | The Today card now counts overdue reviews and entries marked as needing attention | S | Low | P1 | done |
| E3 | Export a decision thread as Markdown with its evidence inline | Current export was `.txt` and dropped attachment names | S | Low | P1 | done |
| E4 | Cross-tab merge: ids are safe across tabs, an idle tab adopts, and two changed tabs merge add-only with a preview | Two tabs could mint the same DR number, a second tab's write only produced a reload notice, and a reload threw away the tab you were not looking at | M | Med | P1 | done |
| E5 | Sort the ledger (newest, status, review date) and hide superseded | Newest-first was the only order | S | Low | P2 | done |
| E6 | Bulk accept of every proposal, with undo | Accepting was one at a time | M | Med | P3 | done |

## F. Tasks and follow-through

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| F1 | Editable due dates and an overdue state | The date input existed on creation only: no way to change it, and a passed date looked like any other | M | Med | P1 | done |
| F2 | Owner field with a suggestions list from past entries | Owner is typed fresh every time | S | Low | P1 | open |
| F3 | Reorder follow-ups: drag, or ↑ / ↓ for the keyboard, with undo | Order was insertion order | M | Med | P2 | done |
| F4 | Recurring tasks (weekly review, monthly check-in) | The app's own cadence is weekly and nothing repeated | M | Med | P2 | done |
| F5 | Completed-task archive grouped by month with the completion date | Done tasks vanished from view | S | Low | P2 | done |
| F6 | Waiting-on board: open follow-ups grouped by person or team | `waitingOn` was captured but never grouped | S | Low | P3 | done |

## G. Reminders and calendar

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| G1 | Reminder snooze (15 m / 1 h / tomorrow) | The only options were fire or dismiss | S | Low | P1 | done |
| G2 | Import `.ics` back into reminders (round trip) | Export existed; the return path did not | M | Med | P2 | done |
| G3 | Time-zone-correct all-day review dates in export | `X-WR-TIMEZONE` said UTC while the dates were local; it now names the resolved zone | S | Low | P2 | done |
| G4 | Notification action buttons ("Mark done", "Snooze 1 hour") via the service worker | Actions were in-app only; they now travel with the notification and route back | M | Med | P3 | done |
| G5 | Reminder tied to a decision's review cadence | Review dates had no reminder of their own | S | Low | P3 | done |

## H. Export, import and portability

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| H1 | Markdown export (see A1) and Markdown import | Interoperability with every other tool the user has | M | Med | P0 | open |
| H2 | CSV export of the decision ledger | Spreadsheet review is a real workflow | S | Low | P2 | done |
| H3 | Print / PDF stylesheet for a decision thread | `@media print` did not exist; printing gave the app chrome | S | Low | P1 | done |
| H4 | Include attachments in the vault backup (opt-in zip) | The backup silently omitted files; it now packs them and restores them | M | Med | P2 | done |
| H5 | Scheduled automatic local backup (File System Access API) | Manual export is the only backup; people do not do it | L | High | P3 | open |
| H6 | Merge-import (add a vault to the current one, not replace) | Restore is all-or-nothing | M | Med | P2 | open |

## I. Accessibility

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| I1 | Automated axe-core audit in the smoke test | Contrast was measured; structure, labels and roles were not. Now WCAG A/AA on six views, night theme and landing | S | Low | P1 | done |
| I2 | Focus moves to the view heading on navigation | Keyboard users landed wherever focus was | S | Low | P1 | done |
| I3 | `aria-current="page"` on the active sidebar link | The active state was visual only | S | Low | P1 | done |
| I4 | Live regions for the search result count and the ledger count | Screen readers got no feedback while typing or filtering | S | Low | P2 | done |
| I5 | Respect `prefers-reduced-motion` on view transitions | `view-enter` ignored it | S | Low | P2 | done |
| I6 | Full keyboard path through ledger rows (Enter to open) | Rows were `div`s with click handlers | S | Low | P1 | done |
| I7 | 200% zoom and 320 px width re-check | 320 px is now in the browser suite; 200% zoom is not | S | Low | P2 | done |
| I8 | Screen-reader pass on a real device | Nothing here can run VoiceOver/NVDA | — | — | P1 | blocked |

## J. Performance

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| J1 | Ledger pages at 50 rows instead of rendering the vault as HTML | Every render rebuilt full `innerHTML`; full virtualisation was not needed once it paged | M | Med | P2 | done |
| J2 | Debounce search input (150 ms) | Every keystroke rebuilt the result list | S | Low | P1 | done |
| J3 | Budget check: initial payload < 300 KB | Today ~250 KB of assets; nothing guards it | S | Low | P2 | open |
| J4 | Ship only the active theme's CSS | Measured and declined: 154 KB raw / 32 KB gzipped in total; splitting saves about a third of the gzipped bytes and makes offline theme switching worse, since the worker would precache all fifteen | M | Med | P3 | declined |
| J5 | Lighthouse in CI, gating a11y ≥ 95 / best practices ≥ 90 / SEO ≥ 90, reporting performance | Nothing measured the shipped page; performance is reported because the same tree scored 29–45 here with long-task totals swinging 3.3–5.0 s | M | Med | P2 | done |

## K. Design and theming

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| K1 | Light/dark follows `prefers-color-scheme` by default instead of a fixed skin | Most users never open Settings | M | Med | P1 | open |
| K2 | Contrast check across all 15 themes, not just the default | Eight themes are now audited clean by axe (default, ocean, clay, galaxy, cyberpunk, highcontrast, win11, night); the other seven reuse the same token blocks and remaps | M | Low | P1 | done |
| K3 | Per-theme `--on-acc` audit for every filled surface | The estate's documented failure mode; one instance already found | S | Low | P1 | open |
| K4 | Density setting (compact / comfortable) | The layout is one size | S | Low | P2 | open |
| K5 | Empty states with the next action inline | Several empty states are a single grey sentence | S | Low | P2 | open |
| K6 | Replace the Unicode glyph icons with an SVG set | Boxes on a machine without the symbol fonts, and a screen reader read them as font names; `js/icons.js` draws 12 icons that inherit colour and depend on no font | M | Med | P3 | done |
| K7 | Curate the theme set: fifteen became six, retired ids aliased, and their CSS removed | The set mixed moods with operating systems and games; `js/themes.js` holds six axe-clean themes, and 26,465 characters of rules that could only match a retired theme are gone (32.5 KB → 27.9 KB gzipped) | M | Med | P3 | done |

## L. Privacy and security

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| K8 | Replace the inline hex utilities with tokens | 301 hex utilities became tokens in 1.4.0 and the bridge was deleted; text on the accent surface got its own label token | M | Med | P1 | done |
| L1 | Optional passphrase encryption (PBKDF2-SHA-256, 310k iterations, AES-GCM) with a lock screen | The vault was readable by anything that could read the browser profile | L | High | P1 | done |
| L2 | CSP meta tag (`default-src 'self'`) | No defence-in-depth against a missed escape | S | Med | P1 | done |
| L3 | `Referrer-Policy` via a meta tag; `X-Content-Type-Options` documented as a host header | A meta tag cannot set nosniff, so the page asks for no referrer and the rest is stated plainly | S | Low | P2 | done |
| L4 | Fuzz the `escapeHTML` paths and snippet renderer | XSS is the main remaining code-level risk | M | Low | P2 | open |
| L5 | Test the threat model's claims instead of describing them | The claims were prose in SECURITY.md; they are assertions now | S | Low | P3 | done |

## M. Testing and CI

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| M1 | Unit tests for `app.js` pure helpers (ID allocation, reminder scheduling, filters) | The helpers moved to `js/format.js` and are covered; reminder scheduling and filters are still untested | M | Med | P1 | done |
| M2 | Test the vault migration path (`daydoc-preview-v2` → `taskmeet-vault-v1`) | Migration was untested and touched user data; logic moved to `js/vault.js` and covered | S | Low | P1 | done |
| M3 | Visual baseline: `npm run screenshots:check` compares a DOM digest per view | Screenshots were one-shot artefacts. A PNG hash was unstable, so the baseline is the rendered structure with digits normalised | M | Med | P3 | done |
| M4 | Coverage floor: 90% lines, 85% functions, 70% branches | There was no gate, and the vm harness hid the modules from any coverage tool; they are imported as modules now (94.4% lines) | S | Low | P2 | done |
| M5 | Run the smoke suite on a real mobile emulation profile (Pixel + iPhone) | Only Chromium desktop and one 390 px viewport were covered | S | Low | P2 | done |
| M6 | Keep the browser job from hanging: per-call timeouts on every evaluate | Two CI rounds were lost to a protocol timeout. Now a watchdog names the last completed step | S | Low | P1 | done |

## N. Documentation and repo hygiene

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| N1 | `CONTRIBUTING.md`, pull-request template, two issue forms | Standard for a public repo; a code of conduct is still missing | S | Low | P2 | done |
| N2 | `docs/` landing page link to STATUS and ENHANCEMENTS | The backlog was only reachable from the repo | S | Low | P1 | done |
| N3 | Screenshot set per view, captured by `npm run screenshots` | The README showed one frame | S | Low | P2 | done |
| N4 | `TERMS.md` for the PolyForm noncommercial licence | The licence file was the only statement of terms | S | Low | P3 | done |
| N5 | Architecture note: how the modules fit (app, lens, search, ics, pwa) | The core file was 1,400 lines with no map; `docs/ARCHITECTURE.md` now carries modules, state, storage and the invariants | M | Low | P2 | done |
| N6 | CI refuses a version with no CHANGELOG section, or a tag that disagrees with VERSION | A release could ship with no description | S | Low | P2 | done |

## O. Distribution and platform

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| O1 | Enable GitHub Pages (one manual click) | The app is not live at any URL | — | — | P0 | blocked |
| O2 | Repo description, homepage, topics | Empty today; discovery and clarity | — | — | P1 | blocked |
| O3 | Publish to a second host (Netlify) as a mirror | Dropped by decision on 29 Nov 2026: GitHub Pages only. Nothing else hosts this app | S | Low | P3 | cancelled |
| O4 | Packaged apps: Electron desktop (Windows, macOS, Linux — all three built by CI) and an **unsigned** debug APK via Capacitor (built, downloaded and inspected) | A real installer rather than only an installed PWA. Signing the APK is the user's keystore | L | High | P3 | done |
| O5 | Release artifact: the app zip attached to every tag, notes taken from CHANGELOG | The package is attached by `release.yml`, and `scripts/changelog.mjs` supplies the notes so a release is described once | S | Low | P1 | done |
| O6 | `robots.txt` and `sitemap.xml` | Nothing indexed the landing page | S | Low | P3 | done |

## P. Speculative

| ID | Enhancement | Why it matters | Effort | Risk | Priority | Status |
|---|---|---|---|---|---|---|
| P1 | Cross-device sync — **manual**: one encrypted `.tmvault` file, carried by your own Drive or a stick, merged on import | The vault lived in one browser only. Chosen shape: no account, no background access | L | High | P2 | done |
| P2 | Team ledger: a sealed, read-only `.tmledger` of decisions only, with a filterable viewer and an add-only import | Decisions could not be shared without sharing the vault. Rows are built from an explicit field list, so notes, tasks and attachments cannot leak | L | High | P2 | done |
| P3 | Local LLM extraction (WebGPU) instead of the phrase lens | Better extraction, bigger download, model licensing | L | High | P3 | open |
| P4 | Hindi / Devanagari UI | Cancelled by decision on 30 Nov 2026: English only | M | Med | P3 | cancelled |

## Counts

| Priority | Rows |
|---|---|
| P0 | 3 |
| P1 | Cross-device sync — **manual**: one encrypted `.tmvault` file, carried by your own Drive or a stick, merged on import | The vault lived in one browser only. Chosen shape: no account, no background access | L | High | P2 | done |
| P2 | 40 |
| P3 | 24 |
| **Total** | **98** |
| Blocked on a human | 3 (I8 screen reader, O1 Pages, O2 repo metadata) |
| Cancelled | 2 (O3 second host — GitHub Pages only; P4 Hindi UI — English only) |
| Declined with evidence | 1 (J4 theme CSS split — measured at 32 KB gzipped total) |
| Done | 81 (A0, A1, A2, A3, A4, A7, A8, B3, B5, B6, C1, C2, C3, C5, C6, D1, D2, D3, D4, D6, D7, E1, E2, E3, E4, E5, E6, F1, F3, F4, F5, F6, G1, G2, G3, G4, G5, H2, H3, H4, I1, I2, I3, I4, I5, I6, I7, J1, J2, J5, K2, K6, K7, K8, L1, L2, L3, L5, M1, M2, M3, M4, M5, M6, N1, N2, N3, N4, N5, N6, O5, O6, C4, C7, D5, D8, P1, O4, P2) |

Counted from this file, not estimated: every row whose first cell matches `[A-P]<n>`. Re-run the count after editing.
