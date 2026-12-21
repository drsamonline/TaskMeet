
<!-- visual:start -->
<p align="center">
  <img src="assets/readme/card.svg" alt="TaskMeet: Notes in. Decisions out. A private workspace where a meeting note becomes a numbered decision, and every decision keeps the follow-ups that hold it up." width="100%">
</p>
<!-- visual:end -->
<!-- shot:start -->

![TaskMeet — the decision ledger](docs/screenshot.png)

<!-- shot:end -->

<h1 align="center">TaskMeet</h1>

<p align="center"><strong>Notes in. Decisions out.</strong><br>
A private workspace where a meeting note becomes a numbered decision, and every decision keeps the follow-ups that hold it up.</p>

<p align="center">
  <a href="https://drsamonline.github.io/TaskMeet/"><strong>Landing page</strong></a>
  &nbsp;·&nbsp;
  <a href="https://drsamonline.github.io/TaskMeet/play/"><strong>Open the app</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/drsamonline/TaskMeet/releases/latest">Release</a>
  &nbsp;·&nbsp;
  <a href="#run-it-locally">Run it locally</a>
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.30.0-176b55">
  <img alt="no dependencies at runtime" src="https://img.shields.io/badge/runtime%20deps-0-176b55">
  <img alt="accessibility" src="https://img.shields.io/badge/axe-WCAG%20AA%20clean-176b55">
  <img alt="network calls" src="https://img.shields.io/badge/network%20calls-0-176b55">
  <img alt="tests" src="https://img.shields.io/badge/tests-223%20passing-176b55">
  <img alt="licence" src="https://img.shields.io/badge/licence-PolyForm%20Noncommercial%201.0.0-176b55">
</p>

---

## What it does

Most note apps stop at capture. TaskMeet is built around what happens after: the decision that was made, the reason it was made, and the thing somebody promised to do about it.

| | |
|---|---|
| **Capture** | Paste or type a meeting. It reads the sentences that decided something and the sentences that assigned work. |
| **Decide** | Each decision gets an ID, a status (accepted / proposed / superseded), the alternatives you weighed, and a review date. It keeps a link to the note it came from. |
| **Follow through** | Next steps attach to the decision that created them, so "what happened to that?" has an answer six weeks later. |
| **Find it again** | A real inverted index over the vault: quoted phrases, prefixes, `type:task`, `after:`/`before:` dates, `is:open`/`is:done`, ranked results with the match highlighted, and a typo tolerance that says what it corrected. |
| **Undo anything** | Every destructive change is snapshotted. `Ctrl`/`⌘`+`Z` or the toast restores it, including the vault itself after a restore. |
| **Print it** | A print stylesheet: the chrome disappears, an open decision thread prints as the document, with a build stamp on the page. |
| **Take it with you** | Vault backup as JSON, a folder of Markdown with front matter, the ledger as CSV, calendar export as `.ics`. |

## What it looks like

| Today | Ledger |
|---|---|
| ![Today](docs/screens/today.png) | ![Decision ledger](docs/screens/ledger.png) |

| Search | Settings |
|---|---|
| ![Search](docs/screens/search.png) | ![Settings](docs/screens/settings.png) |

| Inbox | Story | Phone |
|---|---|---|
| ![Inbox](docs/screens/inbox.png) | ![Story](docs/screens/story.png) | ![Mobile](docs/screens/mobile.png) |

Captured by `npm run screenshots` from a seeded vault, so the images match the code.

## Where it stands

| Document | What it answers |
|---|---|
| [docs/STATUS.md](docs/STATUS.md) | What is done, what is blocked on a human, what is still mine to do — each row with the command that proves it |
| [docs/ENHANCEMENTS.md](docs/ENHANCEMENTS.md) | The full backlog with effort, risk and priority |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Modules, the state shape, every storage key, and the ten invariants |
| [CONTRIBUTING.md](CONTRIBUTING.md) | The four checks a pull request must pass, and what gets turned down |
| [TERMS.md](TERMS.md) | What the PolyForm non-commercial licence allows, and what you are responsible for |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each release, and why |

## Privacy, precisely

- **No account.** There is nothing to sign in to, because there is no server.
- **No telemetry.** No analytics, no error reporting, no beacons.
- **No third-party requests.** Fonts, the compiled Tailwind stylesheet and JSZip are all in this repository. Open DevTools on the live app and watch the network tab stay empty after load.
- **Your data lives in your browser.** The vault is `localStorage`; attachments are IndexedDB records on this device. Clearing site data deletes them, so export a backup.

See [PRIVACY.md](PRIVACY.md) for the full statement.

