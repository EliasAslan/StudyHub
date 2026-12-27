<script>
  import { appState, moduleTitle } from '../stores/app.js';
  import { notePath, navigate } from '../router.js';
  import { rowMenu, copyText } from '../stores/contextMenu.js';
  import { toast } from '../stores/toast.js';
  import { formatDate, dateKey } from '../data/dates.js';
  import Icon from './Icon.svelte';

  export let note;
  export let showModule = true;

  $: excerpt = plainExcerpt(note.body);
  $: moduleEntity = note.moduleId ? ($appState.modules || []).find((m) => m.id === note.moduleId) : null;
  $: module = moduleEntity?.code || (note.moduleId ? moduleTitle($appState, note.moduleId) : '');
  $: moduleFull = note.moduleId ? moduleTitle($appState, note.moduleId) : '';
  $: date = formatDate(dateKey(new Date(note.updatedAt || note.createdAt)), 'short');

  const TYPE_LABELS = {
    note: 'Notiz',
    mistake: 'Fehler',
    summary: 'Zusammenfassung',
    question: 'Frage',
  };

  /** Card preview: read like text, not like Markdown source. */
  function plainExcerpt(body) {
    return String(body || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s*|[-*+]\s+|\d+\.\s+)/gm, '')
      .replace(/(\*\*|__|~~|`|\*|_)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);
  }

  function typeLabel(type) {
    if (!type) return 'Notiz';
    return TYPE_LABELS[type] || type.charAt(0).toUpperCase() + type.slice(1);
  }

  function menuItems() {
    const href = `${location.origin}${location.pathname}#${notePath(note.id)}`;
    return [
      { label: 'Öffnen', icon: 'notes', run: () => navigate(notePath(note.id)) },
      { label: 'In neuem Tab öffnen', icon: 'website', run: () => window.open(href, '_blank', 'noopener') },
      { label: 'Link kopieren', icon: 'links', run: async () => toast((await copyText(href)) ? 'Link kopiert' : 'Kopieren nicht möglich') },
    ];
  }
</script>

<a class="note-card" href="#{notePath(note.id)}" use:rowMenu={{ items: menuItems, label: `Aktionen für ${note.title || 'Notiz'}` }}>
  <div class="note-top">
    <span class="type">{typeLabel(note.type)}</span>
    {#if showModule && module}<span class="module" title={moduleFull}>{module}</span>{/if}
    {#if note.attachments?.length}<span class="att" aria-label="Mit Datei"><Icon name="photo" size={13} /></span>{/if}
  </div>
  <h3>{note.title || 'Ohne Titel'}</h3>
  {#if excerpt}<p>{excerpt}</p>{/if}
  <span class="date mono">{date}</span>
</a>

<style>
  .note-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
    padding: var(--space-3);
    border: 0;
    border-radius: var(--radius-soft);
    background: var(--surface-soft);
    color: var(--ink);
    text-decoration: none;
    transition: background var(--motion);
  }
  .note-card:hover {
    background: var(--surface-tint);
    color: var(--ink);
  }
  .note-top {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
    color: var(--ink-2);
  }
  .type {
    font-weight: 600;
  }
  .module {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .att {
    margin-left: auto;
    color: var(--ink-3);
  }
  h3 {
    font-size: var(--text-sm);
    font-weight: 650;
    line-height: 1.3;
  }
  p {
    font-size: var(--text-sm);
    line-height: 1.5;
    color: var(--ink-2);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .date {
    margin-top: var(--space-1);
    font-size: 0.8125rem;
    color: var(--ink-3);
  }
</style>
