# Study Hub — Agent Guide

This file is the entry point for coding agents. Read the linked source documents before making broad changes; do not turn this file into a duplicate of the full documentation.

## Project identity

Study Hub is a **personal, offline-first school and apprenticeship organiser** built for one owner: the student/apprentice who maintains this repository. It is not a commercial SaaS, a school administration system, a multi-tenant product, or a generic productivity platform.

Its job is to make the owner's real school week understandable and manageable: what is happening, what is due, when there is time to work, and what deserves attention next. The primary experience is a calm, dependable personal workspace across browser, phone and Windows desktop companion.

Read:
- [Product brief and feature inventory](docs/PRODUCT.md)
- [Product philosophy and design principles](docs/PHILOSOPHY.md)
- [Architecture and data boundaries](docs/ARCHITECTURE.md)
- [Development and technical reference](docs/DEVELOPMENT.md)
- [Current roadmap and timetable work](docs/ROADMAP.md)

## Non-negotiable product principles

1. **Personal first.** Optimise for the owner's actual workflow, not hypothetical teams, classrooms, teachers or public customers. Do not add sharing, roles, organisations or multi-user workflows without an explicit request.
2. **Local-first and offline-capable.** Daily use must not depend on an account, network, Neon, Supabase, an AI provider or external calendar credentials.
3. **User control.** Suggestions are advisory. Preserve entered values; never silently rewrite dates, times, schedules or records.
4. **Calm, useful and honest.** Avoid gamification, streak pressure, guilt, noisy dashboards, fake urgency and opaque recommendations.
5. **Deterministic core.** Scheduling, date calculations, workload, conflicts and the Today recommendation must remain understandable and testable without AI.
6. **Small coherent changes.** Follow existing patterns, avoid unrelated refactors and do not introduce dependencies or infrastructure without a concrete need.

## Technology and commands

- Main app: Svelte 5 + Vite, JavaScript ES modules.
- Styling: shared CSS and design tokens in `src/app.css`; no Tailwind is configured.
- Local persistence: browser storage and IndexedDB; optional cloud copy/sync through Neon.
- Tests: Vitest and Playwright.
- Windows companion: Tauri 2 under `desktop/companion`.

Use Node 22+.

```bash
npm install
npm run dev
npm test
npm run build
npm run test:e2e
npm run companion:build
```

There is no configured lint script in the root `package.json`. Do not claim lint passed or invent a lint command. Playwright may require browser installation; on systems without Edge, use `npx playwright install chromium`.

## How to work in this repository

1. Inspect the current branch, working tree, relevant implementation, tests, migrations and docs before editing.
2. Identify the actual source of truth for the behavior. Prefer shared pure helpers in `src/lib/data` over reimplementing rules in a view.
3. Trace the full data path: UI input → validation → store mutation → local persistence → optional cloud mapping/sync → other consumers.
4. Read the relevant migration and compatibility code before changing persisted fields or cloud behavior.
5. Make the smallest complete change. Do not rewrite stable systems to solve a local UI issue.
6. Add or update tests for behavior, edge cases and regressions. A visible warning is not proof that the save path enforces the same rule.
7. Run the relevant tests, then the full unit suite and production build when practical. Run E2E for changed user flows when the environment supports it.
8. Review the final diff and report exactly what was and was not verified. Never imply a remote database migration or production deployment was performed unless it was.

## Important data and compatibility rules

- The local device remains the primary source of truth. Cloud sync is optional and authenticated per user.
- Do not put device-only preferences, AI credentials, tokens or attachment blobs into cloud records or ordinary JSON backups.
- Attachments are local IndexedDB blobs. ZIP backups include them; JSON backups do not. Never upload attachment contents to Neon or an AI provider.
- Keep restore-point and backup safeguards around imports, resets and destructive replacement/merge operations.
- Cloud schema changes are explicit SQL migrations under `neon/migrations/`; they are not automatically applied by the frontend.
- Older cloud schema levels are supported deliberately. Preserve fallback behavior and local values when a remote schema lacks newer fields.
- Timetable periods are date-ranged, inclusive, and distinct from the legacy weekly `lessons` collection. See `docs/ROADMAP.md` and `src/lib/data/timetable.js`.
- A date covered by zero or multiple timetable periods must not silently pick an arbitrary period. A configured period's lesson list overrides the legacy schedule; uncovered dates remain unscheduled once period mode is in use.
- Due dates and planned study sessions are different concepts. Do not conflate a deadline with a reserved work block.
- External Google/Outlook calendar integration is a one-way mirror from Study Hub; external busy times are read for planning. Do not assume edits made to the mirrored calendar sync back.

## Known traps to verify

- Timetable-period overlap feedback and persistence validation must agree. A conflict shown in the editor is not enough: inspect the actual save handler and test that overlapping periods cannot be persisted unintentionally. A save-path gap was identified during recent work; verify whether the current branch contains the fix before relying on it.
- The timetable-period Neon migration `20261208_timetable_periods.sql` is separate from code changes. The roadmap records its deployment status; do not claim cross-device period sync is live until the migration is confirmed applied.
- The root README and technical docs contain historical release notes. Check current code and roadmap before treating an old feature description or release label as current behavior.
- The old vanilla app is archived. The current Svelte rebuild intentionally has a smaller scope and does not automatically import the old app's data.
- The optional AI assistant is disabled by default. Keep it opt-in, keep secrets device-local, and preserve confirmation/undo protections for meaningful writes.

## UI and interaction expectations

- The interface language is Swiss Standard German (`de-CH`); source code and technical docs are English.
- Prefer concise labels, clear hierarchy, restrained surfaces and predictable interactions.
- Avoid gradients, glows, glassmorphism, decorative badges, excessive cards and attention-grabbing motion.
- Support keyboard use, touch layouts and reduced motion. Gestures must have visible alternatives.
- Keep desktop and phone behavior intentionally adapted rather than merely shrinking desktop layouts.
- Do not add AI-generated content or AI dependencies to deterministic core workflows.

## Scope boundaries

Unless the owner explicitly asks, do not add:
- multi-user collaboration, sharing, public profiles or school/teacher administration;
- points, streaks, leaderboards, grades averages or guilt-based habit mechanics;
- flashcards, spaced repetition, quizzes or a full learning-management system;
- mandatory accounts, hosted AI, server-side rendering or a new backend;
- automatic destructive migrations or silent data conversions.

When documentation and code disagree, verify the implementation, update the relevant documentation, and state the discrepancy. Do not guess.
