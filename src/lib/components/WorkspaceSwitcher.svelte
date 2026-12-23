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
  <div
    class="ws-dock-switch"
    role="navigation"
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
      <span class="ws-dot study" aria-hidden="true"></span>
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
      <span class="ws-dot cal" aria-hidden="true"></span>
      <span>Kalender</span>
    </a>
  </div>
{/if}

<style>
  .ws-dock-switch {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    flex: 1;
    min-width: 0;
    padding: 3px;
    border-radius: 10px;
    background: var(--chrome-hover);
    box-shadow: inset 0 0 0 1px var(--rule);
  }
  .ws-thumb {
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 3px;
    width: calc(50% - 3px);
    border-radius: 7px;
    background: var(--chrome-raised);
    box-shadow: 0 0 0 1px var(--frame-edge), 0 1px 4px rgb(20 19 17 / 0.09);
    transform: translate3d(calc(var(--ws-idx, 0) * 100%), 0, 0);
    transition: transform 360ms cubic-bezier(0.22, 1.12, 0.36, 1);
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
    border-radius: 7px;
    color: var(--ink-2);
    font-size: 0.78rem;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    transition: color 150ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .ws-opt:hover {
    color: var(--ink);
  }
  .ws-opt:active {
    transform: scale(0.96);
  }
  .ws-opt.active {
    color: var(--ink);
    font-weight: 600;
  }
  .ws-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex: none;
    transition: transform 200ms var(--ease-out), opacity 160ms var(--ease-out);
  }
  .ws-dot.study {
    background: var(--accent);
    opacity: 0.55;
  }
  .ws-dot.cal {
    background: var(--ev-session);
    opacity: 0.55;
  }
  .ws-opt.active .ws-dot {
    opacity: 1;
    transform: scale(1.15);
  }

  .ws-rail-btn {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 9px;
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
    .ws-opt,
    .ws-dot {
      transition: none;
    }
  }
</style>
