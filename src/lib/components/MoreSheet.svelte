<script>
  /**
   * Phone mode "Mehr": every place that is not in the dock, the programme
   * switch and the sync state. Plain rows, large touch targets.
   */
  import { appState, updateSettings } from '../stores/app.js';
  import { aiReady } from '../stores/ai.js';
  import { route, navigate } from '../router.js';
  import { syncProblem } from '../stores/ui.js';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  export let open = false;
  export let onClose = () => {};

  const BASE_PLACES = [
    { href: '#/focus', label: 'Fokus', icon: 'focus', routes: ['focus'] },
    { href: '#/exams', label: 'Prüfungen', icon: 'exams', routes: ['exams'] },
    { href: '#/notes', label: 'Notizen', icon: 'notes', routes: ['notes', 'note'] },
    { href: '#/modules', label: 'Module', icon: 'modules', routes: ['modules', 'module'] },
    { href: '#/links', label: 'Links', icon: 'links', routes: ['links'] },
    { href: '#/settings', label: 'Einstellungen', icon: 'settings', routes: ['settings', 'widget', 'desktop'] },
  ];

  $: places = $aiReady
    ? [
        ...BASE_PLACES.slice(0, 5),
        { href: '#/assistant', label: 'Assistent', icon: 'sparkle', routes: ['assistant'] },
        BASE_PLACES[5],
      ]
    : BASE_PLACES;

  $: programs = $appState.programs || [];
  $: currentProgramId = $appState.settings.currentProgramId || programs[0]?.id;

  function switchProgram(id) {
    if (id === currentProgramId) return;
    updateSettings({ currentProgramId: id });
    if ($route.name === 'module') {
      navigate('/modules');
      onClose();
    }
  }
</script>

<Sheet {open} title="Mehr" on:close={onClose}>
  <nav aria-label="Weitere Bereiche">
    <ul class="places">
      {#each places as place (place.href)}
        <li>
          <a
            class="place"
            href={place.href}
            aria-current={place.routes.includes($route.name) ? 'page' : undefined}
            on:click={onClose}
          >
            <span class="icon"><Icon name={place.icon} size={19} /></span>
            <span class="label">{place.label}</span>
            <Icon name="chevronRight" size={16} />
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  {#if programs.length > 1}
    <div class="programs" role="group" aria-label="Programm">
      {#each programs as program (program.id)}
        <button
          type="button"
          class:active={program.id === currentProgramId}
          aria-pressed={program.id === currentProgramId}
          on:click={() => switchProgram(program.id)}
        >
          <i style:background={program.accent} aria-hidden="true"></i>{program.name}
        </button>
      {/each}
    </div>
  {/if}

  {#if $syncProblem}
    <a class="sync" href="#/settings/data" on:click={onClose}>
      <span class="dot" aria-hidden="true"></span>
      <span>Sync-Fehler: {$syncProblem.title || 'Bitte prüfen'}</span>
    </a>
  {/if}
</Sheet>

<style>
  .places {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .place {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 52px;
    padding: 0 6px;
    border-radius: 12px;
    color: var(--ink);
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }
  .place:active {
    background: var(--surface-2);
  }
  .place > :global(svg) {
    color: var(--ink-3);
  }
  .icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .label {
    flex: 1;
    font-size: var(--text-base);
    font-weight: 550;
  }
  .place[aria-current='page'] .label {
    color: var(--accent-strong);
  }
  .place[aria-current='page'] .icon {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  li + li .place {
    box-shadow: 0 -1px 0 var(--rule);
    border-radius: 0;
  }
  .programs {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 4px;
    margin-top: 14px;
    padding: 4px;
    border-radius: 14px;
    background: var(--surface-2);
  }
  .programs button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    border: 0;
    border-radius: 11px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .programs button.active {
    background: var(--seg-thumb);
    color: var(--ink);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.1);
  }
  .programs i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .sync {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 12px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--warn-soft);
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 600;
    text-decoration: none;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--warn);
  }
</style>
