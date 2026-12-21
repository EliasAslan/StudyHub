<script>
  /**
   * "Meine Kalender" like Google Calendar's list: every calendar of the
   * connected account (own, shared, holidays …) with its colour and a tick
   * that shows or hides its events in Study Hub.
   */
  import { calendarBusy, calendarShown, calendarIsShown, setCalendarShown, calendarLinks } from '../services/calendarSync/index.js';
  import Icon from './Icon.svelte';

  /** Show the heading (the side panel has its own layout). */
  export let heading = true;

  $: groups = Object.entries($calendarBusy?.calendars || {})
    .filter(([pid, list]) => $calendarLinks[pid]?.connected && list?.length)
    .map(([pid, list]) => ({
      pid,
      mine: list.filter((c) => c.writable),
      other: list.filter((c) => !c.writable),
    }));
</script>

{#if groups.length}
  <div class="cal-toggles">
    {#each groups as g (g.pid)}
      {#each [{ title: 'Meine Kalender', list: g.mine }, { title: 'Weitere Kalender', list: g.other }] as part (part.title)}
        {#if part.list.length}
          {#if heading}<h3 class="ct-head">{part.title}</h3>{/if}
          <ul class="ct-list" aria-label={part.title}>
            {#each part.list as c (c.id)}
              {@const on = calendarIsShown($calendarShown, g.pid, c)}
              <li>
                <label class="ct-row" title={on ? 'Termine dieses Kalenders ausblenden' : 'Termine dieses Kalenders anzeigen'}>
                  <input type="checkbox" checked={on} on:change={(e) => setCalendarShown(g.pid, c.id, e.currentTarget.checked)} />
                  <span class="ct-box" style:--c={c.color} aria-hidden="true">{#if on}<Icon name="check" size={11} stroke={3} />{/if}</span>
                  <span class="ct-name">{c.name}</span>
                </label>
              </li>
            {/each}
          </ul>
        {/if}
      {/each}
    {/each}
  </div>
{/if}

<style>
  .cal-toggles {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .ct-head {
    margin: 6px 0 2px;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-3);
  }
  .ct-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .ct-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px;
    border-radius: 6px;
    cursor: pointer;
    font-size: var(--text-sm);
  }
  .ct-row:hover {
    background: var(--surface-2);
  }
  .ct-row input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .ct-box {
    width: 16px;
    height: 16px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 4px;
    border: 2px solid var(--c);
    color: #fff;
  }
  .ct-row input:checked + .ct-box {
    background: var(--c);
  }
  .ct-row input:focus-visible + .ct-box {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .ct-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
