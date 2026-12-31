<script>
  import { appState } from '../stores/app.js';
  import { notePath } from '../router.js';
  import { noteStats } from '../data/noteStats.js';

  $: stats = noteStats($appState);
  $: moduleCount = new Set(($appState.notes || []).map((n) => n.moduleId).filter(Boolean)).size;
  $: hasDetails = stats.unresolved.length > 0 || stats.orphans.length > 0;
</script>

{#if stats.noteCount}
  <footer class="knowledge-foot" aria-label="Notizen-Übersicht">
    {#if hasDetails}
      <details class="knowledge">
        <summary class="strip">
          <span class="summary-stats">
            {stats.noteCount} {stats.noteCount === 1 ? 'Notiz' : 'Notizen'} · {stats.linkCount} {stats.linkCount === 1 ? 'Verweis' : 'Verweise'}{#if moduleCount} · {moduleCount} {moduleCount === 1 ? 'Modul' : 'Module'}{/if}
          </span>
        </summary>
        <div class="details-body">
          {#if stats.unresolved.length}
            <p class="line">
              <span class="line-label">Offen</span>
              <span>{stats.unresolved.slice(0, 3).join(' · ')}{#if stats.unresolved.length > 3}<span class="more"> +{stats.unresolved.length - 3}</span>{/if}</span>
            </p>
          {/if}
          {#if stats.orphans.length}
            <div class="line">
              <span class="line-label">{stats.orphans.length} ohne Verbindung</span>
              <div class="links">
                {#each stats.orphans.slice(0, 4) as note (note.id)}
                  <a class="orphan-link" href="#{notePath(note.id)}">{note.title || 'Ohne Titel'}</a>
                {/each}
                {#if stats.orphans.length > 4}<span class="more">+{stats.orphans.length - 4}</span>{/if}
              </div>
            </div>
          {/if}
        </div>
      </details>
    {:else}
      <p class="strip">
        <span class="summary-stats">
          {stats.noteCount} {stats.noteCount === 1 ? 'Notiz' : 'Notizen'} · {stats.linkCount} {stats.linkCount === 1 ? 'Verweis' : 'Verweise'}{#if moduleCount} · {moduleCount} {moduleCount === 1 ? 'Modul' : 'Module'}{/if}
        </span>
      </p>
    {/if}
  </footer>
{/if}

<style>
  .knowledge-foot {
    padding-top: var(--space-3);
    border-top: 1px solid var(--rule-soft);
  }
  .strip {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
  }
  summary.strip {
    cursor: pointer;
    list-style: none;
    transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  summary.strip::-webkit-details-marker {
    display: none;
  }
  @media (hover: hover) and (pointer: fine) {
    summary.strip:hover {
      color: var(--ink-2);
    }
  }
  .summary-stats {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .details-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: var(--space-2);
    animation: fade-in 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  @keyframes fade-in {
    from {
      opacity: 0;
      transform: translate3d(0, -3px, 0);
    }
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
    margin: 0;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .line-label {
    font-weight: 500;
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
  }
  .orphan-link {
    color: var(--ink-2);
    text-decoration: none;
    transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  @media (hover: hover) and (pointer: fine) {
    .orphan-link:hover {
      color: var(--ink);
      text-decoration: underline;
    }
  }
  .more {
    font-variant-numeric: tabular-nums;
    color: var(--ink-3);
  }
  @media (prefers-reduced-motion: reduce) {
    summary.strip,
    .details-body,
    .orphan-link {
      animation: none;
      transition: none;
    }
  }
</style>