## Install it

Open <https://drsamonline.github.io/TaskMeet/play/> and use your browser's *Install* option — or on iOS, Share → *Add to Home Screen*. The service worker caches the shell on the first visit, so every visit after that opens with no connection.

## Publish it

The site is `docs/`, and `.github/workflows/pages.yml` deploys it. Two things to know:

- **Pages is on.** Settings → Pages → *Source: GitHub Actions* was set by hand once; the
  Pages API now reports `status: built` for https://drsamonline.github.io/TaskMeet/
  (checked 2026-12-11). The workflow token still cannot *create* a site — it can only deploy
  to one that exists — so the manual step is a one-time prerequisite, not a recurring one.
- The workflow runs on a `v*` tag or by hand, not on every push — a publish that cannot succeed should not paint every commit red.

The app is at `/play/` and the landing page at the root. Everything is relative, so it also works from any static host or a folder opened directly.

## Run it locally

```bash
git clone https://github.com/drsamonline/TaskMeet.git
cd TaskMeet
npm run serve          # http://127.0.0.1:8080/play/
```

There is no build step to run the app: `docs/play/` is the whole thing. The only build is the stylesheet, and its output is committed:

```bash
npm install
npm run build:css      # regenerate docs/play/css/tailwind.css after changing classes
```

## Get it

| Way | How |
|---|---|
| **In the browser** | https://drsamonline.github.io/TaskMeet/ — nothing to install, works offline after the first visit |
| **Desktop** (Windows `.exe`, macOS `.dmg`, Linux `.AppImage`) | Actions → **desktop** → the latest run → artifacts. Built by CI on every tag |
| **Android** (unsigned `.apk`) | Actions → **mobile** → the latest run → `taskmeet-android-unsigned`. Install with "unknown sources" allowed |

The desktop shell is Electron with Node integration off, context isolation on and the
renderer sandboxed; external links open in the real browser. The APK is a Capacitor
wrapper around the same web build and is **unsigned** — signing needs a keystore, which
is yours to create.

## Test

```bash
npm test                   # 144 checks, no dependencies: assets, search, calendar, markdown, undo, vault, threat model
npm run test:coverage      # the same, with a 90% line / 85% function / 70% branch floor
npm run smoke              # 72 checks in a real browser (needs Chrome + puppeteer-core)
npm run smoke:extra        # 9 slower browser checks: offline, two tabs, the board, the checklist
npm run lighthouse         # accessibility, best practices and SEO against floors
npm run screenshots        # docs/screens/*.png + docs/screens/manifest.json
npm run screenshots:check  # exit 1 if a view's structure changed
```

`node tests/test.mjs` — the suite GATE.json names as the runner — prints the total, which is the number this section states:

```
144 passed, 0 failed
```

`npm test` is dependency-free and covers the two defects this repository shipped with: asset paths that only worked at a domain root, and CDN dependencies that broke the offline promise. `npm run smoke` loads the app at a **project subpath** (`/play/`), which is the condition the old paths failed on, then checks rendering, search ranking, the command palette, the service worker, filled-button contrast at 4.5:1, and mobile layout at 390 px. It dismisses the first-run tour the way a new user does before touching anything behind it.

## Layout

```
docs/
  index.html              landing page (hand-written, recorded in PAGES.json)
  play/
    index.html            the app
    manifest.webmanifest  installable, standalone
    sw.js                 precache + offline shell
    css/                  fonts (self-hosted), tailwind (compiled), print, app skins
    js/                   app, search, markdown, undo, action parser, vault, calendar, pwa
    js/vendor/jszip.min.js
    fonts/                four woff2 files, latin subset
    icons/                svg + 192/512/maskable png
tests/test.mjs            integrity + behaviour, no dependencies
scripts/smoke.mjs         browser smoke test
scripts/serve.mjs         local static server
build/                    tailwind config and input for `npm run build:css`
```

## Licence

PolyForm Noncommercial 1.0.0 — free for personal use, commercial use needs a paid licence. See [LICENSE](LICENSE).

Author: **Dr Sohil Momin** · <https://drsamonline.github.io>

---

## Support

**Sponsor:** [GitHub Sponsors](https://github.com/sponsors/drsamonline) · [Ko-fi](https://ko-fi.com/matneo) · [PayPal](https://paypal.me/drsohilmomin?locale.x=en_GB&country.x=IN) · [books](https://www.amazon.com/stores/author/B08ZT331LY/allbooks) · UPI `drsohilboi@ybl` — free, offline, no account

Nothing is gated behind it: no accounts, no tracking.