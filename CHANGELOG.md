# Study Hub (Webseite): Änderungen

Jede Version hat einen Abschnitt `## X.Y.Z` mit dem Datum darunter (`_TT.MM.JJJJ_`), das Neueste
oben. Was auf `main` landet, ist nach ein paar Minuten live (Vercel); eine neue Version hier legt beim Push
automatisch eine GitHub-Release `vX.Y.Z` mit diesem Abschnitt an. Die Versionsnummer steht auch in
`package.json`.
Die Desktop-App hat ihren eigenen Changelog: [desktop/companion/CHANGELOG.md](desktop/companion/CHANGELOG.md).

## 2.26.0

_01.01.2027_

- **Neues Handy-Layout:** Ruhigere Seiten ohne überladene Kartenränder, abgestimmte Oberflächenfarben in Hell und Dunkel und grössere Tippflächen (mindestens 44 px) in Navigation, Filtern, Kalender und Checklisten.
- **Überarbeitete Navigationsleiste & Schnellaktionen:** Die untere Leiste unterstützt jetzt ein schwebendes Dock oder eine angedockte Leiste über die volle Breite. Der mittlere +-Knopf öffnet ein aufgeräumtes Erfassen-Menü ohne doppelte Suche.
- **Heute auf dem Handy:** «Als Nächstes» steht wieder klar im Mittelpunkt, begleitet von einer dezenten Tagesbilanz («erledigt / fokussiert»), einem Zeitfilter («≤ 15′ / 30′ / 60′») unter «Andere wählen» und feinen Tabs statt schwerer Kästchen.
- **Wischgesten & flüssigere Physik:** Auf dem Handy wischst du direkt zwischen den Bereichen auf Heute sowie zwischen Hausaufgaben und Prüfungen. Untere Menüs und Wischzeilen folgen dem Finger mit weichem Widerstand, reagieren auf schnelle Wischbewegungen und geben dezentes haptisches Feedback.
- **Prüfungen:** Die Vorbereitung der nächsten Prüfung zeigt neu einzelne Lernblöcke (erledigt vs. geplant) statt nur einer dünnen Linie.
- **Gerätespezifische Handy-Einstellungen:** Unter Einstellungen → Darstellung → Handy-Layout wählst du für jedes Gerät getrennt Navigationsleiste (Schwebend / Angedockt), Listen-Dichte (Normal / Kompakt), Kalender-Startansicht und «Ruhiges Heute».

## 2.25.0

_31.12.2026_

- **Ruhigere Hauptseiten:** Heute, Hausaufgaben, Prüfungen und Notizen wurden entschlackt, damit das Wichtigste sofort ins Auge fällt.
- **Heute:** Die empfohlene Aufgabe aus «Als Nächstes» erscheint nicht mehr doppelt in der Liste darunter. Freie Zeit im Tagesablauf zeigt feine Linien statt grosser Kästchen, und beim Erststart geht es direkt mit einer Aufgabe los (mit Beispiel-Vorschau auf dem Desktop).
- **Hausaufgaben:** Kontextabhängige Zeilen ohne doppeltes Datum unter Heute und Morgen, kompakte Fachkürzel, ruhigere Filterleiste und einklappbare «Weitere Optionen» (Wiederholen, Teilaufgaben, Wichtig) beim Erfassen.
- **Prüfungen:** Kompakte Vorschau der nächsten Prüfung mit Lernfortschrittsbalken und aufklappbaren Details (Stoffnotiz, Aufgaben, Notizen). Beim Erfassen liegen Uhrzeit, Dauer und Vorbereitung kompakt unter «Uhrzeit & Vorbereitung».
- **Notizen:** Eine ruhige chronologische Liste mit angehefteten Favoriten, Fachkürzeln und dezenter Fusszeile statt doppelter Kartenbänder.
- **Kalender & Handy:** Keine doppelte Fristen-Liste in der Kalender-Seitenleiste, Mini-Kalender in Monat und Jahr ausgeblendet, ruhigere Zoom-Leiste. Auf dem Handy wurde der doppelte +-Knopf im Kalender entfernt, der Kopfbereich stark komprimiert und die untere Leiste verfeinert.
- **Einstellungen:** Klarer Hinweis im Cloud-Bereich, dass PDFs und Fotos im ZIP-Backup liegen, sowie ehrlicher Status bei E-Mail-Erinnerungen mit Link zu den Browser-Benachrichtigungen unter Lernen.

## 2.24.1

_27.12.2026_

- **Handy, Termin durch Ziehen erstellen:** Tippe im Zeitraster auf eine freie Stelle und zieh den markierten
  Bereich nach unten, bis die Dauer stimmt. Oder halte kurz gedrückt und zieh direkt los. Beim Loslassen
  öffnet sich das Formular mit Beginn und Ende. Das geht in der Wochen- und in der Tagesansicht; bisher
  bewegte sich dabei nur die Seite.

## 2.24.0

_27.12.2026_

- **Neu, Seite «Konto»:** Unter Einstellungen, Konto, verwaltest du dein Study-Hub-Konto an einem Ort.
- **Passwort vergessen, jetzt vollständig:** Der Link in der E-Mail öffnet eine Seite, auf der du ein neues
  Passwort wählst. Bisher fehlte sie, und der Link führte ins Leere. Ist ein Link abgelaufen, forderst du
  dort gleich einen neuen an.
- **Passwort ändern:** Mit dem bisherigen Passwort, auf Wunsch werden andere Geräte dabei abgemeldet.
- **Name:** Gib deinem Konto einen Namen. Angemeldet wird weiter mit der E-Mail.
- **Geräte abmelden:** Alle anderen Geräte auf einmal oder nur dieses.
- **Konto löschen:** Löscht nach Eingabe deines Passworts alles, was von dir in der Cloud liegt, und trennt
  verbundene KI-Apps. Die Daten auf deinem Gerät bleiben. Lässt der Anmeldedienst das Löschen des Logins
  nicht zu, sagt dir Study Hub das vorher.
- **E-Mail ändern:** Study Hub fragt den Anmeldedienst, ob es geht. Zurzeit bietet er es laut seiner
  Anleitung nicht an; dann steht das dort, statt dass es scheitert.
