# Study Hub – Überarbeitung (Stand 15.12.2026)

Basis main `40713c1` (2.11.2). Auf Wunsch des Nutzers als Website 2.12.0 veröffentlicht (Desktop-App unverändert).

## Phase 0 – Bestand und Baseline
- Baseline vor Änderungen: 469 Unit-Tests grün, 100 E2E-Tests grün, Build ohne Warnungen.
- Vieles aus dem Auftrag gab es schon: Kalender mit Tag/Woche/Monat/Agenda, Seitenleiste, Ziehen mit Rückgängig (2.11.x), Satz-Erkennung mit Mehrdeutigkeits-Chips (`naturalDate.js`), Teilaufgaben/Aufwand/Wichtig/Wiederholung, `[[Links]]` mit Autovervollständigung und Rückverweisen, Schreiben/Lesen, Tags, Gruppen in Hausaufgaben, eigenes Handy-Layout, Start auf «Heute».
- Daher kein Umbau, sondern gezielte Lücken geschlossen. Echte Lücken: Kalender nicht in der Hauptnavigation, Datumsprüfung nur in Dialogen, keine Prüfungs-Konflikte, Stundenplan nicht als Datumsvorschlag genutzt, «ca. 30 min» landete im Titel, Kontextdatum blockierte getippte Daten, keine Favoriten, Lesemodus mit Formularfeldern, Fokus-Start auf dem Handy unter der Leiste.

## Erledigt
- **Grundlage:** Daten werden beim Speichern geprüft (`updateHomework`, `updateExam`, `createHomework`, `createExam` in `stores/app.js`): ungültige Daten/Zeiten werden verworfen statt gespeichert, egal ob aus Dialog, Ziehen, KI oder Widget. Prüfungs-Konflikte als gemeinsame Logik (`examConflicts`/`examConflictText` in `data/planning.js`).
- **Kalender:** Kalender ersetzt Notizen in der Hauptnavigation (Notizen unter Werkzeuge). Seitenleiste in der Breite verstellbar (ziehen, Pfeiltasten, Doppelklick = Standard; gespeichert). Verschieben im Monat meldet Prüfung am selben Tag bzw. Lernzeit-Überschneidung im Hinweis, Rückgängig bleibt.
- **Eingabe:** Neue Komponente `DueSuggestions.svelte` in Hausaufgaben-Dialog, Hausaufgaben-Schnelleingabe und Prüfungs-Dialog: «Nächste FR-Lektion» und «Nächster Schultag» als antippbare Vorschläge, nie automatisch gesetzt. Satz-Erkennung: «ca./etwa/ungefähr» gehört zur Dauer; «FR … bis Freitag» liest FR als Modul (Datum bleibt als Alternative). Ein Datum aus dem Kontext (Kalendertag) ist nur noch Vorgabe, ein getipptes Datum gewinnt.
- **Eingang:** Hausaufgaben ohne Datum heissen jetzt «Eingang · ohne Datum».
- **Notizen:** Favoriten (Stern in Notiz und Kontextmenü, zuerst in der Liste, eigener Filter). Lesemodus ohne Typ/Modul/Thema-Felder.
- **Fokus (Handy):** kleinerer Ring, «Fokus starten» ohne Scrollen sichtbar (iPhone 13, Pixel 7).

## Entscheidungen und Abweichungen
- (Runde 1, in Runde 2 geändert) Handy-Kalender startet weiter in der Tagesansicht (heutiger Ablauf + Wochenstreifen, so gewünscht und per E2E abgesichert); Agenda ist ein Tipp entfernt.
- Favoriten nur auf dem Gerät: Die Cloud-Tabelle `notes` hat keine Spalte dafür; eine Schema-Änderung bei Neon wäre nötig.
- (Runde 1, in Runde 2 umgesetzt) Live-Vorschau beim Schreiben nicht gebaut: bräuchte einen Editor wie CodeMirror (grosse Abhängigkeit) und würde `[[`-Autovervollständigung und Autosave neu verdrahten. Schreiben (Quelltext) + Lesen bleiben.
- (Runde 1, Prüfungen in Runde 2 ziehbar) Prüfungen und Lektionen bleiben in der Wochenansicht nicht ziehbar; Prüfungen lassen sich im Monat verschieben (mit Konfliktmeldung).

## Prüfung
- Unit: 476/476 grün (neu: `tests/saveBoundary.test.js`, Satz-Erkennung in `tests/naturalDate.test.js`).
- E2E: 107/107 grün (neu: `e2e/v2-12-overhaul.test.ts` mit Navigation, Seitenleiste, Lektionsvorschlag, Satz-Eingabe, Prüfungskonflikt im Dialog und beim Ziehen inkl. Rückgängig, Favoriten).
- Rundgang mit Testdaten Desktop 1440×900 und iPhone 13: keine JS-Fehler.

