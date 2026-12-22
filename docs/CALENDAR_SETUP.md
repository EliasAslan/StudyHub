# Kalender-Abgleich einrichten (Google und Outlook)

Study Hub legt beim Verbinden einen eigenen Kalender «Study Hub» an. Dort hält es Lernzeiten,
Prüfungen und Fristen der nächsten zwei Monate aktuell. Belegte Zeiten aus den anderen Kalendern
liest es zurück und zeigt sie im Wochenplaner, ohne Titel. Alles läuft im Browser ohne eigenen
Server (`src/lib/services/calendarSync/`).

Damit «Verbinden» erscheint, braucht die Webseite einmalig je eine **App-Kennung** (Client-ID) von
Google und Microsoft. Eine Client-ID ist nicht geheim und steht ohnehin im ausgelieferten
JavaScript. Ein Client-Secret wird nicht gebraucht.

## Google Kalender

1. In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt anlegen, zum
   Beispiel «Study Hub».
2. **APIs & Services → Library**: die **Google Calendar API** aktivieren.
3. **Google Auth Platform → Branding** (früher «OAuth consent screen») ausfüllen:
   - App-Name «Study Hub» und Support-E-Mail
   - **Audience: External**
4. **Data Access → Add or remove scopes**: diese vier Scopes hinzufügen:
   - `https://www.googleapis.com/auth/calendar.app.created` (eigener Kalender «Study Hub»)
   - `https://www.googleapis.com/auth/calendar.events` (Termine aller Kalender mit Titel, Erinnerungen und Gästen lesen, anlegen, ändern, löschen)
   - `https://www.googleapis.com/auth/calendar.freebusy` (Rückfall, falls Termine nicht freigegeben)
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly` (Kalender auflisten und ein-/ausblenden; vorhandenen Kalender «Study Hub» wiederfinden, statt einen zweiten anzulegen)
5. **Audience → Test users**: die Google-Konten aller Nutzer eintragen (bis 100).
   - Solange die App im Testmodus ist, können sich nur diese Konten verbinden.
   - Google zeigt ihnen beim ersten Mal den Hinweis «Google hat diese App nicht überprüft». Mit
     «Weiter» geht es trotzdem.
   - Für alle Konten ohne Liste: unter Audience **Publish app** und Googles Prüfung durchlaufen.
6. **Clients → Create client**: Typ **Web application**.
   - **Authorized JavaScript origins**:
     - `https://em-vs-study-hub.vercel.app`
     - `http://localhost:5173` (lokale Entwicklung)
   - **Authorized redirect URIs** (die Antwortseite der Anmeldung):
     - `https://em-vs-study-hub.vercel.app/oauth-callback.html`
     - `http://localhost:5173/oauth-callback.html` (lokale Entwicklung)
7. Die Client-ID (`…apps.googleusercontent.com`) kopieren.

## Outlook / Microsoft 365

1. Im [Microsoft Entra admin center](https://entra.microsoft.com/) unter **App registrations → New
   registration**:
   - Name «Study Hub»
   - **Supported account types**: «Accounts in any organizational directory and personal Microsoft
     accounts»
2. **Redirect URI**: Plattform **Single-page application (SPA)**:
   - `https://em-vs-study-hub.vercel.app/oauth-callback.html`
   - unter **Authentication** zusätzlich `http://localhost:5173/oauth-callback.html`
3. **API permissions**: Microsoft Graph → Delegated → `Calendars.ReadWrite`. Dazu kommt
   `offline_access` (wird automatisch angefragt).
4. Die **Application (client) ID** von der Übersichtsseite kopieren.

Schul- oder Firmenkonten: Manche Organisationen erlauben Benutzern nicht, Apps selbst zuzustimmen.
Dann muss die IT die App einmal freigeben («Admin consent»). Private Outlook.com-Konten gehen immer.

## Kennungen eintragen

In Vercel unter **Project → Settings → Environment Variables** (Production und Preview):

```
VITE_GOOGLE_CLIENT_ID=123456789-abc….apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-…
VITE_MS_CLIENT_ID=00000000-0000-0000-0000-000000000000
```

`GOOGLE_CLIENT_SECRET` hat bewusst kein `VITE_` davor: Es bleibt auf dem Server (Funktion
`api/google-token.js`) und landet nie im Browser. Ohne Secret funktioniert Google weiter, aber die
Anmeldung hält dann nur eine Stunde.

Danach neu deployen: Vite baut die Werte beim Build ein. Lokal stehen dieselben Zeilen in
`.env.local`; diese Datei wird nicht eingecheckt.

## Verhalten

- **Abgleich**: nach Änderungen in Study Hub (8 s Verzögerung), beim Start der Seite und mit
  «Jetzt abgleichen».
- **Outlook** erneuert die Anmeldung selbst (Refresh-Token, verschlüsselt im Browser).
- **Google** erneuert die Anmeldung mit gesetztem `GOOGLE_CLIENT_SECRET` selbst (Refresh-Token,
  verschlüsselt im Browser). Im Testmodus der Google-App läuft ein Refresh-Token nach 7 Tagen ab:
  dann neu verbinden, oder unter Audience «Publish app».
- **Trennen** lässt die Einträge im Kalender «Study Hub» stehen.
- **Trennen und Einträge löschen** entfernt sie.
- Die Verbindung gilt pro Gerät und Browser.
