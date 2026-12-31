# StudyHub UI/UX audit

## Verdict

**6.8/10 — provisional.** The live app is coherent and feature-rich, but its first-run experience gives too much space to setup, its navigation changes character between workspaces, and settings expose considerable complexity. The strongest opportunity is to make the daily decision effortless.

## Issue count

| Priority | Count | Meaning |
|---|---:|---|
| P1 | 6 | High impact on a core journey or trust |
| P2 | 12 | Noticeable friction or clarity problem |
| P3 | 6 | Polish or lower-frequency friction |
| **Total** | **24** | Each numbered item counts once |

These are design judgments, not verified bugs. P1 does not mean a production outage. Items marked **Validate** are risks to test with realistic data or users.

## P1 — Fix first

### 01. Heute does not demonstrate the main benefit on first visit
**Observed:** The empty home screen shows “Los geht’s” and three setup steps. There is no example of the next-action recommendation.

**Impact:** A new student cannot see why completing setup is worthwhile.

**Fix:** Show an explicitly labeled preview of a next-action card alongside a single recommended setup action. Keep sample content separate from real data.

### 02. Setup asks for several prerequisites before value
**Observed:** Home proposes creating a module, entering the timetable and adding homework.

**Impact:** A student with one imminent deadline may feel obliged to configure an entire schedule.

**Fix:** Lead with adding one task. Offer timetable and module setup after the first useful result, while allowing direct access to all three.

### 03. Navigation changes between Study and Calendar
**Observed:** Study uses a card-like sidebar for Heute, Hausaufgaben, Prüfungen and Notizen. Calendar replaces it with a mini-month, layer switches and a workspace switcher.

**Impact:** The same sidebar location has different purposes, making it harder to remember how to return to a destination.

**Fix:** Keep a stable global navigation area and place calendar-specific controls in a clearly separate contextual panel. Test switching back without relying on the browser Back button.

### 04. Task creation exposes advanced choices immediately
**Observed:** The homework dialog shows title, due date, no-date option, module, recurrence, effort presets, subtasks and importance. Its content scrolls at the inspected desktop size.

**Impact:** A quick capture becomes a form-reading exercise.

**Fix:** Keep title and due date visible, with module and effort as lightweight choices. Put recurrence and subtasks behind an “Weitere Optionen” disclosure. Preserve fast keyboard submission.

### 05. Notification settings promise a service that is unavailable
**Observed:** Benachrichtigungen says email delivery is unavailable and also asks the user to sign in. The overview says delivery is unavailable.

**Impact:** The sign-in prompt can imply that signing in will enable email even though the service is not available.

**Fix:** State plainly that email reminders are unavailable for everyone in the current release, if that is the actual limitation. Separate account requirements from availability and surface working reminder options.

### 06. Backup and cloud boundaries require careful reading
**Observed:** Daten & Cloud explains that cloud sync excludes files, while ZIP backup includes them. Reset and backup controls share the page.

**Impact:** Students may assume a synced account also protects attached PDFs and photos.

**Fix:** Put a persistent, concise “Dateien nur im ZIP-Backup” notice beside cloud status and show the latest backup date. Keep reset visually separated with a clear consequence summary.

## P2 — Improve next

### 07. Desktop home wastes space in the empty state
**Observed:** The large main panel contains a short heading and three setup links, leaving most of the panel blank.

**Fix:** Use a restrained two-column onboarding layout with a useful preview or compact setup progress. Avoid filling space with decorative content.

### 08. Settings have two competing entry routes
**Observed:** Settings includes both a category navigation and an overview containing links to the same categories.

**Impact:** This is useful for status checks but adds visual duplication.

**Fix:** Make the overview explicitly a status dashboard. Group rows by the same categories used in the navigation and emphasize actionable exceptions.

### 09. Settings navigation consumes considerable width
**Observed:** At the wide view, global navigation, settings navigation and the content column are all visible.

**Fix:** Collapse the secondary navigation at intermediate widths and provide a clear category selector on narrow screens.

### 10. Appearance settings expose overlapping concepts
**Observed:** Look, light/dark/system, accent, text size, layout and sidebar color are separate choices. Look previews also contain color samples.

**Impact:** Users may be unsure which choice controls which part of the interface.

**Fix:** Explain what a look changes, show a live preview, and group optional color overrides under an advanced section.

### 11. “Zen” and “Klassisch” bundle multiple behavior changes
**Observed:** Layout descriptions combine framing, list density and sidebar collapse behavior.

**Fix:** Show a small layout preview and explain the differences in a short comparison. **Validate:** Check whether users can predict sidebar behavior before selecting a layout.

### 12. Calendar modes create another mental model
**Observed:** Calendar settings offer Workspace and Klassisch, alongside timeline and weekend choices. The two modes have different navigation patterns.

**Fix:** Add a visual comparison and explain what remains unchanged. Consider making the workspace the default and treating classic mode as an advanced preference.

### 13. Narrow calendar week needs a stronger overflow cue
**Observed:** In the earlier narrow view, only Monday through Friday were visible in the week grid; the date range still covered the full week.

