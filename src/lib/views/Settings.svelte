<script>
  import { onMount, tick } from 'svelte';
  import {
    appState,
    moduleColors,
    updateSettings,
    updateProgram,
    applyAccent,
    resetAll,
  } from '../stores/app.js';
  import { downloadBackup, downloadFullBackup, importBackupFile } from '../services/backup.js';
  import { formatBytes } from '../services/attachments.js';
  import DataSafety from '../components/DataSafety.svelte';
  import { formatDate, dateKey, todayKey, WEEKDAYS } from '../data/dates.js';
  import { LOOKS, lookOf } from '../data/looks.js';
  import { CUSTOM_ACCENT_ID, isCustomAccent } from '../data/accentColor.js';
  import SubjectColors from '../components/SubjectColors.svelte';
  import { COLOR_PRESETS, defaultSettings } from '../data/entities.js';

  const DESIGN_DEFAULTS = defaultSettings();
  import { lessonsInForce } from '../data/timetables.js';
  import { now as clockNow } from '../stores/clock.js';
  import { toast } from '../stores/toast.js';
  import { calendarPrefs, calendarExperiencePref, resolveCalendarExperience, layoutPref, mobilePref, normalizeMobilePref, textSizePref, TEXT_SIZES } from '../stores/viewPrefs.js';
  import { mobileMode } from '../stores/mobile.js';
  import { cloud, signIn, signUp, signOut, resetPassword, runSync, loadCloud } from '../stores/cloud.js';
  import { explainAuthError } from '../services/account.js';
  import AccountSettings from '../components/AccountSettings.svelte';
  import { aiSettings, aiHealth } from '../stores/ai.js';
  import { deleteAllChats } from '../stores/assistantChats.js';
  import AiSettings from '../components/AiSettings.svelte';
  import ConnectorSettings from '../components/ConnectorSettings.svelte';
  import FocusSettings from '../components/FocusSettings.svelte';
  import { route, replacePath, modulePath } from '../router.js';
  import Modal from '../components/Modal.svelte';
  import Icon from '../components/Icon.svelte';
  import ColorPicker from '../components/ColorPicker.svelte';
  import SettingsLayout from '../components/SettingsLayout.svelte';
  import TimetableSettings from '../components/TimetableSettings.svelte';
  import PlanningSettings from '../components/PlanningSettings.svelte';
  import ChangelogView from '../components/ChangelogView.svelte';
  import { WEB_VERSION, WEB_CHANGELOG } from '../data/changelogs.js';
  import { calendarLinks, connectedProviders } from '../services/calendarSync/index.js';
  import { categoryForSection, categoryHref } from '../data/settingsNav.js';
  import { getPomodoroPrefs, subscribePomodoro } from '../services/pomodoroEngine.js';

  let importInput;
  let resetOpen = false;
  let programEditing = null;
  let programName = '';
  let programCode = '';
  let programColor = '#2b2b28';
  let busy = false;

  $: chromeTone = $layoutPref.tone || 'neutral';
  $: mp = normalizeMobilePref($mobilePref);
  function patchMobilePref(patch) {
    mobilePref.update((prev) => ({ ...normalizeMobilePref(prev), ...patch }));
  }

  // Design back to how a new install looks; data stays untouched.
  $: calendarExpMode = resolveCalendarExperience($calendarExperiencePref);
  $: designIsDefault =
    settings.theme === DESIGN_DEFAULTS.theme &&
    settings.look === DESIGN_DEFAULTS.look &&
    (settings.accent || 'blue') === DESIGN_DEFAULTS.accent &&
    !settings.focusOnly &&
    !settings.navCollapsed &&
    $textSizePref === 'normal' &&
    $layoutPref.mode === 'zen' &&
    chromeTone === 'neutral';

  function resetDesign() {
    const before = {
      settings: { theme: settings.theme, accent: settings.accent, look: settings.look, focusOnly: settings.focusOnly, navCollapsed: settings.navCollapsed },
      layout: $layoutPref,
      textSize: $textSizePref,
    };
    updateSettings({ theme: DESIGN_DEFAULTS.theme, accent: DESIGN_DEFAULTS.accent, look: DESIGN_DEFAULTS.look, focusOnly: false, navCollapsed: false });
    layoutPref.set({ mode: 'zen', tone: 'neutral' });
    textSizePref.set('normal');
    toast('Design zurückgesetzt', {
      action: {
        label: 'Rückgängig',
        fn: () => {
          updateSettings(before.settings);
          layoutPref.set(before.layout);
          textSizePref.set(before.textSize);
        },
      },
    });
  }

  // The previews show the mode the app is in right now.
  $: previewTheme = settings.theme === 'system' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : settings.theme;

  /** A look is complete: it brings its accent and a sidebar that belongs to it. */
  function pickLook(look) {
    updateSettings({ look: look.id, accent: look.accent });
    layoutPref.update((p) => ({ ...p, tone: 'neutral' }));
  }

  // macOS-style accent swatches; values match the palettes in app.css.
  const accentOptions = [
    { value: 'ink', label: 'Graphit', swatch: '#2c2c2e' },
    { value: 'blue', label: 'Blau', swatch: '#1d5fd6' },
    { value: 'indigo', label: 'Indigo', swatch: '#4338ca' },
    { value: 'purple', label: 'Lila', swatch: '#7c3aed' },
    { value: 'pink', label: 'Pink', swatch: '#be2669' },
    { value: 'red', label: 'Rot', swatch: '#c4271d' },
    { value: 'orange', label: 'Orange', swatch: '#b84d00' },
    { value: 'green', label: 'Grün', swatch: '#15803d' },
    { value: 'ochre', label: 'Ocker', swatch: '#856318' },
  ];
  $: ownAccent = isCustomAccent(settings.accent);
  $: currentAccent = ownAccent ? { value: settings.accent, label: 'Eigene' } : accentOptions.find((o) => o.value === (settings.accent || 'blue')) || accentOptions[1];
  // The last own colour stays on offer after trying another one.
  $: ownColor = ownAccent ? settings.accent : isCustomAccent(settings.ownAccent) ? settings.ownAccent : '';
  // While the system picker is open the page follows live; it is stored when it closes.
  function previewOwnAccent(event) {
    applyAccent(event.currentTarget.value);
  }
  function saveOwnAccent(event) {
    updateSettings({ accent: event.currentTarget.value, ownAccent: event.currentTarget.value });
  }
  const TONES = [
    { value: 'neutral', label: 'Wie Look' },
    { value: 'darker', label: 'Dunkler' },
    { value: 'lighter', label: 'Heller' },
    { value: 'plain', label: 'Wie Seite' },
    { value: 'accent', label: 'Akzent' },
  ];
  // Colours of earlier versions (program, sand, sage, sky) still work but are not offered.
  $: toneIndex = TONES.findIndex((t) => t.value === chromeTone);
  let remindersOpen = true;

  // One page per category (see data/settingsNav.js).
  // An old link (?section=) decides the page itself, so it never depends on
  // the route store updating mid-render.
  // Another route name means the next view is still loading: keep this page as it is.
  let category = 'overview';
  $: if ($route.name === 'settings') {
    category = ($route.query?.section && categoryForSection($route.query.section)) || $route.section || 'overview';
  }

  // From search: #/settings?section=<id> opens that card, scrolls to it and flashes it once.
  $: if ($route.name === 'settings' && $route.query?.section) revealSection($route.query.section);

  async function revealSection(id) {
    if (id === 'settings-email') remindersOpen = true;
    // Old links (#/settings?section=...) land on the page that holds the card.
    const target = categoryForSection(id);
    replacePath(target ? categoryHref(target).slice(1) : '/settings');
    await tick();
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    el.classList.add('is-revealed');
    setTimeout(() => el.classList.remove('is-revealed'), 1800);
  }

  let authEmail = '';
  let authPassword = '';
  let authBusy = false;
  let authMode = 'signin';
  let showAuthPassword = false;
  let authMessage = '';
  let authError = '';

  function setAuthMode(mode) {
    authMode = mode;
    authError = '';
    authMessage = '';
  }

  async function requestPasswordReset() {
    authError = '';
    authMessage = '';
    const email = authEmail.trim();
    if (!email) {
      authError = 'Gib zuerst deine E-Mail-Adresse ein.';
      return;
    }
    authBusy = true;
    try {
      await resetPassword(email);
      authMessage = 'Falls ein Konto zu dieser Adresse gehört, erhältst du eine E-Mail mit dem Link zum Zurücksetzen.';
    } catch (e) {
      authError = explainAuthError(e, 'Die E-Mail konnte gerade nicht gesendet werden. Versuche es später erneut.');
    } finally {
      authBusy = false;
    }
  }

  async function doSignIn() {
    authError = '';
    authMessage = '';
    authBusy = true;
    try {
      await signIn(authEmail.trim(), authPassword);
      authPassword = '';
      authMessage = 'Angemeldet.';
    } catch (e) {
      authError = explainAuthError(e, 'Anmeldung fehlgeschlagen. Bitte versuche es erneut.');
    } finally {
      authBusy = false;
    }
  }

  async function doSignUp() {
    authError = '';
    authMessage = '';
    if (authPassword.length < 8) {
      authError = 'Wähle ein Passwort mit mindestens 8 Zeichen.';
      return;
    }
    authBusy = true;
    try {
      await signUp(authEmail.trim(), authPassword);
      authPassword = '';
      authMessage = $cloud.message || 'Konto erstellt.';
    } catch (e) {
      authError = explainAuthError(e, 'Konto konnte nicht erstellt werden. Bitte versuche es erneut.');
    } finally {
      authBusy = false;
    }
  }

  // Backup reminder state
  let reminderDismissed = false;
  let reminderDismissedAtChangeCount = 0;

  // Email reminders state (persisted via updateSettings, synced on external updates)
  let remindersEmail = $appState.settings.email || '';
  let remindersOptIn = $appState.settings.emailReminders || false;
  let remindersDay = Number($appState.settings.remindersDay) || 5; // Friday per plan; WEEKDAYS.index from 1=Montag to 7Sonntag
  let remindersContent = ['todo', 'summary', 'none'].includes($appState.settings.remindersContent)
    ? $appState.settings.remindersContent
    : 'todo'; // todo, summary, none
  let lastReminderKey = JSON.stringify([remindersEmail, remindersOptIn, remindersDay, remindersContent]);
  let remindersBusy = false;
  let remindersError = '';
  let remindersMessage = '';

  $: {
    const extEmail = $appState.settings.email || '';
    const extOptIn = $appState.settings.emailReminders || false;
    const extDay = Number($appState.settings.remindersDay) || 5;
    const extContent = ['todo', 'summary', 'none'].includes($appState.settings.remindersContent)
      ? $appState.settings.remindersContent
      : 'todo';
    const nextKey = JSON.stringify([extEmail, extOptIn, extDay, extContent]);
    if (nextKey !== lastReminderKey) {
      lastReminderKey = nextKey;
      remindersEmail = extEmail;
      remindersOptIn = extOptIn;
      remindersDay = extDay;
      remindersContent = extContent;
    }
  }

  function saveReminders() {
    const email = remindersEmail.trim();
    const day = Number(remindersDay) || 5;
    lastReminderKey = JSON.stringify([email, remindersOptIn, day, remindersContent]);
    updateSettings({
      email,
      emailReminders: remindersOptIn,
      remindersDay: day,
      remindersContent,
    });
  }


  $: signedIn = !!$cloud.session;
  $: syncStateLabel = !$cloud.online
    ? 'Offline · wartet auf Internet'
    : $cloud.syncing
      ? 'Synchronisiert…'
      : $cloud.lastError
        ? 'Aktion nötig'
        : signedIn
          ? $cloud.syncPending ? 'Sync ausstehend' : 'Aktuell'
          : 'Nicht verbunden';
  $: settings = $appState.settings;
  $: programs = $appState.programs || [];
  $: currentProgramId = settings.currentProgramId || programs[0]?.id;
  $: modules = $appState.modules || [];
  $: activeProgramModules = modules.filter((m) => !currentProgramId || m.programId === currentProgramId);
  $: lessons = lessonsInForce($appState, todayKey(new Date($clockNow)));
  $: lastExport = settings.lastExportAt ? formatDate(dateKey(new Date(settings.lastExportAt)), 'long') : 'nie';
  $: ai = $aiSettings;

  /* ---------- Lernen: Fokus und Pomodoro (same store as the Focus page) ---------- */
  let focusPrefs = getPomodoroPrefs();
  $: roundMinutes = Number(focusPrefs.workMinutes) || 25;

  /* ---------- Übersicht ---------- */
  const THEME_LABELS = { light: 'Hell', dark: 'Dunkel', system: 'System' };
  $: backupDue = settings.changeCount >= 25;
  $: calendarNames = connectedProviders($calendarLinks).map((p) => (p === 'google' ? 'Google' : 'Outlook')).join(' + ');
  $: calendarProblem = connectedProviders($calendarLinks).some((p) => $calendarLinks[p].lastError);
  // Same order and names as the settings sidebar, so a row leads where it says.
  $: overviewRows = [
    {
      id: 'appearance',
      icon: 'palette',
      title: 'Darstellung',
      detail: `${lookOf(settings.look).label} · ${THEME_LABELS[settings.theme] || 'System'} · ${currentAccent.label} · ${$layoutPref.mode === 'classic' ? 'Klassisch' : 'Zen'}`,
      tone: 'neutral',
    },
    {
      id: 'calendar',
      icon: 'calendar',
      title: 'Kalender',
      detail: calendarNames ? `${calendarNames} verbunden` : 'Kein externer Kalender verbunden',
      tone: calendarProblem ? 'error' : calendarNames ? 'ok' : 'neutral',
    },
    {
      id: 'schedule',
      icon: 'clock',
      title: 'Stundenplan',
      detail: lessons.length ? `${lessons.length} ${lessons.length === 1 ? 'Lektion' : 'Lektionen'} pro Woche` : 'Noch keine Lektionen',
      tone: 'neutral',
    },
    {
      id: 'study',
      icon: 'focus',
      title: 'Lernen',
      detail: `${roundMinutes} Min pro Runde · Ton ${focusPrefs.sound === false ? 'aus' : 'an'}`,
      tone: 'neutral',
    },
    {
      id: 'notifications',
      icon: 'bell',
      title: 'Benachrichtigungen',
      detail: 'E-Mail-Versand noch nicht verfügbar',
      tone: 'neutral',
    },
    {
      id: 'widget',
      icon: 'monitor',
      title: 'Desktop-App',
      detail: 'Für Windows · Heute, Timer und Erinnerungen',
      tone: 'neutral',
    },
    {
      id: 'ai',
      icon: 'sparkle',
      title: 'KI-Assistent',
      detail: ai.enabled ? `An · ${ai.model || 'kein Modell'}` : 'Aus',
      tone: ai.enabled ? ($aiHealth.kind === 'error' ? 'error' : 'ok') : 'neutral',
    },
    {
      id: 'account',
      icon: 'user',
      title: 'Konto',
      detail: signedIn ? [$cloud.name, $cloud.email].filter(Boolean).join(' · ') : 'Nicht angemeldet',
      tone: signedIn ? 'ok' : 'neutral',
    },
    {
      id: 'data',
      icon: 'database',
      title: 'Synchronisierung',
      detail: !$cloud.configured
        ? 'Cloud nicht eingerichtet. Daten bleiben auf diesem Gerät.'
        : !signedIn
          ? 'Nicht angemeldet. Daten bleiben auf diesem Gerät.'
          : $cloud.lastError
            ? $cloud.lastError.title
            : `${syncStateLabel} · zuletzt ${$cloud.lastSynced}`,
      tone: $cloud.lastError ? 'error' : signedIn ? 'ok' : 'neutral',
      action: signedIn && $cloud.online ? { label: $cloud.syncing ? 'Läuft…' : 'Jetzt synchronisieren', fn: () => syncNow(true), disabled: $cloud.syncing } : null,
    },
    {
      id: 'data',
      icon: 'file',
      title: 'Backup',
      detail: backupDue ? `${settings.changeCount} Änderungen seit dem letzten Backup` : `Zuletzt: ${lastExport}`,
      tone: backupDue && !signedIn ? 'warn' : 'neutral',
      action: { label: busy ? 'Exportiert…' : 'Exportieren', fn: doExport, disabled: busy },
    },
    {
      id: 'changelog',
      icon: 'star',
      title: 'Was ist neu',
      detail: `Version ${WEB_VERSION}${WEB_CHANGELOG[0]?.date ? ` vom ${WEB_CHANGELOG[0].date}` : ''}`,
      tone: 'neutral',
    },
  ];
  $: navStatus = {
    data: $cloud.lastError ? 'error' : backupDue && !signedIn ? 'warn' : signedIn ? 'ok' : null,
    notifications: null,
    ai: ai.enabled ? ($aiHealth.kind === 'error' ? 'error' : 'ok') : null,
  };

  onMount(() => {
    const stopFocus = subscribePomodoro((detail) => {
      if (detail.prefs) focusPrefs = detail.prefs;
    });
    return () => {
      stopFocus();
    };
  });

  async function doFullExport() {
    busy = true;
    try {
      const result = await downloadFullBackup();
      toast(`Backup mit ${result.files} ${result.files === 1 ? 'Datei' : 'Dateien'} gespeichert (${formatBytes(result.bytes)})`);
    } catch (e) {
      toast(e.message || 'Export fehlgeschlagen');
    } finally {
      busy = false;
    }
  }

  async function doExport() {
    busy = true;
    try {
      await downloadBackup();
      toast('Backup gespeichert');
    } catch (e) {
      toast(e.message || 'Export fehlgeschlagen');
    } finally {
      busy = false;
    }
  }

  async function onImport(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    busy = true;
    try {
      const result = await importBackupFile(file);
      if (result.success) {
        const files = result.files ? ` mit ${result.files} ${result.files === 1 ? 'Datei' : 'Dateien'}` : '';
        const failed = result.failedFiles ? ` (${result.failedFiles} nicht lesbar)` : '';
        toast(`Backup importiert${files}${failed}. Der vorherige Stand ist als Wiederherstellungspunkt gesichert.`);
      } else toast(result.error || 'Import fehlgeschlagen');
    } catch (e) {
      toast(e?.message || 'Datei konnte nicht gelesen werden');
    } finally {
      busy = false;
    }
  }

  async function doReset() {
    await resetAll();
    deleteAllChats();
    resetOpen = false;
    toast('Alles zurückgesetzt');
  }


  function openProgram(program) {
    programEditing = program;
    programName = program.name;
    programCode = program.code || '';
    programColor = program.accent || '#2b2b28';
  }

  function saveProgram() {
    if (!programEditing) return;
    updateProgram(programEditing.id, {
      name: programName.trim() || programEditing.name,
      code: programCode.trim() || programName.trim(),
      accent: programColor,
    });
    programEditing = null;
    toast('Programm gespeichert');
  }

  async function doSignOut() {
    authError = '';
    authBusy = true;
    try {
      await signOut();
      authMessage = 'Abgemeldet. Lokale Daten bleiben.';
    } catch (e) {
      authError = e?.message || 'Abmelden fehlgeschlagen.';
    } finally {
      authBusy = false;
    }
  }

  async function syncNow(upload = true) {
    authError = '';
    try {
      if (upload) await runSync({ reason: 'manual' });
      else await loadCloud();
    } catch {
      // The cloud store already holds the translated error.
    }
  }
