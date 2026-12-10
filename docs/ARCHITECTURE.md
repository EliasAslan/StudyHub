# Study Hub — Architecture Map

This is a navigation document for agents. The implementation and `docs/DEVELOPMENT.md` remain the detailed technical sources of truth.

## Runtime shape

```text
Svelte 5 UI (src/lib/views, components)
          |
          v
Reactive stores and explicit mutations (src/lib/stores)
          |
          v
Domain/data helpers (src/lib/data) ---- tests (tests/)
          |
          v
Local persistence (storage adapter + IndexedDB)
          |
          +---- optional Neon Auth + Data API sync
          |
          +---- optional calendar/email integrations
          |
          +---- optional AI provider adapter and tools

PWA shell / browser UI
          |
          +---- Windows Tauri companion (desktop/companion)
          +---- legacy Seelen widget bridge (compatibility)
```

The app does not require a custom always-on application server for normal local use. Neon is an optional authenticated cloud copy, not the only storage layer.

## Repository map

| Path | Responsibility |
|---|---|
| `src/App.svelte` | Application shell and route-level composition |
| `src/main.js` | Browser entry point |
| `src/app.css` | Global styles, design tokens, responsive and theme rules |
| `src/lib/router.js` | Hash-based navigation |
| `src/lib/views/` | Main pages: Today, Homework, Exams, Calendar, Notes, Modules, Focus, Assistant, Settings |
| `src/lib/components/` | Shared UI, shell, menus, date picker, navigation and reusable interactions |
| `src/lib/data/` | Domain rules and pure helpers: dates, timetable, schedule, planning, recurrence, Today ranking, search, parsing, wiki links |
| `src/lib/stores/` | Reactive state and UI state; app mutations are centralised in the app store |
| `src/lib/services/store.js` | Local state persistence and entity-store behavior |
| `src/lib/services/storageAdapter.js` | Storage abstraction and persistence adapter |
| `src/lib/services/attachments.js` | IndexedDB attachment blobs and metadata |
| `src/lib/services/backup.js`, `zip.js` | JSON/ZIP export and import |
| `src/lib/services/restorePoints.js`, `mirror.js` | Recovery snapshots and safety copy |
| `src/lib/services/cloudSync.js`, `cloudMap.js` | Optional sync orchestration and local/cloud record mapping |
| `src/lib/services/neonClient.js`, `neonData.js` | Neon client and row access |
| `src/lib/services/calendarSync/` | Google and Outlook calendar adapters |
| `src/lib/services/calendarExport.js` | ICS export |
| `src/lib/services/pomodoro.js`, `pomodoroEngine.js` | Focus timer state and engine |
| `src/lib/services/ai/` | AI provider adapters, client, secret vault, agent loop and write actions |
| `src/bridge/`, `widget-bridge.html` | Live data bridge for legacy desktop widget |
| `desktop/companion/` | Tauri 2 Windows companion |
| `desktop/Seelen-StudyHub/` | Legacy Seelen widget; retained but not the primary desktop target |
| `neon/migrations/` | Explicit cloud schema migrations |
| `supabase/functions/` | Optional email reminder function |
| `tests/` | Vitest unit and service tests |
| `e2e/` | Playwright end-to-end and accessibility tests |
| `.github/workflows/` | CI and desktop build workflows |

## Data flow and ownership

### Local state

The browser/device holds the primary state. The store and storage adapter are the normal path for reading and mutating records. Prefer existing store actions over direct writes to storage or ad hoc mutations in components.

Attachments are binary blobs in IndexedDB. Their metadata can be part of app state, but their contents are not cloud rows and are not included in JSON-only backups. ZIP backups package data and attachments together.

AI settings, provider keys and other device-specific integration state are intentionally local. Do not add them to the synced app state.

### Cloud sync

Neon Auth and the Neon Data API provide optional per-user cloud storage. Read `docs/DEVELOPMENT.md#cloud-sync-neon` before changing this path.

Important invariants:
- account binding prevents local data from being uploaded to the wrong account;
- empty local data must not erase a non-empty cloud copy;
- records use timestamps and soft-delete tombstones;
- parents are synced before children;
- concurrent local edits must survive an in-flight sync;
- cloud schema levels are detected and older schemas remain usable;
- row-level security restricts data to the authenticated user.

The cloud schema is versioned through SQL files under `neon/migrations/`. A migration file existing in Git does not mean it has been applied to the live Neon project.

### Domain logic

Keep rules in pure helpers when possible. Important modules:
- `data/timetable.js`: normalisation, period lookup, overlap detection and date-specific lessons.
- `data/schedule.js`: weekly lesson lookup and next-lesson helpers.
- `data/planning.js`: free-time calculations, busy blocks, sessions, conflicts and planning models.
- `data/today.js`: deterministic next-action ranking and day context.
- `data/recurrence.js`: recurring homework calculations.
- `data/naturalDate.js`: local quick-capture parsing.

Views should display and coordinate these rules, not implement competing versions of them.

## Timetable model

There are two related but distinct schedule representations:

1. Legacy `lessons`: the original weekly recurring timetable.
2. `timetablePeriods`: date-ranged records, each with its own weekly lesson set.

A date selects a period only when exactly one period covers it. Period start/end dates are inclusive. When period data exists, a date outside every period is intentionally unscheduled; it must not silently fall back to the legacy weekly timetable. The legacy schedule remains the fallback only while no periods are configured.

The same date-aware lookup must be used by the calendar, planning, next-lesson logic and calendar export. Vacation/free-day ranges are checked by the relevant consumers.

The period migration is `neon/migrations/20261208_timetable_periods.sql`. See `docs/ROADMAP.md` for implementation and deployment notes. Verify current production migration status before claiming cross-device timetable-period sync works.

## Tests and verification

- Unit tests: `npm test` (Vitest).
- Production build: `npm run build`.
- Browser flows: `npm run test:e2e` (Playwright).
- Companion build: `npm run companion:build`.

Add tests at the same layer as the behavior: pure helper tests for date/overlap/ranking rules, store/service tests for persistence and sync, and E2E tests for user-visible flows. Run tests that exercise the save path, not just helper functions or visual warning states.

For more detail on schema levels, provider setup, backups, CI and desktop packaging, use `docs/DEVELOPMENT.md`.
