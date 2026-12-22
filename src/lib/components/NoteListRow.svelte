<script>
  import { appState, moduleTitle } from '../stores/app.js';
  import { notePath, navigate } from '../router.js';
  import { rowMenu, copyText } from '../stores/contextMenu.js';
  import { toast } from '../stores/toast.js';
  import { formatDate, dateKey } from '../data/dates.js';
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

  $: label = TYPE_LABELS[note.type] || (note.type ? note.type.charAt(0).toUpperCase() + note.type.slice(1) : 'Notiz');
  $: module = note.moduleId ? moduleTitle($appState, note.moduleId) : '';
  $: excerpt = plainExcerpt(note.body, 160);
  $: color = note.moduleId ? moduleColor(moduleColorMap($appState.modules || []), note.moduleId) : '';
  $: favorite = Array.isArray($noteFavorites) && $noteFavorites.includes(note.id);
  $: date = formatDate(dateKey(new Date(note.updatedAt || note.createdAt)), 'short');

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

<a class="row" class:active href="#{notePath(note.id)}" use:rowMenu={{ items: menuItems, label: `Aktionen für ${note.title || 'Notiz'}` }} aria-current={active ? 'page' : undefined}>
  <span class="title">{#if favorite}<span class="fav" title="Favorit"><Icon name="star" size={12} /><span class="sr-only">Favorit</span></span>{/if}{note.title || 'Ohne Titel'}</span>
  <span class="date">{date}</span>
  <span class="excerpt">{excerpt || 'Noch kein Text'}</span>
  <span class="where">
    {#if note.type && note.type !== 'note'}<span class="row-type">{label}</span>{/if}
    {#if module}<span class="module"><i style:background={color} aria-hidden="true"></i>{module}</span>{/if}
  </span>
</a>

<style>
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 16px;
    row-gap: 2px;
    padding: 11px 14px;
    border-radius: var(--radius-medium);
    color: var(--ink);
    text-decoration: none;
    transition: background var(--motion-quick);
  }
  .row:hover {
    background: var(--surface-2);
  }
  .row.active {
    background: var(--accent-soft);
  }
  .title {
    overflow: hidden;
    font-size: var(--text-base);
    font-weight: 600;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .excerpt {
    overflow: hidden;
    color: var(--ink-2);
    font-size: var(--text-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .date,
  .where {
    color: var(--ink-2);
    font-size: var(--text-xs);
    line-height: 21px;
    text-align: right;
    white-space: nowrap;
  }
  .where {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    max-width: 220px;
  }
  .row-type {
    font-weight: 600;
  }
  .module {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .module i {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .fav {
    margin-right: 6px;
    color: var(--warn);
    vertical-align: -1px;
  }
  .fav :global(svg) {
    fill: currentColor;
  }
  @media (max-width: 600px) {
    .where {
      max-width: 120px;
    }
  }
</style>
