<script>
  /**
   * Bottom-dock Workspace Switcher (Study | Kalender), styled in Study Hub's
   * native Zen dock spaces language so it sits in the exact same position in
   * both workspaces with a spring-gliding active pill and tactile press feedback.
   */
  import Icon from './Icon.svelte';
  import { activeWorkspace, lastStudyPath, switchWorkspace } from '../stores/workspace.js';
  import { hint } from '../actions/hint.js';

  export let compact = false;

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
  const studyHint = isMac ? '⌥1' : 'Alt 1';
  const calHint = isMac ? '⌥2' : 'Alt 2';

  $: isCalendar = $activeWorkspace === 'calendar';
  $: studyHref = `#${$lastStudyPath && $lastStudyPath !== '/calendar' ? $lastStudyPath : '/'}`;

  function onStudyClick(event) {
    event.preventDefault();
    switchWorkspace('study');
  }

  function onCalendarClick(event) {
    event.preventDefault();
    switchWorkspace('calendar');
  }
</script>

{#if compact}
  <button
    class="ws-rail-btn"
    type="button"
    on:click={() => switchWorkspace(isCalendar ? 'study' : 'calendar')}
    aria-label={isCalendar ? 'Zu Study wechseln' : 'Zu Kalender wechseln'}
    use:hint={{ text: isCalendar ? 'Zu Study wechseln' : 'Zu Kalender wechseln', shortcut: isCalendar ? studyHint : calHint }}
  >
    <Icon name={isCalendar ? 'calendar' : 'today'} size={16} />
  </button>
{:else}
  <nav
    class="ws-dock-switch"
    aria-label="Workspace wechseln"
    style:--ws-idx={isCalendar ? 1 : 0}
  >
    <span class="ws-thumb" aria-hidden="true"></span>
    <a
      class="ws-opt"
      class:active={!isCalendar}
      href={studyHref}
      aria-current={!isCalendar ? 'true' : undefined}
      use:hint={{ text: 'Study-Workspace', shortcut: studyHint }}
      on:click={onStudyClick}
    >
      <Icon name="today" size={14} />
      <span>Study</span>
    </a>
    <a
      class="ws-opt"
      class:active={isCalendar}
      href="#/calendar"
      aria-current={isCalendar ? 'true' : undefined}
      use:hint={{ text: 'Kalender-Workspace', shortcut: calHint }}
      on:click={onCalendarClick}
    >
      <Icon name="calendar" size={14} />
      <span>Kalender</span>
    </a>
  </nav>
{/if}

<style>
  .ws-dock-switch {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    flex: 1;
    min-width: 0;
    padding: 2px;
    border-radius: 10px;
    background: var(--chrome-hover);
    box-shadow: inset 0 0 0 1px var(--rule);
  }
  .ws-thumb {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 2px;
    width: calc(50% - 2px);
    border-radius: 8px;
    background: var(--chrome-raised);
    box-shadow: 0 0 0 1px var(--frame-edge), 0 1px 3px rgb(20 19 17 / 0.08);
    transform: translate3d(calc(var(--ws-idx, 0) * 100%), 0, 0);
    transition: transform 240ms var(--ease-out);
    pointer-events: none;
  }
  .ws-opt {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 28px;
    padding: 0 8px;
    border-radius: 8px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    transition: color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .ws-opt:hover {
    color: var(--ink);
  }
  .ws-opt:active {
    transform: scale(0.97);
  }
  .ws-opt.active {
    color: var(--ink);
    font-weight: 600;
  }

  .ws-rail-btn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: var(--chrome-raised);
    box-shadow: 0 0 0 1px var(--frame-edge);
    color: var(--ink);
    cursor: pointer;
    transition: transform 100ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .ws-rail-btn:hover {
    background: var(--surface-2);
  }
  .ws-rail-btn:active {
    transform: scale(0.94);
  }

  .ws-opt:focus-visible,
  .ws-rail-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  @media (prefers-reduced-motion: reduce) {
    .ws-thumb,
    .ws-opt {
      transition: none;
    }
  }
</style>
