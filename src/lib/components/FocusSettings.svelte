<script>
  /**
   * The focus timer's settings: one list for the Focus page and the settings
   * page, in three groups, so a value never lives in two differently worded
   * places. Stored by the timer engine on this device.
   */
  import { onMount } from 'svelte';
  import {
    getPomodoroPrefs,
    updatePomodoroPrefs,
    subscribePomodoro,
    notificationStatus,
    requestNotificationPermission,
  } from '../services/pomodoroEngine.js';
  import { normalizeCycle } from '../services/pomodoro.js';
  import { toast } from '../stores/toast.js';

  /** The Focus page picks the round length above the start button already. */
  export let showRound = true;

  const uid = `fs-${Math.random().toString(36).slice(2, 7)}`;
  const ROUNDS = [15, 25, 30, 45, 50, 60];
  const SHORT = [3, 5, 7, 10, 15];
  const LONG = [10, 15, 20, 25, 30, 45];
  const LOOKS = [
    { id: 'ring', label: 'Ring' },
    { id: 'digits', label: 'Grosse Ziffern' },
    { id: 'calm', label: 'Ruhige Fläche' },
  ];

  let prefs = getPomodoroPrefs();
  let notify = 'default';
  $: cycle = normalizeCycle(prefs);

  onMount(() => {
    notify = notificationStatus();
    return subscribePomodoro((detail) => {
      if (detail.prefs) prefs = detail.prefs;
    });
  });

  function set(patch) {
    prefs = updatePomodoroPrefs(patch);
  }

  /** A length chosen elsewhere (e.g. 40) stays selectable. */
  function choices(list, current) {
    return [...new Set([...list, current])].sort((a, b) => a - b);
  }

  async function askNotify() {
    try {
      notify = await requestNotificationPermission();
    } catch {
      notify = notificationStatus();
    }
    if (notify === 'granted') toast('Benachrichtigungen aktiv');
    else if (notify === 'denied') toast('Benachrichtigungen blockiert');
  }
</script>

