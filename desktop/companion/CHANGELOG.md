# Study Hub für Windows: Änderungen

Jede Version hat einen Abschnitt `## X.Y.Z` mit dem Datum darunter (`_TT.MM.JJJJ_`). Der Release-Workflow
(`.github/workflows/companion.yml`) setzt den Abschnitt der getaggten Version als Text des
GitHub-Releases ein.

## 1.4.3

_24.12.2026_

- **Normale Termine:** Termine, die du im Kalender der Webseite einträgst, heissen in Kurzansicht, Tagesablauf
  und Erinnerung jetzt «Termin» statt «Lernzeit». Sie haben keinen Knopf «Starten» und stehen nicht in der
  Auswahl des Timers.
- **Termine bearbeiten:** Ein Klick auf einen Termin öffnet ein eigenes Fenster mit Uhrzeit, Ort und
  Beschreibung.

## 1.4.2

_24.12.2026_

- **Stundenplan pro Quartal:** Hast du auf der Webseite Quartale angelegt, zeigen Tagesablauf und
  Kurzansicht nur die Lektionen des Quartals, das heute gilt. Der Wechsel geschieht von selbst.
- **Uhrzeiten im 24-Stunden-Format:** Beim Planen einer Lernzeit gibst du die Zeit immer als 14:30 ein,
  egal in welcher Sprache Windows läuft.

## 1.4.1

_22.12.2026_

- **Abgleich bleibt nicht mehr hängen:** Gelöschte und geänderte Hausaufgaben konnten zusammen den
  Abgleich mit der Cloud blockieren. Das ist behoben, wartende Änderungen werden nachgeholt.
- **Neues App-Symbol:** Die App trägt jetzt dasselbe Symbol mit Doktorhut wie die Webseite, auch in der
  Kurzansicht und beim Anmelden.

## 1.4.0

_14.12.2026_

- **Besser lesbar:** Grössere Schrift und kräftigere Grautöne. Nebentexte wie Fach, Datum oder
  «Seit gestern überfällig» sind jetzt auf jedem Hintergrund klar zu lesen, im dunklen wie im hellen
  Aussehen.
- **Mehr Platz:** Kurzansicht, ausgeklappte Ansicht und Panel sind grösser, mit mehr Abstand zwischen
  den Bereichen. Nichts klebt mehr aneinander.
- **Neues Design im Apple-Stil:** Abschnitte liegen in abgerundeten Blöcken, Knöpfe sind runde
  Kapseln, die Ecken weicher, die Überschriften grösser.
- **Grosse Ansicht (Panel):** Der Timer steht in einer eigenen Seitenleiste, Checkliste, Tagesablauf,
  Demnächst und Aufgaben in klaren Blöcken. Das Panel ist breiter und passt sich kleineren
  Bildschirmen an, statt unter die Taskleiste zu ragen.
- **Kurzansicht beim Darüberfahren:** Grössere Schrift, ein Pfeil zeigt, dass ein Klick mehr öffnet,
  und die ganze Zeile hellt sich unter der Maus auf. Sie erscheint mit einer weichen Bewegung. Läuft
  der Timer, sind Pause und Stop grosse runde Knöpfe; eine freie Runde heisst jetzt «Freie Runde».

## 1.3.4

_14.12.2026_

- **Was ist neu:** In den Einstellungen zeigt «Was ist neu» alle Versionen der Desktop-App und der
  Webseite; neuere App-Versionen sind als «neu verfügbar» markiert.

## 1.3.3

_14.12.2026_

- **Sichere Updates:** Ein Update wird nur noch installiert, wenn seine Prüfsumme stimmt. Fehlt sie,
  sagt die App das und verweist auf die Download-Seite.
- **Schneller Hausaufgaben eintragen:** Im Schnell-Eintrag erscheint ein Häkchen-Knopf zum Speichern.
- **Termine öffnen:** In der ausgeklappten Ansicht öffnet ein Klick auf Prüfung oder Hausaufgabe im
  Tagesablauf die passende Seite in Study Hub; Lernzeit planen geht jetzt auch für Hausaufgaben.
- **Einstellungen:** Position und Grösse ändern sich schon beim Ziehen der Regler; die Vorschau lässt
  sich anklicken; Tastatur-Fokus ist überall sichtbar.
- Ohne Cloud-Anmeldung startet die App ruhiger, und die Pause nach der Fokuszeit richtet sich nach
  deinen Fokus-Einstellungen.

## 1.3.2

_07.12.2026_

