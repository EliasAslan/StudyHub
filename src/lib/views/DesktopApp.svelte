<script>
  /**
   * Download page of the desktop companion. The newest release comes from
   * GitHub (tags "companion-v…"); without network or a release, the page
   * says so and links to the release list.
   */
  import { onMount } from 'svelte';
  import { fetchCompanionRelease, RELEASES_PAGE, formatBytes } from '../services/companionRelease.js';
  import Icon from '../components/Icon.svelte';
  import SettingsLayout from '../components/SettingsLayout.svelte';

  let release = null;
  let state = 'loading'; // loading | ready | none | error

  onMount(async () => {
    try {
      release = await fetchCompanionRelease();
      state = release ? 'ready' : 'none';
    } catch {
      state = 'error';
    }
  });

  const dateFmt = new Intl.DateTimeFormat('de-CH', { day: 'numeric', month: 'long', year: 'numeric' });
</script>

<div class="page">
<SettingsLayout active="widget" heading={false} wide>
<article class="desktop">
  <header class="hero">
    <p class="eyebrow">Study Hub für Windows</p>
    <h1>Dein Tag, immer am Bildschirmrand.</h1>
    <p class="lead">
      Im Ruhezustand nur eine kleine Notch am oberen Bildschirmrand. Mit der Maus darüber zeigt sie die laufende Fokusrunde,
      die Lernzeit oder Lektion von jetzt oder was als Nächstes dran ist. Ein Klick öffnet den Tag.
    </p>

    <div class="download">
      {#if state === 'ready'}
        <a class="btn btn-primary btn-lg" href={release.url} rel="noopener">
          <Icon name="download" size={17} /> Für Windows herunterladen
        </a>
        <span class="meta">
          Version {release.version}{#if release.size} · {formatBytes(release.size)}{/if}{#if release.publishedAt} · {dateFmt.format(new Date(release.publishedAt))}{/if}
        </span>
      {:else if state === 'loading'}
        <span class="btn btn-lg placeholder" aria-busy="true">Neuste Version wird gesucht …</span>
      {:else}
        <a class="btn btn-lg" href={RELEASES_PAGE} target="_blank" rel="noopener noreferrer">
          <Icon name="download" size={17} /> Versionen auf GitHub
        </a>
        <span class="meta">{state === 'none' ? 'Noch keine Version veröffentlicht.' : 'GitHub ist gerade nicht erreichbar.'}</span>
      {/if}
    </div>
  </header>

  <figure class="stage" aria-label="So sieht die Desktop-App aus">
    <div class="screen" aria-hidden="true">
      <div class="pill">
        <span class="ring"></span>
        <span class="pill-text"><b>Erörterung Entwurf</b><i>Fokus</i></span>
        <span class="pill-clock">18:42</span>
      </div>
      <div class="sheet">
        <b class="sheet-date">Mittwoch, 2. Dezember</b>
        <i class="sheet-kind">Schultag</i>
        <span class="sheet-card"><em>Als Nächstes</em><b>Formular-Validierung</b><i>Fällig Fr · Braucht 1 h 30</i><u>Fokus starten</u></span>
        <span class="sheet-line"><i>13:00</i><b>Deutsch</b></span>
        <span class="sheet-line free"><i>14:30</i><b>Frei · 1 h 30</b></span>
        <span class="sheet-line session"><i>16:00</i><b>Lernzeit</b></span>
      </div>
    </div>
    <figcaption>Kurzansicht oben, aufgeklappt darunter. Oben links, in der Mitte oder rechts, als Notch oder als Insel.</figcaption>
  </figure>

  <section class="states" aria-labelledby="states-title">
    <h2 id="states-title">Vier Zustände, fliessend</h2>
    <dl>
      <div>
        <dt>Leiste</dt>
        <dd>Im Ruhezustand eine schmale Leiste am Bildschirmrand, die nichts verdeckt. Läuft eine Runde, zeigt sie den Fortschritt.</dd>
      </div>
      <div>
        <dt>Kurzansicht</dt>
        <dd>Mit der Maus über der Leiste: eine Zeile über jetzt, mit Restzeit und Pausieren. Nach drei Sekunden ohne Maus wird sie wieder zur Leiste.</dd>
      </div>
      <div>
        <dt>Aufgeklappt</dt>
        <dd>Ein Klick: der Vorschlag von Heute mit Begründung, der Tagesablauf, was in drei Tagen fällig ist, und eine Zeile zum Erfassen. Ein Klick daneben klappt sie wieder zu.</dd>
      </div>
      <div>
        <dt>Panel</dt>
        <dd>Timer mit Aufgabenwahl, Tagesablauf, Demnächst und alle offenen Aufgaben nebeneinander. Dazu die Einstellungen.</dd>
      </div>
    </dl>
  </section>

  <section class="facts" aria-labelledby="facts-title">
    <h2 id="facts-title">Gut zu wissen</h2>
    <ul>
      <li><strong>Dein Konto, deine Daten.</strong> Die App meldet sich einmal mit deinem Study-Hub-Konto an und ist dann ein weiteres Gerät: gleiche Hausaufgaben, Lernzeiten und Prüfungen, Änderungen gehen in beide Richtungen.</li>
      <li><strong>Offline geht weiter.</strong> Die Daten liegen als Datei auf deinem PC. Ohne Internet arbeitest du normal weiter, beim nächsten Kontakt wird abgeglichen.</li>
      <li><strong>Ein Timer.</strong> Eine Runde, die du in der App startest, läuft auch auf der Website weiter, und umgekehrt.</li>
      <li><strong>Erinnerungen.</strong> Ende einer Runde, fünf Minuten vor einer Lernzeit, am Vorabend einer Prüfung. Einzeln abschaltbar.</li>
      <li><strong>Mit Windows starten</strong> lässt sich in den Einstellungen der App einschalten. Schliessen versteckt die App, beenden über das Symbol im Infobereich.</li>
    </ul>
  </section>

  <section class="install" aria-labelledby="install-title">
    <h2 id="install-title">Installieren</h2>
    <ol>
      <li>Installer herunterladen und öffnen. Er installiert nur für dich, ohne Administratorrechte.</li>
      <li>Der Installer ist noch nicht signiert. Zeigt Windows «Der Computer wurde durch Windows geschützt», wähle <em>Weitere Informationen</em> und dann <em>Trotzdem ausführen</em>.</li>
      <li>Mit deinem Study-Hub-Konto anmelden. Fertig.</li>
    </ol>
    <p class="small">Windows 10 oder 11, 64 Bit. Die nötige WebView2-Laufzeit ist bei Windows 11 dabei; sonst lädt der Installer sie.</p>
  </section>

  <p class="legacy">
    Du nutzt Seelen UI? Das bisherige <a href="#/settings/widget">Seelen-Widget</a> funktioniert weiter, die Desktop-App ersetzt es aber und braucht kein Seelen.
  </p>
</article>
</SettingsLayout>
</div>

<style>
  .desktop {
    display: flex;
    flex-direction: column;
    gap: 48px;
    max-width: 880px;
    margin: 8px auto 0;
  }
  .hero {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 640px;
  }
  .eyebrow {
    color: var(--accent-strong);
    font-size: var(--text-sm);
    font-weight: 650;
  }
  h1 {
    font-family: var(--font-display);
    font-size: clamp(1.75rem, 4vw, 2.5rem);
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.1;
  }
  .lead {
    color: var(--ink-2);
    font-size: var(--text-base);
    line-height: 1.6;
  }
  .download {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 16px;
    margin-top: 8px;
  }
  .btn-lg {
    min-height: 44px;
    padding: 0 18px;
    font-size: var(--text-base);
  }
  .placeholder {
    color: var(--ink-3);
    cursor: default;
  }
  .meta {
    color: var(--ink-3);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }

  /* ---------- the stage: a drawn, not photographed, desktop ---------- */
  .stage {
    margin: 0;
  }
  .screen {
    position: relative;
    height: 400px;
    overflow: hidden;
    border-radius: 16px;
    background:
      linear-gradient(180deg, color-mix(in srgb, var(--accent) 10%, var(--surface-2)), var(--surface-2));
    box-shadow: 0 0 0 1px var(--rule);
  }
  .pill {
    position: absolute;
    top: 14px;
    left: 50%;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 300px;
    height: 44px;
    padding: 0 16px 0 8px;
    border-radius: 999px;
    background: #18181b;
    color: #f4f4f5;
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.25);
    transform: translateX(-50%);
  }
  .ring {
    width: 28px;
    height: 28px;
    border: 3px solid rgb(255 255 255 / 0.15);
    border-top-color: color-mix(in srgb, var(--accent) 60%, white);
    border-right-color: color-mix(in srgb, var(--accent) 60%, white);
    border-radius: 50%;
  }
  .pill-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    line-height: 1.2;
  }
  .pill-text b {
    font-size: 13px;
  }
  .pill-text i {
    color: rgb(244 244 245 / 0.6);
    font-size: 11.5px;
    font-style: normal;
  }
  .pill-clock {
    font-size: 16px;
    font-variant-numeric: tabular-nums;
  }
  .sheet {
    position: absolute;
    top: 72px;
    left: 50%;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 300px;
    padding: 14px;
    border-radius: 14px;
    background: var(--frame);
    box-shadow: 0 0 0 1px var(--frame-edge), 0 10px 28px rgb(0 0 0 / 0.14);
    transform: translateX(-50%);
  }
  .sheet b,
  .sheet i,
  .sheet em,
  .sheet u {
    font-style: normal;
    text-decoration: none;
  }
  .sheet-date {
    font-size: 14px;
  }
  .sheet-kind {
    margin-top: -4px;
    color: var(--ink-3);
    font-size: 12px;
  }
  .sheet-card {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 4px 0;
    padding: 10px 12px;
    border-radius: 10px;
    box-shadow: 0 0 0 1px var(--rule);
  }
  .sheet-card em {
    color: var(--ink-3);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .sheet-card b {
    font-size: 14px;
  }
  .sheet-card i {
    color: var(--ink-2);
    font-size: 11.5px;
  }
  .sheet-card u {
    align-self: flex-start;
    margin-top: 6px;
    padding: 4px 10px;
    border-radius: 7px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 11.5px;
    font-weight: 600;
  }
  .sheet-line {
    display: flex;
    gap: 10px;
    align-items: center;
    font-size: 12.5px;
  }
  .sheet-line i {
    width: 36px;
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .sheet-line b {
    flex: 1;
    padding: 4px 8px;
    border-left: 3px solid var(--ev-homework);
    border-radius: 4px;
    font-weight: 550;
  }
  .sheet-line.free b {
    border: 1px dashed var(--rule-strong);
    color: var(--ink-2);
    font-weight: 500;
  }
  .sheet-line.session b {
    border-left-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  figcaption {
    margin-top: 10px;
    color: var(--ink-3);
    font-size: var(--text-sm);
    text-align: center;
  }

  /* ---------- text sections ---------- */
  section {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  h2 {
    font-size: var(--text-lg);
    font-weight: 650;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px 28px;
    margin: 0;
  }
  dt {
    font-weight: 650;
  }
  dd {
    margin: 4px 0 0;
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.55;
  }
  .facts ul,
  .install ol {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 680px;
    margin: 0;
    padding-left: 1.2em;
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.55;
  }
  .facts strong {
    color: var(--ink);
    font-weight: 600;
  }
  .install em {
    color: var(--ink);
    font-style: normal;
    font-weight: 600;
  }
  .small,
  .legacy {
    color: var(--ink-3);
    font-size: var(--text-sm);
    line-height: 1.5;
  }
  .legacy {
    padding-top: 20px;
    border-top: 1px solid var(--rule);
  }
  @media (max-width: 700px) {
    dl {
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
    }
    .screen {
      height: 380px;
    }
  }
</style>
