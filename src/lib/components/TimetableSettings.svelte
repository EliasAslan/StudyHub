<script>
  /**
   * Settings › Stundenplan: the weekly lessons, and the periods ("Quartale")
   * they belong to. The bar shows the school year; the date decides which
   * period counts, earlier ones stay to look at. Rules: data/timetables.js.
   */
  import { onMount, tick } from 'svelte';
  import {
    appState,
    createLesson,
    updateLesson,
    deleteLesson,
    restoreEntity,
    addTimetables,
    saveTimetables,
    removeTimetable,
    copyLessons,
  } from '../stores/app.js';
  import { cloud } from '../stores/cloud.js';
  import { WEEKDAYS, todayKey, addDays, formatDate } from '../data/dates.js';
  import { sortedLessons, lessonLabel as lessonTitle, lessonConflicts, lessonDuration, isLessonNow } from '../data/schedule.js';
  import {
    timetablesOf,
    timetableOn,
    nearestTimetable,
    lessonsOfTimetable,
    schoolYearOf,
    schoolYearLabel,
    suggestQuarters,
    changeTimetable,
    timetableProblem,
    timelineOf,
  } from '../data/timetables.js';
  import { moduleColorMap, moduleColor } from '../data/moduleColors.js';
  import { toast } from '../stores/toast.js';
  import DatePicker from './DatePicker.svelte';
  import TimeField from './TimeField.svelte';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  let now = new Date();
  onMount(() => {
    const timer = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(timer);
  });

  $: today = todayKey(now);
  $: settings = $appState.settings || {};
  $: modules = $appState.modules || [];
  $: colors = moduleColorMap(modules);

  /* ---------- periods ---------- */

  $: periods = timetablesOf(settings);
  $: active = timetableOn(settings, today);
  $: years = [...new Set(periods.map((t) => schoolYearOf(t.from)))].sort((a, b) => a - b);
  let selectedId = null;
  $: selected = periods.find((t) => t.id === selectedId) || nearestTimetable(settings, today);
  $: year = selected ? schoolYearOf(selected.from) : schoolYearOf(today);
  $: yearPeriods = periods.filter((t) => schoolYearOf(t.from) === year);
  $: timeline = timelineOf(yearPeriods, today);
  $: nextYear = years.length ? years[years.length - 1] + 1 : schoolYearOf(today);
  $: others = periods.filter((t) => t.id !== selected?.id && lessonsOfTimetable($appState, t.id).some((l) => l.timetableId));
  $: deviceOnly = periods.length > 0 && !!$cloud.session && ($cloud.lastMerge?.level || 3) < 3;
  let problem = '';
  let copyFrom = '';
  $: if (!others.some((t) => t.id === copyFrom)) copyFrom = others[others.length - 1]?.id || '';

  function select(id) {
    selectedId = id;
    problem = '';
    closeForm();
  }

  function goYear(delta) {
    const target = years[years.indexOf(year) + delta];
    const first = periods.find((t) => schoolYearOf(t.from) === target);
    if (first) select(first.id);
  }

  function setUp(forYear) {
    const had = periods.length;
    const created = addTimetables(suggestQuarters(forYear).filter((q) => !timetableProblem(settings, q)), today);
    if (!created.length) return toast('Für dieses Schuljahr gibt es schon Zeiträume.');
    select(had ? created[0].id : null);
    toast(had ? `Schuljahr ${schoolYearLabel(forYear)} angelegt. Prüf die Daten.` : 'Vier Quartale angelegt. Prüf die Daten deiner Schule.');
  }

  function addPeriod() {
    const last = yearPeriods[yearPeriods.length - 1];
    const from = addDays(last.to, 1);
    const next = periods.find((t) => t.from >= from);
    const to = next && next.from <= addDays(from, 69) ? addDays(next.from, -1) : addDays(from, 69);
    if (to < from) return toast('Dahinter ist kein Platz: verkürze zuerst einen Zeitraum.');
    const [created] = addTimetables([{ name: `${yearPeriods.length + 1}. Zeitraum`, from, to }], today);
    select(created.id);
  }

  function change(patch) {
    const result = changeTimetable(settings, selected.id, patch);
    problem = result.problem || '';
    if (result.timetables) {
      selectedId = selected.id;
      saveTimetables(result.timetables);
    }
  }

  function removePeriod() {
    const { name, id } = selected;
    const only = periods.length === 1;
    const undo = removeTimetable(id);
    select(null);
    toast(only ? 'Der Stundenplan gilt wieder das ganze Jahr' : `«${name}» mit seinen Lektionen gelöscht`, { action: { label: 'Rückgängig', fn: () => (undo(), select(id)) } });
  }

  function takeOver() {
    const n = copyLessons(copyFrom, selected.id);
    toast(`${n} ${n === 1 ? 'Lektion' : 'Lektionen'} übernommen`);
  }

  function stateOf(t) {
    if (t.id === active?.id) return 'gilt jetzt';
    return t.to < today ? 'vorbei' : `ab ${formatDate(t.from, 'short')}`;
  }

  /* ---------- lessons ---------- */

  $: lessons = sortedLessons($appState, selected ? lessonsOfTimetable($appState, selected.id) : $appState.lessons || []);
  $: isCurrent = !selected || selected.id === active?.id;
  $: todayDow = now.getDay() || 7;
  $: groups = WEEKDAYS.map((day) => ({ ...day, lessons: lessons.filter((l) => l.dayOfWeek === day.value) }));
  // Keep the week compact: weekends only appear once they have lessons.
  $: days = groups.filter((g) => g.value <= 5 || g.lessons.length > 0);

  const DURATIONS = [45, 60, 90];
  let formOpen = false;
  let editing = null;
  let touched = false;
  let form = blank();
  let formEl;
  $: minutes = lessonDuration({ start: form.start, end: form.end });
  $: conflicts = lessonConflicts(lessons, { dayOfWeek: Number(form.day), start: form.start, end: form.end }, editing?.id);
  // Names typed once are offered again.
  $: teachers = [...new Set(($appState.lessons || []).map((l) => l.teacher).filter(Boolean))].sort();
  $: rooms = [...new Set(($appState.lessons || []).map((l) => l.room).filter(Boolean))].sort();

  function blank(day = 1, start = '08:00') {
    return { day, start, end: shift(start, 45), moduleId: '', label: '', teacher: '', room: '' };
  }

  function shift(time, delta) {
    const [h, m] = String(time || '08:00').split(':').map(Number);
    const total = Math.min((h || 0) * 60 + (m || 0) + delta, 23 * 60 + 59);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function closeForm() {
    formOpen = false;
    editing = null;
    touched = false;
  }

  async function reveal() {
    formOpen = true;
    await tick();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    formEl?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    formEl?.querySelector('#lesson-module')?.focus({ preventScroll: true });
  }

  function addOn(day) {
    const list = groups.find((g) => g.value === day)?.lessons || [];
    editing = null;
    touched = false;
    form = blank(day, list[list.length - 1]?.end || '08:00');
    reveal();
  }

  function edit(lesson) {
    editing = lesson;
    touched = false;
    form = {
      day: lesson.dayOfWeek,
      start: lesson.start,
      end: lesson.end,
      moduleId: lesson.moduleId || '',
      label: lesson.label || '',
      teacher: lesson.teacher || '',
      room: lesson.room || '',
    };
    reveal();
  }

  /** The start moves the whole lesson: its length stays. */
  function moveStart(next) {
    const length = minutes || 45;
    form = { ...form, start: next, end: shift(next, length) };
    touched = true;
  }

  // A subject usually keeps its teacher and room: offer the last ones.
  function pickModule() {
    touched = true;
    if (editing || !form.moduleId) return;
    const known = [...($appState.lessons || [])].reverse().filter((l) => l.moduleId === form.moduleId);
    form.teacher = form.teacher || known.find((l) => l.teacher)?.teacher || '';
    form.room = form.room || known.find((l) => l.room)?.room || '';
  }

  function dayKeydown(event) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const edge = { Home: 1, End: 7 }[event.key];
    if (!step && !edge) return;
    event.preventDefault();
    const next = edge || ((((Number(form.day) - 1 + step) % 7) + 7) % 7) + 1;
    form.day = next;
    touched = true;
    event.currentTarget.parentElement?.querySelectorAll('button')[next - 1]?.focus();
  }

  function save(keepOpen = false) {
    if (!minutes) return toast('Ende muss nach dem Start liegen.');
    if (!form.moduleId && !form.label.trim()) return toast('Modul oder Bezeichnung angeben.');
    const payload = {
      dayOfWeek: Number(form.day),
      start: form.start,
      end: form.end,
      moduleId: form.moduleId || null,
      label: form.label.trim(),
      teacher: form.teacher.trim(),
      room: form.room.trim(),
    };
    if (editing) {
      updateLesson(editing.id, payload);
      toast('Lektion gespeichert');
      closeForm();
      return;
    }
    createLesson({ ...payload, timetableId: selected?.id || null });
    toast('Lektion erfasst');
    if (keepOpen) {
      // Ready for the next one, right after this one.
      touched = false;
      form = blank(payload.dayOfWeek, payload.end);
      tick().then(() => formEl?.querySelector('#lesson-module')?.focus({ preventScroll: true }));
      return;
    }
    closeForm();
  }

  function remove(lesson) {
    const snapshot = { ...lesson };
    deleteLesson(lesson.id);
    if (editing?.id === lesson.id) closeForm();
    toast('Lektion gelöscht', { action: { label: 'Rückgängig', fn: () => restoreEntity('lessons', snapshot) } });
  }
