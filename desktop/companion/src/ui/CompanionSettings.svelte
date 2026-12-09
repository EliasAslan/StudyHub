<script>
  /**
   * Companion settings in categories: Verhalten, Position, Aussehen,
   * Animation, Inhalt, Updates, then account and data. The simple choices
   * come first; sizes, colours and the outline sit under "Mehr".
   */
  import { onMount } from 'svelte';
  import { invoke } from '../native.js';
  import {
    POSITIONS,
    STYLES,
    THEMES,
    ACCENTS,
    ANIMATIONS,
    IDLE_CHOICES,
    HOVER_DELAYS,
    SIZE_PRESETS,
    IDLE_SIZE,
    THEME_BACKGROUND,
    OFFSET_LIMIT,
    PREFS_DEFAULTS,
    CONTENT_DEFAULTS,
    idleSize,
    formatBytes,
    formatTimeLeft,
  } from '../logic.js';
  import { update, checkForUpdates, installUpdate, updateBusy } from '../updates.js';

  export let prefs;
  export let updatePrefs;
  export let info = {};
  export let cloudState = {};
  export let linked = false;
  export let syncNow = () => {};
  export let onSignOut = () => {};
  export let onTestAlert = () => {};
  /** Quits through the companion, which saves first. */
  export let onQuit = () => invoke('app_quit');

  const DOWNLOAD_PAGE = 'https://em-vs-study-hub.vercel.app/#/desktop';
  const CATEGORIES = [
    { id: 'behaviour', label: 'Verhalten' },
    { id: 'position', label: 'Position' },
    { id: 'look', label: 'Aussehen' },
    { id: 'motion', label: 'Animation' },
    { id: 'content', label: 'Inhalt' },
    { id: 'updates', label: 'Updates' },
    { id: 'more', label: 'Konto & App' },
  ];
  const HOVER_LABELS = { quick: 'Sofort', normal: 'Normal', deliberate: 'Bewusst' };
  const SIZE_LABELS = { small: 'Klein', medium: 'Mittel', large: 'Gross' };
  const CONTENT_LABELS = {
    notch: [
      ['notchProgress', 'Fortschritt einer laufenden Runde'],
      ['notchDot', 'Punkt, wenn etwas ansteht'],
    ],
    pill: [
      ['pillTimer', 'Laufender Timer'],
      ['pillSession', 'Geplante Lernzeit'],
      ['pillLesson', 'Aktuelle Lektion'],
      ['pillNext', 'Nächste Aufgabe oder Prüfung'],
    ],
    expanded: [
      ['expandedNext', 'Als Nächstes'],
      ['expandedDay', 'Tagesablauf'],
      ['expandedDue', 'Fällig in drei Tagen'],
      ['expandedCapture', 'Schnell erfassen'],
    ],
  };
  const MOTION_NOTES = {
    minimal: 'Schnell und zurückhaltend, kaum Bewegung.',
    sleek: 'Ruhig und fliessend, ohne Nachschwingen.',
    expressive: 'Etwas mehr Bewegung, die Form federt leicht nach.',
  };

  /** The page shown; the tray's update entry opens 'updates'. */
  export let category = 'behaviour';
  let autostart = false;
  let autostartBusy = false;
  let location = '';
  let monitors = [];
  let advanced = false;
  let previewOpen = false;

  onMount(async () => {
    autostart = await invoke('autostart_get').catch(() => false);
    location = await invoke('store_location').catch(() => '');
    monitors = await invoke('monitors_list').catch(() => []);
  });

  $: size = idleSize(prefs);
  $: range = IDLE_SIZE[prefs.style];
  $: presetId = Object.entries(SIZE_PRESETS[prefs.style]).find(([, v]) => v.width === size.width && v.height === size.height)?.[0] || null;
  $: previewBg = prefs.background || THEME_BACKGROUND[prefs.theme];
  $: previewAccent = ACCENTS.find((a) => a.id === prefs.accent)?.swatch || 'var(--accent)';
  $: outlineDefault = prefs.theme === 'light' ? 'rgb(0 0 0 / 0.16)' : 'rgb(255 255 255 / 0.2)';
  $: previewOutline = prefs.outline ? `0 0 0 ${prefs.outlineWidth}px ${prefs.outlineColor || outlineDefault}` : 'none';
  $: previewInk = prefs.theme === 'light' ? '#1c1c1e' : '#f5f5f7';
  $: motion = ANIMATIONS[prefs.animation] || ANIMATIONS.sleek;
  $: justify = prefs.position === 'left' ? 'flex-start' : prefs.position === 'right' ? 'flex-end' : 'center';

  /** "\\.\DISPLAY1" → "DISPLAY1" */
  const displayName = (name) => String(name).replace(/^\\\\\.\\/, '');

  async function toggleAutostart() {
    autostartBusy = true;
    try {
      await invoke('autostart_set', { enabled: !autostart });
      autostart = await invoke('autostart_get');
    } catch {
      /* keeps the old value */
    } finally {
      autostartBusy = false;
    }
  }

  function set(patch) {
    updatePrefs(patch);
  }

  /** Each look has its own sizes: switching starts from the new look's default. */
  function setStyle(style) {
    set({ style, size: null });
  }

  function setContent(key, value) {
    set({ content: { ...prefs.content, [key]: value } });
  }

  function resetLook() {
    set({
      style: PREFS_DEFAULTS.style,
      size: null,
      theme: PREFS_DEFAULTS.theme,
      background: null,
      accent: PREFS_DEFAULTS.accent,
      outline: false,
      outlineColor: null,
      outlineWidth: 1,
    });
  }

  const PHASES = {
    downloading: 'Wird heruntergeladen',
    verifying: 'Prüfsumme wird geprüft',
    installing: 'Wird installiert',
    restarting: 'Study Hub startet neu …',
  };
  const releaseDate = new Intl.DateTimeFormat('de-CH', { day: 'numeric', month: 'long', year: 'numeric' });

  $: busy = updateBusy($update);
  $: p = $update.progress;
  $: hasUpdate = $update.state === 'available' || $update.state === 'manual' || (!!$update.version && ($update.state === 'error' || busy));
  /** Release notes as lines; GitHub's markdown bullets become plain lines. */
  $: noteLines = String($update.notes || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*]\s+/, '• ').replace(/^#+\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 12);
</script>

<div class="settings">
  <nav class="cats" aria-label="Kategorien">
    {#each CATEGORIES as c (c.id)}
      <button type="button" class:on={category === c.id} aria-current={category === c.id ? 'page' : undefined} on:click={() => (category = c.id)}>{c.label}{#if c.id === 'updates' && ($update.state === 'available' || $update.state === 'manual')}<i class="dot" aria-label="Update verfügbar"></i>{/if}</button>
    {/each}
  </nav>

  <div class="page">
    {#if category === 'look' || category === 'position' || category === 'motion'}
      <figure class="preview" data-theme={prefs.theme}>
        <button
          type="button"
          class="screen"
          class:island={prefs.style === 'island'}
          class:open={previewOpen}
          style:--pv-bg={previewBg}
          style:--pv-accent={previewAccent}
          style:--pv-outline={previewOutline}
          style:--pv-ink={previewInk}
          style:--pv-dur={`${motion.ms}ms`}
          style:--pv-ease={motion.ease}
          aria-pressed={previewOpen}
          aria-label="Vorschau umschalten: Zeigt die Kurzansicht"
          on:click={() => (previewOpen = !previewOpen)}
        >
          <span class="track" style:justify-content={justify} style:padding-left={prefs.position === 'left' ? '10px' : '0'} style:padding-right={prefs.position === 'right' ? '44px' : '0'}>
            <span class="pv-group">
              <span class="pv-notch" style:width={`${Math.round(size.width / 2)}px`} style:height={`${Math.max(3, Math.round(size.height / 2))}px`}></span>
              <span class="pv-pill"><i></i>18:40 · Mathematik</span>
            </span>
          </span>
        </button>
        <figcaption>Halbe Grösse. Mit Maus, Klick oder Fokus zeigt sich die Kurzansicht.</figcaption>
      </figure>
    {/if}

    {#if category === 'behaviour'}
      <section>
        <h3>Ausblenden nach</h3>
        <div class="seg" role="group" aria-label="Ausblenden nach">
          {#each IDLE_CHOICES as s (s)}
            <button type="button" class:on={prefs.idleSeconds === s} aria-pressed={prefs.idleSeconds === s} on:click={() => set({ idleSeconds: s })}>{s} s</button>
          {/each}
        </div>
        <p class="note">So lange wartet die Kurzansicht, nachdem die Maus sie verlassen hat; die geöffnete Ansicht wartet zweieinhalbmal so lange. Solange du tippst, Text markierst oder ein Menü offen ist, bleibt sie stehen.</p>
      </section>
      <section>
        <h3>Öffnen beim Darüberfahren</h3>
        <div class="seg" role="group" aria-label="Öffnen beim Darüberfahren">
          {#each Object.keys(HOVER_DELAYS) as h (h)}
            <button type="button" class:on={prefs.hoverDelay === h} aria-pressed={prefs.hoverDelay === h} on:click={() => set({ hoverDelay: h })}>{HOVER_LABELS[h]}</button>
          {/each}
        </div>
        <p class="note">Die Maus muss kurz auf der Notch ruhen. Wer nur vorbeifährt oder ein Fenster darüber zieht, öffnet nichts.</p>
      </section>
      <section>
        <h3>Meldungen &amp; Dynamic Island</h3>
        <label class="row switch"><span>Persönliche Erinnerungen (Anrufe, Aufgaben)</span><input type="checkbox" checked={prefs.notifyReminders} on:change={(e) => set({ notifyReminders: e.currentTarget.checked })} /></label>
        <label class="row switch"><span>Vor Lektionen, Lernzeiten &amp; Prüfungen</span><input type="checkbox" checked={prefs.notifySessions} on:change={(e) => set({ notifySessions: e.currentTarget.checked })} /></label>
        <label class="row switch"><span>Hinweis bei fälligen Hausaufgaben</span><input type="checkbox" checked={prefs.notifyHomework} on:change={(e) => set({ notifyHomework: e.currentTarget.checked })} /></label>
        <label class="row switch"><span>Benachrichtigung am Ende einer Fokusrunde</span><input type="checkbox" checked={prefs.notifyTimer} on:change={(e) => set({ notifyTimer: e.currentTarget.checked })} /></label>
        <label class="row switch"><span>Dezenter Hinweiston</span><input type="checkbox" checked={prefs.notifySound} on:change={(e) => set({ notifySound: e.currentTarget.checked })} /></label>
        <label class="row switch"><span>Persönliche Erinnerungen auch bei Vollbild zeigen</span><input type="checkbox" checked={prefs.alertInFullscreen} on:change={(e) => set({ alertInFullscreen: e.currentTarget.checked })} /></label>
        <div class="buttons">
          <button class="btn btn-sm" type="button" on:click={onTestAlert}>Bubble testen</button>
        </div>
      </section>
      <section>
        <h3>Windows</h3>
        <label class="row switch"><span>Mit Windows starten</span><input type="checkbox" checked={autostart} disabled={autostartBusy} on:change={toggleAutostart} /></label>
        <label class="row switch"><span>Kurz zeigen, wenn eine Runde endet oder etwas ansteht</span><input type="checkbox" checked={prefs.peek} on:change={(e) => set({ peek: e.currentTarget.checked })} /></label>
        <p class="note">Bei Vollbild-Apps tritt die Notch zur Seite. Öffnen, ausblenden und beenden auch über das Symbol im Infobereich der Taskleiste.</p>
      </section>
    {:else if category === 'position'}
      <section>
        <h3>Am oberen Rand</h3>
        <div class="seg" role="group" aria-label="Position">
          {#each POSITIONS as p (p.id)}
            <button type="button" class:on={prefs.position === p.id} aria-pressed={prefs.position === p.id} on:click={() => set({ position: p.id, offset: 0 })}>{p.label}</button>
          {/each}
        </div>
        <label class="row slider">
          <span>Verschieben</span>
          <input type="range" min={-OFFSET_LIMIT} max={OFFSET_LIMIT} step="4" value={prefs.offset} on:input={(e) => set({ offset: Number(e.currentTarget.value) })} />
          <output>{prefs.offset > 0 ? '+' : ''}{prefs.offset} px</output>
        </label>
        {#if prefs.offset !== 0}
          <div class="buttons"><button class="btn btn-sm btn-ghost" type="button" on:click={() => set({ offset: 0 })}>Nicht verschieben</button></div>
        {/if}
        <p class="note">Rechts hält die Notch Abstand zu den Fensterknöpfen eines maximierten Fensters.</p>
      </section>
      <section>
        <h3>Bildschirm</h3>
        <label class="row">
          <span>Anzeigen auf</span>
          <select value={prefs.monitor || ''} on:change={(e) => set({ monitor: e.currentTarget.value || null })}>
            <option value="">Hauptbildschirm</option>
            {#each monitors.filter((m) => m.name) as m (m.name)}
              <option value={m.name}>{displayName(m.name)} · {m.width} × {m.height}{m.primary ? ' (Haupt)' : ''}</option>
            {/each}
          </select>
        </label>
        <p class="note">Ist der gewählte Bildschirm nicht angeschlossen, erscheint die Notch auf dem Hauptbildschirm.</p>
      </section>
    {:else if category === 'look'}
      <section>
        <h3>Form</h3>
        <div class="seg" role="group" aria-label="Form">
          {#each STYLES as s (s.id)}
            <button type="button" class:on={prefs.style === s.id} aria-pressed={prefs.style === s.id} on:click={() => setStyle(s.id)}>{s.label}</button>
          {/each}
        </div>
        <div class="seg" role="group" aria-label="Grösse">
          {#each Object.keys(SIZE_PRESETS[prefs.style]) as k (k)}
            <button type="button" class:on={presetId === k} aria-pressed={presetId === k} on:click={() => set({ size: k === 'medium' ? null : SIZE_PRESETS[prefs.style][k] })}>{SIZE_LABELS[k]}</button>
          {/each}
        </div>
      </section>
      <section>
        <h3>Erscheinung</h3>
        <div class="seg" role="group" aria-label="Erscheinung">
          {#each THEMES as t (t.id)}
            <button type="button" class:on={prefs.theme === t.id} aria-pressed={prefs.theme === t.id} on:click={() => set({ theme: t.id })}>{t.label}</button>
          {/each}
        </div>
        <div class="swatches" role="group" aria-label="Akzentfarbe">
          {#each ACCENTS as a (a.id)}
            <button type="button" class="sw" class:app={a.id === 'app'} class:on={prefs.accent === a.id} aria-pressed={prefs.accent === a.id} title={a.label} aria-label={a.label} style:--sw={a.swatch || 'var(--accent)'} on:click={() => set({ accent: a.id })}></button>
          {/each}
        </div>
      </section>
      <section>
        <button class="more" type="button" aria-expanded={advanced} on:click={() => (advanced = !advanced)}>{advanced ? 'Weniger' : 'Mehr'}: Masse, Hintergrund, Umriss</button>
        {#if advanced}
          <label class="row slider">
            <span>Breite</span>
            <input type="range" min={range.min.width} max={range.max.width} value={size.width} on:input={(e) => set({ size: { ...size, width: Number(e.currentTarget.value) } })} />
            <output>{size.width} px</output>
          </label>
          <label class="row slider">
            <span>Höhe</span>
            <input type="range" min={range.min.height} max={range.max.height} value={size.height} on:input={(e) => set({ size: { ...size, height: Number(e.currentTarget.value) } })} />
            <output>{size.height} px</output>
          </label>
          <div class="row">
            <span>Hintergrund</span>
            <span class="color">
              {#if prefs.background}<button class="btn btn-sm btn-ghost" type="button" on:click={() => set({ background: null })}>Wie Erscheinung</button>{/if}
              <input type="color" value={previewBg} on:change={(e) => set({ background: e.currentTarget.value })} aria-label="Hintergrundfarbe" />
            </span>
          </div>
          <label class="row switch"><span>Umriss</span><input type="checkbox" checked={prefs.outline} on:change={(e) => set({ outline: e.currentTarget.checked })} /></label>
          {#if prefs.outline}
            <div class="row">
              <span>Umrissfarbe</span>
              <span class="color">
                {#if prefs.outlineColor}<button class="btn btn-sm btn-ghost" type="button" on:click={() => set({ outlineColor: null })}>Dezent</button>{/if}
                <input type="color" value={prefs.outlineColor || (prefs.theme === 'light' ? '#c8c8cc' : '#5a5a5e')} on:change={(e) => set({ outlineColor: e.currentTarget.value })} aria-label="Umrissfarbe" />
              </span>
            </div>
            <div class="seg" role="group" aria-label="Umrissstärke">
              {#each [1, 2, 3] as w (w)}
                <button type="button" class:on={prefs.outlineWidth === w} aria-pressed={prefs.outlineWidth === w} on:click={() => set({ outlineWidth: w })}>{w} px</button>
              {/each}
            </div>
          {/if}
          <div class="buttons"><button class="btn btn-sm btn-ghost" type="button" on:click={resetLook}>Aussehen zurücksetzen</button></div>
        {/if}
      </section>
    {:else if category === 'motion'}
      <section>
        <h3>Bewegung</h3>
        <div class="seg" role="group" aria-label="Animation">
          {#each Object.entries(ANIMATIONS) as [id, a] (id)}
            <button type="button" class:on={prefs.animation === id} aria-pressed={prefs.animation === id} on:click={() => set({ animation: id })}>{a.label}</button>
          {/each}
        </div>
        <p class="note">{MOTION_NOTES[prefs.animation] || ''} Sind in Windows die Animationseffekte aus, bewegt sich nichts.</p>
      </section>
    {:else if category === 'content'}
      <section>
        <h3>Notch</h3>
        {#each CONTENT_LABELS.notch as [key, label] (key)}
          <label class="row switch"><span>{label}</span><input type="checkbox" checked={prefs.content[key]} on:change={(e) => setContent(key, e.currentTarget.checked)} /></label>
        {/each}
      </section>
      <section>
        <h3>Kurzansicht</h3>
        <p class="note">Zeigt das Wichtigste davon, in dieser Reihenfolge.</p>
        {#each CONTENT_LABELS.pill as [key, label] (key)}
          <label class="row switch"><span>{label}</span><input type="checkbox" checked={prefs.content[key]} on:change={(e) => setContent(key, e.currentTarget.checked)} /></label>
        {/each}
      </section>
      <section>
        <h3>Geöffnet</h3>
        {#each CONTENT_LABELS.expanded as [key, label] (key)}
          <label class="row switch"><span>{label}</span><input type="checkbox" checked={prefs.content[key]} on:change={(e) => setContent(key, e.currentTarget.checked)} /></label>
        {/each}
        {#if JSON.stringify(prefs.content) !== JSON.stringify(CONTENT_DEFAULTS)}
          <div class="buttons"><button class="btn btn-sm btn-ghost" type="button" on:click={() => set({ content: CONTENT_DEFAULTS })}>Alles zeigen</button></div>
        {/if}
      </section>
    {:else if category === 'updates'}
      <section class="updates">
        <h3>Updates</h3>
        <p class="note">Installiert: Version {info.version || '…'}</p>

        {#if hasUpdate}
          <div class="release" class:busy>
            <p class="release-title">Version {$update.version}{#if $update.date}<span> · {releaseDate.format(new Date($update.date))}</span>{/if}</p>
            {#if noteLines.length && !busy}
              <ul class="release-notes">{#each noteLines as line, i (i)}<li>{line}</li>{/each}</ul>
            {/if}

            {#if busy}
              <div class="progress" role="group" aria-label="Fortschritt des Updates">
                <p class="phase" aria-live="polite">{PHASES[$update.state]}</p>
                <div
                  class="bar"
                  class:indeterminate={$update.state !== 'downloading' || !p?.total}
                  role="progressbar"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-valuenow={p?.fraction != null ? Math.round(p.fraction * 100) : undefined}
                  aria-label={PHASES[$update.state]}
                >
                  <span style:width={p?.fraction != null ? `${Math.round(p.fraction * 100)}%` : null}></span>
                </div>
                <dl class="stats">
                  {#if p}
                    <div><dt>Geladen</dt><dd>{formatBytes(p.downloaded)}{#if p.total}{` von ${formatBytes(p.total)}`}{/if}</dd></div>
                    <div><dt>Auf Festplatte</dt><dd>{formatBytes(p.written)}</dd></div>
                    {#if $update.state === 'downloading'}
                      <div><dt>Download</dt><dd>{p.speed ? `${formatBytes(p.speed)}/s` : '…'}</dd></div>
                      <div><dt>Restzeit</dt><dd>{formatTimeLeft(p.secondsLeft) || '…'}</dd></div>
                    {/if}
                    {#if p.fraction != null}<div><dt>Fortschritt</dt><dd>{Math.round(p.fraction * 100)} %</dd></div>{/if}
                  {:else}
                    <div><dt>Status</dt><dd>Verbindung zu GitHub …</dd></div>
                  {/if}
                </dl>
                <p class="note">Deine Daten sind gespeichert. Nach der Installation startet Study Hub von selbst neu.</p>
              </div>
            {/if}
          </div>
        {/if}

        <div class="buttons">
          {#if $update.state === 'available' || ($update.state === 'error' && $update.asset)}
            <button class="btn btn-sm btn-primary" type="button" on:click={installUpdate}>
              {$update.state === 'error' ? 'Erneut versuchen' : 'Jetzt aktualisieren'}
            </button>
          {:else if $update.state === 'manual'}
            <button class="btn btn-sm btn-primary" type="button" on:click={() => invoke('open_external', { url: $update.url })}>Version {$update.version} herunterladen</button>
          {/if}
          {#if !busy}
            <button class="btn btn-sm" type="button" on:click={() => checkForUpdates()} disabled={$update.state === 'checking'}>
              {$update.state === 'checking' ? 'Suche …' : 'Nach Updates suchen'}
            </button>
          {/if}
        </div>
        {#if $update.state === 'current'}<p class="note">Du hast die neuste Version.</p>{/if}
        {#if $update.state === 'manual'}<p class="note">Zu diesem Release gibt es keinen Windows-Installer zum direkten Einspielen. Die Download-Seite hat ihn.</p>{/if}
        {#if $update.state === 'error'}<p class="note warn">{$update.error}</p>{/if}
      </section>
      <section>
        <label class="row switch"><span>Automatisch nach Updates suchen</span><input type="checkbox" checked={prefs.autoUpdate} on:change={(e) => set({ autoUpdate: e.currentTarget.checked })} /></label>
        <p class="note">Beim Start und alle sechs Stunden. Installiert wird nur, wenn du es bestätigst. Updates kommen von den GitHub-Releases von Study Hub; ein unvollständiger oder beschädigter Download wird nicht installiert.</p>
        <div class="buttons"><button class="btn btn-sm btn-ghost" type="button" on:click={() => invoke('open_external', { url: DOWNLOAD_PAGE })}>Download-Seite</button></div>
      </section>
    {:else}
      <section>
        <h3>Konto</h3>
        {#if linked}
          <p class="row">
            <span>{cloudState.email || 'Verbunden'}</span>
            <span class="state" class:warn={!!cloudState.lastError}>
              {#if cloudState.syncing}Synchronisiert …{:else if cloudState.lastError}{cloudState.lastError.title || 'Sync-Fehler'}{:else if cloudState.online === false}Offline, Änderungen warten{:else if cloudState.lastSynced}Zuletzt {cloudState.lastSynced}{:else}Bereit{/if}
            </span>
          </p>
          <div class="buttons">
            <button class="btn btn-sm" type="button" on:click={syncNow} disabled={!cloudState.session}>Jetzt synchronisieren</button>
            {#if cloudState.session}<button class="btn btn-sm btn-ghost" type="button" on:click={onSignOut}>Abmelden</button>{/if}
          </div>
          <p class="note">Die App ist ein Gerät deines Kontos: dieselben Daten wie auf der Website, Änderungen gehen in beide Richtungen.</p>
        {:else}
          <p class="note">Nicht verbunden.</p>
        {/if}
      </section>
      <section>
        <h3>Daten</h3>
        <p class="note">Gespeichert in <code>{location || '…'}</code>, als JSON mit einer Sicherungskopie der letzten Version. Dazu kommen Wiederherstellungspunkte vor jedem Abgleich, der lokale Daten ändert.</p>
        <div class="buttons"><button class="btn btn-sm" type="button" on:click={() => invoke('open_data_folder')}>Ordner öffnen</button></div>
      </section>
      <section>
        <h3>Version {info.version || ''}</h3>
        <div class="buttons"><button class="btn btn-sm" type="button" on:click={() => (category = 'updates')}>Updates …</button></div>
      </section>
      <section>
        <div class="buttons"><button class="btn btn-sm btn-ghost danger" type="button" on:click={onQuit}>Study Hub beenden</button></div>
        <p class="note">Beendet die App ganz. Mit Windows startet sie wieder, wenn das eingeschaltet ist.</p>
      </section>
    {/if}
  </div>
</div>

<style>
  .settings {
    display: grid;
    grid-template-columns: 160px minmax(0, 1fr);
    gap: 28px;
  }
  .cats {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 6px;
    border-radius: 50%;
    background: var(--accent);
    vertical-align: middle;
  }
  .release {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--c-fill, var(--surface-2));
  }
  .release-title {
    font-weight: 650;
  }
  .release-title span {
    color: var(--ink-3);
    font-weight: 400;
  }
  .release-notes {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 150px;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    color: var(--ink-2);
    font-size: var(--text-xs);
    list-style: none;
  }
  .progress {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .phase {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .bar {
    position: relative;
    height: 8px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--c-track, var(--rule));
  }
  .bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--accent);
    transition: width 120ms linear;
  }
  .bar.indeterminate span {
    width: 35% !important;
    animation: slide 1.1s ease-in-out infinite;
  }
  @keyframes slide {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(300%);
    }
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 6px 12px;
    margin: 0;
  }
  .stats div {
    display: flex;
    flex-direction: column;
  }
  .stats dt {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .stats dd {
    margin: 0;
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  @media (prefers-reduced-motion: reduce) {
    .bar.indeterminate span {
      animation: none;
      width: 100% !important;
      opacity: 0.5;
    }
  }
  .cats button {
    min-height: 34px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }
  .cats button:hover,
  .cats button.on {
    background: var(--c-fill);
    color: var(--ink);
  }
  .cats button.on {
    font-weight: 600;
  }
  .page {
    display: flex;
    flex-direction: column;
    gap: 22px;
    max-width: 540px;
    min-width: 0;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  h3 {
    font-size: var(--text-sm);
    font-weight: 650;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 34px;
    font-size: var(--text-sm);
  }
  .slider > span {
    width: 88px;
    flex: none;
  }
  .slider input {
    flex: 1;
    min-width: 0;
    accent-color: var(--accent);
  }
  .slider output {
    width: 60px;
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .seg {
    display: inline-flex;
    align-self: flex-start;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    border-radius: 10px;
    background: var(--c-fill);
  }
  .seg button {
    min-height: 30px;
    padding: 0 14px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .seg button.on {
    background: var(--surface);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.16);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    padding: 4px 2px;
  }
  .sw {
    width: 26px;
    height: 26px;
    border: 0;
    border-radius: 50%;
    background: var(--sw);
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.14);
    cursor: pointer;
  }
  .sw.app {
    background: conic-gradient(from 135deg, var(--accent) 0 50%, color-mix(in srgb, var(--accent) 45%, var(--surface)) 50% 100%);
  }
  .sw.on {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  .cats button:focus-visible,
  .seg button:focus-visible,
  .sw:focus-visible,
  .more:focus-visible,
  .screen:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .more {
    align-self: flex-start;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--accent);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .color {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .color input {
    width: 38px;
    height: 26px;
    padding: 0 2px;
    border: 1px solid var(--rule-strong);
    border-radius: 6px;
    background: none;
    cursor: pointer;
  }
  .state {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .warn {
    color: var(--warn);
  }
  select {
    min-height: 32px;
    max-width: 260px;
    padding: 0 8px;
    border: 1px solid var(--rule-strong);
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
  }
  .switch input {
    flex: none;
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .note {
    color: var(--ink-3);
    font-size: var(--text-xs);
    line-height: 1.5;
  }
  code {
    font-family: var(--font-mono);
    font-size: 11px;
    overflow-wrap: anywhere;
  }
  .danger {
    color: var(--danger);
  }

  /* Live preview: a strip of screen with the notch and, on hover, the pill at half size. */
  .preview {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
  }
  .screen {
    display: block;
    width: 100%;
    height: 84px;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: linear-gradient(180deg, #5d6b78 0%, #8794a0 100%);
    text-align: left;
    cursor: pointer;
  }
  .preview[data-theme='light'] .screen {
    background: linear-gradient(180deg, #c3ccd4 0%, #dfe4e8 100%);
  }
  .track {
    display: flex;
    height: 100%;
  }
  .pv-group {
    position: relative;
    display: flex;
    justify-content: center;
    width: 180px;
  }
  .pv-notch {
    display: block;
    border-radius: 0 0 5px 5px;
    background: var(--pv-bg);
    box-shadow: var(--pv-outline);
    transition: opacity var(--pv-dur) var(--pv-ease);
  }
  .island .pv-notch {
    margin-top: 4px;
    border-radius: 999px;
  }
  .pv-pill {
    position: absolute;
    top: 0;
    left: 50%;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 21px;
    padding: 0 12px;
    border-radius: 0 0 10px 10px;
    background: var(--pv-bg);
    box-shadow: var(--pv-outline);
    color: var(--pv-ink);
    font-size: 10px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    opacity: 0;
    transform: translateX(-50%) scale(0.55, 0.35);
    transform-origin: top center;
    transition:
      transform var(--pv-dur) var(--pv-ease),
      opacity var(--pv-dur) var(--pv-ease);
  }
  .island .pv-pill {
    top: 4px;
    border-radius: 999px;
  }
  .pv-pill i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--pv-accent);
  }
  .screen:hover .pv-pill,
  .screen:focus-visible .pv-pill,
  .screen.open .pv-pill {
    opacity: 1;
    transform: translateX(-50%) scale(1);
  }
  .screen:hover .pv-notch,
  .screen:focus-visible .pv-notch,
  .screen.open .pv-notch {
    opacity: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .pv-notch,
    .pv-pill {
      transition: none;
    }
  }
  figcaption {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }

  @media (max-width: 720px) {
    .settings {
      grid-template-columns: 1fr;
    }
    .cats {
      flex-direction: row;
      flex-wrap: wrap;
    }
  }
</style>
