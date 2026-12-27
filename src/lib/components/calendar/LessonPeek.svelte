<script>
  /**
   * A lesson in the calendar: when and where, and what belongs to the subject.
   * Open homework ticks off here, the next test is one tap away, and new
   * homework starts with the subject and its next lesson filled in.
   */
  import { createEventDispatcher } from 'svelte';
  import { appState, moduleById, moduleColors, toggleHomework } from '../../stores/app.js';
  import { formatDate, relativeDayLabel, todayKey } from '../../data/dates.js';
  import { nextLessonDateForModule } from '../../data/planning.js';
  import { lessonLabel } from '../../data/schedule.js';
  import { modulePath, navigate } from '../../router.js';
  import { toast } from '../../stores/toast.js';
  import PeekCard from '../PeekCard.svelte';
  import Icon from '../Icon.svelte';

  export let lesson;
  export let date = '';
  export let x = 0;
  export let y = 0;

  const dispatch = createEventDispatcher();
  const close = () => dispatch('close');
  const SHOWN = 4;

  $: mod = lesson.moduleId ? moduleById($appState, lesson.moduleId) : null;
  $: title = lessonLabel($appState, lesson);
  $: color = $moduleColors.get(lesson.moduleId) || 'var(--ink-3)';
  $: homework = mod
    ? ($appState.homework || []).filter((h) => !h.done && h.moduleId === mod.id).sort((a, b) => String(a.dueDate || '9').localeCompare(String(b.dueDate || '9')))
    : [];
  $: exam = mod
    ? ($appState.exams || []).filter((e) => e.moduleId === mod.id && e.date >= todayKey()).sort((a, b) => a.date.localeCompare(b.date))[0]
    : null;
  $: nextDate = mod ? nextLessonDateForModule($appState, mod.id, date) : null;

  function done(hw) {
    toggleHomework(hw.id);
    toast(`«${hw.title}» erledigt`, { action: { label: 'Rückgängig', fn: () => toggleHomework(hw.id) } });
  }
  function go(path) {
    close();
    navigate(path);
  }
  function addHomework() {
    dispatch('homework', { date: nextDate || date, moduleId: mod?.id || '' });
    close();
  }
  function show(kind, id) {
    dispatch('peek', { kind, id, x, y });
    close();
  }
</script>

<PeekCard {x} {y} {color} label={`Lektion ${title}`} on:close={close}>
  <div class="head">
    <span class="kind" style:--c={color}><i aria-hidden="true"></i>Lektion{mod?.code && mod.code !== title ? ` · ${mod.code}` : ''}</span>
    <button class="icon-btn icon-btn-sm" type="button" aria-label="Schliessen" on:click={close}><Icon name="x" size={15} /></button>
  </div>
  <h2>{title}</h2>
  <p class="meta">
    {#if date}<span>{formatDate(date, 'short')}</span>{/if}
    <span class="mono">{lesson.start}–{lesson.end}</span>
    {#if lesson.room}<span class="place"><Icon name="pin" size={12} />{lesson.room}</span>{/if}
    {#if lesson.teacher}<span>{lesson.teacher}</span>{/if}
  </p>

  {#if mod}
    {#if exam}
      <button class="exam" type="button" on:click={() => show('exam', exam.id)}>
        <Icon name="exams" size={15} />
        <span class="t">{exam.title}</span>
        <span class="when">{relativeDayLabel(exam.date) || formatDate(exam.date, 'short')}</span>
      </button>
    {/if}
    {#if homework.length}
      <ul aria-label="Offene Hausaufgaben">
        {#each homework.slice(0, SHOWN) as hw (hw.id)}
          <li>
            <button class="tick" type="button" aria-label={`${hw.title} erledigen`} on:click={() => done(hw)}><Icon name="check" size={12} stroke={2.4} /></button>
            <button class="row" type="button" on:click={() => show('homework', hw.id)}>
              <span class="t">{hw.title}</span>
              {#if hw.dueDate}<span class="when" class:late={hw.dueDate < todayKey()}>{relativeDayLabel(hw.dueDate) || formatDate(hw.dueDate, 'short')}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
      {#if homework.length > SHOWN}
        <button class="more" type="button" on:click={() => go(`${modulePath(mod.id)}/homework`)}>{homework.length - SHOWN} weitere</button>
      {/if}
    {:else}
      <p class="none">Keine offenen Hausaufgaben.</p>
    {/if}
  {/if}

  <div class="actions">
    <button class="btn btn-sm btn-primary" type="button" data-autofocus title={nextDate ? `Fällig zur nächsten Lektion, ${formatDate(nextDate, 'short')}` : undefined} on:click={addHomework}>
      <Icon name="plus" size={14} /> Hausaufgabe
    </button>
    {#if mod}<button class="btn btn-sm" type="button" on:click={() => go(modulePath(mod.id))}>Modul öffnen</button>{/if}
    <button class="btn btn-sm btn-ghost edit" type="button" aria-label="Stundenplan bearbeiten" title="Stundenplan bearbeiten" on:click={() => go('/settings/schedule')}><Icon name="edit" size={14} /></button>
  </div>
</PeekCard>

<style>
  .head,
  .meta,
  .actions,
  li {
    display: flex;
    align-items: center;
  }
  .head {
    justify-content: space-between;
    margin-right: -6px;
  }
  .kind {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .kind i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--c);
  }
  h2 {
    font-size: 1.0625rem;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .meta {
    flex-wrap: wrap;
    gap: 4px 10px;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .place {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  li {
    gap: 8px;
  }
  .tick {
    position: relative;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    flex: none;
    padding: 0;
    border: 1.5px solid var(--rule-strong);
    border-radius: 5px;
    background: var(--surface);
    color: transparent;
    cursor: pointer;
  }
  .tick:hover,
  .tick:focus-visible {
    border-color: var(--accent);
    color: var(--accent-strong);
  }
  .row,
  .exam {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
    min-height: 30px;
    padding: 0 6px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }
  .row:hover {
    background: var(--surface-2);
  }
  .exam {
    flex: none;
    min-height: 34px;
    padding: 0 10px;
    background: var(--danger-soft);
  }
  .exam :global(svg) {
    color: var(--danger);
  }
  .t {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .when {
    flex: none;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .late {
    color: var(--warn);
    font-weight: 600;
  }
  .none {
    color: var(--ink-3);
    font-size: var(--text-sm);
  }
  .more {
    align-self: flex-start;
    padding: 2px 6px;
    border: 0;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .actions {
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
  }
  .edit {
    margin-left: auto;
    color: var(--ink-3);
  }
  @media (pointer: coarse) {
    .row,
    .exam {
      min-height: 44px;
    }
    .tick {
      width: 24px;
      height: 24px;
    }
    .tick::after {
      content: '';
      position: absolute;
      inset: -10px;
    }
  }
</style>
