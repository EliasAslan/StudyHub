<script>
  /**
   * Phone mode navigation: a floating dock with four places and, in the
   * middle, the command button that opens the quick-action centre.
   * It steps aside while the on-screen keyboard is open.
   */
  import { onMount } from 'svelte';
  import { route } from '../router.js';
  import { subscribePomodoro, STATUS } from '../services/pomodoroEngine.js';
  import Icon from './Icon.svelte';

  export let onCommand = () => {};
  export let onMore = () => {};
  export let commandOpen = false;
  export let moreOpen = false;

  let keyboard = false;
  let timerRunning = false;

  const PLACES = [
    { id: 'today', href: '#/', label: 'Heute', icon: 'today', routes: ['today'] },
    { id: 'plan', href: '#/calendar', label: 'Plan', icon: 'calendar', routes: ['calendar'] },
    { id: 'tasks', href: '#/homework', label: 'Aufgaben', icon: 'homework', routes: ['homework', 'exams'] },
  ];

  $: active = moreOpen ? 'more' : PLACES.find((p) => p.routes.includes($route.name))?.id || 'more';

  /** Text fields bring up the on-screen keyboard; checkboxes and buttons do not. */
  function isTyping(el) {
    if (!(el instanceof HTMLElement)) return false;
    if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(el.type);
  }

  onMount(() => {
    const vv = window.visualViewport;
    let typing = false;
    let squeezed = false;
    const update = () => (keyboard = typing || squeezed);
    // iOS shrinks only the visual viewport; Android shrinks the window too,
    // so a focused text field is the reliable sign on both.
    const check = () => {
      squeezed = !!vv && window.innerHeight - vv.height > 150;
      update();
    };
    const onFocus = (event) => {
      typing = isTyping(event.target);
      update();
    };
    const onBlur = () => {
      typing = false;
      setTimeout(() => {
        typing = isTyping(document.activeElement);
        update();
      }, 0);
    };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    vv?.addEventListener('resize', check);
    const stop = subscribePomodoro(({ state }) => {
      timerRunning = !!state && state.status === STATUS.running;
    });
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      vv?.removeEventListener('resize', check);
      stop();
    };
  });
</script>

<nav class="dock" class:hidden={keyboard} aria-label="Hauptnavigation">
  {#each PLACES.slice(0, 2) as place (place.id)}
    <a class="place" class:active={active === place.id} href={place.href} aria-current={active === place.id ? 'page' : undefined}>
      <span class="pill"><Icon name={place.icon} size={21} /></span>
      <span class="label">{place.label}</span>
    </a>
  {/each}
  <button
    class="command"
    class:open={commandOpen}
    type="button"
    on:click={onCommand}
    aria-label="Schnellaktionen"
    aria-haspopup="dialog"
    aria-expanded={commandOpen}
  >
    <Icon name="plus" size={24} stroke={2.2} />
    {#if timerRunning}<span class="live" aria-hidden="true"></span>{/if}
  </button>
  {#each PLACES.slice(2) as place (place.id)}
    <a class="place" class:active={active === place.id} href={place.href} aria-current={active === place.id ? 'page' : undefined}>
      <span class="pill"><Icon name={place.icon} size={21} /></span>
      <span class="label">{place.label}</span>
    </a>
  {/each}
  <button class="place" class:active={active === 'more'} type="button" on:click={onMore} aria-haspopup="dialog" aria-expanded={moreOpen}>
    <span class="pill"><Icon name="more" size={21} /></span>
    <span class="label">Mehr</span>
  </button>
</nav>

<style>
  .dock {
    position: fixed;
    left: 50%;
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    z-index: 60;
    display: grid;
    grid-template-columns: 1fr 1fr 64px 1fr 1fr;
    align-items: center;
    width: min(440px, calc(100vw - 20px));
    height: 64px;
    padding: 0 6px;
    border-radius: 22px;
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(20px) saturate(1.45);
    -webkit-backdrop-filter: blur(20px) saturate(1.45);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--rule-strong) 75%, transparent),
      0 10px 28px rgb(0 0 0 / 0.14);
    transform: translateX(-50%);
    transition:
      transform 240ms var(--ease-out),
      opacity 160ms ease;
  }
  .dock.hidden {
    opacity: 0;
    pointer-events: none;
    transform: translate(-50%, 140%);
  }
  .place {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 0;
    height: 56px;
    padding: 0;
    border: 0;
    border-radius: 14px;
    background: none;
    color: var(--ink-2);
    font: inherit;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }
  .pill {
    display: grid;
    place-items: center;
    width: 50px;
    height: 29px;
    border-radius: 14px;
    transition: background var(--motion-quick), transform 120ms var(--ease-out);
  }
  .label {
    max-width: 100%;
    overflow: hidden;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.01em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .place.active {
    color: var(--accent-strong);
  }
  .place.active .pill {
    background: var(--accent-soft);
  }
  .place:active .pill {
    transform: scale(0.92);
  }
  .place:focus-visible,
  .command:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .command {
    position: relative;
    display: grid;
    place-items: center;
    justify-self: center;
    width: 50px;
    height: 50px;
    padding: 0;
    border: 0;
    border-radius: 17px;
    background: var(--accent);
    color: var(--accent-ink);
    box-shadow: 0 4px 12px color-mix(in srgb, var(--accent) 32%, transparent);
    -webkit-tap-highlight-color: transparent;
    transition:
      transform 160ms var(--ease-out),
      background var(--motion-quick);
  }
  .command:active {
    transform: scale(0.93);
  }
  .command.open :global(svg) {
    transform: rotate(45deg);
  }
  .command :global(svg) {
    transition: transform 200ms var(--ease-out);
  }
  .live {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent-ink);
    box-shadow: 0 0 0 2px var(--accent);
  }
  @media (prefers-reduced-motion: reduce) {
    .dock,
    .command :global(svg) {
      transition: none;
    }
  }
</style>
