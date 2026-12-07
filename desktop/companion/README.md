# Study Hub — desktop app (Windows)

A small always-on-top window around Study Hub's own code, built with [Tauri 2](https://tauri.app).
It replaces the Seelen UI widget and needs nothing besides Windows 10/11.

- **Notch** — the idle state: a thin bar at the screen edge (top centre by default). Shows the
  progress of a running round.
- **Pill** — appears while the pointer rests on the notch: one line about now (the running round
  with a ring and pause, a session now or in the next 15 minutes, the lesson now, or the next action).
- **Expanded** — a click on the pill: *Jetzt* with its reasons, Tagesablauf, what is due in three
  days, one-line capture.
- **Panel** — the large view (button in the expanded header): timer with task picker and
  checklist, the day and the days ahead, all open homework, settings.

Notch, pill and expanded are one shape in one fixed, transparent window ("stage"), so switching
is a CSS animation and never resizes the window. Outside the shape the window lets the mouse
through: the shell checks the cursor about 30 times a second and tells the page when it enters
(`companion://hover`), which also works while another app has the focus. A click beside the
expanded view, a click in another app or Esc goes back to the pill; three seconds without the
pointer (and nothing being typed, no dialog open) fold it into the notch. The shell places the
window in physical pixels on the primary monitor's work area, and again when the scale, the
taskbar or the monitors change. While a fullscreen app (no title bar, covering the whole
monitor) is in front, the stage fades out and lets every click through.

It is **one more device of your Study Hub account**, not a separate app with its own data: it
signs in once, keeps a local copy as files, and syncs with the same merge rules as the website.

## How it is built

| Part | Where | What |
| --- | --- | --- |
| Page | `src/` | Svelte. Imports `../../../src/lib/**` (stores, planning, timer engine, Heute rules, components). |
| Storage | `src/fileStorage.js` | Study Hub's storage adapter on JSON files via the shell; read once at start, written shortly after each change. |
| Shell bridge | `src/native.js` | `invoke` / `listen`; a stand-in in a normal browser for development and tests. |
| Rules | `src/logic.js` | States, shapes and mouse areas, window placement, pill content, reminders, version compare. Tested in `tests/companion.test.js`. |
| Shell | `src-tauri/src/lib.rs` | Files (atomic write + `.bak`), placement per monitor and scale, click-through outside the shape and hover events, window layer, tray, autostart, notifications, opening links, updates. |

The page is built with the root project's Vite (`npm run companion:build` in the repo root,
output in `dist/`); `tauri.conf.json` runs that before bundling.

## Develop

```bash
# repo root: the page in a browser, with a stand-in shell (port 5174)
npm run companion:dev

# the real app (needs Rust stable and the MSVC build tools)
cd desktop/companion
npm install
npx tauri dev
```

In the browser stand-in, data lives in `localStorage` under `companion-preview:` (never the
website's keys), and window geometry, notifications and opened links are recorded on
`window.__companionPreview` for tests (`e2e/v2-4-features.test.ts`).

## Release

1. Raise the version in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`.
2. Tag `companion-vX.Y.Z` and push the tag. The workflow `.github/workflows/companion.yml` builds
   the NSIS installer and publishes a GitHub release; the website's `#/desktop` page offers it.

In-app updates (Einstellungen → Updates, also the tray), no keys or secrets: the app reads the
GitHub release list, takes the newest `companion-v…` release and its `…_x64-setup.exe` with the
size and SHA-256 GitHub lists for it. `update_install` (`src-tauri/src/lib.rs`) accepts only
installers from this repository's releases, downloads to `%TEMP%StudyHubUpdate` with progress
(size, download speed, written to disk, time left), compares size and checksum, then runs the
installer in update mode (`/P /UPDATE /R`: no wizard, settings kept, app restarts). Versions
before 1.3.0 need one manual install. The app checks 15 s after start and every six hours; the
browser preview with `?update` simulates a 24 MB update.

## One server setting

Neon Auth accepts sign-ins only from known origins. The app's page runs on
`https://tauri.localhost`; add it to the allowed domains of the Neon Auth project. Until then the
app shows that sign-in from the desktop app is not enabled.

## Data and recovery

- Files: `%APPDATA%\app.studyhub.companion\data\*.json` (*Einstellungen → Daten → Ordner öffnen*).
- Each write goes to a temporary file first, the previous version is kept as `.bak`; an unreadable
  file is replaced by its backup at start (the app says so).
- Before a sync changes local content, a restore point is saved (as in the browser).
- Uninstalling keeps the data folder.
