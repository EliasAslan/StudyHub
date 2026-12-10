<div align="center">

<img src="docs/images/logo.png" width="72" height="72" alt="">

# Study Hub

**Dein Schulalltag an einem ruhigen Ort.**<br>
Hausaufgaben, Prüfungen, Stundenplan, Notizen und Lernzeit – mit einem Vorschlag, was jetzt dran ist.

[**Im Browser öffnen**](https://em-vs-study-hub.vercel.app) &nbsp;·&nbsp;
[**Für Windows herunterladen**](https://github.com/EliasAslan/StudyHub/releases/latest) &nbsp;·&nbsp;
[Technische Doku](docs/DEVELOPMENT.md) · [Produktüberblick](docs/PRODUCT.md) · [Philosophie](docs/PHILOSOPHY.md) · [Architektur](docs/ARCHITECTURE.md) · [Agent Guide](AGENTS.md)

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

<br>

## Heute

<img src="docs/images/desktop-today.jpg" alt="Die Seite Heute mit Vorschlag, Tagesablauf und Demnächst">

**Als Nächstes** schlägt genau eine Aufgabe vor und begründet sie – «Seit gestern überfällig · Passt in die 96 Min bis Mathematik». Mit einem Klick startest du eine Fokusrunde, hakst sie ab oder wählst etwas anderes.<br>
**Tagesablauf** zeigt Lektionen, Prüfungen, geplante Lernzeit und die freien Lücken dazwischen. Eine Lücke anklicken plant dort Lernzeit.<br>
**Demnächst** zeigt die nächsten sieben Tage mit freier Zeit und nur das, was eine Entscheidung braucht: Prüfungen ohne Lernzeit, grosse Aufgaben ohne Plan, volle Tage.

<br>

## Kalender

<img src="docs/images/desktop-week.jpg" alt="Wochenplaner mit Lektionen, Hausaufgaben und Lernzeiten">

Der Stundenplan im Hintergrund, darüber Prüfungen, fällige Hausaufgaben und deine Lernzeiten. Jede Art sieht überall gleich aus: **Lektionen** ruhig in der Farbe des Moduls, **Prüfungen** rot, **Hausaufgaben** orange, **Lernzeit** in deiner Akzentfarbe. Lernzeit verschiebst du per Ziehen im 15-Minuten-Raster.

<table>
  <tr>
    <td width="50%"><img src="docs/images/desktop-month.jpg" alt="Monatsansicht mit Einträgen"></td>
    <td width="50%"><img src="docs/images/desktop-day.jpg" alt="Tagesansicht mit Wochenleiste"></td>
  </tr>
  <tr>
    <td><b>Monat</b> – alle Einträge auf einen Blick, ein Klick öffnet den Tag.</td>
    <td><b>Tag</b> – die Woche als Leiste oben, auf dem Handy mit Wischen.</td>
  </tr>
</table>

Dazu eine Agenda für die nächsten 14 Tage, Export als `.ics` und auf Wunsch ein Spiegel in Google oder Outlook.

<br>

## Hausaufgaben

<img src="docs/images/desktop-homework-menu.jpg" alt="Hausaufgaben nach Fälligkeit gruppiert, mit geöffnetem Menü">

Gruppiert nach **Überfällig, Heute, Morgen, Diese Woche, Später** – jeweils mit der Zeit, die alles zusammen braucht. Pro Zeile bleibt nur das Wichtigste sichtbar: abhaken und **Fokus** starten. Alles andere liegt im ⋯-Menü: Lernzeit einplanen, auf morgen legen, verschieben, wichtig markieren.

- Schnell erfassen mit normalen Worten: *«Aufsatz fr M294 45min»* setzt Datum, Modul und Aufwand.
- Teilaufgaben, wiederkehrende Aufgaben und Aufwandschätzung.
- Mehrere auswählen und gemeinsam abhaken, verschieben oder löschen – immer mit Rückgängig.

<br>

## Prüfungen, Notizen und Module

<table>
  <tr>
    <td width="50%"><img src="docs/images/desktop-exams.jpg" alt="Prüfungen mit Countdown"></td>
    <td width="50%"><img src="docs/images/desktop-note.jpg" alt="Eine Notiz mit Verknüpfungen"></td>
  </tr>
  <tr>
    <td><b>Prüfungen</b> mit Countdown, Lernzeit-Plan und Note (Schweizer Skala).</td>
    <td><b>Notizen</b> in Markdown, mit <code>[[Verknüpfungen]]</code>, Rückverweisen, Fotos und PDFs.</td>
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

Ein eigener Handy-Modus mit Dock, Schnellaktionen in der Mitte und Ansichten, die für den Daumen gebaut sind. Hausaufgaben wischst du nach rechts zum Abhaken und nach links auf morgen. Die Zurück-Taste schliesst Dialoge, statt die Seite zu verlassen. Als App installierbar (PWA).

<br>

## Am Bildschirmrand: die Desktop-App für Windows

<img src="docs/images/app-states.jpg" alt="Die vier Zustände der Desktop-App: Leiste, Kurzansicht, aufgeklappt und Panel">

Im Ruhezustand bleibt nur eine kleine **Notch** am oberen Bildschirmrand – sie verdeckt nichts, Klicks daneben gehen an das Fenster darunter, und sie zeigt den Fortschritt einer laufenden Fokusrunde. Mit der Maus darüber erscheint die **Kurzansicht**, ein Klick öffnet den **Tag auf einen Blick**, und das **Panel** zeigt Timer, Tag und Aufgaben nebeneinander. Ein Klick daneben klappt alles wieder zu, nach ein paar Sekunden ohne Maus wird sie wieder zur Notch, und bei Videos oder Spielen im Vollbild tritt sie zur Seite. Sie startet mit Windows, ohne den Fokus zu nehmen. Form (Notch oder Insel), Grösse, Position und Bildschirm, Farben, Umriss, Animation und was in jedem Zustand erscheint, lassen sich einstellen.

Sie ist ein weiteres Gerät deines Study Hub Kontos: gleiche Daten, gleicher Timer, Erinnerungen vor Lernzeiten und am Abend vor einer Prüfung.

[**Für Windows herunterladen**](https://github.com/EliasAslan/StudyHub/releases/latest) · Windows 10 und 11 · etwa 2 MB

<br>

## Hell und dunkel

<img src="docs/images/dark.jpg" alt="Study Hub im dunklen Design">

Hell, dunkel oder wie das System, mit mehreren Akzentfarben und zwei Layouts (*Zen* und *Klassisch*). Mit der Tastatur bedienbar und automatisch auf Barrierefreiheit geprüft.

<br>

## Deine Daten

- **Lokal zuerst.** Alles wird zuerst auf deinem Gerät gespeichert und funktioniert ohne Internet.
- **Sync, wenn du willst.** Mit einem Konto werden Geräte abgeglichen – Website, Handy und Desktop-App.
- **Backups.** Als `.json` oder als `.zip` mit allen Dateien; dazu automatische Wiederherstellungspunkte.
- **Kalender anderer Dienste** (Google, Outlook) lassen sich verbinden; belegte Zeiten erscheinen im Tagesablauf.
- **KI-Assistent (optional).** Liest und ändert deine Einträge auf Zuruf („Trag meine Mathe-Prüfung nächsten Freitag ein“), mit Bestätigung vor grösseren Änderungen und Rückgängig. Läuft mit FreeLLMAPI (freie Modelle), Ollama, OpenRouter, Gemini, OpenAI oder jeder OpenAI-kompatiblen Schnittstelle. Der API-Schlüssel bleibt verschlüsselt auf dem Gerät. Standardmässig aus.

<br>

## Für Entwickler

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Unit-Tests (Vitest)
npm run test:e2e   # End-to-End-Tests (Playwright)
```

Svelte 5 und Vite, ohne eigenes Backend; Sync über Neon. Die Desktop-App ist eine Tauri-2-App in [`desktop/companion`](desktop/companion) und nutzt denselben Code wie die Website.
Aufbau, Datenmodell, Sync, Tests und Versionsgeschichte stehen in der [technischen Dokumentation](docs/DEVELOPMENT.md). Agenten finden die Projektregeln in [`AGENTS.md`](AGENTS.md) und die Produkt- und Architekturgrundlagen unter [`docs/`](docs/).

<br>

<div align="center">
<sub>Gebaut für den Alltag in Schule und Lehre · <a href="https://em-vs-study-hub.vercel.app">em-vs-study-hub.vercel.app</a></sub>
</div>
