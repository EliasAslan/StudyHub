<script>
  /**
   * Settings › Stundenplan & Kalender: the planning window used for free
   * time, free days (holidays), and export to other calendars.
   */
  import TimeField from './TimeField.svelte';
  import { appState, updateSettings } from '../stores/app.js';
  import { normalizeFreeDays } from '../data/entities.js';
  import { formatDate, todayKey, addDays } from '../data/dates.js';
  import { downloadIcs } from '../services/calendarExport.js';
  import { toast } from '../stores/toast.js';
  import DatePicker from './DatePicker.svelte';
  import Icon from './Icon.svelte';
  import CalendarConnections from './CalendarConnections.svelte';

  /** 'all' | 'planning' | 'calendars' */
  export let mode = 'all';

  $: settings = $appState.settings || {};
  $: freeDays = settings.freeDays || [];

  let from = '';
  let to = '';
  let label = '';
  // Export range: a preset counted from today, or a free from–to range.
  const EXPORT_PRESETS = [
    { value: '1', label: '1 Tag' },
    { value: '7', label: '1 Woche' },
    { value: '30', label: '1 Monat' },
    { value: '182', label: 'Halbes Jahr' },
    { value: '365', label: '1 Jahr' },
    { value: 'custom', label: 'Eigener Zeitraum …' },
  ];
  let exportRange = '30';
  let exportFrom = '';
  let exportTo = '';
  let exportLessons = false;

  $: if (exportRange === 'custom' && !exportFrom) {
    exportFrom = todayKey();
    exportTo = exportTo || addDays(exportFrom, 13);
  }
  $: customInvalid = exportRange === 'custom' && (!exportFrom || !exportTo || exportTo < exportFrom);

  function setWindow(key, value) {
    if (!/^\d{2}:\d{2}$/.test(value)) return;
    const next = { dayStartsAt: settings.dayStartsAt, dayEndsAt: settings.dayEndsAt, [key]: value };
    if (next.dayEndsAt <= next.dayStartsAt) {
      toast('Das Ende muss nach dem Beginn liegen.');
      return;
    }
    updateSettings({ [key]: value });
  }

  function addFree() {
    if (!from) return;
    const entry = { id: `free-${Date.now().toString(36)}`, from, to: to || from, label: label.trim() };
    updateSettings({ freeDays: normalizeFreeDays([...freeDays, entry]) });
    toast(entry.label ? `${entry.label} eingetragen` : 'Freie Tage eingetragen');
    from = '';
    to = '';
    label = '';
  }

  function removeFree(id) {
    const before = freeDays;
    updateSettings({ freeDays: freeDays.filter((d) => d.id !== id) });
    toast('Entfernt', { action: { label: 'Rückgängig', fn: () => updateSettings({ freeDays: before }) } });
  }

  function exportNow() {
    let range;
    if (exportRange === 'custom') {
      if (customInvalid) return toast('Das Ende muss am oder nach dem Beginn liegen.');
      range = { from: exportFrom, to: exportTo };
    } else {
      const start = todayKey();
      // Inclusive: "1 Tag" is only today, "1 Woche" today plus six days.
      range = { from: start, to: addDays(start, Number(exportRange) - 1) };
    }
    downloadIcs($appState, { ...range, include: { lessons: exportLessons } });
    toast('Kalenderdatei gespeichert');
  }
</script>

