# Security

## Reporting a vulnerability

Email **sohilmomin2000@gmail.com** with the details and, if you can, the steps to reproduce. Please do not open a public issue for a security problem. Expect an acknowledgement within a few days.

## What this app's threat model actually is

TaskMeet has no server, no accounts and no network calls, so most of the usual web risks do not apply. What remains:

1. **The device.** Your vault is `localStorage` and IndexedDB in one browser profile. Anyone who can use that profile, or read that disk, can read your notes. Use full-disk encryption and an OS account password. This is the main risk, and no code change can remove it.
2. **Cross-site scripting.** The app renders user text into the DOM. All interpolated text goes through an `escapeHTML` helper; the search snippets are escaped before `<mark>` is added. A missed escape would let a pasted note run script in your own browser — worth reporting.
3. **Importing a file.** Restoring a vault backup replaces what is stored. The importer validates the shape of the file and asks for confirmation first, but a hostile backup is still data you chose to load.
4. **The build.** Dependencies are limited to build-time tools (`tailwindcss`, `puppeteer-core`). The shipped app has no runtime dependencies.

## What is deliberately out of scope

- Attacks that need physical access to an unlocked device.
- Someone reading your notes over your shoulder.
- Data loss from clearing browser storage. That is a documented behaviour: export a backup.

## Supported versions

The latest release on `main`. Fixes ship as a new version; there are no maintenance branches.
