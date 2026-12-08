# Study Hub roadmap

The work is split into four phases so the school schedule foundation can be
shipped and verified before date suggestions or a larger calendar redesign.

| Phase | Status | Objectives |
|---|---|---|
| 1. School configuration | Implemented; Neon migration pending deployment | Reorganize schedule settings; support dated timetable periods with independent lessons; select the period for a date; maintain editable vacation ranges and calendar preferences; preserve legacy schedules and dated school records. |
| 2. Smart data entry | Implemented | Offer optional date suggestions for homework and date/time suggestions for exams from the date-specific timetable, while respecting vacations and preserving user-entered values. |
| 3. Calendar redesign | Implemented | Improve calendar scanability across month, week, day and agenda views; show date-specific timetable context alongside dated work; make Notes a clear, separate destination. |
| 4. Integration and polish | Planned | Connect the phases, improve interactions and verify the complete experience across desktop and mobile. |

## Phase 1 implementation notes

- Existing `lessons` remain the legacy weekly timetable. Until at least one
  period is configured, schedule consumers continue to use them unchanged.
- New `timetablePeriods` are separate records with inclusive start/end dates
  and their own embedded lesson data. Each lesson can store a module, teacher,
  room and start/end time.
- A date selects a period only when exactly one period covers it. Gaps and
  overlaps produce no scheduled lessons rather than silently selecting a
  potentially incorrect timetable. The settings editor prevents creating
  overlapping periods.
- Period edits do not rewrite exams, homework, study sessions or completed
  records. Periods remain available for historical dates unless explicitly
  deleted.
- `lessonsForDate` is the shared date-aware lookup used by planning, upcoming
  lesson selection, and calendar export. Vacation ranges remain in
  `settings.freeDays` and are checked by planning and calendar consumers.
- The additive Neon migration is
  `neon/migrations/20261208_timetable_periods.sql`. Until it is applied, cloud
  sync keeps timetable periods on the device and continues syncing other
  collections. No existing records are migrated or deleted by the SQL change.

## Phase 2 implementation notes

- Entry forms can offer the next future lesson for the selected module as an
  optional suggestion. Homework uses its date as the due date; exams can use
  the lesson date and start time.
- Suggestions use the date-specific timetable, skip vacation ranges and past
  lesson times today, and do not appear when there is no matching lesson.
- Suggestions are opt-in. Changing a module or opening a form never replaces a
  date or time the user already entered.
- The suggestion is available in quick capture, homework and exam forms,
  calendar quick-add, and module-specific entry forms. Existing natural-date
  parsing remains supported.

## Phase 3 implementation notes

- Month cells and the selected-day view now include the timetable valid for
  each date, including gaps and vacation dates. Month summaries report the
  number of days with lessons; agenda empty messages distinguish days that
  still have timetable lessons from completely empty days.
- Calendar's title now summarizes its contents, and a direct Notes link makes
  the navigation relationship explicit. Notes remain a separate destination
  because they are not date-bound calendar events.
- Existing month, week, day and agenda interactions remain in place; the
  calendar continues to offer entry creation, deadline navigation and export.