{#if mode !== 'calendars'}
<section class="card section" id="settings-planning" aria-labelledby="planning-title">
  <div class="section-title">
    <h2 id="planning-title">Planung</h2>
    <span class="hint">für freie Zeit im Wochenplaner</span>
  </div>
  <div class="setting-rows">
    <div class="setting-row">
      <div class="setting-text">
        <label for="day-start">Lernzeit ab</label>
        <p>Früher zählt nicht als freie Zeit.</p>
      </div>
      <span class="time-input"><TimeField id="day-start" value={settings.dayStartsAt || '08:00'} on:change={(e) => setWindow('dayStartsAt', e.detail)} /></span>
    </div>
    <div class="setting-row">
      <div class="setting-text">
        <label for="day-end">Lernzeit bis</label>
        <p>Danach plant Study Hub nichts mehr ein.</p>
      </div>
      <span class="time-input"><TimeField id="day-end" value={settings.dayEndsAt || '20:00'} on:change={(e) => setWindow('dayEndsAt', e.detail)} /></span>
    </div>
  </div>
</section>

<section class="card section" id="settings-freedays" aria-labelledby="free-title">
  <div class="section-title">
    <h2 id="free-title">Ferien und freie Tage</h2>
    <span class="hint">an diesen Tagen fällt der Unterricht weg</span>
  </div>
  {#if freeDays.length}
    <ul class="free-list">
      {#each freeDays as d (d.id)}
        <li>
          <span class="free-when mono">{formatDate(d.from, 'short')}{d.to !== d.from ? ` – ${formatDate(d.to, 'short')}` : ''}</span>
          <span class="free-label">{d.label || 'Frei'}</span>
          <button class="icon-btn icon-btn-danger" type="button" aria-label={`${d.label || 'Freie Tage'} entfernen`} on:click={() => removeFree(d.id)}><Icon name="trash" size={14} /></button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted small">Noch keine freien Tage eingetragen.</p>
  {/if}
  <form class="free-form" on:submit|preventDefault={addFree}>
    <label class="field"><span>Von</span><DatePicker bind:value={from} /></label>
    <label class="field"><span>Bis</span><DatePicker bind:value={to} /></label>
    <label class="field grow"><span>Bezeichnung</span><input class="input" bind:value={label} placeholder="z. B. Weihnachtsferien" /></label>
    <button class="btn btn-primary" type="submit" disabled={!from}>Eintragen</button>
  </form>
</section>
{/if}

{#if mode !== 'planning'}
<section class="card section" id="settings-calendars" aria-labelledby="calendars-title">
  <div class="section-title">
    <h2 id="calendars-title">Kalender verbinden</h2>
    <span class="hint">Google Kalender und Outlook</span>
  </div>
  <CalendarConnections />
  <div class="export">
    <span class="export-icon" aria-hidden="true"><Icon name="download" size={16} /></span>
    <div class="setting-text">
      <strong>Oder als Datei</strong>
      <p>Eine .ics-Datei für Google, Outlook oder Apple Kalender. Erneut importiert, aktualisiert sie dieselben Einträge.</p>
    </div>
    <div class="export-row">
      <select class="select" bind:value={exportRange} aria-label="Zeitraum">
        {#each EXPORT_PRESETS as p (p.value)}<option value={p.value}>{p.label}</option>{/each}
      </select>
      <label class="check-row"><input type="checkbox" bind:checked={exportLessons} /> mit Lektionen</label>
      <button class="btn" type="button" on:click={exportNow} disabled={customInvalid}>Exportieren</button>
    </div>
    {#if exportRange === 'custom'}
      <div class="export-custom">
        <label class="field"><span>Von</span><DatePicker bind:value={exportFrom} /></label>
        <label class="field"><span>Bis</span><DatePicker bind:value={exportTo} /></label>
        {#if customInvalid}<p class="custom-error">Das Ende muss am oder nach dem Beginn liegen.</p>{/if}
      </div>
    {/if}
  </div>
</section>
{/if}

<style>
  /* Same card layout as the other settings sections. */
  .section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    margin-bottom: var(--space-4);
    scroll-margin-top: 110px;
  }
  .section-title {
    display: flex;
    flex-wrap: wrap;
    margin-bottom: 2px;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-1) var(--space-3);
  }
  .section-title h2 {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .hint {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .muted.small {
    margin: 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .free-form .field > span {
    font-size: var(--text-xs);
  }
  .setting-rows {
    display: flex;
    flex-direction: column;
  }
  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    padding: 10px 0;
    border-top: 1px solid var(--rule);
  }
  .setting-row:first-child {
    border-top: 0;
  }
  .setting-text label,
  .setting-text strong {
    font-weight: 600;
    font-size: var(--text-sm);
  }
  .setting-text p {
    margin: 2px 0 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .time-input {
    width: 120px;
  }
  .free-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .free-list li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 6px 0;
    border-bottom: 1px solid var(--rule);
  }
  .free-when {
    font-size: var(--text-xs);
    color: var(--ink-2);
    min-width: 170px;
  }
  .free-label {
    flex: 1;
    font-size: var(--text-sm);
  }
  .free-form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .free-form .field {
    min-width: 150px;
  }
  .free-form .grow {
    flex: 1;
  }
  .free-form .btn {
    min-height: 40px;
  }
  .export {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px dashed var(--rule-strong);
    border-radius: var(--radius-3, 14px);
  }
  .export-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 9px;
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .export .setting-text {
    flex: 1;
    min-width: 220px;
  }
  .export-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .export-custom {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
    flex-basis: 100%;
  }
  .export-custom .field {
    min-width: 150px;
  }
  .export-custom .field > span {
    font-size: var(--text-xs);
  }
  .custom-error {
    flex-basis: 100%;
    margin: 0;
    color: var(--danger);
    font-size: var(--text-xs);
  }
  .export-row .select {
    width: auto;
    min-height: 36px;
    padding-block: 4px;
  }
  .check-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    font-size: var(--text-sm);
    color: var(--ink-2);
    cursor: pointer;
    user-select: none;
  }
  .check-row input {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }
</style>
