<script>
  import { onMount } from 'svelte';
  import { appState, updateSettings } from '../stores/app.js';
  import { widgetPrefs, persistedStore } from '../stores/viewPrefs.js';
  import { WIDGET_SECTIONS, normalizeWidgetDisplay, WIDGET_DISPLAY_DEFAULTS } from '../data/widgetSnapshot.js';
  import { currentWidgetSnapshot, copyWidgetSnapshot, downloadWidgetSnapshotJson, downloadWidgetSnapshotText } from '../services/widgetSnapshot.js';
  import { toast } from '../stores/toast.js';
  import Icon from '../components/Icon.svelte';
  import SettingsLayout from '../components/SettingsLayout.svelte';

  const LINKS = {
    site: 'https://seelen.io',
    docs: 'https://seelen.io/docs/widget-guidelines',
    store: 'https://apps.microsoft.com/detail/9p67c2d4t9fb',
    releases: 'https://github.com/eythaann/Seelen-UI/releases',
  };
  const FOLDER = '%APPDATA%\\com.seelen.seelen-ui\\widgets';
  const FILE = 'studyhub-widget.yml';

  const INSTALL_CMD = `$dl = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
$src = Get-ChildItem $dl -Filter 'studyhub-widget*.yml' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$dst = "$env:APPDATA\\com.seelen.seelen-ui\\widgets"
New-Item -ItemType Directory -Force $dst | Out-Null
Copy-Item $src.FullName "$dst\\${FILE}" -Force
Write-Host "Study Hub Widget installiert: $dst\\${FILE}"`;
  const CHECK_CMD = `Select-String -Path "$env:APPDATA\\com.seelen.seelen-ui\\widgets\\${FILE}" -Pattern 'version:' | Select-Object -First 1`;
  const REMOVE_CMD = `Remove-Item "$env:APPDATA\\com.seelen.seelen-ui\\widgets\\${FILE}"`;

  const SECTION_LABELS = {
    today: ['Heute', 'Was heute ansteht, zum Abhaken direkt im Widget'],
    deadlines: ['Demnächst', 'Die nächsten drei Fristen'],
    checklist: ['Checkliste', 'Abhaken im Widget und der Fortschritts-Ring'],
    exam: ['Nächste Prüfung', 'Titel und wie lange es noch geht'],
    focus: ['Fokus', 'Timer, Minuten heute und die gewählte Aufgabe'],
  };
  const ACCENTS = [
    { value: '#3987f6', label: 'Blau' },
    { value: '#6366f1', label: 'Indigo' },
    { value: '#8b5cf6', label: 'Violett' },
    { value: '#14b8a6', label: 'Türkis' },
    { value: '#22c55e', label: 'Grün' },
    { value: '#f59e0b', label: 'Orange' },
    { value: '#ec4899', label: 'Pink' },
    { value: '#a1a1aa', label: 'Grau' },
  ];

  // Which setup steps the user ticked off. Device-local, like the widget.
  const setup = persistedStore('studyhub_widget_setup', { seelen: false, downloaded: false, installed: false, enabled: false, connected: false });

  let version = null;
  let frame;
  let frameReady = false;
  let previewState = 'preview';
  let previewEdge = 'top';
  const PREVIEW_STATES = [
    ['docked', 'Balken'],
    ['compact', 'Kompakt'],
    ['preview', 'Vorschau'],
    ['expanded', 'Offen'],
  ];
  const PREVIEW_EDGES = [
    ['top', 'Oben'],
    ['bottom', 'Unten'],
    ['left', 'Links'],
    ['right', 'Rechts'],
  ];
  const PILL_PINS = [
    ['auto', 'Automatisch', 'Das Wichtigste: Timer, Prüfung bald, Fälliges, offene Punkte'],
    ['focus', 'Fokus-Timer', 'Immer die Zeit des Timers'],
    ['exam', 'Nächste Prüfung', 'Immer die nächste Prüfung und wie lange es noch geht'],
    ['tasks', 'Offene Aufgaben', 'Immer die Zahl offener Hausaufgaben und die Checkliste'],
  ];
  const KEYS = [
    [['Enter'], 'Begleiter öffnen oder schliessen'],
    [['↓', '↑'], 'eine Stufe grösser oder kleiner (auf der Pille)'],
    [['Esc'], 'eine Stufe zurück; auf der Pille: zum Balken einklappen'],
    [['F'], 'Fokus-Timer starten, pausieren, fortsetzen'],
    [['O'], 'Study Hub öffnen'],
    [['P'], 'offen anheften oder lösen'],
    [['H'], 'zum Balken einklappen'],
    [['M'], 'auf den nächsten Bildschirm (bei mehreren)'],
    [['Strg', 'V'], 'Daten einfügen'],
  ];
  // Set per computer in Seelen UI (metadata.yml). Study Hub cannot read or
  // change them; it explains where they are.
  const SEELEN_OWNED = [
    ['Position', 'Rand, Lage am Rand, Abstand, Bildschirm'],
    ['Verhalten', 'Einklappen nach 3 s (oder später, nie), Vorschau bei Maus, bei laufendem Timer sichtbar'],
    ['Ebene', 'Automatisch über Fenstern und zurück bei Vollbild, immer sichtbar oder nur auf dem Desktop'],
    ['Aussehen', 'Schatten, Bewegung'],
    ['Verbindung', 'Adresse von Study Hub'],
  ];
  let widgetBusy = false;
  $: widgetAutoSave = Boolean($appState.settings?.widgetAutoSave);

  async function downloadRainmeter(kind) {
    widgetBusy = true;
    try {
      if (kind === 'json') downloadWidgetSnapshotJson();
      else downloadWidgetSnapshotText();
    } finally {
      widgetBusy = false;
    }
  }

  let lastCopy = null;
  let isWindows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);

  $: prefs = normalizeWidgetDisplay($widgetPrefs);
  $: snapshot = ($appState, prefs, currentWidgetSnapshot());
  $: if (frameReady) postPreview(snapshot);
  $: stepsDone = ['seelen', 'downloaded', 'installed', 'enabled', 'connected'].filter((k) => $setup[k]).length;

  let frameHeight = 120;
  let frameWidth = 360;

  onMount(async () => {
    // The widget reports the size its window would have on the desktop.
    const onMessage = (event) => {
      if (event.origin !== window.location.origin || event.data?.type !== 'studyhub:size') return;
      const h = Number(event.data.height);
      const w = Number(event.data.width);
      if (Number.isFinite(h) && h > 0) frameHeight = Math.min(900, Math.ceil(h));
      if (Number.isFinite(w) && w > 0) frameWidth = Math.min(420, Math.ceil(w));
    };
    window.addEventListener('message', onMessage);
    try {
      const res = await fetch('/seelen/version.json', { cache: 'no-store' });
      if (res.ok) version = (await res.json()).version;
    } catch {
      version = null;
    }
    return () => window.removeEventListener('message', onMessage);
  });

  // Data alone never changes the state, so new data does not undo what the user is trying out in the preview.
  function postPreview(data) {
    frame?.contentWindow?.postMessage({ type: 'studyhub:snapshot', snapshot: data, edge: previewEdge }, window.location.origin);
  }

  function showPreviewState(state) {
    previewState = state;
    frame?.contentWindow?.postMessage({ type: 'studyhub:snapshot', snapshot, state, edge: previewEdge }, window.location.origin);
  }

  let previewShadow = 'soft';
  function showPreviewShadow(shadow) {
    previewShadow = shadow;
    frame?.contentWindow?.postMessage({ type: 'studyhub:snapshot', snapshot, edge: previewEdge, look: { shadow } }, window.location.origin);
  }

  function showPreviewEdge(edge) {
    previewEdge = edge;
    showPreviewState(previewState);
  }

  function setPref(patch) {
    widgetPrefs.update((p) => normalizeWidgetDisplay({ ...normalizeWidgetDisplay(p), ...patch }));
  }

  function toggleSection(key) {
    setPref({ sections: { ...prefs.sections, [key]: !prefs.sections[key] } });
  }

  function resetPrefs() {
    widgetPrefs.set(normalizeWidgetDisplay(WIDGET_DISPLAY_DEFAULTS));
    toast('Widget-Einstellungen zurückgesetzt');
  }

  async function downloadWidget() {
    try {
      const res = await fetch(`/seelen/${FILE}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setup.update((s) => ({ ...s, downloaded: true }));
      toast(`${FILE} gespeichert`);
    } catch (error) {
      toast(`Download fehlgeschlagen: ${error.message}`);
    }
  }

  async function copyData() {
    try {
      const data = await copyWidgetSnapshot();
      lastCopy = new Date(data.generatedAt);
      setup.update((s) => ({ ...s, connected: true }));
      toast('Daten kopiert. Im Widget jetzt Strg+V drücken.');
    } catch {
      toast('Kopieren nicht erlaubt. Lade die Datei herunter und nimm im Widget «Datei».');
    }
  }

  async function copyText(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      toast(`${label} kopiert`);
    } catch {
      toast('Kopieren nicht erlaubt, bitte markieren und kopieren.');
    }
  }

  function tick(key) {
    setup.update((s) => ({ ...s, [key]: !s[key] }));
  }

  $: copyTime = lastCopy ? lastCopy.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' }) : null;
</script>

<div class="page">
<SettingsLayout active="widget" heading={false} wide>

  <header class="page-head">
    <h1>Desktop-Widget</h1>
    <p class="sub">Study Hub direkt auf dem Windows-Desktop, mit Seelen UI.</p>
  </header>

  {#if !isWindows}
    <p class="note">Das Widget läuft nur unter Windows. Du kannst hier trotzdem alles vorbereiten und die Vorschau ansehen.</p>
  {/if}

  <div class="layout">
    <div class="main">
      <section aria-labelledby="what-title">
        <h2 id="what-title">Worum geht es?</h2>
        <p>
          <a href={LINKS.site} target="_blank" rel="noopener noreferrer">Seelen UI</a> ist eine kostenlose App, die den
          Windows-Desktop erweitert: Taskleiste, Fensterverwaltung und kleine Widgets direkt auf dem Desktop.
        </p>
        <p>
          Das Study-Hub-Widget ist eine kleine Insel auf dem Desktop, ähnlich der Dynamic Island auf dem iPhone. Solange
          nichts ansteht, ist es eine schmale Pille. Läuft ein Fokus-Timer oder ist etwas fällig, zeigt die Pille genau das.
          Lässt du die Maus darauf, öffnet sie sich ein Stück; ein Klick öffnet alles, mit Fristen, Checkliste und
          Schnellaktionen.
        </p>
        <h3>Wie kommen die Daten ins Widget?</h3>
        <p>
          Das Widget läuft getrennt vom Browser und kann Study Hub nicht selbst lesen. Du gibst ihm die Daten mit einem
          Klick: <strong>Daten kopieren</strong> hier, dann im Widget <kbd>Strg</kbd>+<kbd>V</kbd>. Übertragen werden nur
          Titel, Daten und Zähler. Keine Notizen, keine Noten, keine E-Mail-Adresse. Alles bleibt auf deinem Computer.
        </p>
      </section>

      <section aria-labelledby="need-title">
        <h2 id="need-title">Das brauchst du</h2>
        <ul class="plain">
          <li>Windows 10 oder 11</li>
          <li>Seelen UI ab Version 2.8, installiert und gestartet</li>
          <li>Etwa fünf Minuten</li>
        </ul>
      </section>

      <section aria-labelledby="install-title">
        <div class="section-head">
          <h2 id="install-title">Installieren</h2>
          <span class="muted">{stepsDone} von 5 erledigt</span>
        </div>
        <ol class="steps">
          <li class:done={$setup.seelen}>
            <button class="tick" type="button" aria-pressed={$setup.seelen} aria-label="Schritt 1 erledigt" on:click={() => tick('seelen')}>{#if $setup.seelen}<Icon name="check" size={14} />{/if}</button>
            <div>
              <h3>Seelen UI installieren</h3>
              <p>Am einfachsten über den Microsoft Store. Danach Seelen UI einmal starten.</p>
              <p class="actions">
                <a class="btn btn-sm" href={LINKS.store} target="_blank" rel="noopener noreferrer">Microsoft Store</a>
                <a class="btn btn-sm btn-ghost" href={LINKS.releases} target="_blank" rel="noopener noreferrer">GitHub-Download</a>
              </p>
            </div>
          </li>
          <li class:done={$setup.downloaded}>
            <button class="tick" type="button" aria-pressed={$setup.downloaded} aria-label="Schritt 2 erledigt" on:click={() => tick('downloaded')}>{#if $setup.downloaded}<Icon name="check" size={14} />{/if}</button>
            <div>
              <h3>Widget herunterladen</h3>
              <p>Eine einzige Datei, <code>{FILE}</code>{#if version}, Version {version}{/if}. Sie landet in deinem Download-Ordner.</p>
              <p class="actions"><button class="btn btn-primary btn-sm" type="button" on:click={downloadWidget}><Icon name="file" size={15} /> Widget herunterladen</button></p>
            </div>
          </li>
          <li class:done={$setup.installed}>
            <button class="tick" type="button" aria-pressed={$setup.installed} aria-label="Schritt 3 erledigt" on:click={() => tick('installed')}>{#if $setup.installed}<Icon name="check" size={14} />{/if}</button>
            <div>
              <h3>In den Widget-Ordner kopieren</h3>
              <p>
                Ein Browser darf keine Dateien in Windows-Ordner legen, diesen Schritt machst du selbst. Am schnellsten:
                Befehl kopieren, <kbd>Win</kbd>+<kbd>X</kbd> › Terminal öffnen, einfügen, <kbd>Enter</kbd>.
              </p>
              <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
              <pre class="cmd" tabindex="0" aria-label="Installationsbefehl"><code>{INSTALL_CMD}</code></pre>
              <p class="actions"><button class="btn btn-sm" type="button" on:click={() => copyText(INSTALL_CMD, 'Befehl')}>Befehl kopieren</button></p>
              <details>
                <summary>Lieber von Hand?</summary>
                <p><kbd>Win</kbd>+<kbd>R</kbd> drücken, <code>{FOLDER}</code> eingeben und mit <kbd>Enter</kbd> öffnen. Gibt es den Ordner nicht, lege ihn an. Dann <code>{FILE}</code> aus dem Download-Ordner hineinziehen.</p>
              </details>
            </div>
          </li>
          <li class:done={$setup.enabled}>
            <button class="tick" type="button" aria-pressed={$setup.enabled} aria-label="Schritt 4 erledigt" on:click={() => tick('enabled')}>{#if $setup.enabled}<Icon name="check" size={14} />{/if}</button>
            <div>
              <h3>Seelen UI neu starten und Widget einschalten</h3>
              <p>
                Seelen UI ganz beenden (Rechtsklick auf das Symbol im Infobereich › Beenden) und neu starten. Dann in den
                Seelen-Einstellungen unter <strong>Widgets</strong> «Study Hub» einschalten. Dort wählst du auch die
                <strong>Position</strong>: oben, unten, links, rechts oder frei verschiebbar.
              </p>
            </div>
          </li>
          <li class:done={$setup.connected}>
            <button class="tick" type="button" aria-pressed={$setup.connected} aria-label="Schritt 5 erledigt" on:click={() => tick('connected')}>{#if $setup.connected}<Icon name="check" size={14} />{/if}</button>
            <div>
              <h3>Daten übertragen und prüfen</h3>
              <p>Klick auf <strong>Daten kopieren</strong>, dann ins Widget klicken und <kbd>Strg</kbd>+<kbd>V</kbd> drücken.</p>
              <p class="actions">
                <button class="btn btn-primary btn-sm" type="button" on:click={copyData}>Daten kopieren</button>
                <button class="btn btn-sm btn-ghost" type="button" on:click={downloadWidgetSnapshotJson}>Als Datei speichern</button>
              </p>
              {#if copyTime}
                <p class="check" role="status">Kopiert um {copyTime}. Im Widget steht unten jetzt <strong>Stand {copyTime}</strong>. Dann läuft alles.</p>
              {:else}
                <p class="muted small">Es klappt, wenn unten im Widget «Stand» mit der Uhrzeit des Kopierens steht.</p>
              {/if}
            </div>
          </li>
        </ol>
      </section>

      <section aria-labelledby="use-title">
        <h2 id="use-title">Bedienen</h2>
        <div class="states">
          <div><strong>Kompakt</strong><span>Eine Pille am Bildschirmrand mit dem Wichtigsten: laufender Timer, eine Prüfung in den nächsten Tagen, Fälliges, offene Punkte. Sonst nur «Study Hub».</span></div>
          <div><strong>Vorschau</strong><span>Maus kurz darauf lassen. Zeigt die nächste Aufgabe, die Checkliste und den Timer mit Start-Knopf. Geht zu, sobald die Maus weg ist.</span></div>
          <div><strong>Offen</strong><span>Klick auf die Pille. Eine kleine App: heute abhaken, Fristen und Prüfungen, Timer, Study Hub öffnen. Geht zu mit <kbd>Esc</kbd>, einem Klick daneben oder auf die Pille. Angeheftet bleibt sie bei einem Klick daneben offen.</span></div>
          <div><strong>Balken</strong><span>Nach 3 Sekunden ohne Maus ruht der Begleiter als kurzer Balken am Rand, in der Farbe seines Status; läuft ein Timer, füllt er sich. Maus in die Nähe holt die Pille zurück. Auch mit <kbd>Esc</kbd> auf der Pille oder «Einklappen».</span></div>
        </div>
        <p>Bei Ereignissen öffnet sich die Vorschau kurz von selbst: wenn eine Fokus-Runde endet, und einmal am Tag, wenn etwas überfällig oder heute fällig ist. Beides kannst du unter Anpassen abschalten.</p>
        <h3>Position</h3>
        <p>
          In den Seelen-Einstellungen beim Widget wählst du den Rand, die Lage am Rand und den Abstand. Oben und unten
          ist es eine Pille, links und rechts eine schmale Lasche, die zur Seite aufgeht. Bei <strong>Frei verschiebbar</strong>
          ziehst du die Pille mit der Maus, wohin du willst. Die Position bleibt nach einem Neustart, auch wenn ein
          Bildschirm fehlt: dann wartet der Begleiter auf dem Hauptbildschirm.
        </p>
        <h3>Abhaken</h3>
        <p>
          Im offenen Begleiter hakst du Punkte der Checkliste direkt ab. Weil das Widget Study Hub nicht selbst ändern
          darf, merkt es sich die Häkchen und zeigt «In Study Hub übernehmen». Ein Klick öffnet Study Hub, das die
          Häkchen einträgt. Danach wie immer «Daten kopieren» und im Widget einfügen.
        </p>
        <h3>Tasten</h3>
        <p class="muted small">Sie gelten, sobald das Widget den Fokus hat, also nach einem Klick darauf. So kommen sie keinem Windows-Kürzel in die Quere.</p>
        <table class="keys">
          <tbody>
            {#each KEYS as [keys, label] (label)}
              <tr>
                <td>{#each keys as k, i (k)}{#if i}<span class="plus">{keys[0] === '↓' ? '/' : '+'}</span>{/if}<kbd>{k}</kbd>{/each}</td>
                <td>{label}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <p class="muted small">
          Ein Kürzel, das von überall aus wirkt, kann ein Seelen-Widget nicht selbst anmelden, darum gibt es keins. Löst
          Seelen UI das Widget aus (etwa über ein Kürzel, falls deine Version das für Widgets erlaubt), geht es auf oder
          zu. Soll der Begleiter über allen Fenstern liegen, schalte beim Widget <strong>Immer im Vordergrund</strong> ein.
        </p>
      </section>

      <section aria-labelledby="custom-title">
        <div class="section-head">
          <h2 id="custom-title">Anpassen</h2>
          <button class="text-btn" type="button" on:click={resetPrefs}>Zurücksetzen</button>
        </div>
        <p class="muted small">Die Vorschau zeigt es sofort. Ins Widget kommt es mit dem nächsten «Daten kopieren».</p>

        <fieldset>
          <legend>Bereiche</legend>
          {#each WIDGET_SECTIONS as key (key)}
            <label class="opt">
              <input type="checkbox" checked={prefs.sections[key]} on:change={() => toggleSection(key)} />
              <span><strong>{SECTION_LABELS[key][0]}</strong><span>{SECTION_LABELS[key][1]}</span></span>
            </label>
          {/each}
        </fieldset>

        <fieldset>
          <legend>Verhalten</legend>
          <label class="opt">
            <input type="checkbox" checked={prefs.autoPeek} on:change={() => setPref({ autoPeek: !prefs.autoPeek })} />
            <span><strong>Bei Ereignissen melden</strong><span>Kurz öffnen, wenn eine Runde endet oder etwas fällig ist</span></span>
          </label>
        </fieldset>

        <fieldset>
          <legend>Pille zeigt</legend>
          {#each PILL_PINS as [value, label, hint] (value)}
            <label class="opt">
              <input type="radio" name="pill-pin" checked={prefs.pillPin === value} on:change={() => setPref({ pillPin: value })} />
              <span><strong>{label}</strong><span>{hint}</span></span>
            </label>
          {/each}
          <p class="muted small">Ein laufender Timer steht immer in der Pille.</p>
        </fieldset>

        <fieldset>
          <legend>Darstellung</legend>
          <label class="field">
            <span>Farbschema des Widgets</span>
            <select class="select" value={prefs.theme} on:change={(e) => setPref({ theme: e.target.value })}>
              <option value="dark">Dunkel</option>
              <option value="light">Hell</option>
            </select>
          </label>
          <p class="muted small">Unabhängig vom Farbschema der Study-Hub-Webseite. Die Vorschau übernimmt die Auswahl sofort.</p>
        </fieldset>

        <fieldset>
          <legend>Akzentfarbe</legend>
          <div class="swatches">
            {#each ACCENTS as a (a.value)}
              <button
                class="swatch"
                class:active={prefs.accent === a.value}
                type="button"
                style:--swatch={a.value}
                aria-pressed={prefs.accent === a.value}
                aria-label={a.label}
                title={a.label}
                on:click={() => setPref({ accent: a.value })}
              ></button>
            {/each}
          </div>
        </fieldset>

        <div class="selects">
          <label class="field">
            <span>Anzeige auffrischen</span>
            <select class="select" value={prefs.refreshMinutes} on:change={(e) => setPref({ refreshMinutes: Number(e.target.value) })}>
              <option value={1}>Jede Minute</option>
              <option value={5}>Alle 5 Minuten</option>
              <option value={15}>Alle 15 Minuten</option>
            </select>
          </label>
          <label class="field">
            <span>Als veraltet markieren nach</span>
            <select class="select" value={prefs.staleHours} on:change={(e) => setPref({ staleHours: Number(e.target.value) })}>
              <option value={6}>6 Stunden</option>
              <option value={12}>12 Stunden</option>
              <option value={24}>1 Tag</option>
              <option value={48}>2 Tagen</option>
            </select>
          </label>
        </div>
        <p class="muted small">Auffrischen hält «heute», «morgen» und den Timer aktuell. Neue Aufgaben kommen nur mit «Daten kopieren» ins Widget. Die Länge einer Fokus-Runde kommt aus <a href="#/settings/study">Lernen</a>.</p>

        <div class="owner-box" aria-labelledby="seelen-owned-title">
          <h3 id="seelen-owned-title">In Seelen eingestellt</h3>
          <p class="muted small">
            Alles, was nur diesen Computer betrifft, stellst du in Seelen UI ein: Einstellungen › Widgets › Study Hub,
            oder im offenen Widget mit «Einstellen». Study Hub kann diese Werte weder lesen noch ändern, darum gibt es
            sie nur dort und keine zwei Stellen, die sich widersprechen.
          </p>
          <dl class="owner-list">
            {#each SEELEN_OWNED as [term, text] (term)}
              <div><dt>{term}</dt><dd>{text}</dd></div>
            {/each}
          </dl>
        </div>
      </section>

      <section aria-labelledby="rainmeter-title" id="settings-desktop-widgets">
        <h2 id="rainmeter-title">Andere Desktop-Programme</h2>
        <p>Für Rainmeter und eigene Skripte: derselbe Snapshot als Datei, ohne Notiztexte, Noten oder E-Mails.</p>
        <p class="actions">
          <button class="btn btn-sm" type="button" on:click={() => downloadRainmeter('json')} disabled={widgetBusy}><Icon name="file" size={15} /> JSON</button>
          <button class="btn btn-sm" type="button" on:click={() => downloadRainmeter('txt')} disabled={widgetBusy}><Icon name="file" size={15} /> TXT für Rainmeter</button>
        </p>
        <label class="opt">
          <input type="checkbox" checked={widgetAutoSave} on:change={(e) => updateSettings({ widgetAutoSave: e.target.checked })} />
          <span><strong>Snapshot automatisch speichern</strong><span>Schreibt die TXT-Datei nach jeder Änderung neu (Chrome und Edge)</span></span>
        </label>
      </section>

      <section aria-labelledby="update-title">
        <h2 id="update-title">Aktualisieren</h2>
        <p>
          Gibt es eine neue Version, lädst du die Datei wieder herunter und führst denselben Befehl aus. Er überschreibt die
          alte Datei. Danach Seelen UI neu starten. Deine Daten im Widget und der Timer bleiben erhalten.
        </p>
        <p>Installierte Version prüfen:</p>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <pre class="cmd" tabindex="0" aria-label="Befehl zur Versionsprüfung"><code>{CHECK_CMD}</code></pre>
        <p class="actions">
          <button class="btn btn-sm" type="button" on:click={() => copyText(CHECK_CMD, 'Befehl')}>Befehl kopieren</button>
          {#if version}<span class="muted small">Aktuell: {version}</span>{/if}
        </p>
      </section>

      <section aria-labelledby="remove-title">
        <h2 id="remove-title">Entfernen</h2>
        <p>In den Seelen-Einstellungen unter Widgets «Study Hub» ausschalten. Ganz löschen mit:</p>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <pre class="cmd" tabindex="0" aria-label="Befehl zum Entfernen"><code>{REMOVE_CMD}</code></pre>
        <p class="actions"><button class="btn btn-sm" type="button" on:click={() => copyText(REMOVE_CMD, 'Befehl')}>Befehl kopieren</button></p>
      </section>

      <section aria-labelledby="help-title">
        <h2 id="help-title">Probleme lösen</h2>
        <div class="faq">
          <details>
            <summary>«Study Hub» fehlt in der Widget-Liste</summary>
            <p>Prüfe, dass die Datei <code>{FILE}</code> direkt in <code>{FOLDER}</code> liegt (nicht in einem Unterordner) und auf <code>.yml</code> endet. Dann Seelen UI ganz beenden und neu starten. Ältere Seelen-Versionen kennen das Format nicht: auf 2.8 oder neuer aktualisieren.</p>
          </details>
          <details>
            <summary>Strg+V im Widget macht nichts</summary>
            <p>Erst in das Widget klicken, damit es den Fokus hat, dann <kbd>Strg</kbd>+<kbd>V</kbd>. Oder im aufgeklappten Widget auf «Einfügen». Klappt beides nicht: hier «Als Datei speichern» und im Widget «Datei» wählen.</p>
          </details>
          <details>
            <summary>«Das sind keine Study-Hub-Daten»</summary>
            <p>In der Zwischenablage war etwas anderes. Hier nochmals «Daten kopieren» und gleich danach einfügen.</p>
          </details>
          <details>
            <summary>Unten steht «Veraltet»</summary>
            <p>Die Daten sind älter als eingestellt. Einmal «Daten kopieren» und einfügen genügt. Die Grenze stellst du oben unter Anpassen ein.</p>
          </details>
          <details>
            <summary>«Öffnen» öffnet nichts oder die falsche Seite</summary>
            <p>In den Seelen-Einstellungen beim Widget die Adresse von Study Hub eintragen.</p>
          </details>
          <details>
            <summary>Der Begleiter ist weg</summary>
            <p>Er ruht als kurzer Balken am Rand. Maus in die Nähe, dann kommt die Pille zurück. Läuft gerade eine App im Vollbild, tritt er bei «Ebene: Automatisch» zurück, bis du sie verlässt. Ist auch der Balken nicht da, in den Seelen-Einstellungen prüfen, dass «Study Hub» eingeschaltet ist.</p>
          </details>
          <details>
            <summary>Häkchen aus dem Widget fehlen in Study Hub</summary>
            <p>Häkchen im Widget sind erst vorgemerkt. Im offenen Widget auf «In Study Hub übernehmen» klicken. Study Hub öffnet sich und trägt sie ein. Danach «Daten kopieren» und im Widget einfügen, dann verschwindet der Hinweis.</p>
          </details>
          <details>
            <summary>Er sitzt auf dem falschen Bildschirm</summary>
            <p>Im offenen Begleiter «Bildschirm» wählen (oder <kbd>M</kbd>). Den Knopf gibt es nur, wenn mehrere Bildschirme angeschlossen sind.</p>
          </details>
          <details>
            <summary>Unten verdeckt er die Taskleiste, oder sitzt zu hoch</summary>
            <p>Bei «Unten» rechnet er 48 px für die Taskleiste dazu. Den Rest stellst du in den Seelen-Einstellungen mit «Abstand zum Rand» ein.</p>
          </details>
          <details>
            <summary>Ziehen geht nicht</summary>
            <p>Ziehen gibt es nur bei der Position «Frei verschiebbar». Meldet der Begleiter, dass es nicht erlaubt ist, wähle die Position in den Seelen-Einstellungen.</p>
          </details>
          <details>
            <summary>Die Insel liegt hinter meinen Fenstern</summary>
            <p>So verhalten sich Desktop-Widgets. In den Seelen-Einstellungen beim Widget «Immer im Vordergrund» einschalten. Meldet die Insel, dass das nicht geht, erlaubt deine Seelen-Version es nicht.</p>
          </details>
          <details>
            <summary>Tasten wie F oder Esc tun nichts</summary>
            <p>Seelen gibt einem Widget die Tastatur nicht von selbst. Ein Klick auf die Pille holt sie; danach wirken die Tasten. Alles geht auch nur mit der Maus.</p>
          </details>
          <details>
            <summary>Er öffnet sich zu oft, oder klappt zu schnell ein</summary>
            <p>In den Seelen-Einstellungen beim Widget «Vorschau bei Maus» ausschalten oder «Zum Balken einklappen nach» verlängern. Meldungen bei Ereignissen schaltest du hier unter Anpassen ab.</p>
          </details>
          <details>
            <summary>Das Widget verschwindet mit Win+D</summary>
            <p>Das macht Seelen UI je nach Einstellung mit allen Desktop-Widgets. Mit einem Klick auf den Desktop kommt es zurück.</p>
          </details>
        </div>
      </section>

      <section aria-labelledby="links-title">
        <h2 id="links-title">Links</h2>
        <ul class="plain links">
          <li><a href={LINKS.site} target="_blank" rel="noopener noreferrer">Website von Seelen UI</a></li>
          <li><a href={LINKS.docs} target="_blank" rel="noopener noreferrer">Dokumentation zu Widgets</a></li>
          <li><a href={LINKS.store} target="_blank" rel="noopener noreferrer">Download im Microsoft Store</a></li>
          <li><a href={LINKS.releases} target="_blank" rel="noopener noreferrer">Download auf GitHub</a></li>
        </ul>
      </section>
    </div>

    <aside class="preview" aria-label="Vorschau des Widgets">
      <div class="preview-head">
        <h2>Vorschau</h2>
        <div class="seg" role="group" aria-label="Ansicht">
          {#each PREVIEW_STATES as [value, label] (value)}
            <button type="button" class:active={previewState === value} aria-pressed={previewState === value} on:click={() => showPreviewState(value)}>{label}</button>
          {/each}
        </div>
      </div>
      <div class="seg edge-seg" role="group" aria-label="Rand">
        {#each PREVIEW_EDGES as [value, label] (value)}
          <button type="button" class:active={previewEdge === value} aria-pressed={previewEdge === value} on:click={() => showPreviewEdge(value)}>{label}</button>
        {/each}
      </div>
      <div class="seg edge-seg" role="group" aria-label="Schatten (in Seelen einstellbar)">
        {#each [['soft', 'Weich'], ['strong', 'Kräftig'], ['none', 'Ohne']] as [value, label] (value)}
          <button type="button" class:active={previewShadow === value} aria-pressed={previewShadow === value} on:click={() => showPreviewShadow(value)}>{label}</button>
        {/each}
      </div>
      <div class="desk" data-edge={previewEdge}>
        <iframe
          bind:this={frame}
          src="/seelen/preview.html"
          style:height={`${frameHeight}px`}
          style:width={`${frameWidth}px`}
          title="Vorschau des Study-Hub-Widgets"
          on:load={() => {
            frameReady = true;
            showPreviewState(previewState);
          }}
        ></iframe>
      </div>
      <p class="muted small">Mit deinen aktuellen Daten. Die Vorschau reagiert wie auf dem Desktop: Maus darauf, klicken, Tasten.</p>
    </aside>
  </div>
</SettingsLayout>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    width: min(100%, 1120px);
  }
  h1 {
    font-size: clamp(1.9rem, 4vw, 2.4rem);
    letter-spacing: -0.01em;
  }
  .sub {
    margin-top: 4px;
    color: var(--ink-2);
  }
  .note {
    padding: 12px 16px;
    border-radius: 10px;
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    gap: 40px;
    align-items: start;
  }
  .main {
    display: flex;
    flex-direction: column;
    gap: 40px;
    min-width: 0;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  section h2 {
    font-size: 1.125rem;
  }
  section h3 {
    margin-top: 6px;
    font-size: var(--text-base);
  }
  section p,
  section li {
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.6;
  }
  section p strong,
  section li strong {
    color: var(--ink);
  }
  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }
  .muted {
    color: var(--ink-3);
  }
  .small {
    font-size: var(--text-xs);
  }
  .plain {
    margin: 0;
    padding-left: 1.2em;
  }
  kbd {
    padding: 1px 6px;
    border: 1px solid var(--rule);
    border-bottom-width: 2px;
    border-radius: 5px;
    background: var(--surface);
    color: var(--ink);
    font-family: inherit;
    font-size: 0.8em;
  }
  code {
    font-family: var(--font-mono);
    font-size: 0.85em;
    overflow-wrap: anywhere;
  }
  .steps {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    counter-reset: step;
  }
  .steps > li {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr);
    gap: 14px;
    padding: 18px 0;
    border-top: 1px solid var(--rule);
  }
  .steps > li:first-child {
    border-top: 0;
    padding-top: 6px;
  }
  .steps h3 {
    margin: 2px 0 4px;
    color: var(--ink);
  }
  .steps li.done h3 {
    color: var(--ink-2);
  }
  .tick {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border: 1.5px solid var(--rule-strong);
    border-radius: 50%;
    background: var(--surface);
    color: var(--accent-ink);
    counter-increment: step;
  }
  .tick:empty::before {
    content: counter(step);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .tick[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
  }
  .cmd {
    margin: 4px 0 0;
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--surface-2);
    overflow-x: auto;
  }
  .cmd:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .cmd code {
    color: var(--ink);
    font-size: 12px;
    line-height: 1.6;
    white-space: pre;
    overflow-wrap: normal;
  }
  details summary {
    cursor: pointer;
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 550;
  }
  details p {
    margin-top: 6px;
  }
  .faq {
    display: flex;
    flex-direction: column;
  }
  .faq details {
    padding: 12px 0;
    border-top: 1px solid var(--rule);
  }
  .check {
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--accent-soft);
    color: var(--ink) !important;
  }
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 6px 0 0;
    padding: 0;
    border: 0;
  }
  legend {
    margin-bottom: 6px;
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .opt {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 6px 0;
    font-size: var(--text-sm);
  }
  .opt input {
    margin-top: 3px;
    accent-color: var(--accent);
  }
  .opt > span {
    display: flex;
    flex-direction: column;
  }
  .opt span span {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .swatch {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--swatch);
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12);
  }
  .swatch.active {
    box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--swatch);
  }
  .selects {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-top: 8px;
  }
  .text-btn {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent-strong);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .links a {
    color: var(--accent-strong);
  }
  .owner-box {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 12px;
    padding: 14px 16px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface);
  }
  .owner-box h3 {
    margin: 0;
    font-size: var(--text-sm);
  }
  .owner-list {
    display: flex;
    flex-direction: column;
    margin: 0;
  }
  .owner-list div {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 12px;
    padding: 6px 0;
    border-top: 1px solid var(--rule);
    font-size: var(--text-sm);
  }
  .owner-list div:first-child {
    border-top: 0;
  }
  .owner-list dt {
    color: var(--ink);
    font-weight: 600;
  }
  .owner-list dd {
    margin: 0;
    color: var(--ink-2);
  }
  .preview {
    position: sticky;
    top: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .preview-head h2 {
    font-size: var(--text-base);
  }
  .states {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
    margin: var(--space-2) 0 var(--space-3);
  }
  .states div {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: var(--space-3);
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
  }
  @media (max-width: 640px) {
    .states {
      grid-template-columns: 1fr;
    }
  }
  .states span {
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .keys {
    border-collapse: collapse;
    font-size: var(--text-sm);
  }
  .keys td {
    padding: 4px var(--space-3) 4px 0;
    vertical-align: baseline;
  }
  .keys td:first-child {
    white-space: nowrap;
  }
  .keys .plus {
    padding: 0 3px;
    color: var(--ink-3);
  }
  .seg {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    background: var(--surface-2);
  }
  .seg button {
    min-height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .seg button.active {
    background: var(--seg-thumb);
    color: var(--ink);
    box-shadow: 0 0 0 1px var(--rule);
  }
  /* A slice of desktop wallpaper; the widget sits at the chosen edge. */
  .desk {
    display: grid;
    place-items: start center;
    min-height: 440px;
    border-radius: 14px;
    background: #2b3245;
    overflow: hidden;
  }
  .desk[data-edge='bottom'] {
    place-items: end center;
  }
  .desk[data-edge='left'] {
    place-items: center start;
  }
  .desk[data-edge='right'] {
    place-items: center end;
  }
  .edge-seg {
    align-self: flex-end;
  }
  iframe {
    max-width: 100%;
    border: 0;
    background: transparent;
    color-scheme: light dark;
  }
  /* Inside the settings frame the preview needs room beside the text: stack below 1400px. */
  @media (max-width: 1399px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
    .preview {
      position: static;
      order: -1;
    }
  }
  @media (max-width: 600px) {
    .selects {
      grid-template-columns: 1fr;
    }
    .desk {
      padding: 12px 0;
      overflow-x: auto;
    }
  }
</style>
