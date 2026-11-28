# Privacy

**TaskMeet collects nothing. There is no server to collect it.**

TaskMeet is a folder of static files. When you open it, your browser downloads those files and runs them. Nothing you type is sent anywhere, and the developer has no way to see it.

## What is stored, and where

| What | Where | Who can read it |
|---|---|---|
| Notes, decisions, tasks, reminders, preferences, theme | `localStorage`, key `taskmeet-vault-v1` (mirrored to `daydoc-preview-v2` so an older copy of the app still opens) | Anyone with access to this browser profile on this device |
| Attached photos and documents | IndexedDB, this browser, this device | Same |
| Nothing else | — | — |

If you used an earlier build of this app, its data under `daydoc-preview-v2` is read once on first load and kept in sync. Deleting that key from your browser's storage settings is safe; the vault is still under `taskmeet-vault-v1`.

## What leaves your device

Nothing, unless you explicitly export it:

- **Vault backup** writes a JSON file through your browser's own download mechanism.
- **Calendar export** writes an `.ics` file the same way.
- **App package** writes a ZIP of the app's own source files — your data is not in it.

Each of those lands in your downloads folder and goes no further until you move it.

## Third parties

There are none at runtime:

- Fonts are in `docs/play/fonts/` (four woff2 files, latin subset). No Google Fonts request.
- Tailwind CSS is compiled into `docs/play/css/tailwind.css`. No `cdn.tailwindcss.com`.
- JSZip is in `docs/play/js/vendor/jszip.min.js`. No CDN.
- No analytics, no error reporting, no pixels, no beacons.

`npm test` asserts this: it fails if `docs/play/index.html` references any resource on another origin.

## Hosting

The published copy is served by GitHub Pages. GitHub sees the requests for the static files, as any web server does — IP address, user agent, the page you asked for. That is the hosting provider's log, not the app's, and no vault content is ever part of it because the vault never leaves your browser.

## Notifications

Browser notifications are off by default and only enabled if you press the button. They are generated locally from your own reminders.

## Children

TaskMeet is a general productivity tool with no accounts, no messaging and no user-generated content sharing. It collects no personal data from anyone, of any age.

## Your control

- **Export**: Settings → Vault backup → *Download backup*.
- **Delete**: clear site data for this origin in your browser settings, or use a private window.

## Changes

If this ever changes — if a version starts calling a network service — that version will say so on its landing page and in [CHANGELOG.md](CHANGELOG.md) before it ships, and the zero-network test in `tests/test.mjs` will have to be changed deliberately to allow it.

_Last updated: 29 November 2026._
