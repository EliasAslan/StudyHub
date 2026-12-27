# Study Hub: Stand

Stand 27.12.2026, Website 2.22.0. Frühere Einträge stehen in der Git-Historie dieser Datei und im `CHANGELOG.md`.

- **Zwei Kalender, eine Datenbasis:** Arbeitsbereich (`CalendarWorkspace.svelte`, Standard) und klassisch (`Calendar.svelte`, `WeekPlanner.svelte`). Beide verschieben über `services/calendarMoves.js` und `calendarDrag.js`. Monate blättert `MonthPager.svelte` (seitlich) oder das Wochenband in `SpatialMonthGrid.svelte` (senkrecht).
- **Stundenplan-Zeiträume:** `data/timetables.js`, gespeichert in `settings.timetables`; Lektionen tragen `timetableId`. Lektionen nie direkt nach Wochentag filtern, immer über `lessonsOnDate` oder `lessonsInForce`.
- **KI-Anbieter:** Liste in `data/aiConfig.js`, Protokolle in `services/ai/providers.js`. NVIDIA hat kein CORS und läuft über `api/ai-relay.js` (nur auf Vercel, nicht mit `npm run dev`). Zugänge (mehrere je Anbieter) in `stores/ai.js`, Wechsel bei Ausfall in `services/ai/client.js`.
- **KI-Assistent:** Läuft in `services/ai/session.js`, unabhängig von der Seite; Chats in `stores/assistantChats.js` (nur `localStorage`). Was nur in der App geht (Google-Termine, Einstellungen, Timer, PDF), ist in `data/aiTools.js` mit `appOnly` markiert und steht in `APP_TOOLS`, nie in `AI_TOOLS`. Neue Funktionen der App dort eintragen, sonst kennt die KI sie nicht.
- **Connector (MCP):** `api/mcp.js`, `api/oauth.js`, `src/server/`, Seite `/connect`. Tabellen und Funktionen aus `neon/migrations/20261224_connector.sql` (in Neon ausgeführt am 27.12.2026). Details in `docs/DEVELOPMENT.md`.
- **Looks:** Farben in `src/looks.css`, Liste in `data/looks.js`; `tests/looks.test.js` prüft den Kontrast. Neue Flächen in der Seitenleiste nutzen `--chrome-raised`.
- **Notiz gehört zu Prüfung/Hausaufgabe:** letzte Zeile `[[exam:<id>|Titel]]` im Text (`splitItemLink` in `data/wikiLinks.js`), keine eigene Spalte.
- **Sync-Regel:** Zeilen mit verschiedenen Spalten nie in einer Anfrage senden (`groupByColumns` in `neonData.js`), sonst scheitert das Speichern mit Fehler 23502.
- **Termine:** Eigene Termine liegen in `sessions` mit `external.type = 'appointment'` (`data/appointments.js`), ohne eigene Tabelle. Wer Lernzeiten zählt oder vorschlägt, muss `isAppointment` ausschliessen.
- **Desktop-App 1.4.3:** teilt `src/lib` und beachtet Quartale; Änderungen dort erreichen sie erst mit einer eigenen neuen Version.
- **Offen:** Mit echtem Touchpad sowie echten Google- und Outlook-Konten prüfen. Notiz-Favoriten bleiben auf dem Gerät.
