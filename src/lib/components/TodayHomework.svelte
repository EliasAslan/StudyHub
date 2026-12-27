<script>
  /**
   * Homework on Heute: late, due today, the next days, finished today.
   * Same entries as on the homework page, not a second list to keep up.
   */
  import { appState, toggleHomework, updateHomework } from '../stores/app.js';
  import { now as clockNow } from '../stores/clock.js';
  import { homeworkOverview } from '../data/today.js';
  import { formatMinutes } from '../data/planning.js';
  import { formatDate, relativeDayLabel, todayKey } from '../data/dates.js';
  import { moduleColorMap, moduleColor } from '../data/moduleColors.js';
  import { requestCapture } from '../stores/ui.js';
  import { toast } from '../stores/toast.js';
  import Icon from './Icon.svelte';
  import HomeworkDialog from './HomeworkDialog.svelte';

  /** Plan study time: ({ homeworkId }). */
  export let onPlan = () => {};
  export let limit = 5;

  let editing = null;
  let showAll = false;

  $: nowDate = new Date($clockNow);
  $: view = homeworkOverview($appState, nowDate);
  $: modules = $appState.modules || [];
  $: colors = moduleColorMap(modules);
  $: upcoming = view.next ? [view.next] : showAll ? view.upcoming : view.upcoming.slice(0, limit);
  $: hidden = view.upcoming.length - upcoming.length;
  $: groups = [
    { key: 'overdue', label: 'Überfällig', items: view.overdue },
    { key: 'today', label: 'Heute fällig', items: view.today },
    { key: 'upcoming', label: view.next ? 'Als Nächstes' : 'Nächste Tage', items: upcoming },
    { key: 'done', label: 'Heute erledigt', items: view.done },
  ].filter((g) => g.items.length);

  function dueText(hw, group) {
    if (group === 'done' || group === 'today') return '';
    const rel = relativeDayLabel(hw.dueDate, nowDate);
    if (group === 'overdue' || rel === 'Morgen') return rel || formatDate(hw.dueDate, 'short');
    return formatDate(hw.dueDate, 'short');
  }

  function overdueToToday() {
    const today = todayKey(nowDate);
    const prev = view.overdue.map((h) => ({ id: h.id, dueDate: h.dueDate }));
    for (const h of prev) updateHomework(h.id, { dueDate: today });
    toast(`${prev.length} auf heute gelegt`, {
      action: {
        label: 'Rückgängig',
        fn: () => {
          for (const h of prev) updateHomework(h.id, { dueDate: h.dueDate });
        },
      },
    });
  }

  function toggle(hw) {
    toggleHomework(hw.id);
    if (!hw.done) toast('Hausaufgabe erledigt', { action: { label: 'Rückgängig', fn: () => toggleHomework(hw.id) } });
  }
</script>