## Runde 2 (15.12.2026, Website 2.13.0)
Abgleich Punkt für Punkt mit dem Auftrag; was in Runde 1 fehlte oder bewusst ausgelassen war, ist jetzt umgesetzt.
- **Kalender:** Schnellansicht (`components/EventPeek.svelte`) statt Sprung auf eine andere Seite; Ziehen von Hausaufgaben/Prüfungen in Woche und Tag (`WeekPlanner.svelte`, Alt+Pfeil per Tastatur); gemeinsame Verschiebe-Logik mit Konflikt-Hinweis und Rückgängig in `services/calendarMoves.js` (auch vom Monat genutzt); Zoom der Zeitachse (`calendarPrefs.zoom`).
- **Handy-Kalender:** startet jetzt in der Agenda (Überfällig oben, Abhaken mit einem Tipp). Damit ist die Entscheidung aus Runde 1 geändert; der E2E-Test wurde angepasst.
- **Notizen:** Live-Vorschau mit CodeMirror 6 (`services/liveEditor.js`, `components/LiveEditor.svelte`): eigener Markdown-Sprachaufsatz mit `@lezer/markdown` statt `lang-markdown` (spart ~190 KB, kein HTML-Parser). Der Editor lädt erst beim Öffnen einer Notiz, ist vorab im Offline-Cache, und bis er geladen ist (oder falls Laden scheitert) gibt es ein normales Textfeld. `[[`-Vorschläge, Autosave und Strg+E laufen über dieselben Funktionen wie vorher. Drei Ansichten: Schreiben, Lesen, Quelltext.
- **Übrige Seiten:** Hausaufgaben: Schritt direkt in der Liste hinzufügen (`addSubtask` in `stores/app.js`), Angebot zum Abhaken nach dem letzten Schritt. Prüfungen: Schnitt pro Modul und «noch ohne Note» (gleiche Rechnung wie der bestehende Schnitt, kein neues Notensystem). Einstellungen: Übersicht in Reihenfolge und Namen der Navigation. Fokus und Notizkopf auf kleinen Handys (320×568) korrigiert. Heute und die Fokus-Einrichtung geprüft und so gelassen.
- **Bugfix nebenbei:** `writing` in `NoteDetail.svelte` war ein `$:`-Wert, der nach `loadNote()` einen Takt hinterherhinkte; jetzt direkt aus `mode` abgeleitet.

## Prüfung (Runde 2)
- Unit: 476/476 grün. Typprüfung (`svelte-check`): 0 Fehler.
- E2E: 115/115 grün (neu: `e2e/v2-13-complete.test.ts` mit Schnellansicht, Ziehen in der Woche, Zoom, Live-Editor inkl. Kästchen, Schritte, Noten pro Modul, Handy-Agenda, Fokus auf iPhone SE). Angepasst: Kalender-Link-Test (öffnet jetzt die Schnellansicht), Vorlagen-Test (Live-Editor).
- Rundgang Desktop 1440×900, iPhone 13 und iPhone SE: keine JS-Fehler.

## Offen / nächste Schritte
- Favoriten bleiben nur auf dem Gerät (Cloud-Schema hat keine Spalte).
- Lektionen sind im Kalender absichtlich nicht ziehbar (kommen aus dem Stundenplan).

## Kalender-Redesign (18.12.2026)
- **Workspace-Shell (`Shell.svelte`, `App.svelte`, `CalendarToolbar`, `CalendarSidebar`):** Doppelte `.card`-Einrahmung und toten unteren Weissraum vollständig entfernt; Desktop-Kalender füllt `.main-wrap` randabfallend, Sidebar klappt bei 900–1279 px standardmässig ein (ab 1280 px offen, manuelle Wahl bleibt gespeichert) und persistiert Breite erst bei `pointerup`.
- **Logik & `MonthGrid.svelte`:** Einheitliche `shouldShowWeekend`-Regel, vorab berechnete `sessionConflictMap`, `moveToSlot` (Sessions + frei ziehbare Prüfungen mit 15-Min-Raster/Konflikt/Rückgängig; Hausaufgaben strikt datumsbasiert) sowie Hairline-Monatsraster ohne verschachtelte Buttons mit Floating-Drag-Pill.
- **Direkte Manipulation (`calendarDrag.js`, `WeekPlanner.svelte`):** Gecachte Spaltengeometrie, GPU-kompositierte Drag-/Resize-Vorschau ohne per-Frame-Re-Render über alle Spalten, Top-/Bottom-Resize, Auf-/Abwärts-Drag-Create, Edge-Autoscroll, Hover-Zeitraster-Linie und Hover-Schnellaktionen (Erledigt/Fokus).
- **Zoom & Navigation (`calendarZoom.js`):** Stufenloser `Ctrl+Wheel`/Pinch-Zoom lokal auf dem Zeitraster mit verifizierter Fokus-Verankerung (`scrollAfter: 165`), Live-%-Anzeige, verzögertem `localStorage`-Commit und horizontalem Trackpad-Swipe mit Inertia-Sperre.
- **Popovers & Motion (`SessionPeek.svelte`, `QuickAdd.svelte`, `EventPeek.svelte`):** Einheitliches zeigerverankertes `SessionPeek` in Woche/Tag/Monat/Sidebar/Agenda, dynamisches `transform-origin`, nur Compositor-Animationen bei Pointer/Wheel (Tastatur sofort), `prefers-reduced-motion` respektiert.
- **Aufräumen & Mobile:** ~580 Zeilen totes CSS aus `Calendar.svelte` entfernt (0 Kalender-CSS/A11y-Warnungen im Build); `PhoneDaySchedule` und Handy-Kalender unverändert belassen.
- **Verifikation:** 489/489 Unit-Tests grün (42 Dateien), Build `2.53s` ok, 15/15 Kalender-E2E-Tests grün, finale Screenshots bei 1080 px & 1440 px geprüft (`e2e/a11y.test.ts` scheitert weiterhin nur am bestehenden globalen Sidebar-Kontrast `--ink-3`/`--chrome` = 4.2:1).

