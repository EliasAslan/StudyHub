<script>
  import { route } from '../router.js';
  import Icon from './Icon.svelte';

  export let onMore;
  export let expanded = false;

  const MAIN = ['today', 'calendar', 'homework', 'exams', 'focus'];

  $: isMore =
    expanded ||
    ['links', 'settings', 'widget', 'desktop', 'modules', 'module', 'tokens', 'assistant', 'notes', 'note'].includes($route.name);
  $: index = !expanded && MAIN.includes($route.name) ? MAIN.indexOf($route.name) : MAIN.length;
</script>

<nav class="tabbar" aria-label="Mobile Navigation" style:--tab-index={index}>
  <span class="thumb" aria-hidden="true"></span>
  <a class="tab" class:active={!expanded && $route.name === 'today'} href="#/" aria-current={$route.name === 'today' ? 'page' : undefined}>
    <Icon name="today" size={20} />
    <span>Heute</span>
  </a>
  <a class="tab" class:active={!expanded && $route.name === 'calendar'} href="#/calendar" aria-current={$route.name === 'calendar' ? 'page' : undefined}>
    <Icon name="calendar" size={20} />
    <span>Kalender</span>
  </a>
  <a class="tab" class:active={!expanded && $route.name === 'homework'} href="#/homework" aria-current={$route.name === 'homework' ? 'page' : undefined}>
    <Icon name="homework" size={20} />
    <span>Hausaufgaben</span>
  </a>
  <a class="tab" class:active={!expanded && $route.name === 'exams'} href="#/exams" aria-current={$route.name === 'exams' ? 'page' : undefined}>
    <Icon name="exams" size={20} />
    <span>Prüfungen</span>
  </a>
  <a class="tab" class:active={!expanded && $route.name === 'focus'} href="#/focus" aria-current={$route.name === 'focus' ? 'page' : undefined} title="Pomodoro-Timer">
    <Icon name="focus" size={20} />
    <span>Fokus</span>
  </a>
  <button
    class="tab"
    class:active={isMore}
    type="button"
    on:click={onMore}
    aria-expanded={expanded}
    aria-controls="app-sidebar"
  >
    <Icon name="more" size={20} />
    <span>Mehr</span>
  </button>
</nav>

<style>
  /* Docked to the bottom edge; a soft capsule moves to the active tab. */
  .tabbar {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 50;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    height: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px));
    padding: 5px 5px calc(5px + env(safe-area-inset-bottom, 0px));
    border-top: 1px solid var(--rule);
    background: var(--surface);
  }
  .thumb {
    position: absolute;
    top: 5px;
    bottom: calc(5px + env(safe-area-inset-bottom, 0px));
    left: 5px;
    width: calc((100% - 10px) / 6);
    border-radius: 12px;
    background: var(--accent-soft);
    transform: translateX(calc(var(--tab-index, 0) * 100%));
    transition: transform 220ms var(--ease-out);
    pointer-events: none;
  }
  .tab {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 0;
    border: 0;
    border-radius: 12px;
    background: transparent;
    color: var(--ink-2);
    font-size: 10.5px;
    font-weight: 600;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: color var(--motion-quick);
  }
  .tab span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tab.active {
    color: var(--accent-strong);
  }
  .tab:hover {
    color: var(--ink);
  }
  .tab.active:hover {
    color: var(--accent-strong);
  }

  @media (min-width: 900px) {
    .tabbar {
      display: none;
    }
  }
</style>