</script>

<section class="card section" id="settings-schedule" aria-labelledby="schedule-title">
  <div class="section-title">
    <h2 id="schedule-title">Stundenplan</h2>
    <span class="hint">{lessons.length} {lessons.length === 1 ? 'Lektion' : 'Lektionen'} pro Woche</span>
  </div>

  {#if !periods.length}
    <div class="intro">
      <span>
        <strong>Neuer Stundenplan jedes Quartal?</strong>
        <span class="muted">Leg vier Zeiträume an. Study Hub wechselt am Stichtag von selbst, die alten bleiben zum Nachschauen.</span>
      </span>
      <button class="btn btn-sm" type="button" on:click={() => setUp(schoolYearOf(today))}>Quartale einrichten</button>
    </div>
  {:else}
    <div class="year-row">
      <strong>Schuljahr {schoolYearLabel(year)}</strong>
      {#if years.length > 1}
        <span class="year-nav">
          <button class="icon-btn icon-btn-sm" type="button" aria-label="Voriges Schuljahr" disabled={years.indexOf(year) <= 0} on:click={() => goYear(-1)}><Icon name="chevronLeft" size={15} /></button>
          <button class="icon-btn icon-btn-sm" type="button" aria-label="Nächstes Schuljahr" disabled={years.indexOf(year) >= years.length - 1} on:click={() => goYear(1)}><Icon name="chevronRight" size={15} /></button>
        </span>
      {/if}
      <span class="spacer"></span>
      <button class="btn btn-xs" type="button" on:click={addPeriod}><Icon name="plus" size={12} /> Zeitraum anhängen</button>
      <button class="btn btn-xs" type="button" on:click={() => setUp(nextYear)}><Icon name="plus" size={12} /> {schoolYearLabel(nextYear)} anlegen</button>
    </div>

    <div class="year-bar" role="group" aria-label="Zeiträume">
      {#each timeline.segments as t (t.id)}
        <button
          class="period"
          class:selected={t.id === selected?.id}
          class:active={t.id === active?.id}
          class:past={t.to < today}
          type="button"
          aria-pressed={t.id === selected?.id}
          style={`left:${t.left}%;width:${t.width}%`}
          on:click={() => select(t.id)}
        >
          <span class="p-name">{t.name || 'Zeitraum'}</span>
          <span class="p-state">{stateOf(t)}</span>
        </button>
      {/each}
      {#if timeline.today !== null}<i class="today-mark" style={`left:${timeline.today}%`} aria-hidden="true"></i>{/if}
    </div>

    {#if selected}
      <div class="period-edit">
        <label class="field grow"><span>Name</span><input class="input" value={selected.name} maxlength="60" on:change={(e) => change({ name: e.currentTarget.value.trim() || selected.name })} /></label>
        {#key `${selected.id}${selected.from}${selected.to}${problem}`}
          <label class="field"><span>Beginn</span><DatePicker value={selected.from} required on:change={(e) => change({ from: e.detail })} /></label>
          <label class="field"><span>Ende</span><DatePicker value={selected.to} required on:change={(e) => change({ to: e.detail })} /></label>
        {/key}
        <button class="icon-btn icon-btn-bordered icon-btn-danger" type="button" aria-label={`${selected.name} löschen`} on:click={removePeriod}><Icon name="trash" size={15} /></button>
      </div>
      {#if problem}<p class="conflict" role="alert">{problem} Nichts geändert.</p>{/if}
    {/if}
    {#if deviceOnly}
      <p class="device-note">Quartale und Lehrpersonen bleiben vorerst auf diesem Gerät. Die Cloud braucht dafür noch das Datenbank-Update vom 23.12.2026.</p>
    {/if}
  {/if}

  {#if selected && !lessons.length && copyFrom}
    <div class="intro">
      <span><strong>«{selected.name}» ist noch leer.</strong> <span class="muted">Fang mit einem früheren Plan an und ändere, was neu ist.</span></span>
      <span class="copy">
        <select class="select" bind:value={copyFrom} aria-label="Lektionen übernehmen aus">
          {#each others as t (t.id)}<option value={t.id}>{t.name} {schoolYearLabel(schoolYearOf(t.from))}</option>{/each}
        </select>
        <button class="btn btn-sm" type="button" on:click={takeOver}>Übernehmen</button>
      </span>
    </div>
  {/if}

  <div class="week" style={`--days:${days.length}`}>
    {#each days as day (day.value)}
      <div class="day" class:today={isCurrent && day.value === todayDow}>
        <div class="day-head">
          <span class="day-name">{day.label}</span>
          <button class="icon-btn icon-btn-sm" type="button" aria-label={`Lektion am ${day.label} erfassen`} title="Lektion erfassen" on:click={() => addOn(day.value)}><Icon name="plus" size={14} /></button>
        </div>
        {#each day.lessons as lesson (lesson.id)}
          <div class="lesson" class:editing={editing?.id === lesson.id} style:--c={moduleColor(colors, lesson.moduleId, 'var(--ink-3)')}>
            <button class="lesson-main" type="button" on:click={() => edit(lesson)}>
              <span class="l-time mono">{lesson.start}–{lesson.end}{#if isCurrent && isLessonNow(lesson, now)}<b>Jetzt</b>{/if}</span>
              <span class="l-name">{lessonTitle($appState, lesson)}</span>
              {#if lesson.room || lesson.teacher}<span class="l-meta">{[lesson.room, lesson.teacher].filter(Boolean).join(' · ')}</span>{/if}
            </button>
            <button class="l-del" type="button" aria-label={`${lessonTitle($appState, lesson)} löschen`} on:click={() => remove(lesson)}><Icon name="trash" size={13} /></button>
          </div>
        {:else}
          <p class="none">frei</p>
        {/each}
      </div>
    {/each}
  </div>

  <button class="btn btn-sm add" type="button" on:click={() => addOn(1)}><Icon name="plus" size={14} /> Lektion hinzufügen</button>

  <Modal open={formOpen} title={`${editing ? 'Lektion bearbeiten' : 'Neue Lektion'}${selected ? ` · ${selected.name}` : ''}`} on:close={closeForm}>
    <form class="lesson-form" bind:this={formEl} on:submit|preventDefault={() => save(false)} on:input={() => (touched = true)}>
      <div class="day-picker" role="radiogroup" aria-label="Tag">
        {#each WEEKDAYS as day (day.value)}
          <button
            class="day-option"
            type="button"
            role="radio"
            aria-checked={Number(form.day) === day.value}
            aria-label={day.label}
            tabindex={Number(form.day) === day.value ? 0 : -1}
            on:click={() => ((form.day = day.value), (touched = true))}
            on:keydown={dayKeydown}
          >{day.short}</button>
        {/each}
      </div>
      <div class="times">
        <label class="field t"><span>Start</span><TimeField value={form.start} step={5} on:change={(e) => moveStart(e.detail)} /></label>
        <label class="field t"><span>Ende</span><TimeField bind:value={form.end} step={5} /></label>
        <div class="durations" role="group" aria-label="Dauer wählen">
          {#each DURATIONS as d (d)}
            <button class="chip" class:is-active={minutes === d} type="button" aria-pressed={minutes === d} on:click={() => ((form.end = shift(form.start, d)), (touched = true))}>{d} Min</button>
          {/each}
          {#if !minutes}<span class="warn" role="status">Ende vor Start</span>{:else if !DURATIONS.includes(minutes)}<span class="muted">{minutes} Min</span>{/if}
        </div>
      </div>
      <div class="grid">
        <label class="field"><span>Modul</span>
          <select id="lesson-module" class="select" bind:value={form.moduleId} on:change={pickModule}>
            <option value="">Kein Modul</option>
            {#each modules as m (m.id)}<option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>{/each}
          </select>
        </label>
        <label class="field"><span>Bezeichnung</span><input class="input" bind:value={form.label} placeholder={form.moduleId ? 'optional' : 'z. B. Sport'} /></label>
        <label class="field"><span>Lehrperson</span><input class="input" bind:value={form.teacher} list="known-teachers" placeholder="optional" /></label>
        <label class="field"><span>Raum</span><input class="input" bind:value={form.room} list="known-rooms" placeholder="optional" /></label>
      </div>
      <datalist id="known-teachers">{#each teachers as t (t)}<option value={t}></option>{/each}</datalist>
      <datalist id="known-rooms">{#each rooms as r (r)}<option value={r}></option>{/each}</datalist>
      {#if (editing || touched) && conflicts.length}
        <p class="conflict" role="status">Überschneidet sich mit {conflicts.map((l) => `${lessonTitle($appState, l)} (${l.start}–${l.end})`).join(', ')}.</p>
      {/if}
      <div class="form-actions">
        {#if editing}
          <button
            class="btn btn-ghost"
            type="button"
            on:click={() => {
              const nextDay = form.day < 5 ? Number(form.day) + 1 : 1;
              editing = null;
              form = { ...form, day: nextDay };
              touched = true;
            }}
          >Duplizieren</button>
          <span class="spacer"></span>
        {/if}
        <button class="btn btn-ghost" type="button" on:click={closeForm}>Abbrechen</button>
        {#if !editing}
          <button class="btn" type="button" on:click={() => save(true)}>Weitere erfassen</button>
        {/if}
        <button class="btn btn-primary" type="submit">{editing ? 'Speichern' : 'Erfassen'}</button>
      </div>
    </form>
  </Modal>
</section>

<style>
  .section {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: clamp(16px, 2.6vw, 24px);
    margin-bottom: var(--space-4);
    scroll-margin-top: 110px;
  }
  .section-title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-1) var(--space-3);
  }
  h2 {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .hint,
  .muted {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .intro {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-3);
    background: var(--surface-soft);
    font-size: var(--text-sm);
  }
  .intro > span:first-child {
    flex: 1 1 260px;
  }
  .intro strong {
    font-weight: 600;
  }
  .intro .muted {
    display: block;
    margin-top: 2px;
  }
  .copy {
    display: flex;
    gap: var(--space-2);
  }
  .copy .select {
    width: auto;
    min-height: 32px;
    padding-block: 4px;
  }
  @media (pointer: coarse) {
    .copy .select {
      min-height: 44px;
    }
  }

  /* The school year as one bar: widths are real lengths, gaps are real gaps. */
  .year-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: -8px;
    font-size: var(--text-sm);
  }
  .year-row strong {
    font-weight: 600;
  }
  .year-nav {
    display: inline-flex;
  }
  .spacer {
    flex: 1;
  }
  .year-bar {
    position: relative;
    height: 56px;
  }
  .period {
    position: absolute;
    top: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    padding: 0 10px;
    border: 0;
    border-right: 2px solid var(--surface);
    border-radius: 8px;
    background: var(--surface-2);
    color: var(--ink-2);
    font: inherit;
    text-align: left;
    overflow: hidden;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick);
  }
  .period:hover {
    background: var(--surface-tint);
  }
  .period:active {
    transform: scale(0.985);
  }
  .period:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    z-index: 2;
  }
  .period.past {
    color: var(--ink-3);
  }
  .period.selected {
    background: var(--accent-soft);
    color: var(--accent-strong);
    box-shadow: inset 0 0 0 1.5px var(--accent);
  }
  .p-name {
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .p-state {
    font-size: var(--text-xs);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .period.active .p-state {
    font-weight: 600;
  }
  .today-mark {
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 2px;
    margin-left: -1px;
    border-radius: 1px;
    background: var(--danger);
    pointer-events: none;
  }
  .period-edit {
    display: grid;
    grid-template-columns: minmax(140px, 1fr) minmax(132px, auto) minmax(132px, auto) auto;
    align-items: end;
    gap: var(--space-3);
  }
  @media (max-width: 640px) {
    .period-edit {
      grid-template-columns: 1fr 1fr;
    }
    .period-edit .grow {
      grid-column: 1 / -1;
    }
    .period-edit .icon-btn {
      justify-self: end;
    }
  }
  .period-edit .field {
    flex: 0 1 180px;
  }
  .period-edit .grow {
    flex: 1 1 180px;
  }
  .period-edit .icon-btn {
    width: 40px;
    height: 40px;
  }
  .device-note {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }

  .week {
    display: grid;
    grid-template-columns: repeat(var(--days), minmax(0, 1fr));
    border: 1px solid var(--rule);
    border-radius: var(--radius-3);
    overflow: hidden;
  }
  .day {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 8px;
  }
  .day + .day {
    border-left: 1px solid var(--rule);
  }
  .day.today {
    background: color-mix(in srgb, var(--accent) 5%, transparent);
  }
  .day-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--ink-2);
  }
  .day-name {
    overflow: hidden;
    font-size: var(--text-xs);
    font-weight: 600;
    text-overflow: ellipsis;
  }
  .today .day-name {
    color: var(--accent-strong);
  }
  .lesson {
    position: relative;
    border-radius: 8px;
    background: color-mix(in srgb, var(--c) 11%, var(--surface));
  }
  .lesson.editing {
    box-shadow: 0 0 0 1.5px var(--accent);
  }
  .lesson-main {
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: 100%;
    padding: 7px 30px 7px 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--motion-quick);
  }
  .lesson-main:hover {
    background: color-mix(in srgb, var(--c) 8%, transparent);
  }
  .l-time {
    display: flex;
    flex-wrap: wrap;
    gap: 0 6px;
    color: var(--ink-2);
    font-size: 0.6875rem;
  }
  .l-time b {
    color: var(--ok);
    font-family: var(--font-ui);
    font-weight: 600;
  }
  .l-name {
    font-size: var(--text-sm);
    font-weight: 600;
    line-height: 1.25;
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .l-meta {
    color: var(--ink-2);
    font-size: var(--text-xs);
    overflow-wrap: anywhere;
  }
  .l-del {
    position: absolute;
    top: 3px;
    right: 3px;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border: 0;
    border-radius: 6px;
    background: var(--surface);
    color: var(--ink-3);
    cursor: pointer;
    transition: opacity var(--motion-quick), color var(--motion-quick), background-color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .l-del:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }
  .l-del:active {
    transform: scale(0.94);
  }
  @media (hover: hover) {
    .l-del {
      opacity: 0;
    }
    .lesson:hover .l-del,
    .lesson:focus-within .l-del {
      opacity: 1;
    }
  }
  .none {
    margin: 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .add {
    align-self: flex-start;
  }

  .lesson-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border-radius: var(--radius-3);
    background: var(--surface-soft);
  }
  .day-picker {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
    max-width: 420px;
    padding: 3px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface-2);
  }
  .day-option {
    min-height: 32px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 500;
    cursor: pointer;
    transition: color var(--motion-quick), background-color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .day-option:hover:not([aria-checked='true']) {
    color: var(--ink);
  }
  .day-option:active {
    transform: scale(0.95);
  }
  .day-option[aria-checked='true'] {
    background: var(--surface);
    color: var(--accent-strong);
    font-weight: 600;
    box-shadow: var(--shadow-1);
  }
  .times {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .t {
    width: 96px;
  }
  .durations {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    min-height: 40px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--space-3);
  }
  .conflict {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-2);
    background: var(--warn-soft);
    color: var(--warn);
    font-size: var(--text-xs);
  }
  .warn {
    color: var(--warn);
    font-size: var(--text-xs);
  }
  .form-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  @media (max-width: 720px) {
    .week {
      grid-template-columns: 1fr;
    }
    .day + .day {
      border-top: 1px solid var(--rule);
      border-left: 0;
    }
    .p-state {
      display: none;
    }
    .period {
      padding: 0 6px;
    }
    .p-name {
      font-size: var(--text-xs);
    }
  }
</style>
