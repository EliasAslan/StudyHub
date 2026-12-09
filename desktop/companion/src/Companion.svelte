<script>
  /**
   * The companion window. Which state shows, and when it changes, is decided
   * in one place: interaction.js (`step`), which this component feeds with
   * events — the pointer crossing the shape (from the shell), clicks, keys,
   * focus, timers and Windows events (fullscreen, sleep, tray). This file
   * only turns the result into window calls and pixels.
   *
   *   notch    — the idle default at the top edge
   *   pill     — one line about now; the pointer rests on the notch
   *   expanded — today at a glance; a click on the notch or pill
   *   panel    — timer, day and tasks side by side, settings
   *
   * Notch, pill and expanded are one shape in one fixed, transparent window
   * ("stage"): only the shape's size changes, as a CSS transition, so nothing
   * jumps or flickers. Outside the shape the shell lets clicks through. The
   * panel resizes the window.
   *
   * Data: Study Hub's own stores on files in the app's data folder, synced
   * with the user's account like any other device. No second source of truth.
   */
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import { invoke, listen, isNative } from './native.js';
  import {
    PREFS_KEY,
    normalizePrefs,
    windowPlacement,
    stageLayout,
    dueReminders,
    islandContent,
    HOVER_DELAYS,
    ANIMATIONS,
    THEME_BACKGROUND,
    EAR,
  } from './logic.js';
  import { initialState, step, idleDelay, idleRunning, SETTLE_MS } from './interaction.js';
  import { update, initUpdates, setCurrentVersion, checkForUpdates, CHECK_EVERY_MS } from './updates.js';
  import { appState, getState, setThemeOverride, applyAccent, flush, logFocusMinutes, completeReminder, reopenReminder, snoozeReminder } from '../../../src/lib/stores/app.js';
  import { initPomodoro, setFocusLogHandler, setNotifier, setSleepGuard, subscribePomodoro, STATUS } from '../../../src/lib/services/pomodoroEngine.js';
  import { progressPct } from '../../../src/lib/services/pomodoro.js';
  import { evaluateAlerts, formatClockTime } from '../../../src/lib/data/reminders.js';
  import { playAlertChime } from '../../../src/lib/stores/alerts.js';
  import { getLastSyncedUid } from '../../../src/lib/services/cloudSync.js';
  import { now as clockNow } from '../../../src/lib/stores/clock.js';
  import { todayKey } from '../../../src/lib/data/dates.js';
  import { toast } from '../../../src/lib/stores/toast.js';
  import Toast from '../../../src/lib/components/Toast.svelte';
  import Pill from './ui/Pill.svelte';
  import AlertBubble from './ui/AlertBubble.svelte';
  import Overview from './ui/Overview.svelte';
  import Panel from './ui/Panel.svelte';

  export let adapter;

  const SYNC_EVERY_MS = 3 * 60_000;
  const HOVER_SLACK = 6; // same as the shell: the edge does not flicker
  const reduceMotion = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  let ui = initialState();
  let overviewTab = 'now';
  let panelView = 'main';
  let settingsCategory = 'behaviour';
  /** Versions already announced with a toast in this run. */
  const announced = new Set();
  /** Alert keys already announced as a Dynamic Island bubble / OS toast in this run. */
  const announcedAlerts = new Set();
  let snoozedAlerts = {};
  let dismissedAlertKeys = new Set();
  let testAlerts = [];
  let alertClock = Date.now();
  let prefs = normalizePrefs(readPrefs());
  let cloud = null;
  let cloudState = { configured: true, ready: false, session: null, email: null, syncing: false, online: true, lastError: null, lastSynced: '', accountUid: getLastSyncedUid() };
  let info = { version: '', updater: false };
  let lastSyncAt = 0;
  let stagePlaced = false;
  let settling = false;
  let stageEl;

  let dwellTimer = null;
  let idleTimer = null;
  let settleTimer = null;

  // The timer, shared by the notch (progress line) and the pill.
  let timer = null;
  let timerTick = Date.now();
  let lastTimerStatus = null;

  $: mode = ui.mode;
  $: linked = !!cloudState.session || (!!cloudState.accountUid && !prefs.signedOut) || !isNative;
  $: setThemeOverride(prefs.theme === 'light' ? 'light' : 'dark');
  $: applyAccent(prefs.accent === 'app' ? $appState.settings.accent : prefs.accent);
  $: applyLook(prefs);
  $: nowDate = new Date(Math.max($clockNow, timerTick, alertClock));
  $: today = todayKey(nowDate);
  $: ackToday = prefs.reminded.date === today ? prefs.reminded.keys : [];
  $: computedAlerts = linked
    ? evaluateAlerts($appState, {
        now: nowDate,
        timer,
        prefs: {
          notifyReminders: prefs.notifyReminders,
          notifySchedule: prefs.notifySessions,
          notifyHomework: prefs.notifyHomework,
          notifyTimer: prefs.notifyTimer,
        },
        acknowledged: ackToday,
        snoozedMap: snoozedAlerts,
      })
    : [];
  $: activeAlerts = [...testAlerts, ...computedAlerts];
  $: bubbleAlerts = activeAlerts.filter((a) => !dismissedAlertKeys.has(a.key));
  $: checkAlerts(bubbleAlerts);
  $: inStage = mode !== 'panel';
  $: layout = stageLayout(prefs, inStage ? mode : 'expanded');
  $: running = !!timer && (timer.status === STATUS.running || timer.status === STATUS.paused);
  $: notchProgress = running && prefs.content.notchProgress ? progressPct(timer, nowDate.getTime()) / 100 : 0;
  $: glance = islandContent({ state: $appState, timer, now: nowDate, linked, primary: null });
  $: attention = prefs.content.notchDot && !running && (bubbleAlerts.length > 0 || glance.kind === 'timer-done' || glance.kind === 'session' || glance.kind === 'reminder');
  $: anim = ANIMATIONS[prefs.animation] || ANIMATIONS.sleek;
  $: ms = (value) => (reduceMotion ? 0 : value);

  /* ---------- prefs and look ---------- */

  function readPrefs() {
    try {
      return adapter.getItem(PREFS_KEY);
    } catch {
      return null;
    }
  }

  export function updatePrefs(patch) {
    const before = prefs;
    prefs = normalizePrefs({ ...prefs, ...patch });
    adapter.setItem(PREFS_KEY, prefs);
    // Shape or place changed: the window and its mouse area follow at once.
    const geometry = ['style', 'size', 'position', 'offset', 'monitor'];
    if (geometry.some((key) => JSON.stringify(before[key]) !== JSON.stringify(prefs[key]))) replace();
  }

  /** Colours, outline and motion as CSS variables on the root. */
  function applyLook(p) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement.style;
    const a = ANIMATIONS[p.animation] || ANIMATIONS.sleek;
    root.setProperty('--c-bg', p.background || THEME_BACKGROUND[p.theme] || THEME_BACKGROUND.dark);
    root.setProperty('--c-dur', `${reduceMotion ? 0 : a.ms}ms`);
    root.setProperty('--c-ease', a.ease);
    root.setProperty('--c-ear', `${EAR}px`);
    root.setProperty(
      '--c-outline',
      p.outline ? `0 0 0 ${p.outlineWidth}px ${p.outlineColor || (p.theme === 'light' ? 'rgb(0 0 0 / 0.16)' : 'rgb(255 255 255 / 0.2)')}` : '0 0 0 0 transparent',
    );
    document.documentElement.dataset.companionTheme = p.theme;
  }

  /* ---------- the interaction model ---------- */

  /** Typing, a dialog, a menu or a text selection: the companion stays as it is. */
  function busy() {
    const a = document.activeElement;
    const typing = !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
    const selecting = !!window.getSelection?.()?.toString();
    return typing || selecting || !!document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]');
  }

  function env() {
    return {
      now: Date.now(),
      busy: busy(),
      hoverDelayMs: HOVER_DELAYS[prefs.hoverDelay],
      idleMs: prefs.idleSeconds * 1000,
      peekEnabled: prefs.peek,
      alertInFullscreen: prefs.alertInFullscreen,
    };
  }

  function send(event) {
    const e = env();
    const prev = ui;
    const { state, effects } = step(ui, event, e);
    ui = state;
    if (effects.cancelDwell) clearTimeout(dwellTimer);
    if (effects.dwell) {
      clearTimeout(dwellTimer);
      dwellTimer = setTimeout(() => send({ type: 'dwell' }), effects.dwell);
    }
    if (state.mode !== prev.mode || state.hidden !== prev.hidden || effects.focus) applyWindow(prev, state, effects);
    armIdle(e);
  }

  function armIdle(e = env()) {
    clearTimeout(idleTimer);
    if (!idleRunning(ui, e)) return;
    idleTimer = setTimeout(() => send({ type: 'idle' }), idleDelay(ui, e));
  }

  /** Put the stage window at its edge (only when it is not already there). */
  async function placeStage(force = false) {
    if (stagePlaced && !force) return;
    await invoke('window_place', { placement: windowPlacement(prefs, 'stage') });
    await invoke('window_layer', { onTop: true, taskbar: false });
    stagePlaced = true;
  }

  async function applyWindow(prev, next, effects) {
    if (next.mode !== prev.mode) {
      settling = next.mode === 'expanded';
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => (settling = false), SETTLE_MS);
      if (next.mode !== 'panel') panelView = 'main';
    }
    if (next.hidden) return; // the shell hid the window itself
    try {
      if (next.mode === 'panel') {
        stagePlaced = false;
        await invoke('window_hit', { rect: null });
        await invoke('window_place', { placement: windowPlacement(prefs, 'panel') });
        await invoke('window_layer', { onTop: false, taskbar: true });
        await invoke('window_show', { focus: true });
      } else {
        const fromPanel = prev.mode === 'panel';
        await placeStage();
        await invoke('window_hit', { rect: stageLayout(prefs, next.mode).hit });
        // Showing an already visible window would take the focus from the
        // app the user is in; only after the panel, or when asked to.
        if (fromPanel || effects.focus || prev.hidden) await invoke('window_show', { focus: !!effects.focus });
      }
    } catch (error) {
      console.warn('[companion] window', error);
    }
    if ((next.mode === 'expanded' || next.mode === 'panel') && Date.now() - lastSyncAt > 60_000) syncNow();
  }

  /** The position or shape changed in the settings: place the window again. */
  async function replace() {
    try {
      if (ui.mode === 'panel') await invoke('window_place', { placement: windowPlacement(prefs, 'panel') });
      else {
        await placeStage(true);
        await invoke('window_hit', { rect: stageLayout(prefs, ui.mode).hit });
      }
    } catch (error) {
      console.warn('[companion] window', error);
    }
  }

  /* ---------- pointer, keys and focus ---------- */

  /** Browser preview: no shell, so the page checks the pointer against the same area. */
  let previewInside = false;
  function previewPointer(event) {
    if (isNative || !stageEl || !inStage) return;
    const r = stageEl.getBoundingClientRect();
    const hit = stageLayout(prefs, mode).hit;
    const x = event.clientX - r.left;
    const y = event.clientY - r.top;
    const slack = previewInside ? HOVER_SLACK : 0;
    let inside = x >= hit.x - slack && x <= hit.x + hit.width + slack && y >= hit.y - slack && y <= hit.y + hit.height + slack;
    if (inside && !previewInside && event.buttons & 1) inside = false; // a drag passing by
    if (inside !== previewInside) {
      previewInside = inside;
      send({ type: 'hover', inside });
    }
  }

  function onKey(event) {
    if (event.key === 'Escape' && !document.querySelector('[role="dialog"], [role="menu"]')) {
      event.preventDefault();
      send({ type: 'key', key: 'Escape' });
      return;
    }
    send({ type: 'activity' });
  }

  // Another app took the focus: a click beside, Alt-Tab, the Start menu.
  function onBlur() {
    setTimeout(() => {
      if (!document.hasFocus()) send({ type: 'blur' });
    }, 150);
  }

  /**
   * Browser preview: a click outside the mouse area (beside the shape, or on
   * the stand-in desktop) is what the native window lets through to the app
   * below, so it counts as a click in another app.
   */
  function windowDown(event) {
    if (isNative || mode !== 'expanded' || !stageEl) return;
    if (event.target.closest?.('[role="dialog"], .toast, .toasts')) return;
    const r = stageEl.getBoundingClientRect();
    const hit = stageLayout(prefs, mode).hit;
    const x = event.clientX - r.left;
    const y = event.clientY - r.top;
    if (x >= hit.x && x <= hit.x + hit.width && y >= hit.y && y <= hit.y + hit.height) return;
    send({ type: 'blur' });
  }

  /* ---------- data ---------- */

  /** Pull and push the account's data; quiet when offline or signed out. */
  async function syncNow() {
    if (!cloud) return;
    lastSyncAt = Date.now();
    try {
      if (!cloudState.session && cloudState.accountUid && !prefs.signedOut && navigator.onLine !== false) await cloud.refreshSession();
      if (cloudState.session) await cloud.runSync({ reason: 'auto' });
    } catch {
      /* shown through cloudState.lastError */
    }
  }

  function rememberAck(key) {
    const day = todayKey(new Date());
    const sent = prefs.reminded.date === day ? prefs.reminded.keys : [];
    if (sent.includes(key)) return;
    updatePrefs({ reminded: { date: day, keys: [...sent.slice(-99), key] } });
  }

  function checkAlerts(list) {
    if (!list.length) {
      if (ui.mode === 'alert') send({ type: 'alert-clear' });
      return;
    }
    const fresh = list.filter((a) => !announcedAlerts.has(a.key));
    if (!fresh.length) return;
    for (const a of fresh) {
      announcedAlerts.add(a.key);
      if (!a.isTest && isNative) invoke('notify', { title: a.title, body: a.body || '' }).catch(() => {});
    }
    if (prefs.notifySound) playAlertChime();
    const lead = fresh[0];
    send({ type: 'alert', critical: lead.source === 'reminder', autoHideMs: lead.autoHideMs });
  }

  function handleAlertDone(alert) {
    if (!alert) return;
    if (alert.isTest) {
      testAlerts = testAlerts.filter((a) => a.key !== alert.key);
    } else if (alert.reminderId) {
      const before = (getState().reminders || []).find((r) => r.id === alert.reminderId);
      completeReminder(alert.reminderId);
      if (before && before.repeat === 'none') {
        toast('Erinnerung erledigt', { action: { label: 'Rückgängig', fn: () => reopenReminder(before.id) } });
      }
    } else {
      rememberAck(alert.key);
    }
    if (bubbleAlerts.length <= 1 && ui.mode === 'alert') send({ type: 'alert-clear' });
  }

  function handleAlertSnooze(alert, minutes = 10) {
    if (!alert) return;
    const until = Date.now() + minutes * 60_000;
    if (alert.isTest) {
      testAlerts = testAlerts.filter((a) => a.key !== alert.key);
    } else if (alert.reminderId) {
      snoozeReminder(alert.reminderId, minutes);
    } else {
      snoozedAlerts = { ...snoozedAlerts, [alert.key]: until };
    }
    if (bubbleAlerts.length <= 1 && ui.mode === 'alert') send({ type: 'alert-clear' });
  }

  function handleAlertDismiss(alert) {
    if (!alert) return;
    if (alert.isTest) {
      testAlerts = testAlerts.filter((a) => a.key !== alert.key);
    } else if (alert.reminderId) {
      const next = new Set(dismissedAlertKeys);
      next.add(alert.key);
      dismissedAlertKeys = next;
    } else {
      rememberAck(alert.key);
    }
    if (bubbleAlerts.length <= 1 && ui.mode === 'alert') send({ type: 'alert-clear' });
  }

  function openAlertInOverview() {
    overviewTab = 'alerts';
    send({ type: 'click', target: 'alert' });
  }

  function triggerPreviewAlert() {
    const now = new Date();
    const sample = {
      key: `test:${Date.now()}`,
      isTest: true,
      source: 'reminder',
      category: 'call',
      icon: 'phone',
      kicker: `Anruf · ${formatClockTime(now)}`,
      title: 'Herr Keller anrufen',
      body: 'Rückruf wegen Show-Technik & Ablauf',
      timeLabel: formatClockTime(now),
      tone: 'call',
      autoHideMs: 14000,
      priority: 0,
    };
    testAlerts = [sample];
    if (prefs.notifySound) playAlertChime();
    if (ui.mode === 'panel' || ui.mode === 'expanded') {
      ui = { ...ui, mode: 'alert', alertMs: sample.autoHideMs, changedAt: Date.now() };
      applyWindow({ mode: 'expanded', hidden: false }, ui, {});
      armIdle();
    } else {
      send({ type: 'alert', critical: true, autoHideMs: sample.autoHideMs });
    }
  }

  /* ---------- updates ---------- */

  /** The settings' Updates page in the panel (tray entry, toast). */
  function openUpdates() {
    panelView = 'settings';
    settingsCategory = 'updates';
    send({ type: 'reveal', target: 'update' });
  }

  async function autoCheck() {
    if (!prefs.autoUpdate) return;
    const found = await checkForUpdates({ quiet: true });
    if ((found.state === 'available' || found.state === 'manual') && !announced.has(found.version)) {
      announced.add(found.version);
      toast(`Version ${found.version} von Study Hub ist da`, { duration: 10000, action: { label: 'Ansehen', fn: openUpdates } });
    }
  }

  async function quit() {
    try {
      flush();
      await adapter.flush();
    } finally {
      invoke('app_quit').catch(() => {});
    }
  }

  onMount(() => {
    if (!isNative) document.documentElement.dataset.preview = '';
    setFocusLogHandler(logFocusMinutes);
    setNotifier((title, body) => {
      if (prefs.notifyTimer) invoke('notify', { title, body }).catch(() => {});
    });
    // A sleeping PC is not focus time: the engine pauses the round at the
    // moment it fell asleep. Longer than a hidden window's slowest tick (1 min).
    setSleepGuard(150_000);
    initPomodoro();
    const stopTimer = subscribePomodoro(({ state, reason }) => {
      if (reason === 'sleep-pause') toast('Timer angehalten: Der PC war im Ruhezustand. Weiter, wenn du bereit bist.', { duration: 8000 });
      timer = state;
      timerTick = Date.now();
      // A round or a break just ended: show it briefly in the pill.
      const status = state?.status || null;
      if (lastTimerStatus && status !== lastTimerStatus && (status === STATUS.workDone || status === STATUS.breakDone)) send({ type: 'peek' });
      lastTimerStatus = status;
    });
    // Keep custom reminders accurate within 15 seconds.
    const alertTicker = setInterval(() => (alertClock = Date.now()), 15_000);
    // Optional preview query params (?state=expanded&tab=now or ?state=alert) for inspection.
    if (!isNative && typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search);
      const qTab = q.get('tab');
      if (qTab && ['now', 'today', 'tasks', 'alerts'].includes(qTab)) overviewTab = qTab;
      const qState = q.get('state');
      if (qState === 'expanded') setTimeout(() => send({ type: 'click', target: 'notch' }), 40);
      else if (qState === 'alert') setTimeout(() => triggerPreviewAlert(), 40);
      else if (qState === 'panel') setTimeout(() => send({ type: 'reveal', target: 'panel' }), 40);
    }

    if (adapter.recovered.length) toast('Die letzte Speicherung war beschädigt. Die vorherige Kopie wurde geladen.', { duration: 0 });
    const stopError = adapter.onError((message) => {
      if (message) toast(`Speichern fehlgeschlagen: ${message}`);
    });

    initUpdates({
      // The installer replaces the app: everything typed so far is on disk first.
      save: async () => {
        flush();
        await adapter.flush();
      },
    });
    invoke('app_info')
      .then((value) => {
        info = value || info;
        setCurrentVersion(info.version);
      })
      .catch(() => {});
    // First look a little after start (the network may still be waking), then every few hours.
    const firstCheck = setTimeout(autoCheck, 15_000);
    const checkTimer = setInterval(autoCheck, CHECK_EVERY_MS);
    (async () => {
      try {
        // Placed and sized while still hidden, then shown without the focus:
        // no flash, no animation, straight into the notch.
        await placeStage(true);
        await invoke('window_hit', { rect: stageLayout(prefs, 'notch').hit });
        await invoke('window_show', { focus: false });
        await invoke('app_ready');
      } catch (error) {
        console.warn('[companion] window', error);
      }
      // First run: start with Windows (it can be turned off in the settings).
      if (isNative && !prefs.autostartSet) {
        try {
          await invoke('autostart_set', { enabled: true });
        } catch {
          /* stays off; the setting shows the real state */
        }
        updatePrefs({ autostartSet: true });
      }
    })();

    const unlisten = [];
    const on = (name, handler) => listen(name, handler).then((u) => unlisten.push(u));
    on('companion://hover', (inside) => send({ type: 'hover', inside: !!inside }));
    on('companion://fullscreen', (full) => send({ type: 'fullscreen', on: !!full }));
    on('companion://resume', () => {
      send({ type: 'resume' });
      stagePlaced = false;
      replace();
      syncNow();
    });
    on('companion://reveal', (target) => {
      if (target === 'update') {
        openUpdates();
        if (!['available', 'manual'].includes($update.state)) checkForUpdates();
        return;
      }
      send({ type: 'reveal', target: target || 'expanded' });
      if (target === 'settings') panelView = 'settings';
    });
    on('companion://hide', () => send({ type: 'hide' }));
    on('companion://show', () => {
      send({ type: 'show' });
      replace();
    });
    on('companion://quit', quit);

    // Cloud and the shared live timer: loaded after the first paint.
    let unmounted = false;
    let stopCloud = null;
    (async () => {
      try {
        const neon = await import('../../../src/lib/services/neonClient.js');
        if (!neon.isNeonConfigured()) {
          if (!unmounted) cloudState = { ...cloudState, configured: false, ready: true };
          return;
        }
        cloud = await import('../../../src/lib/stores/cloud.js');
        if (unmounted) return;
        stopCloud = cloud.cloud.subscribe((value) => (cloudState = value));
        await cloud.initCloud();
        if (unmounted) return;
        const live = await import('../../../src/lib/stores/liveLink.js');
        live.startLiveLink();
        lastSyncAt = Date.now();
      } catch (error) {
        console.warn('[companion] cloud', error);
        if (!unmounted) cloudState = { ...cloudState, configured: false, ready: true };
      }
    })();
    const syncTimer = setInterval(syncNow, SYNC_EVERY_MS);
    const onOnline = () => syncNow();
    window.addEventListener('online', onOnline);

    return () => {
      unmounted = true;
      stopCloud?.();
      stopTimer();
      stopError();
      clearInterval(syncTimer);
      clearInterval(alertTicker);
      clearTimeout(firstCheck);
      clearInterval(checkTimer);
      clearTimeout(idleTimer);
      clearTimeout(dwellTimer);
      clearTimeout(settleTimer);
      window.removeEventListener('online', onOnline);
      unlisten.forEach((u) => u());
    };
  });

  async function onSignedIn() {
    updatePrefs({ signedOut: false });
    await syncNow();
  }

  async function onSignOut() {
    if (!cloud) return;
    await cloud.signOut().catch(() => {});
    updatePrefs({ signedOut: true });
  }
