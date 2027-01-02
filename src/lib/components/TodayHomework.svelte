<script>
  /**
   * Homework on Heute: late, due today, the next days, finished today.
   * Same entries as on the homework page, not a second list to keep up.
   */
  import { onDestroy } from 'svelte';
  import { appState, toggleHomework, updateHomework } from '../stores/app.js';
  import { stampPop } from '../services/motion.js';
  import { now as clockNow } from '../stores/clock.js';
  import { homeworkOverview } from '../data/today.js';
  import { formatMinutes } from '../data/planning.js';
  import { formatDate, relativeDayLabel, todayKey } from '../data/dates.js';
  import { moduleColorMap, moduleColor } from '../data/moduleColors.js';
  import { requestCapture } from '../stores/ui.js';
  import { toast } from '../stores/toast.js';
  import Icon from './Icon.svelte';
  import HomeworkDialog from './HomeworkDialog.svelte';
  import { hapticSuccess, hapticTap, playCompleteChime, spawnCompletionBurst } from '../services/vfx.js';

  /** Plan study time: ({ homeworkId }). */
  export let onPlan = () => {};
  export let limit = 5;
  /** Homework ID currently spotlighted in NowCard — omitted here when other items exist. */
  export let excludeId = null;

  let editing = null;
  let showAll = false;
  let stampCleanup = null;

  onDestroy(() => {
    stampCleanup?.();
  });

  $: nowDate = new Date($clockNow);
  $: view = homeworkOverview($appState, nowDate);
  $: modules = $appState.modules || [];
  $: colors = moduleColorMap(modules);
  $: rawUpcoming = view.next ? [view.next] : view.upcoming;
  $: openVisibleCount = view.overdue.length + view.today.length + rawUpcoming.length;
  $: shouldExclude = !!excludeId && openVisibleCount > 1;
  $: overdueItems = shouldExclude ? view.overdue.filter((h) => h.id !== excludeId) : view.overdue;
  $: todayItems = shouldExclude ? view.today.filter((h) => h.id !== excludeId) : view.today;
  $: upcomingSource = shouldExclude ? rawUpcoming.filter((h) => h.id !== excludeId) : rawUpcoming;
  $: upcoming = view.next ? upcomingSource : showAll ? upcomingSource : upcomingSource.slice(0, limit);
  $: hidden = upcomingSource.length - upcoming.length;
  $: groups = [
    { key: 'overdue', label: 'Überfällig', items: overdueItems },
    { key: 'today', label: 'Heute fällig', items: todayItems },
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

  function toggle(hw, event) {
    if (!hw.done) {
      hapticSuccess();
      playCompleteChime();
      const boxEl = event?.currentTarget?.querySelector?.('.box') || event?.currentTarget;
      if (boxEl) {
        stampCleanup?.();
        stampCleanup = stampPop(boxEl);
      }
      const rect = event?.currentTarget?.getBoundingClientRect?.();
      const c = hw.moduleId ? moduleColor(colors, hw.moduleId) : 'var(--ok)';
      if (rect) spawnCompletionBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, c);
    } else {
      hapticTap(6);
    }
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
            <button class="tick" type="button" aria-pressed={hw.done} aria-label={`${hw.done ? 'Erledigt' : 'Offen'}: ${hw.title}`} on:click={(e) => toggle(hw, e)}>
              <span class="box" aria-hidden="true">{#if hw.done}<Icon name="check" size={12} />{/if}</span>
            </button>
            <button class="main" type="button" on:click={() => (editing = $appState.homework.find((h) => h.id === hw.id))}>
              <span class="title">{#if hw.important}<span class="imp" aria-label="Wichtig"><Icon name="star" size={12} /></span>{/if}{hw.title}</span>
              {#if mod || (hw.estimateMinutes && !hw.done)}
                <span class="meta">
                  {#if mod}<i style:background={moduleColor(colors, mod.id)} aria-hidden="true"></i><span class="mod-name">{mod.code || mod.title}</span>{/if}
                  {#if hw.estimateMinutes && !hw.done}<span class="est">{formatMinutes(hw.estimateMinutes)}{hw.planned ? ' · eingeplant' : ''}</span>{/if}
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
      {#if group.key === 'upcoming' && (hidden > 0 || (showAll && upcomingSource.length > limit))}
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
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .group-act {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    margin-block: -4px;
    border: 0;
    background: none;
    padding: 0 4px;
    border-radius: 6px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .group-act:active {
    transform: scale(0.97);
  }
  :global(:root[data-phone]) .group-act {
    min-height: 44px;
    margin-block: -8px;
    padding: 0 8px;
    color: var(--accent-strong);
  }
  :global(:root[data-phone]) .tick {
    width: 44px;
    height: 44px;
  }
  :global(:root[data-phone]) .today-clear {
    display: none;
  }
  :global(:root[data-phone]) .more,
  :global(:root[data-phone]) .calm button,
  :global(:root[data-phone]) .undated-hint a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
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
    font-variant-numeric: tabular-nums;
  }
  .undated-hint a {
    color: var(--ink-2);
    text-decoration: none;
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
  .done {
    opacity: 0.72;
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
    transition: transform 140ms var(--ease-out);
  }
  .tick:active {
    transform: scale(0.92);
  }
  .box {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 1.5px solid var(--rule-strong);
    border-radius: 6px;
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
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 0.875rem;
    font-weight: 550;
    line-height: 1.35;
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
    min-width: 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
    line-height: 1.5;
    white-space: nowrap;
    overflow: hidden;
  }
  .mod-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta i {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .est {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .meta i ~ .est {
    margin-left: 4px;
  }
  li.done .title {
    color: var(--ink-2);
    font-weight: 450;
    text-decoration: line-through;
    text-decoration-color: var(--ink-3);
  }
  .due {
    flex: none;
    margin-left: 8px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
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
    transition: opacity 140ms var(--ease-out), transform 140ms var(--ease-out);
  }
  .plan:active {
    transform: scale(0.97);
  }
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
    transition: transform 140ms var(--ease-out), opacity 140ms var(--ease-out);
  }
  .more:active,
  .calm button:active {
    transform: scale(0.97);
  }
  .calm {
    margin: 0;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .calm button {
    margin-left: 6px;
  }
  @media (hover: hover) and (pointer: fine) {
    .group-act:hover {
      color: var(--ink);
      background: var(--surface-2);
    }
    .undated-hint a:hover {
      color: var(--ink);
      text-decoration: underline;
    }
    li:hover {
      background: var(--surface-soft);
    }
    .tick:hover .box {
      border-color: var(--accent);
    }
    li:hover .plan {
      opacity: 1;
    }
    .more:hover,
    .calm button:hover {
      text-decoration: underline;
    }
  }
  @media (hover: none) {
    .plan {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .group-act,
    .tick,
    .plan,
    .more,
    .calm button {
      transition: none;
    }
    .group-act:active,
    .tick:active,
    .plan:active,
    .more:active,
    .calm button:active {
      transform: none;
    }
  }
</style>
