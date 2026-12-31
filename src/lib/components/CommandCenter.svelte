<script>
  /**
   * Phone mode quick-action centre, opened by the dock's middle button:
   * search, the next action (or the running round) and the things people
   * add most — each one tap away.
   */
  import { navigate } from '../router.js';
  import { getPomodoro, startPomodoro } from '../services/pomodoroEngine.js';
  import Sheet from './Sheet.svelte';
  import NowCard from './NowCard.svelte';
  import Icon from './Icon.svelte';

  export let open = false;
  export let onClose = () => {};
  export let onCapture = () => {};
  export let onPlan = () => {};
  export let onSearch = () => {};

  const ACTIONS = [
    { id: 'homework', label: 'Hausaufgabe', icon: 'homework' },
    { id: 'note', label: 'Notiz', icon: 'notes' },
    { id: 'plan', label: 'Lernzeit', icon: 'plan' },
    { id: 'exam', label: 'Prüfung', icon: 'exams' },
    { id: 'photo', label: 'Foto', icon: 'photo' },
    { id: 'focus', label: 'Fokus', icon: 'focus' },
  ];

  function run(id) {
    if (id === 'focus') {
      if (!getPomodoro()) startPomodoro({ link: null });
      navigate('/focus');
      onClose();
      return;
    }
    onClose();
    if (id === 'plan') onPlan();
    else onCapture(id);
  }
</script>

<Sheet {open} label="Schnellaktionen" on:close={onClose}>
  <div class="center">
    <button class="search" type="button" data-autofocus on:click={() => { onClose(); onSearch(); }}>
      <Icon name="search" size={18} />
      <span>Suchen oder Befehl eingeben</span>
    </button>

    <NowCard compact onDone={onClose} onPlan={() => run('plan')} />

    <div class="grid" role="group" aria-label="Neu">
      {#each ACTIONS as action (action.id)}
        <button class="tile" type="button" on:click={() => run(action.id)}>
          <span class="tile-icon"><Icon name={action.icon} size={22} /></span>
          <span class="tile-label">{action.label}</span>
        </button>
      {/each}
    </div>

    <div class="extra-row" role="group" aria-label="Weitere Einträge">
      <button class="extra-btn" type="button" on:click={() => run('module')}>
        <Icon name="modules" size={16} />
        <span>Neues Modul</span>
      </button>
      <button class="extra-btn" type="button" on:click={() => run('link')}>
        <Icon name="links" size={16} />
        <span>Neuer Link</span>
      </button>
    </div>
  </div>
</Sheet>

<style>
  .center {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-bottom: 4px;
    animation: center-in 200ms var(--ease-out) backwards;
  }
  @keyframes center-in {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
  .search {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 0 14px;
    border: 1px solid var(--rule-soft);
    border-radius: 14px;
    background: var(--surface-2);
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-base);
    text-align: left;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--motion-quick), transform 100ms var(--ease-out);
  }
  .search:active {
    background: var(--chrome-active);
    transform: scale(0.98);
  }
  .search :global(svg) {
    color: var(--ink-2);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 84px;
    padding: 10px 4px;
    border: 1px solid var(--rule-soft);
    border-radius: 16px;
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    -webkit-tap-highlight-color: transparent;
    transition: transform 120ms var(--ease-out), background-color var(--motion-quick);
  }
  .tile:active {
    transform: scale(0.96);
    background: var(--chrome-active);
  }
  .tile-icon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--surface);
    color: var(--accent-strong);
    box-shadow: 0 0 0 1px var(--rule);
  }
  .tile-label {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .extra-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .extra-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 12px;
    border: 1px solid var(--rule);
    border-radius: 14px;
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 550;
    -webkit-tap-highlight-color: transparent;
    transition: transform 120ms var(--ease-out), background-color var(--motion-quick);
  }
  .extra-btn:active {
    transform: scale(0.96);
    background: var(--chrome-active);
  }
  @media (hover: hover) {
    .search:hover,
    .tile:hover,
    .extra-btn:hover {
      background: var(--chrome-hover);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .center {
      animation: none;
    }
  }
</style>