</script>

<div class="page settings-page">
<SettingsLayout active={category} status={navStatus}>
  {#if category === 'overview'}
  {#if $mobileMode}
    <div class="phone-settings-groups" id="settings-overview">
      <section class="phone-group" aria-labelledby="psg-workspace">
        <h2 class="phone-group-title" id="psg-workspace">Workspace & Kontext</h2>
        {#if programs.length > 1}
          <div class="phone-program-switch" role="group" aria-label="Workspace wechseln">
            {#each programs as program (program.id)}
              <button
                type="button"
                class:active={program.id === currentProgramId}
                aria-pressed={program.id === currentProgramId}
                on:click={() => updateSettings({ currentProgramId: program.id })}
              >
                <i style:background={program.accent} aria-hidden="true"></i>
                <span>{program.name}</span>
              </button>
            {/each}
          </div>
        {/if}
        <ul class="phone-nav-list">
          <li>
            <a class="phone-nav-row" href={categoryHref('schedule')}>
              <span class="status-icon neutral" aria-hidden="true"><Icon name="clock" size={16} /></span>
              <span class="status-text"><strong>Stundenplan</strong><span>{lessons.length ? `${lessons.length} ${lessons.length === 1 ? 'Lektion' : 'Lektionen'} pro Woche` : 'Noch keine Lektionen'}</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
          <li>
            <a class="phone-nav-row" href={categoryHref('calendar')}>
              <span class="status-icon {calendarProblem ? 'error' : calendarNames ? 'ok' : 'neutral'}" aria-hidden="true"><Icon name="calendar" size={16} /></span>
              <span class="status-text"><strong>Kalender</strong><span>{calendarNames ? `${calendarNames} verbunden` : 'Kein externer Kalender verbunden'}</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
          <li>
            <a class="phone-nav-row" href={categoryHref('study')}>
              <span class="status-icon neutral" aria-hidden="true"><Icon name="focus" size={16} /></span>
              <span class="status-text"><strong>Lernen & Programme</strong><span>{roundMinutes} Min pro Runde · Ton {focusPrefs.sound === false ? 'aus' : 'an'}</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
        </ul>
      </section>

      <section class="phone-group" aria-labelledby="psg-modules">
        <div class="phone-group-head">
          <h2 class="phone-group-title" id="psg-modules">Module & Fächer</h2>
          <a class="phone-group-link" href="#/modules">Verwalten</a>
        </div>
        {#if activeProgramModules.length}
          <ul class="phone-subject-list">
            {#each activeProgramModules as mod (mod.id)}
              <li>
                <a class="phone-subject-row" href={`#${modulePath(mod.id)}`}>
                  <span class="sub-dot" style:background={$moduleColors.get(mod.id)} aria-hidden="true"></span>
                  <span class="sub-name">{mod.title || mod.code}</span>
                  {#if mod.code}<span class="sub-code mono">{mod.code}</span>{/if}
                  <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={15} /></span>
                </a>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="phone-group-empty">Noch keine Module in diesem Workspace.</p>
        {/if}
      </section>

      <section class="phone-group" aria-labelledby="psg-device">
        <h2 class="phone-group-title" id="psg-device">Dieses Gerät</h2>
        <ul class="phone-nav-list">
          <li>
            <a class="phone-nav-row" href={categoryHref('appearance')}>
              <span class="status-icon neutral" aria-hidden="true"><Icon name="palette" size={16} /></span>
              <span class="status-text"><strong>Darstellung & Fachfarben</strong><span>{lookOf(settings.look).label} · {THEME_LABELS[settings.theme] || 'System'} · {currentAccent.label}</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
          <li>
            <label class="phone-nav-row phone-inline-toggle">
              <span class="status-icon neutral" aria-hidden="true"><Icon name="essentials" size={16} /></span>
              <span class="status-text"><strong>Ruhiges Heute</strong><span>Schnell-Links auf Heute ausblenden</span></span>
              <input
                class="phone-switch"
                type="checkbox"
                checked={mp.calmToday}
                on:change={(e) => patchMobilePref({ calmToday: e.currentTarget.checked })}
              />
            </label>
          </li>
        </ul>

        <details class="advanced-disclosure">
          <summary class="advanced-summary">
            <span>Erweitert</span>
            <span class="advanced-hint">Dock, Dichte & Kalender-Start</span>
            <span class="advanced-chev" aria-hidden="true"><Icon name="chevronDown" size={15} /></span>
          </summary>
          <div class="advanced-body">
            <div class="advanced-item">
              <span class="accent-label" id="ov-dock-label">Navigationsleiste</span>
              <div class="segmented inline cols-2" role="group" aria-labelledby="ov-dock-label" style:--seg-cols={2} style:--seg-index={mp.dock === 'docked' ? 1 : 0}>
                {#each [{ value: 'floating', label: 'Schwebend' }, { value: 'docked', label: 'Angedockt' }] as opt (opt.value)}
                  <button class="seg" class:active={mp.dock === opt.value} type="button" aria-pressed={mp.dock === opt.value} on:click={() => patchMobilePref({ dock: opt.value })}>
                    {opt.label}
                  </button>
                {/each}
              </div>
            </div>
            <div class="advanced-item">
              <span class="accent-label" id="ov-density-label">Listen-Dichte</span>
              <div class="segmented inline cols-2" role="group" aria-labelledby="ov-density-label" style:--seg-cols={2} style:--seg-index={mp.density === 'compact' ? 1 : 0}>
                {#each [{ value: 'comfortable', label: 'Normal' }, { value: 'compact', label: 'Kompakt' }] as opt (opt.value)}
                  <button class="seg" class:active={mp.density === opt.value} type="button" aria-pressed={mp.density === opt.value} on:click={() => patchMobilePref({ density: opt.value })}>
                    {opt.label}
                  </button>
                {/each}
              </div>
            </div>
            <div class="advanced-item">
              <span class="accent-label" id="ov-cal-label">Kalender-Start</span>
              <div class="segmented inline" role="group" aria-labelledby="ov-cal-label" style:--seg-cols={4} style:--seg-index={Math.max(0, ['day', 'week', 'month', 'agenda'].indexOf(mp.calendarStart))}>
                {#each [{ value: 'day', label: 'Tag' }, { value: 'week', label: 'Woche' }, { value: 'month', label: 'Monat' }, { value: 'agenda', label: 'Agenda' }] as opt (opt.value)}
                  <button class="seg" class:active={mp.calendarStart === opt.value} type="button" aria-pressed={mp.calendarStart === opt.value} on:click={() => { patchMobilePref({ calendarStart: opt.value }); calendarPrefs.update((p) => ({ ...p, view: opt.value })); }}>
                    {opt.label}
                  </button>
                {/each}
              </div>
            </div>
          </div>
        </details>
      </section>

      <section class="phone-group" aria-labelledby="psg-system">
        <h2 class="phone-group-title" id="psg-system">Konto & System</h2>
        <ul class="phone-nav-list">
          <li>
            <a class="phone-nav-row" href={categoryHref('account')}>
              <span class="status-icon {signedIn ? 'ok' : 'neutral'}" aria-hidden="true"><Icon name="user" size={16} /></span>
              <span class="status-text"><strong>Konto</strong><span>{signedIn ? [$cloud.name, $cloud.email].filter(Boolean).join(' · ') : 'Nicht angemeldet'}</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
          <li>
            <a class="phone-nav-row" href={categoryHref('data')}>
              <span class="status-icon {$cloud.lastError ? 'error' : backupDue && !signedIn ? 'warn' : signedIn ? 'ok' : 'neutral'}" aria-hidden="true"><Icon name="database" size={16} /></span>
              <span class="status-text"><strong>Daten, Cloud & Backup</strong><span>{signedIn ? `${syncStateLabel} · Backup ${lastExport}` : `Lokal · Backup ${lastExport}`}</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
          <li>
            <a class="phone-nav-row" href={categoryHref('ai')}>
              <span class="status-icon {ai.enabled ? ($aiHealth.kind === 'error' ? 'error' : 'ok') : 'neutral'}" aria-hidden="true"><Icon name="sparkle" size={16} /></span>
              <span class="status-text"><strong>KI-Assistent</strong><span>{ai.enabled ? `An · ${ai.model || 'kein Modell'}` : 'Aus'}</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
          <li>
            <a class="phone-nav-row" href={categoryHref('notifications')}>
              <span class="status-icon neutral" aria-hidden="true"><Icon name="bell" size={16} /></span>
              <span class="status-text"><strong>Benachrichtigungen</strong><span>E-Mail-Versand noch nicht verfügbar</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
          <li>
            <a class="phone-nav-row" href={categoryHref('changelog')}>
              <span class="status-icon neutral" aria-hidden="true"><Icon name="star" size={16} /></span>
              <span class="status-text"><strong>Was ist neu</strong><span>Version {WEB_VERSION}{WEB_CHANGELOG[0]?.date ? ` · ${WEB_CHANGELOG[0].date}` : ''}</span></span>
              <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
            </a>
          </li>
        </ul>
      </section>

      <p class="legal-links"><a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a><span aria-hidden="true">·</span><a href="/nutzungsbedingungen.html" target="_blank" rel="noopener">Nutzungsbedingungen</a></p>
    </div>
  {:else}
  <section class="card section" id="settings-overview" aria-label="Status">
    <ul class="status-list">
      {#each overviewRows as row (row.title)}
        <li class="status-row">
          <span class="status-icon {row.tone}" aria-hidden="true"><Icon name={row.icon} size={16} /></span>
          <a class="status-text" href={categoryHref(row.id)}>
            <strong>{row.title}</strong>
            <span>{row.detail}</span>
          </a>
          {#if row.action}
            <button class="btn btn-sm" type="button" on:click={row.action.fn} disabled={row.action.disabled}>{row.action.label}</button>
          {/if}
          <span class="status-go" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
        </li>
      {/each}
    </ul>
    <p class="legal-links"><a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a><span aria-hidden="true">·</span><a href="/nutzungsbedingungen.html" target="_blank" rel="noopener">Nutzungsbedingungen</a></p>
  </section>
  {/if}
  {:else if category === 'appearance'}
  <section class="card section compact-section" id="settings-theme" aria-labelledby="theme-title">
    <div class="section-title">
      <h2 id="theme-title">Look</h2>
      <div class="section-head-end reset-row" id="settings-design-reset">
        <span class="hint">gilt sofort, auf diesem Gerät</span>
        {#if !designIsDefault}
          <button class="btn btn-xs btn-ghost" type="button" on:click={resetDesign}>Zurücksetzen</button>
        {/if}
      </div>
    </div>
    <div class="looks" role="group" aria-label="Look wählen">
      {#each LOOKS as look (look.id)}
        <button class="look" class:active={settings.look === look.id} type="button" aria-pressed={settings.look === look.id} on:click={() => pickLook(look)}>
          <span class="look-window" data-look={look.id} data-theme={previewTheme} data-accent={settings.look === look.id ? (ownAccent ? CUSTOM_ACCENT_ID : settings.accent || look.accent) : look.accent} aria-hidden="true">
            <span class="lw-side"><i></i><i class="on"></i><i></i><i></i></span>
            <span class="lw-page">
              <b>Heute</b>
              <span class="lw-card"><i class="on"></i><u></u></span>
              <span class="lw-card"><i></i><u></u></span>
              <em></em>
            </span>
          </span>
          <span class="look-text"><strong>{look.label}</strong><span>{look.text}</span></span>
        </button>
      {/each}
    </div>

    <div class="theme-grid">
      <div class="segmented" role="group" aria-label="Design wählen" style:--seg-cols={3} style:--seg-index={Math.max(0, ['light', 'dark', 'system'].indexOf(settings.theme))}>
      {#each [{ value: 'light', label: 'Hell' }, { value: 'dark', label: 'Dunkel' }, { value: 'system', label: 'System' }] as option (option.value)}
        <button
          class="seg"
          class:active={settings.theme === option.value}
          type="button"
          aria-pressed={settings.theme === option.value}
          on:click={() => updateSettings({ theme: option.value })}
        >
          {option.label}
        </button>
      {/each}
      </div>

    <div class="accent-block">
      <span class="accent-label" id="accent-label">Akzentfarbe <span class="accent-current">{currentAccent.label}</span></span>
      <div class="accent-row" role="group" aria-labelledby="accent-label">
        {#each accentOptions as option (option.value)}
          <button
            class="accent-opt"
            class:active={(settings.accent || 'blue') === option.value}
            type="button"
            aria-pressed={(settings.accent || 'blue') === option.value}
            aria-label={option.label}
            title={option.label}
            data-accent={option.value}
            data-theme={previewTheme}
            on:click={() => updateSettings({ accent: option.value })}
          >
            <span class="swatch" aria-hidden="true"></span>
          </button>
        {/each}
        {#if ownColor}
          <button
            class="accent-opt own"
            class:active={ownAccent}
            type="button"
            aria-pressed={ownAccent}
            aria-label="Eigene Farbe"
            title="Eigene Farbe"
            style:--own={ownColor}
            on:click={() => updateSettings({ accent: ownColor })}
          >
            <span class="swatch" aria-hidden="true"></span>
          </button>
        {/if}
        <label class="accent-own" title="Eigene Farbe wählen">
          <input type="color" value={ownColor || '#0f766e'} aria-label="Eigene Farbe wählen" on:input={previewOwnAccent} on:change={saveOwnAccent} on:blur={() => applyAccent(settings.accent)} />
          <Icon name={ownColor ? 'edit' : 'plus'} size={13} />
          <span>{ownColor ? 'Ändern' : 'Eigene'}</span>
        </label>
      </div>
      <p class="setting-sub">Kontrast wird automatisch angepasst.</p>
    </div>
    </div>

    <div class="layout-block">
      <div class="setting-row-inline">
        <div>
          <span class="accent-label" id="text-size-label">Textgrösse</span>
          <span class="setting-sub">gilt für dieses Gerät</span>
        </div>
        <div class="segmented inline" role="group" aria-labelledby="text-size-label" style:--seg-cols={3} style:--seg-index={Math.max(0, TEXT_SIZES.findIndex((t) => t.id === $textSizePref))}>
          {#each TEXT_SIZES as size (size.id)}
            <button class="seg" class:active={$textSizePref === size.id} type="button" aria-pressed={$textSizePref === size.id} on:click={() => textSizePref.set(size.id)}>{size.label}</button>
          {/each}
        </div>
      </div>
    </div>

  </section>

  <SubjectColors />

  {#if !$mobileMode}
  <section class="card section compact-section" id="settings-layout" aria-labelledby="layout-title">
    <div class="section-title">
      <h2 id="layout-title">Layout und Seitenleiste</h2>
      <span class="hint">gilt für dieses Gerät</span>
    </div>
    <div class="layout-block first">
      <span class="accent-label" id="layout-label">Layout</span>
      <div class="layout-row" role="group" aria-labelledby="layout-label">
        {#each [
          { value: 'zen', label: 'Zen', text: 'Seite im Rahmen, Seitenleiste ausblendbar' },
          { value: 'classic', label: 'Klassisch', text: 'Volle Breite, kompakte Listen, feste Seitenleiste' },
        ] as option (option.value)}
          <button
            class="layout-opt"
            class:active={$layoutPref.mode === option.value}
            type="button"
            aria-pressed={$layoutPref.mode === option.value}
            on:click={() => layoutPref.update((p) => ({ ...p, mode: option.value }))}
          >
            <span class="layout-preview {option.value}" aria-hidden="true">
              <span class="lp-side"><i></i><i></i><i></i></span>
              <span class="lp-main"><i></i><i></i></span>
            </span>
            <span class="layout-text">
              <strong>{option.label}</strong>
              <span>{option.text}</span>
            </span>
          </button>
        {/each}
      </div>
    </div>

    <div class="layout-block" id="settings-sidebar">
      <div class="setting-row-inline">
        <div>
          <span class="accent-label" id="tone-label">Seitenleiste</span>
          <span class="setting-sub">Farbe der Leiste links, abgestimmt auf deinen Look</span>
        </div>
        <div
          class="segmented inline cols-5"
          class:none={toneIndex < 0}
          role="group"
          aria-labelledby="tone-label"
          style:--seg-cols={TONES.length}
          style:--seg-index={Math.max(0, toneIndex)}
        >
          {#each TONES as tone (tone.value)}
            <button
              class="seg"
              class:active={chromeTone === tone.value}
              type="button"
              aria-pressed={chromeTone === tone.value}
              on:click={() => layoutPref.update((p) => ({ ...p, tone: tone.value }))}
            >
              {tone.label}
            </button>
          {/each}
        </div>
      </div>
    </div>

  </section>
  {/if}

  <section class="card section compact-section" id="settings-phone" aria-labelledby="phone-label">
    <div class="section-title">
      <h2 id="phone-label">Handy-Layout</h2>
      <span class="hint">gilt nur für dieses Gerät</span>
    </div>
    <p class="phone-text">
      Eigene Navigation und ruhige Listen fürs Handy — unabhängig von deinem Laptop.
    </p>
    <div class="segmented phone-seg" role="group" aria-labelledby="phone-label" style:--seg-cols={3} style:--seg-index={Math.max(0, ['auto', 'on', 'off'].indexOf(mp.mode))}>
      {#each [{ value: 'auto', label: 'Automatisch' }, { value: 'on', label: 'Immer' }, { value: 'off', label: 'Aus' }] as option (option.value)}
        <button
          class="seg"
          class:active={mp.mode === option.value}
          type="button"
          aria-pressed={mp.mode === option.value}
          on:click={() => patchMobilePref({ mode: option.value })}
        >
          {option.label}
        </button>
      {/each}
    </div>
    <p class="phone-state" aria-live="polite">{$mobileMode ? 'Handy-Layout ist auf diesem Gerät aktiv.' : 'Desktop-Layout ist auf diesem Gerät aktiv.'}</p>

    {#if $mobileMode || mp.mode === 'on'}
      <div class="phone-opts">
        <div class="layout-block">
          <label class="setting-row-inline phone-toggle-row">
            <div>
              <span class="accent-label">Ruhiges Heute</span>
              <span class="setting-sub">Schnell-Links auf Heute ausblenden</span>
            </div>
            <input
              class="phone-switch"
              type="checkbox"
              checked={mp.calmToday}
              on:change={(e) => patchMobilePref({ calmToday: e.currentTarget.checked })}
            />
          </label>
        </div>

        <details class="advanced-disclosure">
          <summary class="advanced-summary">
            <span>Erweitert</span>
            <span class="advanced-hint">Dock, Dichte & Kalender-Start</span>
            <span class="advanced-chev" aria-hidden="true"><Icon name="chevronDown" size={15} /></span>
          </summary>
          <div class="advanced-body">
            <div class="layout-block">
              <div class="setting-row-inline">
                <div>
                  <span class="accent-label" id="phone-dock-label">Navigationsleiste</span>
                  <span class="setting-sub">Schwebendes Dock oder volle Breite unten</span>
                </div>
                <div class="segmented inline cols-2" role="group" aria-labelledby="phone-dock-label" style:--seg-cols={2} style:--seg-index={mp.dock === 'docked' ? 1 : 0}>
                  {#each [{ value: 'floating', label: 'Schwebend' }, { value: 'docked', label: 'Angedockt' }] as opt (opt.value)}
                    <button class="seg" class:active={mp.dock === opt.value} type="button" aria-pressed={mp.dock === opt.value} on:click={() => patchMobilePref({ dock: opt.value })}>
                      {opt.label}
                    </button>
                  {/each}
                </div>
              </div>
            </div>

            <div class="layout-block">
              <div class="setting-row-inline">
                <div>
                  <span class="accent-label" id="phone-density-label">Listen-Dichte</span>
                  <span class="setting-sub">Abstände in Aufgaben und Listen</span>
                </div>
                <div class="segmented inline cols-2" role="group" aria-labelledby="phone-density-label" style:--seg-cols={2} style:--seg-index={mp.density === 'compact' ? 1 : 0}>
                  {#each [{ value: 'comfortable', label: 'Normal' }, { value: 'compact', label: 'Kompakt' }] as opt (opt.value)}
                    <button class="seg" class:active={mp.density === opt.value} type="button" aria-pressed={mp.density === opt.value} on:click={() => patchMobilePref({ density: opt.value })}>
                      {opt.label}
                    </button>
                  {/each}
                </div>
              </div>
            </div>

            <div class="layout-block">
              <div class="setting-row-inline">
                <div>
                  <span class="accent-label" id="phone-cal-label">Kalender-Start</span>
                  <span class="setting-sub">Standard-Ansicht in Plan auf diesem Gerät</span>
                </div>
                <div class="segmented inline" role="group" aria-labelledby="phone-cal-label" style:--seg-cols={4} style:--seg-index={Math.max(0, ['day', 'week', 'month', 'agenda'].indexOf(mp.calendarStart))}>
                  {#each [{ value: 'day', label: 'Tag' }, { value: 'week', label: 'Woche' }, { value: 'month', label: 'Monat' }, { value: 'agenda', label: 'Agenda' }] as opt (opt.value)}
                    <button class="seg" class:active={mp.calendarStart === opt.value} type="button" aria-pressed={mp.calendarStart === opt.value} on:click={() => { patchMobilePref({ calendarStart: opt.value }); calendarPrefs.update((p) => ({ ...p, view: opt.value })); }}>
                      {opt.label}
                    </button>
                  {/each}
                </div>
              </div>
            </div>
          </div>
        </details>
      </div>
    {/if}
  </section>

  {:else if category === 'calendar'}
  <section class="card section compact-section" id="settings-calendar-experience" aria-labelledby="calendar-view-title">
    <div class="section-title">
      <h2 id="calendar-view-title">Ansicht & Verhalten</h2>
      <span class="hint">gilt für dieses Gerät</span>
    </div>
    <div class="settings-rows">
      <div class="setting-row-inline">
        <div>
          <span class="accent-label" id="cal-mode-label">Kalender-Modus</span>
          <span class="setting-sub">Workspace mit Zoom oder klassische Ansicht</span>
        </div>
        <div
          class="segmented inline cols-2"
          role="group"
          aria-labelledby="cal-mode-label"
          style:--seg-cols={2}
          style:--seg-index={calendarExpMode === 'classic' ? 1 : 0}
        >
          <button
            class="seg"
            class:active={calendarExpMode === 'workspace'}
            type="button"
            aria-pressed={calendarExpMode === 'workspace'}
            on:click={() => calendarExperiencePref.set({ mode: 'workspace', migrated: true })}
          >Workspace</button>
          <button
            class="seg"
            class:active={calendarExpMode === 'classic'}
            type="button"
            aria-pressed={calendarExpMode === 'classic'}
            on:click={() => calendarExperiencePref.set({ mode: 'classic', migrated: true })}
          >Klassisch</button>
        </div>
      </div>

      {#if calendarExpMode === 'workspace'}
        <div class="setting-row-inline">
          <div>
            <span class="accent-label" id="month-flow-label">Monate blättern</span>
            <span class="setting-sub">Seitlich pro Monat oder senkrecht pro Woche</span>
          </div>
          <div
            class="segmented inline cols-2"
            role="group"
            aria-labelledby="month-flow-label"
            style:--seg-cols={2}
            style:--seg-index={$calendarPrefs.monthFlow === 'vertical' ? 1 : 0}
          >
            <button
              class="seg"
              class:active={$calendarPrefs.monthFlow !== 'vertical'}
              type="button"
              aria-pressed={$calendarPrefs.monthFlow !== 'vertical'}
              on:click={() => calendarPrefs.update((p) => ({ ...p, monthFlow: 'horizontal' }))}
            >Seitlich</button>
            <button
              class="seg"
              class:active={$calendarPrefs.monthFlow === 'vertical'}
              type="button"
              aria-pressed={$calendarPrefs.monthFlow === 'vertical'}
              on:click={() => calendarPrefs.update((p) => ({ ...p, monthFlow: 'vertical' }))}
            >Senkrecht</button>
          </div>
        </div>
      {/if}

      <div class="setting-row-inline">
        <div>
          <span class="accent-label" id="cal-24h-label">Zeitachse (24 h)</span>
          <span class="setting-sub">Ganzen Tag (00–24 Uhr) statt nur Schulzeiten</span>
        </div>
        <div
          class="segmented inline cols-2"
          role="group"
          aria-labelledby="cal-24h-label"
          style:--seg-cols={2}
          style:--seg-index={$calendarPrefs.fullDay ? 1 : 0}
        >
          <button
            class="seg"
            class:active={!$calendarPrefs.fullDay}
            type="button"
            aria-pressed={!$calendarPrefs.fullDay}
            on:click={() => calendarPrefs.update((p) => ({ ...p, fullDay: false }))}
          >Schultag</button>
          <button
            class="seg"
            class:active={!!$calendarPrefs.fullDay}
            type="button"
            aria-pressed={!!$calendarPrefs.fullDay}
            on:click={() => calendarPrefs.update((p) => ({ ...p, fullDay: true }))}
          >24 h</button>
        </div>
      </div>

      <div class="setting-row-inline">
        <div>
          <span class="accent-label" id="cal-wknd-label">Wochenende</span>
          <span class="setting-sub">Sa & So nur bei Terminen oder immer anzeigen</span>
        </div>
        <div
          class="segmented inline cols-2"
          role="group"
          aria-labelledby="cal-wknd-label"
          style:--seg-cols={2}
          style:--seg-index={$calendarPrefs.weekend ? 1 : 0}
        >
          <button
            class="seg"
            class:active={!$calendarPrefs.weekend}
            type="button"
            aria-pressed={!$calendarPrefs.weekend}
            on:click={() => calendarPrefs.update((p) => ({ ...p, weekend: false }))}
          >Automatisch</button>
          <button
            class="seg"
            class:active={!!$calendarPrefs.weekend}
            type="button"
            aria-pressed={!!$calendarPrefs.weekend}
            on:click={() => calendarPrefs.update((p) => ({ ...p, weekend: true }))}
          >Immer</button>
        </div>
      </div>
    </div>
  </section>

  <PlanningSettings mode="calendars" />

  {:else if category === 'study'}
  <section class="card section" id="settings-programs" aria-labelledby="programs-title">
    <div class="section-title">
      <h2 id="programs-title">Programme</h2>
      <span class="hint">EMVs und BM</span>
    </div>
    <div class="program-list">
      {#each programs as program (program.id)}
        <div class="program-row">
          <span class="dot" style:--dot={program.accent} aria-hidden="true"></span>
          <span class="program-text">
            <span class="program-name">{program.name}</span>
            <span class="program-code mono">{program.code}</span>
          </span>
          <button class="btn btn-sm btn-ghost" type="button" on:click={() => openProgram(program)}>
            <Icon name="edit" size={14} /> Bearbeiten
          </button>
        </div>
      {/each}
    </div>
  </section>

  <section class="card section" id="settings-focus" aria-labelledby="focus-title">
    <div class="section-title">
      <h2 id="focus-title">Fokus-Timer</h2>
      <span class="hint">gilt auch auf der Seite Fokus</span>
    </div>
    <FocusSettings />
    <p class="muted small">Diese Werte bleiben auf diesem Gerät.</p>
  </section>
  {:else if category === 'schedule'}
  <TimetableSettings />

  <PlanningSettings mode="planning" />

  {:else if category === 'notifications'}
  <section class="card section" id="settings-email" aria-labelledby="email-title">
    <button class="section-title-btn" type="button" aria-expanded={remindersOpen} aria-controls="settings-reminders-body" on:click={() => (remindersOpen = !remindersOpen)}>
      <h2 id="email-title">Erinnerungen</h2>
      <span class="badge" class:is-busy={remindersBusy} class:is-error={!!remindersError}>
        <span class="sync-dot" aria-hidden="true"></span>
        nicht verfügbar
      </span>
      <span class="section-toggle" class:open={remindersOpen} aria-hidden="true">
        <Icon name="chevronDown" size={15} />
      </span>
    </button>

    {#if remindersOpen}
    <div id="settings-reminders-body" class="section-body">
    <div class="setup-notice" role="status">
      <span class="notice-mark" aria-hidden="true">i</span>
      <div>
        <strong>E-Mail-Erinnerungen sind in dieser Version noch nicht verfügbar.</strong>
        <p>Aktuell werden für kein Konto E-Mails versendet. Für Fokus-Runden kannst du <a href="#/settings/learning">Browser-Benachrichtigungen unter Lernen</a> aktivieren.</p>
      </div>
    </div>

    {#if signedIn}
      <div>
        <label class="field">
          <span>E-Mail</span>
          <input class="input" type="email" bind:value={remindersEmail} placeholder="name@beispiel.ch" on:change={saveReminders} />
        </label>
        <label class="field">
          <span>Tag</span>
          <select class="select" bind:value={remindersDay} on:change={saveReminders}>
            {#each WEEKDAYS as day (day.value)}
              <option value={day.value}>{day.label}</option>
            {/each}
          </select>
        </label>
        <label class="field">
          <span>Inhalt</span>
          <select class="select" bind:value={remindersContent} on:change={saveReminders}>
            <option value="todo">Als To-Do-Liste (Hausaufgaben + Prüfungen fällig morgen)</option>
            <option value="summary">Als Zusammenfassung</option>
            <option value="none">Kein Inhalt</option>
          </select>
        </label>
        <label class="pref-row">
          <input type="checkbox" bind:checked={remindersOptIn} disabled />
          <span>Erinnerungen aktivieren (bald verfügbar)</span>
        </label>
      </div>
      {#if remindersError}<p class="error small" role="alert">{remindersError}</p>{/if}
      {#if remindersMessage}<p class="muted small">{remindersMessage}</p>{/if}
    {/if}
    </div>
    {/if}
  </section>

  {:else if category === 'ai'}
  <section class="card section" id="settings-ai" aria-labelledby="ai-title">
    <div class="section-title">
      <h2 id="ai-title">KI-Assistent</h2>
      <span class="hint">optional</span>
    </div>
    <AiSettings />
  </section>

  <section class="card section" id="settings-connector" aria-labelledby="connector-title">
    <div class="section-title">
      <h2 id="connector-title">In Claude und ChatGPT nutzen</h2>
      <span class="hint">optional</span>
    </div>
    <ConnectorSettings />
  </section>

  {:else if category === 'account'}
  <AccountSettings />

  {:else if category === 'data'}
  <section class="card section" id="settings-cloud" aria-labelledby="sync-title">
    <div class="section-title">
      <h2 id="sync-title">Cloud</h2>
      <span class="sync-badge" class:on={signedIn && !$cloud.lastError} class:busy={$cloud.syncing} class:error={!!$cloud.lastError} class:pending={$cloud.syncPending && !$cloud.syncing}>
        <span class="sync-dot" aria-hidden="true"></span>
        {syncStateLabel}
      </span>
    </div>

    {#if !$cloud.configured}
      <div class="setup-notice" role="status">
        <span class="notice-mark" aria-hidden="true">i</span>
        <div><strong>Cloud ist noch nicht eingerichtet.</strong><p>Lokale Daten funktionieren weiterhin wie gewohnt.</p></div>
      </div>
    {:else if !signedIn}
      <div class="auth-layout">
        <div class="auth-card">
          <div class="auth-card-heading">
            <h3>{authMode === 'signin' ? 'Anmelden' : 'Konto erstellen'}</h3>
          </div>
          <form class="auth-form" on:submit|preventDefault={authMode === 'signin' ? doSignIn : doSignUp}>
            <label class="field">
              <span>E-Mail</span>
              <input class="input" type="email" bind:value={authEmail} autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="name@beispiel.ch" required />
            </label>
            <div class="field">
              <label for="auth-password-input">Passwort</label>
              <div class="password-control">
                <input id="auth-password-input" class="input" type={showAuthPassword ? 'text' : 'password'} bind:value={authPassword} autocomplete={authMode === 'signin' ? 'current-password' : 'new-password'} minlength={authMode === 'signup' ? 8 : 1} placeholder={authMode === 'signup' ? 'Mindestens 8 Zeichen' : 'Passwort'} required />
                <button type="button" class="password-toggle" aria-label={showAuthPassword ? 'Passwort verbergen' : 'Passwort anzeigen'} aria-pressed={showAuthPassword} on:click={() => (showAuthPassword = !showAuthPassword)}>{showAuthPassword ? 'Verbergen' : 'Anzeigen'}</button>
              </div>
            </div>
            <button class="btn btn-primary auth-submit" type="submit" disabled={authBusy || !authEmail.trim() || !authPassword}>
              {authBusy ? 'Bitte warten…' : authMode === 'signin' ? 'Anmelden' : 'Konto erstellen'}
            </button>
          </form>
          <p class="legal-note">
            {authMode === 'signup' ? 'Mit dem Konto gelten die' : 'Es gelten die'} <a href="/nutzungsbedingungen.html" target="_blank" rel="noopener">Nutzungsbedingungen</a>. Wie deine Daten verarbeitet werden, steht im <a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a>.
          </p>
          <div class="auth-links">
            {#if authMode === 'signin'}
              <button class="text-button" type="button" on:click={requestPasswordReset} disabled={authBusy}>Passwort vergessen?</button>
              <button class="text-button" type="button" on:click={() => setAuthMode('signup')}>Konto erstellen</button>
            {:else}
              <button class="text-button" type="button" on:click={() => setAuthMode('signin')}>Schon ein Konto? Anmelden</button>
            {/if}
          </div>
        </div>
      </div>    {:else}
      <div class="sync-dashboard">
        <div class="sync-identity">
          <span class="account-avatar" aria-hidden="true">{($cloud.name || $cloud.email || 'S').slice(0, 1).toUpperCase()}</span>
          <div class="identity-copy"><strong>{$cloud.name || $cloud.email}</strong><span>{$cloud.name ? $cloud.email : 'Dein Study-Hub-Konto'}</span></div>
          <a class="btn btn-sm" href="#/settings/account">Konto verwalten</a>
        </div>
        <div class="sync-details">
          <div><span class="detail-label">Letzte Synchronisierung</span><strong>{$cloud.lastSynced}</strong></div>
          <div><span class="detail-label">Verbindung</span><strong>{$cloud.online ? 'Internet verfügbar' : 'Offline'}</strong></div>
        </div>
        <div class="sync-actions">
          <button class="btn btn-primary" type="button" on:click={() => syncNow(true)} disabled={$cloud.syncing || !$cloud.online}>
            {$cloud.syncing ? 'Synchronisiert…' : 'Jetzt synchronisieren'}
          </button>
          <button class="btn" type="button" on:click={() => syncNow(false)} disabled={$cloud.syncing || !$cloud.online}>
            Cloud-Daten laden
          </button>
          <button class="btn btn-ghost" type="button" on:click={doSignOut} disabled={authBusy}>Abmelden</button>
        </div>
        <p class="sync-background-note">
          <span class="background-dot" aria-hidden="true"></span>
          {#if !$cloud.online}Änderungen bleiben auf diesem Gerät und werden bei Internetverbindung automatisch synchronisiert.
          {:else if $cloud.syncPending}Änderungen warten auf die nächste Synchronisierung.
          {:else}Änderungen werden automatisch im Hintergrund synchronisiert.{/if}
        </p>
      </div>
      {#if $cloud.message}<p class="muted small auth-feedback success" role="status">{$cloud.message}</p>{/if}
      {#if $cloud.lastError}
        <div class="sync-error" role="alert">
          <strong>{$cloud.lastError.title}</strong>
          <span>{$cloud.lastError.action}</span>
          <details>
            <summary>Technische Details ({$cloud.lastError.code})</summary>
            <code>{$cloud.lastError.technical}</code>
          </details>
        </div>
      {/if}
    {/if}

    {#if authMessage}<p class="auth-feedback success" role="status">{authMessage}</p>{/if}
    {#if authError}<p class="auth-feedback error" role="alert">{authError}</p>{/if}
    <p class="muted small">
      <strong>Hinweis:</strong> Angehängte PDFs und Fotos werden nicht über die Cloud synchronisiert — sichere sie über <strong>Backup (.zip)</strong> (Zuletzt: {lastExport}).
    </p>
  </section>

  <section class="card section" id="settings-data" aria-labelledby="backup-title">
    <div class="section-title">
      <h2 id="backup-title">Backup</h2>
      <span class="hint">Zuletzt: {lastExport}</span>
    </div>
    <p class="muted small">
      ZIP sichert Daten inkl. PDFs und Fotos. JSON sichert nur Textdaten.
    </p>
    <div class="button-row">
      <button class="btn btn-primary" type="button" on:click={doFullExport} disabled={busy}>
        <Icon name="download" size={15} /> Mit Dateien (.zip)
      </button>
      <button class="btn" type="button" on:click={doExport} disabled={busy}>
        <Icon name="file" size={15} /> Nur Daten (.json)
      </button>
      <button class="btn" type="button" on:click={() => importInput?.click()} disabled={busy}>
        <Icon name="upload" size={15} /> Importieren
      </button>
      <input
        class="sr-only"
        type="file"
        accept="application/json,.json,application/zip,.zip"
        aria-label="Datensicherung importieren"
        tabindex="-1"
        bind:this={importInput}
        on:change={onImport}
      />
    </div>
    {#if settings.changeCount >= 25 && (reminderDismissed === false || settings.changeCount >= reminderDismissedAtChangeCount)}
      <div class="reminder-banner">
        <p class="reminder">
          {signedIn
            ? `${settings.changeCount} Änderungen sind noch nicht synchronisiert.`
            : `${settings.changeCount} Änderungen sind noch nicht gesichert.`}
        </p>
        <div class="reminder-actions">
          {#if signedIn}
            <button class="btn btn-primary btn-xs" type="button" on:click={() => syncNow(true)} disabled={$cloud.syncing}>
              {$cloud.syncing ? 'Synchronisiert…' : 'Jetzt synchronisieren'}
            </button>
          {:else}
            <button class="btn btn-primary btn-xs" type="button" on:click={doExport} disabled={busy}>
              {busy ? 'Exportiert…' : 'Backup exportieren'}
            </button>
          {/if}
          <button class="icon-btn icon-btn-sm" type="button" on:click={() => { reminderDismissed = true; reminderDismissedAtChangeCount = settings.changeCount + 25; }} aria-label="Erinnerung ausblenden">
            <Icon name="x" size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    {/if}
  </section>

  <DataSafety />

  <section class="card section danger" id="settings-reset" aria-labelledby="reset-title">
    <div class="section-title">
      <h2 id="reset-title">Zurücksetzen</h2>
    </div>
    <p class="muted small">Löscht alle Daten und Dateien auf diesem Gerät. Exportiere vorher ein Backup.</p>
    <div class="button-row">
      <button class="btn btn-danger" type="button" on:click={() => (resetOpen = true)}>Alles löschen</button>
    </div>
  </section>
  {:else if category === 'changelog'}
  <section class="card section" id="settings-changelog" aria-label="Was ist neu">
    <ChangelogView />
  </section>
  {/if}
</SettingsLayout>
</div>

<Modal open={!!programEditing} title="Programm bearbeiten" on:close={() => (programEditing = null)}>
  <div class="stack">
    <label class="field">
      <span>Name</span>
      <input class="input" bind:value={programName} data-autofocus />
    </label>
    <label class="field">
      <span>Kürzel</span>
      <input class="input" bind:value={programCode} />
    </label>
    <div class="field">
      <span>Farbe</span>
      <ColorPicker
        bind:value={programColor}
        label="Programmfarbe"
        presets={COLOR_PRESETS}
      />
    </div>
  </div>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={() => (programEditing = null)}>Abbrechen</button>
    <button class="btn btn-primary" type="button" on:click={saveProgram}>Speichern</button>
  </svelte:fragment>
</Modal>

<Modal open={resetOpen} title="Alles löschen" on:close={() => (resetOpen = false)}>
  <p>Alle Module, Notizen, Hausaufgaben, Prüfungen, Links und lokalen Dateien werden entfernt. Das lässt sich nicht rückgängig machen.</p>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={() => (resetOpen = false)}>Abbrechen</button>
    <button class="btn btn-danger" type="button" on:click={doReset}>Löschen</button>
  </svelte:fragment>
</Modal>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: clamp(14px, 2vw, 20px);
    width: min(100%, 960px);
  }
  .page.settings-page {
    width: 100%;
    max-width: 1120px;
  }
  .section {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: clamp(16px, 2.5vw, 24px);
    border-color: var(--rule);
    border-radius: var(--radius-card);
    background: var(--surface);
    box-shadow: var(--glass-highlight), var(--card-shadow);
    scroll-margin-top: 110px;
  }
  .section.compact-section {
    gap: 8px;
    padding: 14px 18px;
    box-shadow: none;
  }
  .section.compact-section .section-title {
    margin-bottom: 0;
    padding-bottom: 0;
  }
  .section.compact-section .section-title h2 {
    font-size: 0.9375rem;
  }
  .section.danger {
    border-color: color-mix(in srgb, var(--danger) 28%, var(--rule));
    background: var(--surface);
  }
  .section-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
    margin-bottom: 2px;
  }
  .section-head-end {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-left: auto;
  }
  .section-title h2,
  .section-title-btn h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--ink);
  }
  .section-title-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: calc(100% + 16px);
    margin: -6px -8px;
    padding: 6px 8px;
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--motion-quick), transform 80ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .section-title-btn:hover {
      background: var(--surface-2);
    }
    .section-title-btn:hover .section-toggle {
      color: var(--accent-strong);
    }
  }
  .section-title-btn:active {
    transform: scale(0.995);
  }
  .section-title-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .auth-card {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--space-3);
    max-width: none;
    padding: 0;
    border: 0;
    background: transparent;
  }
  .auth-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: none;
  }
  .password-control {
    position: relative;
    display: flex;
    align-items: center;
  }
  .password-control .input {
    padding-right: 88px;
  }
  .password-toggle {
    position: absolute;
    right: 6px;
    min-height: 30px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .password-toggle:active {
    transform: scale(0.96);
  }
  @media (hover: hover) and (pointer: fine) {
    .password-toggle:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  .auth-submit {
    width: 100%;
    min-height: 40px;
    margin-top: var(--space-1);
  }
  .auth-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .text-button {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 2px 6px;
    margin-left: -6px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--accent-strong);
    font-size: var(--text-sm);
    font-weight: 500;
    text-decoration: none;
    transition: background-color var(--motion-quick), color var(--motion-quick);
  }
  .text-button:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .text-button:hover {
      background: var(--accent-soft);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .text-button:disabled:hover {
      color: var(--ink-3);
      background: transparent;
      text-decoration: none;
      cursor: not-allowed;
    }
  }
  .text-button:disabled {
    color: var(--ink-3);
    background: transparent;
    text-decoration: none;
    cursor: not-allowed;
  }
  .hint,
  .small {
    font-size: var(--text-xs);
  }
  .hint {
    color: var(--ink-3);
  }
  .program-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .program-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 50px;
    padding: 6px 10px;
    border: 1px solid transparent;
    border-radius: var(--radius-2);
    transition: background-color var(--motion), border-color var(--motion);
  }
  @media (hover: hover) and (pointer: fine) {
    .program-row:hover {
      border-color: var(--rule);
      background: var(--surface);
    }
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--dot, var(--accent));
    flex: none;
  }
  .program-text {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    flex: 1;
  }
  .program-name {
    font-weight: 600;
    font-size: var(--text-sm);
    letter-spacing: -0.01em;
  }
  .program-code {
    font-size: 10px;
    color: var(--ink-3);
  }
  .segmented {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--seg-cols, 3), minmax(0, 1fr));
    gap: 0;
    max-width: 440px;
    padding: 3px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-control);
    background: var(--surface-2);
  }
  .segmented.inline {
    flex: none;
    max-width: none;
  }
  .segmented.cols-2 {
    min-width: min(212px, 100%);
  }
  .segmented.cols-5 {
    min-width: min(440px, 100%);
  }
  .segmented.none::before {
    opacity: 0;
  }
  .segmented::before {
    content: '';
    position: absolute;
    z-index: 0;
    top: 3px;
    bottom: 3px;
    left: 3px;
    width: calc((100% - 6px) / var(--seg-cols, 3));
    border-radius: var(--radius-inner);
    background: var(--seg-thumb);
    box-shadow: var(--glass-highlight), 0 1px 2px rgb(0 0 0 / 0.08), 0 0 0 0.5px var(--rule);
    transform: translateX(calc(var(--seg-index, 0) * 100%));
    transition: transform 200ms var(--ease-out);
    pointer-events: none;
  }
  .seg {
    position: relative;
    z-index: 1;
    min-width: 0;
    min-height: 32px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--radius-inner);
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: color var(--motion-quick), transform 80ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .seg:hover:not(.active) {
      color: var(--ink);
    }
  }
  .seg.active {
    color: var(--ink);
    font-weight: 600;
  }
  .seg:active {
    transform: scale(0.97);
  }
  .seg:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  @media (max-width: 600px) {
    .segmented.inline {
      width: 100%;
      min-width: 0;
    }
  }
  @media (pointer: coarse) {
    .seg {
      min-height: 40px;
    }
  }
  .theme-grid {
    display: grid;
    gap: var(--space-4);
  }
  @media (min-width: 900px) {
    .theme-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: center;
      gap: var(--space-6);
    }
  }
  .accent-block {
    min-width: 0;
    display: grid;
    gap: var(--space-2);
  }
  .layout-block {
    display: grid;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
  .layout-block.first {
    margin-top: var(--space-1);
  }
  .phone-text,
  .phone-state {
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.5;
  }
  .phone-text {
    margin: 2px 0 10px;
    max-width: 60ch;
  }
  .phone-state {
    margin-top: 8px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .phone-seg {
    max-width: 420px;
  }
  .phone-opts {
    margin-top: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--rule-soft);
  }
  .phone-toggle-row {
    cursor: pointer;
    min-height: 44px;
  }
  .phone-switch {
    position: relative;
    flex: none;
    width: 42px;
    height: 24px;
    margin: 0;
    border: 1px solid var(--rule-strong);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    appearance: none;
    cursor: pointer;
    transition: background-color var(--motion), border-color var(--motion);
  }
  .phone-switch::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--ink-3);
    transition: transform var(--motion), background-color var(--motion);
  }
  .phone-switch:checked {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .phone-switch:checked::before {
    background: var(--accent);
    transform: translateX(18px);
  }
  .phone-switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .layout-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--space-3);
  }
  .layout-opt {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3);
    border: 0;
    border-radius: 12px;
    background: var(--surface-2);
    box-shadow: inset 0 0 0 1px var(--rule);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    transition: box-shadow var(--motion-quick), background-color var(--motion-quick), transform 100ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .layout-opt:hover {
      background: var(--surface-tint);
    }
  }
  .layout-opt:active {
    transform: scale(0.98);
  }
  .layout-opt.active {
    background: var(--surface);
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .layout-text {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .layout-text strong {
    font-size: var(--text-sm);
    font-weight: 650;
  }
  .layout-text span {
    color: var(--ink-2);
    font-size: 0.75rem;
    line-height: 1.35;
  }
  /* Tiny window sketches of each layout. */
  .layout-preview {
    display: flex;
    flex: none;
    gap: 3px;
    width: 76px;
    height: 52px;
    padding: 4px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--accent) 12%, var(--surface-tint));
    box-shadow: inset 0 0 0 0.5px var(--frame-edge);
  }
  .layout-preview.classic {
    gap: 0;
    padding: 0;
    overflow: hidden;
    background: var(--bg);
  }
  .lp-side {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 20px;
    padding: 3px 2px;
  }
  .layout-preview.classic .lp-side {
    padding: 5px 3px;
    background: var(--surface);
    border-right: 1px solid var(--rule);
  }
  .lp-side i {
    display: block;
    height: 4px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--ink) 22%, transparent);
  }
  .layout-preview.zen .lp-side i:first-child {
    height: 9px;
    background: color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .lp-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    padding: 5px;
    border-radius: 5px;
    background: var(--surface);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
  }
  .layout-preview.classic .lp-main {
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .lp-main i {
    display: block;
    height: 5px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--ink) 14%, transparent);
  }
  .lp-main i:first-child {
    width: 60%;
    background: color-mix(in srgb, var(--ink) 30%, transparent);
  }
  .accent-label {
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .settings-rows {
    display: flex;
    flex-direction: column;
  }
  .settings-rows > .setting-row-inline {
    padding: 12px 0;
    border-top: 1px solid var(--rule);
  }
  .settings-rows > .setting-row-inline:first-child {
    padding-top: 4px;
    border-top: 0;
  }
  .settings-rows > .setting-row-inline:last-child {
    padding-bottom: 2px;
  }
  .setting-row-inline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .setting-sub {
    display: block;
    font-size: var(--text-xs);
    color: var(--ink-3);
    margin-top: 2px;
  }
  .accent-current {
    margin-left: var(--space-1);
    color: var(--ink);
    font-weight: 500;
  }
  /* macOS System Settings: a row of round swatches, the chosen one ringed. */
  .accent-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .accent-opt {
    position: relative;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    transition: transform 160ms var(--ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .accent-opt:hover .swatch {
      transform: scale(1.08);
    }
  }
  .accent-opt:active {
    transform: scale(0.94);
  }
  .accent-opt::after {
    content: '';
    position: absolute;
    inset: -3px;
    border-radius: 50%;
    box-shadow: 0 0 0 2px var(--accent);
    opacity: 0;
    transform: scale(0.8);
    transition: opacity 200ms var(--ease-out), transform 200ms var(--ease-out);
  }
  .accent-opt.active::after {
    opacity: 1;
    transform: scale(1);
  }
  .accent-opt .swatch {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: inset 0 0 0 0.5px rgb(0 0 0 / 0.22);
    transition: transform 140ms var(--ease-out);
  }
  .accent-opt.active .swatch::after {
    content: '';
    display: block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent-ink);
  }
  .accent-opt.own,
  .accent-opt.own::after {
    --accent: var(--own);
    --accent-ink: #ffffff;
  }
  .accent-own {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 28px;
    padding: 0 10px;
    border: 1px solid var(--rule-strong);
    border-radius: 99px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
  }
  .accent-own:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .accent-own:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  .accent-own:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .accent-own input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    opacity: 0;
    cursor: pointer;
  }
  @media (pointer: coarse) {
    .accent-own {
      min-height: 44px;
    }
    .accent-opt {
      width: 44px;
      height: 44px;
    }
    .accent-opt .swatch {
      width: 30px;
      height: 30px;
    }
  }
  .button-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .reminder {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-2);
    background: var(--warn-soft);
    color: var(--warn);
    font-size: var(--text-xs);
  }
  .sync-badge {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: var(--space-2);
    padding: 7px 10px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 650;
  }
  .sync-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ink-3);
  }
  .sync-badge.on {
    border-color: color-mix(in srgb, var(--ok) 25%, var(--rule));
    background: var(--ok-soft);
    color: var(--ok);
  }
  .sync-badge.on .sync-dot {
    background: var(--ok);
  }
  .sync-badge.busy .sync-dot {
    background: var(--accent);
  }
  .sync-badge.pending {
    border-color: color-mix(in srgb, var(--warn) 30%, var(--rule));
    background: var(--warn-soft);
    color: var(--warn);
  }
  .sync-badge.error {
    border-color: color-mix(in srgb, var(--danger) 35%, var(--rule));
    background: var(--danger-soft);
    color: var(--danger);
  }
  .sync-badge.error .sync-dot {
    background: var(--warn);
  }
  .sync-error {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    max-width: 820px;
    padding: 15px;
    border: 1px solid var(--warn);
    border-radius: 13px;
    background: var(--warn-soft);
    color: var(--warn);
    font-size: var(--text-xs);
    line-height: 1.55;
  }
  .sync-error strong {
    color: var(--danger);
    font-size: var(--text-sm);
  }
  .sync-error > span {
    color: var(--ink);
    font-size: var(--text-sm);
  }
  .sync-error details {
    margin-top: 4px;
    color: var(--ink-2);
  }
  .sync-error code {
    display: block;
    margin-top: var(--space-1);
    font-family: var(--font-mono);
    font-size: 10px;
    word-break: break-word;
  }
  .error {
    color: var(--danger);
  }
  .pref-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 9px 11px;
    border: 1px solid var(--rule);
    border-radius: 11px;
    background: color-mix(in srgb, var(--surface) 80%, transparent);
    font-size: var(--text-sm);
  }
  .pref-row:has(input:disabled) {
    color: var(--ink-3);
    cursor: not-allowed;
  }
  .auth-layout {
    display: block;
    max-width: 460px;
  }
  .auth-card-heading {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .auth-card-heading h3 {
    font-size: var(--text-lg);
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .auth-form .field {
    gap: 7px;
  }
  .auth-form .field > span:first-child,
  .auth-form .field > label:first-child {
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .auth-form .input {
    min-height: 42px;
  }
  .auth-form .input::placeholder {
    color: var(--ink-3);
    opacity: 0.72;
  }
  .auth-feedback {
    max-width: 720px;
    margin: 0;
    padding: 11px 13px;
    border: 1px solid var(--rule);
    border-radius: 11px;
    background: var(--surface);
    font-size: var(--text-sm);
    line-height: 1.55;
  }
  .auth-feedback.success {
    border-color: color-mix(in srgb, var(--ok) 36%, var(--rule));
    background: var(--ok-soft);
    color: var(--ok);
  }
  .auth-feedback.error {
    border-color: color-mix(in srgb, var(--danger) 40%, var(--rule));
    background: var(--danger-soft);
    color: var(--danger);
  }
  .setup-notice {
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: 620px;
    padding: 15px;
    border: 1px solid var(--rule);
    border-radius: 13px;
    background: var(--surface-2);
  }
  .setup-notice p {
    margin-top: 3px;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .notice-mark {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    border-radius: var(--radius-medium);
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .sync-dashboard {
    overflow: hidden;
    border: 1px solid var(--rule-soft);
    border-radius: 14px;
    background: var(--surface-sunken);
  }
  .sync-identity {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 17px 18px;
  }
  .account-avatar {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    flex: none;
    border-radius: 14px;
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-size: 1rem;
    font-weight: 750;
  }
  .identity-copy {
    display: flex;
    min-width: 0;
    flex-direction: column;
    flex: 1;
  }
  .identity-copy strong {
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--text-sm);
  }
  .identity-copy span,
  .detail-label {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .sync-details {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    padding: 0 18px 16px 72px;
  }
  .sync-details > div {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .sync-details strong {
    font-size: var(--text-sm);
  }
  .sync-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 9px;
    padding: 14px 18px;
    border-top: 1px solid var(--rule);
    background: var(--surface-2);
  }
  .sync-background-note {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 11px 18px;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .background-dot {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 50%;
    background: var(--ok);
  }
  @media (max-width: 560px) {
    .section {
      padding: 16px;
      border-radius: 15px;
    }
    .sync-identity {
      flex-wrap: wrap;
      padding: 14px;
    }
    .sync-details {
      padding: 0 14px 14px;
    }
    .sync-actions {
      padding: 13px 14px;
    }
    .sync-background-note {
      align-items: flex-start;
      padding: 11px 14px;
    }
    .button-row .btn,
    .sync-actions .btn {
      flex: 1 1 auto;
    }
  }

  #settings-cloud {
    background: var(--surface);
    border-color: var(--rule);
    box-shadow: none;
  }

  /* Checkboxes as compact switches */
  .pref-row input[type='checkbox'] {
    position: relative;
    flex: none;
    width: 34px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--rule-strong);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    appearance: none;
    cursor: pointer;
    transition: background-color var(--motion), border-color var(--motion);
  }
  .pref-row input[type='checkbox']:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .pref-row input[type='checkbox']::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ink-3);
    transition: transform var(--motion), background-color var(--motion);
  }
  .pref-row input[type='checkbox']:checked {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .pref-row input[type='checkbox']:checked::before {
    background: var(--accent);
    transform: translateX(14px);
  }
  .pref-row input[type='checkbox']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .pref-row input[type='checkbox'],
    .pref-row input[type='checkbox']::before {
      transition: none;
    }
  }

  .section-toggle {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    flex: none;
    margin-left: auto;
    color: var(--ink-3);
    transition: transform var(--motion), color var(--motion);
  }
  .section-toggle :global(svg) {
    transition: transform var(--motion);
  }
  .section-toggle.open :global(svg) {
    transform: rotate(180deg);
  }
  .section-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  /* Lesson editor: one row per question, label on the left like a macOS form. */
  .reminder-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
    padding: 10px 10px 10px var(--space-4);
    margin-top: var(--space-3);
    border: 0;
    border-radius: 12px;
    background: var(--warn-soft);
    box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--warn) 30%, transparent);
  }
  .reminder-banner .reminder {
    display: flex;
    flex: 1 1 260px;
    align-items: center;
    gap: 10px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border-radius: 0;
    background: none;
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--ink);
  }
  .reminder-banner .reminder::before {
    content: '';
    width: 8px;
    height: 8px;
    flex: none;
    border-radius: 50%;
    background: var(--warn);
  }
  .reminder-actions { display: flex; align-items: center; gap: var(--space-2); flex-shrink: 0; }

  /* ---------- settings pages (SettingsLayout) ---------- */
  /* Übersicht: one row per area, status left, one action right. */
  .status-list {
    display: flex;
    flex-direction: column;
    margin: calc(-1 * var(--space-2)) 0;
    padding: 0;
    list-style: none;
  }
  .status-row {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 12px;
    padding: 10px 8px;
    margin-inline: -8px;
    border-radius: 10px;
    border-top: 1px solid var(--rule);
    transition: background-color var(--motion-quick);
  }
  .status-row:first-child {
    border-top: 0;
  }
  @media (hover: hover) and (pointer: fine) {
    .status-row:hover {
      background: var(--surface-soft);
    }
  }
  .status-icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 9px;
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .status-icon.ok {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .status-icon.warn {
    background: var(--warn-soft);
    color: var(--warn);
  }
  .status-icon.error {
    background: var(--danger-soft);
    color: var(--danger);
  }
  .status-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    color: inherit;
    text-decoration: none;
  }
  .status-text strong {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .status-text span {
    overflow: hidden;
    color: var(--ink-3);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (hover: hover) and (pointer: fine) {
    .status-text:hover strong {
      color: var(--accent-strong);
    }
  }
  .status-go {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    color: var(--ink-3);
  }
  @media (hover: hover) and (pointer: fine) {
    .status-go:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }

  /* Darstellung: the live preview */

  /* Rows: title and description left, control right (Lernen). */
  @media (max-width: 600px) {
    .setting-row-inline {
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
    }
    .status-row {
      grid-template-columns: 32px minmax(0, 1fr) auto;
      row-gap: 8px;
    }
    .status-go {
      grid-row: 1;
      grid-column: 3;
    }
    .status-row .btn {
      grid-row: 2;
      grid-column: 1 / -1;
      width: 100%;
    }
  }
  .legal-links {
    display: flex;
    gap: 8px;
    justify-content: center;
    margin: var(--space-3, 12px) 0 0;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .legal-links a,
  .legal-note a {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .legal-links a:hover,
    .legal-note a:hover {
      color: var(--ink, inherit);
    }
  }
  .legal-note {
    margin: 0;
    font-size: var(--text-xs);
    line-height: 1.45;
    color: var(--ink-3);
  }
  /* Looks: a small window drawn with each look's own colours. */
  .looks {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(168px, 44%), 1fr));
    gap: var(--space-3);
    margin: 4px 0 var(--space-4);
  }
  .look {
    display: grid;
    gap: 8px;
    padding: 0 0 4px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .look-window {
    display: flex;
    height: 108px;
    padding: 6px;
    border-radius: 12px;
    background: var(--chrome-neutral);
    box-shadow: 0 0 0 1px var(--rule-strong);
    overflow: hidden;
    transition: box-shadow var(--motion-quick), transform var(--motion-quick);
  }
  @media (hover: hover) and (pointer: fine) {
    .look:hover .look-window {
      transform: translateY(-1px);
    }
  }
  .look:active .look-window {
    transform: scale(0.97);
  }
  .look.active .look-window {
    box-shadow: 0 0 0 1px var(--surface), 0 0 0 3px var(--accent);
  }
  .look:focus-visible {
    outline: none;
  }
  .look:focus-visible .look-window {
    outline: 2px solid var(--accent);
    outline-offset: 4px;
  }
  .look-text strong,
  .look-text span {
    display: block;
    font-size: var(--text-xs);
    line-height: 1.4;
  }
  .look-text strong {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .look-text span {
    color: var(--ink-3);
  }
  .lw-side {
    display: flex;
    flex: 0 0 34px;
    flex-direction: column;
    gap: 6px;
    padding: 6px 7px 0 3px;
  }
  .lw-side i {
    height: 4px;
    border-radius: 2px;
    background: var(--ink-3);
    opacity: 0.45;
  }
  .lw-side i.on {
    background: var(--accent);
    opacity: 1;
  }
  .lw-page {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 5px;
    padding: 8px 10px;
    border-radius: 7px;
    background: var(--frame);
    box-shadow: 0 0 0 1px var(--rule);
    color: var(--ink);
  }
  .lw-page b {
    font-family: var(--font-display);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.1;
  }
  .lw-card {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 17px;
    padding: 0 6px;
    border-radius: 4px;
    background: var(--surface-2);
  }
  .lw-card i {
    width: 7px;
    height: 7px;
    border: 1px solid var(--ink-3);
    border-radius: 2px;
  }
  .lw-card i.on {
    border-color: var(--accent);
    background: var(--accent);
  }
  .lw-card u {
    flex: 0 0 55%;
    height: 3px;
    border-radius: 2px;
    background: var(--ink-2);
    opacity: 0.6;
  }
  .lw-page em {
    width: 34px;
    height: 9px;
    margin-top: auto;
    border-radius: 3px;
    background: var(--accent);
  }

  /* ---- Phone settings: grouped, borderless hairline lists & Erweitert disclosure ---- */
  .phone-settings-groups {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .phone-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .phone-group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .phone-group-title {
    margin: 0;
    padding: 0 2px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.01em;
  }
  .phone-group-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin: -10px -4px -10px 0;
    padding: 0 4px;
    color: var(--accent-strong);
    font-size: var(--text-xs);
    font-weight: 600;
    text-decoration: none;
  }
  .phone-group-empty {
    margin: 0;
    padding: 8px 2px;
    color: var(--ink-3);
    font-size: var(--text-sm);
  }
  .phone-program-switch {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
  }
  .phone-program-switch button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-inner);
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 100ms var(--ease-out);
  }
  .phone-program-switch button:active {
    transform: scale(0.97);
  }
  .phone-program-switch button.active {
    background: var(--seg-thumb);
    color: var(--ink);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
  }
  .phone-program-switch i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }
  .phone-nav-list,
  .phone-subject-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--rule);
    border-bottom: 1px solid var(--rule);
  }
  .phone-nav-list li,
  .phone-subject-list li {
    position: relative;
  }
  .phone-nav-list li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 44px;
    right: 0;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .phone-subject-list li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 22px;
    right: 0;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .phone-nav-row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 54px;
    padding: 8px 4px;
    border-radius: 11px;
    color: var(--ink);
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .phone-nav-row:active {
    background: var(--surface-sunken);
    transform: scale(0.985);
  }
  .phone-nav-row .status-text {
    flex: 1;
    min-width: 0;
  }
  .phone-inline-toggle {
    cursor: pointer;
  }
  .phone-subject-row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 46px;
    padding: 6px 4px;
    border-radius: 10px;
    color: var(--ink);
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .phone-subject-row:active {
    background: var(--surface-sunken);
    transform: scale(0.985);
  }
  .sub-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex: none;
  }
  .sub-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: var(--text-sm);
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sub-code {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .advanced-disclosure {
    margin-top: 4px;
    border-top: 1px solid var(--rule-soft);
  }
  .advanced-summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 46px;
    padding: 4px 2px;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 550;
    list-style: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .advanced-summary::-webkit-details-marker {
    display: none;
  }
  .advanced-hint {
    margin-left: auto;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 400;
  }
  .advanced-chev {
    display: grid;
    place-items: center;
    color: var(--ink-3);
    transition: transform 180ms var(--ease-out);
  }
  .advanced-disclosure[open] .advanced-chev {
    transform: rotate(180deg);
  }
  .advanced-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 8px 0 6px;
  }
  .advanced-item {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  :global(:root[data-phone]) .section {
    border: 0;
    border-top: 1px solid var(--rule);
    border-radius: 0;
    background: transparent;
    padding: 16px 0 4px;
    box-shadow: none;
  }
  :global(:root[data-phone]) .section:first-child {
    border-top: 0;
    padding-top: 2px;
  }
  :global(:root[data-phone]) .segmented .seg,
  :global(:root[data-phone]) .password-toggle,
  :global(:root[data-phone]) .text-button,
  :global(:root[data-phone]) .section-title-btn,
  :global(:root[data-phone]) .accent-own {
    min-height: 44px;
  }
  :global(:root[data-phone]) .accent-opt {
    width: 44px;
    height: 44px;
  }
  :global(:root[data-phone]) .accent-opt .swatch {
    width: 30px;
    height: 30px;
  }
  :global(:root[data-phone]) .legal-links a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 4px;
  }
  @media (prefers-reduced-motion: reduce) {
    .phone-nav-row,
    .phone-subject-row,
    .phone-program-switch button,
    .phone-switch,
    .phone-switch::before,
    .advanced-chev {
      transition: none;
    }
  }
</style>
