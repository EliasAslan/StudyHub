<script>
  /**
   * Phone mode navigation: Apple translucent glass sliding segmented dock
   * paired with a low-profile tactile "+" quick-capture squircle in effortless
   * bottom-right thumb reach.
   */
  import { onDestroy, onMount } from 'svelte';
  import { route } from '../router.js';
  import { mobilePref, normalizeMobilePref } from '../stores/viewPrefs.js';
  import { subscribePomodoro, STATUS } from '../services/pomodoroEngine.js';
  import { hapticTap } from '../services/vfx.js';
  import { stampPop } from '../services/motion.js';
  import Icon from './Icon.svelte';

  export let onMore = () => {};
  export let moreOpen = false;
  export let onCapture = () => {};
  export let captureOpen = false;

  let keyboard = false;
  let timerRunning = false;
  let captureEl = null;
  let stopPop = null;

  const PLACES = [
    { id: 'today', href: '#/', label: 'Heute', icon: 'today', routes: ['today'] },
    { id: 'plan', href: '#/calendar', label: 'Plan', icon: 'calendar', routes: ['calendar'] },
    { id: 'tasks', href: '#/homework', label: 'Aufgaben', icon: 'homework', routes: ['homework', 'exams'] },
  ];

  const ORDER = ['today', 'plan', 'tasks', 'more'];

  $: dockStyle = normalizeMobilePref($mobilePref).dock;
  $: active = moreOpen ? 'more' : PLACES.find((p) => p.routes.includes($route.name))?.id || 'more';
  $: activeIndex = Math.max(0, ORDER.indexOf(active));

  function handleCapture() {
    hapticTap(8);
    stopPop?.();
    stopPop = stampPop(captureEl, { from: 0.92, peak: 1.05 });
    onCapture();
  }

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

  onDestroy(() => {
    stopPop?.();
  });
</script>

