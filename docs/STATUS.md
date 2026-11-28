# TaskMeet — status

The pending page. Every row is a claim with the command that proves it. Run the command; do not trust the row.

Repo: <https://github.com/drsamonline/TaskMeet> · App: `docs/play/` · Landing: `docs/index.html` · Release: [v1.0.0](https://github.com/drsamonline/TaskMeet/releases/tag/v1.0.0)

_Updated: 29 November 2026 · HEAD `1f80c49` · 55 tracked files_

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

## 2. Left — blocked on a human or a credential

| # | Item | Why it is not done | Owner | Unblock |
|---|---|---|---|---|
| B1 | **Live URL** `drsamonline.github.io/TaskMeet/play/` | `gh api repos/…/pages` → `404 Not Found`. The GitHub App token cannot create a Pages site, and `GITHUB_TOKEN` inside the workflow cannot either (`Resource not accessible by integration`). | You | Settings → Pages → Source: **GitHub Actions** → re-run `pages` |
| B2 | Repo description, homepage, topics | `gh api -X PATCH repos/…` → `403 Resource not accessible by integration` | You | Settings → edit Description + Website + Topics |
| B3 | Install prompt on real devices | No iOS/Android hardware here; headless Chromium only | You | Open on a phone, Add to Home Screen, report what renders |
| B4 | Real screen-reader pass | No screen reader in this sandbox | You | VoiceOver / NVDA over Today → Ledger → Search |

## 3. Left — mine to do, not yet done

| # | Item | Severity | Evidence it is real |
|---|---|---|---|
| P1 | Markdown export (the footer no longer claims it — reworded to "Exports as text, JSON and calendar") | P1 — feature gap, claim already removed | `grep -n "Exports as text" docs/play/index.html` → match |
| P2 | No print stylesheet; a decision thread cannot be printed cleanly | P1 | `grep -rn "@media print" docs/play/css` → no match |
| P3 | No undo for dismiss-task, delete-attachment, or vault restore | P1 | `grep -c undo docs/play/js/app.js` → `0` |
| P4 | `localStorage` quota failure gives one generic toast, no recovery path | P1 | `save()` catch in `js/app.js` |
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