- «Daten & Konto» in den Einstellungen heisst jetzt «Daten & Cloud».

## 2.23.0

_27.12.2026_

- **Behoben, leeres Feld über jeder Seite:** Seit dem letzten Update lag über allen Seiten ein leerer,
  gestrichelter Kasten. Er ist weg.
- **Eigene Farben:** Unter Einstellungen, Darstellung, wählst du jetzt eine beliebige Akzentfarbe. Study Hub
  passt sie so an, dass Text darauf in Hell und Dunkel gut lesbar bleibt.
- **Fachfarben an einem Ort:** Alle Fächer mit ihrer Farbe stehen untereinander und lassen sich direkt
  ändern. Fächer ohne eigene Farbe bekommen automatisch verschiedene. Heute, Kalender und Module zeigen
  überall dieselbe Farbe.
- **Schriftgrösse:** Klein, Normal oder Gross, gilt für dieses Gerät.
- **Kalender, Lektionen anklicken:** Ein Klick auf eine Lektion zeigt Zimmer, offene Hausaufgaben und die
  nächste Prüfung des Fachs. Von dort erfasst du eine Hausaufgabe, die schon auf die nächste Lektion
  gesetzt ist. Das geht in beiden Kalendern und am Handy.
- **Kalender, übersichtlicher:** Viele Einträge ohne Uhrzeit werden zu «+4 weitere» zusammengefasst und
  klappen auf Wunsch auf. Überschneidungen machen nur noch die betroffenen Einträge schmaler, nicht den
  ganzen Tag. Die aktuelle Uhrzeit steht am Rand.
- **Kalender, Zoom mit Knöpfen:** Neben Ctrl und Mausrad gibt es Minus, Plus und einen Klick zurück auf 100 %.
- **Handy, neue Wochenansicht:** Die ganze Woche auf einen Blick als farbiges Zeitraster. Tippe auf einen Eintrag,
  einen Tag oder eine freie Stunde, wische zur nächsten Woche, ändere die Höhe mit zwei Fingern. Die Liste
  gibt es weiterhin.
- **Handy, Bedienung:** «Mehr» zeigt alle Bereiche als grosse Kacheln, die untere Leiste ist nicht mehr
  durchsichtig, und im Monat wechselst du ebenfalls durch Wischen.
- **Tablet:** Der Kalender hat einen eigenen Platz in der unteren Leiste.
- **Ruhigere Seiten:** Alle Hauptseiten beginnen an derselben Kante, und lange Titel im Kalender werden sauber gekürzt.

## 2.22.0

_27.12.2026_

- **Study Hub in Claude nutzen:** Verbinde dein Konto unter Einstellungen, KI-Assistent, mit Claude. Dann
  fragst du dort nach Hausaufgaben, Prüfungen, Stundenplan oder Notizen. Das läuft über dein normales
  Claude-Abo, ohne API-Schlüssel, und nach dem Verbinden auch am Handy.
- **Du wählst den Zugriff:** «Nur lesen» oder «Lesen und schreiben». In den Einstellungen siehst du jede
  verbundene App, stellst den Zugriff um oder trennst sie.
- **Vorsicht beim Ändern:** Bevor etwas gelöscht oder eine Notiz überschrieben wird, soll die App dich
  fragen. Beim ersten Versuch ändert Study Hub deshalb noch nichts.
- **ChatGPT und Gemini:** Dieselbe Adresse ist auch dafür vorbereitet. ChatGPT erlaubt es nur mit
  bestimmten Abos und mit Pro nur zum Lesen, Gemini bisher nur in den USA.

## 2.21.0

_24.12.2026_

- **Normale Termine:** Beim Erstellen im Kalender gibt es jetzt neben Lernzeit, Hausaufgabe und Prüfung den
  Punkt «Termin», zum Beispiel für Zahnarzt, Training oder Geburtstage. Das geht in beiden Kalendern, auf dem
  Handy und auch ohne Google-Kalender.
- **Mit Ort und Beschreibung:** Ein Termin hat eine Uhrzeit oder gilt ganztägig. Er lässt sich verschieben,
  verlängern und löschen wie die anderen Einträge und wird mit deinem Konto abgeglichen.
- **Keine Lernzeit:** Termine sind grün, zählen nicht als Lernzeit und werden nicht als Aufgabe vorgeschlagen.
  Die Zeit gilt aber als belegt. Im neuen Kalender kannst du Termine einzeln ausblenden.
- **Mit Google verbunden:** Neue Termine gehen wie bisher in deinen Google-Kalender. Unter «Kalender» kannst du
  jetzt auch «Study Hub» wählen.

## 2.20.0

_24.12.2026_

- **Mehrere KI-Zugänge auf einmal:** Unter Einstellungen, KI-Assistent, kannst du jetzt beliebige Anbieter
  gleichzeitig einrichten, auch mehrere Schlüssel vom selben Anbieter. Deine bisherigen Zugänge und Schlüssel bleiben.
- **Modell direkt im Chat wählen:** Unter dem Textfeld steht das Modell. Ein Tipp darauf zeigt alle Modelle deiner
  Zugänge, mit Suche und den zuletzt verwendeten. Unter jeder Antwort steht, welches Modell sie geschrieben hat.
- **Automatisch weiter:** Ist ein Schlüssel aufgebraucht oder ein Anbieter überlastet, springt ein zweiter Zugang
  desselben Anbieters ein. Mit der Auswahl «Automatisch» wechselt Study Hub durch alle deine Zugänge.

## 2.19.0

_24.12.2026_

- **Der KI-Chat bleibt erhalten:** Du kannst die Seite wechseln oder die App schliessen, der Chat ist danach
  noch da. Unter «Verlauf» findest du frühere Chats. Sie liegen nur auf diesem Gerät.
- **Die KI arbeitet im Hintergrund weiter:** Gehst du während einer Antwort auf eine andere Seite, läuft sie
  weiter und meldet sich, wenn sie fertig ist oder dein OK braucht.
- **Termine aus Google und Outlook:** Die KI sieht jetzt die Termine deiner verbundenen Kalender. In Google
  kann sie Termine eintragen, ändern, löschen und Einladungen beantworten, in Outlook Titel und Zeit
  ändern und löschen. Vor jeder Änderung und jedem Löschen fragt sie dich.
