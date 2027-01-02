<script>
  import { onMount } from 'svelte';
  import { initRouter, route, navigate } from '../router.js';
  import { todayKey } from '../data/dates.js';
  import { now as clockNow } from '../stores/clock.js';
  import {
    appState,
    applyTheme,
    applyAccent,
    applyLook,
    flush,
    updateSettings,
    logFocusMinutes,
    setSaveHandler,
    getState,
    updateSession,
    deleteSession,
    updateExam,
    deleteExam,
    updateHomework,
    deleteHomework,
  } from '../stores/app.js';
  import { scheduleCalendarPush, setCalendarActions, startCalendarAutoSync } from '../services/calendarSync/index.js';
  import ExternalEventDialog from './ExternalEventDialog.svelte';
  import { initPomodoro, setFocusLogHandler } from '../services/pomodoroEngine.js';
  import Sidebar from './Sidebar.svelte';
  import CalendarWorkspaceSidebar from './calendar/CalendarWorkspaceSidebar.svelte';
  import TabBar from './TabBar.svelte';
  import {
    showCalendarSidebar,
    calendarWorkspace,
    rememberStudyRoute,
    switchWorkspace,
    isCalendarWorkspaceMode,
    activeWorkspace,
    workspaceTransition,
  } from '../stores/workspace.js';
  import Palette from './Palette.svelte';
  import QuickCapture from './QuickCapture.svelte';
  import ExamDialog from './ExamDialog.svelte';
  import HomeworkDialog from './HomeworkDialog.svelte';
  import LinkDialog from './LinkDialog.svelte';
  import ModuleDialog from './ModuleDialog.svelte';
  import Modal from './Modal.svelte';
  import Toast from './Toast.svelte';
  import ContextMenuHost from './ContextMenuHost.svelte';
  import Icon from './Icon.svelte';
  import BrandMark from './brand/BrandMark.svelte';
  import { toast } from '../stores/toast.js';
  import { paletteOpen, openPalette, togglePalette, closePalette, rememberRoute, captureMenuRequest, captureRequest, syncProblem } from '../stores/ui.js';
  import { downloadBackup } from '../services/backup.js';
  import { layoutPref, applyLayout, textSizePref, applyTextSize, mobilePref, applyMobilePrefs } from '../stores/viewPrefs.js';
  import { mobileMode } from '../stores/mobile.js';
  import { tabSwipe } from '../actions/tabSwipe.js';
  import MobileDock from './MobileDock.svelte';
  import CommandCenter from './CommandCenter.svelte';
  import MoreSheet from './MoreSheet.svelte';
  import PlanSessionDialog from './PlanSessionDialog.svelte';

  let captureOpen = false;
  let captureMode = 'note';
  let examDialogOpen = false;
  let examDialogOpts = {};
  let hwDialogOpen = false;
  let hwDialogOpts = {};
  let linkDialogOpen = false;
  let linkDialogOpts = {};
  let moduleDialogOpen = false;
  let captureMenuOpen = false;
  let fabMenu;
  let fabButton;
  let switcherOpen = false;
  let helpOpen = false;
  let drawerOpen = false;
  let menuButton = null;
  let pendingG = false;
  let pendingTimer = null;
  let mainWrap = null;
  let lastRouteName = null;
  // Phone mode surfaces.
  let commandOpen = false;
  let commandKind = '';
  let moreOpen = false;
  let planOpen = false;

  $: applyTextSize($textSizePref);
  $: applyLayout($layoutPref.mode, $layoutPref.tone);
  $: applyMobilePrefs($mobilePref, $mobileMode);
  $: if (!$mobileMode) {
    commandOpen = false;
    moreOpen = false;
  }

  // Zen: every programme tints the window chrome in its own colour.
  $: currentProgram = ($appState.programs || []).find((p) => p.id === $appState.settings.currentProgramId) || null;
  $: spaceColor = currentProgram?.accent || null;
  $: phoneBrandLabel = ($appState.programs || []).length > 1 && (currentProgram?.name || currentProgram?.title)
    ? (currentProgram.name || currentProgram.title)
    : 'Study Hub';
  $: phoneToday = todayKey(new Date($clockNow));
  $: openHwCount = ($appState.homework || []).filter((h) => !h.done).length;
  $: upcomingExamsCount = ($appState.exams || []).filter((e) => e.date && e.date >= phoneToday).length;
  $: if (typeof document !== 'undefined') {
    if (spaceColor) document.documentElement.style.setProperty('--space', spaceColor);
    else document.documentElement.style.removeProperty('--space');
  }

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

  export function openCapture(mode = 'note', opts = {}) {
    captureMenuOpen = false;
    if ($mobileMode && ['homework', 'exam', 'plan', 'module'].includes(mode) && !opts?.initialTitle && !opts?.initialDate && !opts?.initialModuleId) {
      moreOpen = false;
      commandKind = mode;
      commandOpen = true;
      return;
    }
    if (mode === 'exam') {
      examDialogOpts = opts || {};
      examDialogOpen = true;
      return;
    }
    if (mode === 'homework') {
      hwDialogOpts = opts || {};
      hwDialogOpen = true;
      return;
    }
    if (mode === 'link') {
      linkDialogOpts = opts || {};
      linkDialogOpen = true;
      return;
    }
    if (mode === 'module') {
      moduleDialogOpen = true;
      return;
    }
    captureMode = mode;
    captureOpen = true;
  }

  // Where the menu was opened from: the round button (phone) or the
  // sidebar's Erfassen button (desktop). Focus returns there on close.
  let menuFrom = 'fab';
  let menuTrigger = null;

  function toggleCaptureMenu() {
    menuFrom = 'fab';
    menuTrigger = fabButton;
    captureMenuOpen = !captureMenuOpen;
  }

  function closeCaptureMenu() {
    captureMenuOpen = false;
    (menuTrigger || fabButton)?.focus?.();
  }

  $: if (captureMenuOpen) {
    queueMicrotask(() => fabMenu?.querySelector('.fab-item')?.focus());
  }

  function trapMenuFocus(event) {
    const items = [...(fabMenu?.querySelectorAll('.fab-item') || [])].filter(
      (el) => el.getClientRects().length > 0,
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    const move = (from, delta) => {
      const index = items.indexOf(from);
      const next = items[(index + delta + items.length) % items.length];
      next?.focus();
      return next;
    };
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(active, 1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(active, -1);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
      return;
    }
    if (event.shiftKey && (active === first || !fabMenu.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function openDrawer() {
    if (drawerOpen) return;
    drawerOpen = true;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => {
      document.querySelector('#app-sidebar .collapse')?.focus();
    });
  }

  function closeDrawer({ restoreFocus = false } = {}) {
    if (!drawerOpen) return;
    drawerOpen = false;
    document.body.style.overflow = '';
    if (restoreFocus) menuButton?.focus();
  }

  function toggleDrawer() {
    if (drawerOpen) closeDrawer({ restoreFocus: true });
    else openDrawer();
  }

  // Keep Tab inside the open drawer until it is closed.
  function trapDrawerFocus(event) {
    const sidebar = document.getElementById('app-sidebar');
    if (!sidebar) return;
    const focusables = [...sidebar.querySelectorAll('a[href], button:not([disabled])')].filter(
      (el) => el.getClientRects().length > 0
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (!sidebar.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /**
   * The data in localStorage is gone or unreadable, but the safety copy in
   * IndexedDB has content: offer it (never applied without a click).
   */
  async function offerMirrorRecovery() {
    try {
      const [{ readMirror }, { isEmptyDataset }, { getStorageError }] = await Promise.all([
        import('../services/mirror.js'),
        import('../services/cloudMap.js'),
        import('../services/store.js'),
      ]);
      if (!isEmptyDataset(getState()) && !getStorageError()) return;
      const copy = await readMirror();
      if (!copy || isEmptyDataset(copy.state)) return;
      const when = new Intl.DateTimeFormat('de-CH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(copy.at));
      const { restoreFromPoint } = await import('../stores/app.js');
      toast(`Die Daten in diesem Browser fehlen. Es gibt eine Sicherungskopie vom ${when}.`, {
        duration: 0,
        action: {
          label: 'Wiederherstellen',
          fn: () => {
            restoreFromPoint(copy.state);
            toast('Wiederhergestellt.');
          },
        },
      });
    } catch {
      /* no safety copy available */
    }
  }

  onMount(() => {
    const stopRouter = initRouter();
    applyTheme($appState.settings.theme);
    applyLook($appState.settings.look);
    applyAccent($appState.settings.accent);
    setFocusLogHandler(logFocusMinutes);
    // Keep connected calendars in step after local edits (quietly, token permitting).
    setSaveHandler(() => scheduleCalendarPush(getState));
    // Edits and deletions made in Google/Outlook come back into Study Hub.
    setCalendarActions({
      session: { update: updateSession, remove: deleteSession },
      exam: { update: updateExam, remove: deleteExam },
      homework: { update: updateHomework, remove: deleteHomework },
    });
    const stopCalendarAuto = startCalendarAutoSync(getState);
    // And once after start: both renew their sign-in in the background.
    scheduleCalendarPush(getState, 4000);
    initPomodoro();
    offerMirrorRecovery();

    // The drawer is a mobile-only surface: close it when the hash changes or
    // when the viewport grows past the drawer breakpoint.
    const stopRoute = route.subscribe((next) => {
      rememberRoute(next);
      rememberStudyRoute(next);
      closeDrawer();
      commandOpen = false;
      moreOpen = false;
      // A new page starts at the top; note list and note detail keep their place.
      const notesPair = ['notes', 'note'];
      const samePlace =
        lastRouteName === next.name || (notesPair.includes(lastRouteName) && notesPair.includes(next.name));
      if (lastRouteName !== null && !samePlace) {
        mainWrap?.scrollTo({ top: 0 });
        window.scrollTo({ top: 0 });
      }
      lastRouteName = next.name;
    });
    const desktop = window.matchMedia('(min-width: 900px)');
    const onDesktop = (event) => {
      if (event.matches) closeDrawer();
    };
    desktop.addEventListener('change', onDesktop);

    const stopCaptureMenu = captureMenuRequest.subscribe((count) => {
      if (!count || typeof document === 'undefined') return;
      menuFrom = 'sidebar';
      menuTrigger = document.activeElement;
      captureMenuOpen = !captureMenuOpen;
    });

    const stopCaptureRequest = captureRequest.subscribe((req) => {
      if (!req) return;
      openCapture(req.mode, req.opts);
    });

    // Cloud code (and the Supabase client) is a separate chunk. Start it
    // quietly after the first paint so the app stays usable immediately.
    let stopCloud = null;
    let unmounted = false;
    const startCloud = () =>
      import('../stores/cloud.js')
        .then((m) => {
          if (unmounted) return;
          stopCloud = m.cloud.subscribe((c) => syncProblem.set(c.session && c.lastError ? c.lastError : null));
          return m.initCloud().then(() => import('../stores/liveLink.js').then((l) => l.startLiveLink()));
        })
        .catch(() => {});
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(startCloud, { timeout: 3000 });
    } else {
      setTimeout(startCloud, 1500);
    }

    const onKey = (event) => {
      const target = event.target;
      const editable =
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

      if (event.altKey && (event.code === 'KeyK' || event.key.toLowerCase() === 'k')) {
        event.preventDefault();
        togglePalette();
        return;
      }

      // Workspace switching: Alt+1 -> Study, Alt+2 -> Calendar.
      if (event.altKey && (event.code === 'Digit1' || event.key === '1')) {
        event.preventDefault();
        switchWorkspace('study');
        return;
      }
      if (event.altKey && (event.code === 'Digit2' || event.key === '2')) {
        event.preventDefault();
        switchWorkspace('calendar');
        return;
      }

      // Obsidian-style quick note switcher.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o') {
        if ($paletteOpen || document.querySelector('[role="dialog"]')) return;
        event.preventDefault();
        switcherOpen = !switcherOpen;
        return;
      }

      // Compact home: show only the essentials on this tab.
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && (event.code === 'KeyH' || event.key.toLowerCase() === 'h')) {
        event.preventDefault();
        updateSettings({ focusOnly: !$appState.settings.focusOnly });
        if ($route.name !== 'today') navigate('/');
        return;
      }

      // Manual save — flush the local store and confirm.
      if (event.altKey && (event.code === 'KeyS' || event.key.toLowerCase() === 's')) {
        event.preventDefault();
        flush();
        toast('Gespeichert');
        return;
      }

      // Esc always leaves fullscreen, even if a drawer or dialog is open.
      if (event.key === 'Escape' && document.fullscreenElement) {
        event.preventDefault();
        document.exitFullscreen?.().catch(() => {});
        return;
      }

      if (event.key === 'Escape' && captureMenuOpen) {
        event.preventDefault();
        closeCaptureMenu();
        return;
      }

      if (captureMenuOpen && event.key === 'Tab') {
        trapMenuFocus(event);
        return;
      }

      if (event.key === 'Escape' && drawerOpen) {
        event.preventDefault();
        closeDrawer({ restoreFocus: true });
        return;
      }

      if (drawerOpen && event.key === 'Tab') {
        trapDrawerFocus(event);
        return;
      }

      if (editable) return;
      // Focus mode is a full-screen layer; global shortcuts must not open
      // overlays or move routes behind it.
      if (typeof document !== 'undefined' && document.querySelector('.focus-mode')) return;
      if ($paletteOpen || switcherOpen || captureOpen || drawerOpen || captureMenuOpen || commandOpen || moreOpen || examDialogOpen || hwDialogOpen || linkDialogOpen || moduleDialogOpen || planOpen || helpOpen) return;
      if (typeof document !== 'undefined' && document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      if (event.key === '?') {
        event.preventDefault();
        helpOpen = true;
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        openPalette();
        return;
      }
      if (event.key === 'n') {
        event.preventDefault();
        // Inside the notes section, create inline instead of opening capture.
        if ($route.name === 'notes' || $route.name === 'note') navigate('/notes/new');
        else openCapture('note');
        return;
      }
      if (event.key === 'h') {
        event.preventDefault();
        openCapture('homework');
        return;
      }
      if (event.key === 'p') {
        event.preventDefault();
        openCapture('exam');
        return;
      }
      if (event.key === 's' && window.matchMedia('(min-width: 900px)').matches) {
        event.preventDefault();
        updateSettings({ navCollapsed: !$appState.settings.navCollapsed });
        return;
      }
      if (event.key === 'l') {
        event.preventDefault();
        planOpen = true;
        return;
      }
      if (event.key === 'g') {
        pendingG = true;
        clearTimeout(pendingTimer);
        pendingTimer = setTimeout(() => (pendingG = false), 1200);
        return;
      }
      if (pendingG) {
        const map = { h: '/', a: '/homework', n: '/notes', p: '/exams', k: '/calendar', m: '/modules', f: '/focus' };
        if (map[event.key]) {
          event.preventDefault();
          navigate(map[event.key]);
          pendingG = false;
          clearTimeout(pendingTimer);
        }
      }
    };

    const onHide = () => flush();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const onHelpShortcut = () => {
      if (typeof document !== 'undefined' && document.querySelector('.focus-mode')) return;
      helpOpen = true;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('studyhub:shortcuts', onHelpShortcut);

    return () => {
      unmounted = true;
      stopCaptureMenu();
      stopCaptureRequest();
      stopCloud?.();
      stopRouter();
      stopRoute();
      stopCalendarAuto();
      desktop.removeEventListener('change', onDesktop);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('studyhub:shortcuts', onHelpShortcut);
      document.body.style.overflow = '';
    };
  });

  function onPaletteCreate(event) {
    if (event.detail && typeof event.detail === 'object') {
      openCapture(event.detail.kind, { initialTitle: event.detail.title || '' });
    } else {
      openCapture(event.detail);
    }
  }

  async function onPaletteAction(event) {
    if (event.detail === 'plan') {
      planOpen = true;
      return;
    }
    if (event.detail === 'export') {
      try {
        await downloadBackup();
        toast('Backup gespeichert');
      } catch (e) {
        toast(e.message || 'Export fehlgeschlagen');
      }
    }
  }
  $: activeSidebarCollapsed = $showCalendarSidebar
    ? !!$calendarWorkspace?.sidebarCollapsed
    : !!$appState.settings.navCollapsed;

  // Horizontal trackpad swipe on the sidebar switches workspaces (Study <-> Calendar)
  // without interfering with horizontal period navigation inside the Calendar canvas.
  let wsSwipeAt = 0;
  function onSidebarWheel(event) {
    // With several programmes the same swipe already pages through those (Sidebar.svelte).
    if (event.defaultPrevented) return;
    if (!$isCalendarWorkspaceMode || event.ctrlKey || event.metaKey) return;
    if (Math.abs(event.deltaX) < 28 || Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.5) return;
    const nowTs = Date.now();
    if (nowTs - wsSwipeAt < 450) return;
    wsSwipeAt = nowTs;
    event.preventDefault();
    switchWorkspace(event.deltaX > 0 ? 'calendar' : 'study');
  }
  // Directional Zen-style workspace canvas transition.
  // IMPORTANT: Clear the animation class once settled so `.ws-canvas` never
  // keeps a CSS transform/will-change containing block that offsets `position: fixed` popovers!
  let wsAnimDir = 0;
  let wsAnimKey = 0;
  let wsClearTimer = 0;
  let lastWsSeq = 0;
  $: if ($workspaceTransition.seq && $workspaceTransition.seq !== lastWsSeq) {
    lastWsSeq = $workspaceTransition.seq;
    wsAnimKey = $workspaceTransition.seq;
    wsAnimDir = $workspaceTransition.dir;
    clearTimeout(wsClearTimer);
    wsClearTimer = setTimeout(() => {
      wsAnimDir = 0;
    }, 500);
  }
</script>

<a class="skip-link" href="#main">Zum Inhalt springen</a>

<div class="app" class:collapsed={activeSidebarCollapsed} data-workspace={$activeWorkspace}>
  <button
    class="scrim"
    class:open={drawerOpen}
    type="button"
    tabindex="-1"
    aria-hidden="true"
    on:click={() => closeDrawer({ restoreFocus: true })}
  ></button>
  <div inert={captureMenuOpen} on:wheel={onSidebarWheel}>
    {#if $showCalendarSidebar}
      <CalendarWorkspaceSidebar open={drawerOpen} onClose={() => closeDrawer({ restoreFocus: true })} />
    {:else}
      <Sidebar open={drawerOpen} onClose={() => closeDrawer({ restoreFocus: true })} />
    {/if}
  </div>

  <div class="main-wrap" bind:this={mainWrap} inert={drawerOpen || captureMenuOpen}>
    {#if !$mobileMode}
    <header class="mobile-head">
      <button
        class="icon-btn"
        type="button"
        bind:this={menuButton}
        on:click={openDrawer}
        aria-label="Navigation öffnen"
        aria-expanded={drawerOpen}
        aria-controls="app-sidebar"
      >
        <Icon name="menu" />
      </button>
      <a class="mobile-brand" href="#/">
        <BrandMark size={24} />
        <span class="brand-word">Study Hub</span>
      </a>
      {#if $syncProblem}
        <a class="sync-alert" href="#/settings/data" title={$syncProblem.title}>
          <span class="sync-dot" aria-hidden="true"></span>Sync-Fehler
        </a>
      {/if}
      <button class="icon-btn" type="button" on:click={openPalette} aria-label="Suchen">
        <Icon name="search" />
      </button>
    </header>
    {:else}
      <header class="phone-bar">
        <a class="phone-brand" href="#/">
          <BrandMark size={24} />
          <span class="phone-brand-label">{phoneBrandLabel}</span>
          <span class="sr-only"> — Heute</span>
        </a>
        {#if $syncProblem}
          <a class="phone-sync" href="#/settings/data" title={$syncProblem.title}>
            <span class="sync-dot" aria-hidden="true"></span>Sync-Fehler
          </a>
        {/if}
        <div class="phone-bar-actions">
          <button class="phone-search" type="button" on:click={openPalette} aria-label="Suchen">
            <Icon name="search" size={18} />
          </button>
        </div>
      </header>
      {#if $route.name === 'homework' || $route.name === 'exams'}
        <nav class="task-switch" aria-label="Aufgaben">
          <div class="task-switch-track" style:--task-index={$route.name === 'exams' ? 1 : 0}>
            <span class="task-switch-thumb" aria-hidden="true"></span>
            <a href="#/homework" class:active={$route.name === 'homework'} aria-current={$route.name === 'homework' ? 'page' : undefined}>
              <span>Hausaufgaben</span>
              {#if openHwCount > 0}<span class="task-count mono">{openHwCount}</span>{/if}
            </a>
            <a href="#/exams" class:active={$route.name === 'exams'} aria-current={$route.name === 'exams' ? 'page' : undefined}>
              <span>Prüfungen</span>
              {#if upcomingExamsCount > 0}<span class="task-count mono">{upcomingExamsCount}</span>{/if}
            </a>
          </div>
        </nav>
      {/if}
    {/if}

    <main
      id="main"
      tabindex="-1"
      use:tabSwipe={{
        enabled: $mobileMode && ($route.name === 'homework' || $route.name === 'exams'),
        onNext: () => {
          if ($route.name === 'homework') { navigate('/exams'); return true; }
          return false;
        },
        onPrev: () => {
          if ($route.name === 'exams') { navigate('/homework'); return true; }
          return false;
        },
      }}
    >
      {#key wsAnimKey}
        <div
          class="ws-canvas"
          class:ws-enter-right={wsAnimDir > 0}
          class:ws-enter-left={wsAnimDir < 0}
          on:animationend={() => (wsAnimDir = 0)}
        >
          <slot />
        </div>
      {/key}
    </main>
  </div>

  {#if captureMenuOpen}
    <button class="fab-scrim" type="button" tabindex="-1" aria-label="Erfassen schliessen" on:click={closeCaptureMenu}></button>
    <div class="fab-menu" class:from-sidebar={menuFrom === 'sidebar'} bind:this={fabMenu} role="menu" aria-label="Was möchtest du erfassen?">
      <p class="fab-menu-title">Neu erfassen</p>
      <button class="fab-item" type="button" role="menuitem" on:click={() => openCapture('note')}>
        <Icon name="notes" size={18} /><span>Notiz</span>
      </button>
      <button class="fab-item" type="button" role="menuitem" on:click={() => openCapture('photo')}>
        <Icon name="photo" size={18} /><span>Foto</span>
      </button>
      <button class="fab-item" type="button" role="menuitem" on:click={() => openCapture('homework')}>
        <Icon name="homework" size={18} /><span>Hausaufgabe</span>
      </button>
      <button class="fab-item" type="button" role="menuitem" on:click={() => openCapture('exam')}>
        <Icon name="exams" size={18} /><span>Prüfung</span>
      </button>
      <button class="fab-item" type="button" role="menuitem" on:click={() => openCapture('module')}>
        <Icon name="modules" size={18} /><span>Modul</span>
      </button>
      <button class="fab-item" type="button" role="menuitem" on:click={() => openCapture('link')}>
        <Icon name="links" size={18} /><span>Link</span>
      </button>
    </div>
  {/if}

  {#if !$mobileMode}
  <button
    class="fab"
    type="button"
    bind:this={fabButton}
    on:click={toggleCaptureMenu}
    aria-label={captureMenuOpen ? 'Erfassen schliessen' : 'Erfassen'}
    aria-haspopup="menu"
    aria-expanded={captureMenuOpen}
  >
    <Icon name={captureMenuOpen ? 'x' : 'plus'} size={22} />
  </button>

  <div inert={drawerOpen || captureMenuOpen}>
    <TabBar onMore={toggleDrawer} expanded={drawerOpen} />
  </div>
  {:else}
    <MobileDock
      {moreOpen}
      captureOpen={commandOpen}
      onCapture={() => {
        moreOpen = false;
        commandOpen = !commandOpen;
      }}
      onMore={() => {
        commandOpen = false;
        moreOpen = !moreOpen;
      }}
    />
  {/if}
</div>

{#if $mobileMode}
  <CommandCenter
    open={commandOpen}
    initialKind={commandKind}
    onClose={() => { commandOpen = false; commandKind = ''; }}
    onCapture={(mode) => openCapture(mode)}
  />
  <MoreSheet open={moreOpen} onClose={() => (moreOpen = false)} />
{/if}
{#if planOpen}
  <PlanSessionDialog open on:close={() => (planOpen = false)} on:saved={(e) => { if (!e.detail?.keepOpen) planOpen = false; }} />
{/if}

<Palette open={$paletteOpen} on:close={closePalette} on:create={onPaletteCreate} on:action={onPaletteAction} />
<Palette open={switcherOpen} mode="notes" on:close={() => (switcherOpen = false)} />
<QuickCapture open={captureOpen} initialMode={captureMode} on:close={() => (captureOpen = false)} />
<ExamDialog
  open={examDialogOpen}
  initialDate={examDialogOpts.initialDate || ''}
  initialModuleId={examDialogOpts.initialModuleId || ''}
  initialTitle={examDialogOpts.initialTitle || ''}
  on:close={() => (examDialogOpen = false)}
/>
<HomeworkDialog
  open={hwDialogOpen}
  initialDate={hwDialogOpts.initialDate || ''}
  initialModuleId={hwDialogOpts.initialModuleId || ''}
  initialTitle={hwDialogOpts.initialTitle || ''}
  on:close={() => (hwDialogOpen = false)}
/>
<LinkDialog
  open={linkDialogOpen}
  initialModuleId={linkDialogOpts.initialModuleId || ''}
  on:close={() => (linkDialogOpen = false)}
/>
<ModuleDialog
  open={moduleDialogOpen}
  on:close={() => (moduleDialogOpen = false)}
/>

<Modal open={helpOpen} wide title="Tastaturkürzel" on:close={() => (helpOpen = false)}>
  <div class="shortcut-grid">
    <section class="shortcut-group">
      <h3>Allgemein</h3>
      <div class="shortcut-row"><span>Suche öffnen</span><span><kbd>/</kbd> oder <kbd>{isMac ? '⌥K' : 'Alt K'}</kbd></span></div>
      <div class="shortcut-row"><span>Notiz öffnen</span><span><kbd>{isMac ? '⌘O' : 'Ctrl O'}</kbd></span></div>
      <div class="shortcut-row"><span>Neue Notiz</span><span><kbd>N</kbd></span></div>
      <div class="shortcut-row"><span>Neue Hausaufgabe</span><span><kbd>H</kbd></span></div>
      <div class="shortcut-row"><span>Neue Prüfung</span><span><kbd>P</kbd></span></div>
      <div class="shortcut-row"><span>Lernzeit planen</span><span><kbd>L</kbd></span></div>
      <div class="shortcut-row"><span>Seitenleiste</span><span><kbd>S</kbd></span></div>
      <div class="shortcut-row"><span>Ablenkungsfrei (Notiz)</span><span><kbd>{isMac ? '⌘⇧F' : 'Ctrl Shift F'}</kbd></span></div>
      <div class="shortcut-row"><span>Nur das Wichtigste</span><span><kbd>{isMac ? '⌘⇧H' : 'Ctrl Shift H'}</kbd></span></div>
      <div class="shortcut-row"><span>Jetzt speichern</span><span><kbd>{isMac ? '⌥S' : 'Alt S'}</kbd></span></div>
    </section>

    <section class="shortcut-group">
      <h3>Navigation</h3>
      <div class="shortcut-row"><span>Study / Kalender</span><span><kbd>{isMac ? '⌥1' : 'Alt 1'}</kbd> / <kbd>{isMac ? '⌥2' : 'Alt 2'}</kbd></span></div>
      <div class="shortcut-row"><span>Heute</span><span><kbd>G</kbd> <kbd>H</kbd></span></div>
      <div class="shortcut-row"><span>Hausaufgaben</span><span><kbd>G</kbd> <kbd>A</kbd></span></div>
      <div class="shortcut-row"><span>Notizen</span><span><kbd>G</kbd> <kbd>N</kbd></span></div>
      <div class="shortcut-row"><span>Prüfungen</span><span><kbd>G</kbd> <kbd>P</kbd></span></div>
      <div class="shortcut-row"><span>Kalender</span><span><kbd>G</kbd> <kbd>K</kbd></span></div>
      <div class="shortcut-row"><span>Module</span><span><kbd>G</kbd> <kbd>M</kbd></span></div>
      <div class="shortcut-row"><span>Fokus</span><span><kbd>G</kbd> <kbd>F</kbd></span></div>
    </section>

    <section class="shortcut-group">
      <h3>Kalender</h3>
      <div class="shortcut-row"><span>Heute</span><span><kbd>T</kbd></span></div>
      <div class="shortcut-row"><span>Tag, Woche, Monat, Jahr</span><span><kbd>D</kbd> <kbd>W</kbd> <kbd>M</kbd> <kbd>Y</kbd></span></div>
      <div class="shortcut-row"><span>Zurück / Weiter</span><span><kbd>←</kbd> / <kbd>→</kbd></span></div>
      <div class="shortcut-row"><span>Zoomen</span><span><kbd>+</kbd> / <kbd>−</kbd> oder Pinch</span></div>
      <div class="shortcut-row"><span>Schnell erfassen</span><span><kbd>C</kbd></span></div>
      <div class="shortcut-row"><span>Termin löschen</span><span><kbd>{isMac ? '⌫' : 'Entf'}</kbd></span></div>
    </section>

    <section class="shortcut-group">
      <h3>Fokus & Hilfe</h3>
      <div class="shortcut-row"><span>Start / Pause</span><span><kbd>Space</kbd></span></div>
      <div class="shortcut-row"><span>Vollbild</span><span><kbd>F</kbd></span></div>
      <div class="shortcut-row"><span>Diese Hilfe</span><span><kbd>?</kbd></span></div>
      <div class="shortcut-row"><span>Schliessen</span><span><kbd>Esc</kbd></span></div>
    </section>
  </div>
  <svelte:fragment slot="footer">
    <button class="btn btn-primary" type="button" on:click={() => (helpOpen = false)}>Schliessen</button>
  </svelte:fragment>
</Modal>

<ExternalEventDialog />
<Toast />
<ContextMenuHost />

<style>
  .app {
    min-height: 100vh;
  }
  :global(body) {
    transition: background-color 180ms var(--ease-out);
  }
  /* Writing only (notes): nothing but the page. */
  :global(body.writing-only) .app :global(.sidebar),
  :global(body.writing-only) .app :global(.peek-zone),
  :global(body.writing-only) .app :global(.tabbar),
  :global(body.writing-only) .mobile-head,
  :global(body.writing-only) .fab {
    display: none;
  }
  .main-wrap {
    /* Clear the tab bar and the floating capture button above it. */
    padding-bottom: calc(var(--tabbar-h) + 88px + env(safe-area-inset-bottom, 0px));
  }
  main {
    width: min(1120px, 100%);
    margin: 0 auto;
    padding: var(--space-4);
  }
  main:focus {
    outline: none;
  }
  .ws-canvas {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: 100%;
  }
  /* Crisp, critically damped Zen-style workspace glide (composite-only). */
  .ws-canvas.ws-enter-right {
    animation: ws-in-right 240ms var(--ease-out);
  }
  .ws-canvas.ws-enter-left {
    animation: ws-in-left 240ms var(--ease-out);
  }
  @keyframes ws-in-right {
    from {
      opacity: 0.4;
      transform: translate3d(16px, 0, 0);
    }
  }
  @keyframes ws-in-left {
    from {
      opacity: 0.4;
      transform: translate3d(-16px, 0, 0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ws-canvas.ws-enter-right,
    .ws-canvas.ws-enter-left {
      animation: none;
    }
  }
  /* The workspace calendar scrolls inside, so on a narrow window too it needs the
     exact height between the head and the tab bar. */
  @media (max-width: 899.98px) {
    .main-wrap:has(:global(.cal-workspace)) {
      display: flex;
      flex-direction: column;
      height: 100dvh;
      padding-bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px));
    }
    .main-wrap:has(:global(.cal-workspace)) main {
      flex: 1;
      width: 100%;
      min-height: 0;
      padding: 0;
    }
  }
  /* ---- phone mode: the dock replaces header, tab bar and round button ---- */
  :global(:root[data-phone] body) {
    background: var(--frame);
  }
  :global(:root[data-phone]) .main-wrap {
    padding-bottom: calc(60px + 36px + env(safe-area-inset-bottom, 0px));
  }
  :global(:root[data-phone][data-phone-dock='docked']) .main-wrap {
    padding-bottom: calc(60px + 20px + env(safe-area-inset-bottom, 0px));
  }
  :global(:root[data-phone]) main {
    padding: 4px var(--space-4) var(--space-4);
  }
  /* One quiet row on top of every page: home, sync trouble, search. */
  .phone-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    width: min(640px, 100%);
    margin: 0 auto;
    padding: calc(6px + env(safe-area-inset-top, 0px)) var(--space-4) 2px;
  }
  .phone-brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 44px;
    min-height: 44px;
    margin-left: -4px;
    padding: 0 6px 0 4px;
    border-radius: 10px;
    color: var(--ink);
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }
  .phone-brand-label {
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 600;
    letter-spacing: -0.01em;
    max-width: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .phone-bar-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    flex: none;
  }
  .phone-search {
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 11px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--motion-quick), transform 100ms var(--ease-out);
  }
  .phone-search:active {
    background: var(--surface-sunken);
    transform: scale(0.95);
  }
  .phone-search:focus-visible,
  .phone-brand:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .phone-sync {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 4px 12px;
    border-radius: 999px;
    background: var(--warn-soft);
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 600;
    text-decoration: none;
  }
  .task-switch {
    width: min(640px, calc(100% - 2 * var(--space-4)));
    margin: 6px auto 0;
    padding: 4px;
    border-radius: var(--radius-card);
    background: var(--glass-bg);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--glass-border);
  }
  .task-switch-track {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .task-switch-thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 50%;
    border-radius: var(--radius-control);
    background: var(--surface);
    box-shadow: var(--glass-highlight), 0 1px 3px rgb(20 19 17 / 0.08), 0 0 0 0.5px var(--glass-border);
    transform: translate3d(calc(var(--task-index, 0) * 100%), 0, 0);
    transition: transform 240ms var(--ease-out);
    pointer-events: none;
  }
  :global([data-theme='dark']) .task-switch-thumb {
    background: var(--seg-thumb);
    box-shadow: inset 0 0.5px 0 rgb(255 255 255 / 0.1), 0 1px 4px rgb(0 0 0 / 0.35);
  }
  .task-switch a {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 44px;
    border-radius: var(--radius-control);
    color: var(--ink-3);
    font-size: var(--text-sm);
    font-weight: 550;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: color 160ms var(--ease-out), transform 110ms var(--ease-out);
  }
  .task-switch a:active {
    transform: scale(0.97);
  }
  .task-switch a.active {
    color: var(--ink);
    font-weight: 600;
  }
  .task-count {
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .task-switch a.active .task-count {
    color: var(--accent-strong);
  }
  :global(:root[data-phone]) .task-switch + main {
    padding-top: var(--space-4);
  }
  .mobile-head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: calc(var(--space-2) + env(safe-area-inset-top, 0px)) var(--space-3) var(--space-2);
    border-bottom: 1px solid var(--rule);
    background: var(--bg);
    position: sticky;
    top: 0;
    z-index: 30;
  }
  .sync-alert {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-radius: 8px;
    background: var(--warn-soft);
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 600;
    text-decoration: none;
  }
  .sync-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--warn);
  }
  .mobile-brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex: 1;
    min-width: 0;
    color: var(--ink);
    text-decoration: none;
    font-weight: 650;
  }
  @media (hover: hover) and (pointer: fine) {
    .mobile-brand:hover {
      color: var(--ink);
    }
  }
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: var(--overlay);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition:
      opacity var(--motion),
      visibility var(--motion);
  }
  .scrim.open {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }
  .brand-word {
    font-family: var(--font-display);
    font-size: 1rem;
    font-weight: 600;
    letter-spacing: -0.015em;
  }
  .icon-btn {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: 50%;
    background: var(--chrome-hover);
    color: var(--ink);
    transition: background-color var(--motion-quick), transform 100ms var(--ease-out);
  }
  .icon-btn:active {
    transform: scale(0.94);
    background: var(--chrome-active);
  }
  .fab {
    position: fixed;
    right: var(--space-4);
    bottom: calc(var(--tabbar-h) + 16px + env(safe-area-inset-bottom, 0px));
    z-index: 60;
    display: grid;
    place-items: center;
    width: 54px;
    height: 54px;
    border: 0;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.18);
    transition: background-color var(--motion-quick), transform 100ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .fab:hover {
      background: var(--accent-strong);
    }
  }
  .fab:active {
    transform: scale(0.96);
  }
  .fab-scrim {
    position: fixed;
    inset: 0;
    z-index: 55;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: color-mix(in srgb, var(--overlay) 45%, transparent);
    animation: fade-in 140ms var(--ease-out) backwards;
  }
  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }
  @keyframes menu-in {
    from {
      opacity: 0;
      transform: scale(0.96) translateY(4px);
    }
  }
  @keyframes menu-in-top {
    from {
      opacity: 0;
      transform: scale(0.96) translateY(-4px);
    }
  }
  .fab-menu {
    position: fixed;
    right: var(--space-4);
    bottom: calc(var(--tabbar-h) + 82px + env(safe-area-inset-bottom, 0px));
    z-index: 65;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: min(240px, calc(100vw - 32px));
    padding: var(--space-2);
    border: 0;
    border-radius: var(--radius-card);
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--glass-border), var(--glass-shadow);
    transform-origin: bottom right;
    animation: menu-in 170ms var(--ease-out) backwards;
  }
  @media (prefers-reduced-transparency: reduce) {
    .fab-menu,
    .task-switch {
      background: var(--surface);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  }
  .fab-menu-title {
    padding: var(--space-1) var(--space-3) var(--space-2);
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .fab-item {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 38px;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    font-size: var(--text-sm);
    text-align: left;
    transition: background-color 110ms var(--ease-out), color 110ms var(--ease-out), transform 80ms var(--ease-out);
  }
  .fab-item:active {
    transform: scale(0.98);
  }
  .fab-item:focus-visible {
    background: var(--accent);
    color: var(--accent-ink);
    outline: none;
  }
  .fab-item :global(svg) {
    color: var(--ink-2);
  }
  .fab-item:focus-visible :global(svg) {
    color: inherit;
  }
  @media (hover: hover) and (pointer: fine) {
    .fab-item:hover {
      background: var(--accent);
      color: var(--accent-ink);
      outline: none;
    }
    .fab-item:hover :global(svg) {
      color: inherit;
    }
  }
  .shortcut-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: var(--space-5);
  }
  .shortcut-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .shortcut-group h3 {
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-3);
    margin-bottom: 2px;
  }
  .shortcut-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    font-size: var(--text-sm);
    color: var(--ink-2);
  }
  .shortcut-row kbd {
    padding: 2px 6px;
    border: 1px solid var(--rule-strong);
    border-radius: 5px;
    background: var(--surface-2);
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 11px;
  }
  @media (min-width: 900px) {
    /* Zen: the chrome takes a light tint of the current programme colour. */
    :global(body) {
      background: var(--chrome-tint);
    }
    .scrim {
      display: none;
    }
    /* Zen / Helium: the page is one floating, rounded frame beside the
       sidebar. It scrolls on its own, so the chrome never moves. */
    .main-wrap {
      --view-h: calc(100dvh - 2 * var(--frame-gap));
      position: fixed;
      top: var(--frame-gap);
      right: var(--frame-gap);
      bottom: var(--frame-gap);
      left: var(--sidebar-w);
      z-index: 41;
      padding-bottom: calc(var(--space-6) + 40px);
      overflow-y: auto;
      overscroll-behavior: contain;
      border-radius: var(--frame-radius);
      background: var(--frame);
      box-shadow: var(--frame-shadow);
      transition: left var(--motion-smooth);
    }
    /* Zen collapsed: the sidebar floats in on demand, the page takes the room. */
    .app.collapsed .main-wrap {
      left: var(--frame-gap);
    }
    /* Classic collapsed keeps its icon rail; the page must not cover it. */
    :global(:root[data-layout='classic']) .app.collapsed .main-wrap {
      left: var(--sidebar-w-collapsed);
    }
    /* Dark: the page lies flat and fills the window, the sidebar floats above it. */
    :global([data-theme='dark'][data-layout='zen'] body) {
      background: var(--frame);
    }
    :global([data-theme='dark'][data-layout='zen']) .main-wrap {
      --view-h: 100dvh;
      top: 0;
      left: calc(var(--sidebar-w) + 4px);
      right: 0;
      bottom: 0;
      border-radius: 0;
      box-shadow: none;
    }
    :global([data-theme='dark'][data-layout='zen']) .app.collapsed .main-wrap {
      left: 0;
    }
    /* Classic uses the full window: no frame, no gaps. */
    :global(:root[data-layout='classic']) .main-wrap {
      --view-h: 100dvh;
      top: 0;
      right: 0;
      bottom: 0;
      border-radius: 0;
      box-shadow: none;
    }
    :global(:root[data-layout='classic']) main {
      padding-top: var(--space-5);
    }
    :global(:root[data-layout='classic']) .main-wrap:has(:global(.cal-page)) main {
      padding: 0;
    }
    /* Focus mode takes the whole window. */
    :global(body.writing-only) .app .main-wrap.main-wrap,
    :global(body.pomodoro-immersive) .main-wrap {
      inset: 0;
      border-radius: 0;
      box-shadow: none;
    }
    .mobile-head {
      display: none;
    }
    main {
      padding: var(--space-6) var(--space-6) var(--space-8);
    }
    /* Full-bleed workspace pages (e.g. Calendar) occupy the floating frame edge-to-edge. */
    .main-wrap:has(:global(.cal-page)) {
      display: flex;
      flex-direction: column;
      padding-bottom: 0;
      overflow: hidden;
    }
    .main-wrap:has(:global(.cal-page)) main {
      flex: 1;
      display: flex;
      flex-direction: column;
      width: 100%;
      max-width: none;
      min-height: 0;
      padding: 0;
    }
    .fab-menu {
      bottom: calc(var(--space-5) + var(--frame-gap) + 66px);
      right: calc(var(--space-5) + var(--frame-gap));
    }
    /* Desktop: capture lives in the sidebar, next to search. */
    .fab {
      display: none;
    }
    .fab-menu.from-sidebar {
      top: 56px;
      bottom: auto;
      left: 12px;
      right: auto;
      transform-origin: top left;
      animation-name: menu-in-top;
    }
    /* Phone mode forced on a wide screen: one centred phone-width column. */
    :global(:root[data-phone] body) {
      background: var(--frame);
    }
    :global(:root[data-phone] #app-sidebar) {
      display: none;
    }
    :global(:root[data-phone]) .main-wrap {
      position: static;
      margin: 0;
      overflow: visible;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
    }
    :global(:root[data-phone]) main {
      width: min(640px, 100%);
    }
  }
</style>
