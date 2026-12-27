<script>
  /**
   * Dedicated left sidebar for the Calendar workspace (desktop).
   * Calm, uncluttered Study Hub Zen layout: Brand row, Search + Capture row,
   * Mini Calendar, Category visibility filters, Upcoming deadlines, and the
   * bottom-dock Workspace Switcher. (Scale selection lives in the top bar.)
   */
  import { onMount } from 'svelte';
  import { appState } from '../../stores/app.js';
  import { planningState } from '../../stores/planning.js';
  import { now as clockNow } from '../../stores/clock.js';
  import { layoutPref } from '../../stores/viewPrefs.js';
  import { openPalette } from '../../stores/ui.js';
  import {
    calendarWorkspace,
    normalizeCalendarWorkspace,
    setCalendarAnchor,
    toggleCalendarCategory,
    toggleCalendarSidebarCollapsed,
    dispatchCalendarCommand,
    workspaceTransition,
  } from '../../stores/workspace.js';
  import { monthModel } from '../../data/calendar.js';
  import { upcomingDeadlines } from '../../data/deadlines.js';
  import { weekKeys } from '../../data/planning.js';
  import {
    todayKey,
    parseDateKey,
    formatMonth,
    formatDate,
    weekdayShort,
    relativeDayLabel,
  } from '../../data/dates.js';
  import { downloadIcs } from '../../services/calendarExport.js';
  import Icon from '../Icon.svelte';
  import BrandMark from '../brand/BrandMark.svelte';
  import CalendarToggles from '../CalendarToggles.svelte';
  import WorkspaceSwitcher from '../WorkspaceSwitcher.svelte';
  import CalendarSyncChip from '../CalendarSyncChip.svelte';
  import { hint } from '../../actions/hint.js';

  /** Below 900px the sidebar is a drawer, opened and closed by the shell. */
  export let open = false;
  export let onClose = null;

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
  const searchKey = isMac ? '⌥K' : 'Alt K';

  const CATEGORY_ITEMS = [
    { key: 'lessons', label: 'Lektionen', color: 'var(--ink-3)' },
    { key: 'exams', label: 'Prüfungen', color: 'var(--ev-exam)' },
    { key: 'sessions', label: 'Lernzeiten', color: 'var(--ev-session)' },
    { key: 'events', label: 'Termine', color: 'var(--ev-event)' },
    { key: 'homework', label: 'Hausaufgaben', color: 'var(--ev-homework)' },
    { key: 'external', label: 'Externe Kalender', color: 'var(--sys-blue)' },
  ];

  let peek = false;
  let peekTimer = null;
  let miniOffset = 0;
  let quickMenuOpen = false;
  let isDesktop = typeof window === 'undefined' ? true : window.matchMedia('(min-width: 900px)').matches;

  onMount(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    isDesktop = mq.matches;
    const onChange = (e) => (isDesktop = e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  });

  $: todayNow = new Date($clockNow);
  $: today = todayKey(todayNow);
  $: ws = normalizeCalendarWorkspace($calendarWorkspace, today);
  $: collapsed = ws.sidebarCollapsed;
  $: zen = $layoutPref.mode !== 'classic';
  $: compact = collapsed && isDesktop && !zen;
  $: hidden = collapsed && isDesktop && zen;
  $: if (!hidden) peek = false;

  $: anchorDateObj = parseDateKey(ws.anchorDate) || todayNow;
  $: anchorYear = anchorDateObj.getFullYear();
  $: anchorMonth = anchorDateObj.getMonth();
  $: activeWeekKeys = weekKeys(ws.anchorDate);

  $: miniDate = new Date(anchorYear, anchorMonth + miniOffset, 1);
  $: miniYear = miniDate.getFullYear();
  $: miniMonth = miniDate.getMonth();
  $: miniPrefix = `${miniYear}-${String(miniMonth + 1).padStart(2, '0')}`;
  $: miniWeeks = monthModel(miniYear, miniMonth, $appState, todayNow);
  $: weekdayLabels = miniWeeks[0].map((d) => weekdayShort(parseDateKey(d.key)).slice(0, 2));

  $: upcoming = upcomingDeadlines($appState, { limit: 5, now: todayNow });
  $: hasExternalEvents =
    Object.values($planningState.externalBusy || {}).some((l) => l?.length) ||
    Object.values($planningState.externalAllDay || {}).some((l) => l?.length);
  $: visibleCategoryItems = CATEGORY_ITEMS.filter((c) => c.key !== 'external' || hasExternalEvents);

  function showPeek() {
    clearTimeout(peekTimer);
    peek = true;
  }

  function hidePeekSoon() {
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => (peek = false), 280);
  }

  function onFocusOut(event) {
    if (hidden && !event.currentTarget.contains(event.relatedTarget)) hidePeekSoon();
  }

  function closeDrawer() {
    if (!isDesktop) onClose?.();
  }

  function pickMiniDate(key) {
    closeDrawer();
    miniOffset = 0;
    setCalendarAnchor(key);
    dispatchCalendarCommand('jumpTo', { date: key });
  }

  function triggerQuickCreate(kind) {
    quickMenuOpen = false;
    closeDrawer();
    dispatchCalendarCommand('create', { kind, date: ws.selectedDate || ws.anchorDate });
  }

  function exportCurrentWeek() {
    downloadIcs($appState, { from: activeWeekKeys[0], to: activeWeekKeys[6] });
  }

  function openUpcoming(item) {
    closeDrawer();
    if (item.date) {
      setCalendarAnchor(item.date);
      dispatchCalendarCommand('jumpTo', { date: item.date });
    }
    dispatchCalendarCommand('peek', { kind: item.kind, id: item.item.id });
  }
