<script>
  import { sessionName } from '../data/appointments.js';
  import { onMount, tick } from 'svelte';
  import { appState, openHomework, updateSettings } from '../stores/app.js';
  import { aiReady } from '../stores/ai.js';
  import { openPalette, requestCaptureMenu, syncProblem } from '../stores/ui.js';
  import { route, navigate, modulePath } from '../router.js';
  import { moduleColorMap } from '../data/moduleColors.js';
  import { persistedStore, layoutPref } from '../stores/viewPrefs.js';
  import { todayKey } from '../data/dates.js';
  import Icon from './Icon.svelte';
  import BrandMark from './brand/BrandMark.svelte';
  import WorkspaceSwitcher from './WorkspaceSwitcher.svelte';
  import { hint } from '../actions/hint.js';
  import { isCalendarWorkspaceMode, workspaceTransition } from '../stores/workspace.js';
  import { createSwipeTracker, wheelPixels } from './calendar/calendarZoom.js';
  import { relativeDayLabel, formatDate } from '../data/dates.js';
  import { lessonsOnDate } from '../data/planning.js';
  import { lessonLabel } from '../data/schedule.js';
  import { now as clockNow } from '../stores/clock.js';

  /** Drawer visibility on small screens. Ignored on desktop. */
  export let open = false;
  /** Called when a drawer link is used or the close button is pressed. */
  export let onClose = null;

  const modulePrefs = persistedStore('studyhub_sidebar_modules', { collapsed: false });

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
  const searchKey = isMac ? '⌥K' : 'Alt K';

  let navEl;
  let lastModuleId = null;
  let indicator = { y: 0, h: 0, visible: false };
  let indicatorReady = false;
  let isDesktop = typeof window === 'undefined' ? true : window.matchMedia('(min-width: 900px)').matches;

  onMount(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    isDesktop = mq.matches;
    const onChange = (event) => (isDesktop = event.matches);
    mq.addEventListener('change', onChange);

    // The selection pill follows layout changes (fonts, collapsing groups).
    const ro = new ResizeObserver(() => measureIndicator());
    if (navEl) ro.observe(navEl);
    // First placement without animation, then let it glide.
    measureIndicator().then(() => requestAnimationFrame(() => (indicatorReady = true)));
    return () => {
      mq.removeEventListener('change', onChange);
      ro.disconnect();
    };
  });

  $: moduleColors = moduleColorMap($appState.modules || []);
  $: modules = $appState.modules || [];
  $: programs = $appState.programs || [];
  $: currentProgramId = $appState.settings.currentProgramId || programs[0]?.id;
  $: collapsed = !!$appState.settings.navCollapsed;
  $: zen = $layoutPref.mode !== 'classic';
  // Collapsing on desktop: Zen hides the sidebar and reveals it from the left
  // edge (like Zen browser's compact mode); Klassisch keeps an icon rail.
  // The mobile drawer always shows full labels.
  $: compact = collapsed && isDesktop && !zen;
  $: hidden = collapsed && isDesktop && zen;
  $: if (!hidden) peek = false;
  // Tiles are the Zen look; Klassisch lists the same places as plain rows.
  $: showTiles = zen && !compact;

  let peek = false;
  let peekTimer = null;
  let movedAway = false;

  function showPeek() {
    clearTimeout(peekTimer);
    movedAway = false;
    peek = true;
  }

  async function showPeekFocus() {
    showPeek();
    await tick();
    document.querySelector('#app-sidebar .brand')?.focus({ preventScroll: true });
  }

  function hidePeekSoon() {
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => (peek = false), 280);
  }

  // Browsers with their own sidebar at the left edge (Zen, Helium) swallow the
  // last pixels: the pointer leaves the window before it rests on the zone.
  // Leaving to the left therefore counts as "show me the sidebar".
  function onPointerExit(event) {
    if (!hidden || event.relatedTarget || event.clientX > 12) return;
    if (event.clientY < 0 || event.clientY > window.innerHeight) return;
    showPeek();
    peekTimer = setTimeout(() => (peek = false), 1600);
  }

  function onSidebarLeave(event) {
    if (!hidden) return;
    if (!event.relatedTarget && event.clientX <= 12) onPointerExit(event);
    else hidePeekSoon();
  }

  // At the very edge the pointer sits beside the sidebar, not on it, so there is
  // no mouseleave to rely on: moving away from an open peek closes it as well.
  function onPointerMove(event) {
    if (!peek || event.buttons) return;
    const box = document.getElementById('app-sidebar')?.getBoundingClientRect();
    if (!box || event.clientX <= box.right) movedAway = false;
    else if (!movedAway) {
      movedAway = true;
      hidePeekSoon();
    }
  }

  // Resting on the edge opens it; passing by on the way to something else does not.
  let zoneTimer = null;
  function zoneEnter() {
    clearTimeout(zoneTimer);
    zoneTimer = setTimeout(showPeek, 70);
  }

  // Programmes are the spaces of the sidebar: swipe sideways over it, or hold
  // Ctrl and turn the wheel over the switcher, to move to the next one.
  function spaceGestures(node) {
    const track = createSwipeTracker();
    let turnedAt = 0;
    const step = (dir) => {
      const next = programs[programIndex + dir];
      if (next) selectProgram(next.id);
    };
    const onWheel = (event) => {
      if (programs.length < 2 || !isDesktop) return;
      if (event.ctrlKey && event.target instanceof Element && event.target.closest('.dock')) {
        event.preventDefault();
        if (Date.now() - turnedAt < 220 || !event.deltaY) return;
        turnedAt = Date.now();
        step(event.deltaY > 0 ? 1 : -1);
        return;
      }
      if (event.ctrlKey || event.metaKey) return;
      const dx = wheelPixels(event.deltaX, event.deltaMode);
      const dy = wheelPixels(event.deltaY, event.deltaMode);
      const dir = track(dx, dy, event.timeStamp);
      if (Math.abs(dx) > Math.abs(dy)) event.preventDefault();
      if (dir) step(dir);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return { destroy: () => node.removeEventListener('wheel', onWheel) };
  }

  function onFocusOut(event) {
    if (hidden && !event.currentTarget.contains(event.relatedTarget)) hidePeekSoon();
  }
  $: modulesCollapsed = !!$modulePrefs.collapsed;
  $: openCount = $openHomework.length;
  $: today = todayKey(new Date());
  $: dueNow = $openHomework.filter((h) => h.dueDate && h.dueDate <= today).length;
  $: currentProgram = programs.find((p) => p.id === currentProgramId) || programs[0] || null;
  $: programIndex = Math.max(0, programs.findIndex((p) => p.id === currentProgramId));
  $: nextProgram = programs[(programIndex + 1) % programs.length];
  $: nextProgramLabel = nextProgram?.code || nextProgram?.name || '–';
  $: programModules = modules
    .filter((m) => m.programId === currentProgramId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  $: activeModuleId = $route.name === 'module' ? $route.id : null;
  $: name = $route.name;

  $: examCount = ($appState.exams || []).filter((e) => e.date && e.date >= today).length;
  $: noteCount = ($appState.notes || []).length;
  $: todayEntries =
    ($appState.exams || []).filter((e) => e.date === today).length +
    ($appState.sessions || []).filter((x) => x.date === today && x.status === 'planned').length;

  // What waits behind each place, shown on hover before going there.
  $: byDate = (key) => (a, b) => (a[key] < b[key] ? -1 : 1);
  $: nextHomework = $openHomework.filter((h) => h.dueDate).sort(byDate('dueDate'))[0];
  $: nextExam = ($appState.exams || []).filter((e) => e.date && e.date >= today).sort(byDate('date'))[0];
  $: nextInDay = nextEntry($appState, today, new Date($clockNow));

  function nextEntry(s, key, at) {
    const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    return [
      ...lessonsOnDate(s, key).map((l) => ({ start: l.start, title: lessonLabel(s, l) })),
      ...(s.sessions || []).filter((x) => x.date === key && x.status === 'planned' && x.start).map((x) => ({ start: x.start, title: sessionName(x) })),
      ...(s.exams || []).filter((x) => x.date === key && x.time).map((x) => ({ start: x.time, title: x.title })),
    ]
      .filter((x) => x.start >= time)
      .sort(byDate('start'))[0];
  }
  const when = (key) => relativeDayLabel(key) || formatDate(key, 'short');

  // On desktop in Workspace mode, Calendar is its own top-level workspace in
  // the bottom dock, freeing the 4th Study tile for Notizen. On narrow windows
  // (< 900px) and in Classic mode, Kalender stays in the main list so it is
  // always reachable from the mobile drawer.
  $: desktopWorkspaceMode = $isCalendarWorkspaceMode && isDesktop;
  $: places = desktopWorkspaceMode
    ? [
        { key: 'today', href: '#/', label: 'Heute', icon: 'today', color: 'var(--accent)', count: dueNow, countLabel: 'fällig', active: name === 'today', preview: dueNow ? `${dueNow} ${dueNow === 1 ? 'Aufgabe' : 'Aufgaben'} fällig` : 'Heute ist nichts fällig' },
        { key: 'homework', href: '#/homework', label: 'Hausaufgaben', icon: 'homework', color: 'var(--ev-homework)', count: openCount, countLabel: 'offen', active: name === 'homework', preview: nextHomework ? `${nextHomework.title} · ${when(nextHomework.dueDate)}` : 'Keine Frist offen' },
        { key: 'exams', href: '#/exams', label: 'Prüfungen', icon: 'exams', color: 'var(--ev-exam)', count: examCount, countLabel: 'geplant', active: name === 'exams', preview: nextExam ? `${nextExam.title} · ${when(nextExam.date)}` : 'Keine Prüfung geplant' },
        { key: 'notes', href: '#/notes', label: 'Notizen', icon: 'notes', color: 'var(--ok)', count: noteCount, countLabel: 'Notizen', active: name === 'notes' || name === 'note', preview: noteCount ? `${noteCount} ${noteCount === 1 ? 'Notiz' : 'Notizen'}` : 'Noch keine Notizen' },
      ]
    : [
        { key: 'today', href: '#/', label: 'Heute', icon: 'today', color: 'var(--accent)', count: dueNow, countLabel: 'fällig', active: name === 'today', preview: dueNow ? `${dueNow} ${dueNow === 1 ? 'Aufgabe' : 'Aufgaben'} fällig` : 'Heute ist nichts fällig' },
        { key: 'homework', href: '#/homework', label: 'Hausaufgaben', icon: 'homework', color: 'var(--ev-homework)', count: openCount, countLabel: 'offen', active: name === 'homework', preview: nextHomework ? `${nextHomework.title} · ${when(nextHomework.dueDate)}` : 'Keine Frist offen' },
        { key: 'exams', href: '#/exams', label: 'Prüfungen', icon: 'exams', color: 'var(--ev-exam)', count: examCount, countLabel: 'geplant', active: name === 'exams', preview: nextExam ? `${nextExam.title} · ${when(nextExam.date)}` : 'Keine Prüfung geplant' },
        { key: 'calendar', href: '#/calendar', label: 'Kalender', icon: 'calendar', color: 'var(--ev-session)', count: todayEntries, countLabel: 'heute', active: name === 'calendar', preview: nextInDay ? `${nextInDay.start} ${nextInDay.title}` : 'Heute nichts mehr' },
      ];

  // Opening a module from search/Today should bring its program into view.
  $: if (activeModuleId && activeModuleId !== lastModuleId) {
    lastModuleId = activeModuleId;
    const active = modules.find((m) => m.id === activeModuleId);
    if (active && active.programId && active.programId !== currentProgramId) {
      updateSettings({ currentProgramId: active.programId });
    }
  }

  // Re-place the selection pill whenever the list or the route changes.
  $: $route.path, programModules, modulesCollapsed, compact, $aiReady, navEl && measureIndicator();

  async function measureIndicator() {
    await tick();
    const active = navEl?.querySelector('.nav-link.active');
    if (!active) {
      indicator = { ...indicator, visible: false };
      return;
    }
    indicator = { y: active.offsetTop, h: active.offsetHeight, visible: true };
    active.scrollIntoView({ block: 'nearest' });
  }

  function toggleCollapsed() {
    peek = false;
    updateSettings({ navCollapsed: !collapsed });
  }

  function toggleModules() {
    modulePrefs.update((prefs) => ({ ...prefs, collapsed: !prefs.collapsed }));
  }

  function selectProgram(programId) {
    if (programId === currentProgramId) return;
    updateSettings({ currentProgramId: programId });
    if ($route.name === 'module') navigate('/modules');
  }

  function cycleProgram() {
    if (programs.length < 2) return;
    const next = programs[(programIndex + 1) % programs.length];
    selectProgram(next.id);
  }

  function moduleTitle(mod) {
    return [mod.code, mod.title].filter(Boolean).join(' ');
  }

  function search() {
    if (!isDesktop) onClose?.();
    openPalette();
  }

  // Close the mobile drawer after a navigation link, including links to the
  // page that is already open (no hashchange fires in that case).
  function closeDrawerOnNavigation(node) {
    const handler = (event) => {
      if (isDesktop) return;
      if (event.target instanceof Element && event.target.closest('a')) onClose?.();
    };
    node.addEventListener('click', handler);
    return {
      destroy() {
        node.removeEventListener('click', handler);
      },
    };
  }
</script>

<svelte:document on:mouseout={onPointerExit} on:mousemove={onPointerMove} />

<aside
  class="sidebar"
  class:collapsed={compact}
  class:hidden
  class:peek
  on:mouseenter={() => hidden && showPeek()}
  on:mouseleave={onSidebarLeave}
  use:spaceGestures
  on:focusin={() => hidden && showPeek()}
  on:focusout={onFocusOut}
  class:open
  aria-label="Hauptnavigation"
  id="app-sidebar"
  role={open && !isDesktop ? 'dialog' : undefined}
  aria-modal={open && !isDesktop ? 'true' : undefined}
>
  <div class="brand-row">
    <a class="brand" href="#/" aria-label={compact ? 'Study Hub' : undefined} on:click={() => !isDesktop && onClose?.()}>
      <BrandMark size={24} />
      {#if !compact}<span class="brand-word">Study Hub</span>{/if}
    </a>
    {#if isDesktop}
      <button
        class="collapse"
        type="button"
        on:click={toggleCollapsed}
        aria-label={collapsed ? 'Seitenleiste anheften' : 'Seitenleiste einklappen'}
        use:hint={{ text: collapsed ? 'Seitenleiste anheften' : 'Seitenleiste einklappen' }}
      >
        <Icon name="sidebar" size={18} />
      </button>
    {:else}
      <button class="collapse" type="button" on:click={() => onClose?.()} aria-label="Navigation schliessen" title="Schliessen">
        <Icon name="x" size={18} />
      </button>
    {/if}
  </div>

  <!-- Zen: the address bar lives at the top of the sidebar. -->
  <div class="sidebar-body" class:ws-slide-in={$workspaceTransition.dir < 0}>
  <div class="search-row">
  <button
    class="search"
    type="button"
    on:click={search}
    aria-label={compact ? 'Suchen' : undefined}
    aria-keyshortcuts="Alt+K"
    use:hint={compact ? { text: 'Suchen', shortcut: searchKey } : undefined}
  >
    <Icon name="search" size={15} />
    {#if !compact}
      <span class="search-text">Suchen</span>
      <kbd>{searchKey}</kbd>
    {/if}
  </button>
  {#if isDesktop}
    <button
      class="capture"
      type="button"
      aria-label="Erfassen"
      aria-haspopup="menu"
      on:click={requestCaptureMenu}
      use:hint={{ text: 'Neu erfassen' }}
    >
      <Icon name="plus" size={16} />
    </button>
  {/if}
  </div>

  {#if showTiles}
    <div class="tiles" use:closeDrawerOnNavigation>
      {#each places as place (place.key)}
        <a
          class="tile"
          class:active={place.active}
          href={place.href}
          style:--tile={place.color}
          aria-current={place.active ? 'page' : undefined}
          use:hint={{ text: place.preview, placement: 'bottom' }}
        >
          <span class="tile-icon" aria-hidden="true"><Icon name={place.icon} size={15} stroke={1.6} /></span>
          {#if place.count > 0}<span class="tile-count">{place.count}</span>{/if}
          <span class="tile-label">{place.label}</span>
        </a>
      {/each}
    </div>
  {/if}

  <nav class="nav-scroll" bind:this={navEl} aria-label="Seiten" use:closeDrawerOnNavigation>
    <span
      class="indicator"
      class:visible={indicator.visible}
      class:ready={indicatorReady}
      style:--y={`${indicator.y}px`}
      style:--h={`${indicator.h}px`}
      aria-hidden="true"
    ></span>

    {#if !showTiles}
    {#each places as place (place.key)}
      <a
        class="nav-link"
        class:active={place.active}
        href={place.href}
        aria-current={place.active ? 'page' : undefined}
        aria-label={compact ? `${place.label}${place.count ? `, ${place.count} ${place.countLabel}` : ''}` : undefined}
        use:hint={{ text: compact ? `${place.label}: ${place.preview}` : place.preview }}
      >
        <Icon name={place.icon} size={17} />
        {#if !compact}<span class="nav-label">{place.label}</span>{/if}
        {#if place.count}<span class="nav-count" aria-hidden={compact ? 'true' : undefined}>{place.count}</span>{/if}
      </a>
    {/each}
    {/if}

    {#if !compact}
      <div class="section-head-row">
        <button class="section-head" type="button" aria-expanded={!modulesCollapsed} on:click={toggleModules}>
          <span class="section-name">Module</span>
          <span class="section-chevron" class:closed={modulesCollapsed}><Icon name="chevronDown" size={13} stroke={1.8} /></span>
        </button>
        {#if $isCalendarWorkspaceMode && isDesktop && programs.length > 1}
          <button
            class="prog-chip"
            type="button"
            on:click={cycleProgram}
            style:--dot={currentProgram?.accent}
            title={`Zu ${nextProgramLabel} wechseln`}
            aria-label={`Aktuelles Programm: ${currentProgram?.name || '–'}. Zu ${nextProgramLabel} wechseln`}
          >
            <span class="prog-dot" aria-hidden="true"></span>
            <span>{currentProgram?.name || '–'}</span>
          </button>
        {/if}
      </div>
    {/if}

    <div class="group" class:closed={modulesCollapsed && !compact} on:transitionend={measureIndicator}>
      <div class="group-inner" inert={modulesCollapsed && !compact}>
        {#each programModules as mod (mod.id)}
          <a
            class="nav-link module-link"
            class:active={$route.name === 'module' && $route.id === mod.id}
            href="#{modulePath(mod.id)}"
            aria-label={compact ? moduleTitle(mod) : undefined}
            aria-current={$route.name === 'module' && $route.id === mod.id ? 'page' : undefined}
            use:hint={compact ? { text: moduleTitle(mod) } : undefined}
          >
            {#if compact}
              <span class="rail-code">{mod.code || mod.title?.slice(0, 2)}</span>
            {:else}
              <span class="mod-dot" style:--dot={moduleColors.get(mod.id) || currentProgram?.accent} aria-hidden="true"></span>
              <span class="module-title">{mod.title || mod.code}</span>
              {#if mod.code && mod.title}<span class="module-code">{mod.code}</span>{/if}
            {/if}
          </a>
        {/each}

        {#if programModules.length === 0}
          <a class="nav-link quiet" href="#/modules" aria-label={compact ? 'Modul erstellen' : undefined} use:hint={compact ? { text: 'Modul erstellen' } : undefined}>
            <Icon name="plus" size={16} />
            {#if !compact}<span>Modul erstellen</span>{/if}
          </a>
        {:else}
          <a
            class="nav-link quiet"
            class:active={$route.name === 'modules'}
            href="#/modules"
            aria-label={compact ? 'Alle Module' : undefined}
            aria-current={$route.name === 'modules' ? 'page' : undefined}
            use:hint={compact ? { text: 'Alle Module' } : undefined}
          >
            <Icon name="modules" size={16} />
            {#if !compact}<span>Alle Module</span>{/if}
          </a>
        {/if}
      </div>
    </div>

    {#if !compact}<p class="section-label">Werkzeuge</p>{:else}<span class="rail-rule" aria-hidden="true"></span>{/if}
    {#if !desktopWorkspaceMode}
      <a class="nav-link" class:active={name === 'notes' || name === 'note'} href="#/notes" aria-label={compact ? 'Notizen' : undefined} aria-current={name === 'notes' || name === 'note' ? 'page' : undefined} use:hint={compact ? { text: 'Notizen' } : undefined}>
        <Icon name="notes" size={17} />
        {#if !compact}<span>Notizen</span>{/if}
      </a>
    {/if}
    <a class="nav-link" class:active={name === 'focus'} href="#/focus" aria-label={compact ? 'Fokus' : undefined} aria-current={name === 'focus' ? 'page' : undefined} use:hint={compact ? { text: 'Fokus' } : undefined}>
      <Icon name="focus" size={17} />
      {#if !compact}<span>Fokus</span>{/if}
    </a>
    <a class="nav-link" class:active={name === 'links'} href="#/links" aria-label={compact ? 'Links' : undefined} aria-current={name === 'links' ? 'page' : undefined} use:hint={compact ? { text: 'Links' } : undefined}>
      <Icon name="links" size={17} />
      {#if !compact}<span>Links</span>{/if}
    </a>
    {#if $aiReady}
      <a class="nav-link" class:active={name === 'assistant'} href="#/assistant" aria-label={compact ? 'Assistent' : undefined} aria-current={name === 'assistant' ? 'page' : undefined} use:hint={compact ? { text: 'Assistent' } : undefined}>
        <Icon name="sparkle" size={17} />
        {#if !compact}<span>Assistent</span>{/if}
      </a>
    {/if}
  </nav>
  </div>

  {#if $syncProblem}
    <a
      class="sync-alert"
      href="#/settings/data"
      title={$syncProblem.title}
      aria-label={compact ? 'Sync fehlgeschlagen, Details in den Einstellungen' : undefined}
      use:closeDrawerOnNavigation
    >
      <span class="sync-dot" aria-hidden="true"></span>
      {#if !compact}<span>Sync fehlgeschlagen</span><span class="sync-more">Details</span>{/if}
    </a>
  {/if}

  <!-- Zen: workspaces live at the bottom; settings sit beside them. -->
  <div class="dock" use:closeDrawerOnNavigation>
    <a
      class="dock-btn settings-link"
      class:active={name === 'settings' || name === 'widget' || name === 'desktop'}
      href="#/settings"
      aria-label="Einstellungen"
      aria-current={name === 'settings' || name === 'widget' || name === 'desktop' ? 'page' : undefined}
      use:hint={{ text: 'Einstellungen' }}
    >
      <Icon name="settings" size={17} />
    </a>

    {#if $isCalendarWorkspaceMode && isDesktop}
      <WorkspaceSwitcher {compact} />
    {:else if programs.length > 1}
      {#if compact}
        <button
          class="dock-btn program-rail"
          type="button"
          on:click={cycleProgram}
          style:--dot={currentProgram?.accent}
          aria-label={`Programm wechseln, aktuell ${currentProgram?.name || '—'}`}
          use:hint={{ text: `Programm wechseln (aktuell ${currentProgram?.name || '–'})` }}
        >
          <span class="space-dot" aria-hidden="true"></span>
        </button>
      {:else}
        <div
          class="spaces"
          role="group"
          aria-label="Programm wählen"
          style:--seg-index={programIndex}
          style:--seg-count={programs.length}
        >
          {#each programs as program (program.id)}
            <button
              class="program-option"
              class:active={program.id === currentProgramId}
              type="button"
              aria-pressed={program.id === currentProgramId}
              style:--dot={program.accent}
              on:click={() => selectProgram(program.id)}
            >
              <span class="space-dot" aria-hidden="true"></span>
              <span>{program.name}</span>
            </button>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
</aside>

{#if hidden && !peek}
  <!-- The zone catches the pointer at the edge; the grip shows where the sidebar went. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="peek-zone" on:mouseenter={zoneEnter} on:mouseleave={() => clearTimeout(zoneTimer)}>
    <button class="grip" type="button" aria-label="Seitenleiste zeigen" title="Seitenleiste zeigen (S heftet sie an)" on:click={showPeekFocus}><i aria-hidden="true"></i></button>
  </div>
{/if}

<style>
  .sidebar {
    --row-h: 32px;
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 80;
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: min(var(--sidebar-w), 86vw);
    height: 100dvh;
    padding: 12px 10px calc(10px + env(safe-area-inset-bottom, 0px));
    overflow: hidden;
    background: var(--chrome-tint);
    color: var(--chrome-ink);
    box-shadow: var(--shadow-3);
    border-radius: 0 16px 16px 0;
    transform: translateX(-104%);
    visibility: hidden;
    transition:
      transform var(--motion-smooth),
      width var(--motion-smooth),
      background-color 600ms var(--ease-out),
      visibility 0s linear 320ms;
  }
  .sidebar.open {
    transform: translateX(0);
    visibility: visible;
    transition:
      transform var(--motion-smooth),
      width var(--motion-smooth),
      background-color 600ms var(--ease-out),
      visibility 0s;
  }

  /* ---------- brand + window controls ---------- */
  .brand-row {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: none;
    min-height: 32px;
    padding-left: 4px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
    padding: 4px;
    border-radius: var(--radius-medium);
    color: var(--ink);
    text-decoration: none;
  }
  .brand:hover {
    color: var(--ink);
  }
  .brand-word {
    font-family: var(--font-display);
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    white-space: nowrap;
  }
  .collapse {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: var(--radius-medium);
    background: transparent;
    color: var(--ink-2);
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .collapse:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .collapse:active {
    background: var(--chrome-active);
    transform: scale(0.94);
  }

  /* ---------- search (address bar) ---------- */
  .search-row {
    display: flex;
    gap: 8px;
  }
  .sidebar.collapsed .search-row {
    flex-direction: column;
    align-items: center;
  }
  .capture {
    display: grid;
    place-items: center;
    flex: none;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-medium);
    background: color-mix(in srgb, var(--frame) 72%, transparent);
    box-shadow: inset 0 0 0 1px var(--frame-edge);
    color: var(--ink-2);
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .capture:hover {
    background: var(--frame);
    color: var(--ink);
  }
  .capture:active {
    transform: scale(0.94);
  }
  .sidebar.collapsed .capture {
    width: 40px;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
    width: 100%;
    height: 32px;
    padding: 0 8px 0 10px;
    border: 0;
    border-radius: var(--radius-medium);
    background: color-mix(in srgb, var(--frame) 72%, transparent);
    box-shadow: inset 0 0 0 1px var(--frame-edge);
    color: var(--ink-2);
    font-size: 0.8125rem;
    text-align: left;
    transition: background-color var(--motion-quick), box-shadow var(--motion-quick), transform 80ms var(--ease-out);
  }
  .search:hover {
    background: var(--frame);
    box-shadow: inset 0 0 0 1px var(--rule-strong);
    color: var(--ink);
  }
  .search:active {
    transform: scale(0.985);
  }
  .search-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .search kbd {
    padding: 2px 5px;
    border: 1px solid var(--rule);
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--ink-3);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-weight: 500;
    line-height: 1;
  }

  /* ---------- list ---------- */
  .nav-scroll {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 1px;
    min-height: 0;
    margin: 0 -4px;
    padding: 2px 4px 8px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    mask-image: linear-gradient(to bottom, transparent 0, #000 6px, #000 calc(100% - 14px), transparent 100%);
  }
  .nav-scroll::-webkit-scrollbar {
    display: none;
  }
  /* Zen-style selection: one raised pill that glides to the active row. */
  .indicator {
    position: absolute;
    top: 0;
    right: 4px;
    left: 4px;
    z-index: 0;
    height: var(--h);
    border-radius: 8px;
    background: var(--chrome-active);
    opacity: 0;
    transform: translateY(var(--y));
    pointer-events: none;
  }
  .indicator.visible {
    opacity: 1;
    transform: translateY(var(--y));
  }
  .indicator.ready {
    transition:
      transform 200ms var(--ease-out),
      height 200ms var(--ease-out),
      opacity 150ms var(--ease-out);
  }
  .nav-link {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    flex: none;
    width: 100%;
    min-height: var(--row-h);
    padding: 0 9px;
    border-radius: 8px;
    color: var(--chrome-ink);
    font-size: 0.8125rem;
    font-weight: 500;
    line-height: 1.2;
    text-decoration: none;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .nav-link:active {
    transform: scale(0.985);
  }
  .nav-link :global(svg) {
    flex: none;
    color: var(--ink-2);
    transition: color var(--motion-quick), transform var(--motion-smooth);
  }
  .nav-link:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .nav-link.active {
    background: transparent;
    color: var(--ink);
    font-weight: 600;
  }
  .nav-link.active :global(svg) {
    color: var(--accent-strong);
  }
  .quiet {
    color: var(--ink-2);
  }
  /* Tiles: quiet fill, calm semantic glyph, tabular mono count and label. */
  .tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    flex: none;
  }
  .tile {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    row-gap: 8px;
    min-width: 0;
    padding: 10px 12px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--frame) 48%, var(--chrome-hover));
    box-shadow: inset 0 0 0 1px var(--rule-soft);
    color: var(--ink);
    text-decoration: none;
    transition: background-color var(--motion-quick), box-shadow var(--motion-quick), transform 100ms var(--ease-out);
  }
  .tile:hover {
    background: var(--chrome-active);
    color: var(--ink);
  }
  .tile:active {
    transform: scale(0.97);
  }
  .tile.active {
    background: var(--chrome-raised);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 42%, var(--frame-edge)), 0 1px 3px rgb(25 24 22 / 0.08);
  }
  .tile.active .tile-label {
    font-weight: 600;
  }
  .sidebar-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1 1 auto;
    min-height: 0;
  }
  .sidebar-body.ws-slide-in {
    animation: sb-from-left 220ms var(--ease-out);
  }
  @keyframes sb-from-left {
    from { opacity: 0.4; transform: translate3d(-14px, 0, 0); }
  }
  .section-head-row {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 12px;
  }
  .section-head-row .section-head {
    margin-top: 0;
    flex: 1;
    min-width: 0;
  }
  .prog-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 22px;
    padding: 0 7px;
    border: 1px solid var(--rule-soft);
    border-radius: 999px;
    background: var(--chrome-hover);
    color: var(--ink-2);
    font: inherit;
    font-size: 0.68rem;
    font-weight: 500;
    cursor: pointer;
    flex: none;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 90ms var(--ease-out);
  }
  .prog-chip:hover {
    background: var(--chrome-active);
    color: var(--ink);
  }
  .prog-chip:active {
    transform: scale(0.95);
  }
  .prog-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--dot, var(--accent));
  }
  :global(:root[data-layout='classic']) .tile {
    background: var(--surface-2);
  }
  :global(:root[data-layout='classic']) .tile.active {
    background: var(--accent-soft);
    box-shadow: none;
  }
  .tile-icon {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--tile) 10%, transparent);
    color: var(--tile);
  }
  .tile-count {
    justify-self: end;
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 1rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }
  .tile-label {
    grid-column: 1 / -1;
    overflow: hidden;
    color: var(--ink-2);
    font-size: 0.75rem;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tile.active .tile-label {
    color: var(--ink);
  }
  .nav-label {
    flex: 1;
    min-width: 0;
  }
  .nav-count {
    margin-left: auto;
    color: var(--ink-3);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  .sidebar.collapsed .nav-count {
    position: absolute;
    top: 7px;
    right: 7px;
    width: 6px;
    height: 6px;
    overflow: hidden;
    border-radius: 50%;
    background: var(--accent);
    color: transparent;
    font-size: 0;
  }

  .section-head {
    display: flex;
    align-items: baseline;
    gap: 6px;
    width: 100%;
    margin-top: 12px;
    padding: 4px 8px;
    border: 0;
    border-radius: var(--radius-small);
    background: transparent;
    color: var(--ink-3);
    text-align: left;
  }
  .section-name {
    color: var(--ink-2);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0;
  }
  .section-label {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--ink-3);
  }
  .section-label {
    margin: 16px 8px 4px;
  }
  /* Finder: the disclosure chevron only shows on hover/focus. */
  .section-chevron {
    display: grid;
    place-items: center;
    align-self: center;
    margin-left: auto;
    opacity: 0;
    transition: opacity var(--motion-quick), transform var(--motion-smooth);
  }
  .section-chevron.closed {
    transform: rotate(-90deg);
  }
  .section-head:hover .section-chevron,
  .section-head:focus-visible .section-chevron,
  .section-chevron.closed {
    opacity: 1;
  }
  .group {
    display: grid;
    grid-template-rows: 1fr;
    transition: grid-template-rows var(--motion-smooth);
  }
  .group.closed {
    grid-template-rows: 0fr;
  }
  .group-inner {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-height: 0;
    overflow: hidden;
    transition: opacity var(--motion-smooth);
  }
  .group.closed .group-inner {
    opacity: 0;
  }
  .module-link {
    gap: 9px;
  }
  .mod-dot {
    width: 8px;
    height: 8px;
    flex: none;
    margin-inline: 4px;
    border-radius: 50%;
    background: var(--dot, var(--accent));
    box-shadow: inset 0 0 0 0.5px rgb(0 0 0 / 0.15);
    transition: transform var(--motion-smooth), box-shadow var(--motion-smooth);
  }

  .module-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .module-code {
    flex: none;
    color: var(--ink-2);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
  }
  .rail-code {
    max-width: 36px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: 0.01em;
    color: var(--ink-2);
  }
  .nav-link.active .rail-code {
    color: var(--accent-strong);
  }
  .rail-rule {
    display: block;
    width: 22px;
    height: 1px;
    margin: 8px auto;
    background: var(--frame-edge);
  }

  /* ---------- dock: settings + spaces ---------- */
  .sync-alert {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
    margin-bottom: 8px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--warn-soft);
    color: var(--ink);
    font-size: 0.8125rem;
    font-weight: 550;
    text-decoration: none;
  }
  .sync-alert:hover {
    background: color-mix(in srgb, var(--warn) 20%, var(--warn-soft));
  }
  .sidebar.collapsed .sync-alert {
    justify-content: center;
    width: 40px;
    height: 32px;
    margin-inline: auto;
    padding: 0;
  }
  .sync-dot {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--warn);
  }
  .sync-more {
    margin-left: auto;
    color: var(--ink-2);
    font-weight: 500;
  }
  .dock {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
    padding-top: 8px;
    border-top: 0.5px solid var(--frame-edge);
  }
  .dock-btn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .dock-btn:active {
    transform: scale(0.94);
  }
  .dock-btn:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .dock-btn.active {
    background: var(--chrome-active);
    color: var(--ink);
  }
  .spaces {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 0;
    padding: 2px;
    border-radius: 9px;
    background: var(--chrome-hover);
  }
  /* Sliding thumb, like a macOS segmented control. */
  .spaces::before {
    content: '';
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 2px;
    width: calc((100% - 4px) / var(--seg-count, 2));
    border-radius: 7px;
    background: var(--chrome-raised);
    box-shadow: 0 0 0 0.5px var(--frame-edge), 0 1px 3px rgb(0 0 0 / 0.1);
    transform: translateX(calc(var(--seg-index, 0) * 100%));
    transition: transform var(--motion-smooth);
    pointer-events: none;
  }
  .program-option {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 0 6px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    font-size: 0.75rem;
    font-weight: 600;
    white-space: nowrap;
    transition: color var(--motion-quick);
  }
  .program-option:hover,
  .program-option.active {
    color: var(--ink);
  }
  .space-dot {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 50%;
    background: var(--dot, var(--accent));
    transition: transform var(--motion-smooth), box-shadow var(--motion-smooth);
  }


  /* ---------- collapsed rail ---------- */
  .sidebar.collapsed {
    width: var(--sidebar-w-collapsed);
    align-items: center;
    padding-inline: 8px;
  }
  .sidebar.collapsed .brand-row {
    flex-direction: column;
    gap: 8px;
    padding: 0;
  }
  .sidebar.collapsed .brand {
    flex: none;
    padding: 4px;
  }
  .sidebar.collapsed .search {
    justify-content: center;
    width: 40px;
    padding: 0;
  }
  /* Rail: no card, just a soft pill behind the coloured icon. */
  .sidebar.collapsed .nav-scroll {
    align-items: center;
    width: 100%;
  }
  .sidebar.collapsed .indicator {
    right: auto;
    left: 50%;
    width: 40px;
    margin-left: -20px;
  }
  .sidebar.collapsed .nav-link {
    justify-content: center;
    gap: 0;
    width: 40px;
    min-height: 36px;
    padding: 0;
  }
  .sidebar.collapsed .dock {
    flex-direction: column-reverse;
    gap: 4px;
  }

  /* ---------- classic layout ---------- */
  :global(:root[data-layout='classic']) .sidebar {
    --row-h: 28px;
    background: var(--chrome-tint);
    border-right: 1px solid var(--rule);
  }
  :global(:root[data-layout='classic']) .search {
    background: var(--surface-2);
  }
  :global(:root[data-layout='classic']) .indicator {
    background: var(--accent-soft);
    box-shadow: none;
  }

  /* Zen collapsed: the sidebar waits off-screen and floats in over the page
     while the pointer is at the left edge or focus is inside it. */
  .peek-zone {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 69;
    display: grid;
    align-items: center;
    width: 14px;
  }
  .grip {
    display: grid;
    place-items: center;
    width: 14px;
    height: 88px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }
  .grip i {
    width: 4px;
    height: 36px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--ink) 22%, transparent);
    transition: height 160ms var(--ease-out), background-color 160ms var(--ease-out);
  }
  .peek-zone:hover .grip i {
    height: 56px;
    background: var(--accent);
  }
  .grip:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    border-radius: 6px;
  }
  @media (min-width: 900px) {
    .sidebar.hidden {
      top: var(--frame-gap);
      bottom: var(--frame-gap);
      left: var(--frame-gap);
      z-index: 70;
      height: auto;
      border-radius: 12px;
      background: var(--chrome);
      box-shadow: 0 0 0 1px var(--frame-edge), 0 16px 48px rgb(0 0 0 / 0.22);
      transform: translateX(calc(-100% - 2 * var(--frame-gap)));
      transition: transform 260ms var(--ease-spring), box-shadow 260ms var(--ease-out);
    }
    .sidebar.hidden.peek {
      transform: none;
    }
  }
  @media (min-width: 900px) and (prefers-reduced-motion: reduce) {
    .sidebar.hidden {
      transition: none;
    }
  }
  @media (min-width: 900px) {
    .sidebar {
      background: transparent;
      z-index: 40;
      width: var(--sidebar-w);
      padding-top: 14px;
      border-radius: 0;
      box-shadow: none;
      transform: none;
      visibility: visible;
    }
    .sidebar.collapsed {
      width: var(--sidebar-w-collapsed);
    }
    /* Dark: a raised panel in front of the page. */
    :global([data-theme='dark'][data-layout='zen']) .sidebar:not(.hidden) {
      inset: var(--frame-gap) auto var(--frame-gap) var(--frame-gap);
      z-index: 42;
      width: calc(var(--sidebar-w) - var(--frame-gap));
      height: auto;
      padding-top: 10px;
      border-radius: 14px;
      background: var(--chrome-tint);
      box-shadow: var(--sidebar-lift);
    }
  }
  @media (pointer: coarse) {
    .sidebar {
      --row-h: 44px;
    }
    .collapse,
    .dock-btn {
      width: 44px;
      height: 44px;
    }
    .search {
      height: 44px;
    }
    .program-option {
      height: 40px;
    }
    .section-chevron {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .sidebar,
    .indicator.ready,
    .group,
    .group-inner {
      transition: none;
    }
  }
</style>