- **Die KI bedient fast die ganze App:** Neu sind Tagesliste, Stundenplan-Zeiträume, Prüfungsthemen, Favoriten,
  Einstellungen wie Design und Planungszeit, der Fokus-Timer, Abgleich, Backup und das Öffnen von Seiten.
- **PDF lesen:** Die KI liest PDF-Dateien, die an einer Notiz oder einem Modul hängen.
- **Zuverlässiger mit NVIDIA, Groq und anderen:** Ist ein Anbieter kurz überlastet, versucht es die KI von selbst
  noch einmal. Kleine Formfehler der Modelle werden verstanden, und Antworten erscheinen mit Listen und Fettschrift.
- **Google-Termine verschieben:** Beim Ändern eines Google-Termins konnten andere Google-Termine kurz aus dem
  Kalender verschwinden. Das ist behoben.

## 2.18.1

_24.12.2026_

- **Verschieben im neuen Kalender:** Wer einen Eintrag schnell zog und sofort losliess, konnte ihn auf
  langsamen Geräten etwas zu früh ablegen. Jetzt landet er genau dort, wo du loslässt.

## 2.18.0

_24.12.2026_

- **Drei neue KI-Anbieter:** Claude, Groq und NVIDIA stehen jetzt unter Einstellungen, KI-Assistent, zur
  Wahl. Du brauchst jeweils einen eigenen API-Schlüssel; er liegt verschlüsselt auf deinem Gerät.
- **ChatGPT leichter zu finden:** Der Eintrag «OpenAI» heisst jetzt «ChatGPT (OpenAI)» und nutzt das
  Modell gpt-6-luna. OpenAI schaltet das bisherige gpt-4o-mini am 14.01.2027 ab; wer es eingestellt
  hat, wechselt von selbst. Auch hier brauchst du einen API-Schlüssel, ein ChatGPT-Abo genügt nicht.
- **NVIDIA läuft über den Study-Hub-Server:** NVIDIA nimmt keine Anfragen direkt aus dem Browser an. Study Hub
  leitet sie deshalb samt Schlüssel weiter und speichert nichts davon.
- **Klarere KI-Fehlermeldungen:** Abgeschaltete Modelle, ein leeres Guthaben bei Claude und zu lange
  Anfragen bei Groq werden jetzt richtig benannt.

## 2.17.0

_23.12.2026_

- **Stundenplan pro Quartal:** Unter Einstellungen, Stundenplan & Kalender, legst du vier Quartale mit
  Beginn und Ende an. Jedes hat seine eigene Woche mit Fach, Lehrperson, Raum und Zeiten und gilt an
  seinen Tagen von selbst; frühere bleiben erhalten. Eine Woche lässt sich ins nächste Quartal
  übernehmen. Ohne Quartale bleibt alles wie bisher.
- **Sechs Looks:** Stein, Papier, Nebel, Wald, Pflaume und Tinte, je hell und dunkel, mit Vorschau unter
  Darstellung. Im dunklen Design liegt die Seitenleiste jetzt sichtbar vor der Seite.
- **Fokus im Vollbild:** Wähle eine Umgebung (Wasser, Wellen, Blätter, Lichtpunkte oder keine) und
  unabhängig davon den Timer (Ring, Ziffern, Welle, Quadrat, Balken, Fläche). Knöpfe blenden sich aus,
  solange du arbeitest. Mit «Bewegung reduzieren» steht das Bild still.
- **Notizen:** Eine neue Notiz ist ein leeres Blatt, du schreibst sofort. Ohne eigenen Titel gilt die
  erste Zeile. Eine Notiz kann zu einer Prüfung oder Hausaufgabe gehören und ist dort direkt verlinkt.
- **Prüfungen:** Du siehst, wie viel du schon gelernt und noch eingeplant hast.
- **Neuer Kalender:** Monate schiebst du seitlich weiter, mit Touchpad, Finger, Maus oder Pfeiltasten.
  Lieber senkrecht? Das stellst du bei der Kalender-Ansicht ein. Das Jahr hat einen eigenen Knopf.
- **Google-Termine:** Einladungen beantwortest du mit Ja, Vielleicht oder Nein. Ort, Beschreibung, Gäste
  und Wiederholung gibst du gleich beim Erfassen an.
- **Uhrzeiten** stehen überall im 24-Stunden-Format, egal in welcher Sprache der Browser läuft.
- **Behoben:** Dateien an ein Modul anhängen ging nicht. Im senkrechten Monat sprang die Ansicht beim
  Scrollen zurück. Links auf ein Datum öffneten manchmal die falsche Woche.

## 2.16.2

_22.12.2026_

- **Neuer Kalender im schmalen Fenster:** Neben einem zweiten Fenster (halber Bildschirm) blieb der
  Kalender leer und die Seitenleiste lag darüber. Jetzt füllt er das Fenster, und die Seitenleiste
  öffnet sich über den Menü-Knopf oben links.

## 2.16.1

_22.12.2026_

- **«24 h» auch im neuen Kalender:** In Woche und Tag wechselst du oben rechts zwischen dem ganzen Tag
  (00–24 Uhr) und deinen eingestellten Zeiten. Liegt etwas früher oder später, reicht die Ansicht so
  weit. Die Wahl gilt für beide Kalender und bleibt gespeichert.

## 2.16.0

_22.12.2026_

- **Neuer Kalender mit eigener Seitenleiste:** Jahr, Monat, Woche und Tag gehen ineinander über. Links
  stehen Monatsübersicht, Filter und die nächsten Fristen, unten wechselst du zwischen «Study» und
  «Kalender». Lieber wie bisher? Unter Einstellungen, Stundenplan & Kalender, stellst du auf «Klassisch»
  um. Beide zeigen dieselben Einträge, und im klassischen Kalender bleibt alles, wie es war.
- **Im neuen Kalender:** Einträge verschieben, oben und unten in der Länge ziehen, neue Zeiten nach
  oben oder unten aufziehen, mit Entf löschen und alles rückgängig machen. Ctrl und Mausrad (oder + und −)
  macht die Stunden grösser oder kleiner, genau dort, wo der Zeiger steht. Einträge ohne Uhrzeit stehen
  oben und lassen sich in den Tag ziehen.
