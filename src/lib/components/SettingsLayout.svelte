<script>
  /**
   * Shared frame of every settings page: a compact category list on the
   * left (a scrolling row on small screens) and the page on the right.
   * `status` maps a category id to a tone ("ok", "warn", "error") for a dot.
   */
  import { onDestroy } from 'svelte';
  import Icon from './Icon.svelte';
  import { SETTINGS_CATEGORIES, categoryHref } from '../data/settingsNav.js';
  import { mobileMode } from '../stores/mobile.js';
  import { settingsReturn, calendarPlace } from '../stores/ui.js';
  import { morphSwap } from '../services/motion.js';

  export let active = 'overview';
  export let status = {};
  export let heading = true;
  export let wide = false;

  let mainEl = null;
  let lastActive = active;
  let cleanupMorph = () => {};

  function syncActive(next) {
    if (next === lastActive) return;
    lastActive = next;
    if (mainEl) {
      cleanupMorph();
      cleanupMorph = morphSwap(mainEl, 0, { blur: 2, duration: 0.2 });
    }
  }

  $: syncActive(active);

  onDestroy(() => cleanupMorph());

  $: current = SETTINGS_CATEGORIES.find((c) => c.id === active) || SETTINGS_CATEGORIES[0];

  const GROUPS = [];
  for (const cat of SETTINGS_CATEGORIES) {
    const label = cat.group || 'Allgemein';
    let g = GROUPS.find((x) => x.label === label);
    if (!g) {
      g = { label, items: [] };
      GROUPS.push(g);
    }
    g.items.push(cat);
  }


  // Back to the page (and the calendar week) the settings were opened from.
  $: back = $settingsReturn && {
    label: $settingsReturn.label,
    href: `#${$settingsReturn.path}${$settingsReturn.calendar && calendarPlace.date ? `?date=${calendarPlace.date}` : ''}`,
  };

  function openShortcuts() {
    window.dispatchEvent(new CustomEvent('studyhub:shortcuts'));
  }
</script>

