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

<div class="dock-scrim" class:hidden={keyboard} aria-hidden="true"></div>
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
    <Icon name="plus" size={22} stroke={1.75} />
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
  .dock-scrim {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 55;
    height: calc(92px + env(safe-area-inset-bottom, 0px));
    background: linear-gradient(
      to top,
      var(--frame) 24%,
      color-mix(in srgb, var(--frame) 72%, transparent) 58%,
      transparent 100%
    );
    pointer-events: none;
    transition: opacity 160ms var(--ease-out);
  }
  .dock-scrim.hidden {
    opacity: 0;
  }
  .dock {
    position: fixed;
    left: 50%;
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    z-index: 60;
    display: grid;
    grid-template-columns: 1fr 1fr 60px 1fr 1fr;
    align-items: center;
    width: min(440px, calc(100vw - 24px));
    height: 60px;
    padding: 0 6px;
    border-radius: 18px;
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(20px) saturate(1.6);
    -webkit-backdrop-filter: blur(20px) saturate(1.6);
    box-shadow:
      inset 0 0.5px 0 rgb(255 255 255 / 0.5),
      0 0 0 1px var(--rule),
      0 8px 24px rgb(20 19 17 / 0.09);
    transform: translateX(-50%);
    transition:
      transform 220ms var(--ease-out),
      opacity 160ms var(--ease-out);
  }
  :global([data-theme='dark']) .dock {
    box-shadow:
      inset 0 0.5px 0 rgb(255 255 255 / 0.12),
      0 0 0 1px var(--rule-strong),
      0 10px 28px rgb(0 0 0 / 0.42);
  }
  @media (prefers-reduced-transparency: reduce) {
    .dock {
      background: var(--surface);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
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
    transition: color var(--motion-quick), transform 100ms var(--ease-out);
  }
  .pill {
    display: grid;
    place-items: center;
    width: 50px;
    height: 29px;
    border-radius: 14px;
    transition: background-color var(--motion-quick);
  }
  .label {
    max-width: 100%;
    overflow: hidden;
    font-size: 11px;
    font-weight: 500;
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
  .place:active {
    transform: scale(0.96);
  }
  .place:focus-visible,
  .command:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--accent) 65%, transparent);
    outline-offset: -2px;
  }
  .command {
    position: relative;
    display: grid;
    place-items: center;
    justify-self: center;
    width: 48px;
    height: 48px;
    padding: 0;
    border: 0;
    border-radius: 13px;
    background: var(--accent);
    color: var(--accent-ink);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.16), var(--shadow-1);
    -webkit-tap-highlight-color: transparent;
    transition:
      transform 140ms var(--ease-out),
      background-color var(--motion-quick);
  }
  .command:active {
    transform: scale(0.96);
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
    .dock-scrim,
    .place,
    .command :global(svg) {
      transition: none;
    }
  }
</style>