- **Fokuszeit direkt beenden:** Die Pill hat neben Pause/Weiter einen Stop-Knopf.
- In der ausgeklappten Ansicht steht neben „Pausieren“ jetzt „Beenden“; die Fokusminuten bis dahin
  zählen trotzdem, und eine kurze Meldung sagt, wie viele es waren.
- „Fokus öffnen“ in der ausgeklappten Ansicht hat nichts gemacht; der Knopf heisst jetzt „Panel“
  und öffnet das grosse Panel.

## 1.3.1

_07.12.2026_

- **Besserer Fokus-Timer:** Eine Runde endet pünktlich, auch wenn das Fenster versteckt ist.
- **Ruhezustand zählt nicht als Fokus:** Geht der PC schlafen, hält der Timer an genau diesem
  Moment an und sagt es dir.
- **Passende Pause zuerst:** Nach jeder vierten Runde wird die lange Pause vorgeschlagen; beide
  Pausen zeigen ihre Minuten, dazu „Ohne Pause weiter“.
- Klare Anzeige (Runde geschafft, Pause vorbei, pausiert), Countdown mit „Nicht starten“ vor
  einem automatischen Start und die Zahl der geschafften Runden.

## 1.3.0

_07.12.2026_

- **Updates direkt in der App:** Einstellungen → Updates zeigt neue Versionen mit Beschreibung.
  Ein Klick lädt, prüft und installiert das Update; die App startet danach neu.
- Anzeige wie bei Steam: Grösse, geladen, auf Festplatte geschrieben, Download-Geschwindigkeit,
  Restzeit und Fortschritt.
- Der Download wird mit der Prüfsumme von GitHub verglichen; ein beschädigtes Update wird nicht
  installiert.
- Die App sucht beim Start und alle sechs Stunden nach Updates (abschaltbar).
- Wichtig: Von 1.2.4 oder älter einmal von Hand installieren, danach geht es mit dem Knopf.

## 1.2.4

_07.12.2026_

- Die Rechtsklick-Menüs teilt sich die App jetzt mit der Webseite, die dieselben Menüs und
  Hover-Aktionen bekommen hat.
- Kleine Korrekturen an den Mausaktionen in der Aufgabenliste.

## 1.2.3

_07.12.2026_

- **Mehr mit der Maus:** Beim Darüberfahren zeigt eine Aufgabe schnelle Knöpfe (morgen,
  wichtig, mehr).
- Rechtsklick öffnet ein Menü: erledigen, verschieben, planen, im Browser öffnen oder löschen
  (mit Rückgängig).
- Doppelklick öffnet die Aufgabe auf der Webseite; Tooltips zeigen den ganzen Titel.

## 1.2.2

_07.12.2026_

- Die Desktop-App behält ihr eigenes Farbschema. Das Design der Webseite überschreibt es nicht
  mehr.

## 1.2.1

_04.12.2026_

- Heller Modus mit sichtbarem Rand, damit die App auch auf hellen Hintergründen klar abgesetzt
  ist.
- Prüfungen: die nächste Prüfung zuerst, ein einfacheres Formular mit Notizen zur Vorbereitung.

## 1.2.0

_03.12.2026_

- **Notch oder Insel:** zwei Formen in mehreren Grössen, mit Rand, Hintergrund und Akzentfarbe;
  dunkel, OLED-Schwarz oder hell.
- Animationen Minimal, Sanft und Lebendig.
- Neue Einstellungen nach Kategorien (Verhalten, Position, Aussehen, Animation, Inhalt, Konto &
  App) mit Live-Vorschau; wählbar, was in Notch, Pill und ausgeklappter Ansicht steht.
- Mehrere Bildschirme, Position links, Mitte oder rechts; nach Ruhezustand oder Bildschirmwechsel
  wieder richtig platziert.
- Tray-Menü (öffnen, Panel, Einstellungen, Browser, ausblenden, beenden); startet, ohne den Fokus
  zu stehlen; ein zweiter Start öffnet die laufende App.

## 1.1.1

_02.12.2026_

- Die Notch sitzt immer oben, frei von den Fenster-Knöpfen.
- Fokus-Timer überarbeitet; Heute passt auf grosse Monitore.

## 1.1.0

_02.12.2026_

- **Notch am oberen Bildschirmrand** mit Pill, ausgeklappter Ansicht und grossem Panel.
- Blendet sich über Vollbild-Apps aus; die Notch bleibt auf dunklen Fenstern sichtbar.

## 1.0.0

_02.12.2026_

- Erste Version der Study-Hub-App für Windows: Heute auf einen Blick mit nächstem Schritt,
  Tagesablauf und den kommenden Tagen, mit demselben Konto wie die Webseite.