{#if $mobileMode}
<!-- Phone mode: the overview (one row per area, each linking to its page) is
     the menu, and every category is a page of its own with a way back. -->
<div class="settings-phone">
  {#if active === 'overview'}
    <header class="phone-head">
      {#if back}<a class="phone-back" href={back.href}><Icon name="chevronLeft" size={18} />{back.label.replace('Zurück ', '').replace(/^z/, 'Z')}</a>{/if}
      <h1>Einstellungen</h1>
    </header>
  {:else}
    <header class="phone-head">
      <a class="phone-back" href="#/settings"><Icon name="chevronLeft" size={18} />Einstellungen</a>
      {#if heading}
        <h1>{current.label}</h1>
        <p>{current.hint}</p>
      {/if}
    </header>
  {/if}
  <div class="settings-main" class:wide bind:this={mainEl}>
    <slot />
  </div>
</div>
{:else}
<div class="settings-shell">
  <nav class="settings-nav" aria-label="Einstellungsbereiche">
    {#if back}<a class="nav-back" href={back.href}><Icon name="chevronLeft" size={15} /><span class="nav-label">{back.label}</span></a>{/if}
    <p class="nav-title">Einstellungen</p>
    <div class="nav-groups">
      {#each GROUPS as group (group.label)}
        <div class="nav-group">
          <span class="nav-group-label">{group.label}</span>
          <ul>
            {#each group.items as category (category.id)}
              <li>
                <a href={categoryHref(category.id)} class:active={category.id === active} aria-current={category.id === active ? 'page' : undefined}>
                  <Icon name={category.icon} size={16} />
                  <span class="nav-label">{category.label}</span>
                  {#if status[category.id]}
                    <span class="nav-dot {status[category.id]}" aria-label={status[category.id] === 'ok' ? 'in Ordnung' : 'braucht Aufmerksamkeit'}></span>
                  {/if}
                </a>
              </li>
            {/each}
          </ul>
        </div>
      {/each}
    </div>
    <div class="nav-foot">
      <button class="nav-help" type="button" on:click={openShortcuts} title="Tastaturkürzel anzeigen" aria-label="Tastaturkürzel anzeigen">
        <Icon name="keyboard" size={15} />
        <span class="nav-label">Tastaturkürzel</span>
        <kbd class="nav-kbd" aria-hidden="true">?</kbd>
      </button>
    </div>
  </nav>

  <div class="settings-main" class:wide bind:this={mainEl}>
    {#if heading}
      <header class="settings-head">
        <h1>{current.label}</h1>
        <p>{current.hint}</p>
      </header>
    {/if}
    <slot />
  </div>
</div>
{/if}

<style>
  .settings-nav .nav-back {
    margin-bottom: 6px;
    font-size: var(--text-xs);
  }
  .settings-shell {
    display: grid;
    grid-template-columns: 208px minmax(0, 1fr);
    gap: clamp(20px, 3vw, 40px);
    align-items: start;
    width: min(100%, 1120px);
  }
  .settings-nav {
    position: sticky;
    top: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .nav-title {
    margin: 4px 10px 8px;
    color: var(--ink);
    font-size: 1.125rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .nav-groups {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .nav-group {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .nav-group-label {
    padding: 0 10px 2px;
    font-size: 11px;
    font-weight: 600;
    color: var(--ink-3);
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  a,
  .nav-help {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 34px;
    padding: 6px 10px;
    border: 0;
    border-radius: var(--radius-chip);
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 500;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  a:active,
  .nav-help:active {
    transform: scale(0.97);
  }
  a :global(svg),
  .nav-help :global(svg) {
    flex: none;
    color: var(--ink-3);
    transition: color var(--motion-quick);
  }
  @media (hover: hover) and (pointer: fine) {
    a:hover,
    .nav-help:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  a.active {
    background: var(--surface-2);
    color: var(--ink);
    font-weight: 600;
  }
  a.active :global(svg) {
    color: var(--accent);
  }
  .nav-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nav-dot {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 50%;
    background: var(--ink-3);
  }
  .nav-dot.ok {
    background: var(--ok);
  }
  .nav-dot.warn {
    background: var(--warn);
  }
  .nav-dot.error {
    background: var(--danger);
  }
  .nav-foot {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--rule);
  }
  .nav-help {
    margin-top: 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .nav-kbd {
    padding: 1px 6px;
    border: 1px solid var(--rule);
    border-radius: 5px;
    background: var(--surface-2);
    color: var(--ink-3);
    font-family: var(--font-mono);
    font-size: 11px;
    line-height: 1.4;
  }
  .settings-main {
    display: flex;
    flex-direction: column;
    gap: clamp(14px, 2vw, 20px);
    min-width: 0;
    max-width: 780px;
  }
  .settings-main.wide {
    max-width: none;
  }
  .settings-head {
    padding: 4px 2px 2px;
  }
  .settings-head h1 {
    font-size: clamp(1.6rem, 3vw, 2rem);
    letter-spacing: -0.015em;
  }
  .settings-head p {
    margin-top: 2px;
    color: var(--ink-3);
    font-size: var(--text-sm);
  }

  /* ---- phone mode ---- */
  .settings-phone {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
  }
  .phone-head h1 {
    font-size: 1.75rem;
    letter-spacing: -0.015em;
  }
  .phone-head p {
    margin-top: 2px;
    color: var(--ink-3);
    font-size: var(--text-sm);
  }
  a.phone-back {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    width: auto;
    min-height: 44px;
    margin: -6px 0 2px -8px;
    padding: 0 10px 0 4px;
    color: var(--accent-strong);
    font-weight: 600;
  }
  a.phone-back :global(svg) {
    background: transparent;
    color: var(--accent-strong);
  }
  @media (hover: hover) and (pointer: fine) {
    a.phone-back:hover {
      background: transparent;
      color: var(--accent-strong);
    }
  }

  /* Small screens: the categories become one scrolling row above the page. */
  @media (max-width: 899px) {
    .settings-shell {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .settings-nav {
      position: static;
      flex-direction: row;
      align-items: center;
      margin: 0 calc(-1 * var(--space-3));
      padding: 0 var(--space-3) 4px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .settings-nav::-webkit-scrollbar {
      display: none;
    }
    .nav-title {
      display: none;
    }
    .nav-groups {
      flex-direction: row;
      gap: 4px;
    }
    .nav-group {
      flex-direction: row;
    }
    .nav-group-label,
    .nav-kbd {
      display: none;
    }
      .nav-foot {
      margin: 0 0 0 4px;
      padding: 0;
      border-top: 0;
    }
    .settings-nav ul {
      flex-direction: row;
      gap: 4px;
    }
    .settings-nav a {
      min-height: 34px;
      padding: 6px 12px;
      border: 1px solid var(--rule);
      border-radius: 99px;
      white-space: nowrap;
    }
    .settings-nav a.active {
      border-color: transparent;
    }
    .nav-label {
      overflow: visible;
    }
    .nav-help {
      flex: none;
      width: 34px;
      justify-content: center;
      margin: 0;
      padding: 0;
      border: 1px solid var(--rule);
      border-radius: 99px;
    }
    .nav-help .nav-label {
      display: none;
    }
  }
</style>