- **Speichern in der Cloud:** Wenn du eine Hausaufgabe gelöscht und eine andere geändert hast, konnte der
  Abgleich dauerhaft hängen bleiben. Das ist behoben, wartende Änderungen werden nachgeholt.
- **Einstellungen:** «Darstellung» ist in klare Blöcke geteilt. Für die Seitenleiste gibt es neu die
  Farben Sand, Salbei und Himmel, mit Vorschau in der echten Farbe. Der Stundenplan ist besser lesbar.
- **Fokus:** Weniger doppelter Text um den Timer. Eine Rundenlänge aus den Einstellungen, zum Beispiel
  50 Minuten, steht jetzt auch auf der Seite Fokus im Feld.
- **Suche:** Von «Prüfungen» aus zu einer Hausaufgabe springen (und umgekehrt) landet jetzt immer am
  richtigen Ort.

## 2.15.0

_22.12.2026_

- **Termine in einer Zeile eintragen:** Die Schnellerfassung im Kalender versteht jetzt Tag, Zeit, Dauer
  und Fach im Titel, zum Beispiel «Mathe lernen FR 14–16 Uhr». Die Felder darunter füllen sich selbst, und
  was du von Hand wählst, gilt. Mit verbundenem Google geht das auch bei «Termin».
- **Erkanntes steht im Eingabefeld:** Bei Hausaufgaben und Prüfungen wird «FR» direkt im Feld zu
  «Freitag». Ein Klick darauf zeigt andere Bedeutungen, die Rücktaste macht wieder Text daraus. «Fällig»
  zeigt immer das Datum, das gespeichert wird.
- **Neuer Kalender:** Der Kalender nutzt das ganze Fenster. Ein Wisch auf dem Touchpad ist genau ein
  Schritt, der Zoom läuft weich, und Prüfungen lassen sich in der Länge ziehen. Ein Klick auf eine
  Lernzeit zeigt zuerst eine Schnellansicht mit Erledigt, Fokus, Bearbeiten und Löschen; Entf löscht wie
  bisher. «Ganzen Tag zeigen» steht jetzt oben als «24 h».
- **Heute:** Hausaufgaben stehen in einer eigenen Liste, geordnet nach überfällig, heute, nächste Tage und
  heute erledigt. Die Checkliste mit deinen eigenen Punkten steht darunter.
- **Notizen:** «Weiterschreiben» zeigt die letzten Notizen, der Filter nach Modul ist ein Klick, und
  «Ablenkungsfrei» (Ctrl Shift F) blendet alles ausser dem Text aus.
- **Seitenleiste:** Farbe wählbar. Ist sie ausgeblendet, öffnet sie sich am linken Rand. Mit Wischen oder
  Ctrl und Mausrad wechselst du das Programm.
- **Einstellungen:** Aus «Kalender verbinden» kommst du mit einem Klick in dieselbe Woche zurück. Die
  Timer-Einstellungen sind neu geordnet und auch auf der Seite Fokus zu finden.
- **Neues Aussehen:** ruhigere Farben und die Schrift IBM Plex. Klassisch nutzt das ganze Fenster mit
  dichteren Zeilen, bei Zen verschwindet die Leiste ganz.

## 2.14.1

_21.12.2026_

- **Titel von Google-Terminen immer sichtbar:** In der Wochen- und Tagesansicht stand bei kurzen oder
  schmalen Google- und Outlook-Terminen oft nur «15:00–16:00 · Google», der Titel fehlte. Jetzt steht
  der Titel fett ganz oben (bei Bedarf auf zwei Zeilen), darunter die Zeit. Der Kalendername erscheint
  nur noch, wenn der Termin gross genug ist. Auf dem Handy steht die Zeit vor dem Kalendernamen.

## 2.14.0

_21.12.2026_

- **Alle Google-Kalender in Study Hub:** Study Hub zeigt jetzt nicht nur deinen Hauptkalender, sondern
  alle Kalender deines Google-Kontos, auch geteilte und abonnierte wie Feiertage. Jeder Termin hat die
  Farbe seines Kalenders (oder die Farbe, die du ihm in Google gegeben hast).
- **Kalender ein- und ausblenden:** Rechts in der Kalender-Seitenleiste stehen unter «Meine Kalender»
  und «Weitere Kalender» alle Kalender mit Häkchen, wie bei Google. Ein Klick blendet die Termine dieses
  Kalenders aus oder wieder ein. Am Anfang gilt, was in Google angehakt ist. Die Liste gibt es auch in
  den Einstellungen unter «Kalender verbinden».
- **Termine wie in Google bearbeiten:** Ein Klick auf einen Google-Termin zeigt jetzt Kalender, Farbe,
  Beschäftigt/Verfügbar, Sichtbarkeit, Ort, Beschreibung, Erinnerungen und Gäste. Du kannst
  Erinnerungen hinzufügen und ändern (zum Beispiel «1 Stunde vorher», als Benachrichtigung oder E-Mail,
  bei ganztägigen Terminen «Am Vortag um 09:00»), den Termin in einen anderen Kalender verschieben und
  Gäste per E-Mail einladen oder entfernen. Bei jedem Gast steht, ob er zugesagt, abgesagt, «vielleicht»
  oder noch nicht geantwortet hat. Ob Google die Gäste per E-Mail informiert, wählst du beim Speichern.
- **Neuer Termin direkt in Google:** Im Schnell-Erfassen gibt es neben Lernzeit, Hausaufgabe und
  Prüfung jetzt «Termin», sobald Google verbunden ist. Dort wählst du den Kalender und die Erinnerung;
  «Mehr Optionen» öffnet alle Felder samt Gästen.
- **Erinnerungen für Study-Hub-Einträge:** In den Einstellungen unter «Kalender verbinden» stellst du
  für Lernzeiten, Prüfungen und Fristen ein, wann Google bzw. Outlook dich erinnert (zum Beispiel
  10 Minuten vorher, 1 Tag vor einer Prüfung oder am Vortag um 09:00 für Fristen).
