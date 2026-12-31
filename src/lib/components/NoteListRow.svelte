<script>
  import { appState, moduleTitle } from '../stores/app.js';
  import { notePath, navigate } from '../router.js';
  import { rowMenu, copyText } from '../stores/contextMenu.js';
  import { toast } from '../stores/toast.js';
  import { dateKey } from '../data/dates.js';
  import { now as clockNow } from '../stores/clock.js';
  import { noteFavorites, toggleNoteFavorite } from '../stores/notes.js';
  import { plainExcerpt } from '../data/markdown.js';
  import { moduleColorMap, moduleColor } from '../data/moduleColors.js';
  import Icon from './Icon.svelte';

  export let note;
  export let active = false;

  const TYPE_LABELS = {
    note: 'Notiz',
    mistake: 'Fehler',
    summary: 'Zusammenfassung',
    question: 'Frage',
  };

  const shortDateFmt = new Intl.DateTimeFormat('de-CH', { day: 'numeric', month: 'short' });

  function formatRelative(ts, nowMs) {
    if (!ts) return '';
    const diff = Math.max(0, nowMs - ts);
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Gerade eben';
    if (mins < 60) return `Vor ${mins} Min.`;
    const d = new Date(ts);
    const nowDate = new Date(nowMs);
    if (dateKey(d) === dateKey(nowDate)) {
      const hrs = Math.floor(mins / 60);
      return `Vor ${hrs} Std.`;
    }
    const yesterday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
    if (dateKey(d) === dateKey(yesterday)) return 'Gestern';
    return shortDateFmt.format(d);
  }

  $: typeLabel = note.type && note.type !== 'note' ? TYPE_LABELS[note.type] || note.type : '';
  $: modObj = note.moduleId ? ($appState.modules || []).find((m) => m.id === note.moduleId) : null;
  $: module = modObj ? (modObj.code || modObj.title) : (note.moduleId ? moduleTitle($appState, note.moduleId) : '');
  $: excerpt = plainExcerpt(note.body, 140);
  $: color = note.moduleId ? moduleColor(moduleColorMap($appState.modules || []), note.moduleId) : '';
  $: favorite = Array.isArray($noteFavorites) && $noteFavorites.includes(note.id);
  $: timeLabel = formatRelative(note.updatedAt || note.createdAt, $clockNow);

  function menuItems() {
    const href = `${location.origin}${location.pathname}#${notePath(note.id)}`;
    return [
      { label: 'Öffnen', icon: 'notes', run: () => navigate(notePath(note.id)) },
      { label: favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten', icon: 'star', run: () => toggleNoteFavorite(note.id) },
      { label: 'In neuem Tab öffnen', icon: 'website', run: () => window.open(href, '_blank', 'noopener') },
      { label: 'Link kopieren', icon: 'links', run: async () => toast((await copyText(href)) ? 'Link kopiert' : 'Kopieren nicht möglich') },
    ];
  }
</script>

<div class="row" class:active class:is-fav={favorite}>
  <button
    class="fav-btn"
    class:on={favorite}
    type="button"
    aria-pressed={favorite}
    aria-label={favorite ? 'Stern entfernen' : 'Mit Stern markieren'}
    title={favorite ? 'Stern entfernen' : 'Mit Stern markieren'}
    on:click={() => toggleNoteFavorite(note.id)}
  >
    <Icon name="star" size={14} />
  </button>

  <a
    class="row-link"
    href="#{notePath(note.id)}"
    use:rowMenu={{ items: menuItems, label: `Aktionen für ${note.title || 'Notiz'}` }}
    aria-current={active ? 'page' : undefined}
  >
    <span class="line-top">
      <span class="title-wrap">
        <span class="title-text">{note.title || 'Ohne Titel'}</span>
        {#if module}
          <span class="module">
            <i style:background={color} aria-hidden="true"></i>
            <span class="mod-text">{module}</span>
          </span>
        {/if}
      </span>
      <span class="time">{timeLabel}</span>
    </span>
    <span class="line-sub">
      {#if typeLabel}<span class="row-type">{typeLabel}</span><span class="sep" aria-hidden="true">·</span>{/if}
      <span class="excerpt">{excerpt || 'Noch kein Text'}</span>
    </span>
  </a>
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    border-radius: var(--radius-medium);
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .row.active {
    background: var(--accent-soft);
  }
  @media (hover: hover) and (pointer: fine) {
    .row:hover {
      background: var(--surface-2);
    }
    .row.active:hover {
      background: var(--accent-soft);
    }
  }
  .fav-btn {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 34px;
    margin-left: 4px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    opacity: 0.3;
    cursor: pointer;
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .fav-btn.on {
    color: var(--warn);
    opacity: 1;
  }
  .fav-btn.on :global(svg) {
    fill: currentColor;
  }
  .fav-btn:focus-visible {
    opacity: 1;
  }
  .fav-btn:active {
    transform: scale(0.9);
  }
  @media (hover: hover) and (pointer: fine) {
    .fav-btn {
      opacity: 0;
    }
    .row:hover .fav-btn,
    .row:focus-within .fav-btn,
    .fav-btn.on {
      opacity: 1;
    }
    .fav-btn:not(.on):hover {
      color: var(--ink);
    }
  }
  .row-link {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 11px 12px 11px 4px;
    color: var(--ink);
    text-decoration: none;
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .row-link:active {
    transform: scale(0.992);
  }
  .line-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }
  .title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }
  .title-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-base);
    font-weight: 600;
    line-height: 1.35;
  }
  .module {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: 0 1 auto;
    min-width: 0;
    max-width: 140px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    line-height: 1.3;
  }
  .module i {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .mod-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .time {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .line-sub {
    display: flex;
    align-items: baseline;
    gap: 5px;
    min-width: 0;
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.4;
  }
  .row-type {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .sep {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .excerpt {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (pointer: coarse) {
    .fav-btn {
      width: 44px;
      height: 44px;
      margin-left: 0;
      opacity: 0.45;
    }
    .fav-btn.on {
      opacity: 1;
    }
    .row-link {
      padding: 12px 10px 12px 2px;
    }
  }
  :global([data-phone]) .fav-btn {
    width: 44px;
    height: 44px;
    margin-left: 0;
    opacity: 0.45;
  }
  :global([data-phone]) .fav-btn.on {
    opacity: 1;
  }
  @media (max-width: 600px) {
    .module {
      max-width: 96px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .row,
    .fav-btn,
    .row-link {
      transition: none;
    }
  }
</style>