**Fix:** Add a visible horizontal-scroll hint or an explicit weekend control. **Validate:** Test actual touch scrolling and keyboard access at phone widths.

### 14. Timetable setup mixes recurring structure and exceptions
**Observed:** Stundenplan includes quarterly setup, weekday lessons, planning hours, holidays and free days on one page.

**Fix:** Start with the weekly timetable, then group quarters and exceptions in expandable sections. Explain how planning hours affect recommendations.

### 15. Learning settings mix timer behavior and decoration
**Observed:** Lernen combines program editing, timer lengths, breaks, automation, sound, browser notifications, history, timer appearance and full-screen scenery.

**Fix:** Separate “Timer”, “Hinweise” and “Aussehen”. Keep timing and automatic transitions at the top. Place decorative options last.

### 16. AI settings need clearer consequences before activation
**Observed:** The page says the assistant can read, create and change entries, and that stored access details remain after switching it off.

**Fix:** Show capabilities and data destinations near the enable control. Explain separately how to remove saved access details. Avoid treating the off toggle as a complete cleanup action.

### 17. Account and cloud entry points overlap
**Observed:** Konto offers sign-in or account creation. Daten & Cloud also contains a sign-in form.

**Fix:** Use one shared sign-in flow and let the cloud page show status plus a direct route to it. Keep backup available without an account.

### 18. Empty states repeat calls to action
**Observed:** Exams, modules and links show a top capture action and another action inside the empty-state panel.

**Fix:** Retain one dominant action per empty state. Use the remaining space to explain what belongs there and how it connects to Heute.

## P3 — Polish and validate

### 19. Notes empty state is visually narrow
**Observed:** The centered empty card is much narrower than the search field and main content area.

**Fix:** Align it with the content grid or give it a consistent maximum width shared with other empty states.

### 20. Search and filters appear before any notes exist
**Observed:** Notes displays search and Filter above an empty state.

**Fix:** Reduce emphasis when there are no notes. Keep controls available once there is content or an active filter.

### 21. Focus timer could explain custom duration more clearly
**Observed:** Presets and a compact minus/custom/plus control sit below the timer. The custom label appeared clipped in the captured view.

**Fix:** Check the control at supported widths and text sizes. Use an accessible visible label such as “Eigene Dauer”.

### 22. Sidebar counts can look like navigation metrics
**Observed:** The Study sidebar shows zero counts for Heute, homework, exams and notes.

**Fix:** Hide uninformative zeros or define what each count represents. **Validate:** Check whether the Heute count is meaningful to students.

### 23. Mixed terminology adds small comprehension costs
**Observed:** The German interface uses Study, Workspace, Zen, Look and Cloud alongside German labels.

**Fix:** Choose a consistent vocabulary and reserve English terms for names users already recognize. Explain “Workspace” where it changes navigation.

### 24. Status text is visually understated
**Observed:** Secondary descriptions use small, muted text across settings and empty states.

**Fix:** Check contrast and zoom with actual rendered colors, especially on tinted cards. Increase emphasis for unavailable services and data-loss warnings. No formal contrast failure was measured.

## Settings review at a glance

| Area | Main concern | Suggested direction |
|---|---|---|
| Übersicht | Repeats navigation | Prioritize actionable status |
| Darstellung | Many overlapping choices | Preview and advanced overrides |
| Kalender | Mode changes navigation | Compare modes visually |
| Stundenplan | Setup and exceptions together | Progressive disclosure |
| Lernen | Behavior mixed with visuals | Group by intent |
| KI-Assistent | Activation consequences | Explain capabilities and cleanup |
| Benachrichtigungen | Unavailable delivery | Clarify availability |
| Konto | Duplicate sign-in entry | Shared sign-in flow |
| Daten & Cloud | Files excluded from sync | Highlight backup coverage |
| Desktop-App | Not individually tested | Review installation and platform guidance |
| Was ist neu | Not individually tested | Review discoverability and readability |

## Suggested order

1. Improve first-run value and quick capture (01–04).
2. Clarify availability and backup coverage (05–06).
3. Stabilize navigation and responsive behavior (03, 09, 12–13).
4. Reorganize settings and simplify terminology (08–11, 14–17, 23).
5. Polish empty states and validate the smaller controls (18–24).

## Verification plan

- Ask a new student to add a homework deadline and find the next recommended action. Record time, misclicks and whether they need setup help.
- With realistic sample data in a disposable environment, test moving a task, completing it, adding an exam and scheduling focus time.
- Test calendar week view at phone widths, with touch, keyboard, 200% zoom and large text.
- Ask users what cloud sync includes and whether email reminders are available before showing them the answers.
- Check visual contrast with a measurement tool and test focus order and screen-reader announcements.

## Scope and limitations

Reviewed the live web app’s empty-state home, calendar, homework dialog, exams, notes, modules, links, focus and settings pages. Settings reviewed included overview, appearance, learning, AI, notifications, timetable, calendar, account and data/cloud. The earlier narrow view was not a controlled device test. No account was created, no data was saved and no destructive actions were attempted. Populated workflows, actual sync, email delivery, desktop installation and accessibility compliance remain unverified. The score is a heuristic assessment of the observed interface.