- **Feiertage und andere nur lesbare Kalender** lassen sich ansehen, aber nicht ändern oder löschen.

## 2.13.6

_21.12.2026_

- **Termin mit Entf löschen:** Klickst du im Kalender auf einen Termin und drückst dann Entf (oder die
  Rücktaste), wird er gelöscht. Das gilt für Lernzeiten, Hausaufgaben und Prüfungen, mit «Rückgängig» im
  Hinweis unten. Ein Termin aus Google oder Outlook fragt zuerst «Wirklich löschen?», ein zweites Entf
  löscht ihn dann dort. In einem Textfeld löscht Entf wie gewohnt nur Text.
- **Lernzeit bearbeiten:** Beim Öffnen einer bestehenden Lernzeit springt der Cursor nicht mehr in das
  Titelfeld, damit Entf gleich funktioniert. Zum Umbenennen ins Feld klicken.
- **Tastaturkürzel:** Die Hilfe (Taste ?) führt Entf jetzt unter «Im Kalender» auf.
- **Behoben:** Beim Löschen einer Hausaufgabe oder Prüfung aus der Kurzansicht im Kalender fehlte der
  Hinweis mit «Rückgängig».

## 2.13.5

_21.12.2026_

- **Ganzen Tag zeigen:** Unten in der Wochen- und Tagesansicht gibt es neben «Wochenende zeigen» jetzt
  «Ganzen Tag zeigen». Damit siehst du den Tag von 00:00 bis 24:00 und kannst nach oben und unten
  scrollen; der Kalender springt dabei zu deinem üblichen Tagesbeginn. «Nur meine Zeiten zeigen»
  schaltet zurück auf die eingestellten Zeiten. Study Hub merkt sich die Wahl.

## 2.13.4

_21.12.2026_

- **Neuen Termin auch nach oben ziehen:** In der Wochen- und Tagesansicht konnte man einen neuen
  Termin mit gedrückter linker Maustaste nur nach unten aufziehen. Jetzt geht es in beide Richtungen:
  Der angeklickte Zeitpunkt bleibt fest, nach unten verschiebst du das Ende, nach oben den Anfang.

## 2.13.3

_21.12.2026_

- **Kein doppelter Kalender «Study Hub» mehr:** Beim erneuten Verbinden mit Google (auf einem anderen
  Gerät, in einem anderen Browser oder nach dem Trennen) hat Study Hub jedes Mal einen neuen Kalender
  «Study Hub» angelegt. Jetzt sucht es zuerst den vorhandenen und nutzt ihn weiter. Doppelte
  «Study Hub»-Kalender aus früheren Verbindungen räumt es beim nächsten Verbinden auf, sodass nur einer
  bleibt. Dafür fragt Google einmal neu nach der Erlaubnis, deine Kalenderliste zu sehen.
- **Trennen und neu verbinden:** Study Hub merkt sich den Kalender auch nach dem Trennen.

## 2.13.2

_20.12.2026_

- **Google Kalender verbinden:** Die Meldung «Google-Anmeldung abgebrochen» kam, obwohl das
  Google-Fenster noch offen war. Googles Anmeldeseiten trennen das Fenster von Study Hub, und Study Hub
  hielt es dann für geschlossen. Die Anmeldung läuft jetzt über eine eigene Antwortseite, die das
  Ergebnis auch ohne diese Verbindung zurückgibt. Dasselbe gilt für Outlook.
- **Klarere Meldungen:** Blockiert der Browser das Anmeldefenster, steht das jetzt so da, mit dem
  Hinweis, Pop-ups für die Seite zu erlauben.

## 2.13.1

_15.12.2026_

- **Datenschutz und Nutzungsbedingungen verlinkt:** Beide Seiten sind jetzt in der App erreichbar,
  unten in der Übersicht der Einstellungen, beim Anmelden und beim Erstellen eines Kontos sowie bei
  der Kalender-Verbindung. Sie öffnen sich in einem neuen Tab.
- **Kalender-Verbindung:** Der Hinweis unter Google und Outlook stimmt wieder: Verschiebst oder löschst
  du einen Eintrag im Kalender «Study Hub», übernimmt Study Hub das beim nächsten Abgleich.

## 2.13.0

_15.12.2026_

- **Kalender: Schnellansicht:** Ein Klick auf eine Hausaufgabe oder Prüfung öffnet eine kleine Karte
  direkt daneben (auf dem Handy von unten) mit Datum, Schritten und den wichtigsten Aktionen:
  Erledigt, Fokus, Lernzeit planen, Bearbeiten, Verschieben und Löschen mit «Rückgängig».
- **Kalender: Ziehen in Woche und Tag:** Hausaufgaben und Prüfungen lassen sich auch in der Wochen- und
  Tagesansicht auf einen anderen Tag ziehen (oder mit Alt+Pfeil verschieben), mit Konflikt-Hinweis und
  «Rückgängig». Lektionen bleiben fest.
- **Kalender: Zoom:** Mit «+» und «−» (oder den Tasten) wird die Zeitachse grösser oder kleiner; der Wert
  bleibt gespeichert.
- **Kalender auf dem Handy:** Startet jetzt in der Agenda. Überfällige Aufgaben stehen oben, jede Aufgabe
  lässt sich mit einem Tipp abhaken.
- **Notizen: Live-Vorschau:** Beim Schreiben wird Markdown direkt formatiert (Überschriften, fett, Listen,
  Zitate, Code). Die Zeichen erscheinen nur in der Zeile, in der man gerade schreibt. Kästchen lassen sich
  im Text abhaken. Neu gibt es drei Ansichten: Schreiben, Lesen und Quelltext (reines Markdown).
- **Hausaufgaben: Schritte direkt hinzufügen:** In der aufgeklappten Schrittliste (oder über «Schritt
  hinzufügen» im Menü) kommt ein neuer Schritt ohne Dialog dazu. Ist der letzte Schritt erledigt, bietet
  Study Hub an, die Aufgabe abzuhaken.
- **Prüfungen: Noten pro Modul:** Unter «Vorbei» steht der Schnitt pro Modul und wie viele Prüfungen
  noch keine Note haben.
