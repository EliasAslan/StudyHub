<script>
  /**
   * Settings › Stundenplan & Kalender: the planning window used for free
   * time, free days (holidays), and export to other calendars.
   */
  import { appState, updateSettings } from '../stores/app.js';
  import { normalizeFreeDays } from '../data/entities.js';
  import { formatDate, todayKey, addDays } from '../data/dates.js';
  import { downloadIcs } from '../services/calendarExport.js';
  import { toast } from '../stores/toast.js';
  import { calendarPrefs } from '../stores/viewPrefs.js';
  import DatePicker from './DatePicker.svelte';
  import Icon from './Icon.svelte';
  import CalendarConnections from './CalendarConnections.svelte';

  $: settings = $appState.settings || {};
  $: freeDays = settings.freeDays || [];

  let from = '';
  let to = '';
  let label = '';
  let exportRange = '60';
  let exportLessons = false;
  let editingFreeId = null;
  $: today = todayKey();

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
    const end = to || from;
    if (end < from) {
      toast('Das Enddatum muss am oder nach dem Startdatum liegen.');
      return;
    }
    const entry = { id: editingFreeId || `free-${Date.now().toString(36)}`, from, to: end, label: label.trim() };
    const next = editingFreeId
      ? freeDays.map((day) => day.id === editingFreeId ? entry : day)
      : [...freeDays, entry];
    updateSettings({ freeDays: normalizeFreeDays(next) });
    toast(editingFreeId ? 'Ferienzeitraum gespeichert' : entry.label ? `${entry.label} eingetragen` : 'Freie Tage eingetragen');
    resetFreeForm();
  }

  function resetFreeForm() {
    editingFreeId = null;
    from = '';
    to = '';
    label = '';
  }

  function editFree(day) {
    editingFreeId = day.id;
    from = day.from;
    to = day.to;
    label = day.label || '';
  }

  function removeFree(id) {
    const before = freeDays;
    updateSettings({ freeDays: freeDays.filter((d) => d.id !== id) });
    if (editingFreeId === id) resetFreeForm();
    toast('Entfernt', { action: { label: 'Rückgängig', fn: () => updateSettings({ freeDays: before }) } });
  }

  function freeStatus(day) {
    if (today < day.from) return 'upcoming';
    if (today > day.to) return 'past';
    return 'active';
  }

  function freeStatusLabel(day) {
    return { active: 'Aktiv', upcoming: 'Demnächst', past: 'Vergangen' }[freeStatus(day)];
  }

  function exportNow() {
    const start = todayKey();
    downloadIcs($appState, { from: start, to: addDays(start, Number(exportRange)), include: { lessons: exportLessons } });
    toast('Kalenderdatei gespeichert');
  }
</script>

<section class="card section" id="settings-planning" aria-labelledby="planning-title">
  <div class="section-title">
    <h2 id="planning-title">Planungsfenster</h2>
    <span class="hint">für freie Zeit im Wochenplaner</span>
  </div>
  <div class="setting-rows">
    <div class="setting-row">
      <div class="setting-text">
        <label for="day-start">Lernzeit ab</label>
        <p>Früher zählt nicht als freie Zeit.</p>
      </div>
      <input id="day-start" class="input mono time-input" type="time" step="900" value={settings.dayStartsAt || '08:00'} on:change={(e) => setWindow('dayStartsAt', e.target.value)} />
    </div>
    <div class="setting-row">
      <div class="setting-text">
        <label for="day-end">Lernzeit bis</label>
        <p>Danach plant Study Hub nichts mehr ein.</p>
      </div>
      <input id="day-end" class="input mono time-input" type="time" step="900" value={settings.dayEndsAt || '20:00'} on:change={(e) => setWindow('dayEndsAt', e.target.value)} />
    </div>
  </div>
</section>

