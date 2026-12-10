# Study Hub — Product Philosophy

These principles explain why the app behaves and looks the way it does. They are product constraints, not decorative brand language.

## 1. Clarity over productivity theatre

Study Hub exists to make school obligations and available time understandable. It should not make the owner feel that every empty minute is wasted.

Do not add streaks, points, leaderboards, arbitrary completion percentages, guilt messages or pressure-based notifications. A quiet day with no urgent work is a valid outcome.

## 2. A reliable overview, not another inbox

The app should make it easy to see:
- what is scheduled;
- what is due;
- what has been planned;
- where free time exists;
- what needs a decision.

Avoid duplicating the same information across many competing widgets and lists. Each page should have a clear purpose, and an item should lead to its canonical detail/edit surface.

## 3. Suggestions support decisions; they do not make them

The app may recommend a next action, suggest a date from the timetable or find a free planning slot. It must explain meaningful recommendations and preserve the user's control.

- Suggestions are optional and dismissible.
- Existing user-entered dates and times are never silently replaced.
- A suggestion is not a saved commitment until the user accepts it.
- Conflicts must be visible and must be handled by the actual save path, not only by a warning in the UI.
- The deterministic core must work without AI or network access.

## 4. Local ownership and reversibility

The owner's data belongs to the owner and should remain usable on the device.

- Local storage is the primary working copy.
- Cloud sync is optional, authenticated and compatibility-aware.
- Destructive operations need a clear consequence and a recovery path where practical.
- Imports, resets and merges should preserve restore points.
- Device-only settings and secrets must remain device-local.
- Offline behavior is a core capability, not a degraded demo mode.

## 5. Calm visual hierarchy

The interface should feel quiet, precise and familiar. It should make important information easy to scan without turning every element into a card or status badge.

- Neutral surfaces; one accent colour for active/focused elements.
- Semantic colours only where they communicate meaning (for example, exam or deadline status).
- Avoid gradients, neon, glow, glassmorphism, decorative accent bars and excessive shadows.
- Use whitespace and typography before borders and containers.
- Keep motion short, purposeful and compatible with reduced-motion settings.
- Avoid visual density that makes the phone layout difficult to use.

## 6. Direct interaction, low friction

Common actions should be close to the item they affect. Keep secondary actions available without crowding every row. Gestures may speed up phone use, but never hide the only way to perform an action.

- Provide undo for consequential quick actions where implemented.
- Keep forms predictable and preserve partially entered values.
- Use the shared date picker and shared data helpers rather than creating subtly different behavior in each form.
- Make keyboard and touch paths both usable.

## 7. Small, understandable systems

Prefer a small number of dependable concepts:
- due date = when something must be finished;
- study session = when the owner plans to work;
- lesson = a timetable commitment;
- free time = time not occupied by known commitments;
- suggestion = an optional recommendation, not a record.

Do not collapse these concepts into one overloaded field or state. Prefer pure, testable helpers for date, schedule and planning rules.

## 8. AI is an optional interface, not the product

AI may make it faster to interact with app data, but the app must remain fully useful without it.

- Off by default.
- No automatic external calls.
- Keep provider keys and configuration on the device.
- Do not send attachment contents or private files to models.
- Use narrow, explicit tools and validate writes through normal app mutations.
- Require confirmation for meaningful/destructive changes and preserve undo/recovery.
- Do not replace deterministic date, timetable, conflict or prioritisation logic with model guesses.

## 9. Design for the actual owner

This is a personal project. Do not invent personas, enterprise requirements or hypothetical classroom workflows. When a design decision is unclear, inspect the owner's current app usage and existing patterns; if it still materially changes product direction, ask one focused question instead of expanding scope by assumption.
