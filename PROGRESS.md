# Study Hub: Stand

Stand 22.12.2026, Website 2.16.0. Frühere Einträge stehen in der Git-Historie dieser Datei und im `CHANGELOG.md`.

- **Zwei Kalender, eine Datenbasis:** Arbeitsbereich (`CalendarWorkspace.svelte`, Standard) und klassisch (`Calendar.svelte`, `WeekPlanner.svelte`). Umschalten: Einstellungen, Stundenplan & Kalender. Gespeichert pro Gerät in `studyhub_calendar_experience`.
- **Verschieben:** Beide Kalender speichern über `services/calendarMoves.js`; die Rechnung beim Ziehen liegt in `calendarDrag.js`. Neue Ziehfunktionen dort ergänzen, nicht pro Ansicht.
- **Sync-Regel:** Zeilen mit verschiedenen Spalten nie in einer Anfrage senden (`groupByColumns` in `neonData.js`), sonst scheitert das Speichern mit Fehler 23502.
- **Ansichtswechsel:** Die alte Seite bleibt stehen, bis die neue geladen ist. Wer `$route` liest, prüft deshalb zuerst `$route.name`.
- **Tests:** Browser-Tests des klassischen Kalenders nutzen `e2e/classicCalendar.ts`, die des Arbeitsbereichs stehen in `v2-16-workspace-interactions` und `workspace-calendar`.
- **Offen:** Mit echtem Touchpad sowie echten Google- und Outlook-Konten prüfen.
- **Offen:** Die Desktop-App bekommt die Sync-Korrektur erst mit ihrer nächsten Version (nach 1.4.0).
- **Offen:** Notiz-Favoriten bleiben auf dem Gerät, die Cloud-Tabelle hat keine Spalte dafür.
