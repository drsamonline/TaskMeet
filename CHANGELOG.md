# Changelog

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
