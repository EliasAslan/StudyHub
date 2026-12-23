# Study Hub: Stand

Stand 23.12.2026, Website 2.17.0 (Branch `claude/project-thread-jiyu43`, noch nicht veröffentlicht). Frühere Einträge stehen in der Git-Historie dieser Datei und im `CHANGELOG.md`.

- **Zwei Kalender, eine Datenbasis:** Arbeitsbereich (`CalendarWorkspace.svelte`, Standard) und klassisch (`Calendar.svelte`, `WeekPlanner.svelte`). Beide verschieben über `services/calendarMoves.js` und `calendarDrag.js`. Monate blättert `MonthPager.svelte` (seitlich) oder das Wochenband in `SpatialMonthGrid.svelte` (senkrecht).
- **Stundenplan-Zeiträume:** `data/timetables.js`, gespeichert in `settings.timetables`; Lektionen tragen `timetableId`. Lektionen nie direkt nach Wochentag filtern, immer über `lessonsOnDate` oder `lessonsInForce`.
- **Vor der Veröffentlichung:** `neon/migrations/20261223_timetable_periods.sql` im Neon-SQL-Editor ausführen. Bis dahin bleiben Quartale und Lehrpersonen auf dem Gerät, alles andere synchronisiert weiter.
- **Looks:** Farben in `src/looks.css`, Liste in `data/looks.js`; `tests/looks.test.js` prüft den Kontrast. Neue Flächen in der Seitenleiste nutzen `--chrome-raised`.
- **Notiz gehört zu Prüfung/Hausaufgabe:** letzte Zeile `[[exam:<id>|Titel]]` im Text (`splitItemLink` in `data/wikiLinks.js`), keine eigene Spalte.
- **Sync-Regel:** Zeilen mit verschiedenen Spalten nie in einer Anfrage senden (`groupByColumns` in `neonData.js`), sonst scheitert das Speichern mit Fehler 23502.
- **Desktop-App 1.4.1:** teilt `src/lib`; damit sie Quartale beachtet, braucht sie eine eigene neue Version.
- **Offen:** Mit echtem Touchpad sowie echten Google- und Outlook-Konten prüfen. Notiz-Favoriten bleiben auf dem Gerät.