</script>

<svelte:window
  on:keydown={onKey}
  on:blur={onBlur}
  on:pointermove={previewPointer}
  on:pointerdown={windowDown}
  on:wheel|passive={() => send({ type: 'activity' })}
  on:input={() => send({ type: 'activity' })}
/>

{#if inStage}
  <div
    class="stage state-{mode} style-{prefs.style} align-{layout.align}"
    class:running
    class:away={ui.away}
    class:settling
    bind:this={stageEl}
  >
    <div
      class="shape"
      data-menu-bounds
      style:left={`${layout.rect.x}px`}
      style:top={`${layout.rect.y}px`}
      style:width={`${layout.rect.width}px`}
      style:height={`${layout.rect.height}px`}
      style:--h={`${layout.rect.height}px`}
    >
      <span class="ear left" aria-hidden="true"></span>
      <span class="ear right" aria-hidden="true"></span>
      <div class="clip">
        {#if mode === 'notch'}
          <button
            class="notch"
            type="button"
            aria-label="Study Hub öffnen"
            on:click={() => send({ type: 'click', target: 'notch' })}
            in:fade={{ duration: ms(anim.contentMs), delay: ms(anim.contentDelay) }}
          >
            {#if notchProgress > 0}<span class="notch-progress" style:width={`${Math.round(notchProgress * 100)}%`}></span>{/if}
            {#if attention}<span class="notch-dot"></span>{/if}
          </button>
        {:else if mode === 'pill'}
          <div class="layer" in:fade={{ duration: ms(anim.contentMs), delay: ms(anim.contentDelay) }} out:fade={{ duration: ms(60) }}>
            <Pill {linked} {timer} {nowDate} show={prefs.content} onExpand={() => send({ type: 'click', target: 'pill' })} />
          </div>
        {:else if mode === 'alert'}
          <div class="layer" in:fade={{ duration: ms(anim.contentMs), delay: ms(anim.contentDelay) }} out:fade={{ duration: ms(80) }}>
            <AlertBubble
              alerts={bubbleAlerts}
              paused={ui.hover}
              onDone={handleAlertDone}
              onSnooze={handleAlertSnooze}
              onDismiss={handleAlertDismiss}
              onOpen={openAlertInOverview}
            />
          </div>
        {:else}
          <div class="layer" in:fade={{ duration: ms(anim.contentMs + 20), delay: ms(anim.contentDelay + 20) }} out:fade={{ duration: ms(60) }}>
            <Overview
              {linked}
              {cloud}
              {cloudState}
              {timer}
              {nowDate}
              {activeAlerts}
              initialTab={overviewTab}
              onCollapse={() => send({ type: 'click', target: 'collapse' })}
              onPanel={() => send({ type: 'click', target: 'panel' })}
              {onSignedIn}
              onAlertDone={handleAlertDone}
              onAlertSnooze={handleAlertSnooze}
              onTestAlert={triggerPreviewAlert}
            />
          </div>
        {/if}
      </div>
    </div>
  </div>
{:else}
  <div class="window" in:fade={{ duration: ms(120) }}>
    <Panel
      bind:view={panelView}
      bind:settingsCategory
      {linked}
      {cloud}
      {cloudState}
      {prefs}
      {info}
      {updatePrefs}
      {syncNow}
      {onSignedIn}
      {onSignOut}
      onQuit={quit}
      onTestAlert={triggerPreviewAlert}
      onOverview={() => send({ type: 'click', target: 'overview' })}
      onCollapse={() => send({ type: 'click', target: 'collapse' })}
    />
  </div>
{/if}

<Toast />

<style>
  .window,
  .stage {
    position: absolute;
    inset: 0;
  }
  /*
   * One shape for notch, pill and expanded: position, size and corners move
   * together on the preset's curve (--c-dur, --c-ease); the content fades in
   * once the shape has mostly arrived. Same colour in every state.
   */
  .shape {
    position: absolute;
    border-radius: 0 0 var(--r) var(--r);
    background: var(--c-bg);
    box-shadow: var(--c-outline), var(--c-shadow);
    filter: var(--c-edge, none);
    transition:
      left var(--c-dur) var(--c-ease),
      top var(--c-dur) var(--c-ease),
      width var(--c-dur) var(--c-ease),
      height var(--c-dur) var(--c-ease),
      border-radius var(--c-dur) var(--c-ease),
      box-shadow 200ms ease;
  }
  .clip {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
  }
  /* Corner radius per state. Notch: flat top against the screen edge. */
  .state-notch .shape {
    --r: clamp(3px, calc(var(--h) * 0.6), 12px);
    /* No drop shadow while idle: it would smudge the windows below. */
    box-shadow: var(--c-outline);
  }
  .state-pill .shape {
    --r: 20px;
  }
  .state-alert .shape {
    --r: 24px;
  }
  .state-expanded .shape {
    --r: 24px;
  }
  /* Island: a capsule below the edge, rounded all round. */
  .style-island .shape {
    border-radius: var(--r);
  }
  .style-island.state-notch .shape {
    --r: calc(var(--h) / 2);
    box-shadow: var(--c-outline), 0 1px 3px rgb(0 0 0 / 0.25);
  }
  .style-island.state-pill .shape {
    --r: 21px;
  }
  .style-island.state-alert .shape {
    --r: 26px;
  }

  /*
   * The notch look's ears: concave corners where the shape meets the screen
   * edge, like a laptop's notch. Drawn outside the shape in its colour.
   */
  .ear {
    position: absolute;
    top: 0;
    width: var(--c-ear);
    height: var(--c-ear);
    pointer-events: none;
  }
  .ear.left {
    left: calc(-1 * var(--c-ear));
    background: radial-gradient(circle at 0 100%, transparent calc(var(--c-ear) - 0.5px), var(--c-bg) var(--c-ear));
  }
  .ear.right {
    right: calc(-1 * var(--c-ear));
    background: radial-gradient(circle at 100% 100%, transparent calc(var(--c-ear) - 0.5px), var(--c-bg) var(--c-ear));
  }
  .style-island .ear,
  .state-notch .ear {
    display: none;
  }
  /* A very flat notch shows its ears too, but smaller. */
  .style-notch.state-notch .ear {
    display: block;
    width: min(var(--c-ear), var(--h));
    height: min(var(--c-ear), var(--h));
  }
  .style-notch.state-notch .ear.left {
    left: calc(-1 * min(var(--c-ear), var(--h)));
    background: radial-gradient(circle at 0 100%, transparent calc(min(var(--c-ear), var(--h)) - 0.5px), var(--c-bg) min(var(--c-ear), var(--h)));
  }
  .style-notch.state-notch .ear.right {
    right: calc(-1 * min(var(--c-ear), var(--h)));
    background: radial-gradient(circle at 100% 100%, transparent calc(min(var(--c-ear), var(--h)) - 0.5px), var(--c-bg) min(var(--c-ear), var(--h)));
  }

  .layer {
    position: absolute;
    inset: 0;
  }
  /* Just after a change, clicks do not reach the view that opened under the pointer. */
  .settling .layer {
    pointer-events: none;
  }
  .stage {
    transition: opacity 200ms ease;
  }
  .stage.away {
    opacity: 0;
    pointer-events: none;
  }
  .notch {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: none;
    cursor: default;
  }
  .notch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  /* The focus round fills the notch's lower edge from the left. */
  .notch-progress {
    position: absolute;
    bottom: 0;
    left: 0;
    height: max(2px, min(3px, calc(var(--h) / 3)));
    border-radius: 0 2px 2px 0;
    background: var(--accent);
    transition: width 900ms linear;
  }
  /* Something wants a look (a round ended, a session starts soon). */
  .notch-dot {
    position: absolute;
    bottom: max(1px, calc(var(--h) / 2 - 3px));
    left: 50%;
    width: 18px;
    height: min(4px, max(2px, calc(var(--h) - 4px)));
    border-radius: 2px;
    background: var(--accent);
    transform: translateX(-50%);
  }
  @media (prefers-reduced-motion: reduce) {
    .shape,
    .notch-progress {
      transition: none;
    }
  }
</style>
