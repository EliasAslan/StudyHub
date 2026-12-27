# Study Hub — Entwicklung und Technik

> Technische Dokumentation (Englisch): Aufbau, Daten, Sync, Tests und Versionsgeschichte. Die Vorstellung der App steht in der [README](../README.md).

A calm, offline-first personal school hub for one EMVs apprentice doing the BM at BFO.
German UI (`de-CH`), English code and docs. Svelte 5 + Vite, no backend required for daily use.

This is the deliberately reduced v2 rebuild: new storage keys, new data model, new Neon
schema, and a smaller, calmer feature set. The previous vanilla app is preserved on the
`archive/vanilla-app` tag and in Git history. There is no data migration from the old app:
the rebuild starts clean.

Current release: **v2.5** — phone mode fixes, a calendar day view with one look per kind of
entry, calmer homework rows with bulk actions, and **desktop app 1.1** with a notch (see
[What is new in v2.5](#what-is-new-in-v25)). v2.4 brought a **Heute** that says what to do next and why, a **phone mode**
with its own navigation, and a **desktop app for Windows** that replaces the Seelen widget (see
[What is new in v2.4](#what-is-new-in-v24)). v2.3 brought planning: a week planner with study
sessions, a configurable focus timer, calendar export and connections, and backups that
include files (see [What is new in v2.3](#what-is-new-in-v23)). v2.2 brought a
macOS / Zen-inspired interface with a switchable
**Zen / Klassisch** layout, a redesigned **Heute** page, a custom date picker and menus, and a
safer cloud sync (see [What is new in v2.2](#what-is-new-in-v22)). v2.1 added the optional
local AI assistant, module overview notes and recurring homework. Existing data keeps working;
see [Upgrading](#upgrading-from-v20).

## What is new in v2.5

- **Phone mode:** settings as a list of pages with a way back; a *Suchen* button on every page,
  the search at the top above the keyboard; the system back button closes dialogs, sheets and
  the search (`src/lib/actions/backLayer.js`).
- **Calendar:** a day view (phones open on it, with the week as a strip and swipe); one look per
  kind (`--ev-*` tokens in `src/app.css`): lessons flat in their module colour, exams red,
  homework due amber, study time in the accent; a legend; titles in month cells.
- **Homework:** one visible action per row (*Fokus*), the rest in a ⋯ menu; groups Überfällig /
  Heute / Morgen / Diese Woche / Später with time sums; selection mode with undo.
- **Desktop app 1.1:** notch → pill on hover → expanded on click → panel. One fixed transparent
  window, so the states are CSS transitions; the shell lets clicks through outside the shape,
  reports hover without focus, places the window per monitor and scale, and fades it out while
  a fullscreen app is in front. Details in [desktop/companion/README.md](../desktop/companion/README.md).

## What is new in v2.4

- **Heute, rebuilt around three questions.**
  - *Jetzt* — one suggested next action with the reasons it was picked ("Seit gestern
    überfällig · Passt in die 40 Min bis Englisch"), and **Fokus starten**, **Erledigt**,
    **Andere wählen** and **Nicht jetzt**. While a round runs, Jetzt shows the round.
  - *Tagesablauf* — lessons, timed exams, planned sessions, busy times from other calendars
    and the free gaps between them, with a line for now. Past items fold away; a free gap
    plans a session at that time.
  - *Demnächst* — the next seven days with free time per day, then only what needs a
    decision: exams without study time, larger homework without a session, sessions that
    clash, days that are too full.
  - The header says what kind of day it is (Schultag, Unterricht vorbei, Wochenende, Ferien,
    Feierabend, Voller Tag). The repeated homework list, the next-lesson row and recent notes
    left Heute; they live in Hausaufgaben, the calendar and Notizen.
  - The rules are deterministic and tested (`src/lib/data/today.js`): fixed tiers (session
    now → overdue/due today/exam ≤ 2 days → due tomorrow or not enough free time before the
    due date → …), then importance, fit into the current gap, due date. No AI.
- **Phone mode** (*Einstellungen → Darstellung → Handy-Modus*, per device: Automatisch /
  Immer / Aus). *Automatisch* means a narrow screen **and** a touch pointer, so narrow desktop
  windows keep the desktop layout.
  - A floating dock: Heute, Plan, Aufgaben (Hausaufgaben and Prüfungen with a switch), Mehr.
  - The middle button opens a quick-action centre: search, the next action (or the running
    round) and Hausaufgabe, Notiz, Lernzeit, Prüfung, Foto, Fokus.
  - Gestures, each with a visible alternative: swipe a homework row right to tick it off and
    left to move it to tomorrow (the ⋯ menu has both), drag a sheet down to close it. Touches
    near the screen edges are left to the system's back gesture; the back button closes an
    open sheet.
- **Desktop app for Windows** (`desktop/companion`, Tauri 2): an island at the screen edge
  that opens into an overview and a full panel. It is a device of your Study Hub account —
  same data, same timer, offline on its own files — not a second Study Hub. Download page:
  `#/desktop`. See [Desktop app](#desktop-app-windows).
- The Seelen widget keeps working but is no longer developed; the settings entry is now
  *Desktop-App*.

## What is new in v2.3

- **Study sessions** — planned work time, separate from due dates (`sessions` in the state,
  `study_sessions` in Neon). Plan one from any homework row (clock icon), the calendar, Heute
  or the palette (`L`). Focus rounds started for a session add their minutes to it.
- **Kalender** — a **week planner** is the default view: the timetable as background, timed
  exams, due homework on top of each day, sessions as blocks you drag (15-minute snap) or move
  with `Alt` + arrow keys, planned and free time per day, and warnings for overlaps or work
  planned after the due date. Month and a 14-day **agenda** remain; narrow screens get the week
  as a list. Links: `#/calendar?view=week|month|agenda`, `?date=YYYY-MM-DD`, `?session=<id>`,
  `?plan=today`.
- **Hausaufgaben** — «Wichtig» (star), an estimated time, subtasks inside the homework, and
  **Verschieben** with quick targets (heute, morgen, next lesson of the module, next school day,
  +1 week). Pure helpers in `src/lib/data/planning.js`.
- **Ferien und freie Tage** and the planning window (*Lernzeit ab / bis*) in
  *Einstellungen → Stundenplan & Kalender*; lessons disappear on free days everywhere.
  Timetable periods (quarters) live in `settings.timetables`; `lessonsOnDate()` picks the period of the day.
- **Fokus** — lengths for focus, short and long break, the long-break rhythm, optional
  auto-continue (5 s, cancellable), three looks (Ring, Grosse Ziffern, Ruhige Fläche). The
  settings that were saved but ignored before (*Lange Pause nach*, *Pause automatisch starten*)
  now work. Still one engine (`pomodoroEngine.js`).
- **Heute** — a «Dein Tag» strip: the lesson now or next, the next session with **Starten**,
  or the free time left with **Lernzeit planen**. Important homework comes first on the same day.
- **Quick capture** understands words in the title: `morgen`, `fr`, `nächste Woche`,
  `in 3 Tagen`, `12.12.`, a module code (`M294`), `45min`/`1h` and `!`
  (`src/lib/data/naturalDate.js`, local, no AI).
- **Palette** — timer commands, «Hier» actions for the current page, «Zuletzt bearbeitet»;
  homework and exam results open the item itself. New shortcuts `L` and `G` then `F`.
- **Other calendars** — `.ics` export (no account) and optional one-way mirrors into a
  «Study Hub» calendar in Google Calendar or Outlook, with busy times shown in the planner. See
  [External calendars](#external-calendars).
- **Desktop widget 3.2** — live link through `/widget-bridge.html`: data, the shared timer and
  ticks without copy and paste. See `desktop/Seelen-StudyHub/README.md`.
- **Data protection** — backups **with files** (`.zip`), a safety copy in IndexedDB after
  every save, restore points before anything replaces local data (cloud merge, import, reset),
  and *Einstellungen → Daten & Cloud → Datensicherheit* with storage use, files, restore points
  and a sync check. Open tabs no longer overwrite each other's changes.

## What is new in v2.2

- **Two layouts** — *Einstellungen → Darstellung → Layout*, per device:
  - **Zen** (default): a neutral grey sidebar, with the page floating beside it as one
    rounded frame that scrolls on its own.
  - **Klassisch**: a white sidebar with a divider and the page directly on the canvas, without
    a frame.
- **Navigation** — search field at the top of the sidebar (`Alt K` / `⌥K`), four
  Reminders-style tiles with counts (Heute, Hausaufgaben, Prüfungen, Notizen), the collapsible
  module list, tools, and programme switcher plus settings at the bottom. The selection slides
  to the active row. Collapsing works per layout: in **Zen** the sidebar hides completely and
  floats in over the page when the pointer reaches the left edge (like Zen browser's compact
  mode; the panel button pins it again); in **Klassisch** it folds into an icon rail, and the
  four places are plain rows instead of tiles. Phones get a docked tab bar.
- **Heute** — one calm reading column (max. 720 px) with generous spacing: date and a one-line
  summary, a seven-day row with homework/exam dots, the next task as the only card
  (**Erledigen** with undo, **Auf morgen**), then the checklist, focus timer, next lesson,
  recently edited notes and links as plain lists, and an "Alles erledigt" note when nothing
  is due.
- **Colour** — neutral greys everywhere and one accent for what is active; programme colours
  only appear as small dots.
- **Visual restraint** — surfaces use either a hairline or a shadow, never both; no gradients,
  glows, glass, accent stripes, uppercase eyebrow labels or badge pills; times and dates use
  tabular figures instead of a code font; motion is limited to short menu fades and the sliding
  selection, and respects reduced motion.
- **Date picker** (`src/lib/components/DatePicker.svelte`) — type `30.11.2026`, `3.12.`,
  `2026-12-03`, `heute` or `morgen`, or pick from a calendar popover with Heute / Morgen /
  Nächste Woche shortcuts and full keyboard support. Replaces every native date input.
- **Menus** — every `.select` opens as a macOS-style menu in Chromium browsers
  (`appearance: base-select`); other browsers keep the native list with the styled field.
- **Colours and icons** — Apple-neutral greys, clearer status colours, nine accent colours
  (Graphit, Blau, Indigo, Lila, Pink, Rot, Orange, Grün, Ocker; all WCAG AA) and a redrawn,
  consistent icon set. New installs default to Blau.
- **Cloud sync fixes** — see [Cloud sync](#cloud-sync-neon): deleted modules/topics no longer
  break every later sync, edits made during a sync are kept, device-only settings survive a
  newer cloud copy, and only changed rows are uploaded.

## Quick start

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/
npm run preview   # serve the production build
npm test          # Vitest unit tests
npm run test:e2e  # Playwright (Edge locally on Windows, Chromium in CI)
```

Node 22+ is expected (Vite 8). Playwright builds and previews the production app
automatically on `127.0.0.1:5173`. On systems without Edge, run
`npx playwright install chromium` once.

## Features

- **Heute** — one "start here" item (earliest open homework, else next exam within 14 days),
  a seven-day overview, the daily checklist, focus timer, next lesson, links and recent notes.
  *Nur das Wichtigste* (`Ctrl Shift H` / `⌘⇧H`) hides everything but the essentials.
- **Hausaufgaben** — open/done homework, module and topic filters, quick capture, and optional
  daily/weekly/monthly recurrence. Completing a recurring item creates exactly one next
  instance; it never duplicates on reload.
- **Module** — program → module → notes, homework, exams, links, topics and local PDFs/images,
  plus one overview note per module that is edited and linked like any other summary note.
- **Notizen** — global notes with optional module/topic, text or photo, `[[wiki links]]` and
  backlinks. Module overviews are normal summary notes, so they appear here too.
- **Prüfungen** — date, countdown, notes, Swiss grade 1–6 in .5 steps plus a free-text note.
  No averages.
- **Kalender** — week planner with study sessions, month grid and a 14-day agenda; `.ics`
  export and optional Google/Outlook mirrors.
- **Links**, **Fokus** (Pomodoro timer with session history and statistics), **Einstellungen**.
- **Assistent (optional AI)** — a chat page that reads and changes your app data through tools
  (create an exam, move homework, plan study sessions, update notes), plus `@` mentions and
  quiet draft buttons on notes and modules. Off by default; works with FreeLLMAPI, Ollama,
  OpenRouter, Gemini, OpenAI, Claude, Groq, NVIDIA or any OpenAI-compatible API; chat history is never saved.
- **Mobile shell** — sidebar drawer below 900 px with focus trap and a bottom tab bar.
- **PWA** — installable, app shell precached, works offline.
- **Backup** — `.json` (data only) or `.zip` (data plus every PDF/photo); both import.
  Restore points and a safety copy in IndexedDB protect against mistakes and cleared storage.
- **Cloud sync** — optional Neon copy. The device stays the source of truth.
- **Email reminders** — optional weekly deadline email via Supabase Edge Function and Resend.

### Intentionally not ported

The vanilla app also had learning objectives with confidence/review history, weak spots and
the Today review queue, study sessions, module plan/resources, exam preparation/mock/results,
PDF import (including feeding PDFs to the local assistant), the captures inbox, and six
switchable navigation layouts. These are out of scope for v2. The archived app remains
available on the tag if one of them is needed later.

## Architecture

| Concern | File |
|---|---|
| Bootstrap, global CSS | `src/main.js`, `src/app.css` |
| Router | `src/lib/router.js` |
| Pure data helpers | `src/lib/data/*.js` |
| Recurrence math | `src/lib/data/recurrence.js` |
| AI defaults + URL helpers | `src/lib/data/aiConfig.js` |
| AI context, aliases, mentions | `src/lib/data/aiContext.js` |
| Provider catalogue | `src/lib/data/aiConfig.js` (`AI_PROVIDERS`) |
| Provider adapters + errors | `src/lib/services/ai/providers.js` |
| Active provider, key, plain chat | `src/lib/services/ai/client.js` |
| Encrypted key vault | `src/lib/services/ai/secrets.js` |
| AI tools (read, plan writes) | `src/lib/data/aiTools.js` |
| AI writes through store mutators | `src/lib/services/ai/actions.js` |
| Tool loop | `src/lib/services/ai/agent.js` |
| Device-local AI settings | `src/lib/stores/ai.js` |
| Persistence + entity store | `src/lib/services/store.js`, `storageAdapter.js` |
| Reactive app store + mutators | `src/lib/stores/app.js` |
| Attachments (IndexedDB blobs) | `src/lib/services/attachments.js` |
| Pomodoro engine | `src/lib/services/pomodoro.js`, `pomodoroEngine.js` |
| Backup (.json / .zip), zip format | `src/lib/services/backup.js`, `zip.js` |
| Restore points, safety copy | `src/lib/services/restorePoints.js`, `mirror.js` |
| Heute rules (next action, day line, days ahead) | `src/lib/data/today.js` |
| Phone mode (dock, sheets, swipe) | `src/lib/stores/mobile.js`, `MobileDock`, `CommandCenter`, `MoreSheet`, `Sheet`, `actions/swipe.js` |
| Desktop app | `desktop/companion` (page in `src/`, Rust in `src-tauri/`) |
| Planning (sessions, free time, week model) | `src/lib/data/planning.js`, `src/lib/stores/planning.js` |
| Quick-capture words | `src/lib/data/naturalDate.js` |
| Calendar export and mirrors | `src/lib/services/calendarExport.js`, `src/lib/services/calendarSync/` |
| Shared live timer | `src/lib/services/liveTimer.js`, `src/lib/stores/liveLink.js` |
| Widget bridge page | `widget-bridge.html`, `src/bridge/main.js` |
| Cloud mapping / sync | `src/lib/services/cloudMap.js`, `cloudSync.js` |
| Neon client / row access | `src/lib/services/neonClient.js`, `neonData.js` |
| Sync status + German errors | `src/lib/services/syncStatus.js` |
| Reactive cloud store | `src/lib/stores/cloud.js` |
| Shell, navigation, palette | `src/lib/components/Shell.svelte`, `Sidebar.svelte`, `TabBar.svelte`, `Palette.svelte` |
| Date field + calendar popover | `src/lib/components/DatePicker.svelte` |
| Design tokens, accents, menus | `src/app.css` |
| Device view prefs (layout, filters) | `src/lib/stores/viewPrefs.js` |
| Views | `src/lib/views/*.svelte` |
| PWA manifest / icons | `public/manifest.webmanifest`, `public/icons/` |
| Neon schema migrations | `neon/migrations/*.sql` |
| Unit tests | `tests/*.test.js` (Vitest) |
| Browser tests | `e2e/study-hub-e2e.test.ts`, `e2e/v2-1-features.test.ts`, `e2e/a11y.test.ts` (Playwright) |

## Local data

| Key | Contents |
|---|---|
| `studyhub_v1` | whole app state as JSON |
| `studyhub_attachments_v1` | IndexedDB blobs for PDFs/photos |
| `studyhub_timer_v1` | focus timer state |
| `studyhub_pomodoro_prefs_v1` | focus preferences |
| `studyhub_pomodoro_history_v1` | completed focus sessions |
| `studyhub_sync_status_v1` | last sync attempt/success |
| `studyhub_cloud_uid_v1` | account binding for the last successful sync |
| `studyhub_ai_v1` | device-local AI on/off, base URL, model and context size; never synced |
| `studyhub_layout` | `zen` or `classic` window layout; never synced |
| `studyhub_sidebar_modules` | whether the sidebar module list is collapsed |
| `studyhub_calendar_prefs` | calendar view (week/month/agenda), list layout, weekend shown |
| `studyhub_focus_task` | homework, exam or session picked in Focus |
| `studyhub_calendar_links_v1` | Google/Outlook mirror state per device (calendar id, event ids) |
| `studyhub_calendar_busy_v1` | busy times last read from connected calendars |
| `studyhub_ms_refresh_v1` | Outlook refresh token (only when connected) |
| `studyhub_device_id` | random id so a device ignores its own live-timer writes |
| `studyhub_bridge_allowed_v1` | widget origins allowed by the bridge (bridge page only) |
| `studyhub_today_choice` | Heute: suggestions hidden or picked today |
| `studyhub_mobile_mode` | phone mode on this device: auto / on / off |
| `studyhub_restore_v1` | IndexedDB: the last five restore points |
| `studyhub_mirror_v1` | IndexedDB: safety copy of `studyhub_v1` |
| `studyhub_widget_prefs` | Seelen widget sections, accent and refresh; sent with the widget data |
| `studyhub_widget_setup` | which widget install steps were ticked off |

The old `emvs_data_v1` key is intentionally ignored. There is no importer: the vanilla app and
the rebuild do not share data, and both start empty. Attachments are limited to PDF/image,
max 40 MB, and stay on the device: never in JSON backups and never in Postgres, but in the
`.zip` backup. AI settings are
also device-local: they are not part of the app state, JSON backup or cloud sync.

Tombstones are kept for 90 days. Deleting a module cascades to its topics, notes, homework,
exams, links and lessons, and removes the module's attachment blobs. Deleting a note clears the
module's overview reference instead of leaving a dangling id.

## AI assistant (optional)

The assistant is off by default. Nothing is sent anywhere until you enable it in
**Einstellungen → KI-Assistent** and send a question. While it is off, no AI entry, button or
request exists anywhere in the app. Turning it off keeps every provider setting and key.

### Providers

| Provider | Protocol | Default address | Key |
| --- | --- | --- | --- |
| FreeLLMAPI (default) | OpenAI-compatible | `http://localhost:3001/v1`, model `auto` | unified key from its dashboard |
| Ollama (lokal) | native `/api` | `http://localhost:11434` | none |
| OpenRouter | OpenAI-compatible | fixed | required (`:free` models cost nothing) |
| Google Gemini | OpenAI-compatible endpoint | fixed | required (AI Studio) |
| ChatGPT (OpenAI) | OpenAI-compatible | fixed | required |
| Claude (Anthropic) | native `/v1/messages` | fixed | required, pay per use |
| Groq | OpenAI-compatible | fixed | required |
| NVIDIA | OpenAI-compatible, through `api/ai-relay.js` | fixed | required (build.nvidia.com) |
| Andere | OpenAI-compatible | your own (LM Studio, vLLM, …) | optional |

A provider is one entry in `AI_PROVIDERS`. Adapters translate the app's neutral messages and
tool calls into each protocol, so the tools never change when the provider does. Errors are
mapped to stable codes (`auth`, `rate-limit` with Retry-After, `quota`, `model`,
`tools-unsupported`, `context`, `server`, `unreachable-local`, …) with German messages.

**Relay.** NVIDIA sends no CORS headers, so its requests go to `api/ai-relay.js` on the site's own
origin, which passes them on with the user's key and stores nothing. It only reaches the addresses
listed in the file. `npm run dev` does not run the `api/` functions, so NVIDIA works on Vercel only.

**FreeLLMAPI setup.** Run the server (port 3001), copy the unified key from its dashboard and
paste it in the settings. The server only accepts browser requests from origins in
`DASHBOARD_ORIGINS` (default `http://localhost:5173`); for the installed app add its origin, for
example `DASHBOARD_ORIGINS=https://your-study-hub.example`, and restart FreeLLMAPI.

### Tools and confirmation

The model works through generic tools over every kind of record (modules, topics, notes,
homework, exams, links, lessons, study sessions, checklist items, free days): `get_overview`,
`list_items`, `get_item`, `search`, `get_agenda`, `create_item`, `update_item` and
`delete_item`. `ENTITY_TYPES` in `aiTools.js` describes each kind's fields; writes are
validated there (dates, times, module by id or code, required fields) and invalid calls go back
to the model as an error it can correct. Types and fields marked `appOnly` exist only inside the running app: calendar events (`event`),
timetable periods, settings, favourites and ticking the daily list. They are offered through
`APP_TOOLS`, together with `control_focus`, `read_file` (PDF text through pdf.js, loaded on first use),
`manage_app` and `open_page`. `AI_TOOLS` holds only what also works on the bare records.
`services/ai/assistantState.js` adds the calendar, timer and device settings to the state and refreshes
events before a tool reads them; `services/ai/appActions.js` carries these actions out. When the app
gains a feature, add it here too.

Valid writes run through the same store mutators the UI
uses (`stores/app.js`), so recurrence, note renames with `[[link]]` rewrites, module cascades,
tombstones and cloud sync behave exactly as in the app.

The user confirms deletes, every change to an existing calendar event, invitations, note text or title rewrites and batches of more than three changes
(or every change, with **Vor jeder Änderung fragen**). An applied batch has **Rückgängig** until the page reloads,
unless it sent an e-mail to guests or answered an invitation.

Models without tool calling (reported by OpenRouter/FreeLLMAPI `supported_parameters` or
Ollama `/api/show`, or found out by the first request) fall back to answering from the `@`
context only, with a note in the chat.

### Several connections

The settings hold a list of connections (`stores/ai.js`), each with its own id, address, model and key; one provider
may appear several times. The first connection of a provider uses the provider's id, so keys saved before 2.20 are
still found. `chatOver` in `services/ai/client.js` sends a request to the chosen connection and hands it to the next
one when it is used up, overloaded, unreachable or refuses the key: with a chosen model only to connections of the
same provider, with **Automatisch** to all of them from top to bottom. The model lists for the picker in the chat are
kept in memory (`services/ai/models.js`).

### API keys

Keys never enter app state, `localStorage`, backups or the cloud. They are encrypted with
AES-GCM under a non-extractable WebCrypto device key and kept in their own IndexedDB database
(`studyhub-secrets`). Study Hub has no server of its own, so the browser holds the key to call
the provider directly; only the provider's own address ever receives it. The one exception is
NVIDIA, whose requests pass through the site's relay (see Providers).

### Ollama setup

1. Install [Ollama](https://ollama.com) and pull a model, for example:
   ```bash
   ollama pull qwen3:8b
   ```
2. Allow the app's origin to call Ollama. The default local origin is
   `http://localhost:5173`; add your production origin if you install the PWA from another host.
   For example, in PowerShell:
   ```powershell
   $env:OLLAMA_ORIGINS = "http://localhost:5173,https://your-production-origin.example"
   ollama serve
   ```
   On macOS/Linux:
   ```bash
   OLLAMA_ORIGINS="http://localhost:5173,https://your-production-origin.example" ollama serve
   ```
   If Ollama is already running as a service, set the variable in the service environment and
   restart it.
3. In **Einstellungen → KI-Assistent**, enable the assistant and choose **Ollama (lokal)**. The defaults are
   `http://localhost:11434`, model `qwen3:8b`, context 8192 tokens. Use **Verbindung prüfen** to
   confirm the address and list available models.
4. Open **Assistent** in the sidebar. The navigation entry and all AI buttons only appear while
   the assistant is enabled.

### Usage

- Type `@` for the context menu: `@heute`, `@hausaufgaben`, `@module`, `@notizen`, `@prüfungen`,
  `@kalender`, `@links`, `@fokus`, `@seite` (last non-assistant page), `@hub` (whole-hub
  snapshot), module codes such as `@M294`, and stable picks such as `@notiz/<id>`.
- The context tray shows exactly what will be sent and the character budget. Long references are
  trimmed per section and overall.
- Quick actions: **Hausaufgaben** has a "KI fragen" button in its header; **Module** cards
  have one per module; **Notizen** has "Zusammenfassen". They open the assistant with the
  matching context already pinned and a sensible first prompt. **Heute** deliberately has none.
- Deep links from notes and modules open the assistant with the reference and a suggested prompt:
  `#/assistant?ref=note:<id>` (also `module:<id>` / `exam:<id>`, or a canonical ref such as
  `heute` / `modul/<id>` / `code:m294`) and optional `&prompt=…`.
- Draft buttons on notes and modules open a preview. A draft is only written after you press
  **Übernehmen**; closing or failing leaves the original text untouched.
- Conversations are kept on this device (`studyhub_ai_chats_v1`, at most 30). **Neu** starts another one,
  **Verlauf** lists and deletes them. A running answer goes on when the page is left (`services/ai/session.js`).

### Performance

- The model list (`/api/tags`) is cached on the device for 5 minutes, so reopening the
  assistant is instant. Manual "Verbindung testen" / "Erneut prüfen" always re-checks live.
- The Ollama client is split into its own chunk and loaded on first use; concurrent checks are
  deduplicated.
- Mention filtering stays local and cheap; the chat list auto-scrolls via a throttled
  `requestAnimationFrame` instead of a reactive statement.

### Privacy and limits

- Requests go only to the chosen provider's address. With a non-local provider the settings say
  that the data needed for a question goes to that provider.
- AI configuration is stored in `studyhub_ai_v1` on this device (no keys) and is never uploaded,
  synced or included in JSON backups.
- Conversations are stored in `localStorage` on this device only: never in backups or the cloud. Resetting the
  app removes them.
- With tools the model reads the records, calendar events and PDFs it needs for a question; models without
  tools get the chosen context blocks, or the overview when none is chosen.
- The service is loaded lazily: AI-off users do not download the Ollama client.

### Troubleshooting

- **"… nicht erreichbar" / CORS** — start Ollama with `OLLAMA_ORIGINS` (FreeLLMAPI with
  `DASHBOARD_ORIGINS`) set to the exact origin shown in the browser (scheme, host and port),
  then reload. When a request fails without an answer, the adapter (`providers.js`) sends a
  `no-cors` probe to `/models`: if that gets through, the server runs and only CORS blocks the
  page (`cors`), otherwise it is `unreachable`.
- **"blockiert … https / http" (mixed content)** — the website runs on https, so a plain
  `http://` server on another machine (LAN IP, VPS) is blocked by the browser before the
  request leaves. Only `localhost` may be http. Put the server behind https (reverse proxy
  or tunnel) and enter that address.
- **Rate limit / Kontingent** — free tiers are limited; the message says when to retry. Choose
  another model (with FreeLLMAPI, `auto` fails over by itself).
- **Model not found** — check the model name in Settings and run `ollama pull <model>`.
- **Timeout** — the first request can be slow while the model loads; try again, or choose a
  smaller model.
- **Nothing appears** — the assistant is disabled. Enable it in Settings; the page itself stays
  reachable at `#/assistant` but shows only the enable hint.

## Upgrading from v2.0

v2.1 → v2.2 needs no migration: the layout choice is a new device-local key and all data
fields are unchanged. Your accent colour is kept; only fresh installs start with Blau.

1. Open the new build. Local data is read from the same `studyhub_v1` key; no manual step is
   needed. New fields (`modules.overviewNoteId`, `homework.recurrence`) are additive and old
   records keep working.
2. If you use cloud sync, run `supabase/migrations/20261107_v2_1_fields.sql` once in the
   Supabase SQL editor. Fresh projects created from `supabase/PHASE_6_SETUP.sql` already include the
   columns.
3. Optional: enable the local assistant in Settings and follow the setup above.

Rolling back to v2.0 is safe for reading, but v2.0 ignores the new fields. Export a JSON backup
before downgrading if you care about overview or recurrence metadata.

## Cloud sync (Neon)

Sync is optional. The device remains the source of truth; Neon stores an authenticated,
per-user copy. The Neon Auth and Data API integration is configured for this project.

1. When using another Neon project, set `VITE_NEON_AUTH_URL` (Neon Auth endpoint) and
   `VITE_NEON_DATA_API_URL` (Data API endpoint). This project's URLs are the defaults in
   `src/lib/services/neonClient.js`.
2. Open **Settings → Cloud** and create a Neon account or sign in. Supabase passwords
   do not transfer to Neon Auth, so create a new Neon account.
3. Sync runs silently after local changes, on sign-in, and when the tab becomes visible.
   Settings also has manual **Synchronisieren** and **Cloud laden** buttons.

Semantics:

- Last-write-wins by `updatedAt`; deletes are soft (`deleted_at` epoch ms).
- A live record newer than its tombstone revives it (undo/restore wins).
- Module deletion closes over children; topic deletion only clears references.
- Account binding prevents uploading local data into a different account.
- Empty local datasets never overwrite a non-empty cloud.
- Upload order is parent-first: programs → modules → topics → notes → homework → exams →
  links → lessons → checklist items → settings.
- Only rows that differ from the cloud are uploaded; all tables are fetched in parallel and
  the signed-in user is resolved once per sync.
- After upload the app re-fetches the written tables and verifies every sent row; mismatches
  fail loudly without touching local data.
- Soft-deleted modules and topics keep their parent id (`program_id` / `module_id` are
  `NOT NULL` with a foreign key). Older tombstones without one borrow it from the cloud row,
  or are skipped when the record never reached the cloud.
- Edits made while a sync is running are merged in before the result is applied, so nothing
  typed during a sync is lost.
- Newer cloud settings only replace the fields the cloud stores (theme, programme, e-mail
  reminder, …). Device-only settings such as the accent colour, a "System" theme or the
  reminder day stay as they are.
- Token refreshes do not trigger a sync; signing out cancels any queued sync.
- Neon Auth JWTs are checked by the Data API. PostgreSQL row-level security restricts every
  app table to `auth.uid() = user_id`; browser clients receive no database password.

The schema applied to this Neon project is recorded in
`neon/migrations/20261121_studyhub_schema.sql`.

### Schema level 2 (v2.3)

`neon/migrations/20261201_planning_and_live_timer.sql` adds the `study_sessions` and
`focus_timer` tables and the new homework, exam and settings columns. **It is not applied
automatically**: run it once in the Neon console (SQL editor) on the production branch; every
statement is idempotent.

`neon/migrations/20261223_timetable_periods.sql` adds `lessons.teacher`,
`lessons.timetable_id` and `user_settings.timetables` (level 3). Older clouds keep
working; the periods then stay on the device.

Until then the app detects the older schema (the `study_sessions` table is missing) and keeps
syncing at level 1: new columns are left out of every row, rows read back without them keep the
local values, and sessions and the live timer stay on the device. *Datensicherheit* shows which
level the cloud has.

- **Restore points**: whenever a merge changes local content, the state before is kept as a
  restore point (IndexedDB, last five), as before a backup import or a reset.
- **Live timer**: signed in and at level 2, every timer change is written to `focus_timer`;
  the app reads it every 15 s (5 s while a timer runs) and takes over a newer state from
  another device or the widget. States carry timestamps, so polling never makes the clock drift.

## External calendars

- **.ics export** (*Kalender → Woche exportieren*, *Einstellungen → Stundenplan & Kalender*):
  sessions, exams, open homework and optionally lessons. Stable UIDs, so re-importing updates.
- **Google Calendar** (`src/lib/services/calendarSync/google.js`): Google Identity Services
  token flow in the browser, scopes `calendar.app.created` (only the calendar this app
  creates) and `calendar.freebusy` (busy times without titles). Needs `VITE_GOOGLE_CLIENT_ID`
  (OAuth client of type *Web application* with this site as authorised JavaScript origin).
  Unverified Google apps are limited to listed test users.
- **Outlook** (`outlook.js`): Microsoft Graph with authorization code + PKCE in a popup that
  returns to `/oauth-callback.html`. Needs `VITE_MS_CLIENT_ID` (app registration with that
  URL as *Single-page application* redirect, permission `Calendars.ReadWrite`).
- The mirror is one-way: Study Hub creates a calendar «Study Hub» and keeps it in step (next 60
  days, after edits while a token is valid, or with *Jetzt abgleichen*). Edits made in that
  calendar are overwritten. Busy times from the user's other calendars are shown hatched in the
  week planner and counted against free time. Without the client ids the buttons explain that
  the connection is not set up; the file export always works.

## Connector: Study Hub in Claude and ChatGPT (MCP)

Users add `https://<site>/mcp` as a custom connector in an app that speaks MCP. They sign in with
their Study Hub account on `/connect` and allow read-only or read and write. No API key is involved.

| Part | File |
| --- | --- |
| MCP server (stateless Streamable HTTP) | `api/mcp.js`, tools in `src/server/connectorTools.js` |
| OAuth: metadata, registration, tokens | `api/oauth.js` |
| Consent page, connection list | `views/Connect.svelte`, `components/ConnectorSettings.svelte` |
| Database functions and tables | `neon/migrations/20261224_connector.sql` |
| Public addresses | `rewrites` in `vercel.json` |

- **No secrets on the server.** The functions call the Data API with Neon's anonymous token. What a
  call may do depends only on the connector token, which the database functions check. The database
  refuses writes for a read-only connection. Tokens are stored as hashes.
- **Same rules as the app.** Tools come from `data/aiTools.js`, and writes run through the app store
  (`services/ai/actions.js`). `writeTool` must stay synchronous: all requests of a server share the store.
- **Only known apps.** `data/connector.js` lists the return addresses of Claude, ChatGPT and Gemini,
  plus programs on the user's own computer. A new app needs an entry there.
- **Deleting** and overwriting a note need `confirm: true`; the first call only describes the change.
  The app at the other end decides whether it really asks the user.
- **Setup.** Run the migration once in the Neon SQL editor, before or after the deploy. No Vercel
  variables are needed. `npm run dev` does not run the `api/` functions.


## Account page

`src/lib/services/account.js` holds every call around the login. They go to the Better Auth client
underneath the Supabase-style one (`auth.getBetterAuthInstance()`), because the latter does not cover them.

- The reset mail comes back to `/?token=…#/passwort` (`?error=INVALID_TOKEN` once used up). `main.js` mounts
  `ResetPassword.svelte` there instead of the app. The site must be in Neon Auth's allowed domains.
- Whether Neon allows changing the e-mail or deleting the login is asked when the user opens the form, with a
  request that cannot change anything. Without login deletion only the cloud rows go.
- A new table with user rows must be added to `ACCOUNT_TABLES`.

## Email reminders (optional)

Requires a Resend account and Supabase Edge Function. The app works fully without it.

### Setup

1. **Create a Resend account** at [resend.com](https://resend.com). The free tier allows 30 emails/day.

2. **Verify a sender domain** in Resend (required for deliverability). Add the DNS records shown
   in the Resend dashboard for your domain.

3. **Set environment variables** in your Supabase project:
   - `RESEND_API_KEY` — your Resend secret key from the dashboard
   - `SUPABASE_SERVICE_ROLE_KEY` — required for the Edge Function to invoke admin functions
   - `DEFAULT_REMINDER_EMAIL` — optional fallback when no address is set in the app

4. **Deploy the Edge Function**:
   ```bash
   supabase functions deploy send-deadline-reminders
   ```

5. **Set up pg_cron** to run the Edge Function weekly (e.g., Friday at 18:00 UTC):
   ```sql
   CREATE EXTENSION IF NOT EXISTS pg_cron;
   SELECT cron.schedule(
     '0 18 * * 5',
     $$SELECT supabase_admin.invoke_function('send-deadline-reminders')$$
   );
   ```
   - Adjust the cron expression for Saturday: change `5` to `6`
   - Adjust the time by changing `18` to your preferred hour

### Usage

- In **Settings → Erinnerungen**, toggle "E-Mail-Erinnerungen" on
- Set the recipient address there; the Edge Function uses that address
- Click "Test-E-Mail senden" to verify the setup
- Emails are sent weekly with homework and exams due the next day

### Notes

- If `RESEND_API_KEY` is not configured, the "Test-E-Mail senden" button returns the email
  content for manual sending
- Opt-out anytime in Settings; no data is sent without explicit opt-in
- Failures show one quiet status dot plus a translated German message in Settings. No toasts,
  no blocking dialogs.

RLS: every table has `own_rows` (`auth.uid() = user_id`) and grants only to `authenticated`.
Attachments are metadata-only JSONB; blobs are never uploaded.

## Desktop app (Windows)

`desktop/companion` is a small Tauri 2 app. Its page is built from Study Hub's own modules
(`npm run companion:build`, Vite config in `desktop/companion/vite.config.js`); the Rust part
only does what a page cannot: files, tray, autostart, notifications, updates.

| State | What it shows |
| --- | --- |
| Island (360×76) | the running round with a progress ring, a session now or within 15 min, the lesson now, or the next action; pause in place; drag by the grip |
| Overview (392×620) | context line, *Jetzt*, Tagesablauf, due in three days, one-line capture (same words as quick capture) |
| Panel (940×640) | timer with task picker and checklist · Jetzt, Tagesablauf, Demnächst · all open homework and capture · settings |

- **Data**: the app signs in once with the Study Hub account and syncs like any device
  (`cloud.js` / `cloudSync.js`, every 3 minutes, on opening and when back online); the live
  timer uses `focus_timer` as on the website. Study Hub's documents are JSON files in
  `%APPDATA%\app.studyhub.companion\data` (written atomically, the previous version kept as
  `.bak` and used when the current file is unreadable), not in browser storage. Restore points
  and the IndexedDB safety copy work as in the browser.
- **Without network** it works on its files; changes wait and are merged on the next sync.
  Signing out keeps the local copy but marks the app as not linked.
- **Notifications** (native): end of a round, five minutes before a session, from 18:00 the
  evening before an exam. **Mit Windows starten**, island position (top centre, top right,
  bottom right, free), always on top: in the app's settings. Closing hides; quit from the tray.
- **Releases**: `.github/workflows/companion.yml` builds the NSIS installer on every change
  (artifact) and publishes a GitHub release for a tag `companion-vX.Y.Z` (versions in
  `tauri.conf.json` and `Cargo.toml` must match). The download page reads the newest release
  from the GitHub API.
- **Updates**: one click in the app (Einstellungen → Updates, also the tray), no signing keys
  or secrets. `desktop/companion/src/updates.js` reads the GitHub release list and picks the
  `…_x64-setup.exe` with its size and SHA-256 (GitHub's asset `digest`); `update_install` in
  `lib.rs` downloads it (only from this repository's releases), reports progress
  (`companion://update`: downloaded, written, total), checks size and checksum and runs the
  installer with `/P /UPDATE /R`. Versions before 1.3.0 need one manual install.
- **Sign-in needs one Neon setting**: Neon Auth only accepts known origins. Add
  `https://tauri.localhost` to the allowed domains of the Neon Auth project, otherwise the app
  explains that sign-in from the desktop app is not enabled yet.
- The installer is not code-signed; Windows SmartScreen asks once (*Weitere Informationen →
  Trotzdem ausführen*). The download page says so.

Development: `npm run companion:dev` serves the page on :5174 with a stand-in for the shell
(data in `localStorage` under `companion-preview:`, window sizes logged on
`window.__companionPreview`). `cd desktop/companion && npm install && npx tauri dev` runs the
real app (needs Rust and the MSVC build tools).

## Desktop widget (Seelen UI)

*Replaced by the desktop app; still works.*

Einstellungen › Desktop-Widget walks through installing the Study Hub widget for
[Seelen UI](https://seelen.io) on Windows: download one file, copy it into Seelen's widget
folder with the shown PowerShell command, restart Seelen. Since widget 3.2 the widget connects
live through `/widget-bridge.html` (sign in once in the widget); **Daten kopieren** in Study Hub
and Ctrl+V in the widget still work without an account. Sections, accent and refresh are chosen there, with a live preview. Copying
the file and restarting Seelen stay manual because a browser cannot write into Windows folders.
Source, build and bundle format: [desktop/Seelen-StudyHub/README.md](../desktop/Seelen-StudyHub/README.md).
The older Rainmeter skin and its TXT export remain in the same settings section.

## PWA

`vite-plugin-pwa` generates the service worker at build time. `npm run build && npm run preview`
then install from the browser. The app shell and icons are precached, so reloading with the
server stopped still renders the app. There is no offline banner; sync is best-effort.

Regenerate icons with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\make-icons.ps1
```

## Tests

```bash
npm test
npm run test:e2e
```

Vitest covers pure data helpers, persistence, checklist/deadlines/search, recurrence math,
pomodoro, attachments metadata, AI context/aliases, the Ollama client, cloud row mapping,
merge/LWW/tombstone behavior (including parent ids on soft deletes and device-only settings),
changed-row uploads and upload verification. Playwright covers the core desktop flows,
the mobile drawer, focus history, settings, AI gating with a fake Ollama stream, `@` mentions,
recurring homework, module overviews, keyboard-only AI flows, and axe-core WCAG 2.1 A/AA checks
on every main route (serious and critical findings fail the suite).

CI (`.github/workflows/ci.yml`) runs unit tests, the production build and Playwright on every
push to `main`/`rebuild/svelte` and on pull requests.

## Out of scope

- Multiple users, sharing, social features.
- Streaks, scores, progress bars, percentages, averages or guilt mechanics.
- Server-side rendering.
- Hosted or cloud AI, chat history, and sending attachments or PDF contents to the model.
- Flashcards, spaced repetition and quizzes; study features stay calm.
- Porting the omitted vanilla features listed above.
