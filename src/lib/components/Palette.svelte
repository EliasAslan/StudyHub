<script>
  import { createEventDispatcher } from 'svelte';
  import { appState, createNote, updateHomework } from '../stores/app.js';
  import { route } from '../router.js';
  import { todayKey, addDays } from '../data/dates.js';
  import { subscribePomodoro, startPomodoro, pausePomodoro, resumePomodoro, dismissPomodoro } from '../services/pomodoroEngine.js';
  import { downloadIcs } from '../services/calendarExport.js';
  import { weekKeys } from '../data/planning.js';
  import { onDestroy } from 'svelte';
  import { aiReady } from '../stores/ai.js';
  import { searchAll, searchSettings, totalResults, matchesQuery } from '../data/search.js';
  import { norm } from '../data/wikiLinks.js';
  import { navigate, notePath, modulePath } from '../router.js';
  import { persistedStore } from '../stores/viewPrefs.js';
  import Icon from './Icon.svelte';
  import { openBackLayer } from '../actions/backLayer.js';
  import { mobileMode } from '../stores/mobile.js';
  import { openRemindersDrawer, triggerTestAlert } from '../stores/alerts.js';

  export let open = false;
  /** 'all' = command palette, 'notes' = quick note switcher. */
  export let mode = 'all';
  const dispatch = createEventDispatcher();

  let query = '';
  let activeIndex = 0;
  let inputEl;
  let paletteEl;
  let wasOpen = false;
  let previousOverflow = null;
  let lastFocused = null;
  let releaseBack = null;
  /** Height left above the on-screen keyboard, so results are never covered. */
  let viewportHeight = null;
  let stopViewport = null;

  function watchViewport() {
    const vv = window.visualViewport;
    if (!vv) return null;
    const update = () => (viewportHeight = Math.round(vv.height));
    update();
    vv.addEventListener('resize', update);
    return () => vv.removeEventListener('resize', update);
  }

  onDestroy(() => {
    releaseBack?.();
    stopViewport?.();
  });

  /** Device-level memory: what the user opens most and most recently. */
  const usage = persistedStore('studyhub_palette_usage', { counts: {}, recent: [] });
  /* Explicit reactive dependency so Svelte re-ranks when memory changes. */
  $: usageCounts = $usage.counts || {};

  const navigation = [
    { id: 'nav-today', label: 'Heute', group: 'Gehen', icon: 'today', href: '#/' },
    { id: 'nav-homework', label: 'Hausaufgaben', group: 'Gehen', icon: 'homework', href: '#/homework' },
    { id: 'nav-modules', label: 'Module', group: 'Gehen', icon: 'modules', href: '#/modules' },
    { id: 'nav-notes', label: 'Notizen', group: 'Gehen', icon: 'notes', href: '#/notes' },
    { id: 'nav-exams', label: 'Prüfungen', group: 'Gehen', icon: 'exams', href: '#/exams' },
    { id: 'nav-calendar', label: 'Kalender', group: 'Gehen', icon: 'calendar', href: '#/calendar' },
    { id: 'nav-week', label: 'Woche planen', group: 'Gehen', icon: 'week', href: '#/calendar?view=week' },
    { id: 'nav-links', label: 'Links', group: 'Gehen', icon: 'links', href: '#/links' },
    { id: 'nav-focus', label: 'Fokus', group: 'Gehen', icon: 'focus', href: '#/focus' },
    { id: 'nav-settings', label: 'Einstellungen', group: 'Gehen', icon: 'settings', href: '#/settings' },
  ];

  const assistantNav = {
    id: 'nav-assistant',
    label: 'Assistent',
    group: 'Gehen',
    icon: 'sparkle',
    href: '#/assistant',
  };

  const creates = [
    { id: 'new-note', label: 'Neue Notiz', group: 'Erstellen', icon: 'notes', create: 'note', keys: 'n' },
    { id: 'new-homework', label: 'Neue Hausaufgabe', group: 'Erstellen', icon: 'homework', create: 'homework', keys: 'h' },
    { id: 'new-reminder', label: 'Neue Erinnerung', group: 'Erstellen', icon: 'bell', create: 'reminder', keys: 'r' },
    { id: 'new-exam', label: 'Neue Prüfung', group: 'Erstellen', icon: 'exams', create: 'exam' },
    { id: 'new-module', label: 'Neues Modul', group: 'Erstellen', icon: 'modules', create: 'module' },
    { id: 'new-link', label: 'Neuer Link', group: 'Erstellen', icon: 'links', create: 'link' },
    { id: 'new-session', label: 'Lernzeit planen', group: 'Erstellen', icon: 'plan', href: '#/calendar?plan=today' },
  ];

  let timerState = null;
  const stopTimerWatch = subscribePomodoro(({ state }) => (timerState = state));
  onDestroy(stopTimerWatch);

  /** Timer command that fits the current timer. */
  $: timerItems = timerState
    ? [
        timerState.status === 'running'
          ? { id: 'timer-pause', label: 'Timer pausieren', group: 'Timer', icon: 'pause', fn: pausePomodoro }
          : timerState.status === 'paused'
            ? { id: 'timer-resume', label: 'Timer fortsetzen', group: 'Timer', icon: 'play', fn: resumePomodoro }
            : { id: 'timer-open', label: 'Timer öffnen', group: 'Timer', icon: 'focus', href: '#/focus' },
        { id: 'timer-stop', label: 'Timer beenden', group: 'Timer', icon: 'stop', fn: dismissPomodoro },
      ]
    : [{ id: 'timer-start', label: 'Timer starten', group: 'Timer', icon: 'focus', fn: () => startPomodoro({}) }];

  /** A few actions for the page you are on. */
  $: hereItems = contextItems($route, $appState);

  function contextItems(r, s) {
    const out = [];
    const today = todayKey();
    if (r?.name === 'homework') {
      const overdue = (s.homework || []).filter((h) => !h.done && h.dueDate && h.dueDate < today);
      if (overdue.length) {
        out.push({
          id: 'here-overdue-today',
          label: `${overdue.length} Überfällige auf heute legen`,
          group: 'Hier',
          icon: 'move',
          fn: () => overdue.forEach((h) => updateHomework(h.id, { dueDate: today })),
        });
      }
    }
    if (r?.name === 'calendar') {
      out.push({ id: 'here-week-ics', label: 'Diese Woche als .ics exportieren', group: 'Hier', icon: 'download', fn: () => {
        const keys = weekKeys(today);
        downloadIcs(s, { from: keys[0], to: keys[6] });
      } });
      out.push({ id: 'here-plan', label: 'Lernzeit planen', group: 'Hier', icon: 'plan', href: '#/calendar?plan=today' });
    }
    return out;
  }

  /** Recently changed homework, exams, sessions and notes (newest first). */
  $: editedItems = [
    ...(($appState.homework || []).filter((h) => !h.done).map((h) => ({ at: h.updatedAt, item: { id: `hw-${h.id}`, label: h.title, icon: 'homework', href: `#/homework?id=${h.id}` } }))),
    ...(($appState.exams || []).map((e) => ({ at: e.updatedAt, item: { id: `exam-${e.id}`, label: e.title, icon: 'exams', href: `#/exams?id=${e.id}` } }))),
    ...(($appState.sessions || []).filter((x) => x.status === 'planned').map((x) => ({ at: x.updatedAt, item: { id: `session-${x.id}`, label: x.title || 'Lernzeit', icon: 'plan', href: `#/calendar?session=${x.id}` } }))),
    ...(($appState.notes || []).map((n) => ({ at: n.updatedAt, item: { id: `note-${n.id}`, label: n.title || 'Ohne Titel', icon: 'notes', href: `#${notePath(n.id)}` } }))),
  ]
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .slice(0, 5)
    .map((x) => ({ ...x.item, group: 'Zuletzt bearbeitet' }));

  const actions = [
    { id: 'open-reminders', label: 'Erinnerungen öffnen', group: 'Meldungen', icon: 'bell', fn: openRemindersDrawer },
    { id: 'test-alert-bubble', label: 'Dynamic Island testen', group: 'Meldungen', icon: 'phone', fn: () => triggerTestAlert() },
    { id: 'export', label: 'JSON exportieren', group: 'Einstellungen', icon: 'file', action: 'export' },
  ];

  $: notesOnly = mode === 'notes';

  $: if (open && !wasOpen) {
    wasOpen = true;
    query = '';
    activeIndex = 0;
    lastFocused = document.activeElement;
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    releaseBack = openBackLayer(() => {
      releaseBack = null;
      close();
    });
    stopViewport = watchViewport();
    queueMicrotask(() => inputEl?.focus());
  }
  $: if (!open) {
    releaseBack?.();
    releaseBack = null;
    stopViewport?.();
    stopViewport = null;
    if (previousOverflow !== null) document.body.style.overflow = previousOverflow;
    previousOverflow = null;
    wasOpen = false;
  }
  $: if (!open && lastFocused) {
    lastFocused.focus?.();
    lastFocused = null;
  }

  function normText(v) {
    return String(v || '').toLowerCase();
  }

  /** Label or group, literally or through synonyms (German and English). */
  function matchesCommand(item, query) {
    return matchesQuery(`${item.label} ${item.group}`, query);
  }

  $: recentItems = [...($appState.notes || [])]
    // Frequently opened notes float up; edits still matter.
    .sort((a, b) => (usageCounts[`note-${b.id}`] * 1e12 + (b.updatedAt || 0)) - (usageCounts[`note-${a.id}`] * 1e12 + (a.updatedAt || 0)))
    .slice(0, 7)
    .map((n) => ({
      id: `note-${n.id}`,
      label: n.title || 'Ohne Titel',
      group: usageCounts[`note-${n.id}`] ? 'Oft geöffnet' : 'Zuletzt',
      icon: 'notes',
      href: `#${notePath(n.id)}`,
    }));

  /** Personalised suggestions from the command memory. */
  $: suggestedItems = usageCounts
    ? [...navigationItems, ...creates, ...actions]
        .filter((item) => usageCounts[item.id] > 0)
        .sort((a, b) => usageCounts[b.id] - usageCounts[a.id])
        .slice(0, 4)
        .map((item) => ({ ...item, group: 'Für dich' }))
    : [];

  $: q = normText(query);
  $: navigationItems = $aiReady ? [...navigation, assistantNav] : navigation;
  $: commandItems = notesOnly
    ? []
    : [...hereItems, ...timerItems, ...navigationItems, ...creates, ...actions]
        .filter((item) => !q || matchesCommand(item, q))
        .sort((a, b) => (usageCounts[b.id] || 0) - (usageCounts[a.id] || 0));
  $: results = q ? searchAll($appState, query, notesOnly ? 8 : 5) : { notes: [], homework: [], modules: [], exams: [], links: [] };
  $: settingItems = notesOnly || !q
    ? []
    : searchSettings(query, 4)
        .map((s) => ({ id: `setting-${s.id}`, label: s.label, group: 'Einstellungen', icon: 'settings', href: s.href }))
        .filter((s) => !commandItems.some((c) => c.href === s.href));
  $: resultItems = notesOnly
    ? results.notes.map((n) => ({ id: `note-${n.id}`, label: n.title || 'Ohne Titel', group: 'Notizen', icon: 'notes', href: `#${notePath(n.id)}` }))
    : [
        ...results.notes.map((n) => ({ id: `note-${n.id}`, label: n.title || 'Ohne Titel', group: 'Notizen', icon: 'notes', href: `#${notePath(n.id)}` })),
        ...results.homework.map((h) => ({ id: `hw-${h.id}`, label: h.title, group: 'Hausaufgaben', icon: 'homework', href: `#/homework?id=${h.id}` })),
        ...results.modules.map((m) => ({ id: `mod-${m.id}`, label: `${m.code ? m.code + ' · ' : ''}${m.title}`, group: 'Module', icon: 'modules', href: `#${modulePath(m.id)}` })),
        ...results.exams.map((e) => ({ id: `exam-${e.id}`, label: e.title, group: 'Prüfungen', icon: 'exams', href: `#/exams?id=${e.id}` })),
        ...results.links.map((l) => ({ id: `link-${l.id}`, label: l.label, group: 'Links', icon: 'links', href: '#/links' })),
      ];

  $: trimmedQuery = query.trim();
  $: exactNote = results.notes.some((n) => norm(n.title) === norm(trimmedQuery));
  $: createItem =
    notesOnly && trimmedQuery && !exactNote
      ? { id: 'create-note', label: `Notiz «${trimmedQuery}» erstellen`, group: 'Erstellen', icon: 'plus', createNote: trimmedQuery }
      : null;

  $: items = notesOnly
    ? q
      ? [...resultItems, ...(createItem ? [createItem] : [])]
      : recentItems
    : q
      ? [...commandItems, ...settingItems, ...resultItems]
      : [
          ...hereItems,
          ...suggestedItems,
          ...editedItems,
          ...timerItems,
          ...creates.filter((i) => !suggestedItems.some((s) => s.id === i.id)),
          ...navigationItems.filter((i) => !suggestedItems.some((s) => s.id === i.id)),
          ...actions.filter((i) => !suggestedItems.some((s) => s.id === i.id)),
        ];

  $: if (activeIndex >= items.length) activeIndex = Math.max(0, items.length - 1);

  function close() {
    dispatch('close');
  }

  function remember(item) {
    if (!item?.id) return;
    const counts = { ...($usage.counts || {}) };
    counts[item.id] = (counts[item.id] || 0) + 1;
    usage.set({
      counts,
      recent: [item.id, ...($usage.recent || []).filter((id) => id !== item.id)].slice(0, 30),
    });
  }

  function run(item) {
    if (!item) return;
    remember(item);
    close();
    if (item.createNote) {
      const created = createNote({ title: item.createNote });
      navigate(notePath(created.id));
    } else if (item.fn) item.fn();
    else if (item.href) navigate(item.href.replace(/^#/, ''));
    else if (item.create) dispatch('create', item.create);
    else if (item.action) dispatch('action', item.action);
  }

  function onKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIndex = items.length ? (activeIndex + 1) % items.length : 0;
      scrollActive();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIndex = items.length ? (activeIndex - 1 + items.length) % items.length : 0;
      scrollActive();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(items[activeIndex]);
    } else if ((event.metaKey || event.ctrlKey) && /^[1-9]$/.test(event.key)) {
      event.preventDefault();
      const target = Number(event.key) - 1;
      if (items[target]) run(items[target]);
    } else if (event.key === 'Tab' && paletteEl) {
      const focusables = [...paletteEl.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href]')].filter(
        (el) => el.getClientRects().length > 0,
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === inputEl)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  function scrollActive() {
    queueMicrotask(() => {
      document.getElementById(`palette-item-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
    });
  }
</script>

{#if open}
  <div class="overlay" class:phone={$mobileMode} role="presentation" on:click|self={close} style:--vvh={viewportHeight ? `${viewportHeight}px` : null}>
    <div class="palette" bind:this={paletteEl} role="dialog" aria-modal="true" aria-label={notesOnly ? 'Notiz öffnen' : 'Befehlspalette'} tabindex="-1" on:keydown={onKeydown}>
      <div class="search-row">
        <span class="search-icon" aria-hidden="true">
          <Icon name={notesOnly ? 'notes' : 'search'} size={17} />
        </span>
        <input
          bind:this={inputEl}
          bind:value={query}
          class="search-input"
          type="text"
          placeholder={notesOnly ? 'Notiz öffnen…' : 'Suchen oder Befehl…'}
          aria-label={notesOnly ? 'Notiz öffnen' : 'Suchen oder Befehl'}
          aria-controls="palette-list"
          aria-activedescendant={items[activeIndex] ? `palette-item-${activeIndex}` : undefined}
          autocomplete="off"
        />
        {#if query}
          <button class="clear" type="button" aria-label="Suche löschen" on:click={() => { query = ''; activeIndex = 0; inputEl?.focus(); }}>
            <Icon name="x" size={14} />
          </button>
        {:else if !$mobileMode}
          <kbd>Esc</kbd>
        {/if}
      </div>
      {#if $mobileMode}
        <button class="cancel" type="button" on:click={close}>Abbrechen</button>
      {/if}

      <div class="results" id="palette-list" role="listbox" aria-label="Ergebnisse">
        {#if items.length === 0}
          <p class="none">{notesOnly ? 'Noch keine Notizen.' : 'Nichts gefunden.'}</p>
        {:else}
          {#each items as item, i (item.id)}
            {#if i === 0 || items[i - 1].group !== item.group}
              <p class="group" role="group">{item.group}</p>
            {/if}
            <button
              id={`palette-item-${i}`}
              class="item"
              class:active={i === activeIndex}
              type="button"
              role="option"
              aria-selected={i === activeIndex}
              on:mouseenter={() => (activeIndex = i)}
              on:click={() => run(item)}
            >
              <Icon name={item.icon} size={16} />
              <span>{item.label}</span>
              {#if item.keys}<kbd>{item.keys}</kbd>{/if}
            </button>
          {/each}
        {/if}
      </div>

      <footer class="palette-foot" hidden={$mobileMode}>
        <span><kbd>↑</kbd><kbd>↓</kbd> wählen</span>
        <span><kbd>↵</kbd> öffnen</span>
        <span><kbd>Ctrl/⌘</kbd><kbd>1–9</kbd> direkt</span>
        <span><kbd>Esc</kbd> schliessen</span>
        <span class="muted count">{q ? `${notesOnly ? results.notes.length : totalResults(results) + settingItems.length} Treffer` : notesOnly ? 'Zuletzt bearbeitet' : 'Für dich'}</span>
      </footer>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 130;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: var(--space-4);
    background: var(--overlay);
    overscroll-behavior: contain;
  }
  @media (min-width: 640px) {
    .overlay {
      align-items: flex-start;
      padding-top: min(14vh, 120px);
    }
  }
  /* Phones: the search sits at the top, out of the keyboard's way, and the
     results end where the keyboard begins. */
  .overlay.phone {
    height: var(--vvh, 100dvh);
    padding: calc(10px + env(safe-area-inset-top, 0px)) 10px 10px;
  }
  .overlay.phone .palette {
    position: relative;
    max-height: 100%;
    border-radius: 18px;
  }
  .overlay.phone .search-row {
    margin-right: 96px;
  }
  .cancel {
    position: absolute;
    top: var(--space-2);
    right: var(--space-2);
    height: 42px;
    padding: 0 12px;
    border: 0;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .palette-foot[hidden] {
    display: none;
  }
  .palette {
    width: min(620px, 100%);
    max-height: 70vh;
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border: 1px solid var(--rule);
    border-radius: var(--radius-3);
    box-shadow: var(--shadow-3);
    overflow: hidden;
  }
  .search-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin: var(--space-2) var(--space-2) 0;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--rule);
    border-radius: var(--radius-soft);
    background: var(--surface-soft);
    color: var(--ink-3);
    transition: border-color var(--motion), box-shadow var(--motion), background var(--motion);
  }
  .search-row:focus-within {
    border-color: var(--accent);
    background: var(--surface);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .search-icon {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    flex: none;
    border-radius: var(--radius-2);
    background: var(--surface);
    color: var(--accent-strong);
  }
  .search-input {
    flex: 1;
    min-width: 0;
    min-height: 36px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-size: var(--text-base);
    outline: none;
  }
  .search-input::placeholder {
    color: var(--ink-3);
  }
  .clear {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--ink-2);
    cursor: pointer;
  }
  .clear:hover {
    background: var(--surface-tint);
    color: var(--ink);
  }
  .results {
    padding: var(--space-2);
    padding-top: var(--space-3);
    overflow: auto;
  }
  .group {
    padding: var(--space-2) var(--space-3) var(--space-1);
    font-size: 0.8125rem;
    font-weight: 650;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .item {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 42px;
    padding: var(--space-2) var(--space-3);
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-sm);
    text-align: left;
    transition: background var(--motion), color var(--motion);
  }
  .item :global(svg) {
    color: var(--ink-3);
  }
  .item span {
    flex: 1;
  }
  .item:hover,
  .item.active {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .item:hover :global(svg),
  .item.active :global(svg) {
    color: var(--accent-strong);
  }
  kbd {
    padding: 1px 5px;
    border: 1px solid var(--rule-strong);
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--ink-3);
    font-family: var(--font-mono);
    font-size: 10px;
  }
  .none {
    padding: var(--space-5);
    text-align: center;
    color: var(--ink-3);
  }
  .palette-foot {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-4);
    border-top: 1px solid var(--rule);
    background: var(--surface-soft);
    font-size: 0.8125rem;
    color: var(--ink-2);
  }
  .palette-foot > span {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .palette-foot .count {
    margin-left: auto;
    white-space: nowrap;
  }
</style>
