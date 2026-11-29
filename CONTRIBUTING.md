# Contributing

TaskMeet is a personal, offline app. Changes are welcome; the constraints below are what keep it working with no server, no account and no build step.

## Before you start

| Rule | Why |
|---|---|
| Run `node tests/test.mjs` and `node scripts/smoke.mjs` before you open a pull request | both are green on `main`; a red one is a regression, not noise |
| Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | it lists the invariants: escape everything, `save()` is the only write path, tokens not hex, nothing cross-origin |
| One change per pull request | the changelog entry has to describe it in one line |
| No new runtime dependency | the app loads nothing from another origin, and a test enforces it |

## The four checks that gate a pull request

```bash
node tests/test.mjs        # pure logic + asset integrity + CSP, no dependencies
node scripts/smoke.mjs     # real Chromium: render, search, exports, axe, phone profiles
npm run build:css          # then commit docs/play/css/tailwind.css if it changed
node scripts/changelog.mjs # the release notes come from CHANGELOG.md
```

## Adding a feature

The route is in [docs/ARCHITECTURE.md §6](docs/ARCHITECTURE.md). In short: pure rule in a module under `docs/play/js/`, wired from `app.js`, added to `sw.js` `ASSETS` with the cache version bumped, covered in both suites, and recorded in `CHANGELOG.md`, `docs/STATUS.md` and `docs/ENHANCEMENTS.md`.

## What will be turned down

| Change | Why |
|---|---|
| A framework, bundler or build step for the JavaScript | the app is served as-is; a build step is a new thing to break |
| Telemetry, analytics, error reporting | the privacy statement is a promise, and a test checks for cross-origin requests |
| A cloud sync feature without an explicit design decision | it changes the threat model; see `ENHANCEMENTS.md` P1 |
| Reformatting files you are not otherwise changing | it hides the real diff |

## Reporting a bug

Open an issue with: what you did, what you expected, what happened, the build stamp from the footer (`v1.x.y`), and your browser and OS. For a security problem, use the address in [SECURITY.md](SECURITY.md) instead.

## Licence

By contributing you agree your work is licensed under the same [PolyForm Noncommercial 1.0.0](LICENSE) as the project.