## Unabhängige Prüfung und Verbesserung (22.12.2026, Branch `claude/project-thread-iq2ps8`)
Basis: main `a92a703` (2.14.1), darauf `calendar-redesign` gemergt. Nicht veröffentlicht, keine neue Version, kein geändertes Datenschema. Neue Pakete nur aus `calendar-redesign`: die Schriften IBM Plex Sans und Mono.
- **Kalender:** Ein Wisch ist genau ein Schritt (`createSwipeTracker` in `calendarZoom.js`), Zoom läuft weich und bleibt unter dem Zeiger, Prüfungen lassen sich oben und unten in der Länge ziehen, Entf löscht auch aus `SessionPeek`. Monat: ein Wisch ein Monat. Kopfzeile: Heute zuerst, Verbinden und Exportieren unten in der Seitenleiste.
- **Navigation:** Ausgeblendete Seitenleiste mit sichtbarem Griff; sie öffnet auch, wenn der Zeiger links aus dem Fenster fährt (Browser mit eigener Seitenleiste). Wischen über der Leiste oder Ctrl+Mausrad über dem Umschalter wechselt das Programm. Farbe der Leiste einstellbar (`data-chrome`, nur auf dem Gerät).
- **Einstellungen:** «Zurück zum Kalender» führt in dieselbe Woche (`settingsReturn` in `stores/ui.js`). `FocusSettings.svelte` wird in den Einstellungen und auf der Seite Fokus verwendet.
- **Hausaufgaben:** `SmartInput.svelte` ersetzt `SmartInputHints`. Der Wert bleibt immer der getippte Text; Chips werden aus `tokens[].from/to` von `parseCapture` gezeichnet, sobald der Cursor das Wort verlassen hat. Fällig, Modul und Aufwand zeigen, was gespeichert wird.
- **Heute:** `TodayHomework.svelte` (Logik `homeworkOverview` in `data/today.js`) zeigt die Hausaufgaben; darunter bleibt die Checkliste mit eigenen Punkten und «studiert heute».
- **Notizen:** Modul-Chips, «Weiterschreiben», Gruppen nach Zeit, Schreibseite ohne Rahmen, «Zuletzt», Ablenkungsfrei (Ctrl Shift F), Klick in den gelesenen Text beginnt dort zu schreiben.
- **Schnellerfassung im Kalender:** `QuickAdd.svelte` liest Tag, Zeit, Dauer und Fach aus dem Titel («Mathe FR 14–16 Uhr») und füllt damit die Felder darunter; von Hand Gewähltes gilt. Zeitspannen liest `parseClockRange` (nur mit `allow.range`). Alle Arten inkl. Google-Termin und «Mehr Optionen» unverändert.
- **Abgleich mit 2.14.1:** Die Original-E2E-Tests von main liefen gegen diesen Stand. Einzige Abweichungen: Klick auf eine Lernzeit öffnet zuerst `SessionPeek` (Entf wirkt dort, Bearbeiten ein Klick weiter), Hausaufgaben stehen auf Heute links statt in Demnächst, Titelfelder sind `SmartInput` statt `<input>`.
- **Klassisch/Zen:** Klassisch nutzt das ganze Fenster mit dichteren Zeilen, Zen den Rahmen und die ganz verschwindende Leiste.
- **Offen:** Google-/Outlook-Termine direkt ziehen (braucht Test mit echtem Konto, Gäste würden benachrichtigt); Wischgesten auf echtem Touchpad und in Zen/Helium ausprobieren.
- **Prüfung:** 514/514 Unit, 135/135 E2E inkl. Barrierefreiheit, Web- und Companion-Build ok, 12 Seiten bei 8 Breiten (360–2400 px) ohne Überlauf und ohne Konsolenfehler.
