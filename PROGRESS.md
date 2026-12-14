# Study Hub – Überarbeitung (Stand 14.12.2026)

Branch `claude/project-thread-2miqt3`, Basis main `40713c1` (2.11.2). Nicht veröffentlicht, keine Versionsnummer erhöht.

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
- Handy-Kalender startet weiter in der Tagesansicht (heutiger Ablauf + Wochenstreifen, so gewünscht und per E2E abgesichert); Agenda ist ein Tipp entfernt.
- Favoriten nur auf dem Gerät: Die Cloud-Tabelle `notes` hat keine Spalte dafür; eine Schema-Änderung bei Neon wäre nötig.
- Live-Vorschau beim Schreiben nicht gebaut: bräuchte einen Editor wie CodeMirror (grosse Abhängigkeit) und würde `[[`-Autovervollständigung und Autosave neu verdrahten. Schreiben (Quelltext) + Lesen bleiben.
- Prüfungen und Lektionen bleiben in der Wochenansicht nicht ziehbar; Prüfungen lassen sich im Monat verschieben (mit Konfliktmeldung).

## Prüfung
- Unit: 476/476 grün (neu: `tests/saveBoundary.test.js`, Satz-Erkennung in `tests/naturalDate.test.js`).
- E2E: 107/107 grün (neu: `e2e/v2-12-overhaul.test.ts` mit Navigation, Seitenleiste, Lektionsvorschlag, Satz-Eingabe, Prüfungskonflikt im Dialog und beim Ziehen inkl. Rückgängig, Favoriten).
- Rundgang mit Testdaten Desktop 1440×900 und iPhone 13: keine JS-Fehler.

## Offen / nächste Schritte
- iPhone SE (667 px hoch): «Fokus starten» liegt noch knapp unter der Leiste.
- Notizkopf auf dem Handy bricht um («gespeichert …» und Knöpfe zweizeilig).
- Bei Veröffentlichung: Website 2.12.0 mit Eintrag in CHANGELOG.md und `changelog.js`, GitHub-Release «Study Hub (Webseite) 2.12.0». Desktop-App unverändert.