- **Einstellungen:** Die Übersicht hat jetzt dieselbe Reihenfolge und dieselben Namen wie die
  Navigation links.
- **Kleine Handys:** «Fokus starten» liegt auch auf dem iPhone SE über der Leiste, und der Kopf einer
  Notiz bricht nicht mehr unschön um.

## 2.12.0

_14.12.2026_

- **Kalender in der Hauptnavigation:** Der Kalender steht jetzt oben bei Heute, Hausaufgaben und
  Prüfungen; die Notizen sind unter «Werkzeuge» gerutscht. Die Seitenleiste im Kalender lässt sich am
  linken Rand breiter oder schmaler ziehen (auch mit den Pfeiltasten, Doppelklick stellt sie zurück).
- **Konflikte beim Verschieben:** Wer im Monat eine Prüfung auf einen Tag mit einer anderen Prüfung
  zieht, bekommt das im Hinweis gesagt; bei Lernzeiten steht dort eine Überschneidung. «Rückgängig»
  bleibt. Auch im Prüfungs-Dialog erscheint ein Hinweis, wenn am selben Tag schon eine Prüfung ist.
- **Datum aus dem Stundenplan:** Hausaufgaben und Prüfungen schlagen «Nächste FR-Lektion» und «Nächster
  Schultag» vor. Übernommen wird ein Vorschlag erst, wenn man ihn antippt.
- **Satz-Eingabe genauer:** «FR Übungen bis Freitag ca. 30 min» wird zu Modul FR, Freitag und 30 Minuten;
  Wörter wie «ca.», «etwa» oder «ungefähr» landen nicht mehr im Titel. Ein im Titel getipptes Datum
  gewinnt jetzt auch dann, wenn der Dialog aus einem Kalendertag geöffnet wurde.
- **Eingang:** Hausaufgaben ohne Datum stehen in der Gruppe «Eingang · ohne Datum» und lassen sich später
  einplanen.
- **Sicherer speichern:** Ungültige Daten oder Uhrzeiten werden beim Speichern abgefangen, egal ob sie
  aus einem Dialog, vom Ziehen, vom Assistenten oder vom Widget kommen.
- **Notizen:** Favoriten mit dem Stern (gelten auf diesem Gerät), zuerst in der Liste und mit eigenem
  Filter. Der Lesemodus zeigt nur noch den Text, ohne Typ-, Modul- und Themenfelder.
- **Fokus auf dem Handy:** Der Ring ist kleiner, «Fokus starten» ist ohne Scrollen sichtbar.

## 2.11.2

_14.12.2026_

- **Monat: Einträge auf einen anderen Tag ziehen:** Hausaufgaben, Prüfungen und Lernzeiten lassen sich
  in der Monatsansicht mit der Maus auf einen anderen Tag ziehen. Der Zieltag wird dabei markiert, danach
  kann man es mit «Rückgängig» zurücknehmen. Ein normaler Klick auf einen Tag öffnet weiterhin «Schnell
  erfassen».

## 2.11.1

_14.12.2026_

- **Kein «Ansicht nicht geladen» mehr nach Updates:** War die Seite schon offen, während eine neue
  Version erschien, fand sie beim Wechsel auf eine andere Seite deren alte Dateien nicht mehr. Jetzt
  übernimmt Study Hub das Update beim nächsten Seitenwechsel von selbst, und fehlt doch einmal eine
  Datei, lädt die Seite einmal automatisch neu.
- **Fehlerkarte hilft weiter:** Klappt das Laden wirklich nicht (z. B. ohne Internet), bietet die Karte
  jetzt «Neu laden» statt «Zu Heute».

## 2.11.0

_14.12.2026_

- **Kalender aufgeräumt (Teil 1 von 3):** Oben gibt es nur noch eine Leiste mit Vor/Zurück, Heute,
  Zeitraum, Ansicht und «Erfassen». Die Seite ist in allen Ansichten gleich breit und nutzt den ganzen
  Platz.
- **Kalender füllt das Fenster:** Die Seite scrollt nicht mehr. Woche und Tag passen ihr Zeitraster
  der Fensterhöhe an, der ganze Schultag ist auf einen Blick sichtbar.
- **Neue Seitenleiste rechts:** Sie enthält einen Mini-Monat zum Springen, den gewählten Tag mit seinen
  Einträgen und «Nächste Fristen». Ganz unten stehen die Kalender-Verbindung und der Export. Die Leiste
  lässt sich mit dem Knopf oben ausblenden, auf schmalen Fenstern verschwindet sie von selbst.
- **Keine Doppelungen mehr:** Die Fristen stehen nicht mehr unter jeder Ansicht und die Agenda zeigt
  ihre Einträge nicht mehr zweimal. Die Pfeile ohne Funktion in der Agenda sind weg.
- **Monat:** Alle Spalten sind gleich breit, die Wochen teilen sich die Höhe, pro Tag sind bis zu drei
  Einträge zu sehen.
- **Wochenende:** Die Tagesleiste blendet das Wochenende jetzt aus, wenn es auch die Woche tut.
- **Schnell erfassen wie bei Google Kalender:** Ein Klick ins Raster öffnet direkt daneben eine kleine
  Karte für eine Stunde. Wer mit der Maus zieht, legt die Länge gleich mit fest. Titel tippen, Art
  wählen (Lernzeit, Hausaufgabe, Prüfung), optional Fach und Zeit anpassen, Enter speichert. Solange die
  Karte offen ist, zeigt der Kalender den neuen Eintrag schon als Platzhalter. «Mehr Optionen» öffnet den
  vollen Dialog mit allem, was schon eingetippt ist. Im Monat reicht ein Klick auf einen Tag.
- **Bessere Auswahllisten beim Schnell erfassen:** Beginn und Ende wählt man aus einer eigenen Liste in
  Viertelstunden, beim Ende steht die Dauer gleich daneben. Das Fach kommt mit seiner Farbe, das Datum
  mit einem kleinen Kalender.
- **Farben nach Fach (Teil 2 von 3):** Lektionen, Lernzeiten und Prüfungen tragen jetzt die Farbe ihres
  Fachs, in Woche, Tag und Monat genauso wie in der Seitenleiste und bei den Modulen. Fächer ohne eigene
  Farbe bekommen automatisch eine aus einer festen Palette. Prüfungen sind kräftiger eingefärbt.
