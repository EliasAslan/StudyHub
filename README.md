<div align="center">

<img src="docs/images/logo.png" width="72" height="72" alt="">

# Study Hub

**Dein Schulalltag an einem ruhigen Ort.**<br>
Hausaufgaben, Prüfungen, Kalender, Notizen und Lernzeit – mit einem Vorschlag, was jetzt dran ist.

[**Im Browser öffnen**](https://em-vs-study-hub.vercel.app) &nbsp;·&nbsp;
[**Für Windows herunterladen**](https://github.com/EliasAslan/StudyHub/releases/latest) &nbsp;·&nbsp;
[Technische Doku](docs/DEVELOPMENT.md)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.jpg">
  <img src="docs/images/hero.jpg" alt="Study Hub: die Seite Heute auf dem Desktop und dem Handy, oben die Kurzansicht der Desktop-App">
</picture>

</div>

<br>

Study Hub ist für Lernende gebaut, die Schule, Berufsmaturität und Lehre gleichzeitig unter einen Hut bringen.
Statt einer weiteren Liste beantwortet die App drei Fragen: **Was mache ich als Nächstes? Wie sieht mein Tag aus? Was muss ich bald entscheiden?**
Sie läuft im Browser, auf dem Handy und als kleine App am Bildschirmrand unter Windows – mit denselben Daten überall.

- **Ohne Konto nutzbar.** Alles liegt zuerst auf deinem Gerät und funktioniert auch offline.
- **Ruhig statt laut.** Keine Punkte, keine Streaks, keine Werbung. Nur das, was heute zählt.
- **Nachvollziehbar.** Jeder Vorschlag sagt, warum er gerade oben steht.
- **Mit deinem Kalender verbunden.** Google Kalender gleicht in beide Richtungen ab, Outlook folgt – dein Lernplan steht dort, wo du sowieso hinschaust.

<br>

## Heute

<img src="docs/images/desktop-today.jpg" alt="Die Seite Heute mit Vorschlag, Tagesablauf und Demnächst">

**Als Nächstes** schlägt genau eine Aufgabe vor und begründet sie – «Seit 2 Tagen überfällig · 45 Min». Mit einem Klick startest du eine Fokusrunde, hakst sie ab oder wählst etwas anderes, ohne dass dieselbe Aufgabe darunter doppelt erscheint.<br>
**Tagesablauf** zeigt Lektionen, Prüfungen, geplante Lernzeit, Termine aus deinem Google-Kalender und feine Trennlinien für freie Lücken dazwischen. Ein Klick auf eine Lücke plant dort direkt Lernzeit.<br>
**Demnächst** zeigt die nächsten sieben Tage mit freier Zeit und nur das, was eine Entscheidung braucht: Prüfungen ohne Lernzeit, grosse Aufgaben ohne Plan, volle Tage. Beim ersten Start führt dich `Heute` direkt zur ersten Aufgabe – mit einer klar markierten Beispiel-Vorschau daneben.

<br>

## Kalender

<img src="docs/images/desktop-week.jpg" alt="Wochenansicht mit Lektionen, Lernzeiten und Seitenleiste mit Mini-Monat">

Der Kalender hat seinen eigenen Arbeitsbereich im Dock und füllt das ganze Fenster: der Stundenplan im Hintergrund, darüber Prüfungen, fällige Hausaufgaben, Termine und deine Lernzeiten in klaren semantischen Typfarben. Fällige Hausaufgaben liegen kompakt in der Ganztages-Zeile, und in Woche und Tag zeigt die **Seitenleiste** Mini-Monat und Kalender-Filter (in Monat und Jahr automatisch ausgeblendet). Sie lässt sich breiter ziehen oder ganz ausblenden.

<table>
  <tr>
    <td width="50%"><img src="docs/images/desktop-month.jpg" alt="Monatsansicht mit Einträgen in Fachfarben"></td>
    <td width="50%"><img src="docs/images/desktop-quick.jpg" alt="Schnell erfassen: kleine Karte direkt neben dem neuen Eintrag in der Woche"></td>
  </tr>
  <tr>
    <td><b>Monat</b> – alle Einträge auf einen Blick. Einträge ziehst du mit der Maus auf einen anderen Tag, immer mit Rückgängig.</td>
    <td><b>Schnell erfassen</b> – ins Raster klicken oder ziehen, Titel tippen, Enter. Lernzeit, Hausaufgabe oder Prüfung, mit Fach und Zeit.</td>
  </tr>
</table>

- **Bedienen wie in einem richtigen Kalender:** Lernzeit verschieben und am unteren Rand länger oder kürzer ziehen, im 15-Minuten-Raster. Hausaufgaben und Prüfungen ziehst du in Woche, Tag und Monat auf einen anderen Tag.
- **Schnellansicht:** Ein Klick auf eine Hausaufgabe oder Prüfung öffnet direkt daneben eine kleine Karte mit Datum, Schritten und den wichtigsten Aktionen – erledigt, Fokus, Lernzeit planen, verschieben.
- **Zoom:** Mit <kbd>+</kbd> und <kbd>−</kbd> wird die Zeitachse grösser oder kleiner.
- **Tastenkürzel:** <kbd>T</kbd> heute, <kbd>D</kbd> <kbd>W</kbd> <kbd>M</kbd> <kbd>A</kbd> für Tag, Woche, Monat und Agenda, <kbd>J</kbd> / <kbd>K</kbd> blättern, <kbd>C</kbd> erfassen.
- **Konflikte im Blick:** Landet eine Prüfung auf einem Tag mit einer anderen Prüfung oder überschneidet sich Lernzeit, sagt Study Hub es dir.
- **Mit Google Kalender und Outlook verbunden** – mehr dazu [weiter unten](#dein-kalender-überall).
- Dazu eine Agenda für die nächsten 14 Tage und Export als `.ics` für einen frei wählbaren Zeitraum.

<br>

## Dein Kalender, überall

Study Hub plant nicht an deinem Kalender vorbei, sondern mit ihm. Einmal verbinden, und dein Lernplan erscheint dort, wo du ohnehin hinschaust – auf dem Handy, in der Uhr, auf dem Laptop.

- **Lernplan im eigenen Kalender.** Lernzeiten, Prüfungen und Fristen der nächsten zwei Monate landen in einem eigenen Kalender «Study Hub». Deine übrigen Kalender bleiben unangetastet.
- **In beide Richtungen.** Verschiebst oder löschst du einen Eintrag im Kalender «Study Hub», übernimmt Study Hub das beim nächsten Abgleich. Deine anderen Termine erscheinen mit Titel im Planer und lassen sich dort ändern oder löschen.
- **Freie Zeit, die wirklich frei ist.** Vorschläge und Tagesablauf rechnen mit deinen Terminen. Training, Arbeit oder Arzttermin werden nicht mehr verplant.
- **Du bestimmst.** Was übertragen wird (Lernzeiten, Prüfungen, Fristen), schaltest du einzeln ein. «Trennen» lässt die Einträge stehen, «Trennen und Einträge löschen» räumt auf.
- **Datensparsam.** Der Abgleich läuft in deinem Browser. Study Hub speichert deine Kalenderdaten nicht auf einem eigenen Server, verkauft sie nicht und nutzt sie nicht für Werbung. Den Zugriff kannst du jederzeit widerrufen.

| | Google Kalender | Outlook / Microsoft 365 |
|---|---|---|
| Eigener Kalender «Study Hub» | ✓ | ✓ |
| Termine mit Titel im Planer, ändern und löschen | ✓ | ✓ |
| Änderungen kommen zurück | ✓ | ✓ |
| Status | Testphase | wird freigeschaltet |

Die Google-Verbindung ist noch in der Testphase: Google zeigt beim ersten Verbinden einen Hinweis, dass die App noch nicht überprüft ist. Wer lieber nichts verbindet, exportiert den Plan als `.ics`-Datei.
Einrichten für eine eigene Installation: [docs/CALENDAR_SETUP.md](docs/CALENDAR_SETUP.md).

<br>

## Hausaufgaben

<img src="docs/images/desktop-homework-menu.jpg" alt="Hausaufgaben nach Fälligkeit gruppiert, mit geöffnetem Menü">

Gruppiert nach **Überfällig, Heute, Morgen, Diese Woche, Später** – jeweils mit der gesamten Zeit pro Gruppe. Jede Zeile zeigt nur kontextrelevante Infos (kein doppeltes Datum unter Heute/Morgen, kompakte Fachkürzel und Dauer rechts). Was noch kein Datum hat, wartet im **Eingang**. Abhaken und **Fokus** bleiben direkt erreichbar; alles Weitere liegt im ⋯-Menü oder per Rechtsklick.

- Schnell erfassen mit normalen Worten: *«FR Übungen bis Freitag ca. 30 min»* setzt Modul, Datum und Aufwand; erweiterte Felder wie Wiederholung, Teilaufgaben und Priorität liegen aufgeräumt unter **Weitere Optionen**.
- Datum aus dem Stundenplan: Study Hub schlägt «Nächste FR-Lektion» oder «Nächster Schultag» vor.
- Schritte direkt in der Liste hinzufügen, ohne Dialog. Ist der letzte erledigt, bietet Study Hub an, die Aufgabe abzuhaken.
- Wiederkehrende Aufgaben und Aufwandschätzung.
- Mehrere auswählen und gemeinsam abhaken, verschieben oder löschen – immer mit Rückgängig.

<br>

## Prüfungen, Notizen und Module

<table>
  <tr>
    <td width="50%"><img src="docs/images/desktop-exams.jpg" alt="Prüfungen mit Countdown"></td>
    <td width="50%"><img src="docs/images/desktop-note.jpg" alt="Eine Notiz mit Verknüpfungen"></td>
  </tr>
  <tr>
    <td><b>Prüfungen</b> mit kompakter Vorschau der nächsten Prüfung (Countdown, visueller Lernfortschrittsbalken und aufklappbare Details für Stoffnotiz, Aufgaben und Notizen) sowie Note nach Schweizer Skala und Schnitt pro Modul. Beim Erfassen bleiben Uhrzeit und Stoffnotiz optional einklappbar.</td>
    <td><b>Notizen</b> in einer ruhigen chronologischen Liste mit angehefteten Favoriten, Fachkürzeln und dezenter Zusammenfassung am Fussende. Im Editor mit Live-Vorschau, <code>[[Verknüpfungen]]</code>, Rückverweisen, Fotos, PDFs sowie Schreiben, Lesen und Quelltext.</td>
  </tr>
</table>

**Module** bündeln pro Fach alles an einem Ort: Notizen, Hausaufgaben, Prüfungen, Links, Themen, Dateien und eine Übersichtsnotiz. Mehrere **Programme** (z. B. Lehre und BM) bekommen je eine eigene Farbe.

<br>

## Fokus und Suche

<table>
  <tr>
    <td width="50%"><img src="docs/images/desktop-focus.jpg" alt="Fokus-Timer"></td>
    <td width="50%"><img src="docs/images/desktop-search.jpg" alt="Suche über alles"></td>
  </tr>
  <tr>
    <td><b>Fokus</b> – Timer mit frei wählbaren Runden, verknüpft mit der Aufgabe, an der du arbeitest. Läuft auf allen Geräten weiter.</td>
    <td><b>Suche</b> – <kbd>/</kbd> oder <kbd>Alt</kbd>&nbsp;<kbd>K</kbd> findet Aufgaben, Notizen, Module, Einstellungen und Befehle.</td>
  </tr>
</table>

<br>

## Auf dem Handy

<img src="docs/images/phone-row.jpg" alt="Study Hub auf dem Handy: Heute, Kalender, Hausaufgaben und Schnellaktionen">

Ein eigener Handy-Modus mit transluzentem Dock, einer zentralen `+`-Schnellerfassung und ruhigen Ansichten für den Daumen. **Heute** zeigt oben freie Zeit, offene Aufgaben und die nächste Prüfung, gefolgt von *Als Nächstes* und den Bereichen Aufgaben, Ablauf und Demnächst. Der **Kalender** bietet einen kompakten Kopf mit Tag-, Wochen-, Monats- und Agenda-Ansicht sowie feinen Linien für freie Zeit. Hausaufgaben wischst du nach rechts zum Abhaken und nach links auf morgen. Die Zurück-Taste schliesst Dialoge, statt die Seite zu verlassen. Als App installierbar (PWA).

<br>

## Am Bildschirmrand: die Desktop-App für Windows

<img src="docs/images/app-states.jpg" alt="Die vier Zustände der Desktop-App: Notch, Kurzansicht, aufgeklappt und Panel">

Seit Version 1.4 **ruhiger und klarer**: grössere Schrift, kräftigere Kontraste, Abschnitte in abgerundeten Blöcken und runde Kapsel-Knöpfe. Kurzansicht, aufgeklappte Ansicht und Panel haben mehr Platz.

Im Ruhezustand bleibt nur eine kleine **Notch** am oberen Bildschirmrand – sie verdeckt nichts, Klicks daneben gehen an das Fenster darunter, und sie zeigt den Fortschritt einer laufenden Fokusrunde. Mit der Maus darüber erscheint die **Kurzansicht**, ein Klick öffnet den **Tag auf einen Blick**, und das **Panel** zeigt Timer, Tag und Aufgaben nebeneinander. Ein Klick daneben klappt alles wieder zu, nach ein paar Sekunden ohne Maus wird sie wieder zur Notch, und bei Videos oder Spielen im Vollbild tritt sie zur Seite. Sie startet mit Windows, ohne den Fokus zu nehmen. Form (Notch oder Insel), Grösse, Position und Bildschirm, Farben, Umriss, Animation und was in jedem Zustand erscheint, lassen sich einstellen.

Sie ist ein weiteres Gerät deines Kontos: gleiche Daten, gleicher Timer, Erinnerungen vor Lernzeiten und am Abend vor einer Prüfung. Updates kommen von selbst und werden nur installiert, wenn ihre Prüfsumme stimmt.

[**Für Windows herunterladen**](https://github.com/EliasAslan/StudyHub/releases/latest) · Windows 10 und 11 · etwa 2 MB

<br>

## Hell und dunkel

<img src="docs/images/dark.jpg" alt="Study Hub im dunklen Design">

Hell, dunkel oder wie das System, mit mehreren Akzentfarben und zwei Layouts (*Zen* und *Klassisch*). Mit der Tastatur bedienbar und automatisch auf Barrierefreiheit geprüft.

<br>

## Deine Daten

- **Lokal zuerst.** Alles wird zuerst auf deinem Gerät gespeichert und funktioniert ohne Internet.
- **Sync, wenn du willst.** Mit einem Konto werden Geräte abgeglichen – Website, Handy und Desktop-App.
- **Backups.** Als `.json` für Textdaten oder als `.zip` inklusive aller angehängten PDFs und Fotos (Dateien bleiben lokal und werden nicht über die Cloud synchronisiert); dazu automatische Wiederherstellungspunkte.
- **Sicher gespeichert.** Ungültige Daten oder Uhrzeiten werden beim Speichern abgefangen, egal ob sie aus einem Dialog, vom Ziehen, vom Assistenten oder von der Desktop-App kommen.
- **Kalender anderer Dienste.** Google Kalender gleicht in beide Richtungen ab; Outlook folgt. Was übertragen wird, stellst du selbst ein.
- **KI-Assistent (optional).** Liest und ändert deine Einträge, Google-Termine und Einstellungen auf Zuruf („Trag meine Mathe-Prüfung nächsten Freitag ein“), mit Bestätigung vor grösseren Änderungen und Rückgängig. Läuft mit FreeLLMAPI (freie Modelle), Ollama, OpenRouter, Gemini, ChatGPT (OpenAI), Claude, Groq, NVIDIA oder jeder OpenAI-kompatiblen Schnittstelle, auch mit mehreren Zugängen gleichzeitig; das Modell wählst du im Chat. Die API-Schlüssel liegen verschlüsselt auf dem Gerät. Standardmässig aus.
- **In Claude nutzen (optional).** Verbinde dein Konto mit Claude und frag dort nach deinen Einträgen, ohne API-Schlüssel. Du wählst «Nur lesen» oder «Lesen und schreiben». ChatGPT und Gemini gehen, soweit Abo und Land es zulassen.

<br>

## Für Entwickler

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Unit-Tests (Vitest)
npm run test:e2e   # End-to-End-Tests (Playwright)
```

Svelte 5 und Vite, ohne eigenes Backend; Sync über Neon. Die Desktop-App ist eine Tauri-2-App in [`desktop/companion`](desktop/companion) und nutzt denselben Code wie die Website.
Aufbau, Datenmodell, Sync und Tests stehen in der [technischen Dokumentation](docs/DEVELOPMENT.md), die Kalender-Verbindung in [docs/CALENDAR_SETUP.md](docs/CALENDAR_SETUP.md). Was sich geändert hat: [Website](CHANGELOG.md) · [Desktop-App](desktop/companion/CHANGELOG.md) · auch in der App unter Einstellungen › «Was ist neu».

<br>

## Rechtliches

- [Datenschutzerklärung](https://em-vs-study-hub.vercel.app/datenschutz.html) · [Nutzungsbedingungen](https://em-vs-study-hub.vercel.app/nutzungsbedingungen.html)
- Study Hub ist ein privates, nicht kommerzielles Projekt. Es steht in keiner Verbindung zu Google LLC oder Microsoft Corporation und wird von ihnen weder unterstützt noch geprüft.
- Google und Google Kalender sind Marken von Google LLC. Microsoft, Outlook und Microsoft 365 sind Marken der Microsoft Corporation. Windows ist eine Marke der Microsoft Corporation. Alle Namen werden nur verwendet, um die Kompatibilität zu beschreiben.
- Die Nutzung von Daten aus Google-APIs hält sich an die [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), einschliesslich der Anforderungen zur eingeschränkten Nutzung (Limited Use).
- Die Screenshots zeigen erfundene Beispieldaten.

<br>

<div align="center">
<sub>Gebaut für den Alltag in Schule und Lehre · <a href="https://em-vs-study-hub.vercel.app">em-vs-study-hub.vercel.app</a></sub>
</div>