<div class="today-hw">
  {#if view.overdue.length === 0 && view.today.length === 0 && view.done.length > 0 && view.upcoming.length > 0}
    <p class="today-clear">Heute alles erledigt</p>
  {/if}

  {#each groups as group (group.key)}
    <section class="group {group.key}" aria-labelledby="thw-{group.key}">
      <div class="group-top">
        <h3 id="thw-{group.key}">{group.label}{#if group.key === 'overdue' || group.key === 'today' || group.key === 'done'}<span>{group.items.length}</span>{/if}</h3>
        {#if group.key === 'overdue'}
          <button class="group-act" type="button" on:click={overdueToToday}>Auf heute legen</button>
        {/if}
      </div>
      <ul>
        {#each group.items as hw (hw.id)}
          {@const mod = modules.find((m) => m.id === hw.moduleId)}
          <li class:done={hw.done}>
            <button class="tick" type="button" aria-pressed={hw.done} aria-label={`${hw.done ? 'Erledigt' : 'Offen'}: ${hw.title}`} on:click={() => toggle(hw)}>
              <span class="box" aria-hidden="true">{#if hw.done}<Icon name="check" size={12} />{/if}</span>
            </button>
            <button class="main" type="button" on:click={() => (editing = $appState.homework.find((h) => h.id === hw.id))}>
              <span class="title">{#if hw.important}<span class="imp" aria-label="Wichtig"><Icon name="star" size={12} /></span>{/if}{hw.title}</span>
              {#if mod || (hw.estimateMinutes && !hw.done)}
                <span class="meta">
                  {#if mod}<i style:background={moduleColor(colors, mod.id)} aria-hidden="true"></i>{mod.title}{/if}
                  {#if hw.estimateMinutes && !hw.done}<span class="est">≈ {formatMinutes(hw.estimateMinutes)}{hw.planned ? ', eingeplant' : ''}</span>{/if}
                </span>
              {/if}
            </button>
            {#if !hw.done && !hw.planned}
              <button class="plan" type="button" aria-label={`Lernzeit planen: ${hw.title}`} on:click={() => onPlan({ homeworkId: hw.id })}>Planen</button>
            {/if}
            {#if dueText(hw, group.key)}<span class="due">{dueText(hw, group.key)}</span>{/if}
          </li>
        {/each}
      </ul>
      {#if group.key === 'upcoming' && (hidden > 0 || (showAll && view.upcoming.length > limit))}
        <button class="more" type="button" on:click={() => (showAll = !showAll)}>
          {showAll ? 'Weniger zeigen' : `${hidden} weitere zeigen`}
        </button>
      {/if}
    </section>
  {/each}

  {#if !groups.some((g) => g.key !== 'done')}
    <p class="calm">
      {view.undatedCount ? `Nichts mit Datum offen. ${view.undatedCount} ohne Datum im Eingang.` : 'Keine Hausaufgaben offen.'}
      <button type="button" on:click={() => requestCapture('homework')}>Hausaufgabe erfassen</button>
    </p>
  {:else if view.undatedCount > 0}
    <p class="undated-hint">
      <a href="#/homework">{view.undatedCount} ohne Datum im Eingang</a>
    </p>
  {/if}
</div>

{#if editing}
  <HomeworkDialog open homework={editing} on:close={() => (editing = null)} />
{/if}

<style>
  .group-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .group-act {
    border: 0;
    background: none;
    padding: 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: color var(--motion-quick);
  }
  .group-act:hover {
    color: var(--ink);
  }
  .today-clear {
    margin: 0;
    padding: 8px 12px;
    border-radius: var(--radius-2);
    background: var(--ok-soft);
    color: var(--ok);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .undated-hint {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .undated-hint a {
    color: var(--ink-2);
    text-decoration: none;
  }
  .undated-hint a:hover {
    color: var(--ink);
    text-decoration: underline;
  }
  .today-hw {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 2px;
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--ink-2);
  }
  h3 span {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .overdue h3 {
    color: var(--warn);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 48px;
    margin: 0 -8px;
    padding-right: 8px;
    border-radius: var(--radius-medium);
  }
  li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 44px;
    right: 8px;
    border-top: 1px solid var(--rule-soft);
  }
  li:hover {
    background: var(--surface-soft);
  }
  .tick {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent-ink);
    cursor: pointer;
  }
  .box {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 1.5px solid var(--rule-strong);
    border-radius: 6px;
    transition: border-color var(--motion), background var(--motion);
  }
  .tick:hover .box {
    border-color: var(--accent);
  }
  .overdue .box {
    border-color: color-mix(in srgb, var(--warn) 60%, transparent);
  }
  .done .box {
    border-color: var(--accent);
    background: var(--accent);
  }
  .main {
    flex: 1;
    min-width: 0;
    padding: 6px 4px 6px 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .title {
    display: block;
    overflow: hidden;
    font-size: 0.875rem;
    font-weight: 550;
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .imp {
    display: inline-flex;
    margin-right: 5px;
    color: var(--warn);
    vertical-align: -1px;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    line-height: 1.5;
    white-space: nowrap;
    overflow: hidden;
  }
  .meta i {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .est {
    font-variant-numeric: tabular-nums;
  }
  .meta i ~ .est {
    margin-left: 6px;
  }
  li.done .title {
    color: var(--ink-2);
    font-weight: 450;
    text-decoration: line-through;
    text-decoration-color: var(--ink-3);
  }
  .due {
    flex: none;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .overdue .due {
    color: var(--warn);
    font-weight: 600;
  }
  .plan {
    flex: none;
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--rule-strong);
    border-radius: 7px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    cursor: pointer;
    opacity: 0;
    margin-right: 8px;
    transition: opacity var(--motion);
  }
  li:hover .plan,
  li:focus-within .plan {
    opacity: 1;
  }
  .more,
  .calm button {
    padding: 6px 0;
    border: 0;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 550;
    cursor: pointer;
  }
  .more:hover,
  .calm button:hover {
    text-decoration: underline;
  }
  .calm {
    margin: 0;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .calm button {
    margin-left: 6px;
  }
  @media (hover: none) {
    .plan {
      display: none;
    }
  }
</style>
