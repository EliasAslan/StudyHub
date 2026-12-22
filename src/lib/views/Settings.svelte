<script>
  import { onMount, tick } from 'svelte';
  import {
    appState,
    updateSettings,
    updateProgram,
    createLesson,
    updateLesson,
    deleteLesson,
    exportBackup,
    importBackup,
    resetAll,
  } from '../stores/app.js';
  import { downloadBackup, downloadFullBackup, importBackupFile } from '../services/backup.js';
  import { formatBytes } from '../services/attachments.js';
  import DataSafety from '../components/DataSafety.svelte';
  import {
    downloadWidgetSnapshotJson,
    downloadWidgetSnapshotText,
  } from '../services/widgetSnapshot.js';
  import { formatDate, dateKey, WEEKDAYS } from '../data/dates.js';
  import { COLOR_PRESETS, defaultSettings } from '../data/entities.js';

  const DESIGN_DEFAULTS = defaultSettings();
  import {
    sortedLessons,
    lessonLabel as lessonTitle,
    lessonConflicts,
    lessonDuration,
    isLessonNow,
  } from '../data/schedule.js';
  import { toast } from '../stores/toast.js';
  import { calendarPrefs, calendarExperiencePref, resolveCalendarExperience, layoutPref, mobilePref } from '../stores/viewPrefs.js';
  import { mobileMode } from '../stores/mobile.js';
  import { cloud, signIn, signUp, signOut, resetPassword, runSync, loadCloud } from '../stores/cloud.js';
  import { sendDeadlineReminders } from '../services/sendDeadlineReminders.js';
  import { aiSettings, aiHealth } from '../stores/ai.js';
  import AiSettings from '../components/AiSettings.svelte';
  import { route, replacePath } from '../router.js';
  import Modal from '../components/Modal.svelte';
  import Icon from '../components/Icon.svelte';
  import ColorPicker from '../components/ColorPicker.svelte';
  import SettingsLayout from '../components/SettingsLayout.svelte';
  import PlanningSettings from '../components/PlanningSettings.svelte';
  import ChangelogView from '../components/ChangelogView.svelte';
  import { WEB_VERSION, WEB_CHANGELOG } from '../data/changelogs.js';
  import { calendarLinks, connectedProviders } from '../services/calendarSync/index.js';
  import { categoryForSection, categoryHref } from '../data/settingsNav.js';
  import { getPomodoroPrefs, subscribePomodoro, updatePomodoroPrefs, notificationStatus, requestNotificationPermission } from '../services/pomodoroEngine.js';

  let importInput;
  let resetOpen = false;
  let programEditing = null;
  let programName = '';
  let programCode = '';
  let programColor = '#2b2b28';
  let busy = false;
  let widgetBusy = false;
  let widgetAutoSave = $appState.settings.widgetAutoSave || false;

  let lessonEditing = null;
  let lessonDay = 1;
  let lessonStart = '08:00';
  let lessonEnd = '09:00';
  let lessonModule = '';
  let lessonLabel = '';
  let lessonRoom = '';
  let formEl;
  let formTouched = false;
  let now = new Date();

  // Design back to how a new install looks; data stays untouched.
  $: calendarExpMode = resolveCalendarExperience($calendarExperiencePref);
  $: designIsDefault =
    settings.theme === DESIGN_DEFAULTS.theme &&
    (settings.accent || 'blue') === DESIGN_DEFAULTS.accent &&
    !settings.focusOnly &&
    !settings.navCollapsed &&
    $layoutPref.mode === 'zen' &&
    calendarExpMode === 'workspace' &&
    $calendarPrefs.agenda === 'list';

  function resetDesign() {
    const before = {
      settings: { theme: settings.theme, accent: settings.accent, focusOnly: settings.focusOnly, navCollapsed: settings.navCollapsed },
      layout: $layoutPref,
      calendar: $calendarPrefs,
      calendarExperience: $calendarExperiencePref,
    };
    updateSettings({ theme: DESIGN_DEFAULTS.theme, accent: DESIGN_DEFAULTS.accent, focusOnly: false, navCollapsed: false });
    layoutPref.set({ mode: 'zen' });
    calendarExperiencePref.set({ mode: 'workspace', migrated: true });
    calendarPrefs.set({ ...$calendarPrefs, agenda: 'list' });
    toast('Design zurückgesetzt', {
      action: {
        label: 'Rückgängig',
        fn: () => {
          updateSettings(before.settings);
          layoutPref.set(before.layout);
          calendarExperiencePref.set(before.calendarExperience);
          calendarPrefs.set(before.calendar);
        },
      },
    });
  }

  // macOS-style accent swatches; values match the palettes in app.css.
  const accentOptions = [
    { value: 'ink', label: 'Graphit', swatch: '#2c2c2e' },
    { value: 'blue', label: 'Blau', swatch: '#0066d6' },
    { value: 'indigo', label: 'Indigo', swatch: '#4f46e5' },
    { value: 'purple', label: 'Lila', swatch: '#8a3ec9' },
    { value: 'pink', label: 'Pink', swatch: '#c22e72' },
    { value: 'red', label: 'Rot', swatch: '#d12f26' },
    { value: 'orange', label: 'Orange', swatch: '#c05300' },
    { value: 'green', label: 'Grün', swatch: '#1d7f3e' },
    { value: 'ochre', label: 'Ocker', swatch: '#8a6a1f' },
  ];
  $: currentAccent = accentOptions.find((o) => o.value === (settings.accent || 'blue')) || accentOptions[1];
  let scheduleOpen = true;
  let lessonFormOpen = false;
  let widgetsOpen = false;
  let remindersOpen = true;

  // One page per category (see data/settingsNav.js).
  // An old link (?section=) decides the page itself, so it never depends on
  // the route store updating mid-render.
  $: category = ($route.query?.section && categoryForSection($route.query.section)) || $route.section || 'overview';

  // From search: #/settings?section=<id> opens that card, scrolls to it and flashes it once.
  $: if ($route.name === 'settings' && $route.query?.section) revealSection($route.query.section);

  async function revealSection(id) {
    if (id === 'settings-email') remindersOpen = true;
    if (id === 'settings-schedule') scheduleOpen = true;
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

  function explainAuthError(error, fallback) {
    const message = String(error?.message || error?.error?.message || error?.cause?.message || '').trim();
    const raw = message.toLowerCase();
    if (/invalid.*(credential|password)|incorrect.*password|user.*not found|invalid email or password/.test(raw)) {
      return 'E-Mail oder Passwort stimmt nicht. Prüfe deine Angaben oder setze dein Passwort zurück.';
    }
    if (/already.*(registered|exists)|user already/.test(raw)) {
      return 'Für diese E-Mail gibt es schon ein Konto. Melde dich an oder setze dein Passwort zurück.';
    }
    if (/signup_not_allowed|sign.?up.*(disabled|not allowed)/.test(raw)) {
      return 'Die Kontoerstellung ist in Neon Auth deaktiviert. Bitte kontaktiere die Administration.';
    }
    if (/invalid.*domain|origin.*not.*allowed|trusted.*origin/.test(raw)) {
      return 'Diese App-Adresse ist in Neon Auth nicht freigegeben. Füge die Website-Adresse zu den erlaubten Neon Auth Domains hinzu.';
    }
    if (/password.*(short|length)|at least.*characters/.test(raw)) {
      return 'Wähle ein Passwort mit mindestens 8 Zeichen.';
    }
    if (/email.*(invalid|valid)/.test(raw)) return 'Bitte gib eine gültige E-Mail-Adresse ein.';
    if (/rate limit|too many requests/.test(raw)) return 'Zu viele Versuche. Bitte warte kurz und versuche es erneut.';
    if (/failed to fetch|network|offline|timeout/.test(raw)) return 'Keine Verbindung. Prüfe dein Internet und versuche es erneut.';
    return message ? `${fallback} (Neon: ${message})` : fallback;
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

  // Email reminders state (persisted via updateSettings)
  let remindersEmail = $appState.settings.email || '';
  let remindersOptIn = $appState.settings.emailReminders || false;
  let remindersDay = Number($appState.settings.remindersDay) || 5; // Friday per plan; WEEKDAYS.index from 1=Montag to 7Sonntag
  let remindersContent = ['todo', 'summary', 'none'].includes($appState.settings.remindersContent)
    ? $appState.settings.remindersContent
    : 'todo'; // todo, summary, none
  let remindersBusy = false;
  let remindersError = '';
  let remindersMessage = '';

  function saveReminders() {
    updateSettings({
      email: remindersEmail.trim(),
      emailReminders: remindersOptIn,
      remindersDay: Number(remindersDay) || 5,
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
  $: modules = $appState.modules || [];
  $: lessons = sortedLessons($appState);
  $: lessonGroups = WEEKDAYS.map((day) => ({
    ...day,
    lessons: lessons.filter((l) => l.dayOfWeek === day.value),
  }));
  $: lessonsByDay = new Map(lessonGroups.map((group) => [group.value, group.lessons]));
  // Keep the week compact: weekends only appear once they have lessons or are today.
  $: scheduleDays = lessonGroups.filter(
    (group) => group.value <= 5 || group.lessons.length > 0 || group.value === todayDow,
  );
  $: todayDow = now.getDay() === 0 ? 7 : now.getDay();
  $: formActive = !!lessonEditing || formTouched;
  $: formConflicts = lessonConflicts(
    lessons,
    { dayOfWeek: Number(lessonDay), start: lessonStart, end: lessonEnd },
    lessonEditing?.id,
  );
  $: lastExport = settings.lastExportAt ? formatDate(dateKey(new Date(settings.lastExportAt)), 'long') : 'nie';
  $: ai = $aiSettings;

  /* ---------- Lernen: Fokus und Pomodoro (same store as the Focus page) ---------- */
  const ROUND_LENGTHS = [15, 25, 30, 45, 50, 60];
  let focusPrefs = getPomodoroPrefs();
  let notifyStatus = 'default';
  $: roundMinutes = Number(focusPrefs.workMinutes) || 25;

  function setRound(minutes) {
    focusPrefs = updatePomodoroPrefs({ workMinutes: minutes });
  }

  async function askNotify() {
    try {
      notifyStatus = await requestNotificationPermission();
    } catch {
      notifyStatus = notificationStatus();
    }
  }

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
      detail: `${THEME_LABELS[settings.theme] || 'System'} · ${currentAccent.label} · ${$layoutPref.mode === 'classic' ? 'Klassisch' : 'Zen'}`,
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
      id: 'schedule',
      icon: 'calendar',
      title: 'Stundenplan & Kalender',
      detail: [
        lessons.length ? `${lessons.length} ${lessons.length === 1 ? 'Lektion' : 'Lektionen'} pro Woche` : 'Noch keine Lektionen',
        calendarNames ? `${calendarNames} verbunden` : 'Kein Kalender verbunden',
      ].join(' · '),
      tone: calendarProblem ? 'error' : calendarNames ? 'ok' : 'neutral',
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
    notifyStatus = notificationStatus();
    const stopFocus = subscribePomodoro((detail) => {
      if (detail.prefs) focusPrefs = detail.prefs;
    });
    const timer = setInterval(() => (now = new Date()), 60_000);
    return () => {
      stopFocus();
      clearInterval(timer);
    };
  });

  function moduleFor(lesson) {
    return modules.find((m) => m.id === lesson.moduleId) || null;
  }

  function shiftTime(time, minutes) {
    const [hours, mins] = String(time || '08:00')
      .split(':')
      .map(Number);
    const total = Math.min((hours || 0) * 60 + (mins || 0) + minutes, 23 * 60 + 59);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  const DURATION_PRESETS = [45, 60, 90];
  $: lessonMinutes = lessonDuration({ start: lessonStart, end: lessonEnd });

  function setLessonDuration(minutes) {
    lessonEnd = shiftTime(lessonStart, minutes);
    formTouched = true;
  }

  function pickLessonDay(day) {
    lessonDay = day;
    formTouched = true;
  }

  // Arrow keys move through the days like a native radio group.
  function dayKeydown(event) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const edge = { Home: 1, End: 7 }[event.key];
    if (!step && !edge) return;
    event.preventDefault();
    const next = edge || ((((Number(lessonDay) - 1 + step) % 7) + 7) % 7) + 1;
    pickLessonDay(next);
    event.currentTarget.parentElement?.querySelectorAll('button')[next - 1]?.focus();
  }

  async function revealForm() {
    lessonFormOpen = true;
    await tick();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    formEl?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }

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

  async function downloadWidgetJson() {
    widgetBusy = true;
    try {
      downloadWidgetSnapshotJson();
      toast('Widget-Snapshot gespeichert (JSON)');
    } catch (e) {
      toast(e.message || 'Widget-Export fehlgeschlagen');
    } finally {
      widgetBusy = false;
    }
  }

  async function downloadWidgetText() {
    widgetBusy = true;
    try {
      downloadWidgetSnapshotText();
      toast('Widget-Snapshot gespeichert (TXT)');
    } catch (e) {
      toast(e.message || 'Widget-Export fehlgeschlagen');
    } finally {
      widgetBusy = false;
    }
  }

  function saveWidgetAutoSave() {
    updateSettings({ widgetAutoSave });
  }

  function openShortcuts() {
    window.dispatchEvent(new CustomEvent('studyhub:shortcuts'));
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

  function resetLessonForm() {
    lessonEditing = null;
    lessonDay = 1;
    lessonStart = '08:00';
    lessonEnd = '09:00';
    lessonModule = '';
    lessonLabel = '';
    lessonRoom = '';
    formTouched = false;
  }

  function editLesson(lesson) {
    lessonEditing = lesson;
    lessonDay = lesson.dayOfWeek;
    lessonStart = lesson.start;
    lessonEnd = lesson.end;
    lessonModule = lesson.moduleId || '';
    lessonLabel = lesson.label || '';
    lessonRoom = lesson.room || '';
    formTouched = false;
    revealForm();
  }

  function addLessonOn(day) {
    resetLessonForm();
    lessonDay = day;
    const dayLessons = lessonsByDay.get(day) || [];
    const last = dayLessons[dayLessons.length - 1];
    lessonStart = last?.end || '08:00';
    lessonEnd = shiftTime(lessonStart, 60);
    revealForm();
  }

  function saveLesson() {
    const payload = {
      dayOfWeek: Number(lessonDay),
      start: lessonStart || '08:00',
      end: lessonEnd || '09:00',
      moduleId: lessonModule || null,
      label: lessonLabel.trim(),
      room: lessonRoom.trim(),
    };
    if (payload.end <= payload.start) {
      toast('Ende muss nach dem Start liegen.');
      return;
    }
    if (!payload.moduleId && !payload.label) {
      toast('Modul oder Bezeichnung angeben.');
      return;
    }
    if (lessonEditing) {
      updateLesson(lessonEditing.id, payload);
      toast('Lektion gespeichert');
    } else {
      createLesson(payload);
      toast('Lektion erfasst');
    }
    // Keep the day so the next lesson can be added quickly.
    const day = payload.dayOfWeek;
    resetLessonForm();
    lessonDay = day;
    lessonFormOpen = false;
  }

  function removeLesson(lesson) {
    const snapshot = { ...lesson };
    deleteLesson(lesson.id);
    if (lessonEditing?.id === lesson.id) resetLessonForm();
    toast('Lektion gelöscht', {
      action: {
        label: 'Rückgängig',
        fn: () => {
          createLesson(snapshot);
          toast('Lektion wiederhergestellt');
        },
      },
    });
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

  async function sendReminderTest() {
    if (!remindersOptIn) return;
    remindersBusy = true;
    remindersError = '';
    remindersMessage = '';
    try {
      const result = await sendDeadlineReminders();
      if (result?.note) {
        remindersMessage = result.note;
      } else if (result?.error) {
        remindersError = result.error;
      } else if (result?.content) {
        remindersMessage = `E-Mail-Inhalt: ${result.content.slice(0, 100)}...`;
      }
    } catch (e) {
      remindersError = e?.message || 'Fehler beim Senden der Test-E-Mail';
      remindersMessage = '';
    } finally {
      remindersBusy = false;
    }
  }
</script>

<div class="page settings-page">
<SettingsLayout active={category} status={navStatus}>
  {#if category === 'overview'}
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
          <a class="status-go" href={categoryHref(row.id)} aria-label={`${row.title} öffnen`}><Icon name="chevronRight" size={16} /></a>
        </li>
      {/each}
    </ul>
    <p class="legal-links"><a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a><span aria-hidden="true">·</span><a href="/nutzungsbedingungen.html" target="_blank" rel="noopener">Nutzungsbedingungen</a></p>
  </section>
  {:else if category === 'appearance'}
  <section class="card section compact-section" id="settings-theme" aria-labelledby="theme-title">
    <div class="section-title">
      <h2 id="theme-title">Thema und Farbe</h2>
      <span class="hint">Hell, dunkel oder automatisch</span>
    </div>
    <figure class="live-preview {$layoutPref.mode}" aria-label="Vorschau mit der aktuellen Darstellung">
      <span class="lp2-side">
        <i class="lp2-brand"></i>
        <i class="lp2-nav active"></i><i class="lp2-nav"></i><i class="lp2-nav"></i>
      </span>
      <span class="lp2-main">
        <span class="lp2-head"><b>Heute</b><em>Fokus starten</em></span>
        <span class="lp2-card"><i class="lp2-check on"></i><span>Aufsatz Geschichte</span></span>
        <span class="lp2-card"><i class="lp2-check"></i><span>Vokabeln Englisch</span></span>
      </span>
      <figcaption>Live mit deiner Auswahl</figcaption>
    </figure>

    <div class="theme-grid">
      <div class="segmented" role="group" aria-label="Design wählen" style:--seg-index={['light', 'dark', 'system'].indexOf(settings.theme)}>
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
            style:--swatch={option.swatch}
            on:click={() => updateSettings({ accent: option.value })}
          >
            <span class="swatch" aria-hidden="true"></span>
          </button>
        {/each}
      </div>
    </div>
    </div>

    <div class="layout-block">
      <span class="accent-label" id="layout-label">Layout <span class="hint-inline">gilt für dieses Gerät</span></span>
      <div class="layout-row" role="group" aria-labelledby="layout-label">
        {#each [
          { value: 'zen', label: 'Zen', text: 'Inhalt im Rahmen, Sidebar blendet sich beim Einklappen aus' },
          { value: 'classic', label: 'Klassisch', text: 'Weisse Sidebar, Inhalt ohne Rahmen' },
        ] as option (option.value)}
          <button
            class="layout-opt"
            class:active={$layoutPref.mode === option.value}
            type="button"
            aria-pressed={$layoutPref.mode === option.value}
            on:click={() => layoutPref.set({ mode: option.value })}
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

    <div class="layout-block" id="settings-calendar-experience">
      <span class="accent-label" id="cal-exp-label">Kalender-Erlebnis <span class="hint-inline">gilt für dieses Gerät</span></span>
      <p class="phone-text">
        Wähle zwischen dem neuen räumlichen Kalender-Workspace (eigene Seitenleiste, Jahr/Monat/Woche/Tag) und dem bisherigen klassischen Kalender. Beide nutzen dieselben Daten.
      </p>
      <div class="layout-row" role="group" aria-labelledby="cal-exp-label">
        {#each [
          { value: 'workspace', label: 'Workspace', text: 'Räumlicher Kalender mit eigener Seitenleiste (Empfohlen)' },
          { value: 'classic', label: 'Klassisch', text: 'Bisheriger Kalender mit klassischer Seitenleiste' },
        ] as option (option.value)}
          <button
            class="layout-opt"
            class:active={calendarExpMode === option.value}
            type="button"
            aria-pressed={calendarExpMode === option.value}
            on:click={() => calendarExperiencePref.set({ mode: option.value, migrated: true })}
          >
            <span class="layout-text">
              <strong>{option.label}</strong>
              <span>{option.text}</span>
            </span>
          </button>
        {/each}
      </div>
    </div>

    <div class="layout-block" id="settings-phone">
      <span class="accent-label" id="phone-label">Handy-Modus <span class="hint-inline">gilt für dieses Gerät</span></span>
      <p class="phone-text">
        Eigene Navigation fürs Handy: ein Dock unten, ein Knopf für Schnellaktionen in der Mitte, Wischen auf Listen.
        «Automatisch» schaltet ihn auf Handys ein (schmaler Bildschirm mit Touch), nicht in schmalen Desktop-Fenstern.
      </p>
      <div class="segmented phone-seg" role="group" aria-labelledby="phone-label" style:--seg-index={['auto', 'on', 'off'].indexOf($mobilePref.mode || 'auto')}>
        {#each [{ value: 'auto', label: 'Automatisch' }, { value: 'on', label: 'Immer' }, { value: 'off', label: 'Aus' }] as option (option.value)}
          <button
            class="seg"
            class:active={($mobilePref.mode || 'auto') === option.value}
            type="button"
            aria-pressed={($mobilePref.mode || 'auto') === option.value}
            on:click={() => mobilePref.set({ mode: option.value })}
          >
            {option.label}
          </button>
        {/each}
      </div>
      <p class="phone-state" aria-live="polite">{$mobileMode ? 'Auf diesem Gerät gerade an.' : 'Auf diesem Gerät gerade aus.'}</p>
    </div>

    <div class="reset-row">
      <span>
        <strong>Design zurücksetzen</strong>
        <span class="reset-hint">Hell, Blau, Zen-Layout. Deine Daten bleiben.</span>
      </span>
      <button class="btn btn-sm" type="button" on:click={resetDesign} disabled={designIsDefault}>Zurücksetzen</button>
    </div>
  </section>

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
      <h2 id="focus-title">Fokus und Pomodoro</h2>
      <span class="hint">auch im Desktop-Widget</span>
    </div>
    <div class="setting-rows">
      <div class="setting-row">
        <span class="setting-text"><strong id="round-label">Länge einer Runde</strong><span>Gilt für Fokus und den Timer im Widget</span></span>
        <div class="chip-row" role="group" aria-labelledby="round-label">
          {#each ROUND_LENGTHS as minutes (minutes)}
            <button class="chip" type="button" aria-pressed={roundMinutes === minutes} on:click={() => setRound(minutes)}>{minutes}</button>
          {/each}
        </div>
      </div>
      <div class="setting-row">
        <label class="setting-text" for="short-break"><strong>Kurze Pause</strong><span>Nach jeder Runde</span></label>
        <select id="short-break" class="select setting-select" value={focusPrefs.shortBreakMinutes || 5} on:change={(e) => (focusPrefs = updatePomodoroPrefs({ shortBreakMinutes: Number(e.target.value) }))}>
          {#each [3, 5, 7, 10, 15] as m (m)}<option value={m}>{m} Min</option>{/each}
        </select>
      </div>
      <div class="setting-row">
        <label class="setting-text" for="long-break-len"><strong>Lange Pause</strong><span>Nach mehreren Runden</span></label>
        <select id="long-break-len" class="select setting-select" value={focusPrefs.longBreakMinutes || 15} on:change={(e) => (focusPrefs = updatePomodoroPrefs({ longBreakMinutes: Number(e.target.value) }))}>
          {#each [10, 15, 20, 25, 30, 45] as m (m)}<option value={m}>{m} Min</option>{/each}
        </select>
      </div>
      <div class="setting-row">
        <label class="setting-text" for="long-break"><strong>Lange Pause nach</strong><span>Danach empfiehlt Fokus eine längere Pause</span></label>
        <select id="long-break" class="select setting-select" value={focusPrefs.longBreakEvery || 4} on:change={(e) => (focusPrefs = updatePomodoroPrefs({ longBreakEvery: Number(e.target.value) }))}>
          {#each [2, 3, 4, 5, 6] as rounds (rounds)}<option value={rounds}>{rounds} Runden</option>{/each}
        </select>
      </div>
      <label class="setting-row">
        <span class="setting-text"><strong>Ton am Ende</strong><span>Ein kurzer Klang, wenn eine Runde oder Pause endet</span></span>
        <input class="switch" type="checkbox" checked={focusPrefs.sound !== false} on:change={(e) => (focusPrefs = updatePomodoroPrefs({ sound: e.target.checked }))} />
      </label>
      <label class="setting-row">
        <span class="setting-text"><strong>Pause automatisch starten</strong><span>Nach einer Runde startet die Pause nach 5 Sekunden (abbrechbar)</span></span>
        <input class="switch" type="checkbox" checked={focusPrefs.autoStartBreak === true} on:change={(e) => (focusPrefs = updatePomodoroPrefs({ autoStartBreak: e.target.checked }))} />
      </label>
      <label class="setting-row">
        <span class="setting-text"><strong>Nach der Pause weiter</strong><span>Die nächste Runde startet von selbst</span></span>
        <input class="switch" type="checkbox" checked={focusPrefs.autoStartWork === true} on:change={(e) => (focusPrefs = updatePomodoroPrefs({ autoStartWork: e.target.checked }))} />
      </label>
      <label class="setting-row">
        <span class="setting-text"><strong>Verlauf anzeigen</strong><span>Statistik der letzten Tage auf der Fokus-Seite</span></span>
        <input class="switch" type="checkbox" checked={focusPrefs.showStatistics !== false} on:change={(e) => (focusPrefs = updatePomodoroPrefs({ showStatistics: e.target.checked }))} />
      </label>
      <div class="setting-row">
        <span class="setting-text"><strong>Browser-Benachrichtigungen</strong><span>Melden das Ende einer Runde, auch in einem anderen Tab</span></span>
        {#if notifyStatus === 'granted'}
          <span class="badge is-on"><span class="sync-dot" aria-hidden="true"></span>aktiv</span>
        {:else if notifyStatus === 'denied'}
          <span class="badge">im Browser blockiert</span>
        {:else if notifyStatus === 'unsupported'}
          <span class="badge">nicht verfügbar</span>
        {:else}
          <button class="btn btn-sm" type="button" on:click={askNotify}>Erlauben</button>
        {/if}
      </div>
    </div>
    <p class="muted small">Diese Werte bleiben auf diesem Gerät.</p>
  </section>
  {:else if category === 'schedule'}
  <section class="card section" id="settings-schedule" aria-labelledby="schedule-title">
    <div class="section-title">
      <h2 id="schedule-title">Stundenplan</h2>
      <span class="hint">{lessons.length} {lessons.length === 1 ? 'Lektion' : 'Lektionen'} pro Woche</span>
      <button
        class="section-toggle"
        type="button"
        aria-expanded={scheduleOpen}
        aria-controls="settings-schedule-body"
        aria-label={scheduleOpen ? 'Stundenplan einklappen' : 'Stundenplan ausklappen'}
        on:click={() => (scheduleOpen = !scheduleOpen)}
      >
        <Icon name={scheduleOpen ? 'chevronDown' : 'chevronRight'} size={14} />
      </button>
    </div>

    {#if scheduleOpen}
    <div id="settings-schedule-body" class="section-body">
    <label class="pref-row pref-select">
      <span>Kalender-Ansicht</span>
      <select
        class="select"
        value={$calendarPrefs.agenda}
        on:change={(e) => calendarPrefs.update((prefs) => ({ ...prefs, agenda: e.target.value }))}
      >
        <option value="list">Liste</option>
        <option value="grid">Raster</option>
      </select>
    </label>

    <div class="schedule">
      {#each scheduleDays as group (group.value)}
        <div class="day-block" class:today={group.value === todayDow}>
          <div class="day-head">
            <p class="day-name">
              {group.short}
              {#if group.value === todayDow}<span class="day-badge">Heute</span>{/if}
            </p>
            <div class="day-tools">
              {#if group.lessons.length}<span class="day-count">{group.lessons.length}</span>{/if}
              <button
                class="icon add"
                type="button"
                aria-label={`Lektion am ${group.label} erfassen`}
                title="Lektion erfassen"
                on:click={() => addLessonOn(group.value)}
              >
                <Icon name="plus" size={13} />
              </button>
            </div>
          </div>
          {#if group.lessons.length}
            {#each group.lessons as lesson (lesson.id)}
              {@const mod = moduleFor(lesson)}
              <div class="lesson-row" class:editing={lessonEditing?.id === lesson.id}>
                <button class="lesson-main" type="button" on:click={() => editLesson(lesson)}>
                  <span class="lesson-line">
                    {#if mod}<span class="mod-dot" style:--dot={mod.accent} aria-hidden="true"></span>{/if}
                    <span class="lesson-name">{lessonTitle($appState, lesson)}</span>
                  </span>
                  <span class="lesson-meta mono">
                    <span>{lesson.start}–{lesson.end}{#if lessonDuration(lesson)}{' · '}{lessonDuration(lesson)} Min{/if}</span>
                    {#if isLessonNow(lesson, now)}<span class="now-badge">Jetzt</span>{/if}
                    {#if lesson.room}<span class="lesson-room">{lesson.room}</span>{/if}
                  </span>
                </button>
                <button class="icon" type="button" aria-label={`${lessonTitle($appState, lesson)} löschen`} on:click={() => removeLesson(lesson)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            {/each}
          {:else}
            <button class="free" type="button" on:click={() => addLessonOn(group.value)}>
              <Icon name="plus" size={12} /> Lektion erfassen
            </button>
          {/if}
        </div>
      {/each}
    </div>

      <button class="form-toggle" type="button" aria-expanded={lessonFormOpen} on:click={() => (lessonFormOpen = !lessonFormOpen)}>
        <Icon name={lessonFormOpen ? 'chevronDown' : 'plus'} size={14} />
        {lessonFormOpen ? 'Formular schliessen' : 'Lektion hinzufügen'}
      </button>
      {#if lessonFormOpen}
    <form
      class="lesson-form"
      bind:this={formEl}
      on:submit|preventDefault={saveLesson}
      on:input={() => (formTouched = true)}
    >
      <p class="form-title">{lessonEditing ? 'Lektion bearbeiten' : 'Neue Lektion'}</p>
      <div class="lesson-fields">
        <div class="lesson-row">
          <span class="row-label" id="lesson-day-label">Tag</span>
          <div class="day-picker" role="radiogroup" aria-labelledby="lesson-day-label">
            {#each WEEKDAYS as day (day.value)}
              <button
                class="day-option"
                class:is-weekend={day.value >= 6}
                type="button"
                role="radio"
                aria-checked={Number(lessonDay) === day.value}
                aria-label={day.label}
                title={day.label}
                tabindex={Number(lessonDay) === day.value ? 0 : -1}
                on:click={() => pickLessonDay(day.value)}
                on:keydown={dayKeydown}
              >{day.short}</button>
            {/each}
          </div>
        </div>
        <div class="lesson-row">
          <span class="row-label" id="lesson-time-label">Zeit</span>
          <div class="time-control" role="group" aria-labelledby="lesson-time-label">
            <div class="time-range" class:is-invalid={!lessonMinutes}>
              <label class="time-field">
                <span class="sr-only">Start</span>
                <input class="input" type="time" bind:value={lessonStart} />
              </label>
              <span class="time-dash" aria-hidden="true">–</span>
              <label class="time-field">
                <span class="sr-only">Ende</span>
                <input class="input" type="time" bind:value={lessonEnd} />
              </label>
            </div>
            <div class="duration-presets" role="group" aria-label="Dauer wählen">
              {#each DURATION_PRESETS as mins (mins)}
                <button class="chip" type="button" aria-pressed={lessonMinutes === mins} on:click={() => setLessonDuration(mins)}>{mins} Min</button>
              {/each}
            </div>
            {#if !lessonMinutes}
              <span class="duration-note is-warn" role="status">Ende vor Start</span>
            {:else if !DURATION_PRESETS.includes(lessonMinutes)}
              <span class="duration-note">{lessonMinutes} Min</span>
            {/if}
          </div>
        </div>
        <div class="lesson-row">
          <label class="row-label" for="lesson-module">Modul</label>
          <div class="module-control">
            <select id="lesson-module" class="select" bind:value={lessonModule}>
              <option value="">Kein Modul</option>
              {#each modules as m (m.id)}<option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>{/each}
            </select>
            {#if lessonModule}
              {@const selectedModule = modules.find((m) => m.id === lessonModule)}
              {#if selectedModule}
                <span class="mod-dot" style:--dot={selectedModule.accent} aria-hidden="true"></span>
              {/if}
            {/if}
          </div>
        </div>
        <div class="lesson-row">
          <label class="row-label" for="lesson-label">Details</label>
          <div class="detail-control">
            <input
              id="lesson-label"
              class="input"
              bind:value={lessonLabel}
              placeholder={lessonModule ? 'Bezeichnung' : 'Name, z. B. Sport'}
              aria-label="Bezeichnung"
            />
            <input class="input room-input" bind:value={lessonRoom} placeholder="Raum" aria-label="Raum" />
          </div>
        </div>
      </div>
      {#if formActive && formConflicts.length}
        <p class="conflict" role="status">
          Überschneidet sich mit
          {formConflicts.map((l) => `${lessonTitle($appState, l)} (${l.start}–${l.end})`).join(', ')}.
        </p>
      {/if}
      <div class="form-actions">
        {#if lessonEditing}
          <button class="btn btn-ghost" type="button" on:click={resetLessonForm}>Abbrechen</button>
        {/if}
        <button class="btn btn-primary" type="submit">{lessonEditing ? 'Speichern' : 'Erfassen'}</button>
      </div>
    </form>
      {/if}
    </div>
    {/if}
  </section>

  <PlanningSettings />

  {:else if category === 'notifications'}
  <section class="card section" id="settings-email" aria-labelledby="email-title">
    <div class="section-title clickable" role="button" tabindex="0" aria-expanded={remindersOpen} aria-controls="settings-reminders-body" on:click={() => (remindersOpen = !remindersOpen)} on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); remindersOpen = !remindersOpen; } }}>
      <h2 id="email-title">Erinnerungen</h2>
      <span class="badge" class:is-busy={remindersBusy} class:is-error={!!remindersError}>
        <span class="sync-dot" aria-hidden="true"></span>
        nicht verfügbar
      </span>
      <span class="section-toggle" class:open={remindersOpen} aria-hidden="true">
        <Icon name="chevronDown" size={15} />
      </span>
    </div>

    {#if remindersOpen}
    <div id="settings-reminders-body" class="section-body">
    <div class="setup-notice" role="status">
      <span class="notice-mark" aria-hidden="true">i</span>
      <div><strong>E-Mail-Versand noch nicht verfügbar.</strong><p>Deine Voreinstellungen bleiben gespeichert, es werden aktuell jedoch keine E-Mails versendet.</p></div>
    </div>

    {#if !signedIn}
      <p class="muted small">Bitte melde dich zuerst bei Study Hub an.</p>
    {:else}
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
            <label class="field">
              <span>Passwort</span>
              <div class="password-control">
                <input class="input" type={showAuthPassword ? 'text' : 'password'} bind:value={authPassword} autocomplete={authMode === 'signin' ? 'current-password' : 'new-password'} minlength={authMode === 'signup' ? 8 : 1} placeholder={authMode === 'signup' ? 'Mindestens 8 Zeichen' : 'Passwort'} required />
                <button type="button" class="password-toggle" aria-label={showAuthPassword ? 'Passwort verbergen' : 'Passwort anzeigen'} aria-pressed={showAuthPassword} on:click={() => (showAuthPassword = !showAuthPassword)}>{showAuthPassword ? 'Verbergen' : 'Anzeigen'}</button>
              </div>
            </label>
            <button class="btn btn-primary auth-submit" type="submit" disabled={authBusy || !authEmail.trim() || !authPassword}>
              {authBusy ? 'Bitte warten…' : authMode === 'signin' ? 'Anmelden' : 'Konto erstellen'}
            </button>
          </form>
          <p class="legal-note">
            {authMode === 'signup' ? 'Mit dem Konto gelten die' : 'Es gelten die'} <a href="/nutzungsbedingungen.html" target="_blank" rel="noopener">Nutzungsbedingungen</a>. Wie deine Daten verarbeitet werden, steht im <a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a>.
          </p>
          {#if authMode === 'signin'}
            <button class="text-button" type="button" on:click={requestPasswordReset} disabled={authBusy || !authEmail.trim()}>Passwort vergessen?</button>
            <button class="text-button auth-switch" type="button" on:click={() => setAuthMode('signup')}>Konto erstellen</button>
          {:else}
            <button class="text-button auth-switch" type="button" on:click={() => setAuthMode('signin')}>Schon ein Konto? Anmelden</button>
          {/if}
        </div>
      </div>    {:else}
      <div class="sync-dashboard">
        <div class="sync-identity">
          <span class="account-avatar" aria-hidden="true">{($cloud.email || 'S').slice(0, 1).toUpperCase()}</span>
          <div class="identity-copy"><strong>{$cloud.email}</strong><span>Dein Study-Hub-Konto</span></div>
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
  </section>

  <section class="card section" id="settings-data" aria-labelledby="backup-title">
    <div class="section-title">
      <h2 id="backup-title">Backup</h2>
      <span class="hint">Zuletzt: {lastExport}</span>
    </div>
    <p class="muted small">
      «Mit Dateien» sichert alles in einer ZIP-Datei, auch PDFs und Fotos. «Nur Daten» ist eine kleine JSON-Datei ohne Dateien; die Cloud speichert ebenfalls keine Dateien.
    </p>
    <div class="button-row">
      <button class="btn btn-primary" type="button" on:click={doFullExport} disabled={busy}>
        <Icon name="download" size={15} /> Mit Dateien (.zip)
      </button>
      <button class="btn" type="button" on:click={doExport} disabled={busy}>
        <Icon name="file" size={15} /> Nur Daten (.json)
      </button>
      <button class="btn" type="button" on:click={() => importInput?.click()} disabled={busy}>
        Importieren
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
          <button class="btn btn-ghost btn-xs" type="button" on:click={() => { reminderDismissed = true; reminderDismissedAtChangeCount = settings.changeCount + 25; }} aria-label="Erinnerung ausblenden">
            <Icon name="x" size={12} aria-hidden="true" />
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
    <button class="btn btn-danger" type="button" on:click={() => (resetOpen = true)}>Alles löschen</button>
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
    gap: var(--space-4);
    max-width: 880px;
  }
  .section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    scroll-margin-top: 110px;
  }
  .auth-intro {
    max-width: 58ch;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .auth-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 460px;
    padding: var(--space-4);
    border: 1px solid var(--rule);
    border-radius: var(--radius-3);
    background: var(--surface-2);
  }
  .auth-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-1);
    padding: 3px;
    border-radius: var(--radius-2);
    background: var(--surface);
  }
  .auth-note, .auth-help {
    color: var(--ink-2);
    font-size: var(--text-xs);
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
    right: var(--space-2);
    min-height: 36px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--accent-strong);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .auth-submit {
    width: 100%;
  }
  .text-button {
    align-self: flex-start;
    padding: var(--space-1) 0;
    border: 0;
    background: transparent;
    color: var(--accent-strong);
    font-size: var(--text-sm);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .text-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .section.danger {
    border-color: var(--danger);
  }
  .section-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .section-title h2 {
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .hint,
  .small {
    font-size: var(--text-xs);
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
    min-height: 44px;
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-2);
  }
  .program-row:hover {
    background: var(--surface-2);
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
  }
  .program-code {
    font-size: 10px;
    color: var(--ink-3);
  }
  .segmented {
    position: relative;
    display: flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-2);
  }
  .segmented::before {
    content: '';
    position: absolute;
    z-index: 0;
    top: 3px;
    bottom: 3px;
    left: 3px;
    width: calc((100% - 6px - 4px) / 3);
    border-radius: var(--radius-1);
    background: var(--surface);
    box-shadow: var(--shadow-1);
    transform: translateX(calc(var(--seg-index, 0) * (100% + 2px)));
    transition: transform var(--motion);
    pointer-events: none;
  }
  .seg {
    position: relative;
    z-index: 1;
    flex: 1;
    min-height: 38px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 600;
    transition: color var(--motion);
  }
  .seg.active {
    color: var(--ink);
  }
  .theme-grid {
    display: grid;
    gap: var(--space-4);
  }
  @media (min-width: 900px) {
    .theme-grid {
      grid-template-columns: minmax(260px, 1fr) minmax(240px, 1fr);
      align-items: center;
      gap: var(--space-6);
    }
  }
  .accent-block {
    display: grid;
    gap: var(--space-2);
  }
  .layout-block {
    display: grid;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
  .hint-inline {
    margin-left: var(--space-1);
    color: var(--ink-3);
    font-weight: 500;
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
    box-shadow: inset 0 0 0 1px transparent;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    transition: box-shadow var(--motion-quick), background var(--motion-quick), transform 100ms var(--ease-out);
  }
  .layout-opt:hover {
    background: var(--surface-tint);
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

  .accent-opt:active {
    transform: scale(0.94);
  }
  .accent-opt::after {
    content: '';
    position: absolute;
    inset: -3px;
    border-radius: 50%;
    box-shadow: 0 0 0 2px var(--swatch);
    opacity: 0;
    transform: scale(0.8);
    transition: opacity 200ms var(--ease-out), transform 320ms var(--ease-spring);
  }
  .accent-opt.active::after {
    opacity: 1;
    transform: scale(1);
  }
  .accent-opt .swatch {
    width: 22px;
    height: 22px;
    background: var(--swatch);
    box-shadow: inset 0 0 0 0.5px rgb(0 0 0 / 0.2);
  }
  .accent-opt.active .swatch::after {
    content: '';
    display: block;
    width: 8px;
    height: 8px;
    margin: 7px auto 0;
    border-radius: 50%;
    background: #fff;
  }
  @media (pointer: coarse) {
    .accent-opt {
      width: 44px;
      height: 44px;
    }
    .accent-opt .swatch {
      width: 30px;
      height: 30px;
    }
    .accent-opt.active .swatch::after {
      margin-top: 11px;
    }
  }
  .swatch {
    flex: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--swatch);
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.14);
  }
  .schedule {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: var(--space-2);
  }
  .day-block {
    display: flex;
    flex-direction: column;
    padding: var(--space-2);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-2);
    min-height: 84px;
    overflow: hidden;
  }
  .day-block.today {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--rule));
    background: color-mix(in srgb, var(--accent) 6%, var(--surface-2));
  }
  .day-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-1);
    margin-bottom: var(--space-1);
  }
  .day-name {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 0.6875rem;
    font-weight: 600;
    color: var(--ink-3);
  }
  .day-block.today .day-name {
    color: var(--accent-strong);
  }
  .day-badge {
    padding: 1px 5px;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 8.5px;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  .day-tools {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .day-count {
    font-family: var(--font-mono);
    font-size: 9px;
    color: var(--ink-3);
  }
  .lesson-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 1px;
    margin-bottom: var(--space-1);
    padding: 1px;
    border-radius: var(--radius-1);
    min-width: 0;
  }
  .lesson-row.editing {
    background: var(--surface);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .lesson-main {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    padding: 2px 3px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink);
    text-align: left;
    line-height: 1.25;
  }
  .lesson-main:hover {
    background: var(--surface);
  }
  .lesson-line {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
  }
  .lesson-name {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 0.78125rem;
    font-weight: 550;
  }
  .lesson-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 5px;
    max-width: 100%;
    font-size: 9.5px;
    color: var(--ink-3);
  }
  .lesson-room {
    overflow-wrap: anywhere;
  }
  .now-badge {
    flex: none;
    padding: 1px 5px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--ok) 16%, transparent);
    color: var(--ok);
    font-size: 8.5px;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  .free {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    width: 100%;
    min-height: 30px;
    margin-top: 2px;
    padding: 0 4px;
    border: 1px dashed var(--rule);
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    font-size: 9.5px;
  }
  .free:hover {
    border-color: var(--accent);
    background: var(--surface);
    color: var(--accent-strong);
  }
  .icon {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
  }
  .icon.add {
    width: 20px;
    height: 20px;
  }
  .lesson-row .icon {
    align-self: center;
  }
  .icon:hover {
    background: var(--surface);
    color: var(--danger);
  }
  .icon.add:hover {
    color: var(--accent-strong);
  }
  .conflict {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-1);
    background: var(--warn-soft);
    color: var(--warn);
    font-size: var(--text-xs);
  }
  .lesson-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--rule);
  }
  .form-title {
    font-size: var(--text-sm);
    font-weight: 650;
    color: var(--ink);
  }
  .form-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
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
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .sync-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ink-3);
  }
  .sync-badge.on .sync-dot {
    background: var(--ok);
  }
  .sync-badge.busy .sync-dot {
    background: var(--accent);
  }
  .sync-badge.error .sync-dot {
    background: var(--warn);
  }
  .auth-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 420px;
  }
  .sync-account {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .sync-error {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--warn);
    border-radius: var(--radius-2);
    background: var(--warn-soft);
    color: var(--warn);
    font-size: var(--text-xs);
  }
  .sync-error details {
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
    font-size: var(--text-sm);
  }
  .pref-row input[type='checkbox'] {
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
  @media (max-width: 899px) {
    .schedule {
      grid-template-columns: 1fr;
    }
    .day-block {
      min-height: 0;
    }
  }

  /* Settings page polish */
  .page {
    width: min(100%, 960px);
    gap: clamp(14px, 2vw, 20px);
  }
  .section {
    position: relative;
    gap: 16px;
    padding: clamp(17px, 2.8vw, 26px);
    border-color: color-mix(in srgb, var(--rule) 78%, var(--accent-soft));
    border-radius: var(--radius-soft);
    background: var(--surface);
    box-shadow: var(--shadow-1);
    transition: border-color var(--motion), box-shadow var(--motion);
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
  .section:hover {
    border-color: color-mix(in srgb, var(--rule-strong) 72%, var(--accent));
    box-shadow: var(--shadow-2);
  }
  .section-title {
    align-items: center;
    margin-bottom: 2px;
  }
  .section-title h2 {
    font-size: 1rem;
    letter-spacing: -0.02em;
  }
  .hint {
    color: var(--ink-3);
  }
  .program-row {
    min-height: 50px;
    padding: 6px 10px;
    border: 1px solid transparent;
    transition: background var(--motion), border-color var(--motion);
  }
  .program-row:hover {
    border-color: var(--rule);
    background: var(--surface);
  }
  .program-name {
    letter-spacing: -0.01em;
  }
  .segmented {
    max-width: 500px;
    padding: 4px;
    border-radius: 12px;
  }
  .seg {
    min-height: 42px;
    border-radius: 9px;
    transition: background var(--motion), color var(--motion), box-shadow var(--motion);
  }
  .pref-row {
    padding: 9px 11px;
    border: 1px solid var(--rule);
    border-radius: 11px;
    background: color-mix(in srgb, var(--surface) 80%, transparent);
  }
  .input,
  .select,
  .textarea {
    border-radius: 11px;
    background: var(--surface);
  }
  .btn {
    min-height: 40px;
    border-radius: 8px;
    font-weight: 600;
  }
  .auth-intro {
    max-width: 65ch;
    line-height: 1.65;
  }
  .auth-layout {
    display: grid;
    grid-template-columns: minmax(0, 1.04fr) minmax(320px, 0.96fr);
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--accent) 20%, var(--rule));
    border-radius: 20px;
    background: var(--surface);
    box-shadow: var(--shadow-2);
  }
  .auth-story {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 19px;
    min-height: 430px;
    padding: clamp(25px, 4vw, 42px);
    background: var(--surface-2);
  }
  .auth-kicker {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    width: fit-content;
    color: var(--accent-strong);
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.01em;
  }
  .status-pip {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ok);
  }
  .auth-lede {
    max-width: 40ch;
    color: var(--ink-2);
    font-size: var(--text-base);
    line-height: 1.7;
  }
  .auth-benefits {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 3px;
  }
  .benefit-icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    border: 1px solid var(--rule);
    border-radius: var(--radius-medium);
    background: var(--surface);
    color: var(--accent-strong);
    font-size: 1rem;
    font-weight: 500;
  }
  .auth-card {
    justify-content: center;
    gap: 17px;
    max-width: none;
    padding: clamp(22px, 3.4vw, 34px);
    border: 0;
    border-left: 1px solid var(--rule);
    border-radius: 0;
    background: var(--surface);
  }
  .auth-card-heading {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .auth-card-heading h3 {
    font-size: 1.38rem;
    letter-spacing: -0.01em;
  }
  .auth-note {
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.55;
  }
  .auth-note {
    padding: 10px 12px;
    border: 1px solid color-mix(in srgb, var(--accent) 16%, var(--rule));
    border-radius: 10px;
    background: color-mix(in srgb, var(--accent-soft) 48%, var(--surface));
  }
  .auth-tabs {
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface-2);
  }
  .auth-form {
    gap: 15px;
    max-width: none;
  }
  .auth-form .field {
    gap: 7px;
  }
  .auth-form .field > span:first-child {
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .auth-form .input {
    min-height: 47px;
    border-radius: 11px;
    background: var(--surface);
  }
  .auth-form .input::placeholder {
    color: var(--ink-3);
    opacity: 0.72;
  }
  .password-toggle {
    min-height: 34px;
    right: 6px;
    border-radius: 8px;
  }
  .password-toggle:hover {
    background: var(--accent-soft);
  }
  .auth-help {
    margin-top: -2px;
    color: var(--ink-3);
  }
  .auth-submit {
    min-height: 40px;
    margin-top: 2px;
    border-radius: 8px;
    font-size: var(--text-sm);
  }
  .text-button {
    width: fit-content;
    color: var(--accent-strong);
    font-weight: 600;
    text-decoration: none;
  }
  .text-button:hover {
    text-decoration: underline;
  }
  .text-button:disabled,
  .text-button:disabled:hover {
    opacity: 1;
    color: var(--ink-3);
    text-decoration: none;
  }
  .auth-footnote {
    display: flex;
    align-items: center;
    gap: 7px;
    padding-top: 12px;
    border-top: 1px solid var(--rule);
    color: var(--ink-3);
    font-size: 0.7rem;
  }
  .auth-footnote span {
    color: var(--ok);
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
    border: 1px solid var(--rule);
    border-radius: 16px;
    background: var(--surface);
    box-shadow: var(--shadow-1);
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
  .sync-badge {
    flex: none;
    padding: 7px 10px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--ink-2);
    font-weight: 650;
  }
  .sync-badge.on {
    border-color: color-mix(in srgb, var(--ok) 25%, var(--rule));
    background: var(--ok-soft);
    color: var(--ok);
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
  .sync-error {
    max-width: 820px;
    padding: 15px;
    border-radius: 13px;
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
  }
  .section.danger {
    border-color: color-mix(in srgb, var(--danger) 28%, var(--rule));
    background: var(--surface);
  }
  @media (max-width: 760px) {
    .auth-layout {
      grid-template-columns: 1fr;
    }
    .auth-story {
      min-height: 0;
      gap: 13px;
      padding: 23px;
    }
    .auth-lede {
      max-width: none;
    }
    .auth-benefits {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .auth-card {
      border-top: 1px solid var(--rule);
      border-left: 0;
    }
  }
  @media (max-width: 560px) {
    .page-head {
      align-items: flex-start;
    }
    .section {
      padding: 16px;
      border-radius: 15px;
    }
    .auth-benefits {
      grid-template-columns: 1fr;
    }
    .auth-card {
      padding: 19px;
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
  .auth-layout {
    display: block;
    max-width: 460px;
    overflow: visible;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .auth-card {
    gap: var(--space-3);
    max-width: none;
    padding: 0;
    border: 0;
    background: transparent;
  }
  .auth-card-heading h3 {
    font-size: var(--text-lg);
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .auth-tabs {
    background: var(--surface-2);
    border-color: var(--rule);
  }
  .auth-form {
    gap: var(--space-3);
  }
  .auth-form .input {
    min-height: 42px;
  }
  .auth-submit {
    min-height: 42px;
    margin-top: var(--space-1);
    box-shadow: none;
  }
  .password-toggle {
    color: var(--ink-2);
    font-weight: 500;
  }
  .auth-footnote,
  .auth-story,
  .auth-note {
    display: none;
  }

  /* Quieter utility sections */
  .reset-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-top: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--rule);
    font-size: var(--text-sm);
  }
  .reset-hint {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .reset-row > span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .pref-select {
    justify-content: space-between;
    min-height: 32px;
    padding: 4px 2px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .pref-select .select {
    width: auto;
    min-width: 96px;
    min-height: 30px;
    font-size: var(--text-xs);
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
    transition: background var(--motion), border-color var(--motion);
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
    transition: transform var(--motion), background var(--motion);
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

  /* Collapsible sections — the whole header is the affordance. */
  .section-title.clickable {
    cursor: pointer;
    border-radius: var(--radius-2);
    transition: background var(--motion);
  }
  .section-title.clickable:hover {
    background: var(--surface-soft);
  }
  .section-title.clickable:active {
    background: var(--surface-tint);
    transform: scale(0.995);
  }
  .section-title.clickable:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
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
  button.section-toggle {
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
  }
  button.section-toggle:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .section-title.clickable:hover .section-toggle {
    color: var(--accent-strong);
  }
  .section-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .form-toggle {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 6px;
    min-height: 30px;
    padding: 0 10px;
    border: 1px dashed var(--rule-strong);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .form-toggle:hover {
    border-color: var(--accent);
    color: var(--accent-strong);
  }
  /* Lesson editor: one row per question, label on the left like a macOS form. */
  .lesson-fields {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 600px;
  }
  .lesson-row {
    display: grid;
    grid-template-columns: 72px minmax(0, 1fr);
    align-items: center;
    gap: 6px 16px;
  }
  .row-label {
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .day-picker {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
    padding: 3px;
    border-radius: 11px;
    background: var(--surface-2);
  }
  .day-option {
    min-height: 32px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick), box-shadow var(--motion-quick);
  }
  .day-option.is-weekend {
    color: var(--ink-3);
  }
  .day-option:hover {
    color: var(--ink);
    background: color-mix(in srgb, var(--surface) 55%, transparent);
  }
  .day-option[aria-checked='true'] {
    background: var(--surface);
    color: var(--accent-strong);
    box-shadow: 0 0 0 1px var(--rule-strong), 0 1px 2px rgb(0 0 0 / 0.12);
  }
  .day-option:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .time-control {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  .time-range {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .time-field .input {
    width: 112px;
    font-variant-numeric: tabular-nums;
  }
  .time-range.is-invalid .input {
    border-color: var(--warn);
  }
  .time-dash {
    color: var(--ink-3);
  }
  .duration-presets {
    display: inline-flex;
    gap: 4px;
  }
  .duration-presets .chip {
    min-height: 30px;
    font-variant-numeric: tabular-nums;
  }
  .duration-note {
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .duration-note.is-warn {
    color: var(--warn);
  }
  .module-control {
    position: relative;
    display: flex;
    align-items: center;
  }
  .module-control .mod-dot {
    position: absolute;
    right: 40px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--dot, var(--accent));
    pointer-events: none;
  }
  .detail-control {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 140px;
    gap: 8px;
  }
  @media (max-width: 640px) {
    .lesson-row {
      grid-template-columns: minmax(0, 1fr);
    }
    .time-field .input {
      width: 100%;
    }
    .time-range {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      width: 100%;
    }
    .detail-control {
      grid-template-columns: minmax(0, 1fr) 110px;
    }
  }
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
  .page.settings-page {
    width: 100%;
    max-width: 1120px;
  }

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
    padding: 10px 0;
    border-top: 1px solid var(--rule);
  }
  .status-row:first-child {
    border-top: 0;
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
    background: color-mix(in srgb, var(--success, #22a06b) 14%, transparent);
    color: var(--success, #22a06b);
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
  .status-text:hover strong {
    color: var(--accent-strong);
  }
  .status-go {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    color: var(--ink-3);
  }
  .status-go:hover {
    background: var(--surface-2);
    color: var(--ink);
  }

  /* Darstellung: the live preview */

  .live-preview {
    position: relative;
    display: grid;
    grid-template-columns: 92px minmax(0, 1fr);
    gap: 8px;
    height: 150px;
    margin: 4px 0 0;
    padding: 8px;
    border-radius: 14px;
    background: var(--canvas, var(--surface-2));
    box-shadow: inset 0 0 0 1px var(--rule);
    pointer-events: none;
  }
  .live-preview.classic {
    gap: 0;
    padding: 0;
    overflow: hidden;
  }
  .lp2-side {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 6px;
    border-radius: 10px;
  }
  .live-preview.classic .lp2-side {
    border-radius: 0;
    background: var(--surface);
    box-shadow: 1px 0 0 var(--rule);
  }
  .lp2-side i {
    display: block;
    height: 8px;
    border-radius: 4px;
    background: var(--rule-strong);
  }
  .lp2-side .lp2-brand {
    width: 60%;
    height: 10px;
    margin-bottom: 4px;
    background: var(--ink-2);
  }
  .lp2-side .lp2-nav.active {
    background: var(--accent);
  }
  .lp2-main {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--surface);
    box-shadow: 0 0 0 1px var(--rule);
  }
  .live-preview.classic .lp2-main {
    border-radius: 0;
    box-shadow: none;
  }
  .lp2-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .lp2-head b {
    font-size: 13px;
  }
  .lp2-head em {
    padding: 3px 8px;
    border-radius: 99px;
    background: var(--accent);
    color: var(--accent-ink, #fff);
    font-size: 10px;
    font-style: normal;
    font-weight: 600;
  }
  .lp2-card {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    background: var(--surface-2);
    font-size: 11px;
  }
  .lp2-check {
    width: 12px;
    height: 12px;
    flex: none;
    border: 1.5px solid var(--ink-3);
    border-radius: 4px;
  }
  .lp2-check.on {
    border-color: var(--accent);
    background: var(--accent);
  }
  .live-preview figcaption {
    position: absolute;
    right: 10px;
    bottom: 8px;
    color: var(--ink-3);
    font-size: 10px;
  }

  /* Rows: title and description left, control right (Lernen). */
  .setting-rows {
    display: flex;
    flex-direction: column;
  }
  .setting-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    min-height: 52px;
    padding: 10px 0;
    border-top: 1px solid var(--rule);
  }
  .setting-row:first-child {
    border-top: 0;
  }
  label.setting-row {
    cursor: pointer;
  }
  .setting-text {
    display: flex;
    flex: 1 1 240px;
    flex-direction: column;
    min-width: 0;
  }
  .setting-text strong {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .setting-text span {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .setting-select {
    width: auto;
    min-width: 130px;
  }
  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .chip-row .chip {
    min-width: 40px;
    justify-content: center;
    font-variant-numeric: tabular-nums;
  }
  input.switch {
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
    transition: background var(--motion), border-color var(--motion);
  }
  input.switch::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ink-3);
    transition: transform var(--motion), background var(--motion);
  }
  input.switch:checked {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  input.switch:checked::before {
    background: var(--accent);
    transform: translateX(14px);
  }
  input.switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    input.switch,
    input.switch::before {
      transition: none;
    }
  }
  @media (max-width: 600px) {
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
      grid-column: 2 / -1;
      justify-self: start;
    }
    .live-preview {
      grid-template-columns: 70px minmax(0, 1fr);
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
  .legal-links a:hover,
  .legal-note a:hover {
    color: var(--ink, inherit);
  }
  .legal-note {
    margin: 0;
    font-size: var(--text-xs);
    line-height: 1.45;
    color: var(--ink-3);
  }
</style>
