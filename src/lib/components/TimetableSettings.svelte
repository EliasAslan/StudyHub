<script>
  import { appState, createTimetablePeriod, updateTimetablePeriod, deleteTimetablePeriod } from '../stores/app.js';
  import { overlappingTimetablePeriods, timetablePeriodForDate } from '../data/timetable.js';
  import { lessonConflicts, lessonDuration, lessonLabel, sortedLessons } from '../data/schedule.js';
  import { formatDate, todayKey, WEEKDAYS } from '../data/dates.js';
  import { toast } from '../stores/toast.js';
  import Icon from './Icon.svelte';
  import DatePicker from './DatePicker.svelte';

  const DURATION_PRESETS = [45, 60, 90];
  const makeId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const copyLessons = (lessons) => (lessons || []).map((lesson) => ({
    ...lesson,
    id: makeId('lesson'),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }));

  let selectedPeriodId = '';
  let periodFormOpen = false;
  let periodEditingId = null;
  let periodName = '';
  let periodStart = '';
  let periodEnd = '';
  let periodLessons = [];
  let lessonFormOpen = false;
  let lessonEditingId = null;
  let lessonDay = 1;
  let lessonStart = '08:00';
  let lessonEnd = '09:00';
  let lessonModule = '';
  let lessonLabelText = '';
  let lessonTeacher = '';
  let lessonRoom = '';
  let pendingDelete = null;

  $: state = $appState;
  $: periods = state.timetablePeriods || [];
  $: modules = state.modules || [];
  $: today = todayKey();
  $: activePeriod = timetablePeriodForDate(periods, today);
  $: if (periods.length && !periods.some((period) => period.id === selectedPeriodId)) {
    selectedPeriodId = activePeriod?.id || periods[0].id;
  }
  $: selectedPeriod = periods.find((period) => period.id === selectedPeriodId) || null;
  $: lessons = selectedPeriod
    ? sortedLessons({ ...state, timetablePeriods: [], lessons: selectedPeriod.lessons }, today)
    : [];
  $: lessonGroups = WEEKDAYS.map((day) => ({
    ...day,
    lessons: lessons.filter((lesson) => lesson.dayOfWeek === day.value),
  }));
  $: lessonMinutes = lessonDuration({ start: lessonStart, end: lessonEnd });
  $: lessonConflictsForForm = lessonConflicts(
    selectedPeriod?.lessons || [],
    { dayOfWeek: Number(lessonDay), start: lessonStart, end: lessonEnd },
    lessonEditingId,
  );
  $: periodConflicts = periodStart && periodEnd
    ? overlappingTimetablePeriods(periods, { startDate: periodStart, endDate: periodEnd }, periodEditingId)
    : [];

  function periodStatus(period) {
    if (today < period.startDate) return 'upcoming';
    if (today > period.endDate) return 'past';
    return 'active';
  }

  function periodStatusLabel(period) {
    return { active: 'Aktuell', upcoming: 'Demnächst', past: 'Vergangen' }[periodStatus(period)];
  }

  function beginNewPeriod(source = null) {
    periodEditingId = null;
    periodName = '';
    periodStart = '';
    periodEnd = '';
    periodLessons = copyLessons(source?.lessons || (!periods.length ? state.lessons : []));
    periodFormOpen = true;
    pendingDelete = null;
  }

  function beginEditPeriod(period) {
    selectedPeriodId = period.id;
    periodEditingId = period.id;
    periodName = period.name;
    periodStart = period.startDate;
    periodEnd = period.endDate;
    periodLessons = period.lessons.map((lesson) => ({ ...lesson }));
    periodFormOpen = true;
    pendingDelete = null;
  }

  function closePeriodForm() {
    periodFormOpen = false;
    periodEditingId = null;
    periodLessons = [];
  }

  function savePeriod() {
    if (!periodName.trim() || !periodStart || !periodEnd || periodStart > periodEnd) {
      toast('Name und ein gültiger Zeitraum sind erforderlich.');
      return;
    }
    if (periodConflicts.length) {
      toast('Dieser Zeitraum überschneidet sich mit einem bestehenden Stundenplan.');
      return;
    }
    const now = Date.now();
    const values = {
      name: periodName.trim(),
      startDate: periodStart,
      endDate: periodEnd,
      lessons: periodLessons,
      updatedAt: now,
    };
    if (periodEditingId) {
      updateTimetablePeriod(periodEditingId, values);
      selectedPeriodId = periodEditingId;
      toast('Zeitraum gespeichert');
    } else {
      const created = createTimetablePeriod(values);
      selectedPeriodId = created.id;
      toast('Zeitraum erstellt');
    }
    closePeriodForm();
  }

  function confirmDeletePeriod(period) {
    pendingDelete = period;
    periodFormOpen = false;
  }

  function removePeriod() {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    const remaining = periods.filter((period) => period.id !== id);
    const fallback = remaining.find((period) => today >= period.startDate && today <= period.endDate) || remaining[0];
    deleteTimetablePeriod(id);
    pendingDelete = null;
    selectedPeriodId = fallback?.id || '';
    toast('Zeitraum gelöscht');
  }

  function startLesson(day = 1) {
    lessonEditingId = null;
    lessonDay = day;
    const currentDay = selectedPeriod?.lessons.filter((lesson) => lesson.dayOfWeek === day) || [];
    lessonStart = currentDay[currentDay.length - 1]?.end || '08:00';
    lessonEnd = shiftTime(lessonStart, 60);
    lessonModule = '';
    lessonLabelText = '';
    lessonTeacher = '';
    lessonRoom = '';
    lessonFormOpen = true;
  }

  function editLesson(lesson) {
    lessonEditingId = lesson.id;
    lessonDay = lesson.dayOfWeek;
    lessonStart = lesson.start;
    lessonEnd = lesson.end;
    lessonModule = lesson.moduleId || '';
    lessonLabelText = lesson.label || '';
    lessonTeacher = lesson.teacher || '';
    lessonRoom = lesson.room || '';
    lessonFormOpen = true;
  }

  function shiftTime(value, minutes) {
    const [hours, mins] = String(value || '08:00').split(':').map(Number);
    const total = Math.min((hours || 0) * 60 + (mins || 0) + minutes, 23 * 60 + 59);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function setLessonDuration(minutes) {
    lessonEnd = shiftTime(lessonStart, minutes);
  }

  function saveLesson() {
    if (!selectedPeriod) return;
    if (lessonEnd <= lessonStart) {
      toast('Das Ende muss nach dem Start liegen.');
      return;
    }
    if (!lessonModule && !lessonLabelText.trim()) {
      toast('Bitte ein Modul oder eine Bezeichnung angeben.');
      return;
    }
    const now = Date.now();
    const wasEditing = !!lessonEditingId;
    const payload = {
      id: lessonEditingId || makeId('lesson'),
      dayOfWeek: Number(lessonDay),
      start: lessonStart,
      end: lessonEnd,
      moduleId: lessonModule || null,
      label: lessonLabelText.trim(),
      teacher: lessonTeacher.trim(),
      room: lessonRoom.trim(),
      createdAt: selectedPeriod.lessons.find((lesson) => lesson.id === lessonEditingId)?.createdAt || now,
      updatedAt: now,
    };
    const nextLessons = lessonEditingId
      ? selectedPeriod.lessons.map((lesson) => lesson.id === lessonEditingId ? payload : lesson)
      : [...selectedPeriod.lessons, payload];
    updateTimetablePeriod(selectedPeriod.id, { lessons: nextLessons });
    lessonFormOpen = false;
    lessonEditingId = null;
    toast(wasEditing ? 'Lektion gespeichert' : 'Lektion hinzugefügt');
  }

  function removeLesson(lesson) {
    if (!selectedPeriod) return;
    updateTimetablePeriod(selectedPeriod.id, {
      lessons: selectedPeriod.lessons.filter((entry) => entry.id !== lesson.id),
    });
    if (lessonEditingId === lesson.id) lessonFormOpen = false;
    toast('Lektion gelöscht');
  }

</script>

<section class="card section" id="settings-schedule" aria-labelledby="schedule-periods-title">
  <div class="section-title">
    <div>
      <h2 id="schedule-periods-title">Stundenplan-Zeiträume</h2>
      <p class="section-copy">Jeder Zeitraum hat einen eigenen Wochenplan. Vergangene Pläne bleiben für ihre Daten erhalten.</p>
    </div>
    <button class="btn btn-sm" type="button" on:click={() => beginNewPeriod()}>
      <Icon name="plus" size={14} /> Neuer Zeitraum
    </button>
  </div>

  {#if !periods.length}
    <div class="notice">
      <strong>Dein bisheriger Stundenplan bleibt aktiv.</strong>
      <span>Wenn du den ersten Zeitraum anlegst, kannst du deine bisherigen Lektionen direkt übernehmen.</span>
    </div>
  {:else}
    <ul class="period-list">
      {#each periods as period (period.id)}
        <li class:chosen={selectedPeriodId === period.id} class:overlap={overlappingTimetablePeriods(periods, period).length > 1}>
          <button class="period-main" type="button" on:click={() => { selectedPeriodId = period.id; pendingDelete = null; }}>
            <span class="period-topline">
              <strong>{period.name}</strong>
              <span class="status" class:active={periodStatus(period) === 'active'}>{periodStatusLabel(period)}</span>
            </span>
            <span class="period-dates">{formatDate(period.startDate, 'short')} – {formatDate(period.endDate, 'short')}</span>
            <span class="period-count">{period.lessons.length} {period.lessons.length === 1 ? 'Lektion' : 'Lektionen'} pro Woche</span>
          </button>
          <div class="period-actions">
            <button class="icon-btn" type="button" aria-label={`${period.name} duplizieren`} title="Duplizieren" on:click={() => beginNewPeriod(period)}><Icon name="plus" size={15} /></button>
            <button class="icon-btn" type="button" aria-label={`${period.name} bearbeiten`} title="Bearbeiten" on:click={() => beginEditPeriod(period)}><Icon name="edit" size={15} /></button>
            <button class="icon-btn danger" type="button" aria-label={`${period.name} löschen`} title="Löschen" on:click={() => confirmDeletePeriod(period)}><Icon name="trash" size={15} /></button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}

  {#if periodFormOpen}
    <form class="period-form" on:submit|preventDefault={savePeriod}>
      <div class="form-heading">
        <div>
          <h3>{periodEditingId ? 'Zeitraum bearbeiten' : periodLessons.length ? 'Zeitraum erstellen oder kopieren' : 'Zeitraum erstellen'}</h3>
          <p>Änderungen an diesem Stundenplan passen keine Prüfungen, Aufgaben oder abgeschlossenen Einträge an.</p>
        </div>
        <button class="icon-btn" type="button" aria-label="Formular schliessen" on:click={closePeriodForm}><Icon name="x" size={15} /></button>
      </div>
      <div class="period-fields">
        <label><span>Name</span><input class="input" bind:value={periodName} maxlength="80" placeholder="z. B. Herbstsemester" required /></label>
        <label><span>Von</span><DatePicker bind:value={periodStart} required /></label>
        <label><span>Bis</span><DatePicker bind:value={periodEnd} required /></label>
      </div>
      {#if periodConflicts.length}
        <p class="form-warning" role="status">Überschneidung mit {periodConflicts.map((period) => period.name).join(', ')}.</p>
      {/if}
      {#if periodStart && periodEnd && periodStart > periodEnd}
        <p class="form-warning" role="status">Das Enddatum muss am oder nach dem Startdatum liegen.</p>
      {/if}
      <p class="copy-note">{periodLessons.length ? `${periodLessons.length} Lektionen werden übernommen. Du kannst sie nach dem Speichern anpassen.` : 'Der neue Zeitraum startet ohne Lektionen.'}</p>
      <div class="form-actions">
        <button class="btn btn-ghost" type="button" on:click={closePeriodForm}>Abbrechen</button>
        <button class="btn btn-primary" type="submit" disabled={!periodStart || !periodEnd || periodStart > periodEnd || !!periodConflicts.length}>Zeitraum speichern</button>
      </div>
    </form>
  {/if}

  {#if pendingDelete}
    <div class="delete-confirm" role="alert">
      <p><strong>{pendingDelete.name} löschen?</strong> Der Wochenplan ist danach für diesen Zeitraum nicht mehr verfügbar.</p>
      <div class="form-actions">
        <button class="btn btn-ghost" type="button" on:click={() => (pendingDelete = null)}>Behalten</button>
        <button class="btn btn-danger" type="button" on:click={removePeriod}>Zeitraum löschen</button>
      </div>
    </div>
  {/if}
</section>

{#if selectedPeriod}
  <section class="card section" aria-labelledby="weekly-lessons-title">
    <div class="section-title">
      <div>
        <h2 id="weekly-lessons-title">Wochenplan · {selectedPeriod.name}</h2>
        <p class="section-copy">{formatDate(selectedPeriod.startDate, 'short')} – {formatDate(selectedPeriod.endDate, 'short')}{#if selectedPeriod.id === activePeriod?.id}<span class="active-hint"> · gilt heute</span>{/if}</p>
      </div>
    </div>

    {#if overlappingTimetablePeriods(periods, selectedPeriod).length > 1}
      <p class="form-warning" role="status">Mehrere Zeiträume gelten gleichzeitig. Für diese Daten zeigt Study Hub vorsichtshalber keinen Stundenplan.</p>
    {/if}
    <div class="week-grid">
      {#each lessonGroups as day (day.value)}
        <div class="day-column">
          <div class="day-heading">
            <strong>{day.label}</strong>
            <button class="icon-btn" type="button" aria-label={`Lektion am ${day.label} hinzufügen`} on:click={() => startLesson(day.value)}><Icon name="plus" size={14} /></button>
          </div>
          {#each day.lessons as lesson (lesson.id)}
            <div class="lesson-card">
              <button class="lesson-content" type="button" on:click={() => editLesson(lesson)}>
                <span class="lesson-time mono">{lesson.start}–{lesson.end}<small>{lessonDuration(lesson)} Min</small></span>
                <span class="lesson-name">{lessonLabel(state, lesson)}</span>
                {#if lesson.teacher}<span class="lesson-detail">{lesson.teacher}</span>{/if}
                {#if lesson.room}<span class="lesson-detail">Raum {lesson.room}</span>{/if}
              </button>
              <button class="icon-btn danger" type="button" aria-label={`${lessonLabel(state, lesson)} löschen`} on:click={() => removeLesson(lesson)}><Icon name="trash" size={13} /></button>
            </div>
          {:else}
            <button class="empty-day" type="button" on:click={() => startLesson(day.value)}>Keine Lektionen <span>+</span></button>
          {/each}
        </div>
      {/each}
    </div>

    {#if lessonFormOpen}
      <form class="lesson-form" on:submit|preventDefault={saveLesson}>
        <div class="form-heading">
          <div>
            <h3>{lessonEditingId ? 'Lektion bearbeiten' : 'Lektion hinzufügen'}</h3>
            <p>Änderungen betreffen nur {selectedPeriod.name}.</p>
          </div>
          <button class="icon-btn" type="button" aria-label="Formular schliessen" on:click={() => { lessonFormOpen = false; lessonEditingId = null; }}><Icon name="x" size={15} /></button>
        </div>
        <div class="lesson-fields">
          <label><span>Wochentag</span><select class="select" bind:value={lessonDay}>{#each WEEKDAYS as day (day.value)}<option value={day.value}>{day.label}</option>{/each}</select></label>
          <label><span>Beginn</span><input class="input mono" type="time" bind:value={lessonStart} required /></label>
          <label><span>Ende</span><input class="input mono" type="time" bind:value={lessonEnd} required /></label>
          <label><span>Modul</span><select class="select" bind:value={lessonModule}><option value="">Kein Modul</option>{#each modules as module (module.id)}<option value={module.id}>{module.code ? `${module.code} · ` : ''}{module.title}</option>{/each}</select></label>
          <label><span>Bezeichnung</span><input class="input" bind:value={lessonLabelText} placeholder="z. B. Sport" /></label>
          <label><span>Lehrperson</span><input class="input" bind:value={lessonTeacher} placeholder="Optional" /></label>
          <label><span>Raum</span><input class="input" bind:value={lessonRoom} placeholder="Optional" /></label>
        </div>
        <div class="duration-row" aria-label="Dauer wählen">
          {#each DURATION_PRESETS as minutes (minutes)}
            <button class="chip" type="button" aria-pressed={lessonMinutes === minutes} on:click={() => setLessonDuration(minutes)}>{minutes} Min</button>
          {/each}
          {#if !lessonMinutes}<span class="form-warning">Ende muss nach Beginn liegen.</span>{/if}
        </div>
        {#if lessonConflictsForForm.length}
          <p class="form-warning" role="status">Zeitüberschneidung mit {lessonConflictsForForm.map((lesson) => `${lessonLabel(state, lesson)} (${lesson.start}–${lesson.end})`).join(', ')}.</p>
        {/if}
        <div class="form-actions">
          <button class="btn btn-ghost" type="button" on:click={() => { lessonFormOpen = false; lessonEditingId = null; }}>Abbrechen</button>
          <button class="btn btn-primary" type="submit">{lessonEditingId ? 'Lektion speichern' : 'Lektion hinzufügen'}</button>
        </div>
      </form>
    {/if}
  </section>
{:else if periods.length}
  <div class="notice">
    <strong>Kein Zeitraum für heute.</strong>
    <span>Wähle einen Zeitraum, um den zugehörigen Wochenplan zu bearbeiten. Nicht abgedeckte Daten bleiben ohne Stundenplan.</span>
  </div>
{/if}

<style>
  .section {
    margin-bottom: 0;
    padding: var(--space-4);
  }
  .section-title {
    align-items: flex-start;
  }
  .section-title > div:first-child {
    min-width: 0;
  }
  .section-title > button {
    flex: none;
    white-space: nowrap;
  }
  .section-copy {
    margin: 4px 0 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
    line-height: 1.5;
  }
  .active-hint {
    color: var(--success, #16804a);
    font-weight: 600;
  }
  .notice,
  .delete-confirm {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-sunken);
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.5;
  }
  .notice strong,
  .delete-confirm strong {
    color: var(--ink);
    font-weight: 600;
  }
  .period-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .period-list li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 8px 8px 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    transition: border-color var(--motion-quick), background-color var(--motion-quick);
  }
  .period-list li:hover:not(.chosen) {
    background: var(--surface-sunken);
  }
  .period-list li.chosen {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .period-list li.overlap {
    border-color: var(--warn);
  }
  .period-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 5px 0;
    border: 0;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .period-topline {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .period-topline strong {
    overflow: hidden;
    color: var(--ink);
    font-size: var(--text-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status {
    flex: none;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--surface-3);
    color: var(--ink-3);
    font-size: 10px;
    font-weight: 600;
  }
  .status.active {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .period-dates,
  .period-count {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .period-actions {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .icon-btn {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick);
  }
  .icon-btn:hover {
    background: var(--surface-3);
    color: var(--ink);
  }
  .icon-btn.danger:hover,
  .btn-danger {
    background: var(--danger-soft);
    color: var(--danger);
  }
  .period-form,
  .lesson-form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 14px;
    padding: 14px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-1);
  }
  .form-heading,
  .form-actions,
  .duration-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .form-heading {
    align-items: flex-start;
  }
  .form-heading h3 {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 650;
  }
  .form-heading p,
  .copy-note {
    margin: 3px 0 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
    line-height: 1.5;
  }
  .period-fields,
  .lesson-fields {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .period-fields label,
  .lesson-fields label {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 550;
  }
  .form-warning {
    margin: 0;
    color: var(--warn);
    font-size: var(--text-xs);
  }
  .week-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 8px;
  }
  .day-column {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 9px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-sunken);
  }
  .day-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .lesson-card {
    display: flex;
    align-items: flex-start;
    gap: 2px;
    padding: 7px 5px 7px 8px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-1);
    background: var(--surface);
    transition: border-color var(--motion-quick), background-color var(--motion-quick);
  }
  .lesson-card:hover {
    border-color: var(--rule-strong);
    background: var(--surface-sunken);
  }
  .lesson-content {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .lesson-time {
    display: flex;
    justify-content: space-between;
    gap: 4px;
    color: var(--ink-3);
    font-size: 10px;
  }
  .lesson-time small {
    font: inherit;
    opacity: .8;
  }
  .lesson-name {
    overflow-wrap: anywhere;
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .lesson-detail {
    overflow: hidden;
    color: var(--ink-3);
    font-size: 10px;
    text-overflow: ellipsis;
  }
  .empty-day {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
    padding: 6px 8px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: 10px;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick);
  }
  .empty-day:hover {
    background: var(--surface);
    color: var(--ink);
  }
  .empty-day span {
    color: var(--accent-strong);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .lesson-fields {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .duration-row {
    justify-content: flex-start;
  }
  @media (max-width: 760px) {
    .week-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .period-fields,
    .lesson-fields {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 480px) {
    .section-title {
      flex-direction: column;
      align-items: stretch;
    }
    .section-title > :global(.btn) {
      align-self: flex-start;
    }
    .period-list li {
      align-items: flex-start;
      flex-direction: column;
    }
    .period-actions {
      align-self: flex-end;
    }
    .week-grid,
    .period-fields,
    .lesson-fields {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
