<script>
  /**
   * Calendar quick add: origin-aware Paper Index Card popover beside the pointer.
   * Type a title, pick what it is, Enter saves. Day, time, length and subject
   * typed with the title ("Mathe üben FR 14-16 Uhr") fill the fields below.
   * "Mehr Optionen" hands the draft to the full dialog.
   */
  import { createEventDispatcher, onDestroy, onMount, tick } from 'svelte';
  import { appState, createSession, createHomework, createExam } from '../stores/app.js';
  import { formatDate, addDays } from '../data/dates.js';
  import { toMinutes, fromMinutes, formatMinutes } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import { hapticTap } from '../services/vfx.js';
  import { morphSwap, trayReveal, stampPop } from '../services/motion.js';
  import Icon from './Icon.svelte';
  import Picker from './Picker.svelte';
  import SmartInput from './SmartInput.svelte';
  import DatePicker from './DatePicker.svelte';
  import { appointmentExternal } from '../data/appointments.js';
  import { parseCapture } from '../data/naturalDate.js';
  import { moduleColorMap } from '../data/moduleColors.js';
  import { calendarLinks, calendarBusy, writableCalendars, createExternalEvent } from '../services/calendarSync/index.js';
  import { openNewExternalEvent } from '../stores/externalEvent.js';
  import { REPEATS } from '../services/calendarSync/google.js';
  import { RECURRENCE_OPTIONS, recurrenceFromValue } from '../data/recurrence.js';
  import { TIMED_PRESETS, ALLDAY_PRESETS, reminderLabel } from '../data/reminders.js';

  /** Where the pointer was, in viewport pixels. */
  export let x = 0;
  export let y = 0;
  export let date = '';
  /** 'HH:MM' or '' (no time: a whole-day entry). */
  export let start = '';
  export let minutes = 60;
  export let kind = 'session';

  const dispatch = createEventDispatcher();
  const KINDS = [
    { id: 'event', label: 'Termin', icon: 'calendar' },
    { id: 'session', label: 'Lernzeit', icon: 'plan' },
    { id: 'homework', label: 'Aufgabe', icon: 'homework' },
    { id: 'exam', label: 'Prüfung', icon: 'exams' },
  ];
  const LOCAL = 'studyhub';
  $: googleOn = !!$calendarLinks.google?.connected;
  $: cals = googleOn ? writableCalendars($calendarBusy, 'google') : [];
  $: calOptions = [...cals.map((c) => ({ value: c.id, label: c.name, color: c.color })), { value: LOCAL, label: 'Study Hub', color: 'var(--ev-event)' }];
  let calendarId = '';
  $: if (cals.length && calendarId !== LOCAL && !cals.some((c) => c.id === calendarId)) calendarId = cals[0].id;
  $: local = kind === 'event' && (!googleOn || calendarId === LOCAL);
  $: calDefaults = cals.find((c) => c.id === calendarId)?.defaultReminders || [];
  let reminder = 'default';
  $: reminderOptions = [
    { value: 'default', label: calDefaults.length ? `Standard (${calDefaults.map((r) => reminderLabel(r.minutes, !start)).join(', ')})` : 'Standard des Kalenders' },
    { value: 'none', label: 'Keine Erinnerung' },
    ...(start ? TIMED_PRESETS : ALLDAY_PRESETS).map((m) => ({ value: m, label: reminderLabel(m, !start) })),
  ];
  $: if (reminder !== 'default' && reminder !== 'none' && !reminderOptions.some((o) => String(o.value) === String(reminder))) reminder = 'default';
  let saving = false;

  const DETAILS = {
    event: [
      { id: 'location', label: 'Ort', icon: 'pin' },
      { id: 'description', label: 'Beschreibung', icon: 'file' },
      { id: 'guests', label: 'Gäste', icon: 'user' },
      { id: 'repeat', label: 'Wiederholen', icon: 'repeat' },
    ],
    homework: [{ id: 'repeat', label: 'Wiederholen', icon: 'repeat' }],
    exam: [{ id: 'description', label: 'Vorbereitung', icon: 'file' }],
  };
  const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
  let shown = {};
  let location = '';
  let description = '';
  let guestText = '';
  let eventRepeat = '';
  let homeworkRepeat = 'none';
  let detailError = '';
  $: details = (DETAILS[kind] || []).filter((d) => !local || d.id === 'location' || d.id === 'description');
  $: guestList = [...new Set(guestText.split(/[,;\s]+/).filter(Boolean))];

  async function showDetail(id) {
    hapticTap(5);
    shown = { ...shown, [id]: true };
    await tick();
    place();
    card?.querySelector(`[data-detail="${id}"] :is(input, textarea, button)`)?.focus();
  }
  const TIMES = Array.from({ length: 96 }, (_, i) => fromMinutes(i * 15));

  let title = '';
  let moduleId = '';
  let card;
  let bodyEl;
  let saveBtn;
  let titleInput;
  let left = x;
  let top = y;
  let originX = 'left';
  let originY = 'top';
  let stopReveal = null;
  let stopMorph = null;
  let stopPop = null;

  function selectKind(next) {
    if (kind === next) return;
    hapticTap(5);
    const prevIdx = KINDS.findIndex((k) => k.id === kind);
    const nextIdx = KINDS.findIndex((k) => k.id === next);
    const dir = nextIdx >= prevIdx ? 1 : -1;
    kind = next;
    tick().then(() => {
      stopMorph?.();
      stopMorph = morphSwap(bodyEl, dir, { distance: 8, blur: 2, duration: 0.2 });
      place();
    });
  }

  $: modules = $appState.modules || [];
  $: colorMap = moduleColorMap(modules);
  $: kindIndex = Math.max(0, KINDS.findIndex((k) => k.id === kind));
  $: activeAccent =
    kind === 'event'
      ? cals.find((c) => c.id === calendarId)?.color || 'var(--ev-event)'
      : moduleId
        ? colorMap.get(moduleId) || 'var(--accent)'
        : kind === 'exam'
          ? 'var(--danger)'
          : kind === 'homework'
            ? 'var(--warn)'
            : 'var(--accent)';

  /* ---------- words typed with the title ---------- */

  const clicked = date;
  let overrides = {};
  $: words = parseCapture(title, $appState, new Date(), {
    allow: { date: true, time: kind !== 'homework', range: true, module: kind !== 'event', estimate: true, important: false },
    overrides,
  });
  const before = {};
  const said = {};
  $: fill(words);

  function fill(w) {
    const value = (key, now, next) => {
      if (next === (said[key] ?? null)) return now;
      if ((said[key] ?? null) === null) before[key] = now;
      const result = next !== null ? next : now === said[key] ? before[key] : now;
      said[key] = next;
      return result;
    };
    date = value('date', date, w.dueDate);
    start = value('start', start, w.time);
    moduleId = value('moduleId', moduleId, w.moduleId);
    let length = w.rangeMinutes || w.estimateMinutes;
    const leftMin = w.time ? 24 * 60 - toMinutes(w.time) : Infinity;
    if ((length || Number(minutes)) > leftMin) length = leftMin;
    minutes = value('minutes', minutes, length || null);
  }

  function titleOf(w, forKind) {
    if (forKind !== 'session') return w.title;
    const gone = w.tokens.filter((t) => t.kind !== 'literal' && !(t.kind === 'module' && /^[^#]*[a-zäöü]/.test(t.raw)));
    return gone
      .sort((p, q) => q.from - p.from)
      .reduce((text, t) => text.slice(0, t.from) + text.slice(t.to), title)
      .replace(/\s+/g, ' ')
      .trim();
  }
  $: cleanTitle = (titleOf(words, kind) || modules.find((m) => m.id === words.moduleId)?.title || title).trim().slice(0, 200);
  $: startMin = toMinutes(start);
  $: times = !start || TIMES.includes(start) ? TIMES : [...TIMES, start].sort();
  $: startOptions = [{ value: '', label: kind === 'exam' || kind === 'event' ? 'Ganztags' : 'Ohne Uhrzeit' }, ...times.map((t) => ({ value: t, label: t }))];
  $: endOptions =
    startMin == null
      ? []
      : [...new Set([...Array.from({ length: Math.min(32, Math.floor((24 * 60 - startMin) / 15)) }, (_, i) => (i + 1) * 15), Number(minutes)])]
          .filter((len) => len > 0)
          .sort((a, b) => a - b)
          .map((len) => ({ value: len, label: fromMinutes(startMin + len), hint: formatMinutes(len) }));
  $: moduleOptions = [
    { value: '', label: 'Kein Fach', color: 'var(--rule-strong)' },
    ...modules.map((m) => ({ value: m.id, label: m.title || m.code || 'Fach', color: colorMap.get(m.id) })),
  ];
  $: canSave = !!title.trim() && !!date;
  $: dispatch('draft', { kind, title: cleanTitle, date, start, minutes: Number(minutes) || 60 });

  onMount(async () => {
    await tick();
    place();
    stopReveal = trayReveal(card, { y: originY === 'bottom' ? -5 : 5, scale: 0.96, duration: 0.2 });
    titleInput?.focus();
  });

  onDestroy(() => {
    stopReveal?.();
    stopMorph?.();
    stopPop?.();
  });

  $: if (kind && words && card) tick().then(place);

  /** Beside the pointer, flipped and clamped so the card stays on screen with accurate transform-origin. */
  function place() {
    if (!card) return;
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
    let t = y - 24;
    if (t + h > vh - 12) {
      t = vh - h - 12;
      originY = y > t + h / 2 ? 'bottom' : 'top';
    } else {
      originY = 'top';
    }
    left = Math.max(12, Math.min(l, vw - w - 12));
    top = Math.max(12, t);
  }

  $: x, y, card && place();

  function close() {
    dispatch('close');
  }

  function eventDraft() {
    const len = Number(minutes) || 60;
    const sm = toMinutes(start);
    return {
      title: cleanTitle,
      date,
      allDay: !start,
      from: start || '09:00',
      to: start ? fromMinutes(Math.min(24 * 60 - 1, sm + len)) : '10:00',
      calendarId,
      reminderMinutes: reminder === 'default' ? null : reminder,
      location: location.trim(),
      description: description.trim(),
      repeat: eventRepeat,
      guests: guestList.filter((g) => EMAIL.test(g)).map((email) => ({ email, name: '', status: 'needsAction', fresh: true })),
    };
  }

  async function saveEvent() {
    if (saving) return;
    const wrong = guestList.find((g) => !EMAIL.test(g));
    if (wrong) {
      detailError = `«${wrong}» ist keine E-Mail-Adresse.`;
      return;
    }
    detailError = '';
    saving = true;
    const d = eventDraft();
    const reminders = d.reminderMinutes == null ? { useDefault: true } : { useDefault: false, overrides: d.reminderMinutes === 'none' ? [] : [{ method: 'popup', minutes: Number(d.reminderMinutes) }] };
    try {
      await createExternalEvent('google', {
        title: d.title,
        date: d.date,
        endDate: addDays(d.date, 1),
        allDay: d.allDay,
        startMin: toMinutes(d.from),
        endMin: toMinutes(d.to),
        calendarId: d.calendarId,
        reminders,
        ...(d.location ? { location: d.location } : {}),
        ...(d.description ? { description: d.description } : {}),
        ...(d.repeat ? { repeat: { every: d.repeat, until: '' } } : {}),
        ...(d.guests.length ? { guests: d.guests.map(({ email, status }) => ({ email, status })), notify: true } : {}),
      });
      toast(`Termin in ${cals.find((c) => c.id === d.calendarId)?.name || 'Google'} eingetragen`);
      dispatch('saved');
      close();
    } catch (e) {
      toast(e?.message || 'Eintragen fehlgeschlagen.');
      saving = false;
    }
  }

  function save() {
    if (!canSave) return;
    stopPop?.();
    stopPop = stampPop(saveBtn, { from: 0.92, peak: 1.05 });
    const t = cleanTitle;
    const where = date !== clicked ? ` · ${formatDate(date, 'short')}` : '';
    if (kind === 'event' && !local) {
      saveEvent();
      return;
    }
    if (local) {
      createSession({ title: t, date, start: start || '', minutes: Number(minutes) || 60, external: appointmentExternal({ location, description }) });
      toast(`Termin eingetragen${where}`);
      dispatch('saved');
      close();
      return;
    }
    if (kind === 'session') {
      createSession({ title: t, date, start: start || '', minutes: Number(minutes) || 60, moduleId: moduleId || null });
      toast(`Lernzeit geplant${where}`);
    } else if (kind === 'homework') {
      createHomework({ title: t, dueDate: date, moduleId: moduleId || null, estimateMinutes: words.estimateMinutes, recurrence: recurrenceFromValue(homeworkRepeat) });
      toast(`Hausaufgabe erfasst${where}`);
    } else {
      createExam({ title: t, date, time: start || '', durationMinutes: start || words.estimateMinutes ? Number(minutes) || 60 : null, moduleId: moduleId || null, notes: description.trim() });
      toast(`Prüfung erfasst${where}`);
    }
    dispatch('saved');
    close();
  }

  function more() {
    if (kind === 'event' && !local) {
      openNewExternalEvent(eventDraft());
      close();
      return;
    }
    dispatch('more', { kind, title: cleanTitle, date, start, minutes: Number(minutes) || 60, moduleId, location, description });
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  function outside(event) {
    if (event.target.closest?.('.popover[aria-label="Datum wählen"]')) return;
    if (event.target.closest?.('.ghost-block')) return;
    if (card && !card.contains(event.target)) {
      const target = event.target;
      const isEmptyTimelineCol = target?.classList?.contains?.('day-col');
      const isEmptyMonthCell =
        !!target?.closest?.('.sp-month-grid .day') &&
        !target?.closest?.('.entry, .num-btn, .cell-add, .more');
      if (isEmptyTimelineCol || isEmptyMonthCell) {
        event.stopPropagation();
        const swallow = (e) => {
          e.stopPropagation();
          e.preventDefault();
        };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 180);
      }
      close();
    }
  }
</script>

<svelte:window on:pointerdown|capture={outside} on:resize={place} />

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div
  class="quick"
  bind:this={card}
  role="dialog"
  tabindex="-1"
  aria-label="Schnell erfassen"
  style={`left:${left}px;top:${top}px;transform-origin:${originY} ${originX};--q-accent:${activeAccent};`}
  on:keydown={onKey}
>
  <div class="q-head">
    <div class="q-canvas">
      <span class="q-ink" aria-hidden="true"></span>
      <div class="q-title">
        <SmartInput
          bind:this={titleInput}
          bind:value={title}
          bind:overrides
          tokens={words.tokens}
          {modules}
          placeholder={kind === 'homework' ? 'Titel, z. B. Mathe Blatt 4 FR' : kind === 'event' ? 'Titel, z. B. Zahnarzt FR 14 Uhr' : 'Titel, z. B. Mathe FR 14–16 Uhr'}
          ariaLabel="Titel"
          on:submit={save}
        />
      </div>
    </div>
    <button class="icon-btn q-close" type="button" aria-label="Schliessen" on:click={close}><Icon name="x" size={15} /></button>
  </div>

  <div class="q-seg" role="tablist" aria-label="Art">
    <div class="q-seg-track" style:--kind-index={kindIndex}>
      <span class="q-seg-thumb" aria-hidden="true"></span>
      {#each KINDS as k (k.id)}
        <button
          class="q-kind"
          class:active={kind === k.id}
          type="button"
          role="tab"
          aria-selected={kind === k.id}
          on:click={() => selectKind(k.id)}
        >
          {k.label}
        </button>
      {/each}
    </div>
  </div>

  <div class="q-body" bind:this={bodyEl}>
    <div class="q-row">
      <Icon name="clock" size={15} />
      <div class="q-when">
        <div class="q-date"><DatePicker bind:value={date} {moduleId} required ariaLabel="Datum" /></div>
        {#if kind === 'homework'}
          <span class="muted">fällig</span>
        {:else}
          <Picker bind:value={start} options={startOptions} ariaLabel="Beginn" />
          {#if start}
            <span class="muted" aria-hidden="true">–</span>
            <Picker bind:value={minutes} options={endOptions} ariaLabel="Ende" />
          {/if}
        {/if}
      </div>
    </div>

    {#if kind === 'event'}
      {#if googleOn}
        <div class="q-row">
          <Icon name="calendar" size={15} />
          <Picker bind:value={calendarId} options={calOptions} ariaLabel="Kalender" dots wide />
        </div>
      {/if}
      {#if !local}
        <div class="q-row">
          <Icon name="bell" size={15} />
          <Picker bind:value={reminder} options={reminderOptions} ariaLabel="Erinnerung" wide />
        </div>
      {/if}
    {:else if modules.length}
      <div class="q-row">
        <Icon name="modules" size={15} />
        <Picker bind:value={moduleId} options={moduleOptions} ariaLabel="Fach" dots wide />
      </div>
    {/if}

    {#each details.filter((d) => shown[d.id]) as d (kind + d.id)}
      <div class="q-row q-detail" data-detail={d.id}>
        <Icon name={d.icon} size={15} />
        {#if d.id === 'location'}
          <input class="input" bind:value={location} placeholder="Ort" aria-label="Ort" />
        {:else if d.id === 'description'}
          <textarea class="textarea" rows="2" bind:value={description} placeholder={kind === 'exam' ? 'Was kommt dran?' : 'Beschreibung'} aria-label={d.label}></textarea>
        {:else if d.id === 'guests'}
          <div class="q-guests">
            <input class="input" type="text" inputmode="email" autocomplete="off" bind:value={guestText} placeholder="E-Mail, mit Komma getrennt" aria-label="Gäste (E-Mail)" on:input={() => (detailError = '')} />
            {#if detailError}<p class="q-error" role="alert">{detailError}</p>{:else if guestList.length}<p>Google schickt beim Speichern eine Einladung.</p>{/if}
          </div>
        {:else if kind === 'event'}
          <Picker bind:value={eventRepeat} options={REPEATS} ariaLabel="Wiederholen" wide />
        {:else}
          <Picker bind:value={homeworkRepeat} options={RECURRENCE_OPTIONS} ariaLabel="Wiederholen" wide />
        {/if}
      </div>
    {/each}

    {#if details.some((d) => !shown[d.id])}
      <div class="q-more" role="group" aria-label="Details hinzufügen">
        {#each details.filter((d) => !shown[d.id]) as d (d.id)}
          <button type="button" on:click={() => showDetail(d.id)}><Icon name="plus" size={12} /> {d.label}</button>
        {/each}
      </div>
    {/if}
  </div>

  <div class="q-actions">
    <button class="btn btn-sm btn-ghost" type="button" on:click={more}>Mehr Optionen</button>
    <button class="btn btn-sm btn-primary" type="button" bind:this={saveBtn} disabled={!canSave || saving} on:click={save}>Speichern</button>
  </div>
</div>

<style>
  .quick {
    position: fixed;
    z-index: 120;
    display: flex;
    flex-direction: column;
    gap: 11px;
    width: 388px;
    max-width: calc(100vw - 24px);
    padding: 14px 14px 12px;
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-card);
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), var(--glass-shadow);
    outline: none;
  }
  @media (prefers-reduced-transparency: reduce) {
    .quick {
      background: var(--surface);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  }

  .q-head {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .q-canvas {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 0;
    padding-left: 12px;
  }
  .q-ink {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 0;
    width: 3px;
    border-radius: 3px;
    background: var(--q-accent, var(--accent));
    transition: background-color 180ms var(--ease-out);
  }
  .q-title {
    flex: 1;
    min-width: 0;
  }
  .q-title :global(.smart-field) {
    width: 100%;
    min-height: 32px;
    padding: 2px 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 1.125rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.3;
    outline: none;
  }
  .q-close {
    width: 28px;
    height: 28px;
    margin: -2px -4px 0 0;
    color: var(--ink-3);
  }

  /* Sliding segmented kind switcher (concentric radii) */
  .q-seg {
    padding: 3px;
    border-radius: var(--radius-control);
    background: var(--glass-bg);
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--glass-border);
  }
  .q-seg-track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .q-seg-thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 25%;
    border-radius: var(--radius-inner);
    background: var(--surface);
    box-shadow: var(--glass-highlight), 0 1px 3px rgb(20 19 17 / 0.08), 0 0 0 0.5px var(--glass-border);
    transform: translate3d(calc(var(--kind-index, 0) * 100%), 0, 0);
    transition: transform 220ms var(--ease-out);
    pointer-events: none;
  }
  :global([data-theme='dark']) .q-seg-thumb {
    background: var(--seg-thumb);
  }
  .q-kind {
    position: relative;
    z-index: 1;
    min-height: 30px;
    padding: 0 4px;
    border: 0;
    border-radius: var(--radius-inner);
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 140ms var(--ease-out);
  }
  .q-kind.active {
    color: var(--ink);
    font-weight: 600;
  }

  .q-body {
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .q-row {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--ink-3);
  }
  .q-when {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 6px;
    flex: 1;
    min-width: 0;
    color: var(--ink);
    font-size: var(--text-sm);
  }
  .q-date {
    width: 132px;
    flex: none;
  }
  .q-date :global(input),
  .q-date :global(button) {
    min-height: 30px;
    font-size: var(--text-sm);
  }
  .q-detail {
    align-items: flex-start;
  }
  .q-detail > :global(svg) {
    margin-top: 8px;
    flex: none;
  }
  .q-detail .input,
  .q-detail .textarea {
    flex: 1;
    width: 100%;
    min-height: 34px;
    padding: 6px 10px;
    font-size: var(--text-sm);
  }
  .q-guests {
    flex: 1;
    min-width: 0;
  }
  .q-guests p {
    margin: 4px 0 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .q-guests .q-error {
    color: var(--danger);
  }
  .q-more {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-left: 24px;
  }
  .q-more button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    padding: 0 9px;
    border: 0;
    border-radius: 8px;
    background: var(--surface-sunken);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 130ms var(--ease-out), color 130ms var(--ease-out), transform 90ms var(--ease-out);
  }
  .q-more button:active {
    transform: scale(0.96);
  }
  .q-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--rule-soft);
  }

  @media (hover: hover) and (pointer: fine) {
    .q-kind:not(.active):hover {
      color: var(--ink-2);
    }
    .q-more button:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .quick {
      animation: none;
    }
    .q-ink,
    .q-seg-thumb,
    .q-kind,
    .q-more button {
      transition: opacity 140ms ease-out;
    }
  }
</style>
