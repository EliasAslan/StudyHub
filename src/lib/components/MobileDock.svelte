<script>
  /**
   * Phone mode navigation: four calm destinations around a central quick-capture
   * button. Supports both floating pill and edge-to-edge docked styles via
   * per-device mobilePref, and steps aside while the on-screen keyboard is open.
   */
  import { onMount } from 'svelte';
  import { route } from '../router.js';
  import { mobilePref, normalizeMobilePref } from '../stores/viewPrefs.js';
  import { subscribePomodoro, STATUS } from '../services/pomodoroEngine.js';
  import { hapticTap } from '../services/vfx.js';
  import Icon from './Icon.svelte';

  export let onCommand = () => {};
  export let onMore = () => {};
  export let commandOpen = false;
  export let moreOpen = false;

  let keyboard = false;
  let timerRunning = false;

  const PLACES = [
    { id: 'today', href: '#/', label: 'Heute', icon: 'today', routes: ['today'], slot: 0 },
    { id: 'plan', href: '#/calendar', label: 'Plan', icon: 'calendar', routes: ['calendar'], slot: 1 },
    { id: 'tasks', href: '#/homework', label: 'Aufgaben', icon: 'homework', routes: ['homework', 'exams'], slot: 3 },
  ];

  $: dockStyle = normalizeMobilePref($mobilePref).dock;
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

{#if dockStyle === 'floating'}
  <div class="dock-scrim" class:hidden={keyboard} aria-hidden="true"></div>
{/if}

<nav
  class="dock"
  class:docked={dockStyle === 'docked'}
  class:hidden={keyboard}
  aria-label="Hauptnavigation"
>
  {#each PLACES.slice(0, 2) as place (place.id)}
    <a
      class="place"
      class:active={active === place.id}
      href={place.href}
      aria-current={active === place.id ? 'page' : undefined}
      on:click={() => hapticTap(6)}
    >
      <span class="pill"><Icon name={place.icon} size={20} stroke={active === place.id ? 2 : 1.75} /></span>
      <span class="label">{place.label}</span>
    </a>
  {/each}

  <button
    class="command"
    class:open={commandOpen}
    type="button"
    on:click={() => { hapticTap(10); onCommand(); }}
    aria-label={commandOpen ? 'Schnellaktionen schliessen' : 'Neu erfassen'}
    aria-haspopup="dialog"
    aria-expanded={commandOpen}
  >
    <span class="command-icon"><Icon name="plus" size={21} stroke={2} /></span>
    {#if timerRunning}<span class="live" aria-hidden="true"></span>{/if}
  </button>

  {#each PLACES.slice(2) as place (place.id)}
    <a
      class="place"
      class:active={active === place.id}
      href={place.href}
      aria-current={active === place.id ? 'page' : undefined}
      on:click={() => hapticTap(6)}
    >
      <span class="pill"><Icon name={place.icon} size={20} stroke={active === place.id ? 2 : 1.75} /></span>
      <span class="label">{place.label}</span>
    </a>
  {/each}

  <button
    class="place"
    class:active={active === 'more'}
    type="button"
    on:click={() => { hapticTap(6); onMore(); }}
    aria-haspopup="dialog"
    aria-expanded={moreOpen}
  >
    <span class="pill"><Icon name="more" size={20} stroke={active === 'more' ? 2 : 1.75} /></span>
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
    height: calc(88px + env(safe-area-inset-bottom, 0px));
    background: linear-gradient(
      to top,
      var(--frame) 22%,
      color-mix(in srgb, var(--frame) 68%, transparent) 58%,
      transparent 100%
    );
    pointer-events: none;
    transition: opacity 180ms var(--ease-out);
  }
  .dock-scrim.hidden {
    opacity: 0;
  }

  .dock {
    position: fixed;
    left: 50%;
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    z-index: 60;
    display: grid;
    grid-template-columns: 1fr 1fr 56px 1fr 1fr;
    align-items: center;
    width: min(420px, calc(100vw - 24px));
    height: 60px;
    padding: 0 6px;
    border-radius: 20px;
    background: color-mix(in srgb, var(--surface) 90%, transparent);
    backdrop-filter: blur(16px) saturate(1.5);
    -webkit-backdrop-filter: blur(16px) saturate(1.5);
    box-shadow:
      inset 0 0.5px 0 rgb(255 255 255 / 0.55),
      0 0 0 1px var(--rule),
      0 10px 28px rgb(20 19 17 / 0.08);
    transform: translateX(-50%);
    transition:
      transform 240ms var(--ease-out),
      opacity 180ms var(--ease-out);
  }

  .dock.docked {
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    height: calc(60px + env(safe-area-inset-bottom, 0px));
    padding: 0 8px env(safe-area-inset-bottom, 0px);
    border-radius: 0;
    border-top: 1px solid var(--rule);
    background: color-mix(in srgb, var(--frame) 94%, transparent);
    box-shadow: none;
    transform: none;
  }

  :global([data-theme='dark']) .dock:not(.docked) {
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    box-shadow:
      inset 0 0.5px 0 rgb(255 255 255 / 0.10),
      0 0 0 1px var(--rule-strong),
      0 12px 32px rgb(0 0 0 / 0.45);
  }

  @media (prefers-reduced-transparency: reduce) {
    .dock {
      background: var(--surface);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
    .dock.docked {
      background: var(--frame);
    }
  }

  .dock.hidden {
    opacity: 0;
    pointer-events: none;
    transform: translate(-50%, 140%);
  }
  .dock.docked.hidden {
    transform: translateY(110%);
  }

  .place {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 44px;
    height: 52px;
    padding: 0;
    border: 0;
    border-radius: 14px;
    background: none;
    color: var(--ink-3);
    font: inherit;
    text-decoration: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      color 160ms var(--ease-out),
      transform 120ms var(--ease-out);
  }
  .pill {
    display: grid;
    place-items: center;
    width: 46px;
    height: 28px;
    border-radius: 14px;
    transition:
      background-color 180ms var(--ease-out),
      transform 180ms var(--ease-out);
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
  .place.active .label {
    font-weight: 600;
  }
  .place.active .pill {
    background: var(--accent-soft);
  }
  .place:active {
    transform: scale(0.95);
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
    width: 46px;
    height: 46px;
    padding: 0;
    border: 0;
    border-radius: 14px;
    background: var(--accent);
    color: var(--accent-ink);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.16),
      0 2px 8px rgb(20 19 17 / 0.14);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      transform 140ms var(--ease-out),
      background-color 160ms var(--ease-out),
      color 160ms var(--ease-out);
  }
  .command:active {
    transform: scale(0.95);
  }
  .command.open {
    background: var(--surface-2);
    color: var(--ink);
    box-shadow: 0 0 0 1px var(--rule-strong);
  }
  .command-icon {
    display: grid;
    place-items: center;
    transition: transform 200ms var(--ease-out);
  }
  .command.open .command-icon {
    transform: rotate(45deg);
  }

  .live {
    position: absolute;
    top: 5px;
    right: 5px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ok);
    box-shadow: 0 0 0 2px var(--accent);
  }
  .command.open .live {
    box-shadow: 0 0 0 2px var(--surface-2);
  }

  @media (prefers-reduced-motion: reduce) {
    .dock,
    .dock-scrim,
    .place,
    .pill,
    .command,
    .command-icon {
      transition: opacity 160ms ease-out;
    }
  }
</style>
