<script>
  import { appState, moduleTitle } from '../stores/app.js';
  import { notePath, navigate } from '../router.js';
  import { rowMenu, copyText } from '../stores/contextMenu.js';
  import { toast } from '../stores/toast.js';
  import { formatDate, dateKey } from '../data/dates.js';
  import { noteFavorites, toggleNoteFavorite } from '../stores/notes.js';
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
  $: excerpt = (note.body || '')
    .replace(/\[\[([^\[\]|\n]+)(\|[^\[\]\n]*)?\]\]/g, '$1')
    .replace(/[*_`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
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
  <span class="row-top">
    <span class="row-type">{label}</span>
    {#if module}<span class="module">{module}</span>{/if}
    {#if favorite}<span class="fav" title="Favorit"><Icon name="star" size={12} /><span class="sr-only">Favorit</span></span>{/if}
    <span class="date mono">{date}</span>
  </span>
  <span class="title">{note.title || 'Ohne Titel'}</span>
  {#if excerpt}<span class="excerpt">{excerpt}</span>{/if}
</a>

<style>
  .fav {
    display: inline-flex;
    color: var(--warn);
  }
  .fav :global(svg) {
    fill: currentColor;
  }
  .row {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    align-self: stretch;
    gap: 3px;
    padding: 10px 14px;
    border: 1px solid transparent;
    border-radius: var(--radius-2);
    color: var(--ink);
    text-align: left;
    text-decoration: none;
    transition: background var(--motion-quick), border-color var(--motion-quick);
  }
  .row:hover {
    background: var(--surface-2);
  }
  .row.active {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .row.active .title {
    color: var(--accent-strong);
  }
  .row-top {
    display: flex;
    align-items: baseline;
    gap: 6px;
    font-size: var(--text-xs);
    color: var(--ink-2);
    min-width: 0;
  }
  .row-type {
    font-weight: 600;
    flex: none;
  }
  .module {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .module::before {
    content: '·';
    margin-right: 6px;
    color: var(--ink-3);
  }
  .date {
    margin-left: auto;
    flex: none;
    color: var(--ink-3);
  }
  .title {
    font-size: var(--text-sm);
    font-weight: 600;
    line-height: 1.3;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .excerpt {
    font-size: var(--text-xs);
    line-height: 1.45;
    color: var(--ink-2);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
