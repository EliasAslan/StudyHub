<script>
  /**
   * Compact pointer-anchored quick view for a study session, matching EventPeek.
   * Actions: toggle done/planned, start Focus, edit in PlanSessionDialog, delete
   * with undo. Uses bottom Sheet on phone mode.
   */
  import { createEventDispatcher, onMount, tick } from 'svelte';
  import { appState, updateSession, deleteSession, restoreEntity, moduleById } from '../../stores/app.js';
  import { planningState } from '../../stores/planning.js';
  import { mobileMode } from '../../stores/mobile.js';
  import { toast } from '../../stores/toast.js';
  import { formatDate, relativeDayLabel } from '../../data/dates.js';
  import { formatMinutes, toMinutes, fromMinutes, sessionConflicts, conflictText } from '../../data/planning.js';
  import { moduleColorMap, moduleColor as colorOf } from '../../data/moduleColors.js';
  import { isAppointment, sessionColor, sessionIcon, sessionKind, sessionName } from '../../data/appointments.js';
  import { startFocusOn } from '../../services/focusStart.js';
  import { navigate } from '../../router.js';
  import Sheet from '../Sheet.svelte';
  import Icon from '../Icon.svelte';
  import { isDeleteKey } from '../../actions/deleteKey.js';

  export let id = '';
  export let x = 0;
  export let y = 0;

  const dispatch = createEventDispatcher();
  const uid = `speek-${Math.random().toString(36).slice(2, 7)}`;

  let card;
  let left = x;
  let top = y;
  let originX = 'left';

  $: session = ($appState.sessions || []).find((s) => s.id === id) || null;
  $: mod = session?.moduleId ? moduleById($appState, session.moduleId) : null;
  $: color = colorOf(moduleColorMap($appState.modules || []), session?.moduleId, sessionColor(session));
  $: appointment = isAppointment(session);
  $: startMin = session?.start ? toMinutes(session.start) : null;
  $: timeLabel =
    session?.start && startMin != null
      ? `${session.start}–${fromMinutes(startMin + (Number(session.minutes) || 30))}`
      : appointment
        ? 'Ganztägig'
        : 'Ohne Uhrzeit';
  $: warning = session && session.status === 'planned' ? conflictText(sessionConflicts($planningState, session)) : '';
  $: isDone = session?.status === 'done';
  $: isSkipped = session?.status === 'skipped';
  $: if (!session && id) dispatch('close');

  onMount(async () => {
    if ($mobileMode) return;
    await tick();
    place();
    card?.querySelector('[data-autofocus]')?.focus();
  });

  function place() {
    if (!card || $mobileMode) return;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let l = x + 14;
    if (l + w > vw - 12) {
      l = x - w - 14;
      originX = 'right';
    } else {
      originX = 'left';
    }
    left = Math.max(12, Math.min(l, vw - w - 12));
    top = Math.max(12, Math.min(y - 28, vh - h - 12));
  }

  function close() {
    dispatch('close');
  }

  function outside(event) {
    if ($mobileMode || !card) return;
    if (card.contains(event.target)) return;
    close();
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (session && isDeleteKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      remove();
    }
  }

  function toggleDone() {
    const prev = session.status;
    const next = prev === 'done' ? 'planned' : 'done';
    updateSession(session.id, { status: next });
    toast(next === 'done' ? `«${session.title || 'Lernzeit'}» erledigt` : 'Wieder offen', {
      action: { label: 'Rückgängig', fn: () => updateSession(session.id, { status: prev }) },
    });
  }

  function focus() {
    const result = startFocusOn({ kind: 'session', id: session.id });
    toast(result === 'busy' ? 'Gerade läuft eine Pause' : 'Fokus gestartet');
    close();
    navigate('/focus');
  }

  function edit() {
    dispatch('edit', session);
    close();
  }

  function remove() {
    const snapshot = JSON.parse(JSON.stringify(session));
    deleteSession(session.id);
    close();
    toast(`${sessionKind(snapshot)} gelöscht`, {
      action: { label: 'Rückgängig', fn: () => restoreEntity('sessions', snapshot) },
    });
  }
</script>

<svelte:window on:pointerdown|capture={outside} on:resize={place} />

