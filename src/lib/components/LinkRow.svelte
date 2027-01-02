<script>
  import { createEventDispatcher } from 'svelte';
  import { appState, moduleTitle } from '../stores/app.js';
  import { defaultLinkColor, safeExternalUrl } from '../data/entities.js';
  import Icon from './Icon.svelte';
  import { rowMenu, copyText } from '../stores/contextMenu.js';
  import { toast } from '../stores/toast.js';

  export let link;
  export let showModule = true;
  /** Optional: the right-click menu then also offers Bearbeiten / Löschen. */
  export let onEdit = null;
  export let onRemove = null;
  const dispatch = createEventDispatcher();

  const icons = {
    teams: 'teams',
    onenote: 'onenote',
    website: 'website',
    youtube: 'youtube',
    custom: 'sparkle',
  };

  $: safeUrl = safeExternalUrl(link.url);
  $: host = (() => {
    try {
      return new URL(safeUrl || link.url).hostname.replace(/^www\./, '');
    } catch {
      return safeUrl || 'Ungültige Adresse';
    }
  })();
  $: module = link.moduleId ? moduleTitle($appState, link.moduleId) : '';
  $: linkColor = link.color || defaultLinkColor(link.kind);

  function menuItems() {
    return [
      ...(safeUrl ? [{ label: 'Öffnen', icon: 'website', run: () => window.open(safeUrl, '_blank', 'noopener,noreferrer') }] : []),
      ...(safeUrl ? [{ label: 'Adresse kopieren', icon: 'links', run: async () => toast((await copyText(safeUrl)) ? 'Adresse kopiert' : 'Kopieren nicht möglich') }] : []),
      ...(onEdit || onRemove ? [{ separator: true }] : []),
      ...(onEdit ? [{ label: 'Bearbeiten', icon: 'edit', run: () => onEdit(link) }] : []),
      ...(onRemove ? [{ label: 'Löschen', icon: 'trash', danger: true, run: () => onRemove(link) }] : []),
    ];
  }
</script>

<div class="link-row" use:rowMenu={{ items: menuItems, label: `Aktionen für ${link.label}` }}>
  {#if safeUrl}
    <a class="main" href={safeUrl} target="_blank" rel="noopener noreferrer" title={safeUrl}>
      <span class="icon" style={`--link-color: ${linkColor}`}><Icon name={icons[link.kind] || 'links'} size={16} /></span>
      <span class="text">
        <span class="label">{link.label}</span>
        <span class="host mono">{host}{#if showModule && module}{' · '}{module}{/if}</span>
      </span>
    </a>
  {:else}
    <div class="main">
      <span class="icon" style={`--link-color: ${linkColor}`}><Icon name={icons[link.kind] || 'links'} size={16} /></span>
      <span class="text">
        <span class="label">{link.label}</span>
        <span class="host mono">Ungültige Adresse{#if showModule && module}{' · '}{module}{/if}</span>
      </span>
    </div>
  {/if}
  {#if $$slots.actions}
    <div class="actions"><slot name="actions" /></div>
  {/if}
</div>

<style>
  .link-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 52px;
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-control);
    transition: background-color 140ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .link-row:hover {
      background: var(--surface-2);
    }
  }
  .main {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex: 1;
    min-width: 0;
    min-height: 44px;
    color: var(--ink);
    text-decoration: none;
    transition: transform 120ms var(--ease-out), opacity 120ms var(--ease-out);
  }
  a.main:active {
    transform: scale(0.99);
    opacity: 0.78;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    flex: none;
    border-radius: var(--radius-inner);
    background: color-mix(in srgb, var(--link-color, var(--accent-strong)) 14%, transparent);
    color: var(--link-color, var(--accent-strong));
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .label {
    font-size: var(--text-sm);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .host {
    font-size: var(--text-xs);
    color: var(--ink-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .actions {
    display: flex;
    gap: 2px;
    transition: opacity 150ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .actions {
      opacity: 0;
    }
    .link-row:hover .actions,
    .link-row:focus-within .actions {
      opacity: 1;
    }
  }
  :global(:root[data-phone]) .link-row {
    padding: 6px 0;
    border-radius: 0;
  }
  :global(:root[data-phone]) .actions {
    opacity: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .link-row,
    .main,
    .actions {
      transition: none;
    }
  }
</style>