- **Ruhigerer Wochenplaner:** Die Legende unten ist weg. Statt «X h verplant» zeigt jeder Tag einen
  schmalen Balken und wie viel Zeit noch frei ist. Feine Linien markieren die halben Stunden.
- **Länge ziehen (Teil 3 von 3):** Am unteren Rand einer Lernzeit zieht man sie länger oder kürzer, in
  Viertelstunden. Mit Alt + Shift + Pfeil hoch/runter geht das auch per Tastatur. Rückgängig ist möglich.
- **Tastenkürzel im Kalender:** T springt zu heute, D, W, M und A wechseln zu Tag, Woche, Monat und
  Agenda, J und K (oder die Pfeiltasten) blättern zurück und weiter, C öffnet «Schnell erfassen». Die
  Kürzel stehen auch in der Hilfe unter ?.

## 2.10.1

_14.12.2026_

- **Google Kalender bleibt angemeldet:** Nach dem einmaligen Verbinden erneuert Study Hub die
  Google-Anmeldung jetzt still im Hintergrund. Kein Anmelde-Fenster mehr bei jedem Abgleich und auch
  nicht nach dem Neuladen der Seite. Nach dem Update einmal neu mit Google verbinden.

## 2.10.0

_14.12.2026_

- **Google Kalender in beide Richtungen:** Termine aus deinem Google-Kalender erscheinen im Planer
  jetzt mit ihrem Titel statt nur als «Belegt», ganztägige oben beim Tag.
- **Google-Termine bearbeiten:** Ein Klick auf so einen Termin öffnet ihn. Titel, Tag und Uhrzeit
  lassen sich ändern, oder er wird gelöscht. Die Änderung landet direkt in Google.
- **Löschen und Verschieben kommen zurück:** Wird ein Eintrag im Kalender «Study Hub» bei Google
  gelöscht oder verschoben, übernimmt Study Hub das beim nächsten Abgleich (alle paar Minuten und
  beim Zurückkehren zur Seite). Eine Änderung in Study Hub, die noch nicht abgeglichen ist, gewinnt.
- Die Google-Anmeldung hält jetzt auch nach einem Neuladen der Seite (bis zu einer Stunde).
- Beim ersten Abgleich fragt Google einmal neu nach Zugriff auf deine Termine.

## 2.9.3

_14.12.2026_

- **Dialoge:** Ein mit der Tastatur geöffneter Dialog schliesst wieder mit einem einzigen Esc. Bisher
  lag der Fokus auf dem Schliessen-Knopf, und das erste Esc blendete nur dessen Hinweis aus.
- **Layout «Klassisch»:** Bei eingeklappter Sidebar lassen sich die Symbole (auch Einstellungen)
  wieder anklicken. Die Seite lag darüber.
- Die automatischen Browser-Tests laufen wieder durch.

## 2.9.2

_14.12.2026_

- **Daten & Konto:** Die Karte «Datensicherheit» sieht jetzt aus wie die anderen Karten: Titel in
  gleicher Grösse und Höhe, «Aktualisieren» bündig rechts und keine Lücke mehr zwischen Titel und
  erstem Eintrag.

## 2.9.1

_14.12.2026_

- **Einstellungen › Desktop-App:** Die Seite hat wieder die Einstellungs-Leiste (auf dem Handy den
  Zurück-Link zu den Einstellungen).
- **Daten & Konto:** Der Abschnitt «Datensicherheit» hat wieder sauberen Innenabstand und die
  gleiche Schrift wie die übrigen Karten.
- **GitHub:** Die Releases der Desktop-App heissen jetzt «Study Hub (Desktop-App) X.Y.Z» und zeigen
  Datum und Text aus ihrem aktuellen Changelog.

## 2.9.0

_14.12.2026_

- **Kalender verbinden:** In den Einstellungen unter «Stundenplan & Kalender» haben Google Kalender
  und Outlook je eine eigene Karte. Sie zeigt Status, letzten Abgleich, Einträge im Kalender und
  gelesene Termine. Was übertragen wird (Lernzeiten, Prüfungen, Fristen), schaltest du direkt dort.
  Das Verbinden selbst wird erst noch freigeschaltet.
- **Kalender-Seite:** Oben steht, ob und wann zuletzt abgeglichen wurde, mit Knopf zum Abgleichen.
  Belegte Zeiten aus anderen Kalendern erscheinen schraffiert im Wochenplaner.
- **Export als Datei:** Zeitraum wählbar als 1 Tag, 1 Woche, 1 Monat, Halbes Jahr, 1 Jahr oder
  eigener Zeitraum von–bis.
- **Was ist neu:** Neue Seite in den Einstellungen mit allen Versionen der Webseite und der
  Desktop-App. Die Webseite hat jetzt Versionsnummern, und jede Version steht auch auf GitHub.
- Die Abschnitte «Planung» und «Ferien und freie Tage» haben wieder sauberen Innenabstand.

## 2.8.0

_11.12.2026_

- **Einheitliche Erfassen-Dialoge:** Hausaufgaben, Prüfungen, Module und Links werden in gleich
  aufgebauten Dialogen erfasst.
- **Smartes Schreiben verbessert:** Datumsangaben in normaler Sprache werden besser erkannt, und
  beim Tippen zeigen Hinweise, was Study Hub verstanden hat.
- Bedienung auf dem Handy und in der ganzen App vereinheitlicht.

## 2.7.0

_07.12.2026_

- **Rechtsklick-Menüs:** Einträge haben ein Kontextmenü und beim Darüberfahren schnelle Aktionen.
- **KI-Assistent:** Statt nur «nicht erreichbar» steht jetzt der Grund da, zum Beispiel eine
  blockierte Verbindung oder eine falsche Adresse.

## 2.6.1

_05.12.2026_

- Fehlermeldungen der KI-Anbieter bleiben erhalten; der Datenschutz-Hinweis ist klarer.
- Das Farbschema der Webseite überschreibt das Widget und die Desktop-App nicht mehr.

## 2.6.0

_04.12.2026_