{#if session}
  {#if $mobileMode}
    <Sheet open label={sessionKind(session)} on:close={close}>
      <div class="peek-body sheet-body">
        {@render body()}
      </div>
    </Sheet>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="peek"
      bind:this={card}
      role="dialog"
      tabindex="-1"
      aria-labelledby="{uid}-title"
      style={`left:${left}px;top:${top}px;--c:${color};transform-origin:top ${originX};`}
      on:keydown={onKey}
    >
      <div class="peek-body">
        {@render body()}
      </div>
    </div>
  {/if}
{/if}

{#snippet body()}
  <div class="p-head">
    <span class="p-kind" style={`--c:${color}`}>
      <Icon name={sessionIcon(session)} size={13} /> {sessionKind(session)}
    </span>
    <button class="icon-btn p-close" type="button" aria-label="Schliessen" on:click={close}>
      <Icon name="x" size={15} />
    </button>
  </div>

  <h2 class="p-title" id="{uid}-title" class:done={isDone || isSkipped}>
    {sessionName(session)}
  </h2>

  <p class="p-meta">
    {#if mod}
      <span class="p-mod" style={`--c:${color}`}><i aria-hidden="true"></i>{mod.code || mod.title}</span>
    {/if}
    {#if session.date}
      <span>{formatDate(session.date, 'short')} · {relativeDayLabel(session.date)}</span>
    {/if}
    <span class="mono">{timeLabel}</span>
    {#if !appointment || session.start}<span class="mono">{formatMinutes(session.minutes)}</span>{/if}
    {#if isDone}<span class="p-status">Erledigt</span>{/if}
    {#if isSkipped}<span class="p-status">Ausgelassen</span>{/if}
  </p>

  {#if appointment && session.external.location}<p class="p-place"><Icon name="pin" size={13} /> {session.external.location}</p>{/if}
  {#if appointment && session.external.description}<p class="p-text">{session.external.description}</p>{/if}

  {#if warning}
    <p class="p-warn" role="status">{warning}</p>
  {/if}

  <div class="p-actions">
    {#if appointment}
      <button class="btn btn-sm btn-primary" type="button" data-autofocus on:click={edit}>
        <Icon name="edit" size={13} /> Bearbeiten
      </button>
    {:else}
      <button class="btn btn-sm btn-primary" type="button" data-autofocus on:click={toggleDone}>
        <Icon name="check" size={14} /> {isDone ? 'Wieder öffnen' : 'Erledigt'}
      </button>
      {#if session.status === 'planned'}
        <button class="btn btn-sm" type="button" on:click={focus}>
          <Icon name="play" size={13} /> Fokus
        </button>
      {/if}
      <button class="btn btn-sm" type="button" on:click={edit}>
        <Icon name="edit" size={13} /> Bearbeiten
      </button>
    {/if}
    <button class="btn btn-sm btn-ghost p-del" type="button" aria-label="Löschen" title="Löschen" on:click={remove}>
      <Icon name="trash" size={14} />
    </button>
  </div>
{/snippet}

<style>
  .p-place,
  .p-text {
    margin: 6px 0 0;
    color: var(--ink-2);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
  .p-place {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .p-text {
    max-height: 120px;
    overflow-y: auto;
    white-space: pre-line;
  }
  .peek {
    position: fixed;
    z-index: 120;
    width: 328px;
    max-width: calc(100vw - 24px);
    padding: 10px 14px 14px;
    border: 1px solid var(--rule);
    border-top: 2px solid var(--c);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--shadow-3);
    animation: sp-in 140ms var(--ease-out);
  }
  @keyframes sp-in {
    from {
      opacity: 0;
      transform: translateY(3px) scale(0.97);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .peek {
      animation: none;
    }
  }
  .peek-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sheet-body {
    padding: 0 var(--space-4, 16px) var(--space-4, 16px);
  }
  .p-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-right: -6px;
  }
  .p-kind {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--ink-3);
    font-size: 12px;
    font-weight: 600;
  }
  .p-kind :global(svg) {
    color: var(--c);
  }
  .p-close {
    width: 28px;
    height: 28px;
    color: var(--ink-3);
  }
  .p-title {
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 600;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .p-title.done {
    color: var(--ink-3);
    text-decoration: line-through;
  }
  .p-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin: 0;
    color: var(--ink-2);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }
  .p-mod {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 600;
  }
  .p-mod i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--c);
  }
  .p-status {
    color: var(--ink-3);
    font-weight: 500;
  }
  .p-warn {
    margin: 0;
    padding: 6px 8px;
    border-radius: 8px;
    background: var(--warn-soft);
    color: var(--warn);
    font-size: 12.5px;
  }
  .p-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
  }
  .p-del {
    margin-left: auto;
    color: var(--ink-3);
  }
  @media (hover: hover) and (pointer: fine) {
    .p-del:hover {
      color: var(--danger);
      background: var(--danger-soft);
    }
  }
</style>