</script>

<svelte:window on:click={(e) => quickMenuOpen && !e.target?.closest?.('.capture-wrap') && (quickMenuOpen = false)} />

<aside
  class="cal-ws-sidebar"
  class:collapsed={compact}
  class:hidden
  class:peek
  class:open
  role={open && !isDesktop ? 'dialog' : undefined}
  aria-modal={open && !isDesktop ? 'true' : undefined}
  id="app-sidebar"
  aria-label="Kalender-Workspace-Navigation"
  on:mouseenter={() => hidden && showPeek()}
  on:mouseleave={() => hidden && hidePeekSoon()}
  on:focusin={() => hidden && showPeek()}
  on:focusout={onFocusOut}
>
  <div class="brand-row">
    <a class="brand" href="#/calendar" aria-label={compact ? 'Study Hub Kalender' : undefined}>
      <BrandMark size={24} />
      {#if !compact}<span class="brand-word">Study Hub</span>{/if}
    </a>
    {#if !isDesktop}
      <button class="collapse" type="button" on:click={() => onClose?.()} aria-label="Navigation schliessen" title="Schliessen">
        <Icon name="x" size={18} />
      </button>
    {:else}
      <button
        class="collapse"
        type="button"
        on:click={() => { peek = false; toggleCalendarSidebarCollapsed(); }}
        aria-label={collapsed ? 'Kalender-Sidebar anheften' : 'Kalender-Sidebar einklappen'}
        use:hint={{ text: collapsed ? 'Sidebar anheften' : 'Sidebar einklappen' }}
      >
        <Icon name="sidebar" size={18} />
      </button>
    {/if}
  </div>

  <div class="sidebar-body" class:ws-slide-in={$workspaceTransition.dir > 0}>
    <!-- Same address-bar + capture row as the Study sidebar -->
    <div class="search-row">
      <button
        class="search"
        type="button"
        on:click={openPalette}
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
      <div class="capture-wrap">
        <button
          class="capture"
          type="button"
          aria-label="Neuer Eintrag"
          aria-haspopup="menu"
          aria-expanded={quickMenuOpen}
          on:click|stopPropagation={() => (quickMenuOpen = !quickMenuOpen)}
          use:hint={{ text: 'Neuer Eintrag', shortcut: 'C' }}
        >
          <Icon name="plus" size={16} />
        </button>
        {#if quickMenuOpen}
          <div class="create-menu" role="menu">
            <button role="menuitem" type="button" on:click={() => triggerQuickCreate('event')}>
              <Icon name="calendar" size={14} /> Termin
            </button>
            <button role="menuitem" type="button" on:click={() => triggerQuickCreate('session')}>
              <Icon name="plan" size={14} /> Lernzeit planen
            </button>
            <button role="menuitem" type="button" on:click={() => triggerQuickCreate('homework')}>
              <Icon name="homework" size={14} /> Hausaufgabe
            </button>
            <button role="menuitem" type="button" on:click={() => triggerQuickCreate('exam')}>
              <Icon name="exams" size={14} /> Prüfung
            </button>
          </div>
        {/if}
      </div>
    </div>

    {#if !compact}
      <div class="sidebar-scroll">
        <section class="sb-section mini" aria-labelledby="ws-mini-title">
          <div class="mini-head">
            <h2 id="ws-mini-title">{formatMonth(miniYear, miniMonth)}</h2>
            <div class="mini-nav">
              <button
                class="mini-nav-btn"
                type="button"
                aria-label="Vorheriger Monat"
                on:click={() => (miniOffset -= 1)}
              >
                <Icon name="chevronLeft" size={13} />
              </button>
              <button
                class="mini-nav-btn"
                type="button"
                aria-label="Nächster Monat"
                on:click={() => (miniOffset += 1)}
              >
                <Icon name="chevronRight" size={13} />
              </button>
            </div>
          </div>
          <div class="mini-grid" role="group" aria-label="Datum wählen">
            {#each weekdayLabels as wd}
              <span class="mini-wd" aria-hidden="true">{wd}</span>
            {/each}
            {#each miniWeeks as wk, wi (wi)}
              {#each wk as day (day.key)}
                <button
                  class="mini-day"
                  class:out={day.key.slice(0, 7) !== miniPrefix}
                  class:today={day.isToday}
                  class:selected={day.key === ws.selectedDate}
                  class:in-week={ws.scale === 'week' && activeWeekKeys.includes(day.key)}
                  type="button"
                  aria-label={`${formatDate(day.key, 'long')}${day.isToday ? ', heute' : ''}`}
                  aria-current={day.key === ws.selectedDate ? 'date' : undefined}
                  on:click={() => pickMiniDate(day.key)}
                >
                  {Number(day.key.slice(8))}
                  {#if day.exams.length || day.homework.length || day.sessions.length}
                    <i class="mini-dot" class:exam={day.exams.length > 0} aria-hidden="true"></i>
                  {/if}
                </button>
              {/each}
            {/each}
          </div>
        </section>

        <section class="sb-section" aria-labelledby="ws-cat-title">
          <p class="sb-heading" id="ws-cat-title">Kalender</p>
          <div class="cat-list">
            {#each visibleCategoryItems as cat (cat.key)}
              {@const checked = ws.categories[cat.key] !== false}
              <button
                class="cat-row"
                class:off={!checked}
                type="button"
                role="switch"
                aria-checked={checked}
                on:click={() => toggleCalendarCategory(cat.key)}
              >
                <span class="cat-box" class:checked style:--cat-c={cat.color} aria-hidden="true">
                  {#if checked}<Icon name="check" size={10} stroke={2.6} />{/if}
                </span>
                <span class="cat-label">{cat.label}</span>
              </button>
            {/each}
          </div>
          <CalendarToggles />
        </section>

        <section class="sb-section" aria-labelledby="ws-upcoming-title">
          <p class="sb-heading" id="ws-upcoming-title">Demnächst</p>
          {#if upcoming.length}
            <div class="upcoming-list">
              {#each upcoming as item (item.kind + item.item.id)}
                <button
                  class="upcoming-row"
                  type="button"
                  on:click={() => openUpcoming(item)}
                >
                  <span class="up-dot" class:exam={item.kind === 'exam'} aria-hidden="true"></span>
                  <span class="up-title">{item.item.title}</span>
                  <span class="up-date" class:overdue={item.days < 0}>
                    {relativeDayLabel(item.date, todayNow) || formatDate(item.date, 'short')}
                  </span>
                </button>
              {/each}
            </div>
          {:else}
            <p class="sb-empty">Keine anstehenden Fristen</p>
          {/if}
        </section>

        <div class="sb-tools">
          <a class="export-row" href="#/settings/schedule" title="Wochen-Stundenplan und Quartale bearbeiten">
            <Icon name="clock" size={14} />
            <span>Stundenplan bearbeiten</span>
          </a>
          <CalendarSyncChip />
          <button
            class="export-row"
            type="button"
            on:click={exportCurrentWeek}
            title="Diese Woche als .ics-Datei exportieren"
          >
            <Icon name="download" size={14} />
            <span>Woche exportieren (.ics)</span>
          </button>
        </div>
      </div>
    {:else}
      <div class="compact-spacer"></div>
    {/if}
  </div>

  <!-- Identical bottom dock geometry as Sidebar.svelte -->
  <div class="dock">
    <a
      class="dock-btn"
      href="#/settings"
      aria-label="Einstellungen"
      use:hint={{ text: 'Einstellungen' }}
    >
      <Icon name="settings" size={17} />
    </a>
    <WorkspaceSwitcher {compact} />
  </div>
</aside>

{#if hidden && !peek}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="peek-zone" on:mouseenter={showPeek}>
    <button class="grip" type="button" aria-label="Kalender-Seitenleiste zeigen" title="Kalender-Seitenleiste zeigen" on:click={showPeek}><i aria-hidden="true"></i></button>
  </div>
{/if}

<style>
  .cal-ws-sidebar {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: var(--sidebar-w);
    height: 100dvh;
    padding: 12px 10px 10px;
    background: var(--chrome-tint);
    color: var(--chrome-ink);
    overflow: hidden;
    transition: width var(--motion-smooth), transform var(--motion-smooth), background-color 360ms var(--ease-out);
  }
  .cal-ws-sidebar.collapsed {
    width: var(--sidebar-w-collapsed);
    padding: 12px 8px 10px;
  }
  .cal-ws-sidebar.hidden {
    z-index: 65;
    transform: translateX(-100%);
    pointer-events: none;
  }
  .cal-ws-sidebar.hidden.peek {
    transform: translateX(0);
    pointer-events: auto;
    box-shadow: var(--shadow-3);
    border-right: 1px solid var(--frame-edge);
  }
  @media (max-width: 899.98px) {
    .cal-ws-sidebar {
      z-index: 80;
      width: min(var(--sidebar-w), 86vw);
      border-radius: 0 16px 16px 0;
      transform: translateX(-104%);
      visibility: hidden;
      box-shadow: var(--shadow-3);
      transition:
        transform var(--motion-smooth),
        visibility 0s linear 320ms;
    }
    .cal-ws-sidebar.open {
      transform: none;
      visibility: visible;
      transition: transform var(--motion-smooth);
    }
  }
  /* Dark: a raised panel in front of the page, like the Study sidebar. */
  @media (min-width: 900px) {
    :global([data-theme='dark'][data-layout='zen']) .cal-ws-sidebar:not(.hidden):not(.collapsed) {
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
  .peek-zone {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 60;
    display: flex;
    align-items: center;
    width: 12px;
  }
  .grip {
    display: grid;
    place-items: center;
    width: 12px;
    height: 72px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }
  .grip i {
    width: 4px;
    height: 44px;
    border-radius: 999px;
    background: var(--rule-strong);
    opacity: 0.45;
    transition: opacity var(--motion-quick), background-color var(--motion-quick);
  }
  .grip:hover i,
  .grip:focus-visible i {
    opacity: 1;
    background: var(--accent);
  }

  .sidebar-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    flex: 1 1 auto;
    min-height: 0;
  }
  .sidebar-body.ws-slide-in {
    animation: sb-from-right 440ms cubic-bezier(0.19, 1, 0.22, 1);
  }
  @keyframes sb-from-right {
    from { opacity: 0; transform: translate3d(34px, 0, 0); }
  }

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
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 90ms var(--ease-out);
  }
  .collapse:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .collapse:active {
    transform: scale(0.93);
  }

  .search-row {
    display: flex;
    gap: 8px;
    flex: none;
  }
  .cal-ws-sidebar.collapsed .search-row {
    flex-direction: column;
    align-items: center;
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
    background: color-mix(in srgb, var(--frame) 86%, transparent);
    box-shadow: inset 0 0 0 1px var(--frame-edge);
    color: var(--ink-2);
    font-size: 0.8125rem;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--motion-quick), box-shadow var(--motion-quick), transform 90ms var(--ease-out);
  }
  .search:hover {
    background: var(--frame);
    box-shadow: inset 0 0 0 1px var(--rule-strong);
    color: var(--ink);
  }
  .search:active {
    transform: scale(0.98);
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
  .capture-wrap {
    position: relative;
    flex: none;
  }
  .capture {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-medium);
    background: color-mix(in srgb, var(--frame) 86%, transparent);
    box-shadow: inset 0 0 0 1px var(--frame-edge);
    color: var(--ink-2);
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 90ms var(--ease-out);
  }
  .capture:hover {
    background: var(--frame);
    color: var(--ink);
  }
  .capture:active {
    transform: scale(0.93);
  }
  .cal-ws-sidebar.collapsed .capture {
    width: 40px;
  }
  .create-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 184px;
    padding: 4px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
    box-shadow: var(--shadow-2);
    transform-origin: top right;
    animation: menu-pop 140ms var(--ease-out);
  }
  @keyframes menu-pop {
    from { opacity: 0; transform: translateY(-4px) scale(0.96); }
  }
  .create-menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.8125rem;
    text-align: left;
    cursor: pointer;
    transition: background-color 110ms var(--ease-out), transform 80ms var(--ease-out);
  }
  .create-menu button:hover {
    background: var(--surface-2);
  }
  .create-menu button:active {
    transform: scale(0.98);
  }

  .sidebar-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 4px 2px 8px;
    scrollbar-width: none;
    mask-image: linear-gradient(to bottom, transparent 0, #000 6px, #000 calc(100% - 14px), transparent 100%);
  }
  .sidebar-scroll::-webkit-scrollbar {
    display: none;
  }

  .sb-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .sb-heading {
    margin: 0;
    padding: 0 6px;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.015em;
    color: var(--ink-2);
  }

  .mini {
    padding-top: 2px;
  }
  .mini-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 4px;
  }
  .mini-head h2 {
    margin: 0;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--ink);
  }
  .mini-nav {
    display: inline-flex;
    gap: 2px;
  }
  .mini-nav-btn {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
    transition: background-color 120ms var(--ease-out), transform 90ms var(--ease-out);
  }
  .mini-nav-btn:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .mini-nav-btn:active {
    transform: scale(0.9);
  }
  .mini-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 1px;
  }
  .mini-wd {
    padding: 2px 0 4px;
    text-align: center;
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--ink-3);
  }
  .mini-day {
    position: relative;
    display: grid;
    place-items: center;
    height: 27px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 110ms var(--ease-out), transform 90ms var(--ease-out);
  }
  .mini-day:hover {
    background: var(--chrome-hover);
  }
  .mini-day:active {
    transform: scale(0.92);
  }
  .mini-day.out {
    color: var(--ink-3);
    font-weight: 400;
  }
  .mini-day.in-week {
    background: color-mix(in srgb, var(--accent) 7%, transparent);
    border-radius: 0;
  }
  .mini-day.selected {
    background: var(--chrome-raised);
    box-shadow: inset 0 0 0 1px var(--rule-strong);
    color: var(--ink);
    font-weight: 600;
    border-radius: 6px;
  }
  .mini-day.today {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
    border-radius: 6px;
  }
  .mini-dot {
    position: absolute;
    bottom: 2px;
    left: 50%;
    width: 3px;
    height: 3px;
    margin-left: -1.5px;
    border-radius: 50%;
    background: var(--ev-session);
  }
  .mini-dot.exam {
    background: var(--ev-exam);
  }
  .mini-day.today .mini-dot {
    background: var(--accent-ink);
  }

  .cat-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .cat-row {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 30px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--chrome-ink);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 90ms var(--ease-out);
  }
  .cat-row:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .cat-row:active {
    transform: scale(0.98);
  }
  .cat-row.off {
    color: var(--ink-3);
  }
  .cat-box {
    display: grid;
    place-items: center;
    width: 14px;
    height: 14px;
    flex: none;
    border-radius: 4px;
    border: 1.5px solid var(--cat-c, var(--ink-3));
    background: transparent;
    color: var(--accent-ink);
    transition: background-color 140ms var(--ease-out);
  }
  .cat-box.checked {
    background: var(--cat-c, var(--accent));
    border-color: var(--cat-c, var(--accent));
  }
  .cat-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .upcoming-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .upcoming-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    padding: 4px 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--chrome-ink);
    font: inherit;
    font-size: 0.78rem;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 90ms var(--ease-out);
  }
  .upcoming-row:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .upcoming-row:active {
    transform: scale(0.98);
  }
  .up-dot {
    width: 6px;
    height: 6px;
    flex: none;
    border-radius: 50%;
    background: var(--ev-homework);
  }
  .up-dot.exam {
    background: var(--ev-exam);
  }
  .up-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .up-date {
    flex: none;
    font-size: 0.68rem;
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .up-date.overdue {
    color: var(--warn);
    font-weight: 600;
  }
  .sb-empty {
    margin: 0;
    padding: 2px 8px;
    font-size: 0.75rem;
    color: var(--ink-3);
  }

  .sb-tools {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 10px;
    border-top: 1px solid var(--rule-soft);
  }
  .export-row {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 30px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: 0.78rem;
    text-decoration: none;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick);
  }
  /* The connect button of the sync chip is a row like its neighbours here. */
  .sb-tools :global(.connect) {
    justify-content: flex-start;
    width: 100%;
    min-height: 30px;
    padding: 0 8px;
    color: var(--ink-2);
    font-size: 0.78rem;
    font-weight: 400;
  }
  .export-row:hover,
  .sb-tools :global(.connect:hover) {
    background: var(--chrome-hover);
    color: var(--ink);
  }

  .compact-spacer {
    flex: 1;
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
    text-decoration: none;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 90ms var(--ease-out);
  }
  .dock-btn:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .dock-btn:active {
    transform: scale(0.93);
  }

  .mini-day:focus-visible,
  .cat-row:focus-visible,
  .upcoming-row:focus-visible,
  .dock-btn:focus-visible,
  .search:focus-visible,
  .capture:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  @media (prefers-reduced-motion: reduce) {
    .sidebar-body.ws-slide-in,
    .create-menu {
      animation: none;
    }
  }
</style>