<section class="card section" id="settings-freedays" aria-labelledby="free-title">
  <div class="section-title">
    <h2 id="free-title">Ferien und Feiertage</h2>
    <span class="hint">Zeiträume ohne Unterricht</span>
  </div>
  {#if freeDays.length}
    <ul class="free-list">
      {#each freeDays as d (d.id)}
        <li>
          <span class="free-when mono">{formatDate(d.from, 'short')}{d.to !== d.from ? ` – ${formatDate(d.to, 'short')}` : ''}</span>
          <span class="free-label">{d.label || 'Frei'}</span>
          <span class="free-status" class:active={freeStatus(d) === 'active'}>{freeStatusLabel(d)}</span>
          <button class="icon-btn" type="button" aria-label={`${d.label || 'Ferienzeitraum'} bearbeiten`} on:click={() => editFree(d)}><Icon name="edit" size={14} /></button>
          <button class="icon-btn" type="button" aria-label={`${d.label || 'Ferienzeitraum'} löschen`} on:click={() => removeFree(d.id)}><Icon name="trash" size={14} /></button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted small">Noch keine freien Tage eingetragen.</p>
  {/if}
  <form class="free-form" on:submit|preventDefault={addFree}>
    {#if editingFreeId}<p class="form-editing">Ferienzeitraum bearbeiten</p>{/if}
    <label class="field"><span>Von</span><DatePicker bind:value={from} /></label>
    <label class="field"><span>Bis</span><DatePicker bind:value={to} /></label>
    <label class="field grow"><span>Bezeichnung</span><input class="input" bind:value={label} placeholder="z. B. Weihnachtsferien" /></label>
    {#if editingFreeId}<button class="btn btn-ghost" type="button" on:click={resetFreeForm}>Abbrechen</button>{/if}
    <button class="btn btn-primary" type="submit" disabled={!from}>{editingFreeId ? 'Speichern' : 'Eintragen'}</button>
  </form>
</section>

<section class="card section" id="settings-calendars" aria-labelledby="calendars-title">
  <div class="section-title">
    <div>
      <h2 id="calendars-title">Kalenderpräferenzen</h2>
      <p class="section-copy">Darstellung und Verbindungen</p>
    </div>
  </div>
  <div class="setting-row">
    <div class="setting-text">
      <strong>Agenda-Ansicht</strong>
      <p>Liste oder kompaktes Raster in der Kalender-Agenda</p>
    </div>
    <select class="select" value={$calendarPrefs.agenda} on:change={(event) => calendarPrefs.update((prefs) => ({ ...prefs, agenda: event.target.value }))}>
      <option value="list">Liste</option>
      <option value="grid">Raster</option>
    </select>
  </div>
  <div class="export">
    <div class="setting-text">
      <strong>Als Datei exportieren</strong>
      <p>Eine .ics-Datei für Google Kalender, Outlook oder Apple Kalender. Erneutes Importieren aktualisiert dieselben Einträge.</p>
    </div>
    <div class="export-row">
      <select class="select" bind:value={exportRange} aria-label="Zeitraum">
        <option value="14">Nächste 2 Wochen</option>
        <option value="60">Nächste 2 Monate</option>
        <option value="180">Nächstes halbes Jahr</option>
      </select>
      <label class="check-row"><input type="checkbox" bind:checked={exportLessons} /> mit Lektionen</label>
      <button class="btn" type="button" on:click={exportNow}><Icon name="download" size={15} /> Exportieren</button>
    </div>
  </div>
  <CalendarConnections />
</section>

<style>
  .section {
    margin-bottom: 0;
    padding: var(--space-4);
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
    padding: 12px 0;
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
    line-height: 1.45;
  }
  .section-title .hint {
    max-width: 45%;
    color: var(--ink-3);
    font-size: var(--text-xs);
    line-height: 1.4;
    text-align: right;
  }
  .time-input {
    width: 120px;
  }
  .free-list {
    list-style: none;
    margin: 0 0 var(--space-3);
    padding: 0;
  }
  .free-list li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 8px 0;
    border-bottom: 1px solid var(--rule);
  }
  .free-list li:last-child {
    border-bottom: 0;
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
  .free-status {
    flex: none;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--surface-3);
    color: var(--ink-3);
    font-size: 10px;
    font-weight: 600;
  }
  .free-status.active {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .free-form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .free-form .btn {
    white-space: nowrap;
  }
  .free-form .field {
    min-width: 150px;
  }
  .free-form .grow {
    flex: 1;
  }
  .form-editing {
    flex-basis: 100%;
    margin: 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .section-copy {
    margin: 3px 0 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .icon-btn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
    transition: color var(--motion-quick), background-color var(--motion-quick);
  }
  .icon-btn:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }
  .export {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-bottom: var(--space-3);
    margin-bottom: var(--space-3);
    border-bottom: 1px solid var(--rule);
  }
  .export-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
</style>