{#if dockStyle === 'floating'}
  <div class="dock-scrim" class:hidden={keyboard} aria-hidden="true"></div>
{/if}

<div
  class="dock-wrap"
  class:docked={dockStyle === 'docked'}
  class:hidden={keyboard}
>
  <nav class="dock" class:docked={dockStyle === 'docked'} aria-label="Hauptnavigation">
    <div class="track" style:--active-index={activeIndex}>
      <span class="thumb" aria-hidden="true"></span>

      {#each PLACES as place (place.id)}
        <a
          class="place"
          class:active={active === place.id}
          href={place.href}
          aria-current={active === place.id ? 'page' : undefined}
          on:click={() => hapticTap(6)}
        >
          <span class="place-icon"><Icon name={place.icon} size={18} stroke={active === place.id ? 2 : 1.7} /></span>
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
        <span class="place-icon">
          <Icon name="more" size={18} stroke={active === 'more' ? 2 : 1.7} />
          {#if timerRunning}<span class="live" aria-hidden="true"></span>{/if}
        </span>
        <span class="label">Mehr</span>
      </button>
    </div>
  </nav>

  <button
    class="capture-btn"
    class:docked={dockStyle === 'docked'}
    class:open={captureOpen}
    type="button"
    bind:this={captureEl}
    on:click={handleCapture}
    aria-label={captureOpen ? 'Schnellaktionen schliessen' : 'Neu erfassen'}
    aria-haspopup="dialog"
    aria-expanded={captureOpen}
  >
    <span class="capture-icon" aria-hidden="true">
      <Icon name="plus" size={20} stroke={2.2} />
    </span>
  </button>
</div>

<style>
  .dock-scrim {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 55;
    height: calc(84px + env(safe-area-inset-bottom, 0px));
    background: linear-gradient(
      to top,
      var(--frame) 24%,
      color-mix(in srgb, var(--frame) 68%, transparent) 60%,
      transparent 100%
    );
    pointer-events: none;
    transition: opacity 180ms var(--ease-out);
  }
  .dock-scrim.hidden {
    opacity: 0;
  }

  .dock-wrap {
    position: fixed;
    left: 50%;
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    z-index: 60;
    display: flex;
    align-items: center;
    gap: 8px;
    width: min(404px, calc(100vw - 24px));
    transform: translateX(-50%);
    transition:
      transform 240ms var(--ease-out),
      opacity 180ms var(--ease-out);
  }
  .dock-wrap.docked {
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    gap: 8px;
    padding: 5px 10px calc(5px + env(safe-area-inset-bottom, 0px));
    border-top: 1px solid var(--glass-border);
    background: var(--glass-bg);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight);
    transform: none;
  }
  .dock-wrap.hidden {
    opacity: 0;
    pointer-events: none;
    transform: translate(-50%, 140%);
  }
  .dock-wrap.docked.hidden {
    transform: translateY(110%);
  }

  .dock {
    flex: 1;
    min-width: 0;
    height: 54px;
    padding: 4px;
    border-radius: var(--radius-outer);
    background: var(--glass-bg);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow:
      var(--glass-highlight),
      0 0 0 1px var(--glass-border),
      var(--glass-shadow);
  }

  .dock.docked {
    height: 48px;
    padding: 0;
    border-radius: 0;
    background: transparent;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    box-shadow: none;
  }

  @media (prefers-reduced-transparency: reduce) {
    .dock,
    .dock-wrap.docked,
    .capture-btn.open {
      background: var(--surface);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  }

  .track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    width: 100%;
    height: 100%;
  }

  .thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 25%;
    border-radius: var(--radius-card);
    background: var(--surface);
    box-shadow:
      var(--glass-highlight),
      0 1px 3px rgb(20 19 17 / 0.08),
      0 0 0 0.5px var(--glass-border);
    transform: translate3d(calc(var(--active-index, 0) * 100%), 0, 0);
    transition: transform 240ms var(--ease-out);
    pointer-events: none;
  }

  .dock.docked .thumb {
    border-radius: var(--radius-control);
  }

  :global([data-theme='dark']) .thumb {
    background: var(--seg-thumb);
    box-shadow:
      inset 0 0.5px 0 rgb(255 255 255 / 0.12),
      0 1px 4px rgb(0 0 0 / 0.35);
  }

  .place {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 44px;
    height: 100%;
    padding: 0 2px;
    border: 0;
    border-radius: var(--radius-card);
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    text-decoration: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      color 160ms var(--ease-out),
      transform 100ms var(--ease-out);
  }

  .dock.docked .place {
    border-radius: var(--radius-control);
  }

  .place-icon {
    position: relative;
    display: grid;
    place-items: center;
    line-height: 1;
    transition: color 160ms var(--ease-out);
  }

  .label {
    max-width: 100%;
    overflow: hidden;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.01em;
    line-height: 1.15;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .place.active {
    color: var(--ink);
  }
  .place.active .place-icon {
    color: var(--accent-strong);
  }
  .place.active .label {
    font-weight: 600;
  }
  .place:active {
    transform: scale(0.96);
  }
  .place:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--accent) 65%, transparent);
    outline-offset: -2px;
  }

  /* Tactile thumb-reach "+" squircle beside the glass segmented dock */
  .capture-btn {
    flex: none;
    display: grid;
    place-items: center;
    width: 54px;
    height: 54px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-outer);
    background: var(--ink);
    color: var(--surface);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.18),
      var(--glass-shadow);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      transform 100ms var(--ease-out),
      background-color 160ms var(--ease-out),
      color 160ms var(--ease-out);
  }
  .capture-btn.docked {
    width: 46px;
    height: 46px;
    border-radius: var(--radius-control);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.16);
  }
  .capture-btn.open {
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    color: var(--ink);
    box-shadow:
      var(--glass-highlight),
      0 0 0 1px var(--glass-border),
      var(--glass-shadow);
  }
  .capture-icon {
    display: grid;
    place-items: center;
    transition: transform 200ms var(--ease-out);
  }
  .capture-btn.open .capture-icon {
    transform: rotate(45deg);
  }
  .capture-btn:active {
    transform: scale(0.93);
  }
  .capture-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    .place:not(.active):hover {
      color: var(--ink-2);
    }
    .capture-btn:not(.open):hover {
      background: var(--accent-strong);
      color: var(--accent-ink);
    }
  }

  .live {
    position: absolute;
    top: -2px;
    right: -5px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ok);
  }

  @media (prefers-reduced-motion: reduce) {
    .dock-wrap,
    .dock-scrim,
    .thumb,
    .place,
    .capture-btn,
    .capture-icon {
      transition: opacity 160ms ease-out;
    }
  }
</style>