- **KI-Assistent:** Mehrere Anbieter, verschlüsselt gespeicherte Schlüssel, und die KI kann auf alle
  Study-Hub-Daten zugreifen.
- **Prüfungen:** Die nächste Prüfung steht zuerst; einfacheres Formular mit Notizen zur Vorbereitung.

## 2.5.0

_02.12.2026_

- **Kalender mit Tagesansicht;** der Kalender passt auf Laptop und Handy.
- Korrekturen im Handy-Modus, ruhigere Hausaufgaben-Liste.
- Ein Seitentitel pro Seite, Farben je Art in der Seitenleiste.
- Download-Seite für die Windows-App.

## 2.4.0

_02.12.2026_

- **Heute zeigt den nächsten Schritt:** ein Vorschlag mit Begründung, dazu «Fokus starten»,
  «Erledigt», «Andere wählen» und «Nicht jetzt».
- **Tagesablauf und Demnächst:** Lektionen, Prüfungen, Lernzeiten und freie Lücken mit Jetzt-Linie;
  die nächsten sieben Tage zeigen nur, was eine Entscheidung braucht.
- **Handy-Modus** (pro Gerät): schwebende Leiste, Schnellaktionen, Wischen bei Hausaufgaben
  (rechts erledigt, links morgen).
- **Windows-App:** erste Version der Desktop-App.

## 2.3.0

_01.12.2026_

- **Lernzeiten planen:** geplante Arbeitszeit getrennt vom Abgabedatum; Hausaufgaben bekommen
  «Wichtig», eine Schätzung, Teilaufgaben und «Verschieben»; Prüfungen eine Uhrzeit und Dauer.
- **Wochenplaner im Kalender:** Stundenplan im Hintergrund, Lernzeiten ziehen, freie Zeit pro Tag,
  Konflikt-Warnungen, dazu Monats- und Agenda-Ansicht; freie Tage und Lernzeit-Fenster in den
  Einstellungen.
- **Fokus:** Timer-Längen, lange Pause und automatisches Weiterlaufen werden jetzt wirklich
  verwendet; drei Timer-Looks.
- **Schnell erfassen** liest Datum, Modul, Schätzung und «!» aus dem Titel.
- Widget direkt mit der Webseite verbunden, ohne Kopieren und Einfügen.

## 2.2.0

_30.11.2026_

- **Zwei Layouts:** Zen und Klassisch, pro Gerät wählbar.
- **Heute neu gestaltet:** Begrüssung, Sieben-Tage-Leiste, «Jetzt dran»-Karte mit Erledigen und
  «Auf morgen».
- **Neue Datumsauswahl** überall: «heute», «morgen» oder Schweizer Datum tippen, Kalender per Tastatur.
- **Farben:** neun Akzentfarben, ruhigere Grautöne, neu gezeichnete Icons; Menüs im macOS-Stil.
- **Einstellungen** als Seiten mit Übersicht; die Suche findet auch Einstellungen.
- Fehler beim Cloud-Abgleich behoben, damit keine Änderungen verloren gehen.
- Das Desktop-Widget (Seelen UI) wird zur Insel am Bildschirmrand.

## 2.1.4

_29.11.2026_

- **Eigene Farben** für Links und eine wählbare Akzentfarbe.
- **Fokus-Timer** mit Fortschrittsanzeige und klarerem Laufzustand.
- Erstes Desktop-Widget für Seelen UI mit Fokus und Aufgaben.

## 2.1.3

_22.11.2026_

- **Cloud mit Neon:** einfachere Anmeldung, Daten auf allen Geräten.
- **Heute-Checkliste:** heute erledigte Hausaufgaben bleiben sichtbar, ganze Zeilen anklickbar.
- Bessere Navigation, Fokus-Ansicht und Barrierefreiheit.

## 2.1.2

_16.11.2026_

- **Stundenplan bearbeiten:** schnell hinzufügen, Rückgängig und Hinweise bei Überschneidungen.
- Einklappbarer Fuss der Seitenleiste; Tastaturkürzel in den Einstellungen.

## 2.1.1

_11.11.2026_

- **Neues Design** für die ganze Seite: Heute, Formulare, Notizen, Module, Prüfungen, Kalender,
  Links, Fokus und Einstellungen; Löschen lässt sich rückgängig machen.
- **Notizen** mit eigenem Arbeitsbereich und Wiki-Links.
- Vollbild-Knopf, schnellere KI-Aktionen.
- Export eines Snapshots für Desktop-Widgets.

## 2.1.0

_08.11.2026_

- **Modul-Übersichten,** wiederkehrende Hausaufgaben und lokale KI.
- Module klappen automatisch ein.

## 2.0.0

_06.11.2026_

- **Komplett neu gebaut** mit Svelte: schneller, als App installierbar (PWA) und mit Cloud-Abgleich.
- **Erinnerungen** per E-Mail und eine Erinnerung ans Backup.
- **Pomodoro-Statistik** und Verlauf der Fokuszeiten.
- Neue Navigation auf dem Handy.

## 1.6.0

_02.11.2026_

- **Prüfungen:** zusammengeführte Abläufe und übersichtlichere Navigation.

## 1.5.0

_01.11.2026_

- **Pomodoro-Timer** für die ganze Seite und ein eigener Fokus-Raum.

## 1.4.0

_25.10.2026_

- **Wiederholen:** eine Warteschlange für Stoff, der wiederholt werden sollte.

## 1.3.0

_18.10.2026_

- **Navigation nach Wahl:** mehrere Layouts, auch nach Kontext; bessere Navigation auf dem Handy.
- Cloud-Abgleich in die Navigation integriert.

## 1.2.0

_15.10.2026_

- **PDF-Import mit lokaler KI:** Module aus einem PDF anlegen, im Hintergrund.
- Handy-Navigation mit Tabs und Seitenleiste mit Abzeichen.

## 1.1.0

_11.10.2026_

- **Cloud-Abgleich mit Supabase:** sicheres Hoch- und Herunterladen mit Prüfung.
- Statusverlauf und deutsche Fehlermeldungen beim Abgleich.

## 1.0.0

_08.10.2026_

- **Erste Version** von EMVs Study Hub.