<div class="groups">
  <section aria-labelledby="{uid}-rhythm">
    <h3 id="{uid}-rhythm">Rhythmus</h3>
    {#if showRound}
      <div class="setting-row">
        <span class="setting-text"><strong id="{uid}-round">Länge einer Runde</strong><span>Gilt auch für die Desktop-App</span></span>
        <div class="chip-row" role="group" aria-labelledby="{uid}-round">
          {#each choices(ROUNDS, cycle.workMinutes) as m (m)}
            <button class="chip" type="button" aria-pressed={cycle.workMinutes === m} on:click={() => set({ workMinutes: m })}>{m}</button>
          {/each}
        </div>
      </div>
    {/if}
    <div class="setting-row">
      <span class="setting-text"><strong>Pausen</strong><span>Kurz nach jeder Runde, lang nach mehreren</span></span>
      <div class="selects">
        <label><span>Kurz</span>
          <select class="select" aria-label="Kurze Pause" value={cycle.shortBreakMinutes} on:change={(e) => set({ shortBreakMinutes: Number(e.currentTarget.value) })}>
            {#each choices(SHORT, cycle.shortBreakMinutes) as m (m)}<option value={m}>{m} Min</option>{/each}
          </select>
        </label>
        <label><span>Lang</span>
          <select class="select" aria-label="Lange Pause" value={cycle.longBreakMinutes} on:change={(e) => set({ longBreakMinutes: Number(e.currentTarget.value) })}>
            {#each choices(LONG, cycle.longBreakMinutes) as m (m)}<option value={m}>{m} Min</option>{/each}
          </select>
        </label>
        <label><span>Lang nach</span>
          <select class="select" aria-label="Lange Pause nach" value={prefs.longBreakEvery || 4} on:change={(e) => set({ longBreakEvery: Number(e.currentTarget.value) })}>
            {#each [2, 3, 4, 5, 6] as n (n)}<option value={n}>{n} Runden</option>{/each}
          </select>
        </label>
      </div>
    </div>
  </section>

  <section aria-labelledby="{uid}-flow">
    <h3 id="{uid}-flow">Ablauf</h3>
    <label class="setting-row">
      <span class="setting-text"><strong>Pause automatisch starten</strong><span>5 Sekunden nach der Runde, abbrechbar</span></span>
      <input class="switch" type="checkbox" checked={prefs.autoStartBreak === true} on:change={(e) => set({ autoStartBreak: e.currentTarget.checked })} />
    </label>
    <label class="setting-row">
      <span class="setting-text"><strong>Nach der Pause weiter</strong><span>Die nächste Runde startet von selbst</span></span>
      <input class="switch" type="checkbox" checked={prefs.autoStartWork === true} on:change={(e) => set({ autoStartWork: e.currentTarget.checked })} />
    </label>
  </section>

  <section aria-labelledby="{uid}-look">
    <h3 id="{uid}-look">Hinweise und Anzeige</h3>
    <label class="setting-row">
      <span class="setting-text"><strong>Ton am Ende</strong><span>Ein kurzer Klang nach Runde und Pause</span></span>
      <input class="switch" type="checkbox" checked={prefs.sound !== false} on:change={(e) => set({ sound: e.currentTarget.checked })} />
    </label>
    <div class="setting-row">
      <span class="setting-text"><strong>Browser-Benachrichtigungen</strong><span>Melden das Ende auch in einem anderen Tab</span></span>
      {#if notify === 'granted'}
        <span class="badge">aktiv</span>
      {:else if notify === 'denied'}
        <span class="badge">im Browser blockiert</span>
      {:else if notify === 'unsupported'}
        <span class="badge">nicht verfügbar</span>
      {:else}
        <button class="btn btn-sm" type="button" on:click={askNotify}>Erlauben</button>
      {/if}
    </div>
    <div class="setting-row">
      <span class="setting-text"><strong id="{uid}-timer">Aussehen des Timers</strong></span>
      <div class="chip-row" role="group" aria-labelledby="{uid}-timer">
        {#each LOOKS as look (look.id)}
          <button class="chip" type="button" aria-pressed={(prefs.timerTheme || 'ring') === look.id} on:click={() => set({ timerTheme: look.id })}>{look.label}</button>
        {/each}
      </div>
    </div>
    <label class="setting-row">
      <span class="setting-text"><strong>Verlauf anzeigen</strong><span>Statistik der letzten Tage auf der Fokus-Seite</span></span>
      <input class="switch" type="checkbox" checked={prefs.showStatistics !== false} on:change={(e) => set({ showStatistics: e.currentTarget.checked })} />
    </label>
  </section>
</div>

<style>
  .groups {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  h3 {
    margin: 0 0 2px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  h3 + .setting-row {
    border-top: 0;
  }
  .selects {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .selects label {
    display: grid;
    gap: 3px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .selects .select {
    width: auto;
    min-width: 96px;
  }
  .setting-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    min-height: 52px;
    padding: 10px 0;
    border-top: 1px solid var(--rule);
  }
  label.setting-row {
    cursor: pointer;
  }
  .setting-text {
    display: flex;
    flex: 1 1 240px;
    flex-direction: column;
    min-width: 0;
  }
  .setting-text strong {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .setting-text span {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .chip-row .chip {
    min-width: 40px;
    justify-content: center;
    font-variant-numeric: tabular-nums;
  }
  input.switch {
    position: relative;
    flex: none;
    width: 34px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--rule-strong);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    appearance: none;
    cursor: pointer;
    transition: background var(--motion), border-color var(--motion);
  }
  input.switch::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ink-3);
    transition: transform var(--motion), background var(--motion);
  }
  input.switch:checked {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  input.switch:checked::before {
    background: var(--accent);
    transform: translateX(14px);
  }
  input.switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    input.switch,
    input.switch::before {
      transition: none;
    }
  }
</style>
